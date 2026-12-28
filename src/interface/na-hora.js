// Na hora do lançamento: escreve sozinho o translado que ficou evidente e pergunta, ali
// mesmo, só o que o VOS não tem como saber. Nunca escreve nem pergunta em hora anterior à
// abertura da planilha: essas ficam só na lista do que falta (regra 6).
(()=>{
  'use strict';
  const Fro=window.vosFrota;
  const Oco=window.vosOcorrencias,Est=window.vosEstado,Per=window.vosPeriodo,Val=window.vosValores;
  const A=window.vosAnalysis,R=window.vosRecords,E=window.vosExcel;
  if(!A||!R||!E)return;
  const auto=new Map(),declined=new Set(),asked=new Map();
  const {equipment:pretty}=window.vosComum;
  const slotOf=key=>Per.decode(key);
  const shipOf=key=>Fro.fleet().find(s=>s.id===slotOf(key)?.id);
  const currentKey=()=>{const c=window.vosEstado.context?.();return c?Per.keyOf({...c,...window.vosEstado.schedule()}):'';};
  const toast=(key,message,actions,sticky)=>{
    asked.set(key,[...(asked.get(key)||[]),message]);
    window.vosSafety?.showToast(message,{level:'info',actions,sticky});
    // Nenhuma resposta em destaque: o VOS não sabe qual é a certa.
    for(const n of document.querySelectorAll('.safety-toast'))if(n.dataset.message===message)n.classList.add('na-hora');
  };
  function clear(key){
    const old=asked.get(key)||[];asked.delete(key);
    for(const n of document.querySelectorAll('.safety-toast'))if(old.includes(n.dataset.message))n.remove();
  }
  function read(key){
    const slot=slotOf(key),ship=shipOf(key);if(!slot||!ship)return null;
    A.invalidate();
    const model=A.throughHour(ship,slot),r=model.records.find(x=>x.key===key);
    return r?{ship,r,issues:model.issues.filter(i=>!i.checked&&i.r.time>=(model.handover||0))}:null;
  }
  // A hora pode já não ser a que está na tela quando a pessoa toca no aviso.
  function write(key,change){
    const before=Est.texts()[key]||'',after=change(before);
    if(after===before)return;
    if(key===currentKey())return R.rewrite(after);
    const plan=window.vosAssistant.snapshot();
    plan.data.texts[key]=after;window.vosAssistant.commit(plan);
  }
  const without=(text,line)=>text.split('\n').filter(l=>l.trim()!==line).join('\n');
  const phrase=(from,to,house)=>'CMO: Translado da bay '+from+' para a bay '+to+(house?', com passagem de casaria':'')+'.';
  const guard=fn=>()=>{try{fn();}catch(e){Est.notify(e.message);}};
  function include(key,routes,automatic){
    const {ship,r}=read(key),ref=/^STS/.test(r.equipment)?Number(localStorage.getItem('vos-casaria-v1:'+ship.id))||0:0;
    const lines=routes.map(([a,b])=>phrase(a,b,ref&&(+a<=ref)!==(+b<=ref)));
    write(key,text=>[text.trimEnd(),...lines].filter(Boolean).join('\n'));
    if(automatic)auto.set(key,{line:lines[0],from:routes[0][0],to:routes[0][1]});
    const time=read(key)?.r.row.minutes.CMO,where=routes.length>1?routes[0].join(' → ')+' → '+routes[1][1]:routes[0].join(' → ');
    const actions=[];
    if(/^STS/.test(r.equipment)&&!ref&&lines.length===1)actions.push(['Teve casaria',guard(()=>{
      const line=phrase(...routes[0],true);
      write(key,text=>text.split('\n').map(l=>l.trim()===lines[0]?line:l).join('\n'));
      if(automatic)auto.set(key,{...auto.get(key),line});
    })]);
    actions.push(['Desfazer',guard(()=>{
      declined.add(key+routes.join('|'));auto.delete(key);
      write(key,text=>lines.reduce(without,text));
    })]);
    toast(key,Per.label(r.time)+' · Translado '+where+' incluído'+(time?' · '+Val.format(time):'')+'.',actions,false);
  }
  function move(key,r,issue){
    const m=issue.move;
    if(!m||r.routes.length||r.row.minutes.CMO||r.mph?.change||r.n4?.length)return;
    const eq=pretty(r.equipment),at=Per.label(r.time)+' · ';
    const ask=(text,options)=>toast(key,at+text,options.map(([label,routes])=>[label,guard(()=>{
      // A frase pode ter mudado desde a pergunta.
      if(!read(key)?.r.routes.length)include(key,routes,false);
    })]),true);
    if(m.from&&m.outside.length===1&&m.used.every(b=>b===m.from||b===m.outside[0])){
      const to=m.outside[0];
      if(declined.has(key+[[m.from,to]].join('|')))return;
      // A bay de onde ele saiu aparece por último: pode ter voltado.
      if(m.used.indexOf(m.from)>m.used.indexOf(to))
        return ask('O '+eq+' foi da bay '+m.from+' para a '+to+' e voltou?',[['Só foi',[[m.from,to]]],['Foi e voltou',[[m.from,to],[to,m.from]]]]);
      return include(key,[[m.from,to]],true);
    }
    if(!m.from&&m.used.length===2){
      const [a,b]=m.used;
      return ask('O '+eq+' trabalhou nas bays '+a+' e '+b+'. Qual foi o translado?',[[a+' → '+b,[[a,b]]],[b+' → '+a,[[b,a]]]]);
    }
    toast(key,at+'O '+eq+' passou pelas bays '+[...new Set([m.from,...m.used].filter(Boolean))].join(', ')+'. Informe o translado.',
      [['Informar',guard(()=>{
        const s=slotOf(key);R.open(shipOf(key),{...s},'','');
        document.querySelector('#phrase-buttons [data-code="CMO"]')?.click();
      })]],true);
  }
  // Troca a quantidade de um único fechamento ou embarque, mantendo o resto da frase.
  function fewer(text,pattern,from,to){
    let found=0;
    const next=text.replace(pattern,(all,head,n,gap,word,s)=>{
      if(+n!==from)return all;found++;
      return head+to+gap+word+(to===1?'':s||(word===word.toUpperCase()?'S':'s'));
    });
    return found===1?next:null;
  }
  const closing=/\b((?:fechamento|fechou|fecharam|fechar|fecha)\s+(?:de\s+)?)(\d+)(\s+)(tampa)(s?)\b/gi;
  function stock(key,r,issue){
    const s=issue.stock;if(!s)return;
    const hatch=s.kind==='hatch',at=Per.label(r.time)+' · ';
    const thing=n=>hatch?(n===1?'tampa':'tampas'):(n===1?'gearbox':'gearboxes');
    const message=at+(hatch?'Bay '+s.bay+': fechou '+s.moved+' '+thing(s.moved)+', mas '+(s.available?'só '+s.available+(s.available===1?' estava aberta.':' estavam abertas.'):'nenhuma estava aberta no VOS.')
      :'Embarcou '+s.moved+' '+thing(s.moved)+', mas '+(s.available?'só '+s.available+' estava em terra.':'nenhuma estava em terra no VOS.'));
    const actions=[[hatch?'Já estava aberta':'Já estava em terra',guard(()=>{
      const now=read(key)?.issues.find(i=>i.stock?.kind===s.kind&&i.stock.bay===s.bay&&i.r.time===r.time);
      if(!now)return;
      const n=now.stock.moved-now.stock.available,id=slotOf(key).id,p=Fro.prefs(id);
      if(hatch){const initial={...p.initial};initial[s.bay]=(Number(initial[s.bay])||0)+n;Fro.save(id,{...p,initial});}
      else Fro.save(id,{...p,gear:(Number(p.gear)||0)+n});
      window.dispatchEvent(new Event('vos-records-synced'));
      Est.notify('Saldo inicial anotado: '+n+' '+thing(n)+(hatch?' na bay '+s.bay:' em terra')+'.');
    })]];
    const text=Est.texts()[key]||'',own=hatch&&s.available>0&&!E.isImported(key)
      &&Oco.summarizeOccurrences(text).closedBays.length===1&&fewer(text,closing,s.moved,s.available);
    if(own)actions.push(['Fechou só '+s.available,guard(()=>write(key,now=>now===text?own:now))]);
    else actions.push(['Rever frase',guard(()=>R.open(shipOf(key),{...slotOf(key)},'',hatch?'HCT':'GBM'))]);
    toast(key,message,actions,true);
  }
  function check(key){
    clear(key);
    let now=read(key);if(!now)return;
    // O translado automático sai se a pessoa lançou o dela ou apagou o motivo dele.
    const mine=auto.get(key);
    if(mine){
      const lines=(Est.texts()[key]||'').split('\n').map(l=>l.trim());
      const others=now.r.routes.length>1||lines.filter(l=>l===mine.line).length>1;
      if(!lines.includes(mine.line))auto.delete(key);
      else if(others||!now.r.places.has(mine.to)){
        let dropped=false;auto.delete(key);
        write(key,text=>text.split('\n').filter(l=>dropped||l.trim()!==mine.line||!(dropped=true)).join('\n'));
        now=read(key);if(!now)return;
      }
    }
    const here=i=>i.r.time===now.r.time&&i.refs.some(x=>x.key===key);
    const lost=now.issues.find(i=>i.rule==='missing-move'&&i.r.key===key);
    const short=now.issues.filter(i=>['shortage','gear-stock'].includes(i.rule)&&here(i));
    if(lost)move(key,now.r,lost);
    for(const i of short)stock(key,now.r,i);
  }
  // Desmarcou o translado na janela da ocorrência: não incluir por conta própria.
  window.vosNaHora={decline:(key,from,to)=>declined.add(key+[[from,to]].join('|'))};
  window.addEventListener('vos-phrase-done',e=>{try{check(e.detail.key);}catch(error){console.error(error);}});
})();
