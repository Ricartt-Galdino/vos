// VOS · Sugestões de bay nas ocorrências e controle do que já foi lançado no Excel.
(() => {
  'use strict';
  const Fro=window.vosFrota;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Val=window.vosValores;
  const engine=window.vosAnalysis,excel=window.vosExcel;
  const {byId:$,tag:el,button}=window.vosComum;
  const schedule=window.vosEstado.schedule,context=window.vosEstado.context;
  const gang=window.vosEstado.gangLabel;
  const equipment=s=>window.vosComum.equipment(s,'Sem equipamento');
  const row=(cls,...nodes)=>{const item=el('div',cls);item.append(...nodes);return item;};
  const stampLabel=time=>Per.dateLabel(time).slice(0,5)+' · '+Per.label(time);
  // Ocorrência em outra bay: oferece o translado ali mesmo, em vez de cobrar depois.
  let trip=null;
  function offerTrip(ctx,model,pos,field){
    const now=Per.stamp(schedule()),eq=ctx.equipment,resolve=Fro.bayFor(ctx.id);
    const r=model.records.find(x=>x.key===Per.keyOf({...ctx,...schedule()}));
    if(r?.mph?.change)return;
    // Bays por onde ele já passou nesta hora não pedem outro translado.
    const seen=[...(r?.places||[]),...(r?.routes||[]).flatMap(m=>[m.from,m.to])];
    const before=Math.max(...model.records.filter(x=>x.equipment===eq&&x.data&&x.time<now).map(x=>x.time));
    const gap=pos.record&&pos.record.time!==now&&now-before>3600000;
    const sts=/^STS/.test(eq),ref=sts&&Number(localStorage.getItem('vos-casaria-v1:'+ctx.id))||0;
    const check=(text,checked)=>{
      const label=el('label'),box=el('input'),name=el('span','',text);
      box.type='checkbox';box.checked=checked;label.append(box,name);return {label,box,name};
    };
    const move=check('',!gap),house=check('Teve passagem de casaria',false);
    move.box.id='trip-include';house.box.id='trip-house';
    const card=el('div','bay-assist bay-trip');card.hidden=true;
    card.append(move.label,el('small','',equipment(eq)+' estava na bay '+pos.bay+' · '+(pos.record?'registro de '+stampLabel(pos.record.time):'posição inicial')
      +(gap?'. Sem registros depois disso: marque se houve translado.':'')),house.label);
    (field.closest('.hct-pair')||field.closest('label')).after(card);
    let last='';
    trip=()=>{
      const typed=field.disabled?'':field.value.trim(),to=/^\d{1,3}$/.test(typed)?resolve(typed):'';
      card.hidden=!to||+to===+pos.bay||seen.some(b=>+b===+to);
      if(card.hidden)return null;
      if(to!==last){
        last=to;move.name.textContent='Incluir translado '+pos.bay+' → '+to;
        house.box.checked=!!ref&&(+pos.bay<=ref)!==(+to<=ref);
      }
      house.label.hidden=!sts||!move.box.checked;
      return {on:move.box.checked,from:pos.bay,to,casaria:sts&&house.box.checked?'Sim':'Não'};
    };
  }
  function suggest(code){
    trip=null;
    const ids={HCT:'hct-bay',CMO:'cmo-from',GBM:'gbm-bay',HLT:'hlt-bay'};
    const field=$(ids[code]),ctx=context();
    if(!field||!ctx)return;
    const form=field.form;
    form.querySelectorAll('.bay-assist').forEach(n=>n.remove());
    const ship=Fro.fleet().find(s=>s.id===ctx.id);
    if(!ship)return;
    const model=engine.throughHour(ship,schedule()),{overview}=model;
    const pos=overview.lastKnown.get(ctx.equipment);
    field.oninput=null;
    if(overview.uncertain.has(ctx.equipment)){
      field.value='';
      const warning=el('small','bay-assist bay-uncertain','Posição incerta de '+equipment(ctx.equipment)+'. Confira a bay antes de continuar.');
      (field.closest('.hct-pair')||field.parentElement).after(warning);
    }else if(pos){
      const source=equipment(ctx.equipment)+' · '+(pos.record?'última bay em '+stampLabel(pos.record.time):'bay inicial');
      const hint=el('small','bay-assist bay-origin');
      if(code==='HCT'||code==='CMO'){
        field.value=pos.bay;hint.textContent=equipment(ctx.equipment)+' · bay '+pos.bay+' · '+(pos.record?'registro de '+stampLabel(pos.record.time):'posição inicial');
        field.oninput=()=>{hint.hidden=field.value!==pos.bay;};
      }else{
        hint.append(button('bay-choice','Usar bay '+pos.bay,()=>{
          field.value=pos.bay;field.dispatchEvent(new Event('input',{bubbles:true}));
        }),document.createTextNode(source));
      }
      (field.closest('.hct-pair')||field.parentElement).after(hint);
    }
    if(pos&&code!=='CMO'&&!overview.uncertain.has(ctx.equipment))offerTrip(ctx,model,pos,field);
    if(code!=='HCT')return;
    const {hatch}=overview;
    const open=hatch.bays.filter(b=>b.open>0).sort((a,b)=>Number(b.bay===pos?.bay)-Number(a.bay===pos?.bay));
    const assist=el('div','bay-assist bay-hatches');
    const label=el('small','',open.length?'Fechar tampas abertas · todos os ternos':'Nenhuma tampa em aberto nos registros');
    assist.append(label);
    for(const item of open){
      const b=button('bay-choice','Bay '+item.bay+' · '+item.open+(item.open===1?' aberta':' abertas'),()=>{
        form.querySelector('[value="Fechamento"]').checked=true;
        field.value=item.bay;$('hct-quantity').value=item.open;
        field.dispatchEvent(new Event('input',{bubbles:true}));
        $('hct-quantity').focus();$('hct-quantity').select();
      });
      b.dataset.bay=item.bay;b.title='Preparar fechamento na bay '+item.bay+'. Ajuste a quantidade antes de adicionar.';
      const sources=hatch.events.filter(e=>e.bay===item.bay&&e.action==='opened'&&e.time>=(item.since||0));
      b.append(el('small','',[...new Set(sources.map(e=>e.gang+'º · '+stampLabel(e.time)))].join(' / ')||'Saldo inicial'));
      assist.append(b);
    }
    if(hatch.unknown||hatch.shortages.length){
      if(!open.length)label.textContent='Saldo de tampas a conferir';
      assist.append(el('small','bay-uncertain','Histórico incompleto. Confira a bay e a quantidade.'));
    }
    form.querySelector('fieldset').after(assist);
  }

  // Onde o guindaste está e quais tampas estão abertas, para a digitação rápida.
  function position(){
    const ctx=context(),ship=ctx&&Fro.fleet().find(s=>s.id===ctx.id);
    if(!ship)return {open:[]};
    const {overview}=engine.throughHour(ship,schedule()),eq=ctx.equipment,sts=/^STS/.test(eq);
    const ref=sts&&Number(localStorage.getItem('vos-casaria-v1:'+ctx.id))||0;
    return {bay:overview.uncertain.has(eq)?'':overview.lastKnown.get(eq)?.bay||'',sts,
      open:overview.hatch.bays.filter(b=>b.open>0).map(({bay,open})=>({bay,open})),
      house:(from,to)=>!!ref&&(+from<=ref)!==(+to<=ref)};
  }

  // Track the exact three clipboard payloads independently. Only a user action
  // confirms a paste. Store fingerprints instead of duplicating remarks.
  const storageKey='vos-lancamentos-v1';
  const titles={moves:'Movimentos',stops:'Paradas',phrases:'Frases'};
  const parts=Object.keys(titles);
  let tracking={},storageError=false;
  function load(){
    try{tracking=JSON.parse(localStorage.getItem(storageKey)||'{}')||{};storageError=false;}
    catch{storageError=true;}
  }
  load();
  function digest(text){
    if(!text.trim())return '';
    let a=2166136261,b=5381;
    for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;}
    return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
  }
  function fingerprint(part,text){
    if(part==='phrases')return digest(text.replace(/\r\n?/g,'\n'));
    return digest(text.split('\t').map(v=>/^\d+$/.test(v)?String(+v):v).join('\t'));
  }
  function payload(record,part){
    if(part==='phrases')return record.text;
    const {values,minutes}=record.row;
    return excel.copyFields[part].map(c=>values[c]??(minutes[c]!=null?Val.format(minutes[c]):'')).join('\t');
  }
  function save(changes){
    load();
    if(storageError)return;
    const next={...tracking};
    for(const {key,part,value} of changes){
      next[key]={...next[key]};
      if(value)next[key][part]=value;else delete next[key][part];
      if(!Object.keys(next[key]).length)delete next[key];
    }
    try{localStorage.setItem(storageKey,JSON.stringify(next));tracking=next;window.dispatchEvent(new Event('vos-launch-updated'));}
    catch{storageError=true;}
  }
  function copied(key,part,text){
    load();
    const hash=fingerprint(part,text),previous=tracking[key]?.[part];
    if(!hash&&!previous)return;
    if(previous?.done!==hash)save([{key,part,value:{...previous,copy:hash}}]);
    refreshTracking();
  }
  function imported(rows){
    const changes=[];
    for(const r of rows){
      if(r.skip)continue;
      for(const part of parts){
        const text=part==='phrases'?r.text:excel.copyFields[part].map(c=>r.values[c]??'').join('\t');
        const hash=fingerprint(part,text);
        if(hash)changes.push({key:r.key,part,value:{done:hash,source:true}});
      }
    }
    if(changes.length)save(changes);
  }
  function state(r,part){
    const saved=tracking[r.key]?.[part],hash=fingerprint(part,payload(r,part));
    if(part!=='phrases'&&r.row.invalid.some(c=>excel.copyFields[part].includes(c)))return {kind:'invalid',label:'Corrigir'};
    if(saved?.done===hash)return {kind:'done',label:hash?(saved.source?'Do Excel':'Lançado'):'Limpo'};
    if(saved?.copy===hash&&hash)return {kind:'copied',label:'Copiado'};
    if(!hash&&!saved?.done)return {kind:'empty',label:'—'};
    if(saved&&(saved.done||saved.copy))return {kind:'changed',label:hash?'Atualizar':'Limpar no Excel'};
    return hash?{kind:'pending',label:'Pendente'}:{kind:'empty',label:'—'};
  }
  function statusControl(r,part){
    const {kind,label}=state(r,part),hash=fingerprint(part,payload(r,part));
    const heading=gang(r.gang)+' · '+Per.label(r.time)+' · '+titles[part];
    const confirm=kind==='copied'||(kind==='changed'&&!hash);
    const undo=kind==='done';
    const cls='xl-status xl-'+kind;
    let node;
    if(confirm||undo){
      const caption=undo?label+' ✓':label+' · Confirmar';
      node=button(cls,caption,()=>{
        const previous=tracking[r.key]?.[part];
        const value=undo?(previous?.source||!hash?null:{copy:hash}):{done:hash};
        save([{key:r.key,part,value}]);
        refreshTracking();
      });
      node.title=heading+' · '+(undo?'Desfazer confirmação':hash?'Confirmar que colei no Excel':'Confirmar que limpei no Excel');
      node.setAttribute('aria-label',node.title);
    }else node=el('span',cls,label);
    node.dataset.part=part;return node;
  }
  let trackBar;
  function refreshTracking(){
    const ctx=context();
    if(!ctx||document.querySelector('.phrase-panel').hidden)return;
    const heading=document.querySelector('.excel-content>h3');
    if(!heading)return;
    if(!trackBar){
      trackBar=el('div','xl-tracking');heading.after(trackBar);
    }
    const r={...ctx,...schedule(),text:$('phrase-result').value};
    r.key=Per.keyOf(r);r.time=Per.stamp(r);
    r.row=Val.snapshot(ctx,r.key,r.text,Oco.summarizeOccurrences(r.text),true);
    const signature=JSON.stringify([r.key,storageError,...parts.map(p=>[state(r,p),fingerprint(p,payload(r,p))])]);
    if(trackBar.dataset.signature===signature)return;
    trackBar.dataset.signature=signature;trackBar.replaceChildren();
    if(storageError){trackBar.append(el('span','xl-status xl-invalid','Não foi possível salvar o controle do Excel.'));return;}
    for(const part of parts){
      if(state(r,part).kind==='empty')continue;
      trackBar.append(row('xl-item',el('span','',titles[part]),statusControl(r,part)));
    }
  }
  function checklist(rows){
    load();
    const groups=parts.map(part=>({part,title:titles[part],total:0,pending:[]}));
    for(const r of rows)for(const group of groups){
      const {kind,label}=state(r,group.part);
      if(kind==='empty')continue;
      group.total++;
      if(kind!=='done')group.pending.push({r,label});
    }
    return {groups,blocked:storageError||groups.some(g=>g.pending.length),storageError};
  }
  function written(rows){
    const changes=[];
    for(const row of rows)for(const part of parts){
      const done=fingerprint(part,payload(row,part));
      changes.push({key:row.key,part,value:done?{done}:null});
    }
    if(changes.length)save(changes);
    refreshTracking();
  }
  window.vosLaunch={suggest,position,travel:()=>trip?.()||null,copied,imported,written,checklist};

  window.addEventListener('vos-view',e=>{
    if(e.detail==='phrases')refreshTracking();
  });
  window.addEventListener('vos-progress-updated',refreshTracking);
  window.addEventListener('storage',event=>{if(event.key===storageKey){load();refreshTracking();window.dispatchEvent(new Event('vos-launch-updated'));}});
})();
