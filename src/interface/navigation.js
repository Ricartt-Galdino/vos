// VOS · As telas (Navios, Lançamentos, Conferir VOS e Tampas) e a volta ao último lugar de trabalho.
(() => {
  const Fro=window.vosFrota;
  const Per=window.vosPeriodo,Reg=window.vosRegistros;
  const $=id=>document.getElementById(id);
  const main=document.querySelector('main');
  const environment=document.querySelector('body>header>small');
  if(environment&&location.protocol==='https:')environment.textContent='● Online · dados neste navegador';
  const ships=document.createElement('section');ships.id='ships-view';ships.hidden=true;main.querySelector('footer').before(ships);
  const phraseElements=[main.querySelector('.title'),main.querySelector('.phrase-panel'),$('phrase-side-tab')];
  // viewed: navio escolhido em Conferir VOS ou no Importar N4, que pode não ser o que está em preenchimento.
  let activeContext=null,viewed='';
  window.addEventListener('vos-analysis-ship',e=>{viewed=e.detail||'';});
  const resumeKey='vos-last-work-v1';
  function lastWork(){
    try{
      const r=JSON.parse(localStorage.getItem(resumeKey));
      const s=Fro.fleet().find(s=>s.id===r?.id);
      if(s&&r.gang<=5&&Per.decode(Per.keyOf(r)))return {s,r};
    }catch{}
  }
  window.addEventListener('vos-context',e=>{
    const {id,gang}=e.detail;activeContext=e.detail;
    if(id&&gang)try{const saved=JSON.stringify({id,gang,...window.vosEstado.schedule()});localStorage.setItem(resumeKey,saved);localStorage.setItem(resumeKey+':'+id,saved);}catch{}
  });
  // Onde o navio reabre: no último lugar em que se trabalhou nele. Sem isso, no último lançamento.
  function resumePoint(ship){
    let saved;
    try{saved=JSON.parse(localStorage.getItem(resumeKey+':'+ship.id));}catch{}
    if(!saved)saved=lastWork()?.r;
    if(saved?.id===ship.id&&Per.decode(Per.keyOf(saved)))return saved;
    return Reg.records(ship).at(-1)||{...window.vosEstado.schedule(),gang:1};
  }
  window.vosEstado.resumePoint=resumePoint;
  window.vosEstado.resumeShip=ship=>window.vosRecords.open(ship,resumePoint(ship));
  window.addEventListener('vos-ship-removed',e=>{if(activeContext?.id===e.detail.id)activeContext=null;});
  function show(view){
    if(view==='phrases'&&!window.vosEstado.context?.())view='ships';
    for(const element of phraseElements)element.hidden=view!=='phrases';
    ships.hidden=view!=='ships';
    $('analysis-view').hidden=view!=='analysis';
    $('learning-view').hidden=view!=='learning';
    $('automatic-view').hidden=view!=='automatic';
    $('tampas-view').hidden=view!=='tampas';
    $('global-context-controls').hidden=['ships','learning','automatic','tampas'].includes(view);
    document.body.dataset.view=view;
    if(!['analysis','automatic'].includes(view))viewed='';
    $('other-tools').open=false;
    for(const page of ['phrases','ships','analysis','learning','automatic','tampas']){
      const item=$('nav-'+page);
      // Importar N4 não está no menu: quem aparece marcado é Lançamentos, de onde ele abre.
      const on=page===(view==='automatic'?'phrases':view);
      item.classList.toggle('active',on);
      if(on)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
    }
    window.dispatchEvent(new CustomEvent('vos-view',{detail:view}));
  }
  $('nav-analysis').onclick=()=>{show('analysis');window.scrollTo({top:0});};
  $('nav-automatic').onclick=()=>{show('automatic');window.scrollTo({top:0});};
  $('nav-learning').onclick=()=>{show('learning');window.scrollTo({top:0});};
  function goOperation(){
    const fleet=Fro.fleet();
    const ship=fleet.find(s=>s.id===(viewed||activeContext?.id))||lastWork()?.s||fleet[0];
    if(!ship){show('ships');$('ship-name-0')?.focus();return false;}
    window.vosEstado.resumeShip(ship);return true;
  }
  $('nav-phrases').onclick=goOperation;
  $('nav-ships').addEventListener('click',()=>show('ships'));
  const settings=$('other-tools');
  settings.addEventListener('click',e=>{if(/** @type {Element} */(e.target).closest('.nav-item'))settings.open=false;});
  document.addEventListener('click',e=>{if(!settings.contains(/** @type {Node} */(e.target)))settings.open=false;});
  settings.addEventListener('keydown',e=>{if(e.key==='Escape'&&settings.open){settings.open=false;settings.querySelector('summary').focus();e.stopPropagation();}});
  window.vosEstado.showView=show;
  window.vosEstado.openPhrases=info=>{if(typeof window.vosEstado.setContext!=='function')return;window.vosEstado.setContext(info);show('phrases');window.scrollTo({top:0});};
  show('ships');
})();
