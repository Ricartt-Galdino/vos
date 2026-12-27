(() => {
  'use strict';
  const api=window.vosRecords, excel=window.vosExcel;
  const hourMs=3600000;
  const stamp=({date,shift,hour=0})=>Date.parse(date+'T00:00:00Z')+(shift+hour)*hourMs;
  const pad=n=>String(n).padStart(2,'0');
  const label=t=>pad(new Date(t).getUTCHours())+'×'+pad(new Date(t+hourMs).getUTCHours());
  const dateLabel=t=>new Date(t).toISOString().slice(0,10).split('-').reverse().join('/');
  const read=key=>{try{return JSON.parse(localStorage.getItem(key))||{};}catch{return {};}};
  const fleet=()=>{const f=read('vos-auto-ships-v1');return (f.ships||[]).slice(0,f.count).filter(s=>s.name.trim());};
  const settingsKey='vos-analysis-v1';
  let settings=read(settingsKey);
  window.addEventListener('storage',event=>{
    if(event.key!==settingsKey)return;
    settings=read(settingsKey);
    window.dispatchEvent(new Event('vos-analysis-settings'));
    window.dispatchEvent(new Event('vos-records-synced'));
  });
  function prefs(id){
    const saved=settings[id]||{},initial=saved.gear;
    // Critérios antigos tinham dois saldos. Converta na leitura, sem regravar o histórico.
    if(initial&&typeof initial==='object')return {...saved,gear:(Number(initial[20])||0)+(Number(initial[40])||0)};
    return saved;
  }
  // Palpites: ajudam a revisar, mas não deixam o VOS errado. Vão para Observações, em
  // Fechar VOS, e não contam como pendência em lugar nenhum.
  const soft=new Set(['drop','repeat','productivity','bay-share','weather','shared-line','yard-load','hsc-no-move','bay-map','n4-hold','detail','outside','before-first']);
  const shiftKey=({date,shift})=>date+'@'+shift;
  const save=(id,next)=>{
    const latest=read(settingsKey);
    if(JSON.stringify(latest[id])!==JSON.stringify(settings[id])){settings=latest;return false;}
    const data={...latest,[id]:next};
    try{localStorage.setItem(settingsKey,JSON.stringify(data));}catch{return false;}
    settings=data;
    return true;
  };
  const keyOf=r=>JSON.stringify([r.id,r.gang,r.date,r.shift,r.hour]);
  const numberBay=s=>String(Number(s));
  // Posições de 20 pés ladeiam a referência de 40 pés. A regra pode variar
  // por navio. Convertemos na leitura, sem alterar o CPD ou os registros.
  const bayFor=(id,config=prefs(id).bayGroups)=>value=>{
    if(!/^\d{1,3}$/.test(value))return value;
    const n=Number(value);
    if(config?.overrides?.[n]!=null)return String(config.overrides[n]);
    if(config?.separate||n%2===0)return String(n);
    return String(n%4===1?n+1:n-1);
  };
  const bayList=text=>[...text.matchAll(/\bbay\s*(\d{1,3})\b/gi)].map(m=>numberBay(m[1]));
  const normalized=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
  const sum=(rows,fn)=>rows.reduce((a,r)=>a+fn(r),0);
  const groupBy=(rows,fn)=>{
    const groups=new Map();
    for(const r of rows){const k=fn(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
    return groups;
  };
  function signature(data){
    const input=JSON.stringify(data);
    let a=2166136261,b=5381;
    for(let i=0;i<input.length;i++){a=Math.imul(a^input.charCodeAt(i),16777619);b=Math.imul(b,33)^input.charCodeAt(i);}
    return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
  }
  function decode(key){
    let parts;try{parts=JSON.parse(key);}catch{return;}
    if(!Array.isArray(parts)||parts.length!==5)return;
    const [id,gang,date,shift,hour]=parts;
    if(!Number.isInteger(gang)||gang<1||gang>5||!/^\d{4}-\d\d-\d\d$/.test(date)||![1,7,13,19].includes(shift)||!Number.isInteger(hour)||hour<0||hour>5)return;
    const r={id,gang,date,shift,hour};
    if(Number.isFinite(stamp(r)))return r;
  }
  // Each gang has a separate work window for each six-hour shift.
  function collect(ships,ship,schedule,options,final,preview){
    const start=stamp({...schedule,hour:0}),end=start+6*hourMs;
    const texts=api.texts(), manual=read('vos-valores-excel-v1'), entries=new Map(),events=read('vos-n4-moves-v1');
    const active=new Map(ships.map(s=>[s.id,s]));
    active.set(ship.id,ship);
    if(preview)for(const [key,row] of preview){texts[key]=row.text;manual[key]=row.values;}
    let later=false;
    const add=r=>entries.set(keyOf(r),r);
    for(let gang=1;gang<=5;gang++)for(let hour=0;hour<6;hour++)add({...schedule,gang,hour,id:ship.id});
    for(const key of new Set([...Object.keys(texts),...Object.keys(manual),...Object.keys(options.extra||{})])){
      if(!texts[key]?.trim()&&!Object.keys(manual[key]||{}).length&&!options.extra?.[key])continue;
      const r=decode(key);if(!r||!active.has(r.id))continue;
      if(r.id===ship.id&&stamp(r)>=end)later=true;
      if(stamp(r)<end)add(r);
    }
    // An erased hour can still need clearing in Excel, even in an earlier shift.
    for(const [key,parts] of Object.entries(read('vos-lancamentos-v1'))){
      const r=decode(key);
      if(!r||r.id!==ship.id||!Object.values(parts).some(p=>p?.done))continue;
      if(stamp(r)<end)add(r);else later=true;
    }
    // Fill only shifts with evidence of work. Never infer an entire missing shift.
    if(final)for(const r of [...entries.values()]){
      if(r.id!==ship.id||stamp(r)>=start)continue;
      for(let hour=0;hour<6;hour++)add({...r,hour});
    }
    if(final)for(const [period,windows] of Object.entries(options.windows||{})){
      const [date,shift]=period.split('@');
      for(const g of Object.keys(windows))for(let hour=0;hour<6;hour++){
        const r={date,shift:+shift,id:ship.id,gang:+g,hour};if(stamp(r)<end)add(r);
      }
    }
    const rows=[];
    for(const [key,r] of entries){
      const owner=active.get(r.id),time=stamp(r),text=api.separateOccurrences(texts[key]||'');
      // Another vessel can interrupt the crane's position history between shifts.
      if(r.id!==ship.id&&time<start&&!final){
        rows.push({...r,time,data:true,owner:owner.name,equipment:excel.equipmentFor({id:r.id,gang:r.gang,equipment:owner.equipment?.[r.gang-1]||''},key)});
        continue;
      }
      const total=api.summarizeOccurrences(text);
      const base={id:r.id,gang:r.gang,equipment:owner.equipment?.[r.gang-1]||''};
      const row=excel.snapshot(base,key,text,total,true,preview?.get(key));
      const extra=options.extra?.[key]||{};
      const data=row.hasData||Boolean(extra.bays?.length||extra.intervals?.length);
      const lines=text.split('\n').filter(line=>line.trim()).map(raw=>{
        const line=api.canonicalLine?api.canonicalLine(raw):raw;
        const m=/^\s*([^:\n]{1,30}?)\s*:\s*(.*)$/.exec(line);
        return {line,code:m?.[1].trim().toUpperCase(),body:m?.[2].trim()||''};
      });
      const moves=(row.values.LOAD||0)+(row.values.DISCH||0);
      const mph=preview?.get(key)?.basis?.mph??window.gangHours?.adjust(key)??excel.mphData?.(key)??{};
      const record={...r,key,time,text,total,row,extra,data,lines,moves,mph,equipment:row.equipment,owner:owner.name,
        current:time>=start,work:options.windows?.[shiftKey(r)]?.[r.gang],places:new Set(extra.bays||[]),routes:[],boxes:[]};
      record.n4=events[key]||[];
      const fingerprint=[key,text,row.values,row.minutes,row.invalid,row.manual,row.automatic,row.equipment,extra,record.work,mph];
      if(record.n4.length)fingerprint.push(record.n4);
      record.fingerprint=signature(fingerprint);
      rows.push(record);
    }
    return {all:rows.sort((a,b)=>a.time-b.time||a.gang-b.gang),later};
  }
  function compute(ship,schedule,final=false,preview,through=Infinity){
    const options=prefs(ship.id),ships=fleet(),batch=collect(ships,ship,schedule,options,final,preview);
    const operational=bayFor(ship.id),allowed=new Set(options.allowed?.map(operational));
    const all=batch.all.filter(r=>r.time<=through),later=batch.later;
    const records=all.filter(r=>r.id===ship.id),current=records.filter(r=>r.current);
    const now=stamp(api.brasiliaSchedule()),issues=[],inherited=[],seen=new Set();
    const known=new Set([...api.codes(),...Object.keys(excel.descriptions)]);
    const overview={places:{},yards:new Map(),gear:{},changes:[],productivity:[],shared:[],missingBoxes:0};
    const prior=records.filter(r=>!r.current&&r.data);
    const signatureOf=rows=>signature(rows.map(r=>r.fingerprint));
    const criteria=[options.initial,options.positions,options.historyComplete,options.max,options.allowed,options.requireHsc,options.discount,options.details,options.commonWeather,options.gear];
    if(options.bayGroups?.separate||Object.keys(options.bayGroups?.overrides||{}).length)criteria.push(options.bayGroups);
    const settingsSignature=signature(criteria);
    // Navio assumido de outra equipe: o que veio antes serve de contexto (saldos, bays),
    // mas não é cobrado de quem assumiu.
    const taken=Math.max(Number(ship.vos?.handover)||0,Number(options.handover)||0)||null,handover=options.fullCheck?null:taken;
    function flag(r,level,rule,message,code='',field='',links=[],carry=false,line=''){
      if(!r||(!final&&!r.current&&!carry))return;
      const refs=[...new Set([r,...links])];
      const id=signature([r.key,rule,code,field,message,signatureOf(refs),settingsSignature]);
      if(seen.has(id))return;
      seen.add(id);
      const issue={id,r,level,rule,message,code,field,refs,line,soft:level==='warn'&&soft.has(rule),checked:Boolean(options.checked?.[id]),inherited:handover!==null&&r.time<handover};
      (issue.inherited?inherited:issues).push(issue);return issue;
    }
    function inspect(r){
      const {row,total,lines,equipment,moves}=r;
      const {minutes,values,automatic}=row;
      let sourceLine='';
      const problem=(rule,msg,code,field)=>flag(r,'error',rule,msg,code,field,[],false,sourceLine);
      const warn=(rule,msg,code,field)=>flag(r,'warn',rule,msg,code,field,[],false,sourceLine);
      const mistakes=new Set();
      if(r.data&&window.vosStatement&&!window.vosStatement.requested(r,true,ship))warn('not-requested','Lançamento em período NOT REQUESTED. Confira o REQ.');
      if(r.data&&equipment&&window.gangHours&&!window.gangHours.driverAt(r))warn('driver','Falta informar o operador (DRIVER).');
      for(const code of row.invalid)problem('invalid',code+' com valor inválido.',code,code);
      // Célula da planilha que a abertura não conseguiu ler. Some quando o campo é preenchido.
      for(const {code,text} of ship.vos?.unread?.[r.key]||[])
        if(!code||values[code]==null&&minutes[code]==null)warn('unread',(code||'Observação')+' não entrou · no Excel está '+(text==='erro de fórmula'?'com erro de fórmula':'"'+text+'"')+'.',code,code);
      for(const code of row.missingTimes)problem('missing-time',code+' sem tempo preenchido.',code,code);
      // A single missing description may explain both the time and its count.
      for(const code of row.missingPhrases){
        const field=({HCT:'HCM',HLT:'HLL'})[code];
        const quantity=values[field]?field+' '+values[field]+' · ':'';
        problem('missing-phrase',quantity+code+' '+excel.format(minutes[code])+' sem frase de '+excel.descriptions[code].toLowerCase()+'.',code,code);
      }
      for(const [code,min] of Object.entries(minutes)){
        if(min>60)problem('duration',code+' tem '+min+' minutos em uma hora.',code,code);
        if(!min&&total.codes[code])warn('zero',code+' com tempo zerado. Confira a duração.',code,code);
        // Tempo digitado vale. Só pergunta se passou muito do calculado: 3 vezes e 15 min a mais.
        const base=String(automatic[code]||'').split(':').reduce((h,m)=>h*60+Number(m),0);
        if(base&&min<=60&&min>=base*3&&min-base>=15&&!row.fromExcel?.includes(code)&&!r.extra.intervals?.some(i=>i.code===code))warn('manual',code+' com '+excel.format(min)+', mas o normal seria '+automatic[code]+'. Confira se está certo.',code,code);
      }
      for(const [field,code] of [['HCM','HCT'],['HLL','HLT'],['GBM','GBM']]){
        if(row.missingPhrases.includes(code)&&!total.codes[code])continue;
        // Frase de tampa que não deu para ler já vira uma pergunta; a quantidade seria a mesma de novo.
        if(field==='HCM'&&lines.some(l=>l.code==='HCT'&&!api.parseHatchMovements(l.line).length))continue;
        if(!row.invalid.includes(field)&&(values[field]||0)!==(automatic[field]||0))
          problem('quantity',field+' com '+(values[field]||0)+' na linha do Excel e '+(automatic[field]||0)+' nas frases reconhecidas.',code,field);
      }
      if(row.equipmentMismatch)warn('saved','O cálculo salvo usa '+row.savedEquipment+' e a hora indica '+equipment+'.','','equipment');
      const outside=r.mph.outside||0;
      const quantity=moves+(r.mph.load2||0)+(r.mph.disch2||0)+(values.HCM||0)+(values.HLL||0)+(values.GBM||0);
      if(!equipment&&(quantity||row.totalMinutes||total.moves||total.opened||total.closed||total.gbm||total.codes.CBR||total.codes.HLT))
        problem('equipment','Movimento ou paralisação sem guindaste. Selecione o CRANE.','','equipment');
      if(row.totalMinutes+outside>60)
        problem('sum',row.totalMinutes+' min de paralisações'+(outside?' + '+outside+' min fora da operação':'')+' ultrapassam 60 min. Confira os tempos.');
      if(r.data&&equipment&&!quantity&&!row.totalMinutes&&outside<60&&!row.missingTimes.length&&!row.invalid.length)
        warn('idle-crane',equipment+' sem movimentos nem tempo de paralisação. Confira o lançamento.');
      if(moves&&Object.values(minutes).some(n=>n>=60))warn('stopped',moves+' movimentos com uma parada de pelo menos 60 min.');
      if(r.data&&r.time>now)warn('future','Há lançamentos em um horário futuro de Brasília.');
      if(r.work&&r.data&&(r.hour<r.work.start||r.hour>r.work.end))warn('outside','Registro fora do período informado para o terno.');
      if(total.casaria&&equipment.startsWith('MHC'))warn('casaria','Passagem de casaria registrada com '+equipment+'.','CMO');
      r.places=new Set([...r.places].map(operational));
      total.openBays=total.openBays.map(operational);
      total.closedBays=total.closedBays.map(operational);
      const heavy={LOAD:0,DISCH:0};
      for(const {code,body,line} of lines){
        if(!code)continue;
        sourceLine=line;
        if(!known.has(code)){warn('code','Sigla não cadastrada · '+code+'.');continue;}
        if(!body||/\.{3}|…/.test(body))warn('unfinished','Frase incompleta em '+code+'.',code);
        const norm=normalized(line);
        if(mistakes.has(norm))warn('duplicate','Frase repetida em '+code+'. Confira a quantidade.',code);
        mistakes.add(norm);
        const places=bayList(body).map(operational);
        if(code==='HCT'){
          const events=api.parseHatchMovements(line);
          if(!events.length||events.some(e=>!e.bay))problem('hatch-info','HCT sem ação, quantidade ou bay identificável.','HCT');
          for(const e of events)if(e.bay)r.places.add(operational(e.bay));
        }
        if(code==='CMO'){
          const route=/\bbays?\s*(\d{1,3})\s*(?:para|p\/|até|-|–|>|→)\s*(?:a\s+)?(?:bay\s*)?(\d{1,3})\b/i.exec(body);
          if(!route)problem('route','CMO sem origem ou destino reconhecido.','CMO');
          else{
            const from=operational(route[1]),to=operational(route[2]);
            if(from===to)problem('same-bay','Translado com origem e destino na bay '+from+'.','CMO');
            else r.routes.push({from,to});
          }
        }
        if(code==='HLT'){
          // "Carregamento de 2", "Descarga excesso de 1" ou "Carregamento do excesso" (um volume).
          const match=/^(descarga|desembarque|carregamento|embarque)\s+(?:(?:de|do|da)\s+)?(?:excesso\s+(?:de\s+)?)?(\d+)?/i.exec(body);
          const amount=match?(match[2]?Number(match[2]):/^\S+\s+d[oa]\s+excesso\b/i.test(body)?1:0):0;
          if(!amount||!places.length)problem('heavy','HLT precisa de carga ou descarga, quantidade e bay.','HLT');
          if(amount)heavy[/^des/i.test(body)?'DISCH':'LOAD']+=amount;
          if(places.length)r.places.add(places[0]);
        }
        if(code==='GBM'){
          // Aceita gearbox, box ou caixa de sapata; ignore tamanhos em frases antigas.
          const m=new RegExp('^('+(api.gearVerbs||'desceu|desceram|embarcou|embarcaram')+')\\s+(\\d+)\\s+(?:gear\\s*box(?:es)?|box(?:es)?|caixas?\\s+de\\s+sapatas?)\\b','i').exec(body);
          if(!m||!Number(m[2]))problem('gear','GBM sem ação ou quantidade reconhecida. Ex.: "Desceu 1 gearbox da bay 14".','GBM');
          else{
            const down=/^(des|bai)/i.test(m[1]);
            if(down&&!places.length)problem('gear-bay','Descida de gearbox sem bay.','GBM');
            if(down&&places.length)r.places.add(places[0]);
            const missing=Number(/falta(?:m)?\s+(\d+)\s+box/i.exec(body)?.[1]||0);
            if(/incompleta/i.test(body)&&!missing)problem('gear-missing','Gearbox incompleta sem a quantidade de boxes faltantes.','GBM');
            r.boxes.push({qty:+m[2],down,missing,bay:places[0]});
          }
        }
        if(code==='HSC'){
          if(!/\bDDS\b/i.test(body))warn('dds','Passagem de serviço sem DDS.','HSC');
          if(/despea/i.test(body)&&!places.length&&!/sem despea/i.test(body))problem('unlash','Despeação sem bay.','HSC');
        }
        if(code==='WCH'){
          const yard=/praça\s+([\w-]+)/i.exec(body)?.[1]?.toUpperCase();
          const event=api.summarizeOccurrences(line);
          if(!yard||['DE','PARA','REMOVIDOS'].includes(yard)||!event.removed||!event.picked)
            problem('yard','WCH precisa de praça, remoções e unidades a pegar.','WCH');
          else if(r.current||final){
            const item=overview.yards.get(yard)||{removed:0,picked:0};
            item.removed+=event.removed;item.picked+=event.picked;overview.yards.set(yard,item);
          }
        }
        if(options.details&&['WCB','SFT','JDL','UNS','WR','OTH','CBR','WCY'].includes(code)&&api.generic(code,body))
          warn('detail','Detalhe o motivo de '+code+' além da frase padrão.',code);
      }
      sourceLine='';
      for(const field of ['LOAD','DISCH'])if(heavy[field]>(values[field]||0))
        warn('heavy-total',heavy[field]+' em excesso e '+(values[field]||0)+' em '+field+'. Confira o lançamento.','HLT',field);
      const intervals=r.extra.intervals||[],covered=new Set(),discounted=new Set();
      let overlap=false;
      for(const {code,start,end} of intervals)for(let i=start;i<end;i++){
        if(covered.has(i))overlap=true;
        covered.add(i);
        if(options.discount?.includes(code))discounted.add(i);
      }
      if(overlap)warn('overlap','Há intervalos sobrepostos. O tempo sem repetição é de '+covered.size+' min.');
      for(const [code,items] of groupBy(intervals,i=>i.code)){
        const duration=sum(items,i=>i.end-i.start);
        if(duration!==minutes[code])warn('interval',code+' tem '+duration+' min nos intervalos e '+(minutes[code]??0)+' min no Excel.',code,code);
      }
      r.discount=discounted.size+sum((options.discount||[]).filter(c=>!intervals.some(i=>i.code===c)),c=>minutes[c]||0);
      const limit=options.max?.[equipment.slice(0,3)];
      if(r.n4.length){
        if(r.n4.some(e=>e.eq!==equipment))warn('n4-crane','Equipamento diferente do arquivo N4. Confira o terno.','','equipment');
        else for(const e of r.n4)if(e.bay)r.places.add(operational(e.bay));
        for(const field of ['LOAD','DISCH']){
          const count=r.n4.filter(e=>e.code===field).length;
          if(count!==(values[field]||0))warn('n4-count',field+' · '+(values[field]||0)+' na grade e '+count+' no N4. Confira se a importação está completa.','',field);
        }
      }
      if(allowed.size){
        for(const bay of new Set([...r.places,...r.routes.flatMap(m=>[m.from,m.to])]))if(!allowed.has(bay))
          warn('bay-map','Bay '+bay+' fora da lista informada para o navio.');
      }
      if(limit&&moves>limit*(1-Math.min(60,r.discount)/60))warn('productivity',moves+' movimentos acima da referência de '+limit+' por hora para '+equipment+'.');
    }
    for(const r of records)if(r.data)inspect(r);

    const hatch=api.hatchBalances(records,options.initial,operational);
    overview.hatch=hatch;
    const activeRecords=records.filter(r=>r.data);
    const opened=new Map(hatch.bays.map(b=>[b.bay,b.initial||0]));
    for(const [,batch] of groupBy(activeRecords,r=>r.time)){
      const events=batch.flatMap(r=>r.lines.filter(l=>l.code==='HCT').flatMap(l=>api.parseHatchMovements(l.line))).map(e=>({...e,bay:operational(e.bay)}));
      for(const e of events)if(e.bay&&e.action==='opened')opened.set(e.bay,(opened.get(e.bay)||0)+e.quantity);
      for(const r of batch)for(const bay of new Set(r.n4.filter(e=>e.eq===r.equipment&&e.bay&&e.tier>=2&&e.tier<80).map(e=>operational(e.bay)))){
        if(!opened.get(bay))flag(r,'warn','n4-hold','N4 · porão na bay '+bay+' sem abertura registrada nessa bay. Confira bays vizinhas e saldo inicial.','HCT');
      }
      for(const e of events)if(e.bay&&e.action==='closed')opened.set(e.bay,Math.max(0,(opened.get(e.bay)||0)-e.quantity));
    }
    // Pistas de onde a abertura pode ter ficado sem registro, da mais forte para a mais fraca.
    function shortageClues(bay,time){
      const clues=[],used=new Set();
      const add=(r,text)=>{if(!r||used.has(r.key)||clues.length>=6)return;used.add(r.key);clues.push({r,text});};
      const before=records.filter(r=>r.time<=time).sort((a,b)=>b.time-a.time);
      for(const r of before){
        const hold=r.n4?.some(e=>e.eq===r.equipment&&e.bay&&operational(e.bay)===bay&&e.tier>=2&&e.tier<80);
        if(hold&&!r.total?.openBays?.includes(bay))add(r,'N4 mostra porão na bay '+bay+' sem abertura lançada');
      }
      for(const r of before.filter(r=>r.data&&r.time<time))
        if(r.places.has(bay)&&!r.total.openBays.includes(bay))add(r,'Trabalhou na bay '+bay+' sem abertura lançada');
      // Bays que ficaram abertas sem fechamento até essa hora: a abertura pode ter sido lançada com a bay errada.
      const balance=new Map(Object.entries(options.initial||{}).map(([b,n])=>[operational(b),n]));
      const lastOpen=new Map();
      for(const e of hatch.events.filter(e=>e.bay&&e.time<=time)){
        const n=balance.get(e.bay)||0;
        if(e.action==='opened'){balance.set(e.bay,n+e.quantity);lastOpen.set(e.bay,e);}
        else balance.set(e.bay,Math.max(0,n-e.quantity));
      }
      const near=[...balance].filter(([b,n])=>n>0&&b!==bay&&Math.abs(Number(b)-Number(bay))<=8)
        .sort((a,b)=>Math.abs(Number(a[0])-Number(bay))-Math.abs(Number(b[0])-Number(bay)));
      for(const [other,n] of near){
        const e=lastOpen.get(other),r=e&&activeRecords.find(x=>x.time===e.time&&x.gang===e.gang);
        add(r,'Bay '+other+' ficou com '+n+' aberta'+(n>1?'s':'')+' sem fechamento · confira se era a bay '+bay);
      }
      return clues;
    }
    for(const {bay,closed,available,time} of hatch.shortages){
      const involved=activeRecords.filter(r=>r.time===time&&r.total.closedBays.includes(bay));
      const history=activeRecords.filter(r=>r.time<time&&r.places.has(bay)&&r.total.codes.HCT);
      const clues=shortageClues(bay,time);
      const opened=hatch.events.some(e=>e.bay===bay&&e.action==='opened'&&e.time<=time);
      const issue=flag(involved[0],options.historyComplete&&!hatch.unknown?'error':'warn','shortage',
        'Bay '+bay+' · '+closed+' fechadas para '+available+' abertas até essa hora. Confira o saldo inicial e as aberturas.','HCT','',[...involved,...history],true);
      if(issue){
        issue.clues=clues;issue.stock={kind:'hatch',bay,moved:closed,available};
        if(!opened&&!options.initial?.[bay])issue.hint='Nenhuma abertura da bay '+bay+' antes. Se a tampa já estava aberta ao assumir o navio, informe o saldo inicial em Critérios.';
      }
    }
    // Baixas que o conferente pode ter dado no guindaste errado: não servem de prova da bay.
    const suspects=new Set();
    // N4 · movimentos baixados no guindaste errado: poucos movimentos numa bay longe de
    // onde o terno trabalhava, numa bay que outro guindaste do navio trabalhava na mesma hora.
    {
      const byGang=new Map(records.map(r=>[r.gang+'@'+r.time,r]));
      const eqName=eq=>String(eq||'').replace(/^([A-Z]+)(\d+)$/,'$1 $2');
      const clockOf=t=>new Date(t).toISOString().slice(11,16);
      const profile=(gang,time,skip)=>{
        const m=new Map();
        for(const t of [time-hourMs,time,time+hourMs])for(const e of byGang.get(gang+'@'+t)?.n4||[]){
          if(!e.bay||skip?.has(e.id))continue;
          const b=Number(operational(e.bay));m.set(b,(m.get(b)||0)+1);
        }
        return m;
      };
      for(const r of records){
        if(!r.equipment||!r.n4?.length||r.n4.some(e=>e.eq!==r.equipment))continue;
        const total=[...profile(r.gang,r.time).values()].reduce((a,b)=>a+b,0);
        if(total<6)continue;
        const own=new Map();
        for(const e of r.n4){if(!e.bay)continue;const b=Number(operational(e.bay));if(!own.has(b))own.set(b,[]);own.get(b).push(e);}
        for(const [bay,list] of own){
          if(list.length>Math.max(8,total*0.35))continue;
          const rest=profile(r.gang,r.time,new Set(list.map(e=>e.id)));
          if([...rest.keys()].some(b=>Math.abs(b-bay)<=4))continue;
          const other=records.filter(s=>s.time===r.time&&s.gang!==r.gang&&s.equipment&&s.equipment!==r.equipment)
            .map(s=>{let n=0;for(const [b,c] of profile(s.gang,s.time))if(Math.abs(b-bay)<=2)n+=c;return {s,n};})
            .filter(c=>c.n>=3).sort((a,b)=>b.n-a.n)[0];
          if(!other)continue;
          const s=other.s,times=list.map(e=>e.t).sort((a,b)=>a-b);
          const span=times.length>1?clockOf(times[0])+'–'+clockOf(times.at(-1)):clockOf(times[0]);
          const issue=flag(r,'warn','n4-wrong-crane','N4 · '+list.length+(list.length>1?' movimentos':' movimento')+' do '+eqName(r.equipment)+' na bay '+bay+' ('+span+') '+(list.length>1?'parecem':'parece')+' do '+eqName(s.equipment)+' ('+s.gang+'º terno), que trabalhava essa bay. Confira a baixa no equipamento.','','equipment',[s]);
          if(issue&&!issue.checked)for(const e of list)suspects.add(e.id);
          if(issue)issue.fix={ship:r.id,from:r.key,to:s.key,ids:list.map(e=>e.id),toEq:s.equipment,toGang:s.gang,bay,label:eqName(s.equipment)};
        }
      }
    }
    for(const bay of hatch.bays){
      const involved=activeRecords.filter(r=>r.total.openBays.includes(bay.bay)||r.total.closedBays.includes(bay.bay));
      if(new Set(involved.map(r=>r.gang)).size>1)overview.shared.push(bay.bay);
      if(final&&bay.open){
        const target=involved.at(-1)||current[0];
        flag(target,'warn','open-end','Bay '+bay.bay+' · saldo de '+bay.open+' em aberto no encerramento.','HCT','',involved);
      }
    }
    {
      const gear={balance:Number(options.gear)||0,down:0,up:0,unmatched:0};
      const entries=activeRecords.filter(r=>r.boxes.length);
      for(const [,rows] of groupBy(entries,r=>r.time)){
        const boxes=rows.flatMap(r=>r.boxes);
        const down=sum(boxes.filter(b=>b.down),b=>b.qty),up=sum(boxes.filter(b=>!b.down),b=>b.qty);
        overview.missingBoxes+=sum(boxes,b=>b.missing);
        gear.down+=down;gear.up+=up;gear.balance+=down-up;
        if(gear.balance<0){
          gear.unmatched-=gear.balance;
          const short=flag(rows.find(r=>r.boxes.some(b=>!b.down)),'warn','gear-stock',
            'Saldo insuficiente para o embarque. Gearboxes em falta: '+(-gear.balance)+'. Confira o saldo inicial.','GBM','',entries.filter(e=>e.time<=rows[0].time),true);
          if(short)short.stock={kind:'gear',moved:up,available:up+gear.balance};
          gear.balance=0;
        }
      }
      overview.gear=gear;
      if(final&&gear.balance)flag(entries.at(-1)||current[0],'warn','gear-end',gear.balance+(gear.balance===1?' gearbox ainda em terra.':' gearboxes ainda em terra.'),'GBM','',entries);
    }
    // Process positions by crane, not gang. A bay used during a shift may be
    // either endpoint of a recorded move. Phrase grouping is not a clock.
    const positions=new Map(Object.entries(options.positions||{}).map(([eq,bay])=>[eq,{bay:operational(bay)}]));
    // Caminho real do guindaste na hora, pelo Move Event. Um movimento isolado no meio
    // de outra bay não conta como translado.
    const n4Path=(r,eq)=>{
      if(!r.n4?.length||r.n4.some(e=>e.eq!==eq))return [];
      const runs=[];
      const add=(bay,t,n)=>{const p=runs.at(-1);if(p?.bay===bay){p.end=t;p.n+=n;}else runs.push({bay,start:t,end:t,n});};
      const trusted=r.n4.filter(e=>e.bay&&!suspects.has(e.id)).sort((a,b)=>a.t-b.t);
      for(const e of trusted)add(operational(e.bay),e.t,1);
      // Foi e voltou em poucos minutos: o guindaste não anda tão rápido.
      const quick=(p,i)=>{
        const a=runs[i-1],b=runs[i+1];
        return a&&b&&a.bay===b.bay&&p.n<=3&&(p.n===1||p.start-a.end<5*60000&&b.start-p.end<5*60000);
      };
      const kept=runs.filter((p,i)=>!quick(p,i));
      for(const p of runs)if(!kept.includes(p)&&Math.abs(Number(p.bay)-Number(kept[0]?.bay))>4){
        const near=runs[runs.indexOf(p)-1].bay;
        flag(r,'warn','n4-wrong-crane','N4 · '+p.n+(p.n>1?' movimentos':' movimento')+' do '+eq+' na bay '+p.bay+' às '+new Date(p.start).toISOString().slice(11,16)+', no meio da bay '+near+'. Não daria tempo de ir e voltar. A baixa foi no equipamento certo?','','equipment');
      }
      runs.length=0;
      for(const p of kept){const q=runs.at(-1);if(q?.bay===p.bay){q.end=p.end;q.n+=p.n;}else runs.push({...p});}
      return runs;
    };
    const lastKnown=new Map(positions),uncertain=new Set(),started=new Set(),lastRow=new Map();
    overview.uncertain=uncertain;
    for(const [time,rows] of groupBy(all.filter(r=>r.data),r=>r.time)){
      const ours=rows.filter(r=>r.id===ship.id);
      for(const [eq,list] of groupBy(rows.filter(r=>r.equipment),r=>r.equipment)){
        const local=list.filter(r=>r.id===ship.id);
        // Trabalho anterior em outro navio não invalida a posição de partida neste navio.
        if(!local.length){
          if(started.has(eq)){positions.delete(eq);lastKnown.delete(eq);uncertain.delete(eq);}
          continue;
        }
        started.add(eq);
        if(list.length>1){
          // Saiu de um terno e entrou no outro, com os dois horários lançados: está certo.
          const moved=list.length===2&&['SAIU','ENTROU'].every(c=>list.some(r=>r.mph?.change===c));
          if(!moved)flag(local[0],'warn','crane-share',eq+' aparece em '+list.map(r=>(r.id===ship.id?'':r.owner+' · ')+r.gang+'° terno').join(' e ')+' na mesma hora. Confira a troca.','','equipment',list);
          positions.delete(eq);lastKnown.delete(eq);uncertain.add(eq);continue;
        }
        // O equipamento pode trocar de terno ou parar no meio da operação. Nos dois casos
        // a bay anterior não prova onde ele recomeça: a sequência parte do zero.
        const r=local[0],before=lastRow.get(eq);
        lastRow.set(eq,r);
        if(before&&(before.gang!==r.gang||time-before.time>hourMs)){positions.delete(eq);lastKnown.delete(eq);uncertain.delete(eq);}
        const last=positions.get(eq),links=last?.record?[last.record]:[];
        const used=new Set(r.places),path=n4Path(r,eq);
        if(path.length){
          // Com N4 não há dedução: só falta conferir se cada mudança de bay foi lançada,
          // nesta hora ou na anterior.
          const roads=[...r.routes,...(last?.record?.routes||[])],missing=[];
          const linked=(from,to)=>{
            const seenBays=new Set([from]);
            for(const bay of seenBays)for(const m of roads)if(m.from===bay)seenBays.add(m.to);
            return seenBays.has(to);
          };
          const walk=[...(last?[{bay:last.bay}]:[]),...path];
          walk.slice(1).forEach((p,i)=>{
            if(p.bay!==walk[i].bay&&!linked(walk[i].bay,p.bay))missing.push(walk[i].bay+' → '+p.bay+' às '+new Date(p.start).toISOString().slice(11,16));
          });
          if(missing.length)flag(r,'warn','missing-move',eq+' · o N4 mostra bay '+missing.join(', ')+'. Faltou lançar o translado?','CMO','',links);
          const known=new Set([...walk.map(p=>p.bay),...r.n4.filter(e=>e.bay).map(e=>operational(e.bay)),...roads.flatMap(m=>[m.from,m.to])]),outside=[...used].filter(b=>!known.has(b));
          if(outside.length&&!missing.length)flag(r,'warn','missing-move',eq+' · bay '+path.map(p=>p.bay).join(' / ')+' → '+outside.join(' / ')+'. Possível translado sem CMO.','CMO','',links);
          const end=path.at(-1).bay,leaving=r.routes.find(m=>m.from===end&&!path.some(p=>p.bay===m.to));
          const place={bay:leaving?.to||end,record:r};
          positions.set(eq,place);lastKnown.set(eq,place);uncertain.delete(eq);
          continue;
        }
        const reachable=new Set(last?[last.bay]:[]);
        let at=last?.bay;
        if(r.routes.length){
          // An hourly batch may list a return trip after the next departure.
          // A continuous itinerary needs a connected graph and balanced endpoints.
          const balance=new Map(),adjacent=new Map();
          for(const {from,to} of r.routes){
            for(const [a,b,delta] of [[from,to,1],[to,from,-1]]){
              reachable.add(a);
              balance.set(a,(balance.get(a)||0)+delta);
              if(!adjacent.has(a))adjacent.set(a,new Set());
              adjacent.get(a).add(b);
            }
          }
          const starts=[...balance].filter(([,n])=>n>0),ends=[...balance].filter(([,n])=>n<0);
          const origin=at||starts[0]?.[0]||r.routes[0].from;
          const visited=new Set([origin]);
          for(const bay of visited)for(const next of adjacent.get(bay)||[])visited.add(next);
          const chain=starts.length===1&&starts[0][1]===1&&starts[0][0]===origin;
          const joined=new Set([starts[0]?.[0]]);
          for(const bay of joined)for(const next of adjacent.get(bay)||[])joined.add(next);
          // Os translados da hora fecham entre si; só falta a ligação com a bay anterior.
          if(last?.record&&starts.length===1&&starts[0][1]===1&&starts[0][0]!==at&&joined.size===adjacent.size){
            const start=starts[0][0];
            flag(r,'warn','continuity',eq+' · estava na bay '+at+' às '+label(last.record.time)+' e o translado sai da bay '+start+'. Faltou lançar '+at+' → '+start+'?','CMO','',links);
            reachable.delete(at);
            at=ends[0]?.[0];
          }else if(visited.size!==reachable.size||(!chain&&ends.length)){
            flag(r,'warn','continuity',eq+' · '+(at?'última posição na bay '+at+'. ':'')+'Confira os translados '+r.routes.map(m=>m.from+' → '+m.to).join(', ')+'. Não formam uma sequência contínua.','CMO','',links);
            at=undefined;
          }else at=ends[0]?.[0]||at;
        }
        if(!reachable.size&&used.size===1)at=[...used][0];
        const outside=[...used].filter(b=>!reachable.has(b));
        if((reachable.size&&outside.length)||(!reachable.size&&used.size>1)){
          const where=reachable.size?'bay '+[...reachable].join(' / ')+' → '+outside.join(' / '):'bays '+outside.join(' / ');
          const code=r.lines.find(l=>['HCT','HLT','GBM'].includes(l.code)&&bayList(l.body).some(b=>outside.includes(operational(b))))?.code;
          const lost=flag(r,'warn','missing-move',eq+' · '+where+'. Possível translado sem CMO.',code||'CMO','',links);
          if(lost)lost.move={from:last?.bay||null,used:[...used],outside};
          at=undefined;
        }
        if(at&&(used.size||r.routes.length))positions.set(eq,{bay:at,record:r});
        else if(used.size||r.routes.length||r.total.moves||(r.moves&&last?.record))positions.delete(eq);
        if(used.size||r.total.moves||r.total.codes.HCT||r.total.codes.HLT){
          if(positions.get(eq)?.record===r&&r.total.moves===r.routes.length){
            lastKnown.set(eq,positions.get(eq));uncertain.delete(eq);
          }else{
            positions.delete(eq);lastKnown.delete(eq);uncertain.add(eq);
          }
        }
      }
      const work=ours.flatMap(r=>[...r.places].map(bay=>({bay,r})));
      for(const [bay,list] of groupBy(work,item=>item.bay)){
        const linked=list.map(item=>item.r);
        if(new Set(linked.map(r=>r.equipment).filter(Boolean)).size<2)continue;
        const onlyHatches=linked.every(r=>r.total.codes.HCT&&!r.total.codes.HLT&&!r.total.gbm&&!r.extra.bays?.length);
        if(onlyHatches&&linked.some(r=>r.total.openBays.includes(bay))&&linked.some(r=>r.total.closedBays.includes(bay)))continue;
        flag(linked[0],'warn','bay-share','Bay '+bay+' com atividade de '+linked.map(r=>r.equipment).join(' e ')+'. Confira os horários.','','',linked);
      }
      if(options.commonWeather&&ours.some(r=>r.total.codes.WTH)&&ours.some(r=>r.moves&&!r.total.codes.WTH))
        flag(ours.find(r=>r.total.codes.WTH),'warn','weather','Clima registrado em apenas parte dos ternos com atividade.','WTH','',ours);
      for(const [line,list] of groupBy(ours.flatMap(r=>r.lines.filter(l=>['WCH','CMO','HLT','GBM'].includes(l.code)).map(l=>({...l,r}))),l=>normalized(l.line))){
        if(new Set(list.map(l=>l.r.gang)).size>1)flag(list[0].r,'warn','shared-line','Mesma ocorrência de '+list[0].code+' em mais de um terno. Confira se houve duplicação.',list[0].code,'',list.map(l=>l.r));
      }
    }
    // Na hora aberta, o equipamento pode já estar em outro terno.
    for(const r of records)if(r.id===ship.id&&r.equipment&&r.time===stamp(schedule)){
      const from=lastKnown.get(r.equipment)?.record||lastRow.get(r.equipment);
      if(from&&from.gang!==r.gang){positions.delete(r.equipment);lastKnown.delete(r.equipment);uncertain.delete(r.equipment);}
    }
    for(const [eq,pos] of positions)overview.places[eq]=pos;
    const hasContainers=r=>r.moves>0||r.mph.load2>0||r.mph.disch2>0;
    for(const [,rows] of groupBy(activeRecords,r=>r.gang)){
      const first=rows.find(hasContainers);
      if(!first)continue;
      for(const r of rows){
        if(r===first)break;
        if((r.equipment||r.row.totalMinutes)&&!r.row.minutes.HSC)
          flag(r,'warn','before-first','Registro anterior ao primeiro contêiner ('+dateLabel(first.time)+' · '+label(first.time)+'). Confira o FIRST CNTR no Excel e mantenha o horário real da atividade.','','',[first]);
      }
    }
    overview.lastKnown=lastKnown;
    for(const [,rows] of groupBy(records,r=>shiftKey(r)+'/'+r.gang)){
      const filled=rows.filter(r=>r.data);
      if(!filled.length&&!rows[0].work)continue;
      const first=filled[0],last=filled.at(-1);
      const service=filled.filter(r=>r.total.codes.HSC||r.row.minutes.HSC>0);
      const firstMove=filled.find(hasContainers);
      if(options.requireHsc&&!service.length&&firstMove&&firstMove.time<=now)
        flag(firstMove,'warn','missing-hsc','Sem passagem de serviço na primeira hora com carga ou descarga.','HSC','',rows);
      for(const r of service){
        if(r!==service[0]||r.total.codes.HSC>1)flag(r,'warn','repeat-hsc','Mais de uma passagem de serviço na escala.','HSC','',service);
        if(firstMove&&r!==firstMove)
          flag(r,'error','hsc-position','O Excel espera HSC em '+label(firstMove.time)+', primeira hora com carga ou descarga do período. Confira a passagem de serviço.','HSC','HSC',[firstMove]);
        else if(!firstMove&&(final||rows.at(-1).time<now))
          flag(r,'warn','hsc-no-move','HSC em período sem carga ou descarga registrada. Confira os movimentos.','HSC','HSC',rows);
      }
      for(const r of rows){
        if(!r.data&&r.time<now){
          if(r.work&&r.hour>=r.work.start&&r.hour<=r.work.end)
            flag(r,'warn','work-empty','Hora ativa sem produção ou justificativa.');
          else if(!r.work&&r.hour>first?.hour&&r.hour<last?.hour)
            flag(r,'warn','gap','Hora vazia entre dois horários com registros.','','',[first,last]);
        }
        if(r.data&&r.total.removed&&(final||rows.at(-1).time<now||last.hour===5)){
          const later=filled.filter(s=>s.time>=r.time);
          if(sum(later,s=>s.row.values.LOAD||0)<r.total.picked)
            flag(r,'warn','yard-load','WCH indica '+r.total.picked+' unidades a pegar. Confira a carga deste terno até o fim da escala.','WCH','LOAD',later);
        }
      }
    }
    for(const [,rows] of groupBy(activeRecords,r=>r.gang)){
      let prev;
      for(const r of rows){
        if(prev&&r.equipment&&prev.equipment&&prev.equipment!==r.equipment&&(r.current||final))
          overview.changes.push({r,from:prev.equipment,to:r.equipment});
        if(prev&&r.time===prev.time+hourMs){
          const continued=r.lines.length&&r.lines.every(({code})=>r.extra.intervals?.some(i=>i.code===code&&i.start===0)&&prev.extra.intervals?.some(i=>i.code===code&&i.end===60));
          if(!continued&&r.text.trim()&&normalized(prev.text)===normalized(r.text)&&JSON.stringify(prev.row.values)===JSON.stringify(r.row.values)&&JSON.stringify(prev.row.minutes)===JSON.stringify(r.row.minutes))
            flag(r,'warn','repeat','Texto e valores idênticos aos da hora anterior. Confira se a ocorrência continuou.','','',[prev]);
          // Minutos fora da operação (GUT) não contam como queda: compara o ritmo do tempo trabalhado.
          const idle=Math.max(r.mph.outside||0,r.mph.gut||0),worked=60-idle;
          // Voltar ao ritmo normal depois de uma hora muito boa não é queda.
          const usual=rows.filter(x=>x!==r&&x!==prev&&x.moves&&x.equipment===r.equipment&&Math.abs(x.time-r.time)<=6*hourMs).map(x=>x.moves).sort((a,b)=>a-b);
          const normal=usual.length>2&&r.moves*60/worked>=usual[Math.floor(usual.length/2)]*.7;
          if(!normal&&r.equipment===prev.equipment&&prev.moves>=10&&worked>0&&r.moves*60/worked<prev.moves/2&&!r.text.trim()&&!r.row.totalMinutes)
            flag(r,'warn','drop','Produção caiu de '+prev.moves+' para '+r.moves+' sem ocorrência registrada'+(idle?', mesmo descontando '+excel.format(idle)+' de GUT':'')+'.','','',[prev]);
        }
        prev=r;
      }
    }
    const scope=final?records:current;
    for(const [,list] of groupBy(scope.filter(r=>r.data),r=>r.gang+'/'+r.equipment)){
      const count=list.length,moves=sum(list,r=>r.moves),minutes=count*60-sum(list,r=>r.discount);
      overview.productivity.push({gang:list[0].gang,equipment:list[0].equipment,count,moves,
        load:sum(list,r=>r.row.values.LOAD||0),disch:sum(list,r=>r.row.values.DISCH||0),
        gross:moves/count,net:options.discount?.length&&minutes>0&&list.every(r=>r.discount<=60)?moves*60/minutes:null});
    }
    issues.sort((a,b)=>Number(a.checked)-Number(b.checked)||Number(a.level==='warn')-Number(b.level==='warn')||a.r.time-b.r.time||a.r.gang-b.r.gang);
    const pending=issues.filter(i=>!i.checked&&!i.soft);
    const finalId=signature([signatureOf(activeRecords),settingsSignature,issues.map(i=>[i.id,i.checked]),shiftKey(schedule),ship.gangs,options.windows,later]);
    return {current,overview,issues,pending,inherited:inherited.filter(i=>!i.checked),handover:taken,prior,finalId,options,records,later};
  }
  // Cache da análise: trocar de linha ou de hora reaproveita o resultado enquanto
  // nenhum dado mudar. Qualquer gravação de dados do VOS, digitação ou evento de
  // sincronização invalida tudo. A prévia de importação nunca usa o cache.
  let dataVersion=0;
  const cache=new Map();
  const uiState=/^vos-(schedule-selection|last-work|expanded-ships|error-log|safety|jbs)/;
  const bump=()=>{dataVersion++;cache.clear();};
  for(const method of ['setItem','removeItem','clear']){
    const original=Storage.prototype[method];
    Storage.prototype[method]=function(...args){
      if(this===window.localStorage&&!(method!=='clear'&&uiState.test(String(args[0]))))bump();
      return original.apply(this,args);
    };
  }
  window.addEventListener('storage',bump);
  for(const name of ['input','change'])document.addEventListener(name,bump,true);
  for(const name of ['vos-records-synced','vos-rates-updated','vos-analysis-settings','vos-equipment-updated','vos-fleet-updated','vos-ship-removed'])window.addEventListener(name,bump);
  function analyze(ship,schedule,final=false,preview,through=Infinity){
    if(preview)return compute(ship,schedule,final,preview,through);
    const now=stamp(api.brasiliaSchedule());
    const key=JSON.stringify([dataVersion,now,ship,schedule.date,schedule.shift,!!final,through]);
    if(cache.has(key))return cache.get(key);
    const result=compute(ship,schedule,final,preview,through);
    if(cache.size>60)cache.delete(cache.keys().next().value);
    cache.set(key,result);
    return result;
  }
  // Períodos do navio com algum lançamento, do mais antigo ao mais novo.
  function slotsOf(ship){
    const slots=new Map(),texts=api.texts(),manual=read('vos-valores-excel-v1');
    for(const key of new Set([...Object.keys(texts),...Object.keys(manual)])){
      const r=(texts[key]?.trim()||Object.keys(manual[key]||{}).length)&&decode(key);
      if(r&&r.id===ship.id&&!slots.has(shiftKey(r)))slots.set(shiftKey(r),{date:r.date,shift:r.shift,time:stamp({...r,hour:0})});
    }
    return [...slots.values()].sort((a,b)=>a.time-b.time);
  }
  // A conta única do navio inteiro. Fechar VOS, o número do menu, a passagem de turno e a
  // IA leem daqui: o que falta (todo), os palpites (notes), o que já foi conferido e o que
  // veio de outra equipe. Não depende da escala aberta na tela.
  function whole(ship){
    const now=stamp(api.brasiliaSchedule()),cacheKey='navio'+JSON.stringify([dataVersion,now,ship]);
    if(cache.has(cacheKey))return cache.get(cacheKey);
    const slots=slotsOf(ship),last=slots.at(-1),options=prefs(ship.id);
    // Navio encerrado: com Last Move ou desatracação informados, ou enviado para conferência.
    const over=Boolean(ship.vos?.C15||ship.vos?.C17||ship.review);
    const result={todo:[],notes:[],checked:[],inherited:[],vessel:[],handover:null,options,over,last,hours:0,until:null};
    if(last){
      const model=analyze(ship,{date:last.date,shift:last.shift,hour:0},true),running=last.time+6*hourMs>now;
      // Tampa e gearbox em aberto só são falta quando o navio acaba; e o que depende do
      // fim da escala espera a escala terminar.
      const early=i=>!over&&['open-end','gear-end'].includes(i.rule)||running&&i.r.time>=last.time&&['hsc-no-move','yard-load'].includes(i.rule);
      const issues=model.issues.filter(i=>!early(i)),filled=model.records.filter(r=>r.data);
      const handover=options.fullCheck?null:model.handover;
      result.inherited=model.inherited.filter(i=>!early(i)&&!i.soft);
      result.handover=model.handover;result.hours=filled.length;result.until=filled.at(-1)?.time??null;
      const review=window.vosStatement?.review?.(ship);
      result.vessel=review?.vessel||[];
      for(const [p,rule,level,message] of review?.own||[]){
        const r={...p,id:ship.id,equipment:p.equipment||p.row?.equipment||''};r.key=keyOf(r);
        const id=signature([r.key,rule,message]),issue={id,r,level,rule,message,code:'',field:'',refs:[r],line:'',soft:rule==='blank',checked:Boolean(options.checked?.[id])};
        if(rule==='blank'&&(r.time>=now||issues.some(i=>i.rule==='gap'&&i.r.key===r.key)))continue;
        // Nome e data do navio valem para tudo, mesmo que outra equipe tenha lançado.
        if(handover!==null&&r.time<handover&&!['ship-name','start-guess'].includes(rule)){if(!issue.soft&&!issue.checked)result.inherited.push(issue);}
        else issues.push(issue);
      }
      issues.sort((a,b)=>Number(a.level==='warn')-Number(b.level==='warn')||a.r.time-b.r.time||a.r.gang-b.r.gang);
      for(const i of issues)result[i.checked?'checked':i.soft?'notes':'todo'].push(i);
    }
    cache.set(cacheKey,result);
    return result;
  }
  // Uma coisa a resolver pode aparecer em várias horas. Operador é uma pergunta por terno e
  // escala; os outros avisos iguais viram um grupo a partir de três horas.
  function groups(list){
    const map=new Map();
    for(const i of list){
      const k=i.rule==='driver'?'driver|'+i.checked+shiftKey(i.r)+'|'+i.r.gang:[i.checked,i.level,i.rule,i.message].join('|');
      if(!map.has(k))map.set(k,[]);map.get(k).push(i);
    }
    return [...map.values()].flatMap(g=>g.length>2||['driver','outside-vos'].includes(g[0].rule)?[g]:g.map(i=>[i]))
      .sort((a,b)=>list.indexOf(a[0])-list.indexOf(b[0]));
  }
  // Pendências por período, para a faixa de escalas: cada uma no período em que ocorreu.
  function periods(ship,schedule){
    const slots=new Map(slotsOf(ship).map(s=>[shiftKey(s),{...s,errors:0,warnings:0}]));
    const add=r=>{const k=shiftKey(r);if(!slots.has(k))slots.set(k,{date:r.date,shift:r.shift,time:stamp({...r,hour:0}),errors:0,warnings:0});return slots.get(k);};
    if(schedule)add(schedule);
    for(const issue of whole(ship).todo)add(issue.r)[issue.level==='error'?'errors':'warnings']++;
    return [...slots.values()].sort((a,b)=>a.time-b.time);
  }
  const throughHour=(ship,schedule)=>analyze(ship,schedule,false,null,stamp(schedule));
  window.vosAnalysis={noName:'NAVIO SEM NOME',analyze,whole,groups,periods,throughHour,stamp,label,dateLabel,shiftKey,keyOf,decodeKey:decode,fleet,prefs,save,bayFor,reloadSettings:()=>{settings=read(settingsKey);bump();},invalidate:bump,initialHatches:id=>prefs(id).initial||{}};
})();
