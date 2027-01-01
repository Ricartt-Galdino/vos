// VOS · Painel "O que falta" na tela de lançamento (Alt+T).
// É a mesma lista de Conferir VOS, já calculada: aqui só se mostra, abre o lugar certo e confirma.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Fro=window.vosFrota,A=window.vosAnalysis,F=window.vosFechar,Res=window.vosResolver;
  const {el,btn,plural,equipment}=window.vosComum;
  if(!F)return;
  const panel=el('aside','','falta');panel.id='falta-panel';panel.hidden=true;panel.setAttribute('aria-label','O que falta');
  const title=el('h2'),origin=el('small','Todos vieram da planilha','falta-planilha'),list=el('div','','falta-lista'),head=el('div','','falta-topo');
  title.setAttribute('role','status');
  const shut=btn('×',()=>close(),'falta-fechar');shut.title='Fechar (Esc)';shut.setAttribute('aria-label','Fechar o que falta');
  const heading=el('div');heading.append(title,origin);head.append(heading,shut);
  panel.append(head,list,el('small','↑ ↓ escolhe · Enter abre · Alt+T volta à lista · Esc fecha','falta-ajuda'));
  document.body.append(panel);
  // Item escolhido por último e o lugar de onde a pessoa veio.
  let chosen='',from=null;
  // O que foi aberto dentro de um cartão (um por vez) continua aberto quando a lista é refeita.
  let detail=null;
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
  // Horas seguidas viram um trecho só: 07×08 a 12×13.
  function hours(items){
    const t=items.map(i=>i.r.time),run=t.length>2&&t.every((x,i)=>!i||x-t[i-1]===3600000),name=x=>Per.label(x);
    return run?name(t[0])+' a '+name(t.at(-1)):t.map(name).join(', ');
  }
  function card(ship,items,options,mixed){
    const issue=items[0],r=issue.r,many=items.length>1,{title:name,text}=F.guide(issue),driver=issue.rule==='driver';
    const box=el('article','','falta-item falta-'+issue.level);box.dataset.id=issue.id;
    const open=btn('',()=>go(ship,r,issue),'falta-abrir'),where=el('span','','falta-onde');
    const crews=new Set(items.map(i=>i.r.gang));
    const day=t=>Per.dateLabel(t).slice(0,5),oneDay=items.every(i=>day(i.r.time)===day(r.time));
    where.append(F.icon(issue.level),el('span',window.vosNavio.summaryRules.includes(issue.rule)?'Navio':many?[crews.size===1&&Est.gangLabel(r.gang),oneDay&&day(r.time),plural(items.length,'hora','horas')].filter(Boolean).join(' · '):place(r)));
    if(mixed&&items.every(i=>i.before))where.append(el('small','veio da planilha','av-origem'));
    // Título e explicação seguem na mesma linha quando cabem.
    const say=el('span','','falta-diz'),note=driver?hours(items):text;say.append(el('b',name));if(note)say.append(' ',el('span',note,'falta-texto'));
    open.append(where,say);
    box.append(open);
    const more=el('div','','falta-acoes'),ofShip=window.vosNavio.summaryRules.includes(issue.rule);
    const main=(text,run)=>{const b=btn(text,run,'falta-resolver');more.append(b);return b;};
    if(many&&!driver)for(const item of items)more.append(btn([crews.size>1&&item.r.gang+'°',!oneDay&&day(item.r.time),Per.label(item.r.time)].filter(Boolean).join(' · '),()=>go(ship,item.r,item)));
    const solve=!many&&Res?.for(ship,issue);
    if(driver)main('Informar operador',()=>go(ship,r,issue));
    else if(many);
    else if(issue.fix&&window.vosN4Fix)main('Passar para '+issue.fix.label,()=>{
      try{window.vosN4Fix.move(issue.fix);F.refresh();}catch(e){Est.notify(e.message);}
    });
    else if(solve){
      const b=main(solve.label,()=>{
        const again=detail?.id===issue.id;detail?.node.remove();
        for(const x of list.querySelectorAll('.falta-resolver[aria-expanded]'))x.setAttribute('aria-expanded','false');
        detail=null;if(again)return;
        chosen=issue.id;paint();
        detail={id:issue.id,...solve.open({go:r=>go(ship,r,issue),close:()=>{detail?.node.remove();detail=null;b.setAttribute('aria-expanded','false');if(b.isConnected)b.focus();}})};
        box.append(detail.node);b.setAttribute('aria-expanded','true');
        box.scrollIntoView?.({block:'nearest'});detail.focus();
      });
      b.setAttribute('aria-expanded',String(detail?.id===issue.id));
    }else main(ofShip?'Abrir resumo':['ship-name','start-guess'].includes(issue.rule)?'Responder':'Abrir hora',()=>go(ship,r,issue));
    if(issue.level==='warn'&&issue.rule!=='driver')more.append(btn('Está certo assim',()=>{
      if(!Fro.save(ship.id,F.marked(options,items)))return Est.notify('Não foi possível salvar a conferência.');
      F.refresh();
    },'falta-certo'));
    if(more.children.length)box.append(more);
    if(detail?.id===issue.id){if(solve){detail.update(issue);box.append(detail.node);}else detail=null;}
    return box;
  }
  // Pausas do N4 de um terno em um período: cada uma abre na janela da hora.
  function gapCard(items){
    const box=el('article','','falta-item falta-warn'),open=btn('',()=>review(items[0]),'falta-abrir'),where=el('span','','falta-onde'),more=el('div','','falta-acoes');
    const review=g=>{chosen=box.dataset.id;paint();window.vosMovimentos.review(g);};
    box.dataset.id='n4|'+items[0].period;
    where.append(F.icon('warn'),el('span',F.gapPlace(items)));
    const say=el('span','','falta-diz');say.append(el('b',items.length===1?'Tempo sem baixa no N4':items.length+' intervalos sem baixa no N4'));
    open.append(where,say);
    for(const g of items)more.append(btn(F.gapHour(g),()=>review(g)));
    box.append(open,more);return box;
  }
  // Abre esta lista sem precisar do atalho.
  const opener=btn('Revisar',()=>panel.hidden?enter():close(),'revisar');opener.title='O que falta neste navio · Alt+T';opener.setAttribute('aria-controls',panel.id);
  document.querySelector('.book-nav')?.append(opener);
  function paint(){for(const box of list.children)box.classList.toggle('falta-atual',box.dataset.id===chosen);}
  function draw({ship,all,lists,gaps,total}){
    opener.textContent=total?'Revisar · '+total:'Nada a revisar';opener.classList.toggle('revisar-erro',lists.excel.length>0);opener.classList.toggle('revisar-vazio',!total);
    if(panel.hidden)return;
    // Redesenhar não pode tirar o foco de quem está na lista: fica no mesmo item ou no que ocupou o lugar.
    const active=/** @type {HTMLElement} */(document.activeElement),boxes=[...list.children],held=boxes.findIndex(b=>b.contains(document.activeElement)),id=boxes[held]?.dataset.id;
    const groups=[...lists.excel,...lists.look],top=list.scrollTop;
    if(detail&&!groups.some(g=>g[0].id===detail.id))detail=null;
    const errors=lists.excel.length,old=groups.filter(g=>g.every(i=>i.before)).length,every=!!groups.length&&!gaps.length&&old===groups.length;
    title.textContent=total?F.summary(errors,total-errors):'O que falta';
    title.classList.toggle('falta-com-erro',errors>0);
    origin.hidden=!every;origin.textContent=groups.length===1?'Veio da planilha':'Todos vieram da planilha';
    const cards=[...groups.map(items=>card(ship,items,all.options,!every)),...gaps.map(gapCard)];
    // As mesmas categorias de Conferir VOS, só quando há as duas.
    if(errors&&total>errors){cards[0].prepend(el('h3','Erros do Excel','falta-grupo'));cards[errors].prepend(el('h3','Investigar','falta-grupo'));}
    list.replaceChildren(...cards);
    if(!total&&lists.kept.length)list.append(el('p','A planilha ainda marca '+plural(lists.kept.length,'erro','erros')+' que você conferiu como certo.','falta-vazio'));
    else if(!total)list.append(el('p',all.hours?'Nada pendente neste navio.':'Ainda sem lançamentos neste navio.','falta-vazio'));
    list.scrollTop=top;paint();
    if(held<0)return;
    if(detail?.node.contains(active))return active.focus({preventScroll:true});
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
    show(false);chosen='';detail=null;
    if(!inside)return;
    if(from?.isConnected&&from!==document.body&&!from.closest('[hidden]'))from.focus({preventScroll:true});
    if(document.activeElement!==from)focusHour();
  }
  document.addEventListener('keydown',e=>{
    if(e.code!=='KeyT'||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||e.defaultPrevented||!usable())return;
    e.preventDefault();
    if(e.repeat||document.querySelector('dialog[open]:not(.nao-prende)'))return;
    panel.contains(document.activeElement)?close():enter();
  });
  panel.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return detail?.node.contains(document.activeElement)?detail.close():close();}
    if(/** @type {Element} */(e.target).matches('input'))return;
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
