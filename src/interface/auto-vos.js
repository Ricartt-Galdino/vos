(() => {
  'use strict';
  const Per=window.vosPeriodo,Reg=window.vosRegistros,Nav=window.vosNavio;

  const host=document.getElementById('ships-view');
  const key='vos-auto-ships-v1';
  let state={count:1,ships:Array.from({length:3},()=>({name:'',gangs:1}))};
  try{const saved=JSON.parse(localStorage.getItem(key));if(saved&&[1,2,3].includes(saved.count)&&Array.isArray(saved.ships)&&saved.ships.length===3){state={archive:Array.isArray(saved.archive)?saved.archive:[],count:saved.count,ships:saved.ships.map(s=>({...s,review:!!s?.review,vos:s?.vos,predicted:s?.predicted,imported:s?.imported===true,side:typeof s?.side==='string'?s.side:'',loa:typeof s?.loa==='string'?s.loa:'',berth:typeof s?.berth==='string'?window.vosBerth.code(s.berth):'',id:typeof s?.id==='string'?s.id:'',name:typeof s?.name==='string'?s.name.slice(0,100):'',gangs:[1,2,3,4,5].includes(s?.gangs)?s.gangs:1,equipment:Array.isArray(s?.equipment)?s.equipment.slice(0,5).map(v=>['STS01','STS02','MHC03','MHC05','MHC06'].includes(v)?v:'') : []}))};}}catch{}
  state.ships.forEach((ship,index)=>{ship.id=ship.id||('navio-'+index+'-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)));});
  const confirmedNames=new Set(state.ships.filter(ship=>ship.name.trim()).map(ship=>ship.id));
  function closeMenus(focus=false){
    for(const popup of host.querySelectorAll('.ship-menu-pop:not([hidden])')){popup.hidden=true;const trigger=popup.parentElement.querySelector('.ship-menu-trigger');trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();}
  }
  let fleetVersion=JSON.stringify(state);
  try{localStorage.setItem(key,fleetVersion);}catch{}
  const icon=(path,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  const statIcons={
    ships:'<path d="M12 10.2V14M12 2v3M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/><path d="M19.4 20A11.6 11.6 0 0 0 21 14l-8.2-3.6a2 2 0 0 0-1.6 0L3 14a11.6 11.6 0 0 0 2.8 7.8"/><path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
    gangs:'<path d="M3 8h18M7 8v12M17 8v12M4 20h6M14 20h6M7 8l5-4 5 4M12 8v4M10 12h4v3h-4z"/>',
    moves:'<path d="M3 7h18v10H3zM7 10v4M11 10v4M15 10v4M19 7V5M5 7V5"/>',
    next:'<rect width="18" height="17" x="3" y="4" rx="2"/><path d="M8 2v4M16 2v4M3 10h18M12 13.5V16l1.8 1"/>'
  };
  const arrowIcon='<path d="M5 12h14M13 6l6 6-6 6"/>';
  host.innerHTML='<div class="fleet-title"><h1>Navios</h1><div class="ship-source"><span></span><div id="ship-counts"></div></div></div><dl class="fleet-stats"></dl>'+
    '<div class="fleet-layout"><div class="fleet-main"><div class="fleet-heading"><h2>Operações atuais</h2><span id="fleet-save" role="status"></span><span id="fleet-total"></span></div><datalist id="ship-suggestions"></datalist><div id="ship-cards"></div></div></div>';
  const $=id=>document.getElementById(id);
  // Praticagem ZP21, consulta em 15/12/2026. Dados podem ser corrigidos no cartão.
  const vesselData={
    'CAPE ALTIUS':{berth:'04',side:'BB',loa:'185,96'},
    'XIN WEI HAI':{berth:'02',side:'BB',loa:'263,23'},
    'CMA CGM MISSISSIPPI':{berth:'02',side:'BB',loa:'299,90'},
    'COSTA DIADEMA':{berth:'04',side:'BE',loa:'305,70'},
    'JAZAN':{loa:'306,10'},'MAERSK PANGANI':{loa:'237,80'},
    'MARIA H':{loa:'299,90'},'MSC JAGUAR IX':{loa:'332,00'},
    'GSL NINGBO':{loa:'322,97'},'TENO':{berth:'01',side:'BE',loa:'299,96'},
    'MSC LICIA X':{loa:'299,95'},'ACASTOS':{loa:'185,97'}
  };
  function vesselDetails(ship,input,berthInput){
    const known=vesselData[ship.name.trim().toUpperCase()];
    if(known&&!ship.imported){
      ship.loa=ship.loa||known.loa||'';
    }
    const details=document.createElement('details');details.className='vessel-details';
    const summary=document.createElement('summary');summary.textContent='Dados do navio para Excel';
    const fields=document.createElement('div');fields.className='vessel-data-fields';
    const source=document.createElement('small');source.textContent='Confira o berço, o bordo e o comprimento antes de copiar.';
    if(ship.imported)source.textContent='Dados da operação importada. Confira o bordo e o comprimento.';
    const controls={};
    for(const [key,labelText] of [['side','Berthing Side · Bordo'],['loa','LOA · Comprimento (m)']]){
      const label=document.createElement('label');label.textContent=labelText;
      const control=document.createElement('input');control.value=ship[key]||'';
      control.maxLength=30;control.setAttribute('aria-label',labelText);
      control.oninput=()=>{ship[key]=control.value;save();};
      controls[key]=control;label.append(control);fields.append(label);
    }
    input.addEventListener('change',()=>{
      const name=input.value.trim().toUpperCase();
      const data=window.vosJbs?.find(name);
      if(!name)return;
      ship.side=data?.side||ship.side||'';ship.loa=data?.loa||vesselData[name]?.loa||ship.loa||'';
      ship.berth=data?.berth||ship.berth||'';berthInput.value=window.vosBerth.label(ship.berth);
      if(data?.berth)ship.vos=window.vosBerth.mark(ship.vos,data.berth,'Praticagem');
      for(const key of ['side','loa'])controls[key].value=ship[key];
      save();
    });
    const copy=document.createElement('button');copy.type='button';copy.className='copy-vessel';
    copy.textContent='⧉ Copiar dados do navio';
    const status=document.createElement('small');status.setAttribute('role','status');
    copy.onclick=async()=>{
      const clean=value=>String(value||'').replace(/[\t\r\n]+/g,' ').trim();
      const berth=clean(ship.berth);
      const pier=/^(?:JBS\s*)?0*([1-4])$/i.exec(berth);
      const values=[ship.name,ship.vos?.line||'',ship.vos?.voyage||'',ship.vos?.service||'',pier?'JBS '+pier[1]:berth,ship.side,ship.loa].map(clean);
      if(!values[0]){input.focus();input.reportValidity();return;}
      const plainValues=[...values];
      // A fórmula retorna texto mesmo quando a célula de destino está formatada como data.
      if(/^\d+$/.test(values[4]))plainValues[4]='="'+values[4]+'"';
      if(/^\d+(?:[,.]\d+)?$/.test(values[6]))plainValues[6]='="'+values[6]+'"';
      const plain=plainValues.join('\n');
      const table=document.createElement('table');
      table.setAttribute('border','0');
      table.style.borderCollapse='collapse';
      values.forEach((value,index)=>{
        const row=table.insertRow();
        row.style.height='20px';
        const cell=row.insertCell();
        cell.textContent=value||'\u00a0';
        cell.style.cssText='mso-number-format:"\\@";';
        if(index===6&&/^\d+(?:[,.]\d+)?$/.test(value)){
          cell.setAttribute('x:num',value.replace(',','.'));
          cell.setAttribute('style','mso-number-format:"0.00";');
        }
      });
      const html='<html xmlns:x="urn:schemas-microsoft-com:office:excel"><body>'+table.outerHTML+'</body></html>';
      let copied=false;
      try{
        if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){
          await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([plain],{type:'text/plain'}),'text/html':new Blob([html],{type:'text/html'})})]);
        }else await navigator.clipboard.writeText(plain);
        copied=true;
      }catch{
        const temp=document.createElement('textarea');
        temp.value=plain;
        temp.style.cssText='position:fixed;left:-9999px;top:0';
        document.body.append(temp);temp.focus();temp.select();
        const listener=e=>{e.clipboardData?.setData('text/plain',plain);e.clipboardData?.setData('text/html',html);e.preventDefault();};
        document.addEventListener('copy',listener);
        try{copied=document.execCommand('copy');}catch{}
        document.removeEventListener('copy',listener);temp.remove();
      }
      status.textContent=copied?'Copiado. Cole na célula ao lado de Vessel Name.':'Não foi possível copiar. Tente novamente.';
    };
    status.className='ship-copy-status';details.append(summary,fields,source);
    return {details,copy,status};
  }
  const addShip=document.createElement('button');
  addShip.id='ship-add';addShip.type='button';addShip.className='primary';
  addShip.innerHTML=icon('<path d="M12 5v14M5 12h14"/>',16)+'Novo navio';
  $('ship-counts').replaceChildren(addShip);
  function updateAddButton(){addShip.disabled=state.count>=3;addShip.title=addShip.disabled?'Limite de 3 navios em operação':'Adicionar navio';}
  function syncFleet(raw){
    if(!raw||raw===fleetVersion)return;
    const latest=JSON.parse(raw);
    if(!Array.isArray(latest.ships)||latest.ships.length!==3)return;
    fleetVersion=raw;state=latest;
    for(const ship of state.ships)if(ship.name.trim())confirmedNames.add(ship.id);

    renderCards();updateAddButton();
    window.dispatchEvent(new CustomEvent('vos-fleet-updated',{detail:state}));
    const ctx=window.vosEstado.context();
    if(ctx){
      const ship=state.ships.slice(0,state.count).find(s=>s.id===ctx.id);
      if(!ship)window.dispatchEvent(new CustomEvent('vos-ship-removed',{detail:{id:ctx.id}}));
      else if(!document.querySelector('.phrase-panel').hidden)window.vosEstado.setContext({...ctx,name:ship.name,equipment:ship.equipment?.[ctx.gang-1]||''});
    }
    $('fleet-save').textContent='Navios atualizados em outra aba. Confira os dados.';
  }
  window.addEventListener('storage',event=>{if(event.key===key)syncFleet(localStorage.getItem(key));});
  function save(){
    try{
      const current=localStorage.getItem(key);
      if(current&&current!==fleetVersion)return syncFleet(current);
      const next=JSON.stringify(state);
      localStorage.setItem(key,next);fleetVersion=next;
      $('fleet-save').textContent='';
    }catch{$('fleet-save').textContent='Não foi possível salvar neste navegador.';}
    window.dispatchEvent(new CustomEvent('vos-fleet-updated',{detail:state}));
  }

  // The archived vessel keeps its original ID. Hourly records stay in their usual stores.
  const history=document.createElement('details');
  history.className='port-history';
  $('ship-cards').after(history);
  function persistFleet(next){
    if(localStorage.getItem(key)!==fleetVersion){
      syncFleet(localStorage.getItem(key));return false;
    }
    try{
      const raw=JSON.stringify(next);
      localStorage.setItem(key,raw);fleetVersion=raw;state=next;
    }catch{$('fleet-save').textContent='Não foi possível salvar. Confira o espaço do navegador.';return false;}
    renderCards();
    window.dispatchEvent(new CustomEvent('vos-fleet-updated',{detail:state}));
    return true;
  }
  function removeShip(i,archive){
    const ship=state.ships[i],next=JSON.parse(JSON.stringify(state));
    if(archive)(next.archive??=[]).unshift({...next.ships[i],finished:new Date().toISOString()});
    next.ships.splice(i,1);
    next.ships.push({id:crypto.randomUUID(),name:'',gangs:1,equipment:[],berth:''});
    next.count=Math.max(1,next.count-1);
    if(!persistFleet(next))return false;
    confirmedNames.delete(ship.id);
    window.dispatchEvent(new CustomEvent('vos-ship-removed',{detail:{id:ship.id}}));
    addShip.focus();
    return true;
  }
  // Tira o navio da operação: 'arquivar' guarda em Finalizados, onde dá para reabrir.
  window.vosEstado.removeShip=(id,archive)=>{const i=state.ships.findIndex(s=>s.id===id);return i>=0&&removeShip(i,archive);};
  // Volta de Finalizados para a operação, se houver vaga.
  const freeCard=()=>state.count===1&&!state.ships[0].name.trim()&&!state.ships[0].vos&&!Reg.records(state.ships[0]).length;
  function reopenShip(id){
    const next=JSON.parse(JSON.stringify(state)),i=(next.archive||[]).findIndex(s=>s.id===id),free=freeCard();
    if(i<0||!free&&next.count>=3)return -1;
    const [saved]=next.archive.splice(i,1),pos=free?0:next.count++;
    delete saved.finished;delete saved.review;
    next.ships[pos]=saved;confirmedNames.add(saved.id);
    return persistFleet(next)?pos:-1;
  }
  window.vosEstado.reopenShip=id=>reopenShip(id)>=0;
  function showArchive(){
    const list=state.archive||[];
    history.hidden=!list.length;
    const heading=document.createElement('summary');
    heading.textContent='Finalizados · '+list.length;
    history.replaceChildren(heading);
    list.forEach(ship=>{
      const row=document.createElement('div'),name=document.createElement('strong'),date=document.createElement('span'),reopen=document.createElement('button');
      name.textContent=[ship.name,ship.vos?.voyage].filter(Boolean).join(' · ');
      date.textContent=new Date(ship.finished).toLocaleDateString('pt-BR');
      reopen.textContent='Reabrir';reopen.disabled=!freeCard()&&state.count>=3;
      if(reopen.disabled)reopen.title='Finalize um navio para liberar uma vaga';
      reopen.onclick=()=>{const pos=reopenShip(ship.id);if(pos>=0)$('ship-name-'+pos).focus();};
      const detail=document.createElement('details'),label=document.createElement('summary');
      label.textContent='Consultar';
      detail.append(label);
      detail.ontoggle=()=>{
        if(!detail.open||detail.children.length>1)return;
        const rows=Reg.records(ship).filter(r=>Nav.requested(r,true,ship));
        if(!rows.length)detail.append('Sem horários requisitados com registros.');
        for(const r of rows){
          const p=document.createElement('p');
          p.textContent=[Per.dateLabel(r.time),Per.label(r.time),r.gang+'º terno',r.row.equipment,r.driver,'Carga '+((r.row.values.LOAD||0)+(r.mph.load2||0)),'Descarga '+((r.row.values.DISCH||0)+(r.mph.disch2||0))].filter(Boolean).join(' · ')+(r.text?'\n'+r.text:'');
          detail.append(p);
        }
      };
      row.append(name,date,reopen,detail);history.append(row);
    });
  }
  const plural=(n,one,many)=>n===1?one:many;
  const berthName=value=>value?'Berço '+window.vosBerth.label(value):'Berço a definir';
  // Bordo de atracação: o do navio e, se faltar, o da Praticagem. BB = proa à esquerda; BE = proa à direita.
  function bowOf(ship){
    const side=String(ship.side||(ship.name.trim()&&window.vosJbs?.lookup?.(ship.name)?.side)||'').trim().toUpperCase();
    return /^(BB|BOMBORDO|PORT|PS)/.test(side)?'BB':/^(BE|BORESTE|ESTIBORDO|STARBOARD|SB|STBD)/.test(side)?'BE':'';
  }
  const pierText=ship=>[berthName(ship.berth),bowOf(ship)].filter(Boolean).join(' · ');
  function refreshBows(){
    for(const card of $('ship-cards').children){
      const ship=state.ships.find(s=>s.id===card.dataset.ship);if(!ship)continue;
      card.querySelector('.ship-scene').dataset.side=bowOf(ship);
      card.querySelector('.port-pier').textContent=ship.name.trim()?pierText(ship):'';
    }
  }
  // O berço acompanha a Praticagem; o campo que você está editando não é trocado.
  function refreshBerths(){
    let changed=false;
    for(const [i,ship] of state.ships.slice(0,state.count).entries()){
      const field=$('berth-'+i),next=ship.name.trim()&&window.vosBerth.fromPilots(ship);
      if(!next||!field||field===document.activeElement)continue;
      ship.berth=next;ship.vos=window.vosBerth.mark(ship.vos,next,'Praticagem');changed=true;
      field.value=window.vosBerth.label(next);
    }
    if(changed)save();
  }
  const noTotals=()=>({operating:0,waiting:0,review:0,gangs:0,load:0,disch:0,cranes:new Set()});
  let totals=noTotals();
  function refreshStats(){
    const t=totals,moves=t.load+t.disch,next=window.vosJbs?.upcoming?.(),first=window.vosJbs?.next?.(),number=n=>n.toLocaleString('pt-BR');
    const others=[t.review&&t.review+' em conferência',t.waiting&&t.waiting+' aguardando'].filter(Boolean).join(' · ');
    const list=host.querySelector('.fleet-stats');list.replaceChildren();
    for(const [key,value,label,note] of [
      ['ships',number(t.operating),plural(t.operating,'Navio operando','Navios operando'),others],
      ['gangs',number(t.gangs),plural(t.gangs,'Terno com registro','Ternos com registro'),[...t.cranes].sort().map(craneName).join(' · ')],
      ['moves',number(moves),plural(moves,'Contêiner','Contêineres'),moves?number(t.load)+' carga · '+number(t.disch)+' descarga':''],
      ['next',next==null?'—':number(next),plural(next,'Navio previsto','Navios previstos'),first?'Próximo '+first.day+' às '+first.time:'']]){
      const item=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
      item.innerHTML=icon(statIcons[key],26);dt.textContent=label;dd.textContent=value;
      if(note){const small=document.createElement('small');small.textContent=note.split(' · ').map(part=>part.replace(/ /g,'\u00a0')).join(' · ');dt.append(small);}
      item.append(dt,dd);list.append(item);
    }
    $('fleet-total').textContent=[t.operating&&t.operating+' operando',others].filter(Boolean).join(' · ');
  }
  const craneName=eq=>eq?eq.replace(/(\d+)/,' $1'):'Não definido';
  const dayLabel=t=>{const [d,m,y]=Per.dateLabel(t).split('/');return d+'/'+m+(+y===new Date().getFullYear()?'':'/'+y);};
  // Onde retomar o terno: a primeira hora em branco do último período dele. Hora que outra equipe
  // deixou em branco antes de o navio ser assumido não conta, e terno com LAST CNTR não avança.
  function resumeAt(ship,mine){
    const last=mine.at(-1),{date,shift,gang}=last;
    const used=new Set(mine.filter(r=>r.date===date&&r.shift===shift).map(r=>r.hour));
    const from=Number(ship.vos?.handover)||0;
    let hour=Math.min(...used);
    while(hour<6&&(used.has(hour)||Per.stamp({date,shift,hour})<from))hour++;
    if(hour>5||hour>last.hour&&last.mph.last)hour=last.hour;
    return {date,shift,hour,gang};
  }
  function refreshGangCards(){
    if(host.hidden)return;
    showArchive();refreshBows();totals=noTotals();
    for(const card of $('ship-cards').children){
      const ship=state.ships.find(s=>s.id===card.dataset.ship);
      if(!ship?.name.trim()||!window.vosExport)continue;
      const records=Reg.records(ship),rows=records.filter(r=>Nav.requested(r,true,ship));
      const last=rows.at(-1),gangs=new Map();
      const sum=list=>list.reduce((t,r)=>({load:t.load+(r.row.values.LOAD||0)+(r.mph.load2||0),disch:t.disch+(r.row.values.DISCH||0)+(r.mph.disch2||0)}),{load:0,disch:0});
      for(const r of rows)gangs.set(r.gang,[...gangs.get(r.gang)||[],r]);
      const all=sum(rows),moves=all.load+all.disch;
      const status=card.querySelector('.port-status');
      status.textContent=ship.review?'Em conferência':last?'Operando':records.length?'Revisar REQ':'Aguardando';
      card.dataset.state=status.dataset.state=ship.review||(!last&&records.length)?'review':last?'active':'waiting';
      totals[ship.review?'review':last?'operating':'waiting']++;
      totals.gangs+=gangs.size;totals.load+=all.load;totals.disch+=all.disch;
      card.querySelector('.ship-caption').textContent=last?moves.toLocaleString('pt-BR')+plural(moves,' contêiner',' contêineres')+' · '+gangs.size+plural(gangs.size,' terno',' ternos'):'';
      const info=card.querySelector('.port-info');info.replaceChildren();
      const cell=(text,cls,tag='span')=>{const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;};
      if(last){
        const labels=cell('','port-row port-cols','div');labels.setAttribute('aria-hidden','true');
        labels.append(cell('Terno','port-gang'),cell('Guindaste','port-crane'),cell('Contêineres','port-count'),cell('Último lançamento','port-last'),cell('Retomar em','port-next'));
        info.append(labels);
        for(const [gang,mine] of [...gangs].sort(([a],[b])=>a-b)){
          const end=mine.at(-1),crane=end.mph.second||end.row.equipment,spot=resumeAt(ship,mine),at=Per.stamp(spot),total=sum(mine);
          if(crane)totals.cranes.add(crane);
          const row=cell('','port-row','button');row.type='button';row.dataset.gang=gang;row.style.setProperty('--tone','var(--terno-'+gang+')');
          row.append(cell(gang+'º terno','port-gang'),cell(craneName(crane),'port-crane'),cell((total.load+total.disch).toLocaleString('pt-BR'),'port-count'),cell(dayLabel(end.time)+' · '+Per.label(end.time),'port-last'),cell(Per.label(at),'port-next'));
          row.insertAdjacentHTML('beforeend',icon(arrowIcon,17));
          row.title='Abrir o '+gang+'º terno em '+dayLabel(at)+' · '+Per.label(at);
          row.onclick=()=>window.vosRecords.open(ship,spot);
          info.append(row);
        }
      }else info.append(cell(records.length?'Há lançamentos em períodos não requisitados.':'Sem movimentos registrados','port-empty'));
      const enter=card.querySelector('.ship-enter');enter.hidden=!!last;
      enter.firstChild.textContent=records.length?'Acessar operação':'Iniciar operação';
      const summary=card.querySelector('.port-summary');summary.hidden=!records.length;summary.textContent=ship.review?'Conferir VOS':'Resumo';
      card.querySelector('.port-review').textContent=ship.review?'Retomar operação':'Enviar para conferência';
      card.querySelector('.port-finish').hidden=!ship.review;
    }
    refreshStats();
  }
  window.addEventListener('vos-fleet-updated',refreshBows);
  window.addEventListener('vos-jbs-updated',()=>{refreshBerths();refreshBows();refreshStats();});
  window.addEventListener('vos-view',e=>{if(e.detail==='ships')refreshGangCards();});
  window.addEventListener('DOMContentLoaded',refreshGangCards);

  function renderCards(){
    $('ship-cards').replaceChildren();
    for(let i=0;i<state.count;i++){
      const ship=state.ships[i],card=document.createElement('article');card.className='ship-card';card.dataset.ship=ship.id;
      const label=document.createElement('label');label.htmlFor='ship-name-'+i;label.textContent='Nome do navio';
      const input=document.createElement('input');input.id=label.htmlFor;input.type='text';input.maxLength=100;input.placeholder='Digite ou escolha o navio';input.value=ship.name;input.autocomplete='off';input.setAttribute('list','ship-suggestions');input.required=true;
      input.className='ship-name-input';
      input.addEventListener('input',()=>{input.setCustomValidity('');ship.name=input.value;save();});
      const head=document.createElement('div');head.className='ship-head';
      const remove=document.createElement('button');
      remove.type='button';remove.className='ship-remove';remove.textContent='Excluir';
      remove.setAttribute('aria-label','Excluir '+(ship.name||'navio '+(i+1)));
      const confirmation=document.createElement('div');
      confirmation.className='ship-remove-confirm';confirmation.hidden=true;
      const question=document.createElement('span');
      const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancelar';
      const confirm=document.createElement('button');confirm.type='button';confirm.textContent='Sim, excluir';
      confirmation.append(question,cancel,confirm);
      remove.onclick=()=>{
        closeMenus();
        question.textContent='Excluir '+(ship.name.trim()||'este navio')+' da operação?';
        confirmation.hidden=false;cancel.focus();
      };
      cancel.onclick=()=>{confirmation.hidden=true;trigger.focus();};
      confirm.onclick=()=>removeShip(i,false);
      const berth=window.vosBerth.input(ship.berth);
      berth.id='berth-'+i;
      berth.setAttribute('aria-label','Berço do navio '+(i+1));
      const field=document.createElement('div');
      field.className='berth-field';
      const caption=document.createElement('label');
      caption.htmlFor=berth.id;
      caption.textContent='Berço';
      field.append(caption,berth);
      berth.addEventListener('input',()=>{
        ship.berth=window.vosBerth.code(berth.value);ship.vos=window.vosBerth.typed(ship.vos,ship.berth);save();
      });
      const vessel=vesselDetails(ship,input,berth);
      const body=document.createElement('div');body.id='ship-body-'+ship.id;body.className='ship-body';body.append(vessel.details);
      const auto=document.createElement('button');auto.type='button';auto.className='fleet-auto';
      auto.textContent='Importar N4 (MoveEvent)';auto.onclick=()=>{closeMenus();window.vosAutomatic.open(ship.id,true);};
      const hint=document.createElement('small');hint.className='ship-draft-hint';hint.textContent='Digite o nome ou escolha uma sugestão da JBS.';
      const enter=document.createElement('button');enter.className='ship-enter';enter.innerHTML='Iniciar operação'+icon(arrowIcon,16);
      // Keep the button under the pointer while the draft becomes a card.
      enter.onmousedown=e=>{if(document.activeElement===input)e.preventDefault();};
      enter.onclick=()=>{
        input.blur();
        if(!input.value.trim()){input.focus();input.setCustomValidity('Informe o nome do navio.');input.reportValidity();return;}
        if(!confirmedNames.has(ship.id))input.dispatchEvent(new Event('change'));
        window.vosEstado.resumeShip(ship);
      };
      const progress=document.createElement('div');progress.className='port-info';
      const pier=document.createElement('span');pier.className='port-pier';
      const status=document.createElement('span');status.className='port-status';
      const summary=document.createElement('button');summary.className='port-summary';summary.textContent='Resumo';
      summary.onclick=()=>{enter.click();if(ship.review)window.vosEstado.showView('analysis');else window.vosStatement.openMain();};

      const menu=document.createElement('div');menu.className='ship-actions';
      const trigger=document.createElement('button');trigger.type='button';trigger.className='ship-menu-trigger';trigger.textContent='⋯';trigger.setAttribute('aria-label','Mais ações do navio');trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','false');
      const popup=document.createElement('div');popup.className='ship-menu-pop';popup.hidden=true;popup.id='ship-menu-'+ship.id;popup.setAttribute('role','menu');trigger.setAttribute('aria-controls',popup.id);
      const excel=document.createElement('button');excel.type='button';excel.textContent='Dados do navio para Excel';
      vessel.copy.textContent='Copiar dados do navio';remove.textContent='Excluir navio';
      for(const item of [vessel.copy,excel,remove])item.setAttribute('role','menuitem');
      popup.append(vessel.copy,excel,remove);menu.append(trigger,popup);
      const workbook=document.createElement('button');workbook.type='button';workbook.setAttribute('role','menuitem');
      workbook.textContent='Planilha VOS do navio';
      workbook.onclick=()=>{closeMenus();enter.click();if(ship.name.trim())window.vosLink.manage(ship.id);};
      popup.insertBefore(workbook,remove);
      const draftCancel=document.createElement('button');draftCancel.type='button';draftCancel.className='ship-draft-cancel';draftCancel.textContent='×';draftCancel.setAttribute('aria-label','Cancelar novo navio');draftCancel.onclick=()=>remove.click();
      const review=document.createElement('button'),finish=document.createElement('button');
      review.className='port-review';finish.className='port-finish';finish.textContent='Finalizar e arquivar';
      review.setAttribute('role','menuitem');finish.setAttribute('role','menuitem');
      review.onclick=()=>{closeMenus();window.vosEstado.updateShip(ship.id,{review:!ship.review});refreshGangCards();};
      finish.onclick=()=>{
        closeMenus();question.textContent='Finalizar '+ship.name+'? Os registros ficarão em Finalizados.';
        confirm.textContent='Finalizar';confirm.onclick=()=>removeShip(i,true);
        confirmation.hidden=false;cancel.focus();
      };
      auto.setAttribute('role','menuitem');
      popup.insertBefore(auto,remove);popup.insertBefore(review,remove);popup.insertBefore(finish,remove);
      const erase=remove.onclick;
      remove.onclick=()=>{confirm.textContent='Sim, excluir';confirm.onclick=()=>removeShip(i,false);erase();};

      function updateCard(){
        const ready=Boolean(ship.name.trim()&&confirmedNames.has(ship.id));
        card.classList.toggle('is-draft',!ready);hint.hidden=ready;
        for(const element of [field,status,summary,progress,menu])element.hidden=!ready;draftCancel.hidden=ready||state.count===1;
      }

      trigger.onclick=()=>{const opening=popup.hidden;closeMenus();popup.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening));if(opening)popup.querySelector('button').focus();};
      const originalCopy=vessel.copy.onclick;vessel.copy.onclick=async()=>{closeMenus();await originalCopy();if(trigger.isConnected)trigger.focus();};
      input.addEventListener('change',()=>{if(ship.name.trim()){confirmedNames.add(ship.id);}else confirmedNames.delete(ship.id);updateCard();refreshGangCards();});
      excel.onclick=()=>{closeMenus();vessel.details.open=true;vessel.details.querySelector('input')?.focus();};
      input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();input.blur();enter.click();}});
      vessel.details.querySelector('.vessel-data-fields').prepend(field);
      const scene=document.createElement('div'),picture=document.createElement('img'),tally=document.createElement('span');
      scene.className='ship-scene';picture.src='navio.png';picture.alt='';picture.width=1000;picture.height=307;picture.draggable=false;
      tally.className='ship-caption';scene.append(pier,picture,tally);
      head.append(label,input,status,summary,menu,draftCancel);
      const main=document.createElement('div');main.className='ship-main';main.append(head,progress,hint,enter,body,confirmation,vessel.status);
      card.append(scene,main);updateCard();$('ship-cards').append(card);
    }
    refreshGangCards();
  }
  addShip.onclick=()=>{
    if(state.count>=3)return;
    state.count++;save();renderCards();
    $('ship-name-'+(state.count-1)).focus();
  };
  document.addEventListener('click',event=>{if(!event.target.closest?.('.ship-actions'))closeMenus();});
  document.addEventListener('keydown',event=>{
    const menu=event.target.closest?.('.ship-menu-pop');
    if(event.key==='Escape'){closeMenus(true);return;}
    if(!menu||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();const items=[...menu.querySelectorAll('button:not([hidden])')],index=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next].focus();
  });
  window.addEventListener('vos-fleet-updated',updateAddButton);

  const suggestedShips=['CAPE ALTIUS','XIN WEI HAI','CMA CGM MISSISSIPPI','LOG-IN EVOLUTION','COSTA DIADEMA','JAZAN','LOG-IN RESILIENTE','MARIA H','MAERSK PANGANI','MSC JAGUAR IX','GSL NINGBO','TENO','MSC LICIA X','ACASTOS','LOG-IN EXPERIENCE','NC BREDA','LOG-IN JACARANDA'];
  const suggestionList=document.getElementById('ship-suggestions');suggestedShips.forEach(name=>{const option=document.createElement('option');option.value=name;suggestionList.append(option);});
  window.vosEstado.updateShip=(id,patch)=>{
    const ship=state.ships.find(s=>s.id===id);
    if(!ship)return false;
    const before={...ship};
    Object.assign(ship,patch);
    save();
    if(fleetVersion!==JSON.stringify(state)||!state.ships.includes(ship)){
      Object.assign(ship,before);return false;
    }
    if(patch.name){confirmedNames.add(id);}
    if(patch.name||patch.berth!==undefined)renderCards();
    return true;
  };
  window.vosEstado.importFleet=(fleet,id)=>{
    state=fleet;fleetVersion=JSON.stringify(fleet);
    confirmedNames.add(id);
    renderCards();
    window.dispatchEvent(new CustomEvent('vos-fleet-updated',{detail:state}));
  };
  renderCards();
  refreshGangCards();
  updateAddButton();
  window.dispatchEvent(new CustomEvent('vos-fleet-updated',{detail:state}));
})();

