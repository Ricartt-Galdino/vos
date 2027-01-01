(()=>{
  'use strict';
  const Fro=window.vosFrota;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Val=window.vosValores,Reg=window.vosRegistros,Nav=window.vosNavio;
  const A=window.vosAnalysis,R=window.vosRecords,E=window.vosExcel;
  const {byId:$,el,btn,clock:hhmm}=window.vosComum,ctx=window.vosEstado.context,sc=window.vosEstado.schedule;
  function input(type,value){const n=el('input');n.type=type;n.value=value;return n;}
  function label(text,n){const l=el('label',text);l.append(n);return l;}
  const name=r=>r.gang+'º terno · '+Per.dateLabel(r.time)+' · '+Per.label(r.time);
  const ship=()=>Fro.fleet().find(s=>s.id===ctx()?.id);
  const key=()=>Per.keyOf({...ctx(),...sc()});
  const hour=3600000;
  const {period}=window.vosPeriodo;
  const keys={texts:'vos-hourly-phrases-v1',values:'vos-valores-excel-v1',bases:'vos-calculation-basis-v1',timeline:'vos-equipment-timeline-v1',analysis:'vos-analysis-v1',events:'vos-n4-moves-v1',fleet:'vos-auto-ships-v1',rates:'vos-minutos-v1'};
  function snapshot(){
    const raw={},data={};
    for(const [part,k] of Object.entries(keys)){raw[part]=localStorage.getItem(k);data[part]=JSON.parse(raw[part]||'{}');}
    return {raw,data,context:key()};
  }
  function commit(plan){
    window.vosSafety?.checkpoint('Antes de aplicar lançamentos');
    const {raw,data}=plan;
    if(plan.context!==key()||Object.keys(keys).some(p=>raw[p]!==localStorage.getItem(keys[p])))throw Error('Dados alterados. Confira uma nova prévia.');
    const changed=[];
    try{
      for(const part of ['texts','values','bases','analysis','events','timeline']){
        const value=JSON.stringify(data[part]);
        if(value===(raw[part]||'{}'))continue;
        localStorage.setItem(keys[part],value);changed.push(part);
      }
    }catch{
      for(const p of changed.reverse())raw[p]==null?localStorage.removeItem(keys[p]):localStorage.setItem(keys[p],raw[p]);
      throw Error('Sem espaço para salvar o lote.');
    }
    E.applyImport(data.values,data.bases,data.timeline);R.applyImport(data.texts);
    A.reloadSettings();
    const s=sc();R.switchHour(s.date,s.shift,s.hour);
    window.dispatchEvent(new Event('vos-records-synced'));refresh();
  }
  function intervals(next){
    if(!ctx())return;
    const p=Fro.prefs(ctx().id),k=key(),old=p.extra?.[k];
    if(!old?.intervals?.length&&!next.length)return;
    const extra={...p.extra,[k]:{...old,intervals:next}};
    if(!next.length&&!old?.bays?.length)delete extra[k];
    if(Fro.save(ctx().id,{...p,extra}))return old?.intervals;
  }
  const dialog=el('dialog','','pa-dialog'),body=el('div','','pa-body'),actions=el('div','','pa-actions'),status=el('p','','pa-warning');
  status.setAttribute('role','alert');document.body.append(dialog);
  function show(title){
    const head=el('div','','pa-head'),r={...ctx(),time:Per.stamp(sc())};
    head.append(el('strong',title),btn('Fechar',()=>dialog.close()));
    body.replaceChildren();actions.replaceChildren();status.textContent='';
    dialog.replaceChildren(head,el('small',ctx().name+' · '+name(r)),body,status,actions);
    dialog.setAttribute('aria-label',title);dialog.showModal();dialog.scrollTop=0;
  }
  const error=e=>status.textContent=e.message;
  const toolbar=el('div','','pa-tools'),context=el('div','','pa-context');
  const balance=el('div','','pa-balance');
  const notice=el('div','','pa-notice');notice.setAttribute('role','status');document.body.append(notice);
  let dismissal;
  function notify(message){
    clearTimeout(dismissal);notice.textContent=message;
    dismissal=setTimeout(()=>{notice.textContent='';},4200);
  }
  toolbar.append(context);
  $('phrase-buttons').before(toolbar);
  const guidance=el('div','','n4-guide');
  $('phrase-result').closest('.phrase-editor').append(guidance);
  const minute=60000;
  function guideMoves(r,records,open,resolve){
    guidance.replaceChildren();
    if(!r.n4.length||r.n4.some(e=>e.eq!==r.equipment))return;
    const events=[...r.n4].sort((a,b)=>a.t-b.t);
    for(const b of open){
      const atBay=events.filter(e=>e.bay&&resolve(e.bay)===resolve(b.bay));
      const last=atBay.at(-1);
      if(!last||!(last.tier>=80)||atBay.some(e=>e.t===last.t&&!(e.tier>=80)))continue;
      context.querySelector('[data-close-bay="'+b.bay+'"]')?.remove();
      const close=btn('Deck na bay '+b.bay+' · Conferir fechamento de '+b.open,()=>{
        if(openCode('HCT'))$('hct-form').querySelector('[data-bay="'+b.bay+'"]')?.click();
      },'deck-check');
      close.title='Saldo aberto do navio. Confirme se houve fechamento e confira a quantidade.';
      guidance.append(close);
    }
    // O intervalo sem baixa a conferir, com o que já foi vinculado a ele.
    const gaps=window.vosMovimentos.pending(ship()).filter(g=>g.gang===r.gang&&window.vosIntervalos.home(g)===r.time);
    for(const item of gaps.slice(0,2)){
      const v=item.view,used=v.items.filter(i=>i.here).map(i=>i.code+' de '+i.here+' min').join(' e ');
      const gap=btn('',()=>window.vosMovimentos.review(item),'gap-check');
      gap.append(el('b',hhmm(item.a)+' – '+hhmm(item.b)+' · '+item.length+' min entre baixas'),
        el('span',used?used+' já vinculado. '+(v.rest>1?'Restam ':'Resta ')+v.rest+' min para conferir.':'Sem ocorrência vinculada. Conferir.'));
      const clue=window.vosMovimentos.clue(item);
      if(clue)gap.append(el('em',clue));
      gap.title=item.route+' · Revisar na janela da hora';guidance.append(gap);
    }
    if(gaps.length>2)guidance.append(btn('+ '+(gaps.length-2)+(gaps.length===3?' intervalo':' intervalos'),()=>window.vosMovimentos.review(gaps[2]),'gap-more'));
  }
  // Minutos sem baixa a partir dos quais o intervalo entra na lista, por navio e terno.
  const gapDefault=8,gapKey=id=>'vos-gap-minutes-v1:'+id;
  function gapMinutes(id,gang){
    try{
      const n=JSON.parse(localStorage.getItem(gapKey(id)))?.[gang];
      if(Number.isSafeInteger(n)&&n>0)return n;
    }catch{}
    return gapDefault;
  }
  function saveGapMinutes(id,values){
    localStorage.setItem(gapKey(id),JSON.stringify(values));
  }
  function openCode(code){
    const control=document.querySelector('#phrase-buttons [data-code="'+code+'"]');
    if(control)control.dispatchEvent(new Event('vos-form'));
    else notify('Ative '+code+' em Configurar paralisações para usar este atalho.');
    return Boolean(control);
  }
  function stock(overview){
    $('operation-form').querySelector('input[name="gbm-action"][value="Embarcou"]').checked=true;
    $('gbm-quantity').value=overview.gear.balance;
    $('gbm-quantity').dispatchEvent(new Event('input',{bubbles:true}));
  }
  function guide(code){
    const s=ship();if(!s)return;
    const model=A.throughHour(s,sc()),o=model.overview;
    const form=$(code==='HCT'?'hct-form':'operation-form');
    form.querySelectorAll('.pa-guide').forEach(n=>n.remove());
    const box=el('div','','pa-guide'),hint=el('div','','pa-warning');
    const preview=$(code==='HCT'?'hct-preview':'operation-preview');
    preview.before(box);box.append(hint);
    const operational=Fro.bayFor(s.id);
    let crossing;
    if(code==='CMO'&&/^STS/.test(ctx().equipment)){
      const id='vos-casaria-v1:'+s.id,settings=el('details'),limit=input('number',localStorage.getItem(id)||'');
      limit.min='1';limit.max='999';limit.placeholder='Ex. 42';
      const title=el('summary','Referência da casaria · opcional');
      const note=el('small'),answer=btn('',()=>{
        const choice=form.querySelector('input[name="casaria"][value="'+answer.dataset.answer+'"]');
        choice.click();
      });
      settings.append(title,label('Última bay antes da casaria, em ordem crescente',limit),
        btn('Salvar para este navio',()=>{
          if(!limit.checkValidity()){limit.reportValidity();return;}
          try{
            if(limit.value)localStorage.setItem(id,limit.value);else localStorage.removeItem(id);
            note.textContent=limit.value?'Referência salva.':'Referência removida.';
            check();
          }catch{note.textContent='Não foi possível salvar.';}
        }),note);
      crossing=(from,to)=>{
        const ref=Number(localStorage.getItem(id));
        title.textContent='Casaria · '+(ref?'após a bay '+ref:'definir referência para este navio');
        answer.hidden=!ref||!from||!to||+from===+to;
        if(answer.hidden)return;
        const pass=(+from<=ref)!==(+to<=ref);
        answer.dataset.answer=pass?'Sim':'Não';
        answer.textContent='Sugerido pela referência · '+(pass?'com':'sem')+' passagem de casaria';
      };
      box.append(settings,answer);
    }
    if(code==='GBM'){
      if(o.gear.balance){
        const g=o.gear;
        const origins=new Set(model.records.flatMap(r=>r.boxes.filter(b=>b.down&&b.bay).map(b=>b.bay)));
        box.append(btn('Embarcar '+g.balance+(g.balance===1?' gearbox':' gearboxes'),()=>stock(o)),el('small','Descidas registradas nas bays '+([...origins].join(', ')||'não informadas')));
      }
      if(o.missingBoxes)box.append(el('small',o.missingBoxes+' box(es) faltantes informados no histórico. Confira a condição atual.'));
    }
    if(code==='HCT'||code==='GBM')form.querySelector('fieldset').after(box);
    const value=n=>form.querySelector('[name="'+n+'"]:checked')?.value;
    function check(){
      let msg='';
      if(code==='HCT'&&value('hct-operation')==='Fechamento'&&$('hct-bay').value){
        const qty=o.hatch.bays.find(b=>+b.bay===+operational($('hct-bay').value))?.open||0;
        if(+$('hct-quantity').value>qty)msg='Saldo registrado nesta bay: '+qty+'. Confira o saldo inicial e os outros ternos.';
      }
      if(code==='GBM'&&value('gbm-action')==='Embarcou'){
        const qty=o.gear.balance;
        if(+$('gbm-quantity').value>qty)msg='Apenas '+qty+' em terra nos registros. Confira antes de embarcar.';
      }
      if(code==='CMO'){
        const from=operational($('cmo-from').value),to=operational($('cmo-to').value);
        crossing?.(from,to);
        if(from&&to&&+from===+to)msg='As duas posições pertencem à bay '+from+'. Escolha outra bay para o translado.';
      }
      hint.textContent=msg;
    }
    form.oninput=check;form.onchange=check;check();
  }
  const trail=el('div','','gang-bay-trail'),bays=el('details','','bays-menu'),baysNow=el('summary');
  bays.append(baysNow,trail);baysNow.title='Histórico de bays do terno';
  document.addEventListener('click',e=>{if(!bays.contains(e.target))bays.open=false;});
  window.vosComum.closeOnEscape(bays);
  function showBays(model,r,initial){
    const nav=document.querySelector('.phrase-panel .book-nav');
    if(!nav)return;
    if(!bays.isConnected)nav.append(bays);
    const normalize=Fro.bayFor(r.id),steps=[];
    function push(bay,row){
      if(!bay||steps.at(-1)?.bay===bay)return;
      steps.push({bay,row});
    }
    let uncertain=false;
    for(const row of model.records){
      if(row.gang!==r.gang||row.time>r.time||!row.data)continue;
      const events=row.n4.filter(e=>e.bay&&e.eq===row.equipment).sort((a,b)=>a.t-b.t);
      const places=[...new Set([...row.places].map(normalize).filter(Boolean))];
      const path=[];
      for(const {from,to} of row.routes){
        if(path.at(-1)!==from)path.push(from);
        path.push(to);
      }
      const observed=events.map(e=>normalize(e.bay)).filter((b,i,a)=>b&&b!==a[i-1]);
      let matched=0;
      for(const bay of path)if(observed[matched]===bay)matched++;
      if(observed.length&&matched!==observed.length){
        if(path[1]===observed[0])push(path[0],row);
        for(const bay of observed)push(bay,row);
        uncertain=false;
      }else if(path.length){
        for(const bay of path)push(bay,row);
        uncertain=row.routes.some((move,i)=>i&&move.from!==row.routes[i-1].to);
      }else if(places.length){
        uncertain=places.length>1;
        push(places.join(' / '),row);
      }
    }
    const end=Per.label(r.time);
    const signature=JSON.stringify([r.key,initial,uncertain,steps.map(x=>[x.bay,x.row.time,x.row.equipment])]);
    if(trail.dataset.signature===signature)return;
    trail.dataset.signature=signature;
    baysNow.textContent=steps.length?'Bay '+steps.at(-1).bay:initial?'Bay '+initial+' (inicial)':'Bays';
    trail.replaceChildren(el('strong','Bays · '+r.gang+'º terno'));
    if(!steps.length)trail.append(el('span',initial?'Inicial · '+initial:'Sem bay registrada'));
    steps.forEach(({bay,row},i)=>{
      if(i)trail.append(el('span','→','bay-arrow'));
      const last=i===steps.length-1;
      const chip=el('span',bay+(last?(uncertain?' · conferir ordem':' · última'):''));
      chip.title=row.date.split('-').reverse().join('/')+' · '+Per.label(row.time)+' · '+row.equipment;
      if(last&&!uncertain)chip.className='bay-last';
      trail.append(chip);
    });
    trail.append(el('small','Até '+end));
    // No próximo quadro, junto com o layout que já vai acontecer.
    (window.requestAnimationFrame||(fn=>fn()))(()=>{trail.scrollLeft=trail.scrollWidth;});
  }
  function refresh(){
    const s=ship();if(!s||document.querySelector('.phrase-panel').hidden)return;
    const m=A.analyze(s,sc()),o=A.throughHour(s,sc()).overview,r=m.current.find(x=>x.key===key());
    if(!r)return;
    const location=o.lastKnown.get(r.equipment),pos=location?.bay,open=o.hatch.bays.filter(b=>b.open);
    const initial=Fro.bayFor(s.id)(m.options.positions?.[r.equipment]);
    showBays(m,r,initial);
    const crane=r.equipment||'Sem equipamento';
    const current=location?.record?' · Bay '+pos:o.uncertain.has(r.equipment)?' · Conferir bay':initial&&!pos?' · Bay atual desconhecida':'';
    const start=btn(initial?'Bay inicial · '+initial:'Definir bay inicial',()=>A.openInitialBays(s,r.equipment),'pa-start');
    start.title='Editar as posições iniciais dos equipamentos de '+s.name;
    startSlot.replaceChildren(start);
    context.replaceChildren(el('strong',crane+current));
    for(const b of open){
      const close=btn('Fechar '+b.open+' · bay '+b.bay,()=>{
        if(openCode('HCT'))$('hct-form').querySelector('[data-bay="'+b.bay+'"]')?.click();
      });
      close.dataset.closeBay=b.bay;context.append(close);
    }
    if(o.gear.balance)context.append(btn('Em terra · '+o.gear.balance+(o.gear.balance===1?' gearbox':' gearboxes'),()=>{
      if(openCode('GBM')&&$('gbm-quantity'))stock(o);
    }));
    const events=window.vosMoves?.summary(r,m.records);
    if(events)context.append(events);
    guideMoves(r,m.records,open,Fro.bayFor(s.id));
    const otherBays=[...context.querySelectorAll('[data-close-bay]')].filter(b=>b.dataset.closeBay!==pos);
    if(otherBays.length>1){
      const details=el('details','','other-hatches');
      details.append(el('summary','Tampas abertas em '+otherBays.length+' bays'),...otherBays);
      context.append(details);
    }
    const panel=document.querySelector('.period-stack')||document.querySelector('.sheet-scroll')||document.querySelector('.excel-blocks');if(panel&&panel.nextElementSibling!==balance)panel.after(balance);
    const total=r.row.totalMinutes,unique=new Set(),intervals=r.extra.intervals||[];
    let duration=0;
    for(const i of intervals)for(let t=i.start;t<i.end;t++){unique.add(t);duration++;}
    balance.replaceChildren();
    const bar=el('div','','pa-track');
    for(const [code,min] of Object.entries(r.row.minutes)){
      const seg=el('i');seg.style.width=Math.min(100,min/60*100)+'%';seg.title=code+' · '+min+' min';bar.append(seg);
    }
    balance.append(el('strong',r.moves+(r.mph.load2||0)+(r.mph.disch2||0)+' mov.'),bar,el('span',total+' min registrados'));
    if(total>60)balance.append(el('span','Excesso de '+(total-60)+' min','pa-warning'));
    if(duration>unique.size)balance.append(el('span','Sobreposição · '+(duration-unique.size)+' min','pa-warning'));
    if(total>=60&&r.moves)balance.append(el('span','Confira a produção de '+r.moves+' movimentos.','pa-warning'));
    if(total){
      const detail=el('details');detail.append(el('summary','Detalhar'),el('span',Object.entries(r.row.minutes).map(([c,n])=>c+' '+n+' min').join(' · ')));balance.append(detail);
    }
  }
  let timer;
  // Digitação espera 140 ms; troca de hora atualiza logo após a tela pintar.
  let quietUntil=0;
  function schedule(delay=140){clearTimeout(timer);timer=setTimeout(refresh,Math.max(delay,quietUntil-performance.now()));}
  // Troca de período ou terno: atualiza junto com a grade, antes de ela se mover, e
  // deixa a próxima atualização para depois do movimento (periods.js).
  function settle(ms){clearTimeout(timer);refresh();quietUntil=performance.now()+ms;schedule(ms);}
  for(const event of ['vos-progress-updated','vos-analysis-settings','vos-launch-updated','vos-records-synced','vos-rates-updated'])window.addEventListener(event,()=>schedule());
  window.addEventListener('vos-view',e=>{if(e.detail==='phrases')schedule();else clearTimeout(timer);});
  let lastCrew='';
  window.addEventListener('vos-context',e=>{
    delete trail.dataset.signature;
    // Só limpa os painéis ao trocar de navio ou terno; entre horas o conteúdo é
    // substituído na atualização, sem piscar vazio.
    const crew=e.detail?.id+'/'+e.detail?.gang;
    if(crew!==lastCrew){lastCrew=crew;trail.replaceChildren();context.replaceChildren();guidance.replaceChildren();balance.replaceChildren();}
    schedule(30);
  });

  const stops=['CBR','WCY','WCB','SFT','WTH','JDL','UNS','WR','OTH'];
  const hh=h=>String(h).padStart(2,'0');
  function split(start,end){
    if(!(end>start)||end-start>24*hour)throw Error('Confira o intervalo. O limite é de 24 horas.');
    const slots=[];
    for(let time=Math.floor(start/hour)*hour;time<end;time+=hour)
      slots.push({time,start:Math.max(0,(start-time)/60000),end:Math.min(60,(end-time)/60000)});
    return slots;
  }
  function intervalPlan(s,gangs,code,phrase,start,end,replace){
    const plan=snapshot(),d=plan.data;
    const settings=d.analysis[s.id]??={};settings.extra??={};
    const lines=[];
    if(!gangs.length||!phrase.trim())throw Error('Selecione os ternos e informe a frase.');
    if(!stops.includes(code)||new Set(gangs).size!==gangs.length||gangs.some(g=>!Number.isInteger(g)||g<1||g>5))throw Error('Confira a paralisação e os ternos.');
    const cleaned=phrase.trim().replace(new RegExp('^'+code+'\\s*:\\s*','i'),'').trim();
    if(!cleaned||/^[a-z]{2,4}\s*:/i.test(cleaned))throw Error('Digite apenas a descrição da paralisação, sem outra sigla.');
    if(/[\r\n]/.test(phrase.trim()))throw Error('Use uma única frase para o intervalo.');
    for(const slot of split(start,end))for(const gang of gangs){
      const r=period(s.id,gang,slot.time),k=Per.keyOf(r),prior=d.texts[k]||'',extra=settings.extra[k]??={bays:[],intervals:[]};
      const context={id:s.id,gang,equipment:s.equipment?.[gang-1]||''};
      const before=Val.snapshot(context,k,prior,Oco.summarizeOccurrences(prior),true);
      d.bases[k]??={equipment:before.equipment,rates:E.configuredRates()};
      const list=extra.intervals??=[];
      const mins=slot.end-slot.start,old=before.minutes[code]||0;
      if(list.some(i=>i.start<slot.end&&slot.start<i.end))throw Error(name(r)+' · Já há uma parada nesse intervalo. Confira o início e o fim.');
      if(before.invalid.includes(code))throw Error(name(r)+' · Corrija o tempo de '+code+'.');
      const pattern=new RegExp('^\\s*'+code+'\\s*:','i');
      let entries=prior.split('\n');
      const exists=entries.some(l=>pattern.test(l))||old;
      const substitute=exists&&replace&&!list.some(i=>i.code===code);
      const total=mins+(substitute?0:old);
      if(total>60)throw Error(name(r)+' · '+code+' ultrapassa 60 minutos. Confira o valor anterior.');
      if(substitute)entries=entries.filter(l=>!pattern.test(l));
      const line=code+': '+cleaned;
      if(!entries.includes(line))entries.push(line);
      d.texts[k]=R.groupSameCodes(entries.join('\n').trim());
      (d.values[k]??={})[code]=Val.format(total);
      list.push({code,start:slot.start,end:slot.end});
      lines.push(name(r)+' · '+code+' '+Val.format(old)+' → '+Val.format(total)+(substitute?' · substituir frase e tempo':exists?' · manter anterior':'')+
        (before.totalMinutes-old+total>60?' · soma da hora acima de 60 min':''));
    }
    return {plan,lines};
  }
  // Frases que a equipe já usou, para colocar nas Observações da hora.
  function historyDialog(){
    show('Frases do histórico');
    const code=el('select'),phrase=el('textarea'),history=el('div','','pa-learn');
    for(const c of stops)code.add(new Option(c+' · '+Val.descriptions[c],c));
    code.value='CBR';phrase.rows=2;
    body.append(label('Paralisação',code),label('Frase para o VOS',phrase),history);
    actions.append(btn('Adicionar frase',()=>{
      try{
        if(!phrase.value.trim()||/[\n\r]/.test(phrase.value))throw Error('Informe uma frase em uma linha.');
        const text=$('phrase-result');text.value=R.groupSameCodes([text.value,code.value+': '+phrase.value.trim()].filter(Boolean).join('\n'));
        text.dispatchEvent(new Event('input',{bubbles:true}));dialog.close();
      }catch(e){error(e);}
    },'pa-primary'));
    phrase.oninput=()=>{status.textContent='';};
    async function suggest(){
      const c=code.value;status.textContent='';
      phrase.value=R.phraseFor(c).replace(/^[^:]+:\s*/,'');history.replaceChildren();
      const data=await window.vosLearning(c);
      if(c!==code.value)return;
      const ref=data.patterns.find(p=>p.crane===ctx()?.equipment?.slice(0,3)&&p.samples.length>=3);
      if(ref)history.append(el('small','Mediana no histórico · '+ref.median.toFixed(1)+' min por ocorrência. Confira a duração real.'));
      if(!data.phrases.length)history.append(el('small','Sem exemplos desta sigla. Importe arquivos em Aprendizado.'));
      else history.append(el('small','Exemplos da equipe · selecione e revise antes de usar'));
      for(const g of data.phrases)history.append(btn(g.count+'× · '+g.line,()=>{phrase.value=g.line.replace(/^[^:]+:\s*/,'');status.textContent='';phrase.focus();}));
    }
    code.onchange=suggest;suggest();
  }
  const oldImport=btn('Outros formatos N4',()=>window.vosMoves.open());
  oldImport.id='n4-select-columns';
  const startSlot=el('span','','pa-start-slot');
  // Vão para o menu Mais da linha do navio (painel.js).
  const menu=[startSlot,btn('Frases do histórico',historyDialog),$('open-summary'),$('phrase-edit'),oldImport];
  window.vosEstado.notify=notify;
  window.vosAssistant={menu,stops,gapDefault,gapMinutes,saveGapMinutes,guide,intervals,intervalPlan,split,commit,snapshot,period,ship,label,show,body,status,actions,dialog,error,refresh,settle,name,notify};
})();
