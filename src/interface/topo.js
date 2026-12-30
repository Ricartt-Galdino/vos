// VOS · Linha do navio, no alto de Lançamentos e de Conferir VOS: qual navio está na tela e a troca para os outros.
(()=>{
  'use strict';
  const Est=window.vosEstado,Fro=window.vosFrota,Reg=window.vosRegistros;
  const {byId:$,el,equipment,closeOnEscape}=window.vosComum;
  const line=$('global-context-controls'),picker=/** @type {HTMLSelectElement} */($('global-ship-select'));
  const box=el('details','','navio-atual'),head=el('summary'),name=el('strong'),berth=el('span','','navio-berco'),list=el('div','','navio-lista');
  head.append(name,berth);head.title='Trocar de navio';box.append(head,list);line.prepend(box);
  // Em Conferir VOS dá para olhar outro navio sem sair da tela: vale o que está nela.
  const shown=()=>document.body.dataset.view==='analysis'&&picker.value||Est.context()?.id||picker.value;
  const label=ship=>ship.berth?window.vosBerth.label(ship.berth):'';
  function choose(ship){
    box.open=false;
    if(document.body.dataset.view!=='analysis')return Est.resumeShip(ship);
    picker.value=ship.id;picker.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function card(ship,gang){
    const b=el('button','','port-link'),small=el('small',ship.berth?'Berço '+label(ship):'Sem berço'),{started,list:cranes}=Reg.inUse(ship),row=el('span','','port-cranes');
    b.type='button';b.dataset.shipId=ship.id;
    const active=shown()===ship.id;b.classList.toggle('selected',active);
    if(active&&gang)small.prepend(el('em',Est.gangLabel(gang)),' · ');
    for(const c of cranes){
      const chip=el('i',equipment(c.equipment));chip.title=Est.gangLabel(c.gang);
      chip.style.setProperty('--tone','var(--terno-'+c.gang+')');chip.classList.toggle('on',active&&c.gang===gang);row.append(chip);
    }
    if(!cranes.length)row.textContent=started?'Nenhum guindaste em uso':'Sem lançamentos';
    b.append(small,el('strong',ship.name),row);b.onclick=()=>choose(ship);
    return b;
  }
  function draw(){
    const ships=Fro.fleet().filter(s=>s.name.trim()),ship=ships.find(s=>s.id===shown());
    name.textContent=ship?.name||'Navio';berth.textContent=ship?label(ship):'';berth.hidden=!berth.textContent;
    box.classList.toggle('navio-unico',ships.length<2);
    const gang=document.body.dataset.view==='analysis'?0:Number(Est.context()?.gang)||0;
    list.replaceChildren(...ships.sort((a,b)=>(Number(b.berth)||0)-(Number(a.berth)||0)).map(s=>card(s,gang)));
  }
  // Vários avisos chegam no mesmo lançamento: redesenha uma vez só.
  let queued=false;
  const soon=()=>{if(queued)return;queued=true;setTimeout(()=>{queued=false;if(!list.contains(document.activeElement))draw();});};
  for(const event of ['vos-ship-removed','vos-context','vos-fleet-updated','vos-equipment-updated','vos-analysis-ship','vos-view'])window.addEventListener(event,draw);
  for(const event of ['vos-progress-updated','vos-records-synced','vos-external-row'])window.addEventListener(event,soon);
  document.addEventListener('click',e=>{if(!box.contains(/** @type {Node} */(e.target)))box.open=false;});
  closeOnEscape(box);
  $('nav-bloco').onclick=()=>window.vosBloco?.abrir();
  draw();
})();
