// VOS · Painel da hora no formato do Excel e a janela "Configurar tempos".
(() => {
  'use strict';
  const {ratesKey,rowKey,basisKey,equipmentKey,fields,counts,timeFields,descriptions,rates,overrides,bases,read,same,accept,persist,basis,format,
    normalizeTime,timeMinutes,equipmentFor,units,importStart,startUnits,originOf,isSource,calculateValues,rowValue}=window.vosValores;
  const {equipmentOptions,hatchRate,clearTimes,restoreTimes,snapshot,shownEquipment,setEquipment,nextHourKey,mphData}=window.vosValores;
  const labels = {
    HCT_STS:'STS', HCT_MHC:'MHC', CMO_STS:'STS', CMO_MHC:'MHC',
    CMO_STS_CASARIA:'STS com casaria', WCH:'Remoção por contêiner', HLT:'Excesso por contêiner'
  };
  const rateGroups = [
    {title:'Tampas', keys:['HCT_STS','HCT_MHC']},
    {title:'Translados', keys:['CMO_STS','CMO_MHC','CMO_STS_CASARIA']},
    {title:'Outras operações', keys:['WCH','HSC','HLT']},
    {title:'Paralisações', stoppages:true, keys:['CBR','WCY','WCB','SFT','WTH','JDL','UNS','WR','OTH']}
  ];
  let activeContext=null,activeText='',activeTotal=null;
  const button = document.getElementById('nav-rates');
  const dialog=document.createElement('dialog');
  dialog.id='rates-dialog';
  dialog.className='rates-dialog';
  dialog.setAttribute('aria-labelledby','rates-heading');
  dialog.setAttribute('aria-describedby','rates-help');
  dialog.innerHTML=`<form>
    <div class="rates-header">
      <div>
        <h2 id="rates-heading">Configurar tempos</h2>
        <p id="rates-help">Tempos em minutos para novos registros. Os registros anteriores mantêm as regras salvas.</p>
      </div>
      <button class="rates-close" type="button" data-rates-close aria-label="Fechar configuração de tempos">×</button>
    </div>
    <div class="rates-content">
      <div class="rates-groups"></div>
    </div>
    <footer class="rates-actions">
      <button type="button" data-rates-close>Cancelar</button>
      <button class="primary" type="submit">Salvar tempos</button>
    </footer>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  const editableRates=rateGroups.flatMap(group=>group.keys);
  function rateField(key){
    const label=document.createElement('label');
    label.className='rate-field';
    const code=key.split('_')[0];
    const badge=document.createElement('strong');
    badge.className='rate-code';
    badge.textContent=code;
    const caption=document.createElement('span');
    caption.className='rate-caption';
    const name=document.createElement('span');
    name.textContent=labels[key]||descriptions[code];
    caption.append(badge,name);
    const input=document.createElement('input');
    Object.assign(input,{name:key,type:'number',min:'0',max:'1440',step:'1',inputMode:'numeric',placeholder:'Manual'});
    const value=document.createElement('span');
    value.className='rate-value';
    const unit=document.createElement('span');
    unit.className='rate-unit';
    unit.textContent='min';
    unit.setAttribute('aria-hidden','true');
    value.append(input,unit);
    label.append(caption,value);
    return label;
  }
  const ratesContent=form.querySelector('.rates-content');
  const operations=form.querySelector('.rates-groups');
  for(const {title,keys,stoppages} of rateGroups){
    const section=document.createElement('section');
    section.className=stoppages?'rates-stoppages':'rates-group';
    const heading=document.createElement('h3');
    heading.textContent=title;
    const grid=document.createElement('div');
    grid.className='rates-grid';
    grid.append(...keys.map(rateField));
    section.append(heading,grid);
    (stoppages?ratesContent:operations).append(section);
  }
  button.onclick=()=>{
    for(const key of editableRates)form.elements[key].value=rates[key]??'';
    dialog.showModal();
    ratesContent.scrollTop=0;
  };
  for(const closeButton of form.querySelectorAll('[data-rates-close]'))closeButton.onclick=()=>dialog.close();
  form.onsubmit=e=>{
    e.preventDefault();
    if(!form.reportValidity())return;
    const nextRates={...rates};for(const key of editableRates)nextRates[key]=form.elements[key].value===''?null:Number(form.elements[key].value);
    if(!persist(ratesKey,nextRates))return;
    Object.assign(rates,nextRates);
    dialog.close();window.dispatchEvent(new Event('vos-rates-updated'));
  };
  const panel=document.createElement('section');
  panel.className='excel-panel';
  panel.innerHTML='<header class="excel-context"><strong class="excel-context-ship"></strong><span class="excel-context-separator" aria-hidden="true">›</span><span class="excel-context-gang"></span><span class="excel-context-separator" aria-hidden="true">›</span><span class="excel-context-hour"></span><small class="excel-context-hint"></small></header><div class="excel-content"><h3>Dados para o Excel</h3><div class="excel-blocks"><section class="excel-block" aria-labelledby="excel-moves-heading"><header class="excel-block-heading"><h4 id="excel-moves-heading">Movimentos e desempenho</h4><button type="button" data-copy-block="moves"></button></header><div class="excel-scroll"><div class="excel-cells" data-block="moves"></div></div></section><section class="excel-block" aria-labelledby="excel-stops-heading"><header class="excel-block-heading"><h4 id="excel-stops-heading">Paradas operacionais</h4><button type="button" data-copy-block="stops"></button></header><div class="excel-scroll"><div class="excel-cells" data-block="stops"></div></div></section></div><div class="excel-protected" hidden></div><div class="excel-copy-status" role="status" aria-live="polite"></div></div>';
  const content=panel.querySelector('.excel-content'),status=panel.querySelector('.excel-copy-status');
  const movementCells=panel.querySelector('[data-block="moves"]'),delayCells=panel.querySelector('[data-block="stops"]');
  const inputs={};
  const origins={},resets={};
  let currentKey;
  const flashTimers=new Map();
  function clearFlashes(){
    for(const timer of flashTimers.values())clearTimeout(timer);
    flashTimers.clear();
    panel.querySelectorAll('.excel-cell-flash').forEach(cell=>cell.classList.remove('excel-cell-flash'));
  }
  let phraseCodes = new Set();
  const warning = document.createElement('div');
  warning.className = 'excel-phrase-warning';
  warning.setAttribute('role','status');
  content.append(warning);
  function updatePhraseWarnings() {
    const missing = [];
    for (const [field,input] of Object.entries(inputs)) {
      const hasTime = timeMinutes(input.value || input.dataset.auto || '') > 0;
      const needsPhrase = timeFields.has(field) && hasTime && !phraseCodes.has(field);
      input.classList.toggle('needs-phrase',needsPhrase);
      input.title = needsPhrase ? 'Adicione uma frase de '+field+' no preenchimento desta hora' : descriptions[field];
      if(field==='GBM')input.title='Edite ou apague a quantidade. Alterar a quantidade nas frases GBM retoma o cálculo automático.';
      if(needsPhrase)missing.push(field);
    }
    warning.textContent = missing.length ? 'Tempo sem frase no preenchimento · '+missing.join(', ') : '';
  }
  let editing=null;
  function checkpoint(field){
    if(editing===field)return;
    editing=field;
    const key=currentKey,value=overrides[key]?.[field];
    window.dispatchEvent(new CustomEvent('vos-before-cell-edit',{detail:{key,field,value}}));
  }
  function restoreCell({key,field,value}){
    const row=overrides[key]??={};
    if(value===undefined)delete row[field];else row[field]=value;
    persist(rowKey,overrides);
  }
  for(const field of fields){
    if(field==='_')continue;
    const cells=field==='GUT'?panel.querySelector('.excel-protected'):fields.indexOf(field)<7?movementCells:delayCells;
    const label=document.createElement('label');label.textContent=field;
    label.className=timeFields.has(field)?'excel-time':counts.has(field)?'excel-count':field==='GUT'?'excel-locked-cell':'';
    const input=document.createElement('input');
    input.setAttribute('aria-label',field+(counts.has(field)?' quantidade':' tempo em HH:MM'));
    input.pattern=counts.has(field)?'[0-9]+':'[0-9]+(?:[:hH.,][0-5]?[0-9]?)?';
    input.setCustomValidity('');
    if(field==='GUT'){input.disabled=true;input.className='excel-locked';input.title='Sem valor para esta operação';}
    if(counts.has(field))input.inputMode='numeric';
    input.oninput=()=>{
      if(input.readOnly)return;
      checkpoint(field);
      if(timeFields.has(field))input.value=input.value.replace(/[^0-9:hH.,]/g,'');
      status.textContent='';
      const row=overrides[currentKey] ||= {};
      if(input.value||field==='GBM'&&activeTotal.gbm)row[field]=input.value;else delete row[field];
      if(field==='GBM'&&!input.value)input.placeholder='—';
      basis(activeContext,currentKey,true);persist(rowKey,overrides);updateOrigins();
      updatePhraseWarnings();
      window.dispatchEvent(new Event('vos-excel-edited'));
    };
    input.addEventListener('blur',()=>{
      editing=null;
      if(!timeFields.has(field)||!input.value.trim()||input.value===normalizeTime(input.value))return;
      input.value=normalizeTime(input.value);
      const row=overrides[currentKey] ||= {};
      if(input.value)row[field]=input.value;else delete row[field];
      persist(rowKey,overrides);updateOrigins();
      updatePhraseWarnings();
    });
    const description = document.createElement('small');
    description.className = 'excel-description';
    description.textContent = ({HCM:'Mov. de tampas',WCY:'Fila no terminal',CBR:'Quebra STS / MHC'})[field]||descriptions[field];
    description.title = descriptions[field];
    const origin=document.createElement('small');origin.className='excel-origin';origins[field]=origin;
    const reset=document.createElement('button');reset.type='button';reset.className='excel-reset';reset.textContent='↺';reset.title='Voltar ao automático: '+field;reset.setAttribute('aria-label',reset.title);reset.hidden=true;resets[field]=reset;
    reset.onclick=()=>{delete (overrides[currentKey]||{})[field];persist(rowKey,overrides);render(activeContext,currentKey,'',activeText,activeTotal,panel.parentElement);window.dispatchEvent(new Event('vos-excel-edited'));};
    reset.addEventListener('click',()=>{editing=null;checkpoint(field);editing=null;},true);
    label.append(description,input,origin,reset);cells.append(label);inputs[field]=input;
  }
  function updateOrigins(){
    for(const [field,input] of Object.entries(inputs)){
      const manual=Object.hasOwn(overrides[currentKey]||{},field)&&!input.readOnly;
      origins[field].textContent=field==='GUT'?'Protegido':manual?(isSource(currentKey,field)?(input.dataset.continued?'Excel + novos':'Do Excel'):'Manual'):input.dataset.auto?'Automático':'';
      resets[field].hidden=!manual;
      const from=input.value&&field!=='GUT'?originOf(currentKey,field):'';
      if((input.parentElement.dataset.origin||'')!==from)input.parentElement.dataset.origin=from;
    }
  }
  const recalcNote=document.createElement('div');recalcNote.className='excel-recalculate';
  recalcNote.innerHTML='<span>Cálculo com as regras salvas nesta hora.</span><button type="button">Recalcular hora</button><span class="excel-recalculate-confirm" hidden>Usar os tempos e o equipamento atuais? Os ajustes manuais serão mantidos. <button type="button">Recalcular</button><button type="button">Cancelar</button></span>';
  content.append(recalcNote);
  const recalcConfirm=recalcNote.querySelector('.excel-recalculate-confirm');
  recalcNote.querySelector('button').onclick=()=>{recalcConfirm.hidden=false;};
  recalcConfirm.querySelector('button').onclick=()=>{bases[currentKey]={...bases[currentKey],rates:{...rates},equipment:activeContext?.equipment||''};persist(basisKey,bases);recalcConfirm.hidden=true;window.dispatchEvent(new Event('vos-rates-updated'));};
  recalcConfirm.querySelector('button:last-child').onclick=()=>{recalcConfirm.hidden=true;};
  const copyRowButton=panel.querySelector('[data-copy-block="moves"]');
  const copyDelaysButton=panel.querySelector('[data-copy-block="stops"]');
  const copyIcon='<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M12 7V3H3v9h4" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  const groups=[
    {button:copyRowButton,fields:fields.slice(0,7),label:'Copiar movimentos',success:'Movimentos copiados',start:'LOAD',range:'K:Q'},
    {button:copyDelaysButton,fields:fields.slice(fields.indexOf('CMO')),label:'Copiar paradas',success:'Paradas copiadas',start:'CMO',range:'T:AE'}
  ];
  function resetCopyButton(group){
    group.button.innerHTML=copyIcon;const caption=document.createElement('span');caption.textContent=group.label;group.button.append(caption);
    group.button.classList.remove('copy-success');group.block.classList.remove('is-copied');
    group.button.title=group.label+' ('+group.fields[0]+' a '+group.fields.at(-1)+'). Cole em '+group.start+' no horário desejado · '+group.range;
    group.button.setAttribute('aria-label',group.button.title);
  }
  for(const group of groups){
    group.block=group.button.closest('.excel-block');
    resetCopyButton(group);
    group.button.onclick=()=>copyBlock(group);
  }
  async function copyBlock(group){
    const copiedKey=currentKey;
    for(const field of group.fields){const input=inputs[field];
      if(!timeFields.has(field)||!input.value.trim())continue;
      input.value=normalizeTime(input.value);
    }
    for(const field of group.fields)if(!inputs[field].reportValidity())return;
    const text=group.fields.map(f=>inputs[f]?.value||inputs[f]?.dataset.auto||'').join('\t');
    try{await navigator.clipboard.writeText(text);}
    catch{
      const temp=document.createElement('textarea');temp.value=text;panel.append(temp);temp.select();
      let ok=false;try{ok=document.execCommand('copy');}catch{}
      if(!ok){status.classList.add('copy-error');status.textContent='Pressione Ctrl+C e cole na célula '+group.start+'.';temp.setAttribute('aria-label',group.label+' — conteúdo para copiar');temp.onblur=()=>temp.remove();return;}
      temp.remove();
    }
    window.vosLaunch?.copied(copiedKey,group.button.dataset.copyBlock,text);
    if(currentKey!==copiedKey)return;
    status.classList.remove('copy-error');status.textContent=group.success+'. Cole na célula '+group.start+' do horário desejado.';
    clearTimeout(group.timer);
    group.button.textContent='✓ '+group.success;
    group.button.classList.add('copy-success');
    group.block.classList.add('is-copied');group.button.title=group.success+' — cole em '+group.start;
    group.button.setAttribute('aria-label','Bloco copiado — cole em '+group.start);
    group.timer=setTimeout(()=>{
      resetCopyButton(group);
    },2200);
  }
  function render(context,key,hour,text,total,section){
    if(!context)return;
    if(currentKey===key&&activeTotal&&activeTotal.gbm!==total.gbm&&!bases[key]?.imported&&Object.hasOwn(overrides[key]||{},'GBM')){
      delete overrides[key].GBM;
      persist(rowKey,overrides);
    }
    if(currentKey!==key){clearFlashes();for(const group of groups){clearTimeout(group.timer);resetCopyButton(group);}clearReviewFocus();}
    currentKey=key;
    activeContext={...context,equipment:equipmentFor(context,key)};activeText=text;activeTotal=total;
    phraseCodes = new Set(Object.keys(total.codes));
    if(!panel.isConnected)section.querySelector('#summary-drawer').before(panel);
    panel.querySelector('.excel-context-ship').textContent=context.name;
    panel.querySelector('.excel-context-gang').textContent=window.vosEstado.gangLabel?.(context.gang)||`${context.gang}° TERNO`;
    if(hour)panel.querySelector('.excel-context-hour').textContent=hour;
    let date='';try{date=JSON.parse(key)[2]?.split('-').reverse().join('/')||'';}catch{}
    const equipment=window.vosComum.equipment(activeContext.equipment);
    panel.querySelector('.excel-context-hint').textContent=(equipment?'Equipamento '+equipment:'Sem equipamento')+(date?' · '+date:'');
    const values=calculateValues(context,text,total,key);
    for(const [field,input] of Object.entries(inputs)){
      input.dataset.auto=bases[key]?.imported&&overrides[key]?.[field]===''?'':String(values[field]||'');
      input.placeholder=input.dataset.auto||'—';
      if(field==='GBM'&&overrides[key]?.GBM==='')input.placeholder='—';
      input.dataset.continued=Object.hasOwn(values.continued,field)?'1':'';
      input.value=rowValue(field,key,values);
      if(timeFields.has(field))input.value=normalizeTime(input.value);
      if(field==='GUT'){input.value='';input.dataset.auto='';input.placeholder='';}
      input.setCustomValidity('');
    }
    status.textContent='';status.classList.remove('copy-error');
    updatePhraseWarnings();
    updateOrigins();recalcConfirm.hidden=true;
    const saved=bases[key];recalcNote.querySelector('span').textContent=saved?'Regras salvas nesta hora'+(saved.equipment?' · '+saved.equipment:''):'Regras atuais para novos registros';
  }
  function focusField(code){
    const input=inputs[code];
    if(!input||input.disabled)return;
    clearReviewFocus();
    input.classList.add('excel-review-target');
    input.focus({preventScroll:true});
    input.select();
    input.scrollIntoView?.({behavior:'smooth',block:'nearest',inline:'center'});
  }
  function clearReviewFocus(){panel.querySelectorAll('.excel-review-target').forEach(node=>node.classList.remove('excel-review-target'));}
  function flashFields(code){
    const fieldCodes=({HCT:['HCM','HCT'],HLT:['HLL','HLT']})[code]||[code];
    const cells=fieldCodes.map(field=>inputs[field]?.closest('label')).filter(Boolean);
    for(const cell of cells){
      clearTimeout(flashTimers.get(cell));cell.classList.add('excel-cell-flash');
      flashTimers.set(cell,setTimeout(()=>{cell.classList.remove('excel-cell-flash');flashTimers.delete(cell);},2000));
    }
    const key=currentKey;
    if(cells.length)window.requestAnimationFrame?.(()=>{
      // Digitando nas observações, a célula só pisca: a tela não sai do texto.
      if(document.activeElement?.id==='phrase-result')return;
      if(currentKey===key&&!panel.closest('[hidden]'))(inputs[code]||cells[0]).scrollIntoView?.({behavior:'smooth',block:'nearest',inline:'center'});
    });
  }
  // Grava um campo de qualquer hora (colar bloco, apagar seleção). '' volta ao automático.
  function setCell(key,field,value){
    if(!fields.includes(field)||field==='_'||field==='GUT'||(!counts.has(field)&&!timeFields.has(field)))return false;
    let text=String(value??'').trim();
    if(timeFields.has(field)&&text){text=normalizeTime(text);if(timeMinutes(text)===null)return false;}
    if(counts.has(field)&&text&&!/^\d+$/.test(text))return false;
    const row=overrides[key]||={};
    if(text||field==='GBM'&&key===currentKey&&activeTotal?.gbm)row[field]=text;else delete row[field];
    if(!Object.keys(row).length)delete overrides[key];
    const ctx={...activeContext,equipment:equipmentFor(activeContext,key)};
    if(text)basis(ctx,key,true);
    return true;
  }
  function commitCells(){
    persist(rowKey,overrides);
    if(currentKey&&activeContext)render(activeContext,currentKey,'',activeText,activeTotal,panel.parentElement);
    window.dispatchEvent(new Event('vos-excel-edited'));
  }
  window.vosExcel={originOf,render,setCell,commitCells,timeMinutes,normalizeTime,sheetColumns:fields.slice(),hatchRate,clearTimes,restoreTimes,snapshot,descriptions,format,focusField,clearReviewFocus,flashFields,equipmentFor,shownEquipment,setEquipment,equipmentOptions,currentRow:()=>Object.fromEntries([...counts,...timeFields].map(field=>[field,inputs[field].value||inputs[field].dataset.auto||'']))};
  window.vosExcel.importStart=importStart;
  // A description added in review can refer to moves already in the workbook.
  // Keep the imported baseline intact. Only subsequent new moves add to it.
  window.vosExcel.describeImport=(key,code,text,total)=>{
    const base=bases[key];
    if(!base?.importStart||currentKey!==key)return;
    const previous=base.described,described={...previous};
    const after=units(text,total),before=units(activeText,activeTotal);
    const count=({HCT:'HCM',HLT:'HLL',GBM:'GBM'})[code];
    for(const field of new Set([code,count])){
      if(!field||!isSource(key,field))continue;
      const amount=field===count?Number(overrides[key][field]):timeMinutes(overrides[key][field]);
      const delta=(after[field]||0)-(before[field]||0);
      if(!(amount>0&&delta>0))continue;
      const covered=(startUnits(base.importStart)[field]||0)+(previous?.[field]||0);
      const extra=Math.max(0,after[field]-Math.max(covered,before[field]||0));
      if(extra)described[field]=(previous?.[field]||0)+extra;
    }
    if(code==='CMO'&&described.CMO>0)described.casaria=Math.max(0,total.casaria-(startUnits(base.importStart).casaria||0));
    if(!Object.keys(described).length||same(previous,described))return;
    base.described=described;
    if(!persist(basisKey,bases)){
      accept(basisKey,read(basisKey));
      throw Error('Não foi possível vincular a frase ao lançamento. Confira os dados e tente novamente.');
    }
    return {key,previous,described};
  };
  window.vosExcel.undoDescription=({key,previous,described})=>{
    const base=bases[key];
    if(!base||!same(base.described,described))return;
    if(previous)base.described=previous;else delete base.described;
    if(!persist(basisKey,bases))accept(basisKey,read(basisKey));
  };
  window.vosExcel.restoreCell=restoreCell;
  window.vosExcel.configuredRates=()=>({...rates});
  window.vosExcel.previewOperations=(context,key,text,total)=>{
    const saved={...bases[key],equipment:context.equipment,rates:bases[key]?.rates||rates};
    const automatic=calculateValues(context,text,total,key,true,saved);
    return Object.fromEntries(['HCM','HCT','CMO'].map(field=>[field,rowValue(field,key,automatic)]));
  };
  window.vosExcel.importBasis=equipment=>({equipment,rates:{...rates},imported:true});
  window.vosExcel.mphData=mphData;
  window.vosExcel.saveMph=(key,mph)=>{
    if(key!==currentKey)return false;
    bases[key]={...basis(activeContext,key,true),mph};
    const ok=persist(basisKey,bases);
    if(!ok)accept(basisKey,read(basisKey));
    window.dispatchEvent(new Event('vos-rates-updated'));
    return ok;
  };
  // Grava TROCA/SAIU/ENTROU em outra hora ou terno (par da alteração registrada).
  window.vosExcel.saveMphFor=(context,key,mph)=>{
    const ctx={...context,equipment:equipmentFor(context,key)};
    bases[key]={...basis(ctx,key,true),mph};
    const ok=persist(basisKey,bases);
    if(!ok)accept(basisKey,read(basisKey));
    window.dispatchEvent(new Event('vos-rates-updated'));
    return ok;
  };
  window.vosExcel.nextHourKey=nextHourKey;
  window.vosExcel.isImported=key=>Boolean(bases[key]?.imported);
  window.vosExcel.copyFields=Object.fromEntries(groups.map(g=>[g.button.dataset.copyBlock,g.fields]));
  window.vosExcel.applyImport=(values,history,timelines)=>{
    accept(rowKey,values);accept(basisKey,history);accept(equipmentKey,timelines);
  };
})();
