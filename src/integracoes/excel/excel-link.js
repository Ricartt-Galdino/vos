(()=>{
  'use strict';
  const Fro=window.vosFrota,Est=window.vosEstado;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Nav=window.vosNavio,Reg=window.vosRegistros;
  const A=window.vosAnalysis,X=window.vosExport,S=window.vosSync,P=window.vosAssistant;
  const {el,btn}=window.vosComum,$=s=>document.querySelector(s);
  const byId=id=>Fro.fleet().find(s=>s.id===id);
  // O navio que está na tela. Em Conferir VOS pode não ser o do lançamento.
  const current=()=>window.vosDeck.shown();
  const {clock}=window.vosComum;
  const localTime=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  const clean=s=>s.replace(/[\\/:*?"<>|]/g,'-');
  const mime='application/vnd.ms-excel.sheet.macroEnabled.12';
  const types=[{description:'Planilha VOS',accept:{[mime]:['.xlsm']}}];
  const revision=()=>crypto.randomUUID();
  const norm=window.vosComum.compact;
  const links=new Map(),errors=new Map();
  let dbPromise,busy=false,pendingChoice;
  // No handles or workbook bytes are sent to a server. Keep the latest pre-save
  // image separately so replacing the working copy can't invalidate it.
  function db(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('vos-local-workbooks',1);
      req.onupgradeneeded=()=>{for(const table of ['links','backups'])req.result.createObjectStore(table);};
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return dbPromise;
  }
  async function store(table,action){
    const database=await db();
    return new Promise((resolve,reject)=>{
      const tx=database.transaction(table,'readwrite');
      tx.onabort=()=>reject(tx.error||Error('Falha ao atualizar a planilha vinculada.'));
      const req=action(tx.objectStore(table));
      tx.oncomplete=()=>resolve(req.result);
    });
  }
  const read=id=>store('links',s=>s.get(id));
  async function remember(link){
    const next={...link,revision:revision()};
    await store('links',s=>s.put(next,link.id));
    links.set(link.id,next);errors.delete(link.id);paint();
    channel?.postMessage(link.id);
    return next;
  }
  async function restore(id){
    if(!id||!window.indexedDB)return;
    try{
      const record=await read(id);
      if(record)links.set(id,record);else links.delete(id);
      paint();
    }catch{errors.set(id,'Não foi possível abrir os vínculos locais.');paint();}
  }
  const channel=window.BroadcastChannel?new BroadcastChannel('vos-excel-links'):null;
  if(channel)channel.onmessage=e=>restore(e.data);
  function download(blob,name){
    const a=el('a');a.href=URL.createObjectURL(blob);a.download=name;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  function n4Info(id){
    let last=0;
    const events=JSON.parse(localStorage.getItem('vos-n4-moves-v1')||'{}');
    for(const [k,list] of Object.entries(events))if(Per.decode(k)?.id===id)
      for(const event of list)if(event.t>last)last=event.t;
    return last;
  }
  function status(ship,link){
    if(errors.has(ship.id))return errors.get(ship.id);
    if(!link)return 'Planilha VOS';
    if(!link.signature)return link.handle?'Arquivo vinculado · ainda não salvo':'Guardada neste navegador · ainda não baixada';
    const pending=S.snapshot(ship,link).signature!==link.signature;
    if(pending)return 'Alterações pendentes';
    const n=Object.keys(link.kept).length;
    if(n)return n+(n===1?' campo com o valor do Excel':' campos com o valor do Excel');
    if(link.left?.length)return link.left.length+(link.left.length===1?' ponto ficou de fora':' pontos ficaram de fora');
    return (link.handle?'Excel salvo às ':'Baixada às ')+localTime(link.saved);
  }
  // Resumo do botão em Lançamentos: planilha em uso e se falta salvar.
  function brief(ship,link){
    if(errors.has(ship.id))return ['conferir',true];
    const n=S.pending(S.snapshot(ship,link),link);
    if(n)return [n+(n===1?' alteração':' alterações')+' para salvar',true];
    if(!link.signature)return ['sem alterações',false];
    const kept=Object.keys(link.kept).length;
    if(kept)return [kept+(kept===1?' campo com o valor do Excel':' campos com o valor do Excel'),false];
    if(link.left?.length)return [link.left.length+(link.left.length===1?' ponto ficou de fora':' pontos ficaram de fora'),true];
    return [(link.handle?'salvo ':'baixada ')+localTime(link.saved),false];
  }
  const manageButton=btn('Planilha VOS',()=>manage(current()),'xl-link');
  const saveButton=btn('Salvar no Excel',()=>save(current()),'xl-write');
  const turnoverButton=btn('Passar turno',()=>window.vosBloco.passagem(current()),'xl-turnover');
  const n4=$('.deck-update');
  // Na faixa do navio, que fica presa no topo: a planilha em uso está sempre à vista.
  const slot=el('div','','xl-slot');slot.append(manageButton);n4.before(slot);
  n4.after(saveButton);window.vosDeck.menu.append(turnoverButton);
  manageButton.setAttribute('aria-haspopup','dialog');
  saveButton.setAttribute('aria-keyshortcuts','Control+s');
  function paint(){
    const ship=byId(current());
    if(!ship)return;
    const link=links.get(ship.id);
    let pending=false;
    try{
      const time=n4Info(ship.id);
      n4.textContent='Atualizar N4'+(time?' · '+clock(time):'');
      n4.title=time?'Último movimento importado · '+Per.dateLabel(time)+' '+clock(time):'Selecione ou arraste o MoveEvent';
      if(busy)manageButton.textContent='Processando…';
      else if(!link)manageButton.textContent=errors.get(ship.id)||'Sem planilha';
      else{
        const [text,wait]=brief(ship,link);pending=wait;
        manageButton.replaceChildren(el('span',link.name,'xl-name'),el('span',' · '+text));
      }
    }catch{manageButton.textContent='Conferir dados locais';pending=!!link;}
    manageButton.classList.toggle('linked',!!link);
    manageButton.title=link?link.name+' · '+manageButton.lastChild.textContent.replace(/^ · /,'')+' · Trocar ou baixar':'Baixar o VOS ou abrir uma planilha';
    manageButton.classList.toggle('pending',pending);
    saveButton.hidden=false;saveButton.disabled=busy;
    saveButton.textContent=link?.handle?'Salvar no Excel':'Baixar VOS';
    saveButton.title='Ctrl+S';manageButton.disabled=turnoverButton.disabled=busy;
  }
  let timer;
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(paint,260);};
  for(const event of ['vos-progress-updated','vos-rates-updated','vos-records-synced','vos-fleet-updated','vos-equipment-updated','storage'])window.addEventListener(event,schedule);
  for(const event of ['vos-context','vos-analysis-ship'])window.addEventListener(event,()=>{schedule();if(!links.has(current()))restore(current());});
  window.addEventListener('vos-view',e=>{if(e.detail==='phrases'||e.detail==='analysis'){restore(current());schedule();}});
  window.addEventListener('vos-ship-removed',async e=>{
    const id=e.detail.id;
    if(!window.indexedDB||JSON.parse(localStorage.getItem('vos-auto-ships-v1')||'{}').archive?.some(s=>s.id===id))return;
    try{await store('links',s=>s.delete(id));await store('backups',s=>s.delete(id));links.delete(id);}catch{}
  });
  const box=el('dialog','','xl-work'),body=el('div','','xl-body'),footer=el('div','','xl-actions');
  const title=el('h2'),sub=el('small'),head=el('div','','xl-head'),caption=el('div'),msg=el('div','','xl-msg');
  const close=btn('×',()=>box.close());
  close.setAttribute('aria-label','Fechar');msg.setAttribute('role','status');
  title.id='xl-work-title';box.setAttribute('aria-labelledby',title.id);
  caption.append(title,sub);head.append(caption,close);box.append(head,body,msg,footer);document.body.append(box);
  let page=0;
  function show(ship,text){
    page++;title.textContent=text;sub.textContent=[ship.name,ship.vos?.voyage].filter(Boolean).join(' · ');
    body.replaceChildren();footer.replaceChildren();msg.textContent='';
    if(!box.open)box.showModal();body.scrollTop=0;
    return page;
  }
  box.addEventListener('close',()=>{if(box.open)return;page++;pendingChoice?.(null);pendingChoice=null;body.replaceChildren();footer.replaceChildren();});
  const primary=(text,fn)=>btn(text,fn,'xl-primary');
  function warn(message){if(box.open)msg.textContent=message;else Est.notify(message);}
  function problem(e){
    if(e.name==='QuotaExceededError')return 'Sem espaço para a cópia de segurança. Libere espaço antes de salvar.';
    if(['NotAllowedError','SecurityError'].includes(e.name))return 'O navegador não liberou o acesso ao arquivo.';
    if(e.name==='NotFoundError')return 'A planilha não está mais onde estava. Ela pode ter sido movida, renomeada ou apagada.';
    if(['NoModificationAllowedError','NotReadableError','InvalidStateError','AbortError'].includes(e.name))
      return 'A planilha está aberta no Excel. Feche e tente novamente.';
    return e.message||'Não foi possível salvar neste navegador.';
  }
  function pickFile(){
    return showOpenFilePicker({types:[{description:'Planilha VOS',accept:{[mime]:['.xlsm'],'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]});
  }
  // Abrir uma planilha: o navio abre na hora e ela passa a ser a planilha dele.
  async function continueShip(targetId){
    try{
      if(!window.showOpenFilePicker)return window.vosImport.pick(targetId);
      const [handle]=await pickFile();
      await window.vosImport.openFile(await handle.getFile(),handle,targetId);
    }catch(e){
      // Sem acesso direto ao arquivo, abre do mesmo jeito e grava por cópia.
      if(e.name!=='AbortError')window.vosSafety.showToast(problem(e),{level:'error',actions:[['Abrir sem gravação direta',()=>window.vosImport.pick(targetId)]]});
    }
  }
  const ready=link=>link.handle?'Ctrl+S salva em '+link.name+'.':'Baixar VOS gera a versão atualizada.';
  // Depois da abertura a planilha fica guardada sozinha. Devolve {text, undo, keep} para o
  // aviso: "keep" volta para a planilha que o navio usava antes.
  async function offer(ship,file,handle,starts){
    if(!window.indexedDB)return null;
    if(starts.some(s=>s.date!==starts[0].date||s.shift!==starts[0].shift))
      return {text:'Os ternos começam em períodos diferentes nesta planilha. Baixar VOS gera uma nova.'};
    // Dois navios abertos em seguida: o segundo espera o primeiro terminar de guardar.
    while(busy)await new Promise(done=>setTimeout(done,60));
    const start=starts[0];
    try{
      const previous=await read(ship.id);
      const entry=previous&&await sameEntry(previous.handle,handle);
      if(entry&&previous.date===start.date&&previous.shift===start.shift)return {text:ready(previous)};
      const link=await keep(ship,file,handle,start,previous),back=()=>undo(link,previous);
      const other=previous&&!entry&&previous.name!==link.name;
      return {text:ready(link),undo:back,keep:other?{name:'Continuar em '+previous.name,run:back}:null};
    }catch(e){
      return {text:'Planilha não guardada: '+(['NotReadableError','NotFoundError'].includes(e.name)?'o arquivo mudou durante a leitura. Abra a versão atual.':problem(e))};
    }
  }
  // O navegador pode não responder à comparação. Sem resposta, trata como outro arquivo.
  function sameEntry(a,b){
    if(!a||!b)return false;
    return Promise.race([a.isSameEntry(b),new Promise(done=>setTimeout(done,2000,false))]).catch(()=>false);
  }
  async function keep(ship,file,handle,start,previous){
    busy=true;paint();
    try{
      if(file.size>40*1024*1024)throw Error('O arquivo excede o limite de 40 MB.');
      const source=new File([await file.arrayBuffer()],file.name,{type:mime});
      const book=await X.inspect(source),vessel=byId(ship.id);
      if(!vessel)throw Error('O navio não está mais na operação.');
      if(book.fresh)throw Error('ela está em branco. Baixar VOS gera uma para este navio.');
      const link=S.begin(vessel,book,start.date,start.shift);
      link.localKeys=Object.keys(link.site);
      if(handle&&!await matchesFile(handle,source))throw Error('O arquivo mudou durante a leitura. Abra a versão atual.');
      if((await read(ship.id))?.revision!==previous?.revision)throw Error('O vínculo mudou em outra aba.');
      return await remember({...link,origin:file.name,name:handle?.name||file.name,handle:handle||null,source:handle?null:source});
    }finally{busy=false;paint();}
  }
  // Volta ao vínculo anterior, sem mexer nos horários abertos.
  async function undo(link,previous){
    try{
      if(busy||(await read(link.id))?.revision!==link.revision)return 'A planilha já foi salva ou trocada.';
      if(previous)await remember(previous);
      else await forget(link.id);
      return previous?'Voltou para '+previous.name+'.':'Planilha não guardada.';
    }catch(e){return problem(e);}
  }
  async function forget(id){
    await store('links',s=>s.delete(id));links.delete(id);errors.delete(id);channel?.postMessage(id);paint();
  }
  // Base VOS 4.6 embutida (vos-base.js), carregada só quando o navio ainda não tem planilha.
  let baseLoading;
  async function embeddedBase(){
    if(!window.vosBaseXlsm)await (baseLoading||=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='src/integracoes/excel/vos-base.js';
      script.onload=()=>window.vosBaseXlsm?resolve():reject(Error('Base VOS indisponível.'));
      script.onerror=()=>{baseLoading=null;script.remove();reject(Error('Não foi possível carregar a base VOS embutida.'));};
      document.head.append(script);
    }));
    const base=window.vosBaseXlsm;
    return new File([Uint8Array.from(atob(base.data),c=>c.charCodeAt(0))],base.name,{type:mime});
  }
  // 1º período da planilha nova: o primeiro trabalhado por algum terno. Se uma hora com data
  // errada estica o navio além dos 16 períodos, vale o começo que cobre mais horas.
  function firstShift(ship,rows){
    const active=rows.filter(r=>Nav.requested(r,true,ship)),list=active.length?active:rows,span=96*3600000;
    let best=null;
    for(const t of new Set(list.map(r=>Per.stamp({...r,hour:0})))){
      const n=list.filter(r=>r.time>=t&&r.time<t+span).length;
      if(!best||n>best.n)best={t,n};
    }
    const {date,shift}=list.find(r=>Per.stamp({...r,hour:0})===best.t);
    return {date,shift};
  }
  const fileName=ship=>clean('VOS - '+ship.name+(ship.vos?.voyage?' - '+ship.vos.voyage:'')+'.xlsm');
  // Planilha que veio com o nome da base sai com o nome do navio.
  const named=(link,ship)=>/\bbase\b/i.test(link.name)&&ship.name!==Nav.noName?fileName(ship):link.name;
  async function bytesOf(file){
    if(file.size>40*1024*1024)throw Error('O arquivo excede o limite de 40 MB.');
    return new Uint8Array(await file.arrayBuffer());
  }
  // Navio sem planilha: preenche a base 4.6 e guarda. O navegador só pergunta onde salvar.
  // Com "loose" sai uma cópia avulsa, sem virar a planilha do navio.
  async function generate(ship,loose=false){
    const rows=Reg.records(ship);
    if(!rows.length){Est.notify('Ainda não há lançamentos para baixar.');return;}
    // A janela de salvar vem primeiro: o navegador só abre logo depois do clique.
    const dest=!loose&&window.showSaveFilePicker&&window.indexedDB?await showSaveFilePicker({suggestedName:fileName(ship),types}):null;
    if(dest&&!/\.xlsm$/i.test(dest.name))throw Error('Salve com o final .xlsm.');
    const base=await embeddedBase(),input=await bytesOf(base),book=await X.inspect(base),{date,shift}=firstShift(ship,rows);
    const link=S.begin(ship,book,date,shift),model=S.snapshot(ship,link),diff=S.merge(ship,book,link,model);
    const {output,next}=await S.build({input,book,diff,model},link,{});
    const name=dest?.name||fileName(ship),file=new File([output],name,{type:mime});
    if(dest)await S.write(dest,await bytesOf(await dest.getFile()),output,()=>{});else download(file,name);
    if(!loose&&window.indexedDB){
      await remember({...next,saved:Date.now(),left:diff.left,origin:base.name,name,handle:dest,source:dest?null:file});
      // Mantém os 16 períodos do site iguais aos da planilha nova.
      const begin=Per.stamp({date,shift,hour:0}),fresh=byId(ship.id);
      if(fresh&&fresh.vos?.start!==begin)window.vosEstado.updateShip(fresh.id,{vos:{...fresh.vos,start:begin}});
      if(dest&&!diff.left.length)window.vosLaunch.written(model.rows);
    }
    tell(ship,dest?'Salvo em '+name:'VOS baixado · '+name,diff.left);
    return true;
  }
  // Uma linha com o resultado. O que não coube na planilha é avisado, sem travar a gravação.
  function tell(ship,text,left=[]){
    if(!left.length)return Est.notify(ship.name+' · '+text);
    window.vosSafety.showToast(ship.name+' · '+text+'. '+(left.length===1?'1 ponto ficou':left.length+' pontos ficaram')+' de fora.',{actions:[['Ver o que ficou',()=>leftOut(ship,left)]]});
  }
  function leftOut(ship,left){
    show(ship,'Ficou fora da planilha');
    const list=el('div','','xl-lines');for(const text of left.slice(0,60))list.append(el('div',text));
    if(left.length>60)list.append(el('div','E mais '+(left.length-60)+'.'));
    body.append(el('p','O resto foi gravado. Corrija no site e salve de novo para incluir.'),list);
    footer.append(primary('Entendi',()=>box.close()));
  }
  async function matchesFile(handle,file){
    const bytes=new Uint8Array(await file.arrayBuffer()),actual=new Uint8Array(await (await handle.getFile()).arrayBuffer());
    return bytes.length===actual.length&&bytes.every((b,i)=>b===actual[i]);
  }
  // Com o programa local aberto, o Explorador abre na pasta com o arquivo selecionado.
  // Sem ele, a janela de arquivos do navegador abre na mesma pasta; nada do que for escolhido nela é usado.
  async function openPlace(link){
    try{
      if(await link.handle.requestPermission({mode:'read'})!=='granted')throw Error('O navegador não liberou o acesso a este arquivo.');
      const file=await link.handle.getFile();
      if(['file:','http:'].includes(location.protocol)){
        msg.textContent='Procurando a pasta…';
        const done=await fetch(location.protocol==='file:'?'http://127.0.0.1:4173/local':'./local',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({name:file.name,size:file.size,time:file.lastModified})}).then(r=>r.ok,()=>false);
        msg.textContent='';
        if(done)return;
      }
      await showOpenFilePicker({startIn:link.handle});
    }catch(e){
      msg.textContent='';
      if(e.name!=='AbortError')warn(e.name==='NotFoundError'?'O arquivo não está mais na pasta em que foi salvo.':e.name==='SecurityError'?'Não achei a pasta deste arquivo. Clique de novo para tentar.':problem(e));
    }
  }
  function manage(id){
    const ship=byId(id);if(!ship||busy)return;
    const token=show(ship,'Planilha do navio'),link=links.get(id);
    const choices=el('div','','xl-choices'),choice=(name,desc,run)=>{
      const b=btn('',()=>{box.close();run();});b.append(el('strong',name),el('small',desc));choices.append(b);
    };
    choice('Abrir outra planilha','Continua um VOS já preenchido. Os horários que faltam no site entram sozinhos.',()=>continueShip(id));
    choice('Gerar planilha nova','VOS 4.6 preenchido com tudo o que está no site.',()=>run(ship,()=>generate(ship)));
    if(link){
      const info=el('div','','xl-file');
      info.append(el('strong',link.name),el('small',status(ship,link)),
        el('small','1º período · '+link.date.split('-').reverse().join('/')+' às '+String(link.shift).padStart(2,'0')+'h'));
      if(link.handle)info.append(btn('Abrir local do arquivo',()=>openPlace(link),'xl-place'));
      body.append(info);
      if(link.left?.length)body.append(btn('Ver o que ficou fora da planilha · '+link.left.length,()=>leftOut(ship,link.left),'xl-alert'));
      footer.append(btn('Desvincular',async()=>{
        try{await forget(id);box.close();Est.notify('Planilha desvinculada. O arquivo e os lançamentos continuam onde estão.');}
        catch(e){warn(problem(e));}
      }),primary(link.handle?'Salvar no Excel':'Baixar VOS',()=>{box.close();save(id);}));
      const options=el('details');options.append(el('summary','Trocar planilha'),choices);body.append(options);
    }else body.append(choices);
    if(window.indexedDB)store('backups',s=>s.get(id)).then(b=>{
      if(b&&page===token)body.append(btn('Baixar a versão anterior, de '+new Date(b.time).toLocaleString('pt-BR'),()=>download(b.file,'Backup - '+b.name)));
    }).catch(e=>warn(problem(e)));
  }
  // O mesmo campo foi mudado dos dois lados. Já vem marcado o do site: um clique basta.
  function resolveConflicts(ship,list){
    show(ship,list.length===1?'1 campo está diferente no Excel':list.length+' campos estão diferentes no Excel');
    body.append(el('p','Fica o valor do site. Se em algum valer o do Excel, marque antes de salvar.'));
    const choices={};
    for(const c of list){
      choices[c.id]='site';
      const row=el('section','','xl-difference');
      row.append(el('strong',c.field));
      for(const [name,label] of [['site','Site'],['excel','Excel']]){
        const radio=el('input'),option=el('label'),text=el('div');
        radio.type='radio';radio.name=c.id;radio.checked=name==='site';radio.disabled=c.required&&name==='excel';
        radio.onchange=()=>{choices[c.id]=name;};
        text.append(el('b',label),el('span',c[name]));option.append(radio,text);row.append(option);
      }
      body.append(row);
    }
    footer.append(btn('Cancelar',()=>finish(null)),primary('Salvar',()=>finish(choices)));
    function finish(result){
      const done=pendingChoice;pendingChoice=null;box.close();done(result);
    }
    return new Promise(resolve=>{pendingChoice=resolve;});
  }
  async function persist(ship,link){
    const id=ship.id,handle=link.handle;
    if(handle&&await handle.requestPermission({mode:'readwrite'})!=='granted')
      throw Error('O navegador não liberou a gravação neste arquivo. Autorize ou baixe uma cópia.');
    const run=async lock=>{
      if(!lock)throw Error('Outra aba está salvando. Aguarde e tente novamente.');
      const ensureLink=async()=>{
        if((await read(id))?.revision!==link.revision){
          await restore(id);throw Error('A planilha deste navio mudou em outra aba. Tente novamente.');
        }
      };
      await ensureLink();
      const state=await S.prepare(handle?await handle.getFile():link.source,ship,link);
      const {input,model,diff}=state;
      const guard=()=>{
        const fresh=byId(id);
        if(!fresh||model.signature!==S.snapshot(fresh,link).signature)
          throw Error('Os lançamentos mudaram. Salve novamente para incluir as alterações.');
      };
      guard();
      const ask=diff.conflicts.filter(c=>!c.choice),choices=ask.length?await resolveConflicts(ship,ask):{};
      if(!choices)return;
      guard();
      const {output,next}=await S.build(state,link,choices);
      await ensureLink();guard();
      const changed=diff.changes.size>0;
      if(changed){
        const backup={time:Date.now(),name:link.name,file:new Blob([input],{type:mime})};
        await store('backups',s=>s.put(backup,id));
        if(handle)await S.write(handle,input,output,guard);
      }
      if(!handle){
        next.name=named(link,ship);next.source=new File([output],next.name,{type:mime});
        download(next.source,next.name);
      }
      next.saved=Date.now();next.left=diff.left;next.ship=norm(ship.name);
      try{await remember(next);}
      catch{throw Error('A planilha foi gerada, mas o histórico local falhou. Confira a cópia antes de continuar.');}
      const kept=Object.keys(next.kept).length;
      if(handle&&!kept&&!diff.left.length)window.vosLaunch.written(model.rows);
      const label=handle?(changed?'Excel salvo':'Excel já estava em dia'):'VOS baixado';
      tell(ship,label+(kept?' · '+kept+(kept===1?' campo ficou':' campos ficaram')+' com o valor do Excel':''),diff.left);
      return true;
    };
    return navigator.locks?navigator.locks.request('vos-xlsm-'+id,{ifAvailable:true},run):run(true);
  }
  // Cópia avulsa, com o que há agora: não mexe no arquivo nem no vínculo.
  async function copy(id){
    const ship=byId(id);if(!ship||busy)return;
    if(!links.has(id))await restore(id);
    const link=links.get(id);
    return run(ship,async()=>{
      if(!link)return generate(ship,true);
      await link.handle?.requestPermission({mode:'read'});
      const state=await S.prepare(link.handle?await link.handle.getFile():link.source,ship,link);
      const {output}=await S.build(state,link,Object.fromEntries(state.diff.conflicts.map(c=>[c.id,'site'])));
      download(new Blob([output],{type:mime}),named(link,ship));tell(ship,'Cópia baixada',state.diff.left);
      return true;
    });
  }
  // Uma gravação por vez. Se falhar, diz o motivo e oferece a saída.
  async function run(ship,action){
    if(busy)return;
    busy=true;paint();
    try{return await action();}
    catch(e){if(e.name!=='AbortError')failed(ship,e);}
    finally{busy=false;paint();}
  }
  function failed(ship,e){
    const id=ship.id,link=links.get(id);
    if(link)errors.set(id,'Excel pendente · conferir');
    show(ship,'O Excel não foi salvo');
    if(link)body.append(el('strong',link.name));
    body.append(el('p',problem(e)),el('p','Seus lançamentos continuam no site.'));
    const again=()=>{box.close();save(id);};
    if(e.renamed)footer.append(btn('Gerar planilha nova',()=>{box.close();run(ship,()=>generate(ship));}),
      primary('É o mesmo navio, salvar',async()=>{
        const now=byId(id);await remember({...link,ship:norm(now.name),voyage:norm(now.vos?.voyage||link.voyage)});again();
      }));
    else if(e.name==='NotFoundError')footer.append(btn('Procurar o arquivo',()=>{box.close();continueShip(id);}),primary('Gerar planilha nova',()=>{box.close();run(ship,()=>generate(ship));}));
    else footer.append(btn('Baixar uma cópia',()=>{box.close();copy(id);}),primary('Tentar novamente',again));
  }
  // Ctrl+S e Baixar VOS. Sem planilha, gera uma. Pendência nunca impede de salvar.
  async function save(id,handoff=false){
    if(busy||!byId(id))return;
    // FIRST/LAST CNTR em digitação grava ao sair do campo.
    if(document.activeElement?.matches('.gang-hours input'))document.activeElement.blur();
    if($('#hourly-save.save-failed'))return Est.notify('O navegador não salvou o último lançamento. Resolva em Dados e backup antes de gravar.');
    if(!links.has(id))await restore(id);
    const ship=byId(id),link=links.get(id);
    const saved=await run(ship,()=>link?persist(ship,link):generate(ship));
    if(saved&&handoff)window.vosBloco.passagem(id);
    return saved;
  }
  document.addEventListener('keydown',event=>{
    if(!event.ctrlKey||event.key.toLowerCase()!=='s'||event.altKey||event.shiftKey||!['ships','phrases','analysis'].includes(document.body.dataset.view))return;
    event.preventDefault();
    if(event.repeat||busy)return;
    // Janela da hora, Bloco, Desempenho e Histórico saem da frente. As outras são perguntas: ficam.
    const open=$('dialog[open]');
    if(open){
      if(open.id==='mov-dialog'){if(!window.vosMovimentos.release())return;}
      else if(open.matches('.bloco'))window.vosBloco.fechar();
      else if(open.matches('.historico')||open.querySelector('.desempenho:not([hidden])'))open.close();
      else return;
    }
    if(document.body.dataset.view==='ships'){
      const all=window.vosFrota.fleet();
      return all.length===1?save(all[0].id):Est.notify(all.length?'Abra o navio que quer salvar no Excel.':'Nenhum navio para salvar.');
    }
    if(!current())return;
    if(document.body.dataset.view==='analysis')return $('.av-export')?.click();
    if(document.activeElement?.matches('input,select,textarea'))document.activeElement.blur();
    if($('.phrase-panel.book-open')&&!window.vosStatement.saveOpen())return;
    save(current());
  });
  function handoff(ship){
    const rows=Reg.records(ship),latest=rows.at(-1);
    const model=A.analyze(ship,latest||window.vosEstado.schedule(),false);
    const {places}=model.overview;
    const actual=rows.filter(r=>Nav.requested(r,true,ship));
    const hatch=Oco.hatchBalances(actual,Fro.initialHatches(ship.id),Fro.bayFor(ship.id));
    const open=hatch.bays.filter(b=>b.open).map(b=>'bay '+b.bay+' ('+b.open+')');
    const lastN4=n4Info(ship.id),lines=[];
    lines.push('Último movimento N4 · '+(lastN4?Per.dateLabel(lastN4)+' '+clock(lastN4):'sem importação'));
    if(!actual.length)lines.push('Sem horários requisitados com lançamentos.');
    const total=k=>actual.reduce((n,r)=>n+(r.row.values[k]||0)+(r.mph[k==='LOAD'?'load2':'disch2']||0),0);
    lines.push('Acumulado do navio · '+total('LOAD')+' cargas · '+total('DISCH')+' descargas');
    const last=new Map();
    for(const r of actual)last.set(r.gang,r);
    for(const gang of [...last.keys()].sort()){
      const r=last.get(gang),eq=r.mph.second||r.row.equipment;
      const bay=places[eq]?.bay;
      const evt=model.records.filter(x=>x.gang===gang).flatMap(x=>[...x.n4,...x.n4second]).filter(e=>e.eq===eq&&e.bay).sort((a,b)=>b.t-a.t)[0];
      const place=bay?'Bay '+bay:evt?'Última bay N4 '+Fro.bayFor(ship.id)(evt.bay)+' às '+clock(evt.t):'Bay a conferir';
      lines.push(P.name(r)+' · '+(eq?window.vosComum.equipment(eq):'Sem equipamento')+' · '+(r.driver||'Sem operador')+' · '+place);
    }
    lines.push('Tampas abertas · '+(open.join(' · ')||'nenhuma registrada')+(hatch.unknown||hatch.shortages.length?' · conferir histórico':''));
    const gaps=window.vosMovimentos.pending(ship);
    // A mesma lista de Conferir VOS.
    const issues=A.groups(A.whole(ship).todo).map(([i,...more])=>[i.r,i.message+(more.length?' · '+(more.length+1)+' horas':''),i]);
    for(const g of gaps)issues.push([Per.period(ship.id,g.gang,window.vosIntervalos.home(g)),'Conferir intervalo N4 · '+clock(g.a)+' – '+clock(g.b),null,g]);
    return {lines,issues};
  }
  // A passagem de turno inteira, em linhas de texto. Quem monta a mensagem é o Bloco da operação.
  function report(ship){
    const {lines,issues}=handoff(ship),link=links.get(ship.id),shown=issues.slice(0,12);
    return ['Planilha · '+(link?status(ship,link):'ainda sem planilha'),...lines,
      ...(issues.length?['Conferir:',...shown.map(([r,problem])=>'- '+P.name(r)+' · '+problem),...(issues.length>shown.length?['- e mais '+(issues.length-shown.length)+' em Conferir VOS']:[])]:['Sem pendências nos lançamentos'])];
  }
  // O navio inteiro mudou de data: a planilha guarda as mesmas linhas, com o 1º período novo.
  async function redate(id,start){
    if(!window.indexedDB)return;
    if(!links.has(id))await restore(id);
    const link=links.get(id),t=new Date(start);
    if(link)await remember({...link,date:t.toISOString().slice(0,10),shift:t.getUTCHours()});
  }
  async function describe(id){
    const ship=byId(id);if(!ship||!window.indexedDB)return null;
    if(!links.has(id))await restore(id);
    const link=links.get(id);
    return link?{name:link.name,status:status(ship,link),direct:!!link.handle}:null;
  }
  // Vínculo já carregado, sem esperar: a tela mostra na hora se há planilha.
  const peek=id=>{const link=links.get(id),ship=byId(id);return link&&ship?{name:link.name,status:status(ship,link),direct:!!link.handle}:null;};
  window.vosLink={peek,manage,save,copy,redate,continueShip,offer,handoff,report,describe};
  restore(current());paint();
})();
