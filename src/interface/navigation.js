(() => {
  const Fro=window.vosFrota;
  const Per=window.vosPeriodo,Reg=window.vosRegistros;
  const gangLabel=gang=>window.vosEstado.gangLabel?.(gang)||`${Number(gang)||gang}° TERNO`;
  const $=id=>document.getElementById(id);
  const main=document.querySelector('main');
  const environment=document.querySelector('body>header>small');
  if(environment&&location.protocol==='https:')environment.textContent='● Online · dados neste navegador';
  const ships=document.createElement('section');ships.id='ships-view';ships.hidden=true;main.querySelector('footer').before(ships);
  const phraseElements=[$('accent-strip'),main.querySelector('.title'),main.querySelector('.phrase-panel'),$('phrase-side-tab')];
  const sideContext=document.createElement('div');sideContext.id='sidebar-context';document.querySelector('#main-sidebar nav').after(sideContext);
  let activeContext=null,analysisShip='';
  const resumeKey='vos-last-work-v1';
  function lastWork(){
    try{
      const r=JSON.parse(localStorage.getItem(resumeKey));
      const s=Fro.fleet().find(s=>s.id===r?.id);
      if(s&&r.gang<=5&&Per.decode(Per.keyOf(r)))return {s,r};
    }catch{}
  }
  window.addEventListener('vos-context',e=>{
    const {id,gang}=e.detail;
    if(id&&gang)try{const saved=JSON.stringify({id,gang,...window.vosEstado.schedule()});localStorage.setItem(resumeKey,saved);localStorage.setItem(resumeKey+':'+id,saved);}catch{}
  });
  window.vosEstado.resumeShip=ship=>{
    let saved;
    try{saved=JSON.parse(localStorage.getItem(resumeKey+':'+ship.id));}catch{}
    if(!saved)saved=lastWork()?.r;
    if(saved?.id===ship.id&&Per.decode(Per.keyOf(saved)))return window.vosRecords.open(ship,saved);
    const last=Reg.records(ship).at(-1);
    window.vosRecords.open(ship,last||{...window.vosEstado.schedule(),gang:1});
  };
  function renderShipShortcuts(fleet){
    if(!fleet){try{fleet=JSON.parse(localStorage.getItem('vos-auto-ships-v1'));}catch{}}
    sideContext.replaceChildren();
    const ships=(fleet?.ships||[]).slice(0,fleet?.count).filter(s=>s.name.trim());
    if(!ships.length)return;
    const heading=document.createElement('small'),total=document.createElement('b');
    total.textContent=String(ships.length);heading.append('EM OPERAÇÃO ',total);sideContext.append(heading);
    for(const ship of ships.sort((a,b)=>(Number(b.berth)||0)-(Number(a.berth)||0))){
      const b=document.createElement('button'),label=document.createElement('small'),name=document.createElement('strong');
      b.className='port-link';b.dataset.shipId=ship.id;b.dataset.short=(ship.berth||ship.name.trim()).slice(0,2);b.title=ship.name+(ship.berth?' · Berço '+window.vosBerth.label(ship.berth):'');
      const active=(analysisShip||activeContext?.id)===ship.id;
      b.classList.toggle('selected',active);
      label.textContent=ship.berth?'Berço '+window.vosBerth.label(ship.berth):'Sem berço';
      name.textContent=ship.name;b.append(label,name);
      const {started,list}=Reg.inUse(ship),gang=active&&!analysisShip?Number(activeContext.gang):0;
      const cranes=document.createElement('span');cranes.className='port-cranes';
      for(const c of list){
        const chip=document.createElement('i');chip.textContent=window.vosComum.equipment(c.equipment);chip.title=gangLabel(c.gang);
        chip.style.setProperty('--tone','var(--terno-'+c.gang+')');chip.classList.toggle('on',c.gang===gang);cranes.append(chip);
      }
      if(!list.length)cranes.textContent=started?'Nenhum guindaste em uso':'Sem lançamentos';
      const now=document.createElement('span');now.className='port-now';now.textContent=active?'Ativo':'';
      b.append(cranes,now);
      if(gang){const open=document.createElement('em');open.textContent=gangLabel(gang);label.prepend(open,' · ');}
      if(list.length)b.title+=' · '+list.map(c=>gangLabel(c.gang)+': '+window.vosComum.equipment(c.equipment)).join(', ');
      b.onclick=()=>window.vosEstado.resumeShip(ship);sideContext.append(b);
    }
  }
  window.addEventListener('vos-ship-removed',e=>{if(activeContext?.id===e.detail.id)activeContext=null;renderShipShortcuts();});
  window.addEventListener('vos-context',event=>{activeContext=event.detail;renderShipShortcuts();});
  window.addEventListener('vos-fleet-updated',event=>renderShipShortcuts(event.detail));
  // Vários avisos chegam no mesmo lançamento: redesenha uma vez só.
  let queued=false;
  const refreshSoon=()=>{if(queued)return;queued=true;setTimeout(()=>{queued=false;if(!sideContext.contains(document.activeElement))renderShipShortcuts();});};
  for(const name of ['vos-progress-updated','vos-records-synced','vos-external-row'])window.addEventListener(name,refreshSoon);
  window.addEventListener('vos-equipment-updated',()=>renderShipShortcuts());
  window.addEventListener('vos-analysis-ship',event=>{
    if(analysisShip===event.detail)return;
    analysisShip=event.detail;renderShipShortcuts();
  });
  renderShipShortcuts();
  const mobile=()=>matchMedia('(max-width: 800px)').matches;
  // No computador o menu fechado vira uma faixa de ícones; no celular ele sai da tela.
  function setMenu(open){document.body.classList.toggle('sidebar-open',open);document.body.classList.toggle('sidebar-rail',!open&&!mobile());$('nav-toggle').setAttribute('aria-expanded',String(open));$('main-sidebar').inert=!open&&mobile();$('nav-backdrop').hidden=!(open&&mobile());}
  function show(view){
    if(view==='phrases'&&!window.vosEstado.context?.())view='ships';
    if(!['analysis','automatic'].includes(view)&&analysisShip){analysisShip='';renderShipShortcuts();}
    for(const element of phraseElements)element.hidden=view!=='phrases';
    ships.hidden=view!=='ships';
    $('analysis-view').hidden=view!=='analysis';
    $('learning-view').hidden=view!=='learning';
    $('automatic-view').hidden=view!=='automatic';
    $('global-context-controls').hidden=['ships','learning','automatic'].includes(view);
    document.body.dataset.view=view;
    if(view==='learning')$('other-tools').open=true;
    for(const page of ['phrases','ships','analysis','learning','automatic']){
      const item=$('nav-'+page);
      // Importar N4 não está no menu: quem aparece marcado é Lançamentos, de onde ele abre.
      const on=page===(view==='automatic'?'phrases':view);
      item.classList.toggle('active',on);
      if(on)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
    }
    if(mobile())setMenu(false);
    window.dispatchEvent(new CustomEvent('vos-view',{detail:view}));
  }
  $('nav-analysis').onclick=()=>{show('analysis');window.scrollTo({top:0});};
  $('nav-automatic').onclick=()=>{show('automatic');window.scrollTo({top:0});};
  $('nav-learning').onclick=()=>{show('learning');window.scrollTo({top:0});};
  $('nav-toggle').addEventListener('click',()=>{const open=!document.body.classList.contains('sidebar-open');setMenu(open);if(!mobile())window.vosUi?.set('rail',!open);});
  $('nav-backdrop').addEventListener('click',()=>setMenu(false));
  function goOperation(){
    const fleet=Fro.fleet(),current=analysisShip||activeContext?.id;
    const ship=fleet.find(s=>s.id===current)||lastWork()?.s||fleet[0];
    if(!ship){show('ships');$('ship-name-0')?.focus();return false;}
    window.vosEstado.resumeShip(ship);return true;
  }
  $('nav-phrases').onclick=goOperation;
  $('nav-ships').addEventListener('click',()=>show('ships'));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&(mobile()||!event.target.closest?.('input,select,textarea'))&&!document.querySelector('dialog[open]')&&!document.querySelector('.ship-menu-pop:not([hidden])')&&document.body.classList.contains('sidebar-open')){setMenu(false);$('nav-toggle').focus();}});
  const startOpen=()=>!mobile()&&!window.vosUi?.get('rail');
  matchMedia('(max-width: 800px)').addEventListener('change',()=>setMenu(startOpen()));
  window.vosEstado.showView=show;
  window.vosEstado.openPhrases=info=>{if(typeof window.vosEstado.setContext!=='function')return;window.vosEstado.setContext(info);show('phrases');window.scrollTo({top:0});};
  setMenu(startOpen());
  show('ships');
})();

