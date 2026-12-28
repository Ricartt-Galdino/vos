// VOS · Valores de cada hora: o que está salvo (quantidades, tempos, guindaste, regras da hora)
// e o cálculo automático a partir das frases. Sem tela: o painel em excel-row.js usa daqui.
(() => {
  'use strict';
  const {read}=window.vosComum;
  const {separateOccurrences,canonicalLine,summarizeOccurrences}=window.vosOcorrencias;
  const ratesKey = 'vos-minutos-v1';
  const rowKey = 'vos-valores-excel-v1';
  const fields = 'LOAD DISCH GBM HCM HCT HLL HLT GUT _ CMO HSC CBR WCH WCY WCB SFT WTH JDL UNS WR OTH'.split(' ');
  const counts = new Set(['LOAD','DISCH','GBM','HCM','HLL']);
  const timeFields = new Set(['HCT','HLT','CMO','HSC','CBR','WCH','WCY','WCB','SFT','WTH','JDL','UNS','WR','OTH']);
  const descriptions = {
    LOAD:'Carga', DISCH:'Descarga', GBM:'Gear box', HCM:'Movimentos de tampas',
    HCT:'Tempo de tampas', HLL:'Qtd. de excessos', HLT:'Tempo de excesso', GUT:'Sem utilização',
    CMO:'Translado / casaria', HSC:'Passagem de serviço', CBR:'Quebra do guindaste',
    WCH:'Remoção na praça', WCY:'Congestionamento', WCB:'Quebra no pátio',
    SFT:'Segurança', WTH:'Clima', JDL:'Navio / tripulação', UNS:'Falha dos TPAs',
    WR:'Reefer', OTH:'Outros'
  };
  const defaults = {HCT_STS:4,HCT_MHC:7,CMO_STS:3,CMO_MHC:6,WCH:2,HSC:11,HLT:15,CBR:null,WCY:null,WCB:null,SFT:null,WTH:null,JDL:null,UNS:null,WR:null,OTH:null};
  defaults.CMO_STS_CASARIA=15;
  const rates = {...defaults,...read(ratesKey)};
  // Zeros que a importação do N4 gravava onde não houve movimento: a célula volta a ficar vazia.
  // Só sai o zero que o próprio N4 confirma; zero digitado em hora sem N4 fica.
  try{
    const values=read(rowKey),events=read('vos-n4-moves-v1');let changed=false;
    for(const [key,list] of Object.entries(events)){
      if(!Array.isArray(list)||!list.length||!values[key])continue;
      for(const code of ['LOAD','DISCH'])if(String(values[key][code])==='0'&&!list.some(event=>event.code===code)){delete values[key][code];changed=true;}
    }
    if(changed)localStorage.setItem(rowKey,JSON.stringify(values));
  }catch{}
  const overrides = read(rowKey);
  const basisKey='vos-calculation-basis-v1';
  const bases=read(basisKey);
  const equipmentKey='vos-equipment-timeline-v1';
  const equipmentTimelines=read(equipmentKey);
  // Merge only local changes into the most recent map. Never replay another
  // hour (or another cell in the same row) from this tab's cached snapshot.
  const maps=new Map([[rowKey,overrides],[basisKey,bases],[equipmentKey,equipmentTimelines]]);
  const baseline=new Map();
  const clone=data=>JSON.parse(JSON.stringify(data));
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function accept(key,data){
    const cache=maps.get(key);
    if(cache!==data){
      for(const id of Object.keys(cache))if(!Object.hasOwn(data,id))delete cache[id];
      Object.assign(cache,data);
    }
    baseline.set(key,clone(data));
  }
  for(const [key,data] of maps)accept(key,data);
  function mergeMap(key,value){
    const old=baseline.get(key),latest=JSON.parse(localStorage.getItem(key)||'{}');
    const external=!same(old,latest);
    let conflict=false;
    function merge(target,prior,next,field){
      if(same(prior[field],next[field]))return;
      if(!same(target[field],prior[field])&&!same(target[field],next[field])){
        conflict=true;return;
      }
      if(Object.hasOwn(next,field))target[field]=next[field];else delete target[field];
    }
    for(const id of new Set([...Object.keys(old),...Object.keys(value)])){
      if(same(value[id],old[id]))continue;
      if(key!==rowKey){merge(latest,old,value,id);continue;}
      const before=old[id]||{},after=value[id]||{},row=latest[id]||{};
      for(const field of new Set([...Object.keys(before),...Object.keys(after)]))merge(row,before,after,field);
      latest[id]=row;
    }
    localStorage.setItem(key,JSON.stringify(latest));
    accept(key,latest);
    if(external)queueMicrotask(()=>window.dispatchEvent(new CustomEvent('vos-external-row',{detail:{conflict}})));
    return !conflict;
  }
  window.addEventListener('storage',event=>{
    if(!maps.has(event.key)&&event.key!==ratesKey)return;
    if(event.key===ratesKey)Object.assign(rates,defaults,read(ratesKey));
    else accept(event.key,read(event.key));
    window.dispatchEvent(new CustomEvent('vos-external-row',{detail:{conflict:false}}));
  });
  const equipmentOptions=['','STS01','STS02','MHC03','MHC05','MHC06'];
  function equipmentPosition(key){
    let parts;try{parts=JSON.parse(key);}catch{return null;}
    if(!Array.isArray(parts)||parts.length!==5)return null;
    const [id,gang,date,shift,hour]=parts;
    if(typeof id!=='string'||!Number.isInteger(gang)||gang<1||gang>5||!/^\d{4}-\d{2}-\d{2}$/.test(date)||![1,7,13,19].includes(shift)||!Number.isInteger(hour)||hour<0||hour>5)return null;
    const time=Date.parse(date+'T00:00:00Z')+(shift+hour)*3600000;
    return Number.isFinite(time)?{id,gang,time,group:JSON.stringify([id,gang])}:null;
  }
  function equipmentFor(context,key){
    const position=equipmentPosition(key),timeline=position&&equipmentTimelines[position.group];
    if(!timeline)return context?.equipment||'';
    const change=timeline.changes?.filter(change=>change.time<=position.time).sort((a,b)=>b.time-a.time)[0];
    return change?change.equipment:(bases[key]?.equipment??timeline.initial??context?.equipment??'');
  }
  // Guindaste mostrado na grade: só em hora com registro ou em que ele foi escolhido.
  // Hora vazia fica em branco; ao lançar, vale o guindaste do terno (equipmentFor).
  function shownEquipment(key,row){
    if(row?.hasData)return row.equipment||'';
    const position=equipmentPosition(key),timeline=position&&equipmentTimelines[position.group];
    return timeline?.changes?.find(c=>c.time===position.time&&c.chosen)?.equipment||'';
  }
  // Hora sem guindaste: tampas e translado dependem do tipo (STS ou MHC). Usa o
  // guindaste mais próximo do mesmo terno só para o cálculo e avisa para escolher.
  function nearbyEquipment(key){
    const position=equipmentPosition(key),timeline=position&&equipmentTimelines[position.group];
    if(!timeline)return '';
    let best='',gap=Infinity;
    for(const c of timeline.changes||[]){
      const d=Math.abs(c.time-position.time);
      if(c.equipment&&kind({equipment:c.equipment})&&(d<gap||d===gap&&c.time>position.time)){best=c.equipment;gap=d;}
    }
    if(!best&&kind({equipment:timeline.initial}))best=timeline.initial;
    return gap<=12*3600000||best===timeline.initial?best:'';
  }
  // Chave da hora seguinte do mesmo terno (passa para a próxima escala e o próximo dia).
  function nextHourKey(key){
    const [id,gang,date,shift,hour]=JSON.parse(key);
    if(hour<5)return JSON.stringify([id,gang,date,shift,hour+1]);
    const shifts=[1,7,13,19],i=shifts.indexOf(shift);
    if(i<3)return JSON.stringify([id,gang,date,shifts[i+1],0]);
    const next=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    return JSON.stringify([id,gang,next,1,0]);
  }
  // onlyHour: a troca vale só para esta hora; a hora seguinte fica como estava,
  // inclusive em branco. Cada hora é preenchida uma por vez, como o DRIVER.
  function setEquipment(context,key,equipment,{onlyHour=false}={}){
    const position=equipmentPosition(key);
    if(!position||context?.id!==position.id||context.gang!==position.gang||!equipmentOptions.includes(equipment))return false;
    const previous=equipmentTimelines[position.group];
    const following=onlyHour?nextHourKey(key):null,nextTime=position.time+3600000;
    const keepNext=following?equipmentFor(context,following):null;
    const changes=[...(previous?.changes||[]).filter(change=>change.time!==position.time),{time:position.time,equipment,chosen:true}];
    if(following&&keepNext!==equipment&&!changes.some(change=>change.time===nextTime))changes.push({time:nextTime,equipment:keepNext});
    const timeline={initial:previous?.initial??bases[key]?.equipment??context.equipment??'',changes:changes.sort((a,b)=>a.time-b.time)};
    equipmentTimelines[position.group]=timeline;
    if(!persist(equipmentKey,equipmentTimelines)){accept(equipmentKey,read(equipmentKey));return false;}
    const until=timeline.changes.find(change=>change.time>position.time)?.time??Infinity;
    // Preserve saved rates and manual values. Only the equipment changes from
    // this hour up to the next explicit change for this ship and gang.
    for(const [savedKey,saved] of Object.entries(bases)){
      const savedPosition=equipmentPosition(savedKey);
      if(savedPosition?.group===position.group&&savedPosition.time>=position.time&&savedPosition.time<until)saved.equipment=equipment;
    }
    return persist(basisKey,bases);
  }
  function persist(key,value){
    try{if(maps.has(key))return mergeMap(key,value);localStorage.setItem(key,JSON.stringify(value));return true;}
    catch{window.dispatchEvent(new CustomEvent('vos-save-error',{detail:'Não foi possível salvar os valores neste navegador.'}));return false;}
  }
  function basis(context,key,hasData){
    if(!bases[key]&&hasData){bases[key]={rates:{...rates},equipment:context?.equipment||''};persist(basisKey,bases);}
    if(bases[key]&&!bases[key].equipment&&context?.equipment){bases[key].equipment=context.equipment;persist(basisKey,bases);}
    return bases[key]||{rates,equipment:context?.equipment||''};
  }
  // Capture the current rules for existing records before the user changes settings.
  const fleet=read('vos-auto-ships-v1');
  const texts=read('vos-hourly-phrases-v1');
  for(const key of new Set([...Object.keys(texts),...Object.keys(overrides)])){
    let parts;try{parts=JSON.parse(key);}catch{continue;}
    if(!Array.isArray(parts)||parts.length!==5||(!texts[key]?.trim()&&!Object.keys(overrides[key]||{}).length))continue;
    const ship=fleet.ships?.find(ship=>ship.id===parts[0]);
    const context={equipment:ship?.equipment?.[parts[1]-1]||''};
    basis({equipment:equipmentFor(context,key)},key,true);
  }
  const kind = context => /^(STS|MHC)/i.exec(context?.equipment || '')?.[1].toUpperCase();
  const hatchRate = context => rates['HCT_'+kind(context)];
  const format = minutes => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  function normalizeTime(value) {
    const text = String(value).trim();
    // 8 → 00:08 · 45 → 00:45 · 105 → 01:05 · 0130 → 01:30 · 1h05 / 1.05 / 1,05 → 01:05
    if (/^\d{3,4}$/.test(text)&&Number(text.slice(-2))<60) return format(Number(text.slice(0,-2))*60+Number(text.slice(-2)));
    if (/^\d+$/.test(text)) return format(Number(text));
    const loose=/^(\d+)\s*[hH.,]\s*([0-5]?\d)?$/.exec(text);
    if (loose) return format(Number(loose[1])*60+Number(loose[2]||0));
    const match = /^(\d+):([0-5]?\d)$/.exec(text);
    return match ? format(Number(match[1]) * 60 + Number(match[2])) : text;
  }
  function timeMinutes(value) {
    const match = /^(\d+):([0-5]\d)$/.exec(normalizeTime(value));
    if (!match) return null;
    const minutes = Number(match[1]) * 60 + Number(match[2]);
    return Number.isSafeInteger(minutes) ? minutes : null;
  }
  function units(text,total){
    text=separateOccurrences(text);
    const heavy=text.split('\n').map(canonicalLine).reduce((sum,line)=>{
      const m=/^\s*HLT\s*:\s*(?:descarga|desembarque|carregamento|embarque)\s+(?:(?:de|do|da)\s+)?(?:excesso\s+(?:de\s+)?)?(\d+)?/i.exec(line);
      if(!m)return sum;return sum+(m[1]?Number(m[1]):/\bd[oa]\s+excesso\b/i.test(line)?1:0);
    },0);
    return {...total.codes,GBM:total.gbm,HCM:total.opened+total.closed,HLL:heavy,
      HCT:total.opened+total.closed,CMO:total.moves,casaria:total.casaria,WCH:total.removed,HLT:heavy};
  }
  function importStart(text,total,values){
    return {units:units(text,total),values:{...values},text};
  }
  // Unidades já cobertas pela linha importada. Recalcula pelo texto da importação
  // (quando guardado), para que uma melhora na leitura das frases não seja cobrada
  // como movimento novo, e nunca fica abaixo da quantidade do próprio Excel.
  function startUnits(start){
    const base=typeof start.text==='string'?units(start.text,summarizeOccurrences(start.text)):start.units||{};
    const result={...base},count=field=>Number(start.values?.[field])||0;
    for(const [field,source] of [['HCM','HCM'],['HCT','HCM'],['HLL','HLL'],['HLT','HLL'],['GBM','GBM']])
      result[field]=Math.max(result[field]||0,count(source));
    return result;
  }
  // De onde veio o valor da célula: digitado, do Excel ou calculado. Só para exibir.
  function originOf(key,field){return !Object.hasOwn(overrides[key]||{},field)?'auto':isSource(key,field)?'excel':'manual';}
  function isSource(key,field){
    const start=bases[key]?.importStart;
    return start&&Object.hasOwn(start.values,field)&&start.values[field]===overrides[key]?.[field];
  }
  function calculateValues(context,text,total,key,inspect=false,previewBasis){
    context={...context,equipment:equipmentFor(context,key)};
    const saved=previewBasis||(inspect?(bases[key]||{rates,equipment:context.equipment}):basis(context,key,Boolean(text.trim()||Object.keys(overrides[key]||{}).length)));
    const usedRates=saved.rates,usedContext={...context,equipment:saved.equipment};
    const near=!kind(usedContext)&&!kind(context)?nearbyEquipment(key):'';
    if(near)usedContext.equipment=near;
    const current=units(text,total);
    const values={GBM:current.GBM,HCM:current.HCM,HLL:current.HLL};
    const initial=saved.importStart&&startUnits(saved.importStart);
    // Never reprice the original spreadsheet. Price only the additional units.
    const added=field=>Math.max(0,(current[field]||0)-(initial?.[field]||0)-(saved.described?.[field]||0));
    const continued={};
    if(initial)for(const field of ['GBM','HCM','HLL']){
      if(isSource(key,field)&&added(field))continued[field]=Number(saved.importStart.values[field])+added(field);
    }
    for(const field of timeFields){
      const rate=field==='HCT'||field==='CMO'?usedRates[field+'_'+kind(usedContext)]:usedRates[field];
      const qty=current[field];
      if(qty&&rate!=null){
        let minutes=qty*rate;
        if(field==='CMO'&&kind(usedContext)==='STS'){
          minutes=(total.moves-total.casaria)*rate+total.casaria*(usedRates.CMO_STS_CASARIA??rate);
        }
        values[field]=format(minutes);
        if(initial&&isSource(key,field)&&added(field)){
          let extra=added(field)*rate;
          if(field==='CMO'&&kind(usedContext)==='STS'){
            extra+=Math.min(added(field),added('casaria'))*((usedRates.CMO_STS_CASARIA??rate)-rate);
          }
          continued[field]=format((timeMinutes(saved.importStart.values[field])||0)+extra);
        }
      }
    }
    Object.defineProperty(values,'continued',{value:continued});
    Object.defineProperty(values,'inferred',{value:near});
    return values;
  }
  function rowValue(field,key,automatic){
    if(bases[key]?.imported&&Object.hasOwn(overrides[key]||{},field))return automatic.continued[field]??overrides[key][field];
    if(field==='GBM'&&Object.hasOwn(overrides[key]||{},field))return overrides[key][field];
    return overrides[key]?.[field]||automatic[field]||'';
  }
  /** Linha calculada de uma hora. @returns {any} LinhaHora */
  function snapshot(context,key,text,total,inspect=false,preview=null){
    const automatic=calculateValues(context,text,total,key,inspect,preview?.basis);
    const values={};
    const minutes={};
    const missingPhrases=[];
    const missingTimes=[];
    const invalid=[];
    for(const field of [...counts,...timeFields]){
      const value=String(preview?(preview.values[field]??''):rowValue(field,key,automatic)).trim();
      if(counts.has(field)){
        if(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))) values[field]=Number(value);
        else if(value)invalid.push(field);
        continue;
      }
      const duration=timeMinutes(value);
      if(value&&duration===null)invalid.push(field);
      if(duration!==null)minutes[field]=duration;
      if(duration>0&&!total.codes[field])missingPhrases.push(field);
      // OTH que só explica uma parada já contada em GUT não precisa de tempo próprio.
      const counted=field==='OTH'&&(preview?.basis||bases[key])?.mph?.outside>0;
      if(duration===null&&!value&&total.codes[field]&&!counted)missingTimes.push(field);
    }
    // Zero que não responde a nenhuma frase nem cancela um cálculo: fica guardado, mas a tela o deixa em branco.
    const said=units(text,total),phraseOf={HCM:'HCT',HLL:'HLT'};
    const mutedZeros=['GBM','HCM','HLL',...timeFields].filter(field=>(values[field]??minutes[field])===0&&
      !total.codes[field]&&!total.codes[phraseOf[field]]&&!said[field]&&!/[1-9]/.test(String(automatic[field]??'')));
    const divergences=['HCM','HLL'].filter(field=>overrides[key]?.[field]!==undefined&&Number(values[field])!==Number(automatic[field]||0)&&Number(automatic[field]||0)>0);
    const totalMinutes=Object.values(minutes).reduce((sum,value)=>sum+value,0);
    const equipment=preview?preview.basis.equipment:equipmentFor(context,key);
    const equipmentMismatch=Boolean(bases[key]?.equipment&&equipment&&bases[key].equipment!==equipment);
    const hasData=Boolean(text.trim()||Object.keys(preview?.values||overrides[key]||{}).length||(preview?.basis||bases[key])?.mph?.change);
    const issues=[];
    if(missingPhrases.length)issues.push('Falta frase: '+missingPhrases.join(', '));
    if(missingTimes.length)issues.push('Falta tempo: '+missingTimes.join(', '));
    if(invalid.length)issues.push('Valor inválido: '+invalid.join(', '));
    if(divergences.length)issues.push('Quantidade diferente das frases: '+divergences.join(', '));
    if(totalMinutes>60)issues.push('Tempos somam '+totalMinutes+' min nesta hora (limite de 60 min)');
    if(equipmentMismatch)issues.push('Equipamento alterado: confira o cálculo salvo');
    if(total.unknown)issues.push('Quantidade não reconhecida em HCT ou WCH');
    if(automatic.inferred&&hasData)issues.push('Hora sem guindaste · tempos calculados com o '+window.vosComum.equipment(automatic.inferred)+' da hora vizinha. Escolha o guindaste.');
    const state=!hasData?'empty':issues.length?'review':!Object.keys(values).length&&!Object.keys(minutes).length?'draft':'ready';
    const details=inspect?{automatic,manual:{...overrides[key]},savedEquipment:bases[key]?.equipment,fromExcel:preview?Object.keys(preview.values||{}):[...counts,...timeFields].filter(field=>isSource(key,field))}:null;
    return {values,minutes,mutedZeros,missingPhrases,missingTimes,invalid,divergences,totalMinutes,equipmentMismatch,equipment,hasData,issues,state,...details};
  }
  function clearTimes(key) {
    const row = overrides[key] || {};
    const previous = {};
    for (const field of timeFields) {
      if (Object.hasOwn(row,field)) previous[field] = row[field];
      delete row[field];
    }
    overrides[key] = row;
    persist(rowKey,overrides);
    return previous;
  }
  function restoreTimes(key,previous) {
    Object.assign(overrides[key] ||= {},previous);
    persist(rowKey,overrides);
  }
  function prepareImports(){
    let changed=false;
    for(const [key,b] of Object.entries(bases)){
      if(!b.imported||b.importStart)continue;
      const text=texts[key]||'';
      b.importStart=importStart(text,summarizeOccurrences(text),overrides[key]||{});
      changed=true;
    }
    if(changed)persist(basisKey,bases);
  }
  prepareImports();
  window.vosValores={ratesKey,rowKey,basisKey,equipmentKey,fields,counts,timeFields,descriptions,rates,overrides,bases,equipmentOptions,
    read,same,accept,persist,basis,kind,hatchRate,format,normalizeTime,timeMinutes,equipmentFor,shownEquipment,setEquipment,nextHourKey,
    units,importStart,startUnits,originOf,isSource,calculateValues,rowValue,snapshot,clearTimes,restoreTimes,mphData:key=>bases[key]?.mph,importStartOf:key=>bases[key]?.importStart};
})();
