(()=>{
  'use strict';
  const Est=window.vosEstado;
  const Per=window.vosPeriodo,Val=window.vosValores;
  const {el,btn}=window.vosComum;
  const Ter=window.vosTernos,{group,storage,read,n4Times,times,adjust,driverAt}=Ter;
  const bar=el('div','','gang-hours'),drivers=el('datalist'),driver=el('input');
  drivers.id='gang-driver-options';
  driver.setAttribute('list',drivers.id);driver.placeholder='Selecionar ou digitar';driver.maxLength=64;
  driver.title='Desta hora até a próxima troca neste período';
  const field=(title,input)=>{const label=el('label',title);label.append(input);bar.append(label);return label;};
  const DRIVERS = ['Anderson', 'André', 'Carlos', 'Denevaldo', 'Edemir', 'Edson', 'Evandro Toia', 'Gaya', 'Gilberto', 'Jefferson', 'João Augusto', 'João Odorico', 'Lisandro', 'Luciano Rocha', 'Mayckon', 'Paulo Teófilo', 'Pedro Paulo', 'Rodrigo', 'Ronan', 'Sidnei', 'Thiago', 'Valton', 'SINDICATO'];
  for(const name of DRIVERS)drivers.append(new Option(name,name));
  // O operador se informa na própria grade, na coluna DRIVER.
  field('DRIVER',driver).hidden=true;bar.append(drivers);
  const first=el('input'),last=el('input');
  for(const input of [first,last])input.type='datetime-local';
  field('FIRST CNTR',first);
  // LAST CNTR só ocupa a tela quando o terno está perto de acabar (regra 10). Antes disso, um botão o traz.
  const lastField=field('LAST CNTR',last),closing=btn('Encerrar terno',()=>{asked=Ter.group(active);lastField.hidden=false;closing.hidden=true;paintLast(active,times(active));last.focus();},'gang-closing');
  closing.title='Informar o LAST CNTR';bar.append(closing);let asked='';
  // Clicou, editou: FIRST e LAST gravam sozinhos ao terminar de digitar (ou escolher no calendário).
  const actions=el('div');actions.hidden=true;
  // LAST CNTR vai só no último movimento do terno: um botão discreto traz esse horário do N4.
  const lastButton=btn('LAST do N4',()=>applyN4(),'gang-last');lastButton.hidden=true;
  const info=el('span');info.setAttribute('role','status');
  let active,dirty=false;
  first.oninput=last.oninput=()=>{dirty=true;info.textContent='';};
  first.onchange=last.onchange=()=>{if(first.validity.valid&&last.validity.valid)apply();};
  for(const input of [first,last])input.addEventListener('blur',()=>{if(dirty)apply();});
  const iso=t=>Number.isFinite(t)?new Date(t).toISOString().slice(0,16):'';
  const parse=input=>input.value?Date.parse(input.value+'Z'):null;
  function save(change){
    const r=active;
    try{localStorage.setItem(storage(r),JSON.stringify({...read(r),...change}));}
    catch{info.textContent='Erro ao salvar neste navegador.';return;}
    window.dispatchEvent(new Event('vos-rates-updated'));
    info.textContent='';
    return true;
  }
  function render(ctx){
    const r={id:ctx.id,gang:ctx.gang,...window.vosEstado.schedule()},key=Per.keyOf(r);
    const same=active&&Per.keyOf(active)===key;
    if(same&&bar.contains(document.activeElement))return;
    if(!same){
      // Saiu da hora com FIRST/LAST editado e sem Aplicar: aplica sozinho (ou avisa).
      if(dirty&&active)leaveApply();
      dirty=false;
    }
    active=r;
    const data=read(r);
    driver.value=driverAt(r);
    if(dirty)return;
    let imported=Val.mphData(key);
    if(['first','last'].some(k=>!imported?.[k]&&!Object.hasOwn(data,k))){
      const bases=JSON.parse(localStorage.getItem('vos-calculation-basis-v1')||'{}');
      for(const [k,b] of Object.entries(bases)){
        const other=Per.decode(k);
        if(other&&group(other)===group(r)&&b.mph){
          imported={first:imported?.first??b.mph.first,last:imported?.last??b.mph.last};
          if(imported.first&&imported.last)break;
        }
      }
    }
    const shown=times(r,imported||{});
    for(const [input,k] of [[first,'first'],[last,'last']]){
      input.value=iso(shown[k]);
      input.title=(k==='first'&&shown.fromN4&&!Object.hasOwn(data,k)?'Do MoveEvent (N4). ':'')+'Clique para editar. Grava sozinho.';
    }
    info.textContent='';
    const near=Number.isFinite(shown.last)||asked===group(r)||ending(r);
    lastField.hidden=!near;closing.hidden=near;
    paintLast(r,shown);
  }
  // Perto do fim: outro terno já tem LAST CNTR, há Last Move ou o navio passou de 90% do previsto.
  function ending(r){
    const ship=window.vosFrota.fleet().find(s=>s.id===r.id),{LOAD,DISCH}=ship?.predicted||{},planned=(LOAD||0)+(DISCH||0);
    if(!ship)return false;
    if(ship.review||ship.vos?.C15)return true;
    for(let gang=1;gang<=5;gang++)if(gang!==Number(r.gang)&&Number.isFinite(times({...r,gang}).last))return true;
    const v=window.vosMph?.volume?.();return planned>0&&!!v&&v.LOAD+v.DISCH>=planned*.9;
  }
  const clock=t=>{const d=new Date(t);return d.toISOString().slice(8,10)+'/'+d.toISOString().slice(5,7)+' '+window.vosComum.clock(t);};
  function paintLast(r,shown){
    const n4=n4Times(r),last=n4&&Number.isFinite(n4.last)?n4.last:null;
    lastButton.hidden=lastField.hidden||last==null||iso(shown.last)===iso(last);
    if(lastButton.hidden)return;
    const withFirst=!Number.isFinite(shown.first)&&Number.isFinite(n4.first);
    const action=withFirst?'Usar FIRST e LAST':'Usar';
    lastButton.replaceChildren(el('span','N4'),document.createTextNode(action+' '+clock(last).slice(-5)));
    lastButton.disabled=Number.isFinite(shown.first)&&last<shown.first;
    lastButton.title=lastButton.disabled?'O último movimento do N4 é anterior ao FIRST CNTR. Confira as datas.':
      'Aplicar '+(withFirst?'FIRST e ':'')+'LAST CNTR do N4 em '+clock(last)+(Number.isFinite(shown.last)?' · LAST atual: '+clock(shown.last):'');
    lastButton.setAttribute('aria-label',lastButton.title);
  }
  function applyN4(){
    const r=active,n4=r&&n4Times(r);if(!n4)return;
    const shown=times(r),change={last:n4.last};
    if(dirty||n4.last<shown.first)return;
    if(!Number.isFinite(shown.first)&&Number.isFinite(n4.first))change.first=n4.first;
    if(save(change)){dirty=false;info.textContent='';last.value=iso(change.last);if(change.first)first.value=iso(change.first);paintLast(r,times(r));Est.notify('LAST CNTR aplicado · '+clock(n4.last)+' · Ctrl+Z desfaz');}
  }
  driver.onchange=()=>save({drivers:{...read(active).drivers,[Per.keyOf(active)]:driver.value.trim()}});
  function apply(){
    const a=parse(first),b=parse(last);
    if(!first.validity.valid||!last.validity.valid||(a!=null&&b!=null&&b<a)){
      info.textContent='Confira as datas. LAST deve ser igual ou posterior a FIRST.';return;
    }
    if(save({first:a,last:b})){
      dirty=false;
      render(active);paintLast(active,times(active));
    }
  }
  function leaveApply(){
    const a=parse(first),b=parse(last),note=m=>Est.notify(m);
    if(!first.validity.valid||!last.validity.valid||(a!=null&&b!=null&&b<a)){note('FIRST/LAST CNTR não foram aplicados: confira as datas.');return;}
    if(save({first:a,last:b}))note('FIRST/LAST CNTR aplicados ao sair da hora.');
  }
  window.vosEstado.pendingEdits.push(()=>dirty);
  bar.append(lastButton,info);
  function setDriver(r,name,fill=false){
    const data=read(r),cells={...data.cells};
    for(const hour of Array.isArray(fill)?fill:Array.from({length:fill?6-r.hour:1},(_,i)=>r.hour+i)){
      const slot={...r,hour},current=driverAt(slot);
      if(fill===true&&current&&current!==name)break;
      cells[Per.keyOf(slot)]=name.trim();
    }
    try{localStorage.setItem(storage(r),JSON.stringify({...data,cells}));}
    catch{info.textContent='Erro ao salvar operador.';return;}
    window.dispatchEvent(new Event('vos-rates-updated'));
  }
  // Quem manda preencher o LAST CNTR (Conferir VOS) precisa do campo à vista.
  function showLast(){if(lastField.hidden)closing.click();else last.focus();}
  window.gangHours={showLast,bar,actions,adjust,render,driverAt,read,times,setDriver,drivers:DRIVERS};
})();
