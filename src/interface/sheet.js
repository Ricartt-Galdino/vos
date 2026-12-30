(()=>{
  'use strict';
  const Est=window.vosEstado;
  const Per=window.vosPeriodo,Val=window.vosValores,Ter=window.vosTernos;
  const E=window.vosExcel, $=id=>document.getElementById(id);
  const {el}=window.vosComum;
  const crew=document.querySelector('.phrase-panel'),schedule=crew.querySelector('.phrase-schedule');
  const hours=$('phrase-hours'),fields=[...E.copyFields.moves,...E.copyFields.stops];

  function tick(){
    const now=new Date(),real=window.vosEstado.brasilia(now),view=window.vosEstado.schedule();

    for(const button of hours.children){
      const current=real.date===view.date&&real.shift===view.shift&&real.hour===Number(button.dataset.hour);
      if(current)button.setAttribute('aria-current','time');else button.removeAttribute('aria-current');
    }
  }
  let clockTimer;
  function followClock(){
    clearTimeout(clockTimer);
    tick();
    if(!document.hidden)clockTimer=setTimeout(followClock,60050-Date.now()%60000);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)followClock();});
  followClock();
  const legends={LOAD:'Carga',DISCH:'Descarga',GBM:'Gear box',HCM:'Mov. de tampas',HCT:'Tempo tampas',
    HLL:'Qtd. excesso',HLT:'Tempo excesso',CMO:'Translado',HSC:'Passagem de serviço',
    CBR:'Quebra guindaste',WCH:'Remoção na praça',WCY:'Fila no terminal',WCB:'Quebra no pátio',
    SFT:'Segurança',WTH:'Clima',JDL:'Navio / tripulação',UNS:'Falha dos TPAs',WR:'Reefer',OTH:'Outros'};
  // Versão curta das legendas para as colunas estreitas (a completa fica no título).
  const brief={DISCH:'Desc.',HCM:'Mov. tampa',HCT:'Tempo tampa',HLL:'Qtd. exc.',HLT:'Tempo exc.',CMO:'Transl.',HSC:'Pass. serv.',CBR:'Quebra guind.',WCH:'Rem. praça',WCY:'Fila term.',WCB:'Quebra pátio',SFT:'Segur.',JDL:'Navio / trip.',UNS:'Falha TPAs',CHANGE:'Alter.'};
  const inputs=new Map(),rows=[],totals=new Map();
  const period=el('select');
  period.setAttribute('aria-label','Escolher período');
  const hh=n=>String(n%24).padStart(2,'0');
  for(const start of [7,13,19,1]){
    period.append(new Option(hh(start)+'00 x '+hh(start+6)+'00',String(start)));
  }
  period.onchange=()=>window.vosEstado.selectHour(Number(period.value),0);
  const remark=el('div','','sheet-remarks');
  const remarkContext=el('span');
  remark.append(el('strong','Observações'),remarkContext,$('phrase-undo'),$('phrase-clear'),$('phrase-copy'));
  crew.querySelector('.pa-tools').before(remark);
  let grid,active,extras,range=null,lastStates=null;
  const calm=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const rangeInfo=el('div','','sheet-range-info');rangeInfo.hidden=true;rangeInfo.setAttribute('role','status');
  const headings=new Map(), shortcuts=$('phrase-buttons');
  const extra=el('details','','other-occurrences');
  shortcuts.before(extra);
  extra.append(el('summary','＋ Outras ocorrências'),shortcuts);
  function setupHeading(label,code){
    headings.set(code,label);
    const columns=[code,...({HCT:['HCM'],HLT:['HLL']}[code]||[])];
    function highlight(){
      const on=!!label.onclick&&(label.matches(':hover')||label.matches(':focus-visible'));
      for(const field of columns){
        for(const cell of grid.querySelectorAll('[data-field="'+field+'"]'))cell.classList.toggle('column-hover',on);
      }
    }
    for(const event of ['mouseenter','mouseleave','focus','blur'])label.addEventListener(event,highlight);
    label.onkeydown=e=>{
      if(label.onclick&&(e.key==='Enter'||e.key===' ')){
        e.preventDefault();
        if(!e.repeat)label.click();
      }
    };
  }
  function updateHeadings(current){
    const buttons=new Map();
    let extras=0;
    for(const button of shortcuts.querySelectorAll('button')){
      const code=button.dataset.code;
      const mapped=headings.has(code)&&!buttons.has(code);
      button.classList.toggle('in-sheet',mapped);
      if(mapped)buttons.set(code,button);
      else extras++;
    }
    extra.hidden=!extras;
    for(const [code,label] of headings){
      const button=buttons.get(code);
      const used=!!button?.classList.contains('phrase-used');
      const missing=current.missingTimes.includes(code),unexplained=current.missingPhrases.includes(code);
      label.classList.toggle('has-entry',used);
      label.classList.toggle('needs-time',missing);
      label.classList.toggle('needs-phrase',unexplained);
      const status=missing?'Falta tempo':unexplained?'Falta frase':used?'Registrado':'';
      label.title=[code,Val.descriptions[code]||legends[code],status,button?'Adicionar em '+current.label:''].filter(Boolean).join(' · ');
      if(button){
        label.tabIndex=0;
        label.setAttribute('role','button');
        label.setAttribute('aria-label',label.title);
        label.onclick=()=>button.click();
      }else{
        label.onclick=null;
        for(const attr of ['role','tabindex','aria-label'])label.removeAttribute(attr);
      }
    }
  }
  const pretty=eq=>window.vosComum.equipment(eq,'—');
  const time=n=>n==null?'':Val.format(n);
  const delay=r=>E.copyFields.stops.reduce((n,code)=>n+(r.minutes[code]||0),0);
  // Só rola quando a célula está fora da vista, e então traz a grade inteira de uma
  // vez, devagar: andar pelas linhas não puxa a tela a cada tecla.
  function reveal(node){
    const scroll=grid.closest('.sheet-scroll');
    if(typeof scroll?.scrollBy!=='function'){node.scrollIntoView?.({block:'nearest',inline:'nearest'});return;}
    const cell=node.getBoundingClientRect(),box=scroll.getBoundingClientRect(),behavior=calm?.matches?'instant':'smooth';
    if(getComputedStyle(node.parentElement).position!=='sticky'){
      const left=cell.left-box.left-(parseFloat(getComputedStyle(scroll).scrollPaddingLeft)||0),right=cell.right-box.right+2;
      if(scroll.scrollWidth>scroll.clientWidth&&(left<0||right>0))scroll.scrollBy({left:left<0?left:right,behavior});
    }
    const top=window.vosPeriodView?.top()??120,end=innerHeight-10-(window.vosEscrever?.height()||0);
    if(cell.top>=top&&cell.bottom<=end)return;
    window.vosPeriodView?.release();
    window.scrollBy({top:cell.top<top?Math.max(box.top-top,cell.bottom-end):Math.max(cell.bottom-end,Math.min(box.bottom-end,box.top-top)),behavior});
  }
  function select(index,field,fromPointer=false){
    if(index<0||index>5)return;
    if(index!==active){
      if(grid.contains(document.activeElement))document.activeElement.blur();
      hours.children[index].click();
    }
    const input=inputs.get(field);
    if(input){
      input.focus({preventScroll:true});input.select();
      // O ponteiro já alcançou a célula. Só o teclado precisa trazê-la para a vista.
      if(!fromPointer)reveal(input);
    }else{
      hours.children[index].focus({preventScroll:true});
    }
  }
  const craneList=el('datalist'),driverList=el('datalist');craneList.id='sheet-crane-list';driverList.id='sheet-driver-list';
  for(const eq of Val.equipmentOptions.filter(Boolean))craneList.append(new Option(pretty(eq),pretty(eq)));
  document.body.append(craneList,driverList);
  // gang-hours.js carrega depois deste arquivo: a lista de operadores é preenchida ao montar a grade.
  function fillDrivers(){if(!driverList.options.length)for(const name of window.gangHours?.drivers||[])driverList.append(new Option(name,name));}
  const optionsFor=code=>[...(code==='CRANE'?craneList:driverList).options].map(o=>o.value);
  // "sts1", "STS 01", "mhc5" → STS01 / MHC05. Vazio ou "—" tira o guindaste.
  function craneCode(text){
    const t=String(text).trim();
    if(!t||t==='—'||t==='-')return '';
    const m=/^(STS|MHC)\s*0*(\d{1,2})$/i.exec(t);
    const eq=m?m[1].toUpperCase()+String(m[2]).padStart(2,'0'):null;
    return eq&&Val.equipmentOptions.includes(eq)?eq:null;
  }
  function commitPicker(node,i,code){
    const slot={...window.vosEstado.context(),...window.vosEstado.schedule(),hour:i};
    if(code==='CRANE'){
      const eq=craneCode(node.value),current=Val.shownEquipment(Per.keyOf(slot),lastStates?.[i]);
      if(eq===null){
        node.value=pretty(current).replace('—','');
        Est.notify('Guindaste não reconhecido. Use '+Val.equipmentOptions.filter(Boolean).map(pretty).join(', ')+'.');return;
      }
      node.value=eq?pretty(eq):'';
      if(eq===current)return;
      if(i!==active)hours.children[i].click();
      const control=$('hour-equipment');
      control.value=eq;control.dispatchEvent(new Event('change'));
      node.value=control.value?pretty(control.value):'';
    }else{
      const name=node.value.trim().replace(/\s+/g,' ');
      node.value=name;
      if(name===Ter.driverAt(slot))return;
      if(name&&!optionsFor('DRIVER').includes(name))driverList.append(new Option(name,name));
      if(i!==active)hours.children[i].click();
      window.gangHours.setDriver(slot,name);
    }
  }
  // Foca o seletor (guindaste/operador) de uma hora, trocando de hora se preciso.
  function picker(index,code){
    if(index<0||index>5)return;
    if(index!==active){
      if(grid.contains(document.activeElement))document.activeElement.blur();
      hours.children[index].click();
    }
    const node=rows[index]?.get(code)?.querySelector('input');
    if(node){node.focus({preventScroll:true});node.select();reveal(node);}
  }
  // Setas andam pela grade como nas outras células. Alt+↓ (ou a setinha) abre a lista.
  function pickerKeys(node,i,code){
    node.addEventListener('keydown',event=>{
      if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey&&event.key.toLowerCase()==='d'){
        event.preventDefault();
        const above=i>0&&rows[i-1]?.get(code)?.querySelector('input')?.value;
        if(!above){Est.notify(i?'A hora de cima está vazia nesta coluna.':'Primeira hora do período · não há hora acima.');return;}
        node.value=above;commitPicker(node,i,code);node.select();
        return;
      }
      if(event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return;
      const {key,shiftKey}=event;
      if(key==='Escape'){node.value=node.dataset.before??node.value;node.select();return;}
      if(key==='ArrowUp'||key==='ArrowDown'||key==='Enter'){
        event.preventDefault();
        if(key==='Enter')commitPicker(node,i,code);
        picker(i+(key==='ArrowUp'||key==='Enter'&&shiftKey?-1:1),code);
        return;
      }
      if(key==='ArrowLeft'||key==='ArrowRight'){
        const left=key==='ArrowLeft',a=node.selectionStart,b=node.selectionEnd,n=node.value.length;
        const all=a===0&&b===n,edge=a==null||(left?a===0&&b===0:a===n&&b===n);
        if(!all&&!edge)return;
        if(left&&code==='CRANE')return;
        event.preventDefault();
        if(left)picker(i,'CRANE');else code==='CRANE'?picker(i,'DRIVER'):select(i,fields[0]);
      }
    });
  }
  function mount(panel){
    fillDrivers();
    schedule.after(panel);
    grid=panel.querySelector('.excel-blocks');
    const scroll=el('div','','sheet-scroll');
    grid.before(scroll);scroll.append(grid);
    // Keep both copy actions within reach when the sheet scrolls horizontally.
    const copyBar=el('div','','sheet-copy-bar');
    // Fora da tela a pedido do usuário; copiar continua por seleção de células e Ctrl+C.
    copyBar.hidden=true;
    copyBar.append(...grid.querySelectorAll('button[data-copy-block]'));
    scroll.before(copyBar);
    grid.classList.add('vos-sheet');
    grid.setAttribute('role','group');grid.setAttribute('aria-label','Dados por hora do período');
    const corner=el('strong','Período','sheet-band');
    grid.prepend(corner);
    // Keep a single set of editable inputs. Only its grid row changes.
    const columns=['HORA','REQ','CRANE','DRIVER',...E.copyFields.moves,'GUT',...E.copyFields.stops,'TOTAL','CHANGE'];
    const labelFor=field=>legends[field]||({HORA:'Hora',REQ:'Período',CRANE:'Guindaste',DRIVER:'Operador',GUT:'Auto',TOTAL:'Paradas',CHANGE:'Alteração'})[field];
    const req=el('select','','req-select');
    req.setAttribute('aria-label','Requisição do período');
    for(const value of ['NOT REQUESTED','REQUESTED'])req.append(new Option(value,value));
    req.onchange=()=>window.vosStatement.confirmRequest(req,req.value==='REQUESTED');
    grid.append(req);
    for(const [index,field] of columns.entries()){
      const label=el('div','','sheet-label');label.dataset.field=field;
      label.style.gridColumn=index+1;
      label.title=field==='TOTAL'?'Total de paradas: soma de CMO a OTH, como na coluna TOTAL do VOS no Excel. HCT e HLT ficam fora.':Val.descriptions[field]||labelFor(field);
      label.append(el('strong',field),el('span',labelFor(field)));
      label.lastChild.dataset.brief=brief[field]||labelFor(field);
      if(fields.includes(field))setupHeading(label,field);
      if(field==='REQ'){
        label.style.cursor='pointer';
        label.onclick=()=>{req.focus();try{req.showPicker?.();}catch{}};
      }
      if(field==='HORA'){
        label.title='Escolher período';
        label.lastChild.textContent='Período ▾';
        label.append(period);
      }
      grid.append(label);
      if(index>0&&index<4)continue;
      const total=el('div',index?'':'Total do período','sheet-sum');
      total.dataset.field=field;
      total.style.gridColumn=index?String(index+1):'1 / 5';
      if(index)totals.set(field,total);
      grid.append(total);
    }
    grid.append(hours,cursor);
    grid.style.setProperty('--hour-tracks','repeat(6,var(--row-height))');
    if(typeof ResizeObserver==='function')new ResizeObserver(()=>{const input=focused();if(input){cursor.classList.add('sem-deslize');follow(input);void cursor.offsetWidth;cursor.classList.remove('sem-deslize');}}).observe(grid);
    for(const [index,input] of [...grid.querySelectorAll('.excel-cells input')].entries()){
      const code=fields[index];
      inputs.set(code,input);
      input.dataset.field=code;
      const heading=grid.querySelector('.sheet-label[data-field="'+code+'"]');
      input.addEventListener('focus',()=>{heading.classList.add('editing');follow(input);});
      input.addEventListener('blur',()=>{heading.classList.remove('editing');setTimeout(release,0);});
      input.addEventListener('paste',event=>pasteBlock(event,code));
      input.addEventListener('keydown',event=>{
        if(gridKeys(event,input,code))return;
        if(event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return;
        const {key,shiftKey}=event;
        if(['ArrowUp','ArrowDown','Enter'].includes(key)){
          event.preventDefault();
          const target=active+(key==='ArrowUp'||key==='Enter'&&shiftKey?-1:1);
          if(target>=0&&target<6)select(target,code);else input.select();
        }else if(key==='Tab'){
          const next=fields[index+(shiftKey?-1:1)];
          if(next){event.preventDefault();select(active,next);}
        }else if(key==='ArrowLeft'||key==='ArrowRight'){
          // Como no Excel: anda de célula quando o texto está todo selecionado ou o cursor está na borda.
          const left=key==='ArrowLeft',a=input.selectionStart,b=input.selectionEnd,n=input.value.length;
          const all=a===0&&b===n,edge=a==null||(left?a===0&&b===0:a===n&&b===n);
          if(!all&&!edge)return;
          const next=fields[index+(left?-1:1)];
          if(next){event.preventDefault();select(active,next);}
          else if(left){event.preventDefault();picker(active,'DRIVER');}
        }
      });
    }
    // ---- Seleção (Shift+setas), apagar, Ctrl+D, Ctrl+C e colar bloco do Excel ----
    const keyFor=i=>Per.keyOf({...window.vosEstado.context(),...window.vosEstado.schedule(),hour:i});
    const notify=m=>Est.notify(m);

    const valueAt=(i,code)=>{const r=lastStates?.[i];if(!r)return '';const v=r.values[code]??(r.minutes[code]!=null?time(r.minutes[code]):'');return v==null?'':String(v);};
    // Uma linha por hora visível. A última linha de cada grade é o total.
    // O índice usa a ordem visual das colunas, inclusive os campos calculados.
    const quantity=new Set(['LOAD','DISCH','GBM','HCM','HLL']);
    let painted=[],drag=null,ignoreClick=false,edgeFrame=0;
    function table(){
      const lines=[],points=new Map();
      for(const sheet of panel.querySelectorAll('.vos-sheet,.period-matrix')){
        if(sheet.closest('.period-closed'))continue;
        const live=sheet===grid,base=lines.length;
        const hoursHere=live?hours.children:sheet.querySelectorAll('.period-hour');
        const req=sheet.querySelector(live?'.req-select':'.period-req');
        for(let i=0;i<6;i++){
          const cells=live?columns.map(k=>{
            if(k==='HORA')return hoursHere[i];
            if(k==='REQ')return req;
            return i===active&&inputs.has(k)?inputs.get(k).closest('label'):rows[i].get(k);
          }):Array.from(hoursHere[i].children);
          cells[1]=req;
          lines.push({sheet,live,i,cells});
        }
        const sums=Array.from(sheet.querySelectorAll(live?'.sheet-sum':':scope > strong'));
        lines.push({sheet,live,i:6,cells:[sums[0],null,null,null,...sums.slice(1)]});
        for(let row=base;row<lines.length;row++)lines[row].cells.forEach((cell,col)=>{
          if(cell&&!points.has(cell))points.set(cell,{row,col});
        });
      }
      return {lines,points};
    }
    function point(model,node,y){
      while(node&&node!==panel){
        const pos=model.points.get(node);
        if(pos){
          if(pos.col!==1||y==null)return pos;
          const box=node.getBoundingClientRect();
          return {row:pos.row+Math.max(0,Math.min(5,Math.floor(6*(y-box.top)/box.height))),col:1};
        }
        node=node.parentElement;
      }
    }
    function valueOf(line,col){
      const cell=line.cells[col],k=columns[col];
      if(!cell)return '';
      if(k==='REQ')return cell.value??cell.textContent;
      if(k==='HORA'&&line.i<6&&line.live)return cell.firstChild?.textContent.trim()||'';
      const input=cell.querySelector('input');
      if(input)return input.value||input.dataset.auto||'';
      const change=cell.querySelector('.change-set')||cell.closest('.change-set');
      if(change)return [...change.children].map(n=>n.textContent).join(' ');
      const text=cell.textContent.trim();
      return text==='—'||text==='+'?'':text;
    }
    function bounds(){
      return {r0:Math.min(range.row,range.toRow),r1:Math.max(range.row,range.toRow),
        c0:Math.min(range.col,range.toCol),c1:Math.max(range.col,range.toCol)};
    }
    function unpaint(){
      for(const cell of painted){
        cell.classList.remove('in-range','range-start');
        cell.style.removeProperty('--range-edge');
      }
      painted=[];
    }
    function clearRange(){
      if(drag?.moving){drag=null;ignoreClick=true;cancelAnimationFrame(edgeFrame);edgeFrame=0;}
      range=null;unpaint();rangeInfo.hidden=true;panel.classList.remove('selecting-cells');
    }
    function paintRange(){
      unpaint();
      const {r0,r1,c0,c1}=bounds(),output=[],seen=new Set();
      let sum=0,timed=0,minutes=0,n=0;
      for(let r=r0;r<=r1;r++){
        const line=range.lines[r];
        if(line.i===6&&r!==r0&&r!==r1)continue; // não contar subtotais intermediários
        const values=[];
        for(let c=c0;c<=c1;c++){
          const cell=line.cells[c];
          if(!cell||seen.has(cell)){values.push('');continue;}
          seen.add(cell);n++;
          const value=valueOf(line,c).replace(/[\r\n\t]+/g,' ');
          values.push(value);
          if(quantity.has(columns[c])&&/^\d+$/.test(value))sum+=Number(value);
          if(!['HORA','CHANGE','CRANE','DRIVER','REQ'].includes(columns[c])&&/^\d+:\d\d$/.test(value)){
            const [h,m]=value.split(':').map(Number);minutes+=h*60+m;timed++;
          }
          cell.classList.add('in-range');
          if(r===range.row&&c===range.col)cell.classList.add('range-start');
          const edge=[];
          if(c===c0)edge.push('2px 0');
          if(c===c1)edge.push('-2px 0');
          if(r===r0||line.i===0)edge.push('0 2px');
          if(r===r1||line.i===5&&range.lines[r+1]?.i===6&&r+1!==r1)edge.push('0 -2px');
          cell.style.setProperty('--range-edge',edge.map(x=>'inset '+x+' var(--range-color)').join(',')||'none');
          painted.push(cell);
        }
        output.push(values.join('\t'));
      }
      range.tsv=output.join('\r\n');
      panel.classList.add('selecting-cells');
      rangeInfo.replaceChildren(el('span',n+(n===1?' célula':' células')),el('strong','Soma: '+sum.toLocaleString('pt-BR')));
      if(timed)rangeInfo.append(el('strong','Tempo: '+time(minutes)));
      rangeInfo.append(el('small','Ctrl+C  Copiar   ·   Esc  Limpar seleção'));
      rangeInfo.hidden=false;
    }
    function extend(pos){
      if(!pos||range.toRow===pos.row&&range.toCol===pos.col)return;
      range.toRow=pos.row;range.toCol=pos.col;paintRange();
    }
    function start(model,pos){
      range={...model,...pos,toRow:pos.row,toCol:pos.col};paintRange();
    }
    function track(){
      edgeFrame=0;
      if(!drag?.moving)return;
      if(!drag.anchor.isConnected){clearRange();return;}
      const {x,y}=drag;
      const top=window.vosPeriodView?.top()||0,end=innerHeight-(window.vosEscrever?.height()||0);
      const scroller=drag.anchor.closest('.sheet-scroll,.period-preview');
      const box=scroller.getBoundingClientRect();
      const dx=x>box.right-12?12:x<box.left+12?-12:0;
      const dy=y>end-22?12:y<top+10?-12:0;
      const left=scroller.scrollLeft,scroll=window.scrollY;
      if(dx)scroller.scrollLeft+=dx;
      if(dy)window.scrollBy(0,dy);
      const py=Math.max(top+1,Math.min(end-1,y));
      const node=document.elementFromPoint(Math.max(box.left+2,Math.min(box.right-2,x)),py);
      extend(point(range,node,py));
      if(left!==scroller.scrollLeft||scroll!==window.scrollY)edgeFrame=requestAnimationFrame(track);
    }
    document.addEventListener('pointerdown',e=>{
      if(inMenu(e.target))return;
      ignoreClick=false;
      if(e.button!==0)return;
      if(range&&!e.shiftKey)clearRange();
      if(!e.isPrimary||e.pointerType==='touch'||e.target.closest('.excel-reset,select'))return;
      const anchor=e.target.closest('.sheet-value,.excel-cells label,.period-hour span,.sheet-sum,.period-matrix>strong,#phrase-hours button,.period-req');
      if(!anchor||!panel.contains(anchor)){if(range)clearRange();return;}
      drag={anchor,id:e.pointerId,x:e.clientX,y:e.clientY,initial:e.target};
      if(e.shiftKey){
        const model=range||table(),pos=point(model,e.target,e.clientY);
        const first=range||point(model,document.activeElement);
        if(first&&pos){
          e.preventDefault();ignoreClick=true;drag=null;
          if(!range)start(model,first);
          extend(pos);
        }
      }
    },true);
    panel.addEventListener('dragstart',e=>{if(drag)e.preventDefault();});
    document.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId)return;
      if(!(e.buttons&1)){finish(e);return;}
      if(!drag.moving){
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)return;
        const model=table(),first=point(model,drag.initial,drag.y);
        const next=point(model,document.elementFromPoint(e.clientX,e.clientY),e.clientY);
        if(!first||!next||first.row===next.row&&first.col===next.col)return;
        drag.moving=true;
        panel.setPointerCapture(e.pointerId);
        window.getSelection()?.removeAllRanges();
        if(document.activeElement?.tagName==='INPUT'&&document.activeElement.selectionStart!=null)document.activeElement.setSelectionRange?.(0,0);
        start(model,first);
      }
      drag.x=e.clientX;drag.y=e.clientY;
      if(!edgeFrame)track();
    },true);
    function finish(e){
      if(!drag||drag.id!==e.pointerId)return;
      if(drag.moving){ignoreClick=true;cancelAnimationFrame(edgeFrame);edgeFrame=0;}
      drag=null;
    }
    document.addEventListener('pointerup',finish,true);
    document.addEventListener('pointercancel',finish,true);
    panel.addEventListener('click',e=>{
      if(ignoreClick&&e.detail){ignoreClick=false;e.preventDefault();e.stopPropagation();}
    },true);
    document.addEventListener('copy',e=>{
      if(!e.clipboardData)return;
      if(!range){
        const field=document.activeElement;
        if(grid.contains(field)&&field.matches('.excel-cells input')&&field.selectionStart===field.selectionEnd){
          const v=field.value||field.dataset.auto;
          if(v){e.preventDefault();e.clipboardData.setData('text/plain',v);}
        }
        return;
      }
      e.preventDefault();e.clipboardData.setData('text/plain',range.tsv);
      rangeInfo.querySelector('small').textContent='Copiado   ·   Esc  Limpar seleção';
    });
    document.addEventListener('focusin',e=>{if(range&&!drag&&!grid.contains(e.target)&&!inMenu(e.target))clearRange();});
    window.addEventListener('vos-view',clearRange);
    window.addEventListener('blur',()=>{if(drag){clearRange();drag=null;}});
    const arrows={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
    document.addEventListener('keydown',e=>{
      if(e.isComposing||e.altKey||inMenu(e.target))return;
      if(e.key==='Escape'&&range){e.preventDefault();clearRange();return;}
      const delta=arrows[e.key];
      if(e.shiftKey&&delta&&!e.ctrlKey&&!e.metaKey&&(range||grid.contains(e.target))){
        if(!range){
          const model=table(),first=point(model,e.target);
          if(!first)return;
          start(model,first);
        }
        e.preventDefault();e.stopPropagation();
        const row=Math.max(0,Math.min(range.lines.length-1,range.toRow+delta[0]));
        const col=Math.max(0,Math.min(columns.length-1,range.toCol+delta[1]));
        extend({row,col});return;
      }
      if(!range)return;
      const ctrl=e.ctrlKey||e.metaKey;
      if(ctrl&&e.key.toLowerCase()==='c'||['Shift','Control','Meta'].includes(e.key))return;
      const repeat=ctrl&&e.key.toLowerCase()==='d';
      if(repeat||!ctrl&&['Delete','Backspace'].includes(e.key)){
        e.preventDefault();e.stopPropagation();
        const {r0,r1,c0,c1}=bounds(),lines=range.lines;
        if(lines.slice(r0,r1+1).some(l=>!l.live||l.i===6)||columns.slice(c0,c1+1).some(k=>!inputs.has(k))){
          notify('Para alterar valores, selecione apenas campos editáveis do período em edição.');return;
        }
        const codes=columns.slice(c0,c1+1),from=lines[r0].i,to=lines[r1].i;
        clearRange();
        if(!repeat)erase(from,to,codes);
        else if(from===to)notify('Selecione mais de uma hora para repetir.');
        else extras.down(from,to,codes);
        return;
      }
      clearRange();
    },true);
    function erase(from,to,codes){
      let n=0;
      for(let i=from;i<=to;i++)for(const code of codes)if(E.setCell(keyFor(i),code,''))n++;
      if(n)E.commitCells();
      notify(n+(n===1?' célula apagada':' células apagadas')+' · Ctrl+Z desfaz');
    }
    // Seleção vista pelo menu: linhas da grade em edição e se tudo nela pode ser alterado.
    function selection(){
      if(!range)return null;
      const {r0,r1,c0,c1}=bounds(),lines=range.lines.slice(r0,r1+1),codes=columns.slice(c0,c1+1);
      return {from:lines[0].i,to:lines.at(-1).i,codes,tsv:range.tsv,editable:lines.every(l=>l.live&&l.i<6)&&codes.every(k=>inputs.has(k))};
    }
    const inMenu=node=>!!node?.closest?.('.sheet-menu');
    extras=window.vosGrade.attach({grid,panel,cursor,hours,rows,inputs,fields,notify,keyFor,valueAt,select,erase,clearRange,
      active:()=>active,range:selection,pasteText:(text,code)=>pasteText(text,code)});
    function gridKeys(event,input,code){
      if(!event.isComposing&&extras.keys(event,input,code))return true;
      const {key,shiftKey}=event,ctrl=event.ctrlKey||event.metaKey;
      if(event.isComposing||event.altKey)return false;
      if(ctrl&&!shiftKey&&key.toLowerCase()==='d'){
        event.preventDefault();
        if(active>0){
          const v=valueAt(active-1,code);
          input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}));input.select();
          if(!v)notify('A hora de cima está vazia nesta coluna.');
        }else notify('Primeira hora do período · não há hora acima.');
        return true;
      }
      return false;
    }
    // Cola um bloco copiado do Excel (várias células) a partir da célula atual,
    // na mesma ordem de colunas do VOS (K:AE). Células vazias não apagam nada.
    function pasteBlock(event,code){
      const text=event.clipboardData?.getData('text/plain')||'';
      if(!/[\t\n]/.test(text.replace(/[\r\n]+$/,'')))return;
      event.preventDefault();
      pasteText(text,code);
    }
    function pasteText(text,code){
      if(!text.trim())return false;
      const cols=window.vosExcel.sheetColumns,start=cols.indexOf(code);
      const lines=text.replace(/\r/g,'').replace(/\n+$/,'').split('\n').map(l=>l.split('\t'));
      let ok=0,bad=[],over=0;
      lines.forEach((cells,i)=>{
        const hour=active+i;
        if(hour>5){if(cells.some(c=>c.trim()))over++;return;}
        cells.forEach((v,j)=>{
          const col=cols[start+j];v=v.trim();
          if(!v||!col||col==='GUT'||col==='_')return;
          if(window.vosExcel.setCell(keyFor(hour),col,v))ok++;else bad.push(col+' '+v);
        });
      });
      window.vosExcel.commitCells();
      notify(ok+(ok===1?' valor colado':' valores colados')+(bad.length?' · ignorados: '+bad.slice(0,4).join(', '):'')+(over?' · '+over+' linha(s) além da última hora':'')+' · Ctrl+Z desfaz');
      return true;
    }
    document.body.append(rangeInfo);
    window.addEventListener('vos-progress-updated',()=>{if(range)clearRange();});
    for(let i=0;i<6;i++){
      const cells=new Map();
      for(let j=2;j<columns.length;j++){
        const code=columns[j],cell=el('div','','sheet-value');
        cell.style.gridArea=(i+3)+' / '+(j+1);
        cell.dataset.field=code;cell.dataset.row=i;
        if(code==='CRANE'||code==='DRIVER'){
          // Clicou, digita (como as outras células). O navegador abre a lista a cada clique se o
          // campo estiver ligado a ela: por isso só liga ao digitar, no duplo clique ou no Alt+↓.
          const picker=el('input');picker.type='text';picker.autocomplete='off';picker.spellcheck=false;
          const link=()=>picker.setAttribute('list',code==='CRANE'?'sheet-crane-list':'sheet-driver-list'),unlink=()=>picker.removeAttribute('list');
          picker.addEventListener('pointerdown',unlink);picker.addEventListener('blur',unlink);
          picker.addEventListener('beforeinput',link);
          picker.addEventListener('keydown',event=>{if(event.altKey?event.key==='ArrowDown':event.key?.length===1&&!event.ctrlKey&&!event.metaKey)link();});
          picker.addEventListener('dblclick',()=>{link();picker.select();try{picker.showPicker?.();}catch{}});
          picker.placeholder='—';picker.maxLength=64;picker.dataset.picker=code;
          picker.addEventListener('focus',()=>{
            picker.dataset.before=picker.value;picker.select();
            // Entrou no operador ou no guindaste de outra hora: as Observações e o resto da tela vão junto.
            if(i!==active){hours.children[i].click();if(document.activeElement!==picker)picker.focus({preventScroll:true});picker.select();}
          });
          picker.addEventListener('change',()=>commitPicker(picker,i,code));
          // Escolher na lista grava na hora (o valor bate exatamente com uma opção).
          picker.addEventListener('input',()=>{if(optionsFor(code).includes(picker.value))commitPicker(picker,i,code);});
          pickerKeys(picker,i,code);cell.append(picker);
          if(code==='DRIVER'){
            // Repete o nome nas horas seguintes que já têm lançamento e estão sem operador.
            const fill=el('button','↓','repetir-operador');fill.type='button';fill.tabIndex=-1;fill.hidden=true;
            fill.onclick=()=>{
              const hours=JSON.parse(fill.dataset.hours||'[]'),slot={...window.vosEstado.context(),...window.vosEstado.schedule(),hour:i},name=Ter.driverAt(slot);
              if(!name||!hours.length)return;
              window.vosUndo?.flush();window.gangHours.setDriver(slot,name,hours);window.vosUndo?.flush();
              Est.notify(name+' em mais '+(hours.length===1?'1 hora':hours.length+' horas')+' · Ctrl+Z desfaz');
            };
            cell.append(fill);
          }
        }else if(code==='CHANGE'){
          const change=el('button');change.type='button';
          change.onclick=()=>{select(i);window.vosStatement.change();};
          cell.append(change);
        }else cell.onclick=e=>select(i,code,e.detail>0);
        cells.set(code,cell);grid.append(cell);
      }
      rows.push(cells);
    }
    const controls=el('div','','sheet-actions');
    $('summary-drawer').append(controls);
    controls.append(panel.querySelector('.excel-recalculate'));
    $('summary-drawer').append(el('span','Atalhos na grade · Setas andam  ·  Arraste ou Shift+setas para selecionar  ·  Ctrl+C copia o intervalo  ·  Ctrl+D repete de cima  ·  Puxe o canto da célula para repetir nas outras horas  ·  Botão direito abre o menu  ·  Ctrl+Home e Ctrl+End vão às pontas  ·  Ctrl+V cola do Excel  ·  Ctrl+Z desfaz  ·  Ctrl+Y refaz  ·  Ctrl+M metas  ·  Enter ↓  ·  Shift + Enter ↑  ·  Tab →  ·  Alt + ← → hora  ·  Alt + 1 a 5 terno  ·  Alt + P Bloco da operação  ·  Alt + T o que falta','sheet-hint'));
  }
  function sheetData(states,slot,requested){
    const summary={TOTAL:0};
    const lines=states.map((r,index)=>{
      const key=Per.keyOf({...slot,hour:index});
      const adjust=Ter.adjust(key);
      const mph=window.vosMph.calculate(r,adjust);
      const deficit=requested&&!mph.reason&&mph.value+1e-9<mph.target;
      const qty=delay(r);
      summary.TOTAL+=qty;
      const gut=window.vosStatement.gut({...slot,hour:index},r,adjust);
      summary.GUT=(summary.GUT||0)+gut;
      for(const [code,v] of [['LOAD',adjust.load2],['DISCH',adjust.disch2]])if(v)summary[code]=(summary[code]||0)+v;
      for(const code of fields){
        const value=r.values[code]??r.minutes[code];
        if(value!=null&&!r.mutedZeros.includes(code))summary[code]=(summary[code]||0)+value;
      }
      return {adjust,deficit,qty,gut};
    });
    return {lines,summary};
  }
  function changeTime(hour,minute){
    if(!Number.isFinite(minute))return 'sem hora';
    const m=(hour*60+minute)%1440;
    return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  }
  // De onde veio o número: N4, planilha, cálculo da frase ou digitado.
  let eventsRaw=null,events={};
  function sourceOf(key,code,value){
    if(value==null||value===''||!fields.includes(code))return '';
    const raw=localStorage.getItem('vos-n4-moves-v1')||'{}';
    if(raw!==eventsRaw){eventsRaw=raw;events=window.vosComum.read('vos-n4-moves-v1');}
    const kind=Val.originOf(key,code),list=events[key];
    if((code==='LOAD'||code==='DISCH')&&list?.length){
      const second=Ter.adjust(key).second,n=list.filter(e=>e.code===code&&(!second||e.eq!==second)).length;
      return Number(value)===n?'Do N4':kind==='excel'?'Veio da planilha · N4 tem '+n:'Digitado à mão · N4 tem '+n;
    }
    const spans=(window.vosFrota.prefs(Per.decode(key)?.id).extra?.[key]?.intervals||[]).filter(i=>i.code===code),at=Per.stamp(Per.decode(key));
    if(spans.length)return 'Registrado com horário · '+spans.map(i=>window.vosComum.clock(at+i.start*60000)+'–'+window.vosComum.clock(at+i.end*60000)).join(', ');
    return kind==='excel'?'Veio da planilha':kind==='manual'?'Digitado à mão':'Calculado da frase';
  }
  window.vosPeriodSheet={sheetData,select,changeTime,sourceOf};
  // Troca de linha sem nada pular: todas as linhas têm a mesma altura e os valores
  // ficam parados. Só a faixa da linha ativa e o contorno da célula deslizam, por
  // transform (interface.css). Trocar de terno, escala ou navio posiciona direto.
  let placed='';
  function place(context){
    const same=context===placed;placed=context;
    if(!same&&typeof requestAnimationFrame==='function'){
      grid.classList.add('sem-deslize');
      requestAnimationFrame(()=>requestAnimationFrame(()=>grid.classList.remove('sem-deslize')));
    }
    grid.style.setProperty('--active-index',String(active));
    grid.classList.toggle('linha-alternada',active%2===1);
  }
  // Contorno único da célula em edição: anda junto com o foco, como no Excel.
  const cursor=el('div','','sheet-cursor');cursor.setAttribute('aria-hidden','true');
  function follow(input){
    const cell=(input.closest('label')||input).getBoundingClientRect(),box=grid.getBoundingClientRect();
    if(!cell.width)return;
    const first=!cursor.classList.contains('visivel');
    if(first)cursor.classList.add('sem-deslize');
    cursor.style.setProperty('--x',(cell.left-box.left)+'px');
    cursor.style.setProperty('--w',cell.width+'px');
    if(first){void cursor.offsetWidth;cursor.classList.remove('sem-deslize');}
    cursor.classList.add('visivel');
  }
  const focused=()=>{const a=document.activeElement;return inputs.get(a?.dataset?.field)===a?a:null;};
  function release(){if(!focused())cursor.classList.remove('visivel');}
  function render(states){
    const panel=crew.querySelector('.excel-panel');
    if(!states||!panel)return;
    if(!grid)mount(panel);
    lastStates=states;

    active=window.vosEstado.schedule().hour;
    tick();
    period.value=String(window.vosEstado.schedule().shift);
    const current=states[active],ctx=window.vosEstado.context();
    const slot={...ctx,...window.vosEstado.schedule()};
    const requested=window.vosStatement.requested(slot,states.some(r=>r.hasData));
    grid.querySelector('.req-select').value=requested?'REQUESTED':'NOT REQUESTED';
    grid.classList.toggle('requested',requested);
    updateHeadings(current);
    place([ctx.id,ctx.gang,window.vosEstado.schedule().date,window.vosEstado.schedule().shift].join('|'));
    grid.style.setProperty('--active-row',String(active+3));
    remarkContext.textContent=ctx.gang+'° TERNO   /   '+current.label+'   /   '+pretty(current.equipment);
    const {lines,summary}=sheetData(states,slot,requested);
    for(const r of states){
      const selected=r.index===active;
      const {adjust,deficit,qty,gut}=lines[r.index],slotKey=Per.keyOf({...slot,hour:r.index});
      for(const [code,cell] of rows[r.index]){
        const data=fields.includes(code);
        if(code==='DRIVER'||code==='CHANGE'||code==='GUT'){
          cell.classList.toggle('is-active',selected);
          if(code==='DRIVER'){
            const picker=cell.firstChild,name=Ter.driverAt({...slot,hour:r.index});
            if(name&&!optionsFor('DRIVER').includes(name))driverList.append(new Option(name,name));
            if(document.activeElement!==picker)picker.value=name;picker.setAttribute('aria-label','Operador '+r.label);
            picker.title=name?name+' · '+r.label:'Digite o nome ou dê dois cliques para ver a lista · '+r.label;
            cell.classList.toggle('missing-driver',requested&&r.hasData&&!!r.equipment&&!name);
            picker.placeholder=requested&&r.hasData&&r.equipment&&!name?'Informar':'—';
            const fill=cell.lastChild,next=[];
            for(const o of name&&requested?states.slice(r.index+1):[]){
              if(Ter.driverAt({...slot,hour:o.index}))break;
              if(o.hasData&&o.equipment)next.push(o.index);
            }
            fill.hidden=!next.length;fill.dataset.hours=JSON.stringify(next);
            fill.title='Repetir '+name+' em '+next.map(n=>states[n].label).join(', ');fill.setAttribute('aria-label',fill.title);
          }else if(code==='CHANGE'){
            // Mostra o que houve e a hora; vazio fica só um "+" discreto.
            const b=cell.firstChild,kind=adjust.change;
            if(kind){
              const at=changeTime(parseInt(r.label,10),adjust.changeMinute);
              const name=document.createElement('b'),when=document.createElement('small');
              name.textContent=kind;when.textContent=at;b.replaceChildren(name,when);
              b.className='change-set change-'+kind.toLowerCase();
              b.title=kind+' às '+at+(kind==='TROCA'&&adjust.second?' · '+r.equipment+' → '+adjust.second:'')+' · clique para editar';
            }else{
              b.textContent='+';b.className='change-empty';
              b.title='Registrar TROCA, SAIU ou ENTROU de guindaste · '+r.label;
            }
            b.setAttribute('aria-label',b.title);
          }else cell.textContent=gut?time(gut):'';
          continue;
        }
        const value=r.values[code]??r.minutes[code];
        if(cell.hidden!==(selected&&data))cell.hidden=selected&&data;
        const missing=r.missingTimes.includes(code);
        if(selected&&data){
          const input=inputs.get(code);
          input.classList.toggle('below-target',deficit&&['LOAD','DISCH','GBM','HCM'].includes(code)&&value!=null);
          input.classList.toggle('sheet-missing',missing);
          input.toggleAttribute('data-zero-mudo',r.mutedZeros.includes(code));
          if(missing)input.title='Informe o tempo de '+code+' em minutos';
          continue;
        }
        cell.classList.toggle('is-active',selected);
        // A origem fica só no atributo, sem marca na tela; o zero aparece esmaecido.
        const origin=data&&value!=null?Val.originOf(slotKey,code):'';
        if((cell.dataset.origin||'')!==origin)cell.dataset.origin=origin;
        cell.toggleAttribute('data-zero',data?value===0:code==='TOTAL'&&r.hasData&&!qty);
        cell.classList.toggle('below-target',deficit&&['LOAD','DISCH','GBM','HCM'].includes(code)&&value!=null);
        cell.classList.toggle('is-issue',r.invalid.includes(code)||missing||r.missingPhrases.includes(code));
        const shown=code==='CRANE'?pretty(Val.shownEquipment(slotKey,r)):code==='TOTAL'?(r.hasData?time(qty):''):
          r.invalid.includes(code)||missing?'!':r.values[code]??time(r.minutes[code]);
        if(code==='CRANE'){
          const picker=cell.firstChild;
          if(document.activeElement!==picker)picker.value=shown==='—'?'':shown;
          picker.setAttribute('aria-label','Guindaste em '+r.label);
        }else{
          const visible=r.mutedZeros.includes(code)?'':String(shown);
          if(cell.textContent!==visible)cell.textContent=visible;
        }
        const help=missing?'Falta tempo':r.invalid.includes(code)?'Valor inválido':r.missingPhrases.includes(code)?'Falta frase':shown;
        const title=code==='CRANE'?'Alterar o guindaste só em '+r.label:
          r.label+' · '+(code==='TOTAL'?'Total de paradas':Val.descriptions[code]||code)+(help!==''?' · '+help:'')+(origin?' · '+sourceOf(slotKey,code,value):'');
        if(cell.title!==title)cell.title=title;
      }
    }
    for(const [code,cell] of totals){
      const n=requested?summary[code]:null;
      const shown=n==null?'—':code==='TOTAL'||code==='GUT'||states.some(r=>r.minutes[code]!=null)?time(n):n;
      if(cell.textContent!==String(shown))cell.textContent=shown;
    }
  }
  window.addEventListener('vos-progress-updated',e=>render(e.detail?.states));
})();
