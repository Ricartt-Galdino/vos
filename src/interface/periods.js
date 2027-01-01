(()=>{
  'use strict';
  const Oco=window.vosOcorrencias,Est=window.vosEstado,Per=window.vosPeriodo,Val=window.vosValores,Ter=window.vosTernos,Nav=window.vosNavio;
  const {el,btn}=window.vosComum,E=window.vosExcel,R=window.vosRecords;
  const schedule=document.querySelector('.phrase-schedule');
  const list=el('div','','period-list');
  list.setAttribute('role','group');
  list.setAttribute('aria-label','Períodos do terno');
  const total=el('strong'),notice=el('span');
  notice.setAttribute('role','status');
  total.className='period-aggregate';
  document.querySelector('.occurrence-summary').before(total);
  const pad=n=>String(n%24).padStart(2,'0');
  const label=p=>p.date.split('-').reverse().join('/')+' · '+pad(p.shift)+'00 x '+pad(p.shift+6)+'00';
  const stamp=p=>Date.parse(p.date+'T00:00:00Z')+p.shift*3600000;
  const {slot:period,read}=window.vosComum;
  const storage='vos-periods-v1:';
  function sum(rows,ctx,time){
    const stats={load:0,disch:0,delay:0,hours:0};
    for(const [hour,row] of rows.entries()){
      // Na TROCA, os contêineres do 2º guindaste contam no período, como na linha do total.
      const swap=Val.mphData(Per.keyOf({id:ctx.id,gang:ctx.gang,...period(time),hour}));
      stats.load+=(row.values.LOAD||0)+(Number(swap?.load2)||0);stats.disch+=(row.values.DISCH||0)+(Number(swap?.disch2)||0);
      for(const code of E.copyFields.stops)stats.delay+=row.minutes[code]||0;
      if(row.hasData)stats.hours++;
    }
    stats.mph=rows;
    return stats;
  }
  const amount=s=>'Carga '+s.load+' · Descarga '+s.disch+' · Paradas '+Val.format(s.delay);
  let cache;
  function previous(ctx,time,key){
    const sources=[key,'vos-hourly-phrases-v1','vos-valores-excel-v1','vos-n4-moves-v1','vos-calculation-basis-v1','vos-minutos-v1','vos-equipment-timeline-v1','vos-auto-ships-v1','vos-gang-hours-v1:'+JSON.stringify([ctx.id,ctx.gang])];
    const raw=sources.map(k=>localStorage.getItem(k));
    if(cache?.key===key&&cache.time===time&&raw.every((v,i)=>v===cache.raw[i]))return cache;
    const others=[],ship=window.vosAssistant.ship();
    const slots=new Set(Object.keys(read(key)).map(Number).filter(t=>Number.isFinite(t)&&Math.abs(t)<8640000000000000));
    const texts=Est.texts(),values=read(sources[2]),events=read(sources[3]);
    const changes=Object.entries(read(sources[4])).filter(([,b])=>b?.mph?.change).map(([k])=>k);
    for(const k of new Set([...Object.keys(texts),...Object.keys(values),...Object.keys(events),...changes])){
      if(!texts[k]?.trim?.()&&!Object.keys(values[k]||{}).length&&!events[k]?.length&&!Val.mphData(k)?.change)continue;
      let tuple;
      try{tuple=JSON.parse(k);}catch{continue;}
      if(!Array.isArray(tuple))continue;
      const [id,gang,date,shift]=tuple;
      if(id!==ctx.id||!Per.decode(k))continue;
      if(gang!==ctx.gang){
        const text=texts[k]||'',base={id,gang,equipment:ship?.equipment?.[gang-1]||''};
        const row=Val.snapshot(base,k,text,Oco.summarizeOccurrences(text),true);
        if(row.hasData)others.push({row,key:k,date,shift,gang});
        continue;
      }
      const t=stamp({date,shift});
      if(Number.isFinite(t))slots.add(t);
    }
    for(const t of Nav.slots(ship,ctx.gang))slots.add(t);
    slots.delete(time);
    const items=new Map();
    for(const t of slots){
      const {date,shift}=period(t);
      const rows=Array.from({length:6},(_,i)=>{
        const k=JSON.stringify([ctx.id,ctx.gang,date,shift,i]),text=texts[k]||'';
        return Val.snapshot(ctx,k,text,Oco.summarizeOccurrences(text),true);
      });
      items.set(t,sum(rows,ctx,t));
    }
    cache={key,time,raw,items,others};return cache;
  }
  const before=el('div'),after=el('div'),live=el('section','','period-active'),title=el('div');
  const back=el('button','↑ Voltar à grade','period-jump');
  back.type='button';
  back.onclick=()=>{
    if(live.classList.contains('period-closed'))live.querySelector('.period-fold').click();
    live.scrollIntoView?.({block:'center',behavior:calm?.matches?'instant':'smooth'});
    document.querySelector('#phrase-hours [aria-pressed=true]')?.focus({preventScroll:true});
  };
  const footer=el('button','','period-plus'),collapsed=new Map(),remember=new Map();
  // Só o período em edição abre sozinho: a grade fica à vista sem rolar. O botão
  // "Mostrar todos" abre os demais e a escolha vale para as próximas visitas.
  const showPast=()=>!!window.vosUi?.get('past');
  const isClosed=(id,active)=>collapsed.has(id)?collapsed.get(id):!active&&!showPast();
  const tools=el('div','','period-tools-bar'),toggleAll=el('button');
  toggleAll.type='button';
  toggleAll.onclick=()=>morph(()=>{collapsed.clear();window.vosUi?.set('past',!showPast());signature='';render(lastStates);});
  tools.append(toggleAll);
  footer.type='button';
  let signature='',last='',editing='',lastStates=null;
  function open(t,index,field,fromPointer=false){
    // Ao editar outra grade já aberta, mantenha a anterior visível.
    if(last&&!isClosed(last,true)&&!isClosed(editing+'@'+t,false))collapsed.set(last,false);
    const p=period(t);
    R.switchHour(p.date,p.shift,index??remember.get(editing+'@'+t)??0);
    if(!field)return;
    const hour=window.vosEstado.schedule().hour;
    const control=field==='REQ'?live.querySelector('.req-select'):live.querySelector('.sheet-value[data-row="'+hour+'"][data-field="'+field+'"] :is(select,input)');
    if(control){control.focus({preventScroll:true});control.select?.();}
    else if(field==='CHANGE')window.vosStatement.change();
    else window.vosPeriodSheet.select(hour,field,fromPointer);
  }
  function preview(t,slot,states,req,{lines,summary}){
    const frame=el('div','','period-preview'),grid=el('div','','period-matrix');
    const fields=Array.from(live.querySelectorAll('.sheet-label'),n=>n.dataset.field);
    const number=k=>['LOAD','DISCH','HCM','GBM','HLL'].includes(k);
    const fmt=(k,v)=>v==null?'':number(k)?v:Val.format(v);
    for(const k of fields){
      const heading=el('b',k);
      heading.dataset.field=k;
      heading.title=Val.descriptions[k]||k;
      // Mesma legenda e mesma altura da tabela em edição: a linha não pula ao trocar de período.
      const note=live.querySelector('.sheet-label[data-field="'+k+'"] span[data-brief]');
      if(note&&!['HORA','REQ','CRANE','DRIVER'].includes(k)){heading.dataset.brief=note.dataset.brief;heading.dataset.full=note.textContent;}
      grid.append(heading);
    }
    states.forEach((r,hour)=>{
      const {adjust,qty,gut,deficit}=lines[hour],row=el('button','','period-hour');
      row.type='button';row.style.gridRow=String(hour+2);
      const hh=pad(slot.shift+hour)+'×'+pad(slot.shift+hour+1);
      row.setAttribute('aria-label','Editar '+hh+' · '+label(slot));
      const slotKey=Per.keyOf({...slot,hour});
      if(r.hasData)row.dataset.state=r.state;
      const text={HORA:hh,REQ:'',CRANE:Val.shownEquipment(slotKey,r).replace(/(\d+)$/,' $1')||'—',DRIVER:Ter.driverAt({...slot,hour})||'—',
        CHANGE:adjust.change||'',GUT:gut?Val.format(gut):'',TOTAL:r.hasData?Val.format(qty):''};
      for(const k of fields){
        const missing=r.invalid.includes(k)||r.missingTimes.includes(k);
        const cell=el('span',text[k]??(missing?'!':r.mutedZeros.includes(k)?'':fmt(k,r.values[k]??r.minutes[k])));
        if(missing||r.missingPhrases?.includes(k))cell.classList.add('is-issue');
        else if(deficit&&['LOAD','DISCH','GBM','HCM'].includes(k)&&r.values[k]!=null)cell.classList.add('below-target');
        if((r.values[k]??r.minutes[k])!=null&&Val.originOf(slotKey,k)==='manual')cell.dataset.origin='manual';
        if((r.values[k]??r.minutes[k])===0)cell.dataset.zero='';
        if(k==='CHANGE'&&adjust.change){
          const at=window.vosPeriodSheet.changeTime(slot.shift+hour,adjust.changeMinute);
          cell.classList.add('change-set','change-'+adjust.change.toLowerCase());
          cell.replaceChildren(el('b',adjust.change),el('small',at));
        }
        cell.dataset.col=k;cell.title=hh+' · '+(Val.descriptions[k]||k)+' · '+(cell.children.length?[...cell.children].map(n=>n.textContent).join(' · '):cell.textContent);
        row.append(cell);
      }
      row.onclick=e=>open(t,hour,e.target.dataset.col||'HORA',e.detail>0);
      grid.append(row);
    });
    const request=el('button',req?'REQUESTED':'NOT REQUESTED','period-req');
    request.type='button';request.onclick=()=>open(t,0,'REQ');grid.append(request);
    const sum=el('strong','Total do período');sum.style.gridColumn='1 / 5';grid.append(sum);
    for(const k of fields.slice(4))grid.append(el('strong',req?fmt(k,summary[k])||'—':'—'));
    frame.append(grid);
    return frame;
  }
  const hourMs=3600000;
  function removal(ctx,t){
    const ship=window.vosAssistant.ship(),p=period(t),group=JSON.stringify([ctx.id,ctx.gang]);
    const requestKey=ctx.gang+'/'+p.date+'/'+p.shift;
    const stores=new Map();
    function get(key){
      const raw=localStorage.getItem(key),value=JSON.parse(raw||'{}');
      stores.set(key,{raw,value,original:JSON.stringify(value)});
      return value;
    }
    const slots=get(storage+group),texts=get('vos-hourly-phrases-v1'),values=get('vos-valores-excel-v1');
    const bases=get('vos-calculation-basis-v1'),events=get('vos-n4-moves-v1'),tracking=get('vos-lancamentos-v1');
    const times=get('vos-equipment-timeline-v1'),gang=get('vos-gang-hours-v1:'+group);
    const analysis=get('vos-analysis-v1')[ctx.id],windows=analysis?.windows?.[p.date+'@'+p.shift];
    const requests={...ship.vos?.requests},hasRequest=Object.hasOwn(requests,requestKey);
    let filled=!!requests[requestKey]||!!windows?.[ctx.gang];
    delete requests[requestKey];
    if(windows)delete windows[ctx.gang];
    if(analysis?.pausas)analysis.pausas=window.vosIntervalos.forget(analysis.pausas,ctx.gang,t,t+6*hourMs);
    delete slots[t];
    for(let hour=0;hour<6;hour++){
      const key=Per.keyOf({...ctx,...p,hour});
      if(texts[key]?.trim()||Object.keys(values[key]||{}).length||events[key]?.length||
        bases[key]?.imported||Object.keys(bases[key]?.mph||{}).length||tracking[key]||
        gang.cells?.[key]||gang.drivers?.[key]||analysis?.extra?.[key])filled=true;
      for(const obj of [texts,values,bases,events,tracking,gang.cells,gang.drivers,analysis?.extra])if(obj)delete obj[key];
    }
    const end=t+6*hourMs,timeline=times[group];
    if(timeline?.changes){
      const inside=timeline.changes.filter(c=>c.time>=t&&c.time<end);
      if(inside.length){
        if(inside.some(c=>!c.carry))filled=true;
        timeline.changes=timeline.changes.filter(c=>c.time<t||c.time>=end);
        // Preserve the equipment inherited by later hours.
        if(!timeline.changes.some(c=>c.time===end)){
          const lastChange=inside.sort((a,b)=>a.time-b.time).at(-1);
          timeline.changes.push({time:end,equipment:lastChange.equipment,carry:true});
          timeline.changes.sort((a,b)=>a.time-b.time);
        }
      }
    }
    const fleetVersion=localStorage.getItem('vos-auto-ships-v1');
    function commit(){
      if(fleetVersion!==localStorage.getItem('vos-auto-ships-v1')||[...stores].some(([k,v])=>localStorage.getItem(k)!==v.raw))
        throw Error('Os dados mudaram. Confira o período novamente.');
      const written=[];
      try{
        for(const [k,v] of stores){
          const next=JSON.stringify(v.value);
          if(next===v.original)continue;
          localStorage.setItem(k,next);written.push(k);
        }
        if(hasRequest&&!window.vosEstado.updateShip(ctx.id,{vos:{...ship.vos,requests}}))throw Error();
      }catch{
        for(const k of written.reverse())localStorage.setItem(k,stores.get(k).raw);
        throw Error('Não foi possível excluir. Confira o armazenamento e tente novamente.');
      }
      E.applyImport(values,bases,times);R.applyImport(texts);window.vosAnalysis.reloadSettings();
      window.dispatchEvent(new StorageEvent('storage',{key:'vos-lancamentos-v1'}));
    }
    return {filled,commit};
  }
  let visibleTimes=[],asking,drawn=new Map();
  function arrange(box,wanted){
    wanted.forEach((n,i)=>{if(box.children[i]!==n)box.insertBefore(n,box.children[i]||null);});
    while(box.children.length>wanted.length)box.lastElementChild.remove();
  }
  function requestRemoval(t,name,bar){
    asking?.remove();
    const ctx=window.vosEstado.context(),now=stamp(window.vosEstado.schedule()),id=editing+'@'+t;
    const P=window.vosAssistant;
    let plan;
    try{plan=removal(ctx,t);}catch{Est.notify('Não foi possível verificar os registros deste período.');return;}
    const remaining=visibleTimes.filter(v=>v!==t);
    const remove=()=>{
      asking?.remove();
      try{plan.commit();}catch(e){Est.notify(e.message);return;}
      collapsed.delete(id);remember.delete(id);cache=null;signature='';
      if(now===t){
        const dest=remaining.filter(v=>v<t).at(-1)??remaining[0]??t;
        open(dest);
      }else{
        const s=window.vosEstado.schedule();R.switchHour(s.date,s.shift,s.hour);
      }
      window.dispatchEvent(new Event('vos-records-synced'));
      P.refresh();
      Est.notify(remaining.length?name+' excluído · '+ctx.gang+'º terno':'Período limpo.');
    };
    if(!plan.filled)return remove();
    asking=el('div','','period-confirm');
    asking.setAttribute('role','alert');
    const cancel=btn('Cancelar',()=>{asking.remove();bar.querySelector('.period-delete').focus();});
    asking.append(el('span','Excluir '+name+' de '+P.ship().name+' · '+ctx.gang+'º terno · '+label(period(t))+'? Os registros dessas 6 horas serão apagados.'),
      cancel,btn('Excluir período',remove,'period-erase'));
    bar.append(asking);cancel.focus({preventScroll:true});
    asking.onkeydown=e=>{if(e.key==='Escape')cancel.click();};
  }
  // Mudar a data ou a escala: leva as 6 horas inteiras (period-move.js).
  function requestMove(t,name,bar){
    asking?.remove();
    const P=window.vosAssistant,M=window.vosPeriodMove,ctx=window.vosEstado.context(),ship=P.ship();
    const from=period(t),others=M.gangsAt(ship,t).filter(g=>g!==ctx.gang);
    asking=el('form','','period-confirm period-move-box');
    const date=el('input'),shift=el('select'),all=el('input'),info=el('small'),go=btn('Mudar data',()=>{},'period-go');
    date.type='date';date.value=from.date;date.required=true;
    for(const n of [7,13,19,1])shift.append(new Option(pad(n)+':00 – '+pad(n+6)+':00',n));
    shift.value=from.shift;all.type='checkbox';all.checked=others.length>0;go.type='submit';info.setAttribute('role','status');
    const fields=el('div','','period-move-fields');fields.append(P.label('Nova data',date),P.label('Período',shift));
    if(others.length){const line=el('label','','period-move-all');line.append(all,'Levar também '+others.map(g=>g+'º').join(', ')+' terno'+(others.length>1?'s':''));fields.append(line);}
    const gangs=()=>all.checked?[ctx.gang,...others]:[ctx.gang],target=()=>stamp({date:date.value,shift:+shift.value});
    const check=()=>{
      const to=target(),stop=M.problem(ship,gangs(),t,to);
      go.disabled=!!stop;
      info.textContent=stop||'Leva valores, observações, guindaste e operador das 6 horas para '+label(period(to))+'.';
    };
    date.oninput=shift.onchange=all.onchange=check;
    const cancel=btn('Cancelar',()=>{asking.remove();bar.querySelector('.period-move').focus();});
    asking.append(el('strong','Mudar a data do '+name),fields,info,cancel,go);
    asking.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancel.click();}};
    asking.onsubmit=e=>{
      e.preventDefault();
      const to=target(),list=gangs(),hour=window.vosEstado.schedule().hour,id=editing+'@'+t;
      try{M.move(ship.id,list,t,to);}catch(error){info.textContent=error.message;return;}
      asking.remove();collapsed.delete(id);remember.delete(id);cache=null;signature='';
      const p=period(to);R.switchHour(p.date,p.shift,hour);
      window.dispatchEvent(new Event('vos-records-synced'));window.dispatchEvent(new Event('vos-equipment-updated'));P.refresh();
      const done=list.map(g=>g+'º').join(', ')+' terno'+(list.length>1?'s':'')+' · agora em '+label(p)+' · Ctrl+Z desfaz';
      Est.notify(done);
      window.vosLink?.describe?.(ship.id).then(link=>{if(link)Est.notify(done+'. A planilha '+link.name+' foi guardada com a data antiga: confira em Planilha VOS antes de salvar.');}).catch(()=>{});
    };
    bar.append(asking);check();date.focus({preventScroll:true});
  }
  const icon=d=>'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const icons={copy:icon('M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM5 15H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h9a1 1 0 0 1 1 1v1'),done:icon('M5 12.5l4.5 4.5L19 7.5')};
  async function copyStops(t,name,b){
    const text=window.vosParadas.text(Est.context(),period(t));
    if(!text)return Est.notify('O '+name+' não tem parada para copiar.');
    try{await navigator.clipboard.writeText(text);}
    catch{return Est.notify('O navegador não deixou copiar. Clique na página e tente de novo.');}
    b.innerHTML=icons.done;b.classList.add('period-copied');Est.notify('Paradas do '+name+' copiadas.');
    setTimeout(()=>{b.innerHTML=icons.copy;b.classList.remove('period-copied');},1600);
  }
  function header(section,t,active,stats,name){
    const id=editing+'@'+t,p=period(t);
    const bar=el('div','','period-head'),fold=el('button','','period-fold');
    const line=el(active?'div':'button','','period-line');
    if(active)line.setAttribute('aria-current','true');
    else{line.type='button';line.onclick=()=>open(t);}
    line.append(el('strong',name),el('b',pad(p.shift)+':00 – '+pad(p.shift+6)+':00'),
      el('time',p.date.split('-').reverse().join('/')),el('span',amount(stats)),
      el('small',stats.hours+'/6 h'),el('em',active?'Em edição':'Editar'));
    fold.type='button';
    function sync(){
      const closed=isClosed(id,active);
      section.classList.toggle('period-closed',closed);
      fold.textContent=closed?'+':'−';
      fold.title=(closed?'Expandir ':'Minimizar ')+name;
      fold.setAttribute('aria-label',fold.title);
      fold.setAttribute('aria-expanded',String(!closed));
    }
    fold.onclick=()=>morph(()=>{collapsed.set(id,!isClosed(id,active));sync();});
    sync();bar.sync=sync;bar.append(fold,line);
    if(!back.hidden){
      const jump=el('button','Observações','period-jump');
      jump.type='button';jump.setAttribute('aria-label','Observações do '+name);
      jump.onclick=()=>{
        if(!active)open(t);
        if(window.vosEscrever)return window.vosEscrever.open();
        const editor=document.getElementById('phrase-result');
        editor.focus({preventScroll:true});editor.scrollIntoView?.({block:'center',behavior:calm?.matches?'instant':'smooth'});
      };
      bar.append(jump);
    }
    if(stats.hours){
      const copy=btn('',()=>copyStops(t,name,copy),'period-copy');
      copy.title='Copiar as paradas do '+name;copy.setAttribute('aria-label',copy.title);
      copy.innerHTML=icons.copy;bar.append(copy);
      const shift=btn('',()=>requestMove(t,name,bar),'period-move');
      shift.title='Mudar a data do '+name+' · '+label(p);shift.setAttribute('aria-label',shift.title);
      shift.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4M16 2v4M3 10h18M21 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h7M15 18h7m-3-3 3 3-3 3"/></svg>';
      bar.append(shift);
    }
    const trash=btn('',()=>requestRemoval(t,name,bar),'period-delete');
    trash.title='Excluir '+name+' · '+label(p);
    trash.setAttribute('aria-label',trash.title);
    trash.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
    bar.append(trash);
    return bar;
  }
  // A faixa dos ternos fica presa no topo (fluxo.css). A altura dela vale para a rolagem até a hora.
  function pinTop(){
    const panel=schedule.closest('.phrase-panel'),nav=panel?.querySelector('.book-nav');
    if(!nav||typeof ResizeObserver!=='function')return;
    const measure=()=>{if(nav.offsetHeight)panel.style.setProperty('--pin-nav',nav.offsetHeight+'px');};
    new ResizeObserver(measure).observe(nav);measure();
  }
  function render(states){
    const ctx=window.vosEstado.context(),panel=document.querySelector('.phrase-panel .excel-panel');
    if(!ctx||!states||!panel)return;
    lastStates=states;
    if(!list.isConnected){
      const scroll=panel.querySelector('.sheet-scroll'),copy=panel.querySelector('.sheet-copy-bar');
      (copy||scroll).before(list);
      list.className='period-stack';
      list.append(tools,before,live,after,footer,notice);
      document.querySelector('.sheet-remarks strong').after(back);
      if(copy)toggleAll.before(copy);
      live.append(title,scroll);
      pinTop();
    }
    const key=storage+JSON.stringify([ctx.id,ctx.gang]),now=stamp(window.vosEstado.schedule());
    const history=previous(ctx,now,key);
    const items=new Map(history.items);items.set(now,sum(states,ctx,now));
    const times=[...items.keys()].sort((a,b)=>a-b);
    window.gangHours.render(ctx);
    window.vosMph.render(ctx,times,items,now,history.others.map(p=>({...p,adjust:Ter.adjust(p.key)})));
    const ship=window.vosAssistant.ship();
    visibleTimes=times;
    back.hidden=times.length<2;
    editing=key;
    remember.set(key+'@'+now,window.vosEstado.schedule().hour);
    if(last!==key+'@'+now){last=key+'@'+now;collapsed.delete(last);}
    const sig=JSON.stringify([key,now,history.raw.at(-1),[...history.items],ship?.vos?.requests,ship?.vos?.start,times.map(t=>{
      const {load,disch,delay,hours}=items.get(t);
      return [t,load,disch,delay,hours];
    })]);
    if(sig===signature)return;
    signature=sig;
    const all={load:0,disch:0,delay:0};
    // O editor é reutilizado: a posição horizontal pertence ao período, não ao elemento.
    const scroller=live.querySelector('.sheet-scroll');
    const offsets=new Map([...list.querySelectorAll('.period-preview,.sheet-scroll')].map(e=>[e.dataset.time,e.scrollLeft]));
    scroller.dataset.time=String(now);
    asking?.remove();
    notice.textContent='';
    const above=[],below=[],moved=[];
    const pool=drawn;drawn=new Map();
    times.forEach(t=>{
      const stats=items.get(t),slot={...ctx,...period(t)};
      const req=Nav.requested(slot,!!stats.hours,ship);
      if(req)for(const k in all)all[k]+=stats[k];
      const num=1+(t-(ship?.vos?.start??times[0]))/21600000;
      const name=num>0&&num<=16?num+'º período':'Fora do VOS';
      if(t===now){title.replaceChildren(header(live,t,true,stats,name));return;}
      // Período sem mudança reaproveita o que já está desenhado.
      const data=window.vosPeriodSheet.sheetData(stats.mph,slot,req);
      const mark=JSON.stringify([key,name,back.hidden,req,stats,data,stats.mph.map((_,hour)=>Ter.driverAt({...slot,hour})||'')]);
      let section=pool.get(t)?.mark===mark?pool.get(t).section:null;
      if(section)section.firstChild.sync();
      else{
        section=el('section','','period-past');
        section.append(header(section,t,false,stats,name),preview(t,slot,stats.mph,req,data));
      }
      drawn.set(t,{mark,section});
      const side=t<now?before:after;(t<now?above:below).push(section);
      if(section.parentNode!==side)side.append(section);
      const frame=section.lastChild;frame.dataset.time=t;
      // Mexer na rolagem obriga o navegador a medir a página: fica para o fim, e só onde havia rolagem.
      if(offsets.get(String(t)))moved.push(frame);
    });
    // Só troca o que mudou: esvaziar a lista encolhia a página e a tela pulava ao digitar.
    arrange(before,above);arrange(after,below);
    for(const frame of moved)frame.scrollLeft=offsets.get(frame.dataset.time);
    scroller.scrollLeft=offsets.get(String(now))||0;
    total.textContent='Total do '+ctx.gang+'º terno · '+amount(all);
    tools.hidden=toggleAll.hidden=times.length<2;
    toggleAll.textContent=showPast()?'Recolher os outros períodos':'Mostrar todos os períodos';
    toggleAll.setAttribute('aria-pressed',String(showPast()));
    const next=times.at(-1)+6*3600000;
    footer.title='Adicionar '+label(period(next));
    footer.textContent='+ Adicionar período · '+label(period(next));
    footer.onclick=()=>{
      const saved=read(key);
      saved[now]=true;saved[next]=true;
      try{localStorage.setItem(key,JSON.stringify(saved));}
      catch{notice.textContent='Não foi possível salvar o período.';return;}
      open(next);
    };
  }
  // O gráfico de MPH e o histórico de períodos são redesenhados logo depois de a
  // tela mostrar a nova linha, para o clique responder na hora. Cliques seguidos
  // desenham só o último estado. A primeira montagem continua imediata.
  const deferPaint=typeof requestAnimationFrame==='function'&&!/jsdom/i.test(navigator.userAgent||'');
  let pendingStates=null,frame=0;
  // ---- Movimento contínuo ao trocar de período, de terno ou ao recolher ----
  // O layout novo é aplicado de uma vez; cada bloco parte de onde estava na tela e
  // desliza até o lugar novo (transform), enquanto o período que abre se revela e o
  // que fecha se recolhe (clip-path) no mesmo ritmo. Nada salta e nada é digitável
  // com atraso: os campos já estão prontos desde o primeiro quadro.
  const calm=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const EASE='cubic-bezier(.22,.68,.28,1)',TIME=220;
  const fluid=()=>deferPaint&&!calm?.matches&&typeof live.animate==='function';
  const shown=n=>n.offsetHeight>0;
  const timeOf=sec=>sec===live?last.split('@')[1]:sec.querySelector('.period-preview')?.dataset.time;
  const sections=()=>[...before.children,...(live.isConnected?[live]:[]),...after.children];
  // Blocos que podem mudar de lugar: os do painel, os da lista e cada período.
  function movers(){
    const map=new Map(),panel=list.closest('.phrase-panel');
    if(!panel)return map;
    for(const n of [...panel.children,...list.parentElement.children,tools,footer])if(!n.contains(list)&&shown(n))map.set(n,n);
    for(const sec of sections()){const t=timeOf(sec);if(t)map.set('t'+t,sec);}
    return map;
  }
  const headOf=sec=>sec.firstElementChild?.offsetHeight||0;
  // Quanto do corpo do período está à mostra agora, inclusive no meio de um recolhimento.
  function bodyOf(n){
    const open=!n.classList.contains('period-closed'),full=open?n.offsetHeight-headOf(n):0;
    const inset=/^inset\(([^)]*)\)/.exec(getComputedStyle(n).clipPath||'')?.[1].split(' ').map(parseFloat);
    const bottom=inset?inset[2]??inset[0]:0;
    return open?Math.max(0,full-Math.max(0,bottom)):Math.max(0,-bottom>2?-bottom:0);
  }
  // Lê a posição visível agora, inclusive no meio de outro movimento.
  function snapshot(){
    const spots=new Map();
    for(const [k,n] of movers())spots.set(k,{top:n.getBoundingClientRect().top,body:typeof k==='string'?bodyOf(n):0});
    return {spots,live:'t'+last.split('@')[1],at:performance.now()};
  }
  let playing=[];
  function halt(){
    const old=playing;playing=[];
    for(const {a,end} of old){a.cancel();end?.();}
  }
  // Faixa livre da tela: abaixo do topo fixo e acima da borda de baixo.
  function viewTop(){
    const panel=list.closest('.phrase-panel');let end=0;
    for(const n of panel?.querySelectorAll(':scope>.book-nav')||[]){
      const css=getComputedStyle(n);
      if(css.position==='sticky')end=Math.max(end,(parseFloat(css.top)||0)+n.offsetHeight);
    }
    return end+8;
  }
  function settleScroll(was,row){
    const top=viewTop(),old=was.spots.get(was.live),box=live.getBoundingClientRect();
    let delta=0;
    if(was.stay)return;
    if(row!=null){
      // A linha clicada já estava visível. Não centralize a grade inteira.
      const current=live.querySelector('#phrase-hours [aria-pressed=true]');
      if(current)delta=current.getBoundingClientRect().top-row;
    }else if(old&&old.top+old.body<top){
      // A grade estava acima da vista (ex.: digitando nas observações): o que está à vista não se mexe.
      for(const [k,n] of movers()){
        const w=was.spots.get(k);
        if(w&&w.top>=top){delta=n.getBoundingClientRect().top-w.top;break;}
      }
    }else{
      const a=box.top,b=box.bottom,end=innerHeight-10-(window.vosEscrever?.height()||0);
      if(b>end)delta+=Math.min(b-end,a-top);else if(a<top)delta-=top-a;
    }
    if(Math.abs(delta)>=1)window.scrollBy({top:delta,behavior:'instant'});
  }
  function morph(change,was=null,row=null,scroll=false){
    if(!fluid()||!list.isConnected){change();return;}
    was??=snapshot();
    const root=document.documentElement,anchor=root.style.overflowAnchor;root.style.overflowAnchor='none';
    halt();change();
    // Libera as alturas reservadas da escala anterior antes de medir (motion.js).
    window.vosStableLayout?.check();
    if(scroll)window.vosAssistant.settle?.(TIME+40);
    if(scroll)settleScroll(was,row);
    const next=[];
    for(const [k,n] of movers()){
      const top=n.getBoundingClientRect().top,w=was.spots.get(k);
      const open=!n.classList.contains('period-closed'),head=typeof k==='string'?headOf(n):0;
      next.push({k,n,w,dy:w?w.top-top:0,open,head,body:head&&open?n.offsetHeight-head:0});
    }
    const place=layoutTop();
    // Daqui em diante só escreve: nada volta a medir a página neste clique.
    const timing={duration:TIME,easing:EASE};
    for(const {k,n,w,dy,open,head,body} of next){
      const from={},to={};
      if(Math.abs(dy)>=1&&Math.abs(dy)<innerHeight*1.5){from.transform='translateY('+dy+'px)';to.transform='none';}
      let closing=false;
      if(typeof k==='string'){
        if(!w){from.opacity=0;to.opacity=1;}
        else if(open&&!(was.live===k&&k==='t'+last.split('@')[1])&&w.body<body-2){from.clipPath='inset(-2px -2px '+(body-w.body)+'px -2px)';to.clipPath='inset(-2px)';}
        else if(!open&&w.body){
          // Conteúdo do período que fecha: continua visível fora do fluxo até terminar de recolher.
          closing=true;n.style.setProperty('--corpo',w.body+'px');n.style.height=head+'px';n.classList.add('period-closing');
          from.clipPath='inset(-2px -2px '+(-w.body)+'px -2px)';to.clipPath='inset(-2px)';
        }
      }
      if(!Object.keys(from).length)continue;
      const a=n.animate([from,to],timing),end=closing?()=>{n.classList.remove('period-closing');n.style.height='';n.style.removeProperty('--corpo');}:null;
      if(end)a.onfinish=end;
      playing.push({a,end});
    }
    root.style.overflowAnchor=anchor;
    holdAt(place);
  }
  // Blocos acima (MPH, faixas de status) ainda podem mudar de altura nos quadros
  // seguintes: mantém a grade no lugar por meio segundo, corrigindo antes de pintar.
  // Usa a posição do layout, que não inclui o deslizamento em andamento.
  const layoutTop=()=>{let y=-window.scrollY;for(let n=live;n;n=n.offsetParent)y+=n.offsetTop;return y;};
  let holds=0;
  window.vosPeriodView={top:viewTop,release(){holds++;document.documentElement.style.overflowAnchor='';}};
  function holdAt(anchor){
    const until=performance.now()+500;let stop=false,frames=0;
    // A ancoragem de rolagem do navegador brigaria com esta correção: fica desligada só agora.
    const root=document.documentElement;root.style.overflowAnchor='none';const mine=++holds;
    const cancel=()=>{stop=true;};
    const events=['wheel','touchstart','keydown','mousedown'];
    for(const ev of events)window.addEventListener(ev,cancel,{once:true,passive:true});
    requestAnimationFrame(function hold(){
      // Meio segundo e pelo menos 20 quadros (em aba lenta os quadros espaçam).
      if(stop||mine!==holds||performance.now()>until&&++frames>20){
        for(const ev of events)window.removeEventListener(ev,cancel);
        if(mine===holds)root.style.overflowAnchor='';
        return;
      }
      const drift=layoutTop()-anchor;
      if(Math.abs(drift)>=1)window.scrollBy({top:drift,behavior:'instant'});
      requestAnimationFrame(hold);
    });
  }
  // Enquanto se digita nas observações, o campo fica parado na tela, mesmo que algo acima
  // mude de altura. Rolar ou clicar devolve o controle na hora.
  let typing=0;
  const letGo=()=>{typing++;};
  for(const ev of ['wheel','touchstart','pointerdown'])window.addEventListener(ev,letGo,{capture:true,passive:true});
  document.addEventListener('input',e=>{
    const box=e.target;
    if(box.id!=='phrase-result'||window.vosEscrever?.docked()||!deferPaint||document.activeElement!==box)return;
    window.vosPeriodView.release();
    const mine=++typing,until=performance.now()+900,min=viewTop(),start=box.getBoundingClientRect().top;
    (function keep(){
      if(mine!==typing||document.activeElement!==box||document.querySelector('dialog[open]:not(.nao-prende)'))return;
      const now=box.getBoundingClientRect(),top=Math.max(min,Math.min(start,innerHeight-12-now.height)),drift=now.top-top;
      if(Math.abs(drift)>=1)window.scrollBy({top:drift,behavior:'instant'});
      if(performance.now()<until)requestAnimationFrame(keep);
    })();
  },true);
  // Posições lidas no clique ou na tecla, antes de a troca mexer no layout.
  let pressed=null;
  const press=row=>{pressed=fluid()&&list.isConnected&&live.offsetParent?{...snapshot(),row}:null;};
  document.addEventListener('pointerdown',e=>{
    const hour=e.target.closest?.('.period-hour');
    press(hour?hour.getBoundingClientRect().top:null);
    if(pressed)pressed.stay=!!e.target.closest?.('.period-past:not(.period-closed) .period-line,.period-req');
  },true);
  document.addEventListener('keydown',e=>{if(e.altKey)press(null);},true);
  function settle(states){
    const was=pressed&&performance.now()-pressed.at<1500?pressed:null;pressed=null;
    const gang=last.split('@')[0]!==gangKey();
    morph(()=>render(states),was,was?.row,true);
    // Terno novo: os valores mudam no lugar, com uma passagem curta.
    if(gang&&fluid())playing.push({a:live.querySelector('.sheet-scroll').animate([{opacity:.6},{opacity:1}],{duration:160,easing:'ease-out'})});
  }
  const gangKey=()=>{const ctx=window.vosEstado.context();return ctx?storage+JSON.stringify([ctx.id,ctx.gang]):'';};
  function queueRender(states){
    const nowKey=gangKey()&&gangKey()+'@'+stamp(window.vosEstado.schedule());
    if(list.isConnected&&live.offsetParent&&last&&nowKey&&nowKey!==last){
      if(frame&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(frame);frame=0;pendingStates=null;
      settle(states);return;
    }
    if(!deferPaint||!list.isConnected||document.hidden){render(states);return;}
    pendingStates=states;
    if(frame)return;
    frame=requestAnimationFrame(()=>setTimeout(()=>{frame=0;const next=pendingStates;pendingStates=null;render(next);},0));
  }
  window.addEventListener('vos-progress-updated',e=>queueRender(e.detail?.states));
})();
