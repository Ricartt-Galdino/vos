(() => {
  'use strict';
  const Fro=window.vosFrota;
  const Val=window.vosValores;
  const {parseHatchMovements,separateOccurrences,canonicalLine,gearVerbs,summarizeOccurrences,hatchBalances,hatchLine,buildOperationPhrase,defaults,addedPhrases}=window.vosOcorrencias;
  const key='vos-phrases-v2';
  const guidedCodes=new Set(['HCT','CMO','HSC','WCH','HLT','GBM']);
  // Nestas, o clique no botão escreve só a sigla e quem lança completa a frase.
  const codeOnly=new Set(['GBM','HLT','CBR','WCH','WCY','WCB','SFT','WTH','JDL','UNS','WR','OTH']);
  const uid=()=>globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
  let entries=Object.entries(defaults).map(([name,text])=>({id:uid(),name,text}));
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    if(Array.isArray(saved)&&saved.every(e=>e&&typeof e.id==='string'&&typeof e.name==='string'&&typeof e.text==='string')&&new Set(saved.map(e=>e.id)).size===saved.length) entries=saved;
    else {const old=JSON.parse(localStorage.getItem('vos-phrases-v1'));entries.forEach(e=>{if(typeof old?.[e.name]==='string')e.text=old[e.name];});}
  }catch{}
  const hasPhrase=name=>entries.some(entry=>entry.name.trim().toUpperCase()===name);
  // Apply this addition once so buttons the user later deletes stay deleted.
  const additionKey = 'vos-phrases-added-sft-wth-jdl-uns-wr-oth';
  try {
    if (localStorage.getItem(additionKey) !== '1') {
      for (const [name, text] of Object.entries(addedPhrases)) {
        if (!hasPhrase(name)) {
          entries.push({id: uid(), name, text});
        }
      }
      localStorage.setItem(key, JSON.stringify(entries));
      localStorage.setItem(additionKey, '1');
    }
  } catch {
    for (const [name, text] of Object.entries(addedPhrases)) {
      if (!hasPhrase(name)) entries.push({id: uid(), name, text});
    }
  }
  // Add newly supported codes without changing the user's existing order.
  try {
    if (!hasPhrase('HLT')) {
      entries.push({id: uid(), name: 'HLT', text: addedPhrases.HLT});
      localStorage.setItem(key, JSON.stringify(entries));
    }
  } catch {}
  // O GBM abre um formulário guiado, por isso precisa existir mesmo em instalações antigas.
  const gbmAdditionKey='vos-phrases-gbm-added-v1';
  try {
    if(localStorage.getItem(gbmAdditionKey)!=='1'){
      if(!hasPhrase('GBM'))entries.push({id:uid(),name:'GBM',text:addedPhrases.GBM});
      localStorage.setItem(key,JSON.stringify(entries));
      localStorage.setItem(gbmAdditionKey,'1');
    }
  } catch {
    if(!hasPhrase('GBM'))entries.push({id:uid(),name:'GBM',text:addedPhrases.GBM});
  }
  // Restore the original buttons alongside the additions, without replacing edits.
  const restoreKey = 'vos-phrases-originals-restored-v1';
  try {
    if (localStorage.getItem(restoreKey) !== '1') {
      let originalTexts = {};
      try { originalTexts = JSON.parse(localStorage.getItem('vos-phrases-v1')) || {}; } catch {}
      const missing = Object.entries(defaults)
        .filter(([name]) => !hasPhrase(name))
        .map(([name, text]) => ({id: uid(), name, text: typeof originalTexts[name] === 'string' ? originalTexts[name] : text}));
      entries = [...missing, ...entries];
      localStorage.setItem(key, JSON.stringify(entries));
      localStorage.setItem(restoreKey, '1');
    }
  } catch {
    for (const [name, text] of Object.entries(defaults)) {
      if (!hasPhrase(name)) entries.push({id: uid(), name, text});
    }
  }
  const cbrAdditionKey='vos-phrases-cbr-added-v1';
  let cbrAlreadyAdded=false;
  try { cbrAlreadyAdded=localStorage.getItem(cbrAdditionKey)==='1'; } catch {}
  if(!cbrAlreadyAdded){
    if(!hasPhrase('CBR')){
      entries.push({id:uid(),name:'CBR',text:'Parada por quebra do guindaste.'});
    }
    try {
      localStorage.setItem(key,JSON.stringify(entries));
      localStorage.setItem(cbrAdditionKey,'1');
    } catch {}
  }
  let selected=[]; let draft=[];let opener;
  const history=[];let lastText='';
  function remember(){history.push({text:lastText,selected:[...selected]});if(history.length>100)history.shift();}
  const $=id=>document.getElementById(id);
  // Rótulo único para manter o contexto dos ternos claro em toda a operação.
  const gangLabel=gang=>`${Number(gang)||gang}° TERNO`;
  window.vosEstado.gangLabel=gangLabel;
  const section=document.createElement('section');section.className='phrase-panel';
  section.innerHTML='<div class="phrase-heading"><div><p>TEXTO PARA O EXCEL</p><h2>Frases rápidas</h2></div><button id="phrase-edit" aria-haspopup="dialog" aria-controls="phrase-manager">⚙ Personalizar frases</button></div><div class="phrase-hint">Clique no motivo para registrar uma ocorrência. Segure e arraste os botões para ordenar. Você também pode escrever diretamente no texto.</div><div id="phrase-buttons" role="group" aria-label="Motivos de paralisação"></div><label for="phrase-result" class="phrase-label">Texto pronto para copiar</label><textarea id="phrase-result" rows="3" placeholder="Digite a sigla ou o motivo. Ex.: hct a2 18 · cmo 26 · chuva 20"></textarea><div class="phrase-bottom"><span id="phrase-status" role="status" aria-live="polite"></span><div><button id="phrase-undo" disabled>Desfazer</button> <button id="phrase-clear">Limpar texto</button> <button id="phrase-copy" class="primary" disabled>Copiar texto</button></div></div>';
  document.querySelector('main > .title').after(section);
  const side=document.createElement('button');side.id='phrase-side-tab';side.textContent='✎ Editar frases rápidas';side.setAttribute('aria-haspopup','dialog');side.setAttribute('aria-controls','phrase-manager');document.body.append(side);
  const phraseEditor=document.createElement('div');phraseEditor.className='phrase-editor';
  const phraseHighlight=document.createElement('div');phraseHighlight.className='phrase-highlight';phraseHighlight.setAttribute('aria-hidden','true');
  const phraseInput=$('phrase-result');phraseInput.before(phraseEditor);phraseEditor.append(phraseHighlight,phraseInput);
  let reviewCode=null,reviewKey=null;
  function refreshPhraseHighlight(){
    const active=reviewCode && reviewKey===contextKey();
    phraseEditor.classList.toggle('has-highlight',Boolean(active));
    phraseHighlight.replaceChildren();
    if(!active)return;
    const style=getComputedStyle(phraseInput);
    for(const property of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','textIndent','tabSize','textAlign'])phraseHighlight.style[property]=style[property];
    phraseHighlight.style.width=phraseInput.offsetWidth+'px';
    for(const [index,line] of phraseInput.value.split('\n').entries()){
      if(index)phraseHighlight.append(document.createTextNode('\n'));
      const match=/^\s*([A-Z0-9]+)\s*:/i.exec(line);
      if(match?.[1].toUpperCase()===reviewCode){const mark=document.createElement('mark');mark.textContent=line;phraseHighlight.append(mark);}
      else phraseHighlight.append(document.createTextNode(line));
    }
    phraseHighlight.append(document.createTextNode('\n'));
    phraseHighlight.scrollTop=phraseInput.scrollTop;phraseHighlight.scrollLeft=phraseInput.scrollLeft;
  }
  phraseInput.addEventListener('scroll',refreshPhraseHighlight);
  phraseInput.addEventListener('input',()=>{if(reviewCode)refreshPhraseHighlight();});
  window.addEventListener('resize',refreshPhraseHighlight);
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(refreshPhraseHighlight).observe(phraseInput);
  const manager=document.createElement('dialog');manager.id='phrase-manager';manager.className='rates-dialog';manager.setAttribute('aria-labelledby','phrase-manager-title');manager.setAttribute('aria-describedby','phrase-manager-help');
  manager.innerHTML='<div class="phrase-manager-layout"><div class="rates-header"><div><h2 id="phrase-manager-title">Configurar paralisações</h2><p id="phrase-manager-help">Personalize os botões e as frases usadas no preenchimento.</p></div><button type="button" id="manager-close" class="rates-close" aria-label="Fechar edição">×</button></div><div class="rates-content"><div class="phrase-manager-toolbar"><h3>Botões e frases</h3><button type="button" id="phrase-add">＋ Novo botão</button></div><div id="phrase-entry-list"></div></div><div class="rates-actions phrase-manager-actions"><span id="manager-status" role="status" aria-live="polite"></span><div><button type="button" id="manager-cancel">Cancelar</button><button type="button" id="manager-save" class="primary">Salvar alterações</button></div></div></div>';
  document.body.append(manager);
  const schedule=document.createElement('div');schedule.className='phrase-schedule';
  schedule.innerHTML='<div class="schedule-toolbar"><label>Data de início do período <input type="date" id="phrase-date"></label><span id="hourly-save" role="status"></span></div><div id="phrase-shifts" role="group" aria-label="Período"></div><div id="phrase-hours" role="group" aria-label="Hora do período"></div><div id="phrase-current"></div>';
  section.querySelector('.phrase-hint').after(schedule);
  const headingSchedule=document.createElement('div');headingSchedule.className='heading-schedule';
  const scheduleToolbar=schedule.querySelector('.schedule-toolbar');
  schedule.append($('hourly-save'));
  const shiftControls=$('phrase-shifts');
  headingSchedule.append(scheduleToolbar,shiftControls);
  const globalControls=document.getElementById('global-context-controls');
  if(globalControls){
    const shipLabel=document.createElement('label');shipLabel.className='global-control';shipLabel.innerHTML='<span>NAVIO</span><select id="global-ship-select" aria-label="Selecionar navio"></select>';
    globalControls.append(shipLabel,scheduleToolbar,shiftControls);
    const scaleGroup=document.createElement('div');scaleGroup.className='global-control global-scale';const scaleLabel=document.createElement('span');scaleLabel.textContent='PERÍODO';shiftControls.before(scaleGroup);scaleGroup.append(scaleLabel,shiftControls);
  } else document.querySelector('.title > div').after(headingSchedule);
  const padHour=n=>String(n).padStart(2,'0');
  const {brasilia:brasiliaSchedule}=window.vosPeriodo;
  const initialSchedule=brasiliaSchedule();
  window.vosEstado.brasilia=brasiliaSchedule;
  const scheduleSelectionKey='vos-schedule-selection-v1';
  try {
    const saved=JSON.parse(localStorage.getItem(scheduleSelectionKey));
    const validDate=typeof saved?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(saved.date)&&
      new Date(saved.date+'T00:00:00Z').toISOString().slice(0,10)===saved.date;
    if(validDate&&[1,7,13,19].includes(saved.shift)&&Number.isInteger(saved.hour)&&saved.hour>=0&&saved.hour<6){
      Object.assign(initialSchedule,saved);
    }
  } catch {}
  let phraseDate=initialSchedule.date;
  let phraseShift=initialSchedule.shift,phraseHour=initialSchedule.hour;
  const hourStoreKey='vos-hourly-phrases-v1';let hourlyTexts={};
  try{const saved=JSON.parse(localStorage.getItem(hourStoreKey));if(saved&&typeof saved==='object'&&!Array.isArray(saved))hourlyTexts=saved;}catch{}
  let gangContext=null;
  const contextKey=(hour=phraseHour)=>gangContext?JSON.stringify([gangContext.id,gangContext.gang,phraseDate,phraseShift,hour]):phraseDate+':'+phraseShift+':'+hour;
  window.vosEstado.context=()=>gangContext;
  const stateLabels={empty:'Vazio',draft:'Em preenchimento',review:'Revisar',ready:'Pronto para copiar'};
  window.vosEstado.schedule=()=>({date:phraseDate,shift:phraseShift,hour:phraseHour});
  window.vosEstado.selectHour=(shift,hour)=>switchHour(phraseDate,shift,hour);
  window.vosEstado.hourStates=(id,gang)=>{
    let fleet;try{fleet=JSON.parse(localStorage.getItem('vos-auto-ships-v1'));}catch{}
    const ship=fleet?.ships?.find(ship=>ship.id===id);
    const context=gangContext?.id===id&&gangContext.gang===gang?gangContext:{id,gang,equipment:ship?.equipment?.[gang-1]||''};
    return Array.from({length:6},(_,hour)=>{
      const key=JSON.stringify([id,gang,phraseDate,phraseShift,hour]);
      const text=gangContext?.id===id&&gangContext.gang===gang&&hour===phraseHour?$('phrase-result').value:hourlyTexts[key]||'';
      const row=Val.snapshot(context,key,text,summarizeOccurrences(text));
      return {index:hour,label:hourName(hour),...row,statusLabel:stateLabels[row.state]};
    });
  };
  function refreshHourStates(){
    let states;
    if(gangContext){states=window.vosEstado.hourStates(gangContext.id,gangContext.gang);
      for(const button of $('phrase-hours').querySelectorAll('button')){
        const state=states[Number(button.dataset.hour)];button.dataset.state=state.state;button.classList.toggle('hour-filled',state.hasData);
        button.title=state.label+' · '+state.statusLabel+(state.issues.length?' · '+state.issues.join(' · '):'');button.setAttribute('aria-label',button.title);
        if(state.hasData)button.title+='\nDois cliques: movimentações da hora';
        let badge=button.querySelector('.hour-state');if(!badge){badge=document.createElement('small');badge.className='hour-state';button.append(badge);}badge.textContent=state.statusLabel;
      }
    }
    window.dispatchEvent(new CustomEvent('vos-progress-updated',{detail:{states}}));
  }

  const breadcrumb=document.createElement('div');breadcrumb.className='vos-breadcrumb';breadcrumb.innerHTML='<span class="breadcrumb-ship"></span><span class="breadcrumb-separator">›</span><span class="breadcrumb-gang"></span><span class="breadcrumb-separator">›</span><span class="breadcrumb-hour"></span><label class="equipment-control"><span class="equipment-chip"></span><select id="hour-equipment" aria-label="Equipamento a partir desta hora"></select></label><small class="breadcrumb-date"></small>';section.prepend(breadcrumb);
  const equipmentPicker=$('hour-equipment');
  for(const equipment of Val.equipmentOptions){const option=document.createElement('option');option.value=equipment;option.textContent=window.vosComum.equipment(equipment,'Sem equipamento');equipmentPicker.append(option);}
  function syncHourEquipment(){if(gangContext)gangContext={...gangContext,equipment:Val.equipmentFor(gangContext,contextKey())};}
  window.vosEstado.setHourEquipment=(context,equipment)=>{
    const key=JSON.stringify([context.id,context.gang,phraseDate,phraseShift,phraseHour]);
    if(!window.vosExcel.setEquipment(context,key,equipment,{onlyHour:true}))return false;
    if(gangContext?.id===context.id&&gangContext.gang===context.gang){syncHourEquipment();updateBreadcrumb();updateText();window.dispatchEvent(new CustomEvent('vos-context',{detail:gangContext}));}
    window.dispatchEvent(new Event('vos-equipment-updated'));
    return true;
  };
  equipmentPicker.addEventListener('change',()=>{
    if(!gangContext)return;
    if(window.vosEstado.setHourEquipment(gangContext,equipmentPicker.value))showCopyToast((equipmentPicker.selectedOptions[0]?.textContent||'Sem equipamento')+' só em '+hourName(phraseHour),accentByGang[gangContext.gang]);
    else updateBreadcrumb();
  });
  const ternoSelector=document.createElement('div');ternoSelector.id='terno-selector';ternoSelector.setAttribute('aria-label','Selecionar terno');schedule.prepend(ternoSelector);ternoSelector.setAttribute('role','group');
  const accentByGang={1:'var(--terno-1)',2:'var(--terno-2)',3:'var(--terno-3)',4:'var(--terno-4)',5:'var(--terno-5)'};
  function updateAccent(gang){const accent=accentByGang[Number(gang)]||accentByGang[1];document.documentElement.style.setProperty('--accent',accent);document.documentElement.style.setProperty('--accent-soft','var(--terno-'+(accentByGang[Number(gang)]?Number(gang):1)+'-soft)');document.documentElement.dataset.terno=String(gang||1);}
  function renderTernoSelector(){
    ternoSelector.replaceChildren();if(!gangContext)return;
    const ship=Fro.fleet().find(s=>s.id===gangContext.id);
    if(!ship)return;
    for(let n=1;n<=5;n++){
      const b=document.createElement('button');b.type='button';
      b.textContent=n+'º TERNO';b.append(document.createElement('small'));
      b.dataset.gang=n;b.style.setProperty('--tone',accentByGang[n]);
      b.setAttribute('aria-pressed',String(n===Number(gangContext.gang)));
      b.title=gangLabel(n)+' · Alt+'+n;b.setAttribute('aria-keyshortcuts','Alt+'+n);
      b.addEventListener('click',()=>{
        window.vosStatement?.close();
        if(n===Number(gangContext.gang))return;
        window.vosEstado.setContext({...gangContext,gang:n,equipment:ship.equipment?.[n-1]||''});
      });
      ternoSelector.append(b);
    }
  }
  function renderGlobalShips(){const select=$('global-ship-select');if(!select)return;let fleet;try{fleet=JSON.parse(localStorage.getItem('vos-auto-ships-v1'));}catch{}select.replaceChildren();(fleet?.ships||[]).slice(0,fleet?.count||3).filter(s=>s?.name?.trim()).forEach(s=>{const option=document.createElement('option');option.value=s.id;option.textContent=s.name.trim();option.selected=gangContext?.id===s.id;select.append(option);});}
  function showCopyToast(message,color){let toast=$('copy-toast');if(!toast){toast=document.createElement('div');toast.id='copy-toast';document.body.append(toast);}toast.setAttribute('role','status');toast.style.background=color;toast.textContent=message;toast.classList.add('show');clearTimeout(showCopyToast.timer);showCopyToast.timer=setTimeout(()=>toast.classList.remove('show'),2500);}
  function updateBreadcrumb(){
    if(!gangContext)return;
    breadcrumb.querySelector('.breadcrumb-ship').textContent=gangContext.name||'Navio';
    breadcrumb.querySelector('.breadcrumb-gang').textContent=gangLabel(gangContext.gang);
    breadcrumb.querySelector('.breadcrumb-hour').textContent=hourName(phraseHour);
    const chip=breadcrumb.querySelector('.equipment-chip');
    chip.hidden=false;
    chip.textContent=window.vosComum.equipment(gangContext.equipment,'Sem equipamento');
    equipmentPicker.value=gangContext.equipment||'';
    equipmentPicker.title='Alterar equipamento a partir de '+hourName(phraseHour)+'. Segue nos próximos horários até nova troca; horários anteriores são preservados.';
    equipmentPicker.setAttribute('aria-label','Equipamento do '+gangLabel(gangContext.gang)+' a partir de '+hourName(phraseHour));
    breadcrumb.querySelector('.breadcrumb-date').textContent=phraseDate.split('-').reverse().join('/')+' · Período '+padHour(phraseShift)+'–'+padHour((phraseShift+6)%24);
  }
  window.vosEstado.setContext=info=>{
    cancelClear();saveHourlyText();phraseDone();gangContext={...info};syncHourEquipment();
    updateAccent(info.gang);document.querySelector('.title h1').textContent='Lançamentos';renderGlobalShips();



    // O texto entra antes do aviso: quem escuta lê a caixa como sendo do terno novo.
    const stored=hourlyTexts[contextKey()];$('phrase-result').value=typeof stored==='string'?(window.vosExcel.isImported(contextKey())?stored:groupSameCodes(stored)):'';
    lastText=$('phrase-result').value;
    window.dispatchEvent(new CustomEvent('vos-context',{detail:gangContext}));
    selected=[];history.length=0;renderTernoSelector();renderSchedule();updateText();updateBreadcrumb();
  };
  if(typeof window.vosEstado.openPhrases!=='function')window.vosEstado.openPhrases=info=>{window.vosEstado.setContext(info);document.querySelector('main > .title')?.removeAttribute('hidden');section.removeAttribute('hidden');window.vosEstado.showView?.('phrases');};
  function hourName(i){return padHour((phraseShift+i)%24)+'×'+padHour((phraseShift+i+1)%24);}
  // Terminou de escrever: ao sair da caixa, trocar de hora ou de terno, ou pelo formulário.
  let typed=false,typedTimer;
  function phraseDone(){
    clearTimeout(typedTimer);if(!typed)return;typed=false;
    window.dispatchEvent(new CustomEvent('vos-phrase-done',{detail:{key:contextKey()}}));
  }
  function saveHourlyText(){
    const id=contextKey(),input=$('phrase-result'),text=input.value;
    try{
      const latest=JSON.parse(localStorage.getItem(hourStoreKey)||'{}');
      const stored=latest[id]||'',before=hourlyTexts[id]||'';
      if(stored!==before&&text!==stored){
        if(text!==before)showConflict(text);
        input.value=lastText=stored;history.length=0;
        hourlyTexts=latest;cancelClear();return;
      }
      if(text!==stored){
        latest[id]=text;
        localStorage.setItem(hourStoreKey,JSON.stringify(latest));
      }
      hourlyTexts=latest;
      $('hourly-save').textContent='Salvo';$('hourly-save').classList.remove('save-failed');
    }catch{$('hourly-save').textContent='Não foi possível salvar. Copie o texto antes de sair.';$('hourly-save').classList.add('save-failed');}
  }
  function showConflict(text){
    const panel=document.createElement('div');
    panel.className='vos-conflict';panel.setAttribute('role','alert');
    const caption=document.createElement('strong');
    caption.textContent=[gangContext?.name,gangContext&&gangLabel(gangContext.gang),phraseDate.split('-').reverse().join('/'),hourName(phraseHour)].filter(Boolean).join(' · ');
    panel.append(caption,document.createTextNode('Esta hora mudou em outra aba. Ficou o valor de lá.'));
    if(text){
      const draft=document.createElement('textarea');
      draft.readOnly=true;draft.value=text;draft.rows=3;
      draft.setAttribute('aria-label','Sua versão anterior');
      panel.append(document.createTextNode('Sua versão anterior para recuperar ou copiar'),draft);
    }
    const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Entendi';
    dismiss.onclick=()=>panel.remove();panel.append(dismiss);
    section.querySelector('.phrase-bottom').before(panel);
  }
  function externalRefresh(event){
    const input=$('phrase-result'),id=contextKey(),current=input.value;
    if(event.key===hourStoreKey){
      const latest=JSON.parse(localStorage.getItem(hourStoreKey)||'{}');
      const changed=(latest[id]||'')!==(hourlyTexts[id]||'');
      hourlyTexts=latest;
      if(changed){
        if(document.activeElement===input&&current!==latest[id])showConflict(current);
        input.value=lastText=latest[id]||'';
        history.length=0;
      }
    }else if(event.detail?.conflict)showConflict();
    cancelClear();
    if(gangContext){
      syncHourEquipment();updateBreadcrumb();updateText();
    }else refreshHourStates();
    window.dispatchEvent(new Event('vos-records-synced'));
  }
  window.addEventListener('storage',event=>{if(event.key===hourStoreKey)externalRefresh(event);});
  window.addEventListener('vos-external-row',externalRefresh);
  function clearInSync(){
    const latest=JSON.parse(localStorage.getItem(hourStoreKey)||'{}');
    if((latest[contextKey()]||'')===(hourlyTexts[contextKey()]||''))return true;
    externalRefresh({key:hourStoreKey});showConflict();return false;
  }
  function renderSchedule(){
    $('phrase-date').value=phraseDate;
    $('phrase-shifts').replaceChildren();
    for(const start of [7,13,19,1]){const button=document.createElement('button');button.textContent=padHour(start)+'–'+padHour((start+6)%24);button.setAttribute('aria-pressed',String(start===phraseShift));button.addEventListener('click',()=>switchHour(phraseDate,start,0));$('phrase-shifts').append(button);}
    $('phrase-hours').replaceChildren();
    for(let i=0;i<6;i++){const button=document.createElement('button');button.textContent=hourName(i);button.dataset.hour=i;button.setAttribute('aria-pressed',String(i===phraseHour));button.addEventListener('click',()=>switchHour(phraseDate,phraseShift,i));$('phrase-hours').append(button);}
    const nextDay=phraseShift+phraseHour>=24;
    $('phrase-current').textContent=nextDay?'Dia seguinte':'';
    updateBreadcrumb();
  }
  function switchHour(date,shift,hour){
    try{localStorage.setItem(scheduleSelectionKey,JSON.stringify({date,shift,hour}));}catch{}
    cancelClear();saveHourlyText();phraseDone();phraseDate=date;phraseShift=shift;phraseHour=hour;
    syncHourEquipment();
    const stored=hourlyTexts[contextKey()];$('phrase-result').value=typeof stored==='string'?stored:'';
    if(!window.vosExcel.isImported(contextKey()))$('phrase-result').value=groupSameCodes($('phrase-result').value);
    lastText=$('phrase-result').value;selected=[];history.length=0;renderSchedule();updateText();
    if(gangContext)window.dispatchEvent(new CustomEvent('vos-context',{detail:gangContext}));
  }
  $('phrase-date').addEventListener('change',event=>{if(event.target.value)switchHour(event.target.value,phraseShift,phraseHour);else event.target.value=phraseDate;});
  $('global-ship-select')?.addEventListener('change',event=>{
    if(!$('analysis-view').hidden)return;
    let fleet;try{fleet=JSON.parse(localStorage.getItem('vos-auto-ships-v1'));}catch{}
    const ship=fleet?.ships?.find(s=>s.id===event.target.value);
    if(ship)window.vosEstado.resumeShip(ship);
  });
  renderGlobalShips();
  window.addEventListener('vos-fleet-updated',renderGlobalShips);
  window.addEventListener('vos-ship-removed',event=>{
    if(gangContext?.id===event.detail.id){gangContext=null;window.vosEstado.showView?.('ships');}
    renderGlobalShips();
  });
  renderSchedule();
  const initialText=hourlyTexts[contextKey()];$('phrase-result').value=typeof initialText==='string'?initialText:'';lastText=$('phrase-result').value;
  function formatPhrase(entry){
    const name=entry.name.trim();let text=entry.text.replace(/\s+/g,' ').trim();
    const colon=text.indexOf(':');
    if(colon>=0&&text.slice(0,colon).trim().toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'))text=text.slice(colon+1).trim();
    return text?`${name}: ${text}`:'';
  }
  function groupSameCodes(text){
    const known=new Set(entries.map(entry=>entry.name.trim().toLocaleUpperCase('pt-BR')));
    const blocks=[],byCode=new Map();let current=null;
    for(const line of separateOccurrences(text).split('\n')){
      const colon=line.indexOf(':');const code=colon>=0?line.slice(0,colon).trim().toLocaleUpperCase('pt-BR'):'';
      if(known.has(code)){
        if(!byCode.has(code)){const block=[];byCode.set(code,block);blocks.push(block);}
        current=byCode.get(code);current.push(line);
      }else{if(!current){current=[];blocks.push(current);}current.push(line);}
    }
    return blocks.flat().join('\n');
  }
  function organizeText(){
    const result=$('phrase-result');const organized=groupSameCodes(result.value);
    if(organized!==result.value){remember();result.value=organized;lastText=organized;updateText();}
  }
  function codesInText(text){
    return new Set(separateOccurrences(text).split('\n').map(canonicalLine).flatMap(line=>{
      const colon=line.indexOf(':');
      return colon>=0&&line.slice(colon+1).trim()?[line.slice(0,colon).trim().toLocaleUpperCase('pt-BR')]:[];
    }));
  }
  const summaryPanel=document.createElement('section');summaryPanel.className='occurrence-summary';summaryPanel.setAttribute('aria-label','Resumo de ocorrências');
  summaryPanel.innerHTML='<div class="summary-top"><div><h3>Resumo de ocorrências</h3><div id="summary-context"></div></div><div class="summary-scope" role="group" aria-label="Período do resumo"><button id="summary-hour" type="button" aria-pressed="true">Esta hora</button><button id="summary-shift" type="button" aria-pressed="false">Período inteiro</button></div></div><div id="occurrence-totals"></div><div id="occurrence-codes"></div>';
  const summaryDrawer=document.createElement('dialog');
  summaryDrawer.id='summary-drawer';
  summaryDrawer.setAttribute('aria-label','Resumo de ocorrências');
  summaryDrawer.append(summaryPanel);
  section.append(summaryDrawer);let summaryScope='hour';
  const summaryButton=document.createElement('button');
  summaryButton.type='button';summaryButton.textContent='Resumo de ocorrências';summaryButton.id='open-summary';
  summaryButton.setAttribute('aria-haspopup','dialog');summaryButton.setAttribute('aria-controls',summaryDrawer.id);
  // Acompanha a hora de Lançamentos: muda junto quando a pessoa troca de hora ou de terno.
  summaryButton.onclick=()=>{
    if(window.vosJanelas.modal())return;
    window.vosJanelas.abrir(summaryDrawer,{tipo:'ocorrencias',chave:'ocorrencias',unica:true,titulo:'Resumo de ocorrências',curto:'Ocorrências',larg:780,alt:760});
  };
  summaryDrawer.after(summaryButton);
  function summaryNode(tag,text,className) {
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(className)node.className=className;
    return node;
  }
  let hatchHistoryOpen=false;
  function showHatchStatus(output,period={opened:0,closed:0}){
    const throughHour=summaryScope==='shift'?5:phraseHour;
    const time=(date,shift,hour)=>Date.parse(date+'T00:00:00Z')+(shift+hour)*3600000;
    const cutoff=time(phraseDate,phraseShift,throughHour);
    const texts={...hourlyTexts,[contextKey()]:$('phrase-result').value};
    const records=[];
    for(const [key,text] of Object.entries(texts)){
      if(typeof text!=='string')continue;
      let parts;try{parts=JSON.parse(key);}catch{continue;}
      if(!Array.isArray(parts)||parts.length!==5)continue;
      const [id,gang,date,shift,hour]=parts;
      if(id!==gangContext.id||!Number.isInteger(gang)||gang<1||gang>5||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||![1,7,13,19].includes(shift)||!Number.isInteger(hour)||hour<0||hour>5)continue;
      const stamp=time(date,shift,hour);
      if(stamp<=cutoff)records.push({time:stamp,text,gang,date:new Date(stamp).toISOString().slice(0,10),label:padHour((shift+hour)%24)+'×'+padHour((shift+hour+1)%24)});
    }
    const {bays,unknown,events}=hatchBalances(records,Fro.initialHatches(gangContext.id),Fro.bayFor(gangContext.id));
    if(!bays.length&&!unknown&&!period.opened&&!period.closed)return null;
    const movement=summaryNode('dd',period.opened+' '+(period.opened===1?'abertura':'aberturas')+' · '+period.closed+' '+(period.closed===1?'fechamento':'fechamentos'),'hatch-movements');
    const moves=period.opened+period.closed;
    movement.append(summaryNode('small',moves+' '+(moves===1?'movimento':'movimentos')+' · '+gangLabel(gangContext.gang)+' · '+(summaryScope==='shift'?'período inteiro':hourName(phraseHour))));
    output.append(summaryNode('dt','Movimentos de tampas'),movement);
    const block=summaryNode('dd',null,'hatch-status');
    const total=bays.reduce((sum,bay)=>sum+bay.open,0);
    const incomplete=Boolean(unknown||bays.some(bay=>bay.unmatched));
    const answer=summaryNode('strong',incomplete?'Conferir':total?String(total):'Nenhuma','hatch-status-total');
    const dot=summaryNode('i',null,'hatch-dot '+(incomplete?'is-incomplete':total?'is-open':'is-closed'));dot.setAttribute('aria-hidden','true');answer.prepend(dot);block.append(answer);
    const lastTime=events.at(-1)?.time;
    const latest=events.filter(event=>event.time===lastTime);
    const last=latest.at(-1);
    let note='';
    if(total)note=(incomplete?'Saldo parcial dos registros reconhecidos: ':'')+bays.filter(bay=>bay.open).map(bay=>bay.open+' '+(bay.open===1?'tampa':'tampas')+' bay '+bay.bay).join(' · ');
    else if(latest.length===1&&last.bay){const qty=last.quantity;note='Última ação: '+(last.action==='opened'?'abriu ':'fechou ')+qty+' '+(qty===1?'tampa':'tampas')+' bay '+last.bay+' ('+last.label+')';}
    else if(last){const opened=latest.reduce((sum,event)=>sum+(event.action==='opened'?event.quantity:0),0),closed=latest.reduce((sum,event)=>sum+(event.action==='closed'?event.quantity:0),0);note='Último horário ('+last.label+'): '+opened+' '+(opened===1?'abertura':'aberturas')+' · '+closed+' '+(closed===1?'fechamento':'fechamentos')+'.';}
    if(note)block.append(summaryNode('small',note,total?'hatch-open-list':'hatch-last-action'));
    for(const bay of bays.filter(bay=>bay.unmatched))block.append(summaryNode('small','Bay '+bay.bay+': '+bay.unmatched+' '+(bay.unmatched===1?'fechamento sem abertura registrada':'fechamentos sem abertura registrada')+' até esse horário. Confira se já havia tampas abertas antes dos registros.','hatch-bay-warning'));
    if(unknown)block.append(summaryNode('small',unknown+' '+(unknown===1?'frase HCT sem quantidade ou bay reconhecida.':'frases HCT sem quantidade ou bay reconhecida.')+' Confira no histórico e no preenchimento.','hatch-bay-warning'));
    output.append(summaryNode('dt','Tampas em aberto'),block);
    const extra=summaryNode('div',null,'hatch-breakdown');
    const table=document.createElement('table');table.className='hatch-table';table.setAttribute('aria-label','Aberturas, fechamentos e saldo por bay do navio');
    const head=table.createTHead().insertRow();for(const title of ['Bay','Abriu','Fechou','Em aberto']){const cell=document.createElement('th');cell.scope='col';cell.textContent=title;head.append(cell);}
    const tbody=table.createTBody();
    for(const bay of bays){
      const card=tbody.insertRow();card.className='hatch-bay'+(bay.unmatched?' is-incomplete':bay.open?' is-open':' is-closed');
      card.dataset.bay=bay.bay;
      for(const value of ['Bay '+bay.bay+(bay.initial?' · saldo inicial '+bay.initial:''),String(bay.opened),String(bay.closed)])card.insertCell().textContent=value;
      const balance=card.insertCell();balance.className='hatch-bay-balance';balance.textContent=bay.open?String(bay.open):'—';balance.setAttribute('aria-label',bay.open+' '+(bay.open===1?'tampa aberta':'tampas abertas'));
      if(bay.unmatched){balance.append(summaryNode('small','conferir','hatch-bay-warning'));balance.title=bay.unmatched+' fechamentos sem abertura anterior registrada';}
    }
    if(bays.length)extra.append(table);
    if(unknown)extra.append(summaryNode('small','Registros sem quantidade ou bay reconhecida não entram no saldo por bay.','hatch-bay-warning'));
    if(events.length){
      const history=summaryNode('details',null,'hatch-history');history.open=hatchHistoryOpen;
      history.append(summaryNode('summary','Histórico ('+events.length+' '+(events.length===1?'registro':'registros')+')'));
      const log=summaryNode('ul');
      for(const event of [...events].reverse()){
        const item=summaryNode('li');
        item.append(summaryNode('span',event.label,'hatch-log-hour'),summaryNode('span',(event.action==='opened'?'Abriu ':'Fechou ')+event.quantity+' '+(event.quantity===1?'tampa':'tampas')+' · '+(event.bay?'bay '+event.bay:'bay não identificada')));
        item.append(summaryNode('small',event.date.split('-').reverse().join('/')+' · '+gangLabel(event.gang)));
        log.append(item);
      }
      history.append(log);history.addEventListener('toggle',()=>{if(history.isConnected)hatchHistoryOpen=history.open;});extra.append(history);
    }
    return extra;
  }
  const movementTotal=values=>(values.LOAD||0)+(values.DISCH||0);
  function openSummaryHour(index) {
    window.vosJanelas.ceder(summaryDrawer);
    if(index!==phraseHour)switchHour(phraseDate,phraseShift,index);
    $('phrase-hours').querySelector('[aria-pressed=true]')?.focus();
  }
  function reviewMissingTime(index,code){
    window.vosJanelas.ceder(summaryDrawer);
    if(index!==phraseHour)switchHour(phraseDate,phraseShift,index);
    reviewCode=code;reviewKey=contextKey();refreshPhraseHighlight();
    const lines=phraseInput.value.split('\n');
    const lineIndex=lines.findIndex(line=>new RegExp('^\\s*'+code+'\\s*:','i').test(line));
    if(lineIndex>=0){phraseInput.scrollTop=Math.max(0,lineIndex*parseFloat(getComputedStyle(phraseInput).lineHeight)-30);refreshPhraseHighlight();}
    phraseEditor.scrollIntoView?.({behavior:'smooth',block:'center'});
    window.vosExcel.focusField(code);
  }
  window.vosEstado.texts=()=>({...hourlyTexts,[contextKey()]:phraseInput.value});
  window.vosEstado.codes=()=>entries.map(e=>e.name.trim().toUpperCase());
  window.vosRecords={
    groupSameCodes,phraseFor:code=>{const entry=entries.find(e=>e.name.trim().toUpperCase()===code);return entry?formatPhrase(entry):'';},
    separateOccurrences,canonicalLine,gearVerbs,summarizeOccurrences,parseHatchMovements,hatchBalances,brasiliaSchedule,switchHour,
    applyImport(texts){
      hourlyTexts=texts;
      phraseInput.value=hourlyTexts[contextKey()]||'';
    },
    rewrite(text){
      remember();phraseInput.value=groupSameCodes(text);lastText=phraseInput.value;updateText();
    },
    // Frase guiada pronta, com o modelo que a pessoa personalizou.
    guided(code,v){
      const phrase=code==='HCT'?hatchLine(v.action,v.count,operationalInput(String(v.bay))):buildOperationPhrase(code,v,operationalInput);
      return phrase&&framed(entries.find(e=>e.name.trim().toUpperCase()===code),phrase);
    },
    // Tempo que veio junto da frase: entra na célula e sai no mesmo Desfazer.
    setTime(code,value){
      const key=contextKey(),before=JSON.parse(localStorage.getItem('vos-valores-excel-v1')||'{}')[key]?.[code];
      if(!window.vosExcel.setCell(key,code,value))return null;
      if(history.length)history.at(-1).cell={key,field:code,value:before};
      window.vosExcel.commitCells();
      return ()=>{window.vosExcel.setCell(key,code,before??'');window.vosExcel.commitCells();};
    },
    codes:window.vosEstado.codes,

    texts:window.vosEstado.texts,
    open(ship,record,field,code){
      const {date,shift,hour,gang}=record;
      window.vosEstado.openPhrases({id:ship.id,name:ship.name,gang,equipment:ship.equipment?.[gang-1]||''});
      if(date!==phraseDate||shift!==phraseShift||hour!==phraseHour)switchHour(date,shift,hour);
      if(field==='equipment'){(document.querySelector('.sheet-value[data-field=CRANE].is-active input')||equipmentPicker).focus();return;}
      if(!field&&!code)return;
      if(code){reviewCode=code;reviewKey=contextKey();refreshPhraseHighlight();}
      const mark=phraseHighlight.querySelector('mark');
      phraseInput.scrollTop=mark?Math.max(0,mark.offsetTop-24):0;
      if(field)window.vosExcel.focusField(field);
      else {phraseInput.focus({preventScroll:true});phraseEditor.scrollIntoView?.({block:'center'});}
    }
  };
  window.addEventListener('vos-analysis-settings',()=>{if(gangContext)updateOccurrenceSummary(false);});
  function reviewHours(hours,output) {
    const pending=hours.filter(hour=>hour.issues.length);
    if(!pending.length)return;
    const list=summaryNode('ul',null,'summary-issues');
    for(const hour of pending){
      const item=summaryNode('li');
      const label=summaryNode('button',hour.label);
      label.type='button';
      label.setAttribute('aria-label','Abrir hora '+hour.label+' para revisar');
      label.onclick=()=>hour.row.missingTimes.length?reviewMissingTime(hour.index,hour.row.missingTimes[0]):openSummaryHour(hour.index);
      item.append(label);
      if(hour.row.missingTimes.length){
        const times=summaryNode('span',null,'summary-missing-times');times.append(document.createTextNode('Falta tempo: '));
        hour.row.missingTimes.forEach((code,index)=>{
          if(index)times.append(document.createTextNode(', '));
          const link=summaryNode('button',code,'summary-time-link');link.type='button';
          link.setAttribute('aria-label','Preencher tempo de '+code+' em '+hour.label);
          link.onclick=()=>reviewMissingTime(hour.index,code);times.append(link);
        });
        item.append(times);
      }
      const others=hour.issues.filter(issue=>!issue.startsWith('Falta tempo:'));
      if(others.length)item.append(summaryNode('span',others.join(' · ')));
      list.append(item);
    }
    output.append(summaryNode('h4','Pendências de preenchimento'),list);
  }
  function showHourBreakdown(hours,output) {
    const grid=summaryNode('div',null,'summary-hour-grid');
    for(const hour of hours){
      const button=summaryNode('button',null,'summary-hour-card');
      button.type='button';
      button.setAttribute('aria-current',String(hour.index===phraseHour));
      button.onclick=()=>openSummaryHour(hour.index);
      const status=stateLabels[hour.row.state];
      button.append(summaryNode('strong',hour.label),summaryNode('small',status,hour.issues.length?'summary-review-label':''));
      if(hour.hasData){
        const info=[];
        if(hour.row.values.LOAD!==undefined||hour.row.values.DISCH!==undefined)info.push(movementTotal(hour.row.values)+' mov.');
        if(Object.keys(hour.row.minutes).length)info.push(Val.format(hour.minutes));
        if(info.length)button.append(summaryNode('span',info.join(' · ')));
      }
      grid.append(button);
    }
    output.append(summaryNode('h4','Horas do período'),grid);
  }
  function updateOccurrenceSummary(renderExcel=true){
    const excel=window.vosExcel;
    const hourText=$('phrase-result').value;
    const hourTotal=summarizeOccurrences(hourText);
    if(reviewCode){
      const row=Val.snapshot(gangContext,contextKey(),hourText,hourTotal);
      if(reviewKey!==contextKey()||(!row.missingTimes.includes(reviewCode)&&!row.invalid.includes(reviewCode))){
        reviewCode=null;reviewKey=null;
        refreshPhraseHighlight();excel.clearReviewFocus();
      }
    }
    if(renderExcel)excel.render(gangContext,contextKey(),hourName(phraseHour),hourText,hourTotal,section);
    $('summary-context').textContent=(gangContext?gangContext.name+' · '+gangLabel(gangContext.gang)+' · ':'')+phraseDate.split('-').reverse().join('/')+' · '+(summaryScope==='hour'?hourName(phraseHour):padHour(phraseShift)+':00–'+padHour((phraseShift+6)%24)+':00');
    $('summary-hour').setAttribute('aria-pressed',String(summaryScope==='hour'));
    $('summary-shift').setAttribute('aria-pressed',String(summaryScope==='shift'));
    const metrics=$('occurrence-totals'), body=$('occurrence-codes');
    metrics.replaceChildren();body.replaceChildren();
    if(!gangContext)return;
    const indexes=summaryScope==='hour'?[phraseHour]:[0,1,2,3,4,5];
    const hours=indexes.map(index=>{
      const text=index===phraseHour?hourText:hourlyTexts[contextKey(index)]||'';
      const total=index===phraseHour?hourTotal:summarizeOccurrences(text);
      const row=Val.snapshot(gangContext,contextKey(index),text,total);
      const issues=row.issues;
      const hasData=row.hasData;
      const minutes=row.totalMinutes;
      return {index,label:hourName(index),row,total,issues,hasData,minutes};
    });
    const recorded=hours.filter(hour=>hour.hasData);
    if(summaryScope==='shift')showHourBreakdown(hours,body);
    if(!recorded.length){
      body.append(summaryNode('p',summaryScope==='hour'?'Sem registros nesta hora.':'Sem registros neste período.','summary-empty'));
      const history=summaryNode('section',null,'summary-detail');const list=summaryNode('dl',null,'summary-operation-list');const hatch=showHatchStatus(list);
      if(list.children.length){history.append(summaryNode('h4','Operações descritas nas frases'),list);if(hatch)history.append(hatch);body.append(history);}
      return;
    }
    const values={};
    const minutes={};
    const totals={opened:0,closed:0,moves:0,casaria:0,removed:0};
    for(const hour of hours){
      for(const [field,value] of Object.entries(hour.row.values))values[field]=(values[field]||0)+value;
      for(const [field,value] of Object.entries(hour.row.minutes))minutes[field]=(minutes[field]||0)+value;
      for(const field of Object.keys(totals))totals[field]+=hour.total[field];
    }
    const ranking=Object.entries(minutes).filter(([,time])=>time>0).sort((a,b)=>b[1]-a[1]);
    const totalMinutes=hours.reduce((sum,hour)=>sum+hour.minutes,0);
    const pending=hours.filter(hour=>hour.issues.length).length;
    const hasMovement=values.LOAD!==undefined||values.DISCH!==undefined;
    const breakdown=[['LOAD','carga'],['DISCH','descarga']].filter(([field])=>values[field]!==undefined).map(([field,label])=>values[field]+' '+label);
    for(const [label,value,detail] of [
      ['Movimentos de carga e descarga',hasMovement?movementTotal(values):'—',breakdown.join(' · ')||'LOAD e DISCH ainda vazios'],
      ['Soma dos tempos lançados',Object.keys(minutes).length?Val.format(totalMinutes):'—',ranking.length?'Maior tempo: '+Val.descriptions[ranking[0][0]]:'Durações da linha para Excel'],
      ['Conferência',pending?'Revisar':'Sem pendências',pending?(summaryScope==='hour'?'Veja os avisos abaixo':pending+(pending===1?' hora para revisar':' horas para revisar')):(summaryScope==='shift'?recorded.length+' de 6 horas com registros':'Nos campos lançados nesta hora')]
    ]){
      const card=summaryNode('article');
      card.append(summaryNode('span',label),summaryNode('strong',String(value)),summaryNode('small',detail));
      metrics.append(card);
    }
    reviewHours(hours,body);
    const details=summaryNode('div',null,'summary-details-grid');
    if(ranking.length){
      const block=summaryNode('section',null,'summary-detail');
      const list=summaryNode('ol',null,'summary-time-list');
      for(const [code,duration] of ranking){
        const item=summaryNode('li');
        const name=summaryNode('div',null,'summary-time-name');
        name.append(summaryNode('strong',code),summaryNode('span',Val.descriptions[code]));
        const bar=summaryNode('div',null,'summary-time-bar');
        bar.setAttribute('aria-hidden','true');
        const fill=summaryNode('i');
        fill.style.width=duration/ranking[0][1]*100+'%';
        bar.append(fill);
        item.append(name,bar,summaryNode('strong',Val.format(duration)));
        list.append(item);
      }
      block.append(summaryNode('h4','Tempo por ocorrência'),list);
      details.append(block);
    }
    const operations=summaryNode('section',null,'summary-detail');
    const list=summaryNode('dl',null,'summary-operation-list');
    const hatchDetail=showHatchStatus(list,totals);
    for(const [name,value,detail] of [
      ['Translados',totals.moves,totals.casaria?totals.casaria+' com passagem de casaria':''],
      ['Contêineres removidos na praça',totals.removed,'']
    ]){
      if(!value)continue;
      const term=summaryNode('dt',name);
      const data=summaryNode('dd',String(value));
      if(detail)data.append(summaryNode('small',detail));
      list.append(term,data);
    }
    if(list.children.length){
      operations.append(summaryNode('h4','Operações descritas nas frases'),list);
      if(hatchDetail)operations.append(hatchDetail);
      details.append(operations);
    }
    if(details.children.length)body.append(details);
  }
  $('summary-hour').addEventListener('click',()=>{summaryScope='hour';updateOccurrenceSummary();});$('summary-shift').addEventListener('click',()=>{summaryScope='shift';updateOccurrenceSummary();});
  window.addEventListener('vos-rates-updated',updateOccurrenceSummary);
  window.addEventListener('vos-excel-edited',()=>{updateOccurrenceSummary(false);refreshHourStates();});
  window.addEventListener('vos-rates-updated',refreshHourStates);
  window.addEventListener('vos-save-error',event=>{$('hourly-save').textContent=event.detail;$('hourly-save').classList.add('save-failed');});
  function updateText(){
    saveHourlyText();
    refreshPhraseHighlight();
    updateOccurrenceSummary();
    const present=codesInText($('phrase-result').value);
    selected=entries.filter(entry=>present.has(entry.name.trim().toLocaleUpperCase('pt-BR'))).map(entry=>entry.id);
    for(const b of $('phrase-buttons').querySelectorAll('button')){b.classList.toggle('phrase-used',selected.includes(b.dataset.id));}
    refreshHourStates();
    $('phrase-undo').disabled=!history.length;
    $('phrase-result').rows=Math.max(1,Math.min(12,$('phrase-result').value.split('\n').length));
    $('phrase-copy').disabled=!$('phrase-result').value;
    $('phrase-status').textContent='';
  }
  const framed=(entry,text)=>guidedCodes.has(entry?.name.trim().toUpperCase())&&entry.template?.startsWith('{frase}')?entry.template.replace('{frase}',text).replace(/\s+/g,' ').trim():text;
  // O translado oferecido na janela entra antes da ocorrência, no mesmo desfazer.
  const tripPhrase=trip=>trip?.on?buildOperationPhrase('CMO',trip,operationalInput):'';
  function showPhrases(box,phrase,missing){
    const move=tripPhrase(window.vosLaunch?.travel());
    box.textContent=phrase?[move,phrase].filter(Boolean).join('\n'):missing;
    box.closest('form').querySelector('[type="submit"]').textContent=move?'Adicionar 2 frases':'Adicionar frase';
  }
  function appendPhrase(entry,text,trip){
    if(!text)return;remember();const result=$('phrase-result');
    const move=tripPhrase(trip);
    if(trip&&!trip.on)window.vosNaHora?.decline(contextKey(),trip.from,trip.to);
    text=framed(entry,text);
    if(move)text=framed(entries.find(e=>e.name.trim().toUpperCase()==='CMO'),move)+'\n'+text;
    result.value+=(result.value&&!result.value.endsWith('\n')?'\n':'')+text;
    result.value=groupSameCodes(result.value);selected.push(entry.id);lastText=result.value;updateText();result.scrollTop=result.scrollHeight;
    if(move)window.vosExcel.flashFields('CMO');
    window.vosExcel.flashFields(entry.name.trim().toUpperCase());
    typed=true;phraseDone();
  }
  // Escreve "CBR: " e deixa o cursor no lugar da frase. Sigla que já está sem frase é reaproveitada.
  function startLine(entry){
    const code=entry.name.trim().toUpperCase(),result=$('phrase-result'),empty=new RegExp('^'+code+':[ \\t]*$','im');
    if(!empty.test(result.value)){
      remember();
      result.value=groupSameCodes(result.value+(result.value&&!result.value.endsWith('\n')?'\n':'')+code+': ');
      selected.push(entry.id);lastText=result.value;updateText();window.vosExcel.flashFields(code);
    }
    const at=empty.exec(result.value),end=at?at.index+at[0].length:result.value.length;
    typed=true;result.focus();result.setSelectionRange(end,end);
  }
  const hatchDialog=document.createElement('dialog');hatchDialog.id='hct-dialog';hatchDialog.setAttribute('aria-labelledby','hct-title');
  hatchDialog.innerHTML='<form id="hct-form"><div class="gang-heading"><div><p>HCT · MOVIMENTAÇÃO DE TAMPAS</p><h2 id="hct-title">O que foi realizado?</h2></div><button type="button" id="hct-close" aria-label="Fechar">✕</button></div><fieldset><legend>Abertura ou fechamento?</legend><div class="hct-options"><label><input type="radio" name="hct-operation" value="Abertura" required> Abertura</label><label><input type="radio" name="hct-operation" value="Fechamento" required> Fechamento</label></div></fieldset><fieldset><legend>Quantas tampas?</legend><div id="hct-quantities"></div><label class="wizard-field" for="hct-quantity">Quantidade (para mais de 5, digite aqui)<input id="hct-quantity" type="number" min="1" step="1" inputmode="numeric" required placeholder="Digite a quantidade"></label></fieldset><label class="wizard-field" for="hct-bay">Bay<input id="hct-bay" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="3" placeholder="Ex.: 62" required></label><div id="hct-preview" role="status">Escolha a operação, a quantidade e informe a bay.</div><div class="gang-actions"><button type="button" id="hct-cancel">Cancelar</button><button type="submit" class="primary">Adicionar frase</button></div></form>';
  document.body.append(hatchDialog);let hatchEntry=null,hatchOpener=null;
  const hatchPair=document.createElement('div');hatchPair.className='hct-pair';
  const quantityLabel=$('hct-quantity').parentElement;
  quantityLabel.firstChild.textContent='Quantidade';
  $('hct-quantity').placeholder='1 a 5 ou digite mais';
  $('hct-quantities').parentElement.after(hatchPair);
  hatchPair.append(quantityLabel,$('hct-bay').parentElement);
  function hatchPhrase(){
    const action=hatchDialog.querySelector('input[name="hct-operation"]:checked')?.value;
    const count=Number($('hct-quantity').value);
    const bay=operationalInput($('hct-bay').value.trim());
    return hatchLine(action,count,bay);
  }
  function updateHatchPreview(){
    showPhrases($('hct-preview'),hatchPhrase(),'Escolha a operação, a quantidade e informe a bay.');
    for(const button of $('hct-quantities').children)button.setAttribute('aria-pressed',String(button.dataset.quantity===$('hct-quantity').value));
  }
  for(let n=1;n<=5;n++){
    const button=document.createElement('button');button.type='button';button.textContent=String(n);button.dataset.quantity=String(n);button.setAttribute('aria-label',n+' '+(n===1?'tampa':'tampas'));button.setAttribute('aria-pressed','false');button.addEventListener('click',()=>{$('hct-quantity').value=String(n);$('hct-quantity').dispatchEvent(new Event('input',{bubbles:true}));});$('hct-quantities').append(button);
  }
  function openHatch(entry){
    hatchDialog.querySelector('.gang-heading p').textContent=gangContext?gangContext.name+' · '+gangLabel(gangContext.gang)+' · '+hourName(phraseHour):'HCT · MOVIMENTAÇÃO DE TAMPAS';
    hatchEntry=entry;hatchOpener=document.activeElement;$('hct-form').reset();
    window.vosLaunch?.suggest('HCT');
    window.vosAssistant?.guide('HCT');
    updateHatchPreview();hatchDialog.showModal();
  }
  $('hct-form').addEventListener('input',updateHatchPreview);
  $('hct-form').addEventListener('submit',event=>{event.preventDefault();const text=hatchPhrase();if(!text){$('hct-preview').textContent='Escolha a operação, informe uma quantidade inteira maior que zero e a bay.';return;}appendPhrase(hatchEntry,text,window.vosLaunch?.travel());hatchDialog.close();});
  $('hct-close').addEventListener('click',()=>hatchDialog.close());$('hct-cancel').addEventListener('click',()=>hatchDialog.close());hatchDialog.addEventListener('close',()=>hatchOpener?.focus());
  const operationDialog=document.createElement('dialog');operationDialog.id='operation-dialog';operationDialog.setAttribute('aria-labelledby','operation-title');
  operationDialog.innerHTML='<form id="operation-form"><div class="gang-heading"><div><p id="operation-code"></p><h2 id="operation-title"></h2></div><button type="button" id="operation-close" aria-label="Fechar">✕</button></div><div id="operation-fields"></div><div id="operation-preview" role="status"></div><div class="gang-actions"><button type="button" id="operation-cancel">Cancelar</button><button type="submit" class="primary">Adicionar frase</button></div></form>';
  document.body.append(operationDialog);let operationEntry=null,operationOpener=null,operationCode='';
  const bayField=(id,label)=>`<label class="wizard-field" for="${id}">${label}<input id="${id}" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="3" required placeholder="Ex.: 62"></label>`;
  const countField=(id,label)=>`<label class="wizard-field" for="${id}">${label}<input id="${id}" type="number" min="1" step="1" required inputmode="numeric" placeholder="Digite a quantidade"></label>`;
  function operationChoices(name,question,choices){
    const options=choices.map(([value,label=value])=>`<label><input type="radio" name="${name}" value="${value}" required> ${label}</label>`);
    return `<fieldset><legend>${question}</legend><div class="hct-options">${options.join('')}</div></fieldset>`;
  }
  const yesNo=(name,label)=>operationChoices(name,label,[['Sim'],['Não']]);
  function gearboxFields(){
    return operationChoices('gbm-action','A gearbox desceu ou embarcou?',[['Desceu'],['Embarcou']])
      +countField('gbm-quantity','Quantas gearboxes foram movimentadas?')
      +'<div id="gbm-bay-wrap" hidden>'+bayField('gbm-bay','De qual bay a gearbox desceu?')+'</div>'
      +operationChoices('gbm-complete','A gearbox está completa?',[['Sim','Sim, completa'],['Não','Não, incompleta']])
      +'<div id="gbm-missing-wrap" hidden>'+countField('gbm-missing','Quantos boxes faltam na gearbox?')+'</div>';
  }
  function operationValues(){const value=id=>$(id)?.value.trim()||'';const answer=name=>operationDialog.querySelector(`input[name="${name}"]:checked`)?.value||'';return {from:value('cmo-from'),to:value('cmo-to'),casaria:/^STS/i.test(gangContext?.equipment||'')?answer('casaria'):'Não',dds:'Sim',unlash:answer('unlash'),bay:value('hsc-bay'),yard:value('wch-yard'),removed:value('wch-removed'),loaded:value('wch-loaded'),excess:value('hlt-excess'),hltBay:value('hlt-bay'),hltQty:value('hlt-quantity'),gbmAction:answer('gbm-action'),gbmQuantity:value('gbm-quantity'),gbmComplete:answer('gbm-complete'),gbmMissing:value('gbm-missing'),gbmBay:value('gbm-bay')};}
  function operationalInput(value){
    if(!gangContext||!window.vosAnalysis)return value;
    const bay=Fro.bayFor(gangContext.id)(value);
    return +bay===+value?value:bay;
  }
  function updateOperation(){
    const values=operationValues();
    if(operationCode==='HSC'){
      const show=values.unlash==='Sim';
      $('hsc-bay-wrap').hidden=!show;
      $('hsc-bay').required=show;
      $('hsc-bay').disabled=!show;
    }
    if(operationCode==='GBM'){
      const showMissing=values.gbmComplete==='Não';
      const showBay=values.gbmAction==='Desceu';
      $('gbm-missing-wrap').hidden=!showMissing;
      $('gbm-missing').required=showMissing;
      $('gbm-missing').disabled=!showMissing;
      $('gbm-bay-wrap').hidden=!showBay;
      $('gbm-bay').required=showBay;
      $('gbm-bay').disabled=!showBay;
    }
    showPhrases($('operation-preview'),buildOperationPhrase(operationCode,values,operationalInput),'Preencha os campos para visualizar a frase.');
  }
  function openOperation(entry){
    operationEntry=entry;
    operationCode=entry.name.trim().toUpperCase();
    operationOpener=document.activeElement;
    $('operation-code').textContent=gangContext?gangContext.name+' · '+gangLabel(gangContext.gang)+' · '+hourName(phraseHour):operationCode+' · REGISTRAR OCORRÊNCIA';
    $('operation-title').textContent=({CMO:'Translado do guindaste',HSC:'Passagem de serviço',WCH:'Remoção na praça',HLT:'Excesso de carga',GBM:'Gearbox (caixa de twistlocks)'})[operationCode];
    $('operation-fields').innerHTML=operationCode==='GBM'?gearboxFields():operationCode==='CMO'?bayField('cmo-from','De qual bay?')+bayField('cmo-to','Para qual bay?')+(/^STS/i.test(gangContext?.equipment||'')?yesNo('casaria','Teve passagem de casaria?'):''):operationCode==='HSC'?yesNo('unlash','Teve despeação de carga?')+'<div id="hsc-bay-wrap" hidden>'+bayField('hsc-bay','Em qual bay houve despeação?')+'</div>':operationCode==='WCH'?'<label class="wizard-field" for="wch-yard">Em qual praça foi a remoção?<input id="wch-yard" type="text" maxlength="60" required placeholder="Ex.: A, B2 ou 12"></label>'+countField('wch-removed','Quantos contêineres removeu?')+countField('wch-loaded','Para pegar quantos contêineres?'):'<label class="wizard-field" for="hlt-excess">O excesso foi de:<select id="hlt-excess" required><option value="">Selecione</option><option>Carga</option><option>Descarga</option></select></label>'+countField('hlt-quantity','Quantos contêineres?')+bayField('hlt-bay','Em qual bay?');
    $('operation-form').reset();window.vosLaunch?.suggest(operationCode);window.vosAssistant?.guide(operationCode);updateOperation();operationDialog.showModal();
    if(operationCode==='CMO'&&$('cmo-from').value)$('cmo-to').focus();
  }
  $('operation-form').addEventListener('input',updateOperation);$('operation-form').addEventListener('change',updateOperation);
  $('operation-form').addEventListener('submit',event=>{
    event.preventDefault();
    const phrase=buildOperationPhrase(operationCode,operationValues(),operationalInput);
    if(!phrase){
      $('operation-preview').textContent=operationCode==='HLT'?'Informe se é carga ou descarga, a quantidade e a bay.':
        operationCode==='CMO'?'Escolha bays operacionais diferentes e confira os campos.':'Confira os campos e as quantidades informadas.';
      return;
    }
    appendPhrase(operationEntry,phrase,window.vosLaunch?.travel());operationDialog.close();
  });
  $('operation-close').addEventListener('click',()=>operationDialog.close());$('operation-cancel').addEventListener('click',()=>operationDialog.close());operationDialog.addEventListener('close',()=>operationOpener?.focus());
  const phraseLegends={HCT:'Tampas',CMO:'Translado / casaria',HSC:'Passagem de serviço',CBR:'Quebra do guindaste',WCH:'Remoção na praça',WCY:'Congestionamento',WCB:'Quebra no pátio',SFT:'Segurança',WTH:'Clima',JDL:'Navio / tripulação',UNS:'Falha dos TPAs',WR:'Reefer',OTH:'Outros',GBM:'Gear box',HCM:'Movimentos de tampas',HLT:'Excesso',GUT:'Sem utilização'};
  function labelPhraseButton(button,entry){
    button.dataset.code=entry.name.trim().toUpperCase();
    const code=document.createElement('span');code.className='phrase-code';code.textContent=entry.name;button.append(code);
    const description=phraseLegends[entry.name.trim().toUpperCase()];
    if(description){const legend=document.createElement('small');legend.className='phrase-legend';legend.textContent=button.dataset.code==='WCY'?'Fila no terminal':description;button.append(legend);button.title=description;button.setAttribute('aria-label',entry.name+' — '+description);}
  }
  const reorderHost=$('phrase-buttons');let reorder=null,suppressClickUntil=0;
  function persistButtonOrder(ids){
    const ordered=ids.map(id=>entries.find(entry=>entry.id===id)).filter(Boolean);
    if(ordered.length!==entries.length)return;
    try{localStorage.setItem(key,JSON.stringify(ordered));entries=ordered;$('phrase-status').textContent='Ordem salva para todos os navios e ternos.';}
    catch{renderButtons();$('phrase-status').textContent='Não foi possível salvar a ordem neste navegador.';}
  }
  function beginReorder(){
    if(!reorder)return;reorder.active=true;suppressClickUntil=Date.now()+600;
    reorder.button.classList.add('phrase-dragging');reorderHost.classList.add('reordering');
    reorderHost.setPointerCapture(reorder.pointerId);
    $('phrase-status').textContent='Arraste até a posição desejada e solte para salvar.';
  }
  reorderHost.addEventListener('pointerdown',event=>{
    if(event.button!==0||reorder)return;const button=event.target.closest('button[data-id]');if(!button)return;
    reorder={button,pointerId:event.pointerId,x:event.clientX,y:event.clientY,active:false,touch:event.pointerType==='touch'};
    reorder.timer=setTimeout(beginReorder,280);
  });
  document.addEventListener('pointermove',event=>{
    if(!reorder||event.pointerId!==reorder.pointerId)return;
    if(!reorder.active){if(Math.hypot(event.clientX-reorder.x,event.clientY-reorder.y)>7){clearTimeout(reorder.timer);if(reorder.touch){reorder=null;return;}beginReorder();}else return;}
    event.preventDefault();suppressClickUntil=Date.now()+600;
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('#phrase-buttons button[data-id]');
    if(!target||target===reorder.button)return;
    const buttons=[...reorderHost.querySelectorAll('button[data-id]')];const from=buttons.indexOf(reorder.button),to=buttons.indexOf(target);
    reorderHost.insertBefore(reorder.button,from<to?target.nextSibling:target);
  },{passive:false});
  function finishReorder(event,cancel=false){
    if(!reorder||event.pointerId!==reorder.pointerId)return;const state=reorder;reorder=null;clearTimeout(state.timer);
    if(!state.active)return;
    suppressClickUntil=Date.now()+600;state.button.classList.remove('phrase-dragging');reorderHost.classList.remove('reordering');
    if(reorderHost.hasPointerCapture(state.pointerId))reorderHost.releasePointerCapture(state.pointerId);
    if(cancel){renderButtons();$('phrase-status').textContent='Reordenação cancelada.';return;}
    persistButtonOrder([...reorderHost.querySelectorAll('button[data-id]')].map(button=>button.dataset.id));state.button.focus();
  }
  document.addEventListener('pointerup',event=>finishReorder(event));document.addEventListener('pointercancel',event=>finishReorder(event,true));
  reorderHost.addEventListener('click',event=>{if(Date.now()<suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
  reorderHost.addEventListener('contextmenu',event=>{if(reorder?.active)event.preventDefault();});
  reorderHost.addEventListener('keydown',event=>{
    const button=event.target.closest('button[data-id]');if(!button||!event.altKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();const ids=entries.map(entry=>entry.id),index=ids.indexOf(button.dataset.id),next=index+(event.key==='ArrowLeft'?-1:1);
    if(next<0||next>=ids.length)return;[ids[index],ids[next]]=[ids[next],ids[index]];persistButtonOrder(ids);renderButtons();[...reorderHost.children].find(b=>b.dataset.id===button.dataset.id)?.focus();
  });
  window.addEventListener('storage',event=>{
    if(event.key!==key||!event.newValue||reorder||manager.open)return;
    try{const saved=JSON.parse(event.newValue);if(Array.isArray(saved)&&saved.every(e=>typeof e.id==='string'&&typeof e.name==='string'&&typeof e.text==='string')){entries=saved;renderButtons();}}catch{}
  });
  function renderButtons(){
    $('phrase-buttons').replaceChildren();
    entries.forEach(e=>{const b=document.createElement('button');b.type='button';labelPhraseButton(b,e);b.dataset.id=e.id;const code=e.name.trim().toUpperCase();if(!codeOnly.has(code))b.title=e.text;
      // 'vos-form' vem dos atalhos do VOS, que abrem a janela já preenchida.
      const form=()=>{if(code==='HCT')openHatch(e);else if(guidedCodes.has(code))openOperation(e);else appendPhrase(e,formatPhrase(e));};
      b.addEventListener('vos-form',form);b.addEventListener('click',()=>codeOnly.has(code)?startLine(e):form());$('phrase-buttons').append(b);});
    if(!entries.length){const empty=document.createElement('span');empty.textContent='Nenhum botão cadastrado. Use a aba lateral para adicionar.';$('phrase-buttons').append(empty);}updateText();
  }
  function renderDraft(focusId){
    const list=$('phrase-entry-list');list.replaceChildren();
    draft.forEach((entry,index)=>{
      const card=document.createElement('div');card.className='phrase-entry';
      const top=document.createElement('div');top.className='phrase-entry-top';const title=document.createElement('b');title.textContent=entry.name.trim()||'Novo botão';
      const remove=document.createElement('button');remove.type='button';remove.textContent='Excluir';remove.setAttribute('aria-label','Excluir botão '+(entry.name||index+1));remove.addEventListener('click',()=>{draft=draft.filter(e=>e.id!==entry.id);renderDraft();$('manager-status').textContent='Botão removido da edição. Salve para confirmar ou cancele para desfazer.';$('phrase-add').focus();});top.append(title,remove);card.append(top);
      const label=document.createElement('label');label.textContent='Nome do botão';const name=document.createElement('input');name.type='text';name.maxLength=40;name.value=entry.name;name.placeholder='Ex.: CBR';name.dataset.entry=entry.id;name.addEventListener('input',()=>{entry.name=name.value;title.textContent=name.value.trim()||'Novo botão';name.removeAttribute('aria-invalid');});label.append(name);card.append(label);
      const guided=guidedCodes.has(entry.name.trim().toUpperCase());name.readOnly=guided;
      const textLabel=document.createElement('label');textLabel.textContent=guided?'Modelo da frase guiada':'Frase ao selecionar';const text=document.createElement('textarea');text.rows=3;text.maxLength=1500;text.value=guided?(entry.template||'{frase}'):entry.text;text.placeholder=guided?'{frase} Observação adicional.':'Ex.: Parada devido à quebra de guindaste.';text.addEventListener('input',()=>{if(guided)entry.template=text.value;else entry.text=text.value;text.removeAttribute('aria-invalid');});textLabel.append(text);card.append(textLabel);
      if(!guided&&codeOnly.has(entry.name.trim().toUpperCase())){text.value='';text.disabled=true;text.placeholder='O clique escreve só a sigla.';}
      if(guided){const help=document.createElement('small');help.className='guided-template-help';help.textContent='Guiada pelas respostas. Mantenha {frase} no início e adicione seu texto depois. A sigla é fixa para preservar os cálculos.';card.append(help);}
      list.append(card);
      if(entry.id===focusId)requestAnimationFrame(()=>name.focus());
    });
  }
  function open(){opener=document.activeElement;draft=entries.map(e=>({...e}));$('manager-status').textContent='';renderDraft();manager.showModal();manager.querySelector('.rates-content').scrollTop=0;}
  function close(){manager.close();opener?.focus();}
  $('phrase-edit').addEventListener('click',open);side.addEventListener('click',open);
  $('nav-stoppages').addEventListener('click',open);
  function cancel(){if(JSON.stringify(draft)!==JSON.stringify(entries)&&!confirm('Descartar as alterações ainda não salvas?'))return;close();}
  $('manager-close').addEventListener('click',cancel);$('manager-cancel').addEventListener('click',cancel);manager.addEventListener('cancel',e=>{e.preventDefault();cancel();});
  $('phrase-add').addEventListener('click',()=>{const entry={id:uid(),name:'',text:''};draft.push(entry);renderDraft(entry.id);$('manager-status').textContent='Preencha o nome e a frase do novo botão.';});
  $('manager-save').addEventListener('click',()=>{
    const names=new Set();const cards=[...$('phrase-entry-list').children];
    for(let i=0;i<draft.length;i++){const entry=draft[i],name=entry.name.trim(),text=entry.text.trim(),normalized=name.toLocaleLowerCase('pt-BR');let control;if(!name||names.has(normalized))control=cards[i].querySelector('input');else if(!text)control=cards[i].querySelector('textarea');if(control){control.setAttribute('aria-invalid','true');control.focus();$('manager-status').textContent='Preencha nome e frase. Cada botão deve ter um nome diferente.';return;}names.add(normalized);}
    for(let i=0;i<draft.length;i++)if(guidedCodes.has(draft[i].name.trim().toUpperCase())){
      const template=(draft[i].template||'{frase}').trim();
      if(!template.startsWith('{frase}')||(template.match(/\{frase\}/g)||[]).length!==1){const input=cards[i].querySelector('textarea');input.setAttribute('aria-invalid','true');input.focus();$('manager-status').textContent='Nos modelos guiados, mantenha {frase} uma única vez no início.';return;}
    }
    const next=draft.map(e=>({...e,name:e.name.trim(),text:e.text.replace(/\s+/g,' ').trim(),...(guidedCodes.has(e.name.trim().toUpperCase())?{template:(e.template||'{frase}').replace(/\s+/g,' ').trim()}:{})}));
    try{localStorage.setItem(key,JSON.stringify(next));}catch{$('manager-status').textContent='Não salvou. Seus textos continuam aqui, tente de novo.';return;}
    entries=next;selected=selected.filter(id=>entries.some(e=>e.id===id));renderButtons();close();$('phrase-status').textContent='Botões e frases salvos neste navegador.';
  });
  // Espera o clique que tirou o foco terminar: a caixa pode crescer e mover o botão.
  $('phrase-result').addEventListener('blur',()=>{organizeText();clearTimeout(typedTimer);typedTimer=setTimeout(phraseDone,250);});
  phraseInput.addEventListener('focus',()=>clearTimeout(typedTimer));
  phraseInput.addEventListener('input',()=>{
    cancelClear();remember();typed=true;
    const raw=phraseInput.value,normalized=separateOccurrences(raw);
    if(normalized!==raw){
      const {selectionStart:start,selectionEnd:end}=phraseInput;
      const offset=i=>normalized.length-separateOccurrences(raw.slice(i)).length;
      phraseInput.value=normalized;
      phraseInput.setSelectionRange(offset(start),offset(end));
    }
    lastText=normalized;if(!lastText)selected=[];updateText();
  });
  window.addEventListener('vos-before-cell-edit',e=>{
    if(e.detail.key!==contextKey())return;
    remember();history.at(-1).cell=e.detail;$('phrase-undo').disabled=false;
  });
  $('phrase-undo').addEventListener('click',()=>{
    const previous=history.pop();if(!previous)return;
    if(previous.cell)window.vosExcel.restoreCell(previous.cell);
    if(previous.intervals)window.vosAssistant?.intervals(previous.intervals);
    if(previous.times)window.vosExcel.restoreTimes(contextKey(),previous.times);
    selected=previous.selected;$('phrase-result').value=previous.text;lastText=previous.text;updateText();
  });
  const clearConfirm=document.createElement('div');clearConfirm.id='clear-confirm';clearConfirm.hidden=true;clearConfirm.innerHTML='<span>Apagar o texto e os tempos desta hora?</span><button type="button" id="clear-confirm-yes" class="primary">Sim, limpar</button><button type="button" id="clear-confirm-no">Cancelar</button>';section.querySelector('.phrase-bottom').append(clearConfirm);
  function cancelClear(){clearConfirm.hidden=true;delete clearConfirm.dataset.key;}
  window.addEventListener('vos-view',cancelClear);
  window.addEventListener('vos-excel-edited',cancelClear);
  $('phrase-clear').addEventListener('click',()=>{
    clearConfirm.dataset.key=contextKey();
    const who=gangContext?[gangContext.name,gangLabel(gangContext.gang)]:[];
    clearConfirm.querySelector('span').textContent='Apagar texto e tempos de '+[...who,phraseDate.split('-').reverse().join('/'),hourName(phraseHour)].join(' · ')+'?';
    clearConfirm.hidden=false;$('clear-confirm-yes').focus();
  });
  $('clear-confirm-no').addEventListener('click',cancelClear);
  $('clear-confirm-yes').addEventListener('click',()=>{
    if(clearConfirm.hidden||clearConfirm.dataset.key!==contextKey())return cancelClear();
    if(!clearInSync())return;
    cancelClear();remember();history[history.length-1].times=window.vosExcel.clearTimes(contextKey());
    history[history.length-1].intervals=window.vosAssistant?.intervals([]);
    selected=[];$('phrase-result').value='';lastText='';updateText();
  });
  $('phrase-copy').addEventListener('click',async()=>{
    organizeText();
    const result=$('phrase-result'),text=result.value,key=contextKey();
    if(!text)return;
    const message=`Copiado: ${gangContext.name} · ${gangLabel(gangContext.gang)} · ${hourName(phraseHour)}`,color=accentByGang[gangContext.gang];
    let copied=false;
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);copied=true;}}catch{}
    if(!copied&&key===contextKey()&&result.value===text){result.focus();result.select();try{copied=document.execCommand('copy');}catch{}}
    if(copied){window.vosLaunch?.copied(key,'phrases',text);showCopyToast(message,color);}
    if(key===contextKey())$('phrase-status').textContent=copied?'Texto copiado! Cole no Excel com Ctrl+V.':'Texto selecionado. Pressione Ctrl+C e cole no Excel com Ctrl+V.';
  });
  section.querySelector('.phrase-bottom > div').prepend($('phrase-edit'));
  section.querySelector('.phrase-heading').remove();
  section.querySelector('.phrase-hint').remove();
  renderButtons();
  organizeText();
})();

