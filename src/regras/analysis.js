(() => {
  'use strict';
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Est=window.vosEstado,Val=window.vosValores;
  const {read}=window.vosComum;
  const {hourMs,stamp,label,dateLabel,shiftKey,keyOf,decode}=window.vosPeriodo;
  const regras=window.vosConferencia,{fleet,prefs,bayFor}=window.vosFrota;
  // Palpites: ajudam a revisar, mas não deixam o VOS errado. Vão para Observações, em
  // Conferir VOS, e não contam como pendência em lugar nenhum.
  const soft=new Set(['drop','driver-pace','repeat','productivity','bay-share','weather','shared-line','yard-load','hsc-no-move','bay-map','n4-hold','detail','outside']);
  function signature(data){
    const input=JSON.stringify(data);
    let a=2166136261,b=5381;
    for(let i=0;i<input.length;i++){a=Math.imul(a^input.charCodeAt(i),16777619);b=Math.imul(b,33)^input.charCodeAt(i);}
    return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
  }
  // Each gang has a separate work window for each six-hour shift.
  function collect(ships,ship,schedule,options,final,preview){
    const start=stamp({...schedule,hour:0}),end=start+6*hourMs;
    const texts=Est.texts(), manual=read('vos-valores-excel-v1'), entries=new Map(),events=read('vos-n4-moves-v1');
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
      const owner=active.get(r.id),time=stamp(r),text=Oco.separateOccurrences(texts[key]||'');
      // Another vessel can interrupt the crane's position history between shifts.
      if(r.id!==ship.id&&time<start&&!final){
        rows.push({...r,time,data:true,owner:owner.name,equipment:Val.equipmentFor({id:r.id,gang:r.gang,equipment:owner.equipment?.[r.gang-1]||''},key)});
        continue;
      }
      const total=Oco.summarizeOccurrences(text);
      const base={id:r.id,gang:r.gang,equipment:owner.equipment?.[r.gang-1]||''};
      const row=Val.snapshot(base,key,text,total,true,preview?.get(key));
      const extra=options.extra?.[key]||{};
      const data=row.hasData||Boolean(extra.bays?.length||extra.intervals?.length);
      const lines=text.split('\n').filter(line=>line.trim()).map(raw=>{
        const line=Oco.canonicalLine(raw);
        const m=/^\s*([^:\n]{1,30}?)\s*:\s*(.*)$/.exec(line);
        return {line,code:m?.[1].trim().toUpperCase(),body:m?.[2].trim()||''};
      });
      const moves=(row.values.LOAD||0)+(row.values.DISCH||0);
      const mph=preview?.get(key)?.basis?.mph??window.vosTernos.adjust(key)??{};
      const record={...r,key,time,text,total,row,extra,data,lines,moves,mph,equipment:row.equipment,owner:owner.name,
        current:time>=start,work:options.windows?.[shiftKey(r)]?.[r.gang],places:new Set(extra.bays||[]),routes:[],boxes:[]};
      // Na TROCA, os movimentos do 2º guindaste ficam à parte, como LOAD e DISCH da planilha.
      const second=mph.change==='TROCA'&&mph.second!==record.equipment?mph.second:'';
      record.n4=(events[key]||[]).filter(e=>!second||e.eq!==second);
      record.n4second=second?(events[key]||[]).filter(e=>e.eq===second):[];
      const fingerprint=[key,text,row.values,row.minutes,row.invalid,row.manual,row.automatic,row.equipment,extra,record.work,{...mph,lead:undefined}];
      if(record.n4.length)fingerprint.push(record.n4);
      if(record.n4second.length)fingerprint.push(record.n4second);
      record.fingerprint=signature(fingerprint);
      rows.push(record);
    }
    return {all:rows.sort((a,b)=>a.time-b.time||a.gang-b.gang),later};
  }
  // Alguém mexeu na hora depois de abrir a planilha: já não é só o que veio nela.
  function touched(r){
    const start=Val.importStartOf(r.key),text=Est.texts()[r.key]||'';
    return Object.keys(Val.overrides[r.key]||{}).some(field=>Val.originOf(r.key,field)==='manual')||
      typeof start?.text==='string'&&Oco.separateOccurrences(start.text).trim()!==Oco.separateOccurrences(text).trim();
  }
  function compute(ship,schedule,final=false,preview,through=Infinity){
    const options=prefs(ship.id),ships=fleet(),batch=collect(ships,ship,schedule,options,final,preview);
    const operational=bayFor(ship.id),allowed=new Set(options.allowed?.map(operational));
    const all=batch.all.filter(r=>r.time<=through),later=batch.later;
    const records=all.filter(r=>r.id===ship.id),current=records.filter(r=>r.current);
    const now=stamp(Per.brasilia()),issues=[],seen=new Set();
    const known=new Set([...Est.codes(),...Object.keys(Val.descriptions)]);
    const overview={places:{},yards:new Map(),gear:{},changes:[],productivity:[],shared:[],missingBoxes:0};
    const prior=records.filter(r=>!r.current&&r.data);
    const signatureOf=rows=>signature(rows.map(r=>r.fingerprint));
    const criteria=[options.initial,options.positions,options.historyComplete,options.max,options.allowed,options.requireHsc,options.discount,options.details,options.commonWeather,options.gear];
    if(options.bayGroups?.separate||Object.keys(options.bayGroups?.overrides||{}).length)criteria.push(options.bayGroups);
    const settingsSignature=signature(criteria);
    // O navio é conferido inteiro, não importa quem lançou (regra 6). O que veio da planilha só é identificado.
    const taken=Math.max(Number(ship.vos?.handover)||0,Number(options.handover)||0)||null;
    const before=r=>taken!==null&&r.time<taken&&!touched(r);
    // O "Está certo assim" guarda o texto do aviso. Estes foram reescritos em 30/12/2026: a marca antiga
    // continua valendo porque a identificação ainda usa o texto de antes. Não tirar.
    const textoDaMarca=message=>[
      [/Embarcou (\d+) gearbox(?:es)? a mais do que havia em terra\./,'Saldo insuficiente para o embarque. Gearboxes em falta: $1.'],
      [/movimento no porão da bay (\S+), mas ninguém lançou a abertura da tampa\. Veja também as bays vizinhas\./,'porão na bay $1 sem abertura registrada nessa bay. Confira bays vizinhas e saldo inicial.'],
      [/WTH lançado só em alguns ternos\. Os outros também pararam\?/,'Clima registrado em apenas parte dos ternos com atividade.'],
      [/Duas paradas no mesmo horário\. Sem repetir, dá /,'Há intervalos sobrepostos. O tempo sem repetição é de '],
      [/HCT incompleto: falta dizer se abriu ou fechou, quantas tampas ou a bay\./,'HCT sem ação, quantidade ou bay identificável.'],
      [/Falta o guindaste nesta hora\. Escolha em CRANE\./,'Movimento ou paralisação sem guindaste. Selecione o CRANE.'],
      [/Mais de uma passagem de serviço no período\./,'Mais de uma passagem de serviço na escala.'],
      [/Confira a carga deste terno até o fim do período\./,'Confira a carga deste terno até o fim da escala.']
    ].reduce((t,[novo,antigo])=>t.replace(novo,antigo),message);
    function flag(r,level,rule,message,code='',field='',links=[],carry=false,line=''){
      if(!r||(!final&&!r.current&&!carry))return;
      const refs=[...new Set([r,...links])];
      const id=signature([r.key,rule,code,field,textoDaMarca(message),signatureOf(refs),settingsSignature]);
      if(seen.has(id))return;
      seen.add(id);
      const issue={id,r,level,rule,message,code,field,refs,line,soft:level==='warn'&&soft.has(rule),checked:Boolean(options.checked?.[id]),before:before(r)};
      issues.push(issue);return issue;
    }
    const activeRecords=records.filter(r=>r.data);
    const ctx={ship,schedule,final,options,operational,allowed,all,records,current,activeRecords,now,known,overview,flag};
    // A ordem importa: cada hora traduz as bays que os saldos usam em seguida.
    for(const r of activeRecords)regras.hora(ctx,r);
    ctx.hatch=overview.hatch=Oco.hatchBalances(records,options.initial,operational);
    regras.tampas(ctx);
    ctx.suspects=regras.baixaErrada(ctx);
    regras.tampasAbertas(ctx);
    regras.gearbox(ctx);
    regras.posicoes(ctx);
    regras.primeiroConteiner(ctx);
    regras.escalas(ctx);
    regras.quebra(ctx);
    regras.virada(ctx);
    regras.sequencia(ctx);
    regras.operadores(ctx);
    regras.produtividade(ctx);
    issues.sort((a,b)=>Number(a.checked)-Number(b.checked)||Number(a.level==='warn')-Number(b.level==='warn')||a.r.time-b.r.time||a.r.gang-b.r.gang);
    const pending=issues.filter(i=>!i.checked&&!i.soft);
    const finalId=signature([signatureOf(activeRecords),settingsSignature,issues.map(i=>[i.id,i.checked]),shiftKey(schedule),ship.gangs,options.windows,later]);
    return {current,overview,issues,pending,handover:taken,prior,finalId,options,records,later};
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
    const now=stamp(Per.brasilia());
    const key=JSON.stringify([dataVersion,now,ship,schedule.date,schedule.shift,!!final,through]);
    if(cache.has(key))return cache.get(key);
    const result=compute(ship,schedule,final,preview,through);
    if(cache.size>60)cache.delete(cache.keys().next().value);
    cache.set(key,result);
    return result;
  }
  // Períodos do navio com algum lançamento, do mais antigo ao mais novo.
  function slotsOf(ship){
    const slots=new Map(),texts=Est.texts(),manual=read('vos-valores-excel-v1');
    for(const key of new Set([...Object.keys(texts),...Object.keys(manual)])){
      const r=(texts[key]?.trim()||Object.keys(manual[key]||{}).length)&&decode(key);
      if(r&&r.id===ship.id&&!slots.has(shiftKey(r)))slots.set(shiftKey(r),{date:r.date,shift:r.shift,time:stamp({...r,hour:0})});
    }
    return [...slots.values()].sort((a,b)=>a.time-b.time);
  }
  // A conta única do navio inteiro. Conferir VOS, o número do menu, a passagem de turno e a
  // IA leem daqui: o que falta (todo), os palpites (notes), o que já foi conferido e o que
  // veio de outra equipe. Não depende da escala aberta na tela.
  function whole(ship){
    const now=stamp(Per.brasilia()),cacheKey='navio'+JSON.stringify([dataVersion,now,ship]);
    if(cache.has(cacheKey))return cache.get(cacheKey);
    const slots=slotsOf(ship),last=slots.at(-1),options=prefs(ship.id);
    const records=window.vosRegistros.records(ship),over=window.vosNavio.ended(ship,records);
    const result={todo:[],notes:[],checked:[],vessel:[],handover:null,options,over,last,hours:0,until:null};
    if(last){
      const model=analyze(ship,{date:last.date,shift:last.shift,hour:0},true),running=last.time+6*hourMs>now;
      // Tampa e gearbox em aberto só são falta quando o navio acaba; e o que depende do
      // fim da escala espera a escala terminar.
      const early=i=>!over&&['open-end','gear-end'].includes(i.rule)||running&&i.r.time>=last.time&&['hsc-no-move','yard-load'].includes(i.rule);
      const issues=model.issues.filter(i=>!early(i)),filled=model.records.filter(r=>r.data);
      result.handover=model.handover;result.hours=filled.length;result.until=filled.at(-1)?.time??null;
      const review=window.vosNavio.review(ship,records);
      result.vessel=review?.vessel||[];
      for(const [p,rule,level,message] of review?.own||[]){
        const r={...p,id:ship.id,equipment:p.equipment||p.row?.equipment||''};r.key=keyOf(r);
        const id=signature([r.key,rule,message]),issue={id,r,level,rule,message,code:'',field:'',refs:[r],line:'',soft:rule==='blank',checked:Boolean(options.checked?.[id]),before:model.handover!==null&&r.time<model.handover&&!touched(r)};
        if(rule==='blank'&&(r.time>=now||issues.some(i=>i.rule==='gap'&&i.r.key===r.key)))continue;
        issues.push(issue);
      }
      issues.sort((a,b)=>Number(a.level==='warn')-Number(b.level==='warn')||a.r.time-b.r.time||a.r.gang-b.r.gang);
      for(const i of issues)result[i.checked?'checked':i.soft?'notes':'todo'].push(i);
    }
    cache.set(cacheKey,result);
    return result;
  }
  // Está pronto para o servidor? Conta como erro o que o VOS marca como erro e o que a planilha marca com ✖,
  // mesmo que a pessoa tenha respondido "Está certo assim": o Excel não sabe dessa resposta.
  const excelErrors=new Set(['driver','not-requested','crane-share','cntr']);
  const blocks=i=>i.level==='error'||excelErrors.has(i.rule);
  // As três listas da conferência, iguais em Conferir VOS, no painel e no número do menu: o que a planilha
  // marca com ✖, o que vale investigar e o que é só informação. kept: marcado como certo, mas ainda ✖ no Excel.
  const sort=all=>({excel:groups(all.todo.filter(blocks)),look:groups(all.todo.filter(i=>!blocks(i))),info:groups(all.notes),kept:groups(all.checked.filter(blocks))});
  function verdict(all){
    const errors=groups([...all.todo,...all.checked].filter(blocks)).length;
    const warnings=groups([...all.todo.filter(i=>!blocks(i)),...all.notes.filter(i=>i.rule==='blank')]).length+all.vessel.length;
    return {state:!all.hours?'empty':!all.over?'open':errors?'error':warnings?'warn':'ok',errors,warnings,
      yellow:groups(all.todo.filter(i=>i.level==='warn'&&blocks(i))).length,
      kept:groups(all.checked.filter(blocks)).length};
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
  window.vosAnalysis={noName:window.vosNavio.noName,analyze,whole,verdict,sort,groups,periods,throughHour,stamp,label,dateLabel,shiftKey,keyOf,decodeKey:decode,reloadSettings:()=>{window.vosFrota.reload();bump();},invalidate:bump};
})();
