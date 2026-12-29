// VOS · Painel "O que falta" na tela de lançamento (Alt+T).
// É a mesma lista de Conferir VOS, já calculada: aqui só se mostra, abre o lugar certo e confirma.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Fro=window.vosFrota,A=window.vosAnalysis,F=window.vosFechar;
  const {el,btn,plural,equipment}=window.vosComum;
  if(!F)return;
  const panel=el('aside','','falta');panel.id='falta-panel';panel.hidden=true;panel.setAttribute('aria-label','O que falta');
  const title=el('h2'),list=el('div','','falta-lista'),head=el('div','','falta-topo');
  title.setAttribute('role','status');
  const shut=btn('×',()=>close(),'falta-fechar');shut.title='Fechar (Esc)';shut.setAttribute('aria-label','Fechar o que falta');
  head.append(title,shut);
  panel.append(head,list,el('small','↑ ↓ escolhe · Enter abre · Alt+T volta à lista · Esc fecha','falta-ajuda'));
  document.body.append(panel);
  // Item escolhido por último e o lugar de onde a pessoa veio.
  let chosen='',from=null;
  const usable=()=>document.body.dataset.view==='phrases'&&!!Est.context?.();
  const mains=()=>[...list.querySelectorAll('.falta-abrir')];
  const place=r=>Est.gangLabel(r.gang)+' · '+Per.dateLabel(r.time).slice(0,5)+' · '+Per.label(r.time)+(r.equipment?' · '+equipment(r.equipment,''):'');

  // Sem campo próprio para focar, mostra a linha da hora.
  function focusHour(){
    const row=document.querySelector('#phrase-hours [aria-pressed=true]');
    row?.scrollIntoView?.({block:'nearest'});row?.focus({preventScroll:true});
  }
  function go(ship,r,issue){
    chosen=issue.id;from=null;paint();
    if(['ship-name','start-guess'].includes(issue.rule)){Est.showView('analysis');return;}
    document.activeElement?.blur?.();
    if(window.vosNavio.summaryRules.includes(issue.rule)){
      window.vosStatement.openMain();
      document.querySelector('.book-form input[type=datetime-local]')?.focus();return;
    }
    F.goTo(ship,r,issue);
    if(issue.rule==='driver')document.querySelector('.sheet-value[data-field=DRIVER][data-row="'+r.hour+'"] input')?.focus();
    if(document.activeElement===document.body||panel.contains(document.activeElement))focusHour();
  }
  function card(ship,items,options){
    const issue=items[0],r=issue.r,many=items.length>1,{title:name,text}=F.guide(issue);
    const box=el('article','','falta-item falta-'+issue.level);box.dataset.id=issue.id;
    const open=btn('',()=>go(ship,r,issue),'falta-abrir'),where=el('span','','falta-onde');
    const crews=new Set(items.map(i=>i.r.gang));
    const day=t=>Per.dateLabel(t).slice(0,5),oneDay=items.every(i=>day(i.r.time)===day(r.time));
    where.append(F.icon(issue.level),el('span',window.vosNavio.summaryRules.includes(issue.rule)?'Navio':many?[crews.size===1&&Est.gangLabel(r.gang),oneDay&&day(r.time),plural(items.length,'hora','horas')].filter(Boolean).join(' · '):place(r)));
    if(items.every(i=>i.before))where.append(el('small','veio da planilha','av-origem'));
    open.append(where,el('b',name));if(text)open.append(el('span',text,'falta-texto'));
    box.append(open);
    const more=el('div','','falta-acoes');
    if(many)for(const item of items)more.append(btn([crews.size>1&&item.r.gang+'°',!oneDay&&day(item.r.time),Per.label(item.r.time)].filter(Boolean).join(' · '),()=>go(ship,item.r,item)));
    if(!many&&issue.fix&&window.vosN4Fix)more.append(btn('Passar para '+issue.fix.label,()=>{
      try{window.vosN4Fix.move(issue.fix);F.refresh();}catch(e){Est.notify(e.message);}
    }));
    if(issue.level==='warn'&&issue.rule!=='driver')more.append(btn('Está certo assim',()=>{
      if(!Fro.save(ship.id,F.marked(options,items)))return Est.notify('Não foi possível salvar a conferência.');
      F.refresh();
    },'falta-certo'));
    if(more.children.length)box.append(more);
    return box;
  }
  function paint(){for(const box of list.children)box.classList.toggle('falta-atual',box.dataset.id===chosen);}
  function draw({ship,all}){
    if(panel.hidden)return;
    // Redesenhar não pode tirar o foco de quem está na lista: fica no mesmo item ou no que ocupou o lugar.
    const boxes=[...list.children],held=boxes.findIndex(b=>b.contains(document.activeElement)),id=boxes[held]?.dataset.id;
    const groups=A.groups(all.todo),top=list.scrollTop;
    title.textContent=groups.length?(groups.length===1?'Falta 1 coisa':'Faltam '+groups.length+' coisas'):'O que falta';
    list.replaceChildren(...groups.map(items=>card(ship,items,all.options)));
    if(!groups.length)list.append(el('p',all.hours?'Nada pendente neste navio.':'Ainda sem lançamentos neste navio.','falta-vazio'));
    list.scrollTop=top;paint();
    if(held<0)return;
    const next=mains();(next.find(b=>b.parentElement.dataset.id===id)||next[Math.min(held,next.length-1)]||shut).focus({preventScroll:true});
  }
  function show(on){
    panel.hidden=!on;document.body.classList.toggle('com-falta',on);
    window.dispatchEvent(new Event('resize'));
  }
  function enter(){
    from=document.activeElement;
    if(panel.hidden){show(true);F.refresh();}
    const at=mains().find(b=>b.parentElement.dataset.id===chosen)||mains()[0]||shut;
    at.focus({preventScroll:true});at.scrollIntoView?.({block:'nearest'});
  }
  function close(){
    const inside=panel.contains(document.activeElement);
    show(false);chosen='';
    if(!inside)return;
    if(from?.isConnected&&from!==document.body&&!from.closest('[hidden]'))from.focus({preventScroll:true});
    if(document.activeElement!==from)focusHour();
  }
  document.addEventListener('keydown',e=>{
    if(e.code!=='KeyT'||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||e.defaultPrevented||!usable())return;
    e.preventDefault();
    if(e.repeat||document.querySelector('dialog[open]'))return;
    panel.contains(document.activeElement)?close():enter();
  });
  panel.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return close();}
    const step={ArrowDown:1,ArrowUp:-1}[e.key],all=mains();
    if(!step||!all.length)return;
    e.preventDefault();e.stopPropagation();
    const at=[...list.children].findIndex(b=>b.contains(document.activeElement));
    const next=all[at<0?0:Math.max(0,Math.min(all.length-1,at+step))];
    next.focus({preventScroll:true});next.scrollIntoView?.({block:'nearest'});
  });
  window.addEventListener('vos-falta',e=>draw(/** @type {CustomEvent} */(e).detail));
  window.addEventListener('vos-context',()=>{if(!panel.hidden)F.refresh();});
  window.addEventListener('vos-view',e=>{if(/** @type {CustomEvent} */(e).detail!=='phrases'&&!panel.hidden)close();});
})();
