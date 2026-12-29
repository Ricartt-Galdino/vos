// VOS · O que cada aviso do painel "O que falta" consegue resolver ali mesmo.
// Só mostra e prepara: nada é gravado antes do clique da pessoa, que vê a frase e o tempo.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Val=window.vosValores,Fro=window.vosFrota,Lan=window.vosLancamento;
  const P=window.vosAssistant,R=window.vosRecords,F=window.vosFechar;
  const {el,btn,plural}=window.vosComum;
  if(!P||!R||!F)return;
  const arrow=route=>[route[0][0],...route.map(m=>m[1])].join(' → ');
  const day=t=>Per.dateLabel(t).slice(0,5);

  // Caminhos possíveis do guindaste. Vazio quando o VOS não sabe: aí a pessoa abre a hora.
  function paths(issue){
    const {r,move:m,routes}=issue;
    if(issue.rule!=='missing-move'||r.mph?.change)return [];
    // Pelo N4, cada mudança de bay é conhecida. Só vira uma frase por trecho quando os trechos se ligam.
    if(routes?.length)return routes.every((t,i)=>!i||routes[i-1][1]===t[0])?[routes]:[];
    if(!m||r.routes.length)return [];
    if(m.from&&m.outside.length===1&&m.used.every(b=>b===m.from||b===m.outside[0])){
      const to=m.outside[0],go=[[m.from,to]];
      return m.used.indexOf(m.from)>m.used.indexOf(to)?[go,[[m.from,to],[to,m.from]]]:[go];
    }
    if(!m.from&&m.used.length===2){const [a,b]=m.used;return [[[a,b]],[[b,a]]];}
    return [];
  }
  const actions=(...nodes)=>{const box=el('div','','falta-acoes');box.append(...nodes);return box;};
  function options(label,list,change){
    const box=el('fieldset','','falta-opcoes');box.append(el('legend',label));
    list.forEach((text,i)=>{
      const l=el('label'),input=el('input');input.type='radio';input.name='falta-caminho';input.checked=!i;input.onchange=()=>change(i);
      l.append(input,el('span',text));box.append(l);
    });
    return box;
  }
  function count(label,value){
    const l=el('label','','falta-campo'),i=el('input');i.type='number';i.min='0';i.max='99';i.step='1';i.value=String(value);l.append(el('span',label),i);
    return {box:l,input:i};
  }

  // Prévia de um lançamento: escolhas possíveis, a frase, o tempo e o botão que grava.
  // plans(issue) devolve [{name, r, line(casaria), house}]; a primeira é a mais provável.
  function lancar(ship,first,{code,ask,plans,done,why=()=>''},{close}){
    let issue=first,list=plans(issue),pick=list[0],key=pick.r.key,own=false;
    const crane=ship.equipment?.[pick.r.gang-1]||'',sts=code==='CMO'&&/^STS/.test(pick.r.equipment);
    const ref=sts?Number(localStorage.getItem('vos-casaria-v1:'+ship.id))||0:0;
    const node=el('form','','falta-detalhe'),phrase=el('p','','falta-frase'),note=el('p','','falta-alerta'),reason=el('p','','falta-porque');
    const time=count('Tempo (min)',''),house=el('label','','falta-marca'),passed=el('input');
    time.input.min='1';time.input.max='60';
    note.setAttribute('role','status');passed.type='checkbox';house.append(passed,el('span','Passou pela casaria'));house.hidden=!sts;
    const save=el('button','Lançar','falta-resolver');save.type='submit';
    const live=()=>({texts:Est.texts(),values:Val.overrides,bases:Val.bases});
    const line=()=>pick.line(passed.checked);
    // O tempo já estava na tabela e só faltava a frase: não soma de novo.
    const same=()=>Lan.row(live(),key,crane).missingPhrases.includes(code);
    const guess=()=>{passed.checked=!!ref&&!!pick.house?.(ref);};
    const occ=()=>({code,line:line(),same:same(),minutes:time.input.value===''?null:Number(time.input.value)});
    function draw(){
      const kept=same(),auto=Lan.minutesFor(live(),key,line(),code,crane);
      if(kept)time.input.value=String(Lan.row(live(),key,crane).minutes[code]||'');
      else if(!own)time.input.value=auto==null?'':String(auto);
      time.input.disabled=kept;
      phrase.textContent=line();reason.textContent=why(issue);note.textContent='';save.disabled=false;
      const o=occ();
      if(!(o.minutes>0)){note.textContent='Informe o tempo.';save.disabled=true;return;}
      try{
        const copy=map=>map[key]===undefined?{}:{[key]:JSON.parse(JSON.stringify(map[key]))},now=live();
        const after=Lan.add({texts:copy(now.texts),values:copy(now.values),bases:copy(now.bases)},key,o,{equipment:crane,group:R.groupSameCodes});
        const total=after.totalMinutes+(pick.r.mph?.gut||0);
        note.textContent=total>60?'A hora vai a '+total+' min.':kept?'O tempo já está na tabela. Entra só a frase.':'';
      }catch(e){note.textContent=e.message;save.disabled=true;}
    }
    if(list.length>1)node.append(options(ask,list.map(p=>p.name),i=>{pick=list[i];key=pick.r.key;guess();draw();}));
    if(why(issue))node.prepend(reason);
    node.append(phrase,time.box,house,note,actions(save,btn('Cancelar',()=>close(),'falta-certo')));
    passed.onchange=draw;time.input.oninput=()=>{own=time.input.value!=='';draw();};
    node.onsubmit=e=>{
      e.preventDefault();if(save.disabled)return;
      try{
        window.vosUndo?.flush();
        const plan=P.snapshot();Lan.add(plan.data,key,occ(),{equipment:crane,group:R.groupSameCodes});P.commit(plan);
        window.vosUndo?.flush();
      }catch(error){note.textContent=error.message;return;}
      const state=()=>['vos-hourly-phrases-v1','vos-valores-excel-v1','vos-calculation-basis-v1'].map(k=>localStorage.getItem(k)).join('|'),after=state();
      window.vosSafety?.showToast(Per.label(pick.r.time)+' · '+done(pick,issue),{level:'info',actions:[['Desfazer',()=>{
        window.vosUndo?.flush();
        if(state()!==after)return Est.notify('Houve outra mudança depois. Use Ctrl+Z para voltar uma por uma.');
        window.vosUndo?.undo();
      }]]});
      F.refresh();
    };
    guess();draw();
    return {node,close,focus:()=>save.focus({preventScroll:true}),update(next){
      const fresh=plans(next),at=fresh.findIndex(p=>p.name===pick.name);issue=next;list=fresh;if(at>=0){pick=fresh[at];key=pick.r.key;}draw();
    }};
  }
  const translado={code:'CMO',ask:'Qual foi o caminho?',done:pick=>'Translado '+pick.name+' lançado.',
    plans:issue=>paths(issue).map(route=>({name:arrow(route),r:issue.r,house:ref=>route.some(([a,b])=>(+a<=ref)!==(+b<=ref)),
      line:house=>route.map(([from,to])=>R.guided('CMO',{from,to,casaria:house?'Sim':'Não'})).join('\n')}))};
  // Tampa aberta no encerramento: a hora é estimativa, e a pessoa confirma.
  const fechar={code:'HCT',ask:'Em qual hora?',done:(pick,{stock:s})=>'Fechamento da bay '+s.bay+' lançado.',why:issue=>issue.close.why,
    plans:({close:c,stock:s})=>(c?.hours||[]).map(r=>({name:Per.label(r.time),r,line:()=>R.guided('HCT',{action:'Fechamento',count:s.open,bay:s.bay})}))};

  // Quanto já havia antes do primeiro lançamento: gearbox em terra ou tampa aberta.
  function saldo(ship,first,{close}){
    let {stock}=first;
    const hatch=stock.kind==='hatch',node=el('form','','falta-detalhe'),prefs=()=>Fro.prefs(ship.id);
    const before=p=>Number(hatch?p.initial?.[stock.bay]:p.gear)||0;
    const field=count(hatch?'Tampas já abertas na bay '+stock.bay+' no início':'Gearboxes já em terra no início',before(prefs())+stock.moved-stock.available);
    const save=el('button','Salvar','falta-resolver');save.type='submit';
    node.append(field.box,actions(save,btn('Cancelar',()=>close(),'falta-certo')));
    node.onsubmit=e=>{
      e.preventDefault();
      const p=prefs(),n=Number(field.input.value);
      if(field.input.value===''||!Number.isInteger(n)||n<0)return field.input.focus();
      const initial={...p.initial};if(n)initial[stock.bay]=n;else delete initial[stock.bay];
      if(!Fro.save(ship.id,hatch?{...p,initial}:{...p,gear:n}))return Est.notify('Não foi possível salvar o saldo inicial.');
      window.dispatchEvent(new Event('vos-records-synced'));F.refresh();
      Est.notify('Saldo inicial anotado: '+n+(hatch?' na bay '+stock.bay:' em terra')+'.');
    };
    return {node,close,focus:()=>{field.input.focus({preventScroll:true});field.input.select();},update(next){stock=next.stock;}};
  }

  function tampas(ship,first,{go,close}){
    const node=el('div','','falta-detalhe'),place=el('div');
    let issue=first,balance=null;
    function row(r,text){
      const b=btn('',()=>go(r),'falta-passo');b.append(el('b',Per.label(r.time)),el('span',day(r.time)+' · '+Est.gangLabel(r.gang)),el('em',text));return b;
    }
    function draw(){
      const trail=issue.trail||[],seen=new Set(trail.map(e=>e.r.key)),clues=(issue.clues||[]).filter(c=>!seen.has(c.r.key));
      place.replaceChildren(...trail.map(e=>{const b=row(e.r,(e.action==='opened'?'abriu ':'fechou ')+e.quantity);b.classList.add('falta-curto');return b;}));
      if(clues.length)place.append(el('small','Onde pode ter faltado'),...clues.map(c=>row(c.r,c.text)));
    }
    const shut=()=>{balance?.node.remove();balance=null;ask.hidden=false;ask.focus();};
    const ask=btn('Já estava aberta no início',()=>{balance=saldo(ship,issue,{close:shut});node.append(balance.node);ask.hidden=true;balance.focus();},'falta-certo');
    const foot=actions(ask);node.append(place,foot);draw();
    return {node,close:()=>balance?shut():close(),focus:()=>/** @type {HTMLElement} */(place.querySelector('button')||ask).focus({preventScroll:true}),update(next){issue=next;balance?.update(next);draw();}};
  }

  window.vosResolver={for(ship,issue){
    const list=paths(issue);
    if(list.length)return {label:list.length===1?'Lançar translado '+arrow(list[0]):'Lançar translado',open:tools=>lancar(ship,issue,translado,tools)};
    if(issue.rule==='open-end'&&issue.close)return {label:'Lançar fechamento',open:tools=>lancar(ship,issue,fechar,tools)};
    if(issue.rule==='shortage'&&issue.stock)return {label:'Ver onde abriu e fechou',open:tools=>tampas(ship,issue,tools)};
    if(issue.rule==='gear-stock'&&issue.stock)return {label:'Informar saldo inicial',open:tools=>saldo(ship,issue,tools)};
    return null;
  }};
})();
