// VOS · Recursos da grade em edição: preencher em lote, puxador, menu do botão direito,
// saltos pelo teclado e coluna ativa. O sheet.js monta a grade e chama attach com o que é dele.
(()=>{
  'use strict';
  const {tag}=window.vosComum;
  function attach(g){
    const {grid,panel,cursor,hours,rows,inputs,fields,notify}=g,E=window.vosExcel,Val=window.vosValores;
    const plural=(n,um,varios)=>n+' '+(n===1?um:varios);
    // Valor que o site calculou (frases, N4): existe na tela, mas ninguém digitou.
    const calculated=(i,code)=>g.valueAt(i,code)!==''&&Val.overrides[g.keyFor(i)]?.[code]===undefined;

    // ---- Preencher em lote ----
    // source(i, campo) diz o valor de cada hora de destino. Valor vazio não apaga nada.
    function fill(targets,codes,source){
      let n=0,kept=0;
      for(const code of codes){
        if(!inputs.has(code))continue;
        for(const i of targets){
          const v=source(i,code);
          if(v===''||v===g.valueAt(i,code))continue;
          if(calculated(i,code)){kept++;continue;}
          if(E.setCell(g.keyFor(i),code,v))n++;
        }
      }
      if(n)E.commitCells();
      notify((n?plural(n,'célula preenchida','células preenchidas')+' · Ctrl+Z desfaz':'Nada para preencher.')+
        (kept?' · '+plural(kept,'valor calculado foi mantido','valores calculados foram mantidos'):''));
      return n;
    }
    const down=(from,to,codes)=>{
      const top=new Map(codes.map(c=>[c,g.valueAt(from,c)]));
      return fill(Array.from({length:Math.abs(to-from)},(_,k)=>from+(k+1)*Math.sign(to-from)),codes,(_,c)=>top.get(c));
    };

    // ---- Puxador no canto da célula ----
    const handle=tag('i','sheet-puxador');handle.title='Arraste para repetir o valor nas outras horas';
    cursor.append(handle);
    let pull=null;
    const mark=()=>rows.forEach((cells,i)=>cells.get(pull?.code)?.classList.toggle('vai-preencher',!!pull&&i!==pull.from&&i>=Math.min(pull.from,pull.to)&&i<=Math.max(pull.from,pull.to)));
    const stop=apply=>{
      if(!pull)return;
      const {from,to,code}=pull;pull.to=from;mark();pull=null;panel.classList.remove('puxando');
      if(apply&&to!==from)down(from,to,[code]);
    };
    handle.addEventListener('mousedown',e=>e.preventDefault()); // o foco continua na célula
    handle.addEventListener('pointerdown',e=>{
      const code=document.activeElement?.dataset?.field;
      if(e.button!==0||!inputs.has(code))return;
      e.preventDefault();e.stopPropagation();
      if(g.valueAt(g.active(),code)===''){notify('Digite um valor antes de arrastar.');return;}
      pull={code,from:g.active(),to:g.active()};panel.classList.add('puxando');handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove',e=>{
      if(!pull)return;
      const first=hours.children[0].getBoundingClientRect();
      pull.to=Math.max(0,Math.min(5,Math.floor((e.clientY-first.top)/first.height)));mark();
    });
    handle.addEventListener('pointerup',()=>stop(true));
    handle.addEventListener('pointercancel',()=>stop(false));
    document.addEventListener('keydown',e=>{if(pull&&e.key==='Escape'){e.preventDefault();e.stopPropagation();stop(false);}},true);

    // ---- Menu do botão direito ----
    const menu=tag('div','sheet-menu');menu.setAttribute('role','menu');menu.hidden=true;document.body.append(menu);
    let origin=null;
    function close(back=false){
      if(menu.hidden)return;
      menu.hidden=true;
      if(back&&origin?.isConnected)origin.focus({preventScroll:true});
    }
    function item(text,keys,run,off=false){
      const b=tag('button');b.type='button';b.setAttribute('role','menuitem');b.disabled=off;
      b.append(tag('span','',text),tag('kbd','',keys));
      b.onclick=()=>{close(true);run();};
      return b;
    }
    async function paste(code){
      let text;
      try{text=await navigator.clipboard.readText();}
      catch{notify('O navegador não deixou ler a cópia. Use Ctrl+V.');return;}
      if(!g.pasteText(text,code))notify('Nada para colar aqui.');
    }
    panel.addEventListener('contextmenu',e=>{
      const cell=e.target.closest('.vos-sheet .sheet-value,.vos-sheet .excel-cells label');
      const chosen=g.range(),inside=chosen&&e.target.closest('.in-range');
      const code=cell?.dataset.field||cell?.querySelector('input')?.dataset.field;
      if(!inside&&!inputs.has(code))return; // guindaste, operador e GUT ficam com o menu do navegador
      e.preventDefault();
      if(!inside){
        const row=cell.classList.contains('sheet-value')?Number(cell.dataset.row):g.active();
        g.clearRange();g.select(row,code,true);
      }
      origin=document.activeElement;
      const i=g.active(),live=!inside||chosen.editable,codes=inside?chosen.codes:[code];
      const from=inside?chosen.from:i,to=inside?chosen.to:i,undo=window.vosUndo?.size();
      const copy=inside?chosen.tsv:g.valueAt(i,code);
      menu.replaceChildren(
        item('Copiar','Ctrl+C',()=>navigator.clipboard.writeText(copy).then(()=>notify('Copiado.'),()=>notify('O navegador não deixou copiar. Use Ctrl+C.')),!copy.trim()),
        item('Colar','Ctrl+V',()=>paste(codes[0]),!live||inside&&from!==i),
        tag('hr'),
        inside?item('Repetir a primeira linha','Ctrl+D',()=>{g.clearRange();down(from,to,codes);},!live||from===to):
          item('Repetir a hora de cima','Ctrl+D',()=>fill([i],[code],()=>g.valueAt(i-1,code)),!i),
        item('Repetir até o fim da escala','',()=>{g.clearRange();down(from,5,codes);},!live||from===5||codes.every(c=>g.valueAt(from,c)==='')),
        item('Apagar','Delete',()=>{g.clearRange();g.erase(from,to,codes);},!live),
        tag('hr'),
        item('Desfazer','Ctrl+Z',()=>window.vosUndo.undo(),!undo?.undo),
        item('Refazer','Ctrl+Y',()=>window.vosUndo.redo(),!undo?.redo));
      menu.hidden=false;
      const box=menu.getBoundingClientRect(),at=e.clientX||e.clientY?{left:e.clientX,bottom:e.clientY}:origin.getBoundingClientRect();
      menu.style.left=Math.max(6,Math.min(at.left,innerWidth-box.width-6))+'px';
      menu.style.top=Math.max(6,Math.min(at.bottom,innerHeight-box.height-6))+'px';
      menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    });
    menu.addEventListener('keydown',e=>{
      const list=[...menu.querySelectorAll('button:not(:disabled)')],at=list.indexOf(document.activeElement);
      const to={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:-1}[e.key];
      if(to!==undefined){e.preventDefault();list.at(to%list.length).focus();}
      else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();close(true);}
      e.stopPropagation();
    });
    document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))close();},true);
    for(const ev of ['scroll','resize','blur'])window.addEventListener(ev,()=>close(),{passive:true});
    window.addEventListener('vos-view',()=>close());

    // ---- Saltos pelo teclado e edição ----
    function keys(event,input,code){
      const {key}=event,ctrl=event.ctrlKey||event.metaKey;
      if(event.shiftKey||event.altKey)return false;
      if(key==='F2'){const n=input.value.length;input.setSelectionRange(n,n);event.preventDefault();return true;}
      if(!ctrl)return false;
      const whole=input.selectionStart===0&&input.selectionEnd===input.value.length;
      const to={Home:[0,fields[0]],End:[5,fields.at(-1)],ArrowUp:[0,code],ArrowDown:[5,code],
        ...(whole?{ArrowLeft:[g.active(),fields[0]],ArrowRight:[g.active(),fields.at(-1)]}:{})}[key];
      if(!to)return false;
      event.preventDefault();g.select(...to);return true;
    }

    // ---- Coluna ativa ----
    function column(code){
      for(const cells of rows)for(const [k,cell] of cells)cell.classList.toggle('coluna-ativa',k===code);
    }
    return {fill,down,keys,column};
  }
  window.vosGrade={attach};
})();
