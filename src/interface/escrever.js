// Chegar nas Observações sem rolar a tela. Na tabela, número vai para a célula e letra
// vai para o texto: o campo sobe para o rodapé da tela, já escrevendo. Esc volta para a
// mesma célula. Clicar na tabela nunca abre o campo. O botão na barra do topo liga e desliga:
// ligado, o campo fica no rodapé e mostra o texto de cada hora em que se clica.
(()=>{
  'use strict';
  const ta=document.getElementById('phrase-result'),box=ta?.closest('.phrase-editor'),panel=ta?.closest('.phrase-panel');
  if(!box||!panel||!window.vosPeriodSheet)return;
  const {tag:el,button:btn}=window.vosComum;
  // Guarda o lugar do campo na página enquanto ele está no rodapé.
  const hole=el('div','doca-vaga');hole.hidden=true;box.before(hole);
  const head=el('div','doca-topo'),where=el('strong'),close=btn('doca-fechar','Esc · voltar à tabela',()=>fixed?pin(false):shut(true));
  head.append(where,close);box.append(head);
  const KEY='vos-observacoes-fixas';
  const pill=btn('doca-botao','Observações',()=>pin(!fixed));pill.append(el('i','doca-chave'));
  pill.setAttribute('role','switch');pill.title='Ligado: o texto da hora fica sempre à vista no rodapé. Para só escrever, digite uma letra na tabela';
  pill.addEventListener('pointerdown',e=>e.preventDefault());
  document.querySelector('.deck-bar .deck-update')?.before(pill);
  let fixed=false,seen='',frame=0,docked=false,from=null,base='',timer=0;
  const pad=n=>String(n%24).padStart(2,'0');
  const hour=()=>{const s=window.vosEstado.schedule();return pad(s.shift+s.hour)+'×'+pad(s.shift+s.hour+1);};
  const shown=()=>document.body.dataset.view==='phrases'&&!!window.vosEstado.context?.()&&!panel.classList.contains('book-open');
  const ready=()=>shown()&&!document.querySelector('dialog[open]');
  const touch=()=>!!window.matchMedia?.('(pointer: coarse)').matches;
  const inView=(all=false)=>{
    const r=(docked?hole:box).getBoundingClientRect();
    return r.top>=(window.vosPeriodView?.top?.()??0)&&(all?r.bottom:r.top+44)<=innerHeight;
  };
  function place(){
    const r=panel.getBoundingClientRect(),css=getComputedStyle(panel);
    const left=r.left+(parseFloat(css.paddingLeft)||0),right=innerWidth-r.right+(parseFloat(css.paddingRight)||0);
    const root=document.documentElement.style;
    hole.style.height=box.offsetHeight+'px';
    root.setProperty('--doca-esq',left+'px');root.setProperty('--doca-dir',right+'px');root.setProperty('--doca-alt',box.offsetHeight+'px');
  }
  function label(){
    const c=window.vosEstado.context(),eq=(document.querySelector('.sheet-value[data-field=CRANE].is-active input')?.value||'').trim();
    where.textContent=['Observações',hour(),window.vosEstado.gangLabel?.(c.gang),eq].filter(Boolean).join(' · ');
  }
  // A linha em que se está escrevendo não pode ficar atrás do campo.
  function showRow(){
    const row=document.querySelector('#phrase-hours [aria-pressed=true]')?.getBoundingClientRect(),end=box.getBoundingClientRect().top-46;
    if(!row||row.bottom<=end)return;
    window.vosPeriodView?.release?.();
    window.scrollBy?.({top:row.bottom-end,behavior:'instant'});
  }
  function dock(){
    if(docked)return;
    hole.style.height=box.offsetHeight+'px';hole.hidden=false;docked=true;
    box.classList.add('doca');document.body.classList.add('com-doca');place();label();
  }
  // Ligado: o campo fica no rodapé até o lugar dele na página aparecer inteiro.
  function settle(){
    if(!fixed)return;
    const writing=document.activeElement===ta;
    if(!shown()||touch()&&writing||!(docked&&writing)&&inView(true))undock();
    else{dock();place();label();}
  }
  function later(){
    if(!fixed||frame)return;
    const run=()=>{frame=0;settle();};
    frame=typeof requestAnimationFrame==='function'?requestAnimationFrame(run):setTimeout(run,0);
  }
  function pin(on,save=true){
    fixed=on;pill.setAttribute('aria-checked',String(on));box.classList.toggle('fixa',on);
    close.textContent=on?'Desligar':'Esc · voltar à tabela';
    if(save)try{localStorage.setItem(KEY,on?'1':'0');}catch{}
    if(on){
      const row=document.querySelector('#phrase-hours [aria-pressed=true]')?.getBoundingClientRect();
      settle();if(docked&&row&&row.top<innerHeight)showRow();
    }
    else if(docked)shut(false);
  }
  function origin(){
    const n=document.activeElement,cell=n?.closest?.('.vos-sheet .excel-cells label,.vos-sheet .sheet-value');
    if(n===ta)return;
    from=cell?.querySelector('input')?.dataset.field||cell?.dataset.field||null;
  }
  function open(letter=''){
    if(!ready())return;
    origin();clearTimeout(timer);
    // No toque, o teclado do aparelho cobre o rodapé: vai até o campo, como antes.
    if(touch()&&(docked||!inView())){undock();ta.focus({preventScroll:true});box.scrollIntoView?.({block:'center'});return;}
    if(!inView())dock();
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
    const at=from;from=null;ta.blur();clearTimeout(timer);if(fixed)settle();else undock();
    if(!back)return;
    const {hour:h}=window.vosEstado.schedule();
    const picker=(at==='CRANE'||at==='DRIVER')&&document.querySelector('.sheet-value[data-row="'+h+'"][data-field="'+at+'"] input');
    if(picker){picker.focus({preventScroll:true});picker.select();}
    else window.vosPeriodSheet.select(h,at||'LOAD',true);
  }
  // Alt+seta troca de hora e devolve o foco ao campo: só fecha se o foco foi mesmo embora.
  ta.addEventListener('blur',()=>{clearTimeout(timer);tidy();if(fixed)later();else if(docked)timer=setTimeout(()=>{if(document.activeElement!==ta&&document.hasFocus())undock();},180);});
  ta.addEventListener('focus',()=>{
    clearTimeout(timer);base=ta.value;if(!docked)return;
    if(touch()){undock();box.scrollIntoView?.({block:'center'});}else label();
  });
  ta.addEventListener('input',()=>{if(docked){place();showRow();}});
  ta.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
    // Só devolve à célula quem veio da tabela.
    if(docked||from){e.preventDefault();e.stopPropagation();shut(true);}
  });
  head.addEventListener('pointerdown',e=>e.preventDefault());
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
  window.addEventListener('resize',()=>{if(docked)place();later();});
  window.addEventListener('scroll',later,{passive:true});
  for(const name of ['vos-progress-updated','vos-excel-edited'])window.addEventListener(name,()=>{
    if(docked)label();
    if(!fixed)return;
    settle();
    // Trocou de hora: um texto mais comprido não pode tapar a linha clicada.
    const s=window.vosEstado.schedule(),now=[s.date,s.shift,s.hour].join('|');
    if(now!==seen){seen=now;if(docked)showRow();}
  });
  window.addEventListener('vos-view',()=>{undock();later();});
  if(typeof ResizeObserver==='function'){const size=new ResizeObserver(()=>{if(docked)place();later();});size.observe(box);size.observe(panel);}
  if(typeof MutationObserver==='function')new MutationObserver(later).observe(panel,{attributes:true,attributeFilter:['class']});
  window.vosEscrever={open,docked:()=>docked,height:()=>docked?box.offsetHeight+54:0};
  let on=false;try{on=localStorage.getItem(KEY)==='1';}catch{}
  pin(on,false);
})();
