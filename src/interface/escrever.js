// Observações sempre à vista no rodapé, com o texto da hora em que se clica. Na tabela,
// número vai para a célula e letra vai para o texto. Esc volta para a mesma célula.
// Puxar a borda de cima aumenta o campo; dois cliques nela voltam ao tamanho padrão.
(()=>{
  'use strict';
  const ta=document.getElementById('phrase-result'),box=ta?.closest('.phrase-editor'),panel=ta?.closest('.phrase-panel');
  if(!box||!panel||!window.vosPeriodSheet)return;
  const {tag:el,button:btn}=window.vosComum;
  // Guarda o lugar do campo na página enquanto ele está no rodapé.
  const hole=el('div','doca-vaga');hole.hidden=true;box.before(hole);
  const head=el('div','doca-topo'),where=el('strong'),veio=el('small','doca-origem'),grip=el('div','doca-puxar'),normal=btn('doca-normal','Tamanho padrão',()=>stretch(0));
  grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','horizontal');grip.setAttribute('aria-label','Altura das observações');
  grip.title='Puxe para cima para aumentar. Dois cliques voltam ao tamanho padrão';
  head.append(where,veio,window.vosMph.brief,window.vosMph.goals,grip,normal);box.append(head);
  // tall: altura escolhida ao puxar; 0 é o tamanho padrão, que acompanha o texto.
  const KEY='ui.observacoes-altura',LOW=62;
  let tall=0,seen='',frame=0,docked=false,from=null,base='';
  const pad=n=>String(n%24).padStart(2,'0');
  const hour=()=>{const s=window.vosEstado.schedule();return pad(s.shift+s.hour)+'×'+pad(s.shift+s.hour+1);};
  const shown=()=>document.body.dataset.view==='phrases'&&!!window.vosEstado.context?.()&&!panel.classList.contains('book-open');
  const ready=()=>shown()&&!document.querySelector('dialog[open]:not(.nao-prende)');
  const touch=()=>!!window.matchMedia?.('(pointer: coarse)').matches;
  function place(){
    const r=panel.getBoundingClientRect(),css=getComputedStyle(panel);
    const left=r.left+(parseFloat(css.paddingLeft)||0),right=innerWidth-r.right+(parseFloat(css.paddingRight)||0);
    const root=document.documentElement.style;
    // A vaga cobre a faixa inteira: no fim da página nada fica escondido atrás dela.
    hole.style.height=box.offsetHeight+28+'px';
    root.setProperty('--doca-esq',left+'px');root.setProperty('--doca-dir',right+'px');root.setProperty('--doca-alt',box.offsetHeight+'px');
  }
  function label(){
    const c=window.vosEstado.context(),eq=(document.querySelector('.sheet-value[data-field=CRANE].is-active input')?.value||'').trim();
    // A bay atual entra assim que a análise da hora fica pronta (assistant.js).
    const now=document.querySelector('.pa-context strong')?.textContent||'',bay=eq&&now.startsWith(eq)&&/ · Bay (\d+)$/.exec(now)?.[1];
    where.textContent=['Observações',hour(),window.vosEstado.gangLabel?.(c.gang),eq,bay&&'Bay '+bay].filter(Boolean).join(' · ');
  }
  // Na célula, diz de onde veio o número que está nela.
  function origem(){
    const input=/** @type {HTMLInputElement} */(document.activeElement),code=input?.matches?.('.vos-sheet .excel-cells input')?input.dataset.field:'';
    const c=window.vosEstado.context?.(),text=code&&c?window.vosPeriodSheet.sourceOf(window.vosPeriodo.keyOf({...window.vosEstado.schedule(),id:c.id,gang:Number(c.gang)}),code,input.value):'';
    veio.textContent=text?code+' · '+text:'';
  }
  document.addEventListener('focusin',origem);
  // A linha em que se está escrevendo não pode ficar atrás do campo.
  function showRow(){
    const row=document.querySelector('#phrase-hours [aria-pressed=true]')?.getBoundingClientRect(),end=box.getBoundingClientRect().top-46;
    if(!row||row.bottom<=end)return;
    window.vosPeriodView?.release?.();
    window.scrollBy?.({top:row.bottom-end,behavior:'instant'});
  }
  function dock(){
    if(docked)return;
    hole.hidden=false;docked=true;
    box.classList.add('doca');document.body.classList.add('com-doca');place();label();
  }
  // No toque, o teclado do aparelho cobre o rodapé: enquanto escreve, o campo fica no lugar dele na página.
  function settle(){
    if(!shown()||touch()&&document.activeElement===ta)undock();
    else{dock();place();label();}
  }
  function later(){
    if(frame)return;
    const run=()=>{frame=0;settle();};
    frame=typeof requestAnimationFrame==='function'?requestAnimationFrame(run):setTimeout(run,0);
  }
  // Sempre sobra tela para a tabela, mesmo com a altura guardada em um monitor maior.
  const limit=()=>Math.max(LOW,Math.round(innerHeight*.6));
  function stretch(px,save=true){
    tall=px>LOW+6?Math.min(Math.round(px),limit()):0;
    fit();if(docked)place();
    if(!save)return;
    try{tall?localStorage.setItem(KEY,String(tall)):localStorage.removeItem(KEY);}catch{}
    if(docked)showRow();
  }
  function fit(){
    box.classList.toggle('esticada',!!tall);normal.hidden=!tall;
    document.documentElement.style.setProperty('--doca-campo',Math.min(tall,limit())+'px');
    for(const [k,v] of [['min',LOW],['max',limit()],['now',tall?Math.min(tall,limit()):ta.offsetHeight||LOW]])grip.setAttribute('aria-value'+k,String(v));
  }
  head.addEventListener('pointerdown',e=>{
    // Não tira o cursor da célula nem do texto.
    e.preventDefault();
    if(e.button||/** @type {Element} */(e.target).closest('button'))return;
    const y=e.clientY,h=ta.offsetHeight;let moved=false;
    head.setPointerCapture?.(e.pointerId);
    const move=m=>{if(!moved&&Math.abs(m.clientY-y)<4)return;moved=true;head.classList.add('puxando');stretch(h+y-m.clientY,false);};
    const end=()=>{head.removeEventListener('pointermove',move);head.classList.remove('puxando');if(moved)stretch(tall);};
    head.addEventListener('pointermove',move);head.addEventListener('lostpointercapture',end,{once:true});
  });
  head.addEventListener('dblclick',e=>{if(!/** @type {Element} */(e.target).closest('button'))stretch(tall?0:innerHeight*.4);});
  grip.addEventListener('keydown',e=>{
    const step={ArrowUp:32,ArrowDown:-32}[e.key];
    if(!step&&e.key!=='Home'||e.ctrlKey||e.altKey||e.metaKey)return;
    e.preventDefault();e.stopPropagation();stretch(step?ta.offsetHeight+step:0);
  });
  function origin(){
    const n=document.activeElement,cell=n?.closest?.('.vos-sheet .excel-cells label,.vos-sheet .sheet-value');
    if(n===ta)return;
    from=cell?.querySelector('input')?.dataset.field||cell?.dataset.field||null;
  }
  function open(letter=''){
    if(!ready())return;
    origin();
    if(touch()){undock();ta.focus({preventScroll:true});box.scrollIntoView?.({block:'center'});return;}
    dock();
    label();
    ta.focus({preventScroll:true});ta.setSelectionRange(ta.value.length,ta.value.length);
    base=ta.value;
    if(!letter){if(ta.value.trim()&&!ta.value.endsWith('\n'))insert('\n');base=ta.value.replace(/\n$/,'');}
    else{
      insert((ta.value&&!ta.value.endsWith('\n')?'\n':'')+letter);
      // O texto antigo pode ter sido reorganizado nesse momento: a base é o que ficou antes da letra.
      if(ta.value.endsWith(letter))base=ta.value.slice(0,-letter.length).replace(/\n$/,'');
    }
    if(docked)showRow();
  }
  function insert(text){
    if(document.execCommand?.('insertText',false,text))return;
    ta.setRangeText(text,ta.selectionStart,ta.selectionEnd,'end');ta.dispatchEvent(new Event('input',{bubbles:true}));
  }
  // Letra tocada sem querer não fica no texto do Excel.
  function tidy(){
    const rest=ta.value.startsWith(base)?ta.value.slice(base.length):null;
    if(rest&&/^\n?\p{L}{0,3}\n?$/u.test(rest)){
      ta.value=base;ta.dispatchEvent(new Event('input',{bubbles:true}));
    }else if(ta.value.endsWith('\n')){
      ta.value=ta.value.trimEnd();ta.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }
  function undock(){
    if(!docked)return;
    docked=false;box.classList.remove('doca');document.body.classList.remove('com-doca');hole.hidden=true;
  }
  function shut(back){
    const at=from;from=null;ta.blur();settle();
    if(!back)return;
    const {hour:h}=window.vosEstado.schedule();
    const picker=(at==='CRANE'||at==='DRIVER')&&document.querySelector('.sheet-value[data-row="'+h+'"][data-field="'+at+'"] input');
    if(picker){picker.focus({preventScroll:true});picker.select();}
    else window.vosPeriodSheet.select(h,at||'LOAD',true);
  }
  ta.addEventListener('blur',()=>{tidy();later();});
  ta.addEventListener('focus',()=>{
    base=ta.value;if(!docked)return;
    if(touch()){undock();box.scrollIntoView?.({block:'center'});}else label();
  });
  ta.addEventListener('input',()=>{if(docked){place();showRow();}});
  ta.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
    // Só devolve à célula quem veio da tabela.
    if(docked||from){e.preventDefault();e.stopPropagation();shut(true);}
  });
  // "1h05": letra no meio de um tempo é do tempo.
  const inCell=n=>n.matches?.('.vos-sheet .excel-cells input')&&(!n.value||n.selectionStart===0&&n.selectionEnd===n.value.length);
  document.addEventListener('beforeinput',e=>{
    if(e.defaultPrevented||e.isComposing||e.inputType!=='insertText'||!/^\p{L}/u.test(e.data||'')||!ready()||!inCell(e.target))return;
    e.preventDefault();open(e.data);
  });
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.repeat||!/^\p{L}$/u.test(e.key)||!ready())return;
    const n=e.target;
    if(n.matches?.('.vos-sheet .excel-cells input')){
      if(!inCell(n))return;
    }else if(n!==document.body&&!n.closest?.('#phrase-hours,.period-hour'))return;
    e.preventDefault();open(e.key);
  });
  window.addEventListener('resize',()=>{fit();if(docked)place();later();});
  for(const name of ['vos-progress-updated','vos-excel-edited'])window.addEventListener(name,()=>{
    settle();origem();
    // Trocou de hora: um texto mais comprido não pode tapar a linha clicada.
    const s=window.vosEstado.schedule(),now=[s.date,s.shift,s.hour].join('|');
    if(now!==seen){seen=now;if(docked)showRow();}
  });
  window.addEventListener('vos-view',()=>{undock();later();});
  if(typeof ResizeObserver==='function'){const size=new ResizeObserver(()=>{if(docked)place();later();});size.observe(box);size.observe(panel);}
  if(typeof MutationObserver==='function')new MutationObserver(later).observe(panel,{attributes:true,attributeFilter:['class']});
  window.vosEscrever={open,docked:()=>docked,height:()=>docked?box.offsetHeight+54:0};
  let saved=0;try{saved=Number(localStorage.getItem(KEY))||0;localStorage.removeItem('vos-observacoes-fixas');}catch{}
  tall=saved>LOW?saved:0;fit();settle();
})();
