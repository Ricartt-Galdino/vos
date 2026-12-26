(()=>{
  'use strict';
  const A=window.vosAnalysis,P=window.vosAssistant,R=window.vosRecords,S=window.vosStatement;
  const {el,btn}=P;
  const colors=['','var(--terno-1)','var(--terno-2)','var(--terno-3)','var(--terno-4)','var(--terno-5)'];
  const eqName=eq=>eq?eq.replace(/(\d+)$/,' $1'):'—';
  const clock=t=>new Date(t).toISOString().slice(11,16);
  const count=(n,s,p)=>n+' '+(n===1?s:p);
  const root=el('section','','deck-panel'),bar=el('div','','deck-bar'),body=el('div','','deck-body');
  root.setAttribute('aria-label','Painel da operação');
  document.querySelector('.book-nav').after(root);root.append(bar,body);
  const buttons={},label=el('span','','deck-time');
  let mode='',state;
  for(const [key,title,icon] of [
    ['gaps','Intervalos','M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 5v5l3 2']
  ]){
    const b=btn(title,()=>switchMode(mode===key?'':key));
    b.insertAdjacentHTML('afterbegin','<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icon+'"/></svg>');
    b.dataset.pane=key;buttons[key]=b;b.append(el('small'));
  }
  const update=btn('Atualizar N4',()=>window.vosAutomatic.inline(P.ship().id),'deck-update');
  const fold=btn('Recolher ↑',()=>switchMode(''),'deck-fold');
  fold.hidden=body.hidden=true;
  const more=el('details','','pa-more deck-more'),menu=el('div');
  more.append(el('summary','Mais'),menu);
  menu.append(...[buttons.gaps,window.vosMph.goals,document.querySelector('.book-periods'),document.getElementById('n4-select-columns')].filter(Boolean));
  menu.addEventListener('click',()=>{more.open=false;});
  document.addEventListener('click',e=>{if(!more.contains(e.target))more.open=false;});
  more.onkeydown=e=>{if(e.key==='Escape'&&more.open){more.open=false;more.firstChild.focus();e.stopPropagation();}};
  bar.append(label,update,more,fold);
  function switchMode(next){
    mode=next;
    P.refresh();
  }
  function timeGaps(){
    const list=el('div','','deck-list'),{gaps,r,ship}=state;
    const form=el('form','','gap-limits'),save=el('button','Salvar limites');
    list.append(el('b','Intervalo mínimo por terno'),el('span','Minutos entre movimentos do mesmo equipamento · Padrão de '+P.gapDefault+' min'),form);
    for(let gang=1;gang<=5;gang++){
      const field=el('input'),label=el('label',gang+'º terno');
      field.type='number';field.min='1';field.step='1';field.name=String(gang);
      field.placeholder=String(P.gapDefault);field.value=P.gapMinutes(ship.id,gang);
      field.onfocus=()=>field.select();
      label.style.setProperty('--crew',colors[gang]);
      label.append(field,' min');form.append(label);
    }
    save.type='submit';
    const reset=btn('Restaurar padrão',()=>{
      for(const f of form.querySelectorAll('input'))f.value=P.gapDefault;
      save.disabled=false;
    });
    form.append(save,reset);save.disabled=true;
    form.oninput=()=>{save.disabled=false;};
    form.onsubmit=e=>{
      e.preventDefault();
      const values={};
      for(const f of form.querySelectorAll('input'))values[f.name]=Number(f.value)||P.gapDefault;
      try{P.saveGapMinutes(ship.id,values);}
      catch{return P.notify('Não foi possível salvar os limites.');}
      P.refresh();P.notify('Intervalos salvos · '+ship.name);
    };
    list.append(el('b','Escala · todos os ternos'),el('span','Confira o motivo antes de lançar.'));
    if(!gaps.length)list.append(el('p',state.m.current.some(x=>x.n4.length)?'Nenhum intervalo a revisar.':'Sem movimentos N4 nesta escala.'));
    for(const g of gaps){
      const b=btn('',()=>{
        if(g.r.key!==r.key)R.open(ship,g.r);
        P.stopDialog('',false,g);
      },'deck-issue');
      b.style.setProperty('--crew',colors[g.r.gang]);
      const info=el('span',g.detail);
      if(g.hint)info.append(el('b',g.hint,'deck-hint'));
      b.append(el('strong',g.r.gang+'º · '+eqName(g.r.equipment)),el('b',clock(g.a)+' – '+clock(g.b)+' · '+(g.b-g.a)/60000+' min'),info,el('b','Conferir →'));
      list.append(b);
    }
    return list;
  }
  function draw(){
    if(!state)return;
    const {r,ship,gaps}=state;
    for(const [k,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(k===mode));
    fold.hidden=!mode;
    label.textContent=r.gang+'º terno · '+A.label(r.time);
    buttons.gaps.querySelector('small').textContent=gaps.length||'';
    body.hidden=!mode;
    if(mode==='gaps')body.replaceChildren(timeGaps());
    else body.replaceChildren();
  }
  function refresh(ship,m,r){
    const gaps=P.movementGaps(m.records,ship.id).filter(g=>g.r.current);
    state={ship,m,r,gaps};draw();
  }
  window.addEventListener('vos-context',()=>{
    state=null;body.replaceChildren();label.textContent='';
    buttons.gaps.querySelector('small').textContent='';
  });
  window.vosDeck={refresh,menu};
})();
