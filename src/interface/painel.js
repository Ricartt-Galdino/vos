// VOS · Ações do navio que está na tela: Atualizar N4, salvar no Excel (excel-link.js) e o menu Mais.
(()=>{
  'use strict';
  const P=window.vosAssistant;
  const {el,btn,byId:$,closeOnEscape}=window.vosComum;
  const bar=el('div','','linha-acoes');bar.setAttribute('role','group');bar.setAttribute('aria-label','Ações do navio');
  $('global-context-controls').append(bar);
  // Em Conferir VOS o navio da tela pode ser outro.
  const shown=()=>document.body.dataset.view==='analysis'&&/** @type {HTMLSelectElement} */($('global-ship-select')).value||P.ship()?.id;
  const update=btn('Atualizar N4',()=>window.vosAutomatic.inline(shown()),'deck-update');
  const more=el('details','','pa-more deck-more'),menu=el('div');
  more.append(el('summary','Mais'),menu);
  menu.append(...[window.vosStatement.periodsButton,...P.menu].filter(Boolean));
  menu.addEventListener('click',()=>{more.open=false;});
  document.addEventListener('click',e=>{if(!more.contains(e.target))more.open=false;});
  closeOnEscape(more);
  bar.append(update,more);
  window.vosDeck={menu,shown};
})();
