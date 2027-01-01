// VOS · Bloco da operação (Alt+P): anotar o que vem do rádio, colar prints, cobrar e resolver.
// Nada daqui vai para a planilha sem a pessoa conferir e clicar em Lançar.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Val=window.vosValores,Fro=window.vosFrota,Reg=window.vosRegistros,L=window.vosLancamento;
  const D=window.vosNotas,N=window.vosNotasRegras,P=window.vosAssistant,R=window.vosRecords;
  if(!D||!N)return;
  const {tag,el,btn,equipment,clock}=window.vosComum;
  const MIN=60000,RASCUNHO='ui.notas-rascunho',automated=/jsdom/i.test(navigator.userAgent||'');
  const TIPOS={WTH:'Clima',CBR:'Quebra do guindaste',WCB:'Quebra no pátio',WCY:'Congestionamento',SFT:'Segurança',JDL:'Navio / tripulação',UNS:'Falha dos TPAs',WR:'Reefer',OTH:'Outros'};

  // ---------- Tela ----------
  const dialog=tag('dialog','bloco');
  const titulo=el('h2','Bloco da operação');titulo.id='bloco-titulo';
  const escala=el('span','','bloco-escala');const J=window.vosJanelas;
  const topo=tag('div','bloco-topo'),abas=tag('div','bloco-abas'),marcaTopo=el('span','','bloco-marca-topo'),passar=btn('Passagem',()=>etapa==='passagem'?fecharEtapa():passagem(),'bloco-passar');passar.title='Texto da passagem de turno para copiar';abas.setAttribute('role','tablist');abas.setAttribute('aria-label','Navio');topo.append(marcaTopo,titulo,abas,escala,passar);
  const form=tag('form','bloco-escrever'),campo=tag('input','bloco-campo'),sinais=tag('div','bloco-sinais'),aviso=tag('div','bloco-aviso');
  campo.type='text';campo.autocomplete='off';campo.spellcheck=false;campo.maxLength=500;campo.setAttribute('aria-label','O que aconteceu');campo.placeholder='O que aconteceu?';
  aviso.setAttribute('role','status');const caixa=tag('div','bloco-caixa'),anotar=el('button','Anotar ↵','bloco-principal bloco-anotar');anotar.type='submit';caixa.append(campo,anotar);form.append(caixa,sinais,aviso);
  const barraVistas=tag('div','bloco-vistas'),vistas=tag('div','bloco-vistas-abas'),ternoFiltro=tag('select','bloco-filtro');vistas.setAttribute('role','tablist');vistas.setAttribute('aria-label','Lista');ternoFiltro.setAttribute('aria-label','Filtrar por terno');barraVistas.append(vistas,ternoFiltro);
  const corpo=tag('div','bloco-corpo'),listas=tag('div','bloco-listas'),lado=tag('div','bloco-lado');corpo.append(listas,lado);
  const ajuda=tag('div','bloco-ajuda'),teclas=el('small','','bloco-teclas');ajuda.append(teclas);
  const zoom=tag('div','bloco-zoom');zoom.hidden=true;zoom.tabIndex=-1;
  dialog.append(form,barraVistas,corpo,ajuda,zoom);document.body.append(dialog);

  // ---------- Estado ----------
  // rasc: o que está na linha de escrever. vista: lista aberta. sel: anotação ao lado. etapa: '', 'parada' ou 'passagem'.
  const vazio=()=>({texto:'',inicio:null,prints:[],sem:[],navio:undefined,editando:null,aba:null});
  // aba: id do navio, 'geral' ou 'todos'. base: navio aberto no VOS quando ela foi escolhida.
  let aba='todos',base;
  let rasc=vazio(),vista='pendentes',filtro='',sel=null,etapa='',escolhendo=null,volta=null,limpaAviso=0;
  try{const r=JSON.parse(localStorage.getItem(RASCUNHO)||'null');if(r&&typeof r.texto==='string')rasc={...vazio(),...r,prints:Array.isArray(r.prints)?r.prints:[],sem:Array.isArray(r.sem)?r.sem:[]};}catch{}
  const frota=()=>Fro.fleet(),ativos=()=>frota().map(s=>s.id);
  const buscando=()=>rasc.texto.startsWith('/');
  const original=()=>rasc.editando?D.todas().find(n=>n.id===rasc.editando)||null:null;
  function lembrarRascunho(){
    const cheio=!buscando()&&(rasc.texto.trim()||rasc.prints.length||rasc.editando);
    rasc.aba=cheio?aba:null;
    try{cheio?localStorage.setItem(RASCUNHO,JSON.stringify(rasc)):localStorage.removeItem(RASCUNHO);}catch{}
  }
  // Navio aberto no VOS; se nenhum, o único ativo; se houver mais de um, Geral (null).
  function navioPadrao(){
    const id=Est.context?.()?.id,l=frota();
    return l.some(s=>s.id===id)?id:l.length===1?l[0].id:null;
  }
  const navio=()=>rasc.navio!==undefined?rasc.navio:aba==='todos'?navioPadrao():aba==='geral'?null:aba;
  const nome=id=>id?frota().find(s=>s.id===id)?.name||D.todas().find(n=>n.navio===id)?.navioNome||'Navio':'Geral';
  const lerLinha=()=>N.ler(rasc.texto,{inicio:rasc.inicio??Date.now(),sem:rasc.sem,antes:original()});

  function dizer(texto='',{acao=null,rotulo='Desfazer',erro=false,fica=false}={}){
    clearTimeout(limpaAviso);aviso.replaceChildren();aviso.classList.toggle('bloco-erro',erro);
    if(!texto)return;
    aviso.append(el('span',texto));
    if(acao)aviso.append(btn(rotulo,()=>{dizer();acao();},'bloco-link'));
    if(!erro&&!fica&&!automated)limpaAviso=setTimeout(()=>dizer(),acao?15000:5000);
  }
  // Gravação que falha (sem espaço) não pode apagar o que está na tela.
  function gravar(fn){
    try{fn();return true;}catch{dizer('Não foi possível guardar neste navegador. O texto continua na linha.',{erro:true});return false;}
  }

  // ---------- Prints ----------
  // Guarda também na memória: se o navegador recusar, o print continua na tela para tentar de novo.
  const imagens=new Map();
  function url(id){
    if(!imagens.has(id))imagens.set(id,D.prints.ler(id).then(p=>p?URL.createObjectURL(p.blob):null).catch(()=>{imagens.delete(id);return null;}));
    return imagens.get(id);
  }
  async function reduzir(blob){
    if(blob.size<=2*1024*1024&&/png|webp|jpeg/.test(blob.type))return blob;
    try{
      const b=await createImageBitmap(blob),c=document.createElement('canvas');c.width=b.width;c.height=b.height;c.getContext('2d').drawImage(b,0,0);
      const menor=await new Promise(ok=>c.toBlob(ok,'image/webp',.92));
      return menor&&(menor.size<blob.size||!/png|webp|jpeg/.test(blob.type))?menor:blob;
    }catch{return blob;}
  }
  async function guardarPrint(id,blob){
    try{await D.prints.guardar(id,await reduzir(blob));return true;}
    catch{dizer('O print não coube neste navegador. O texto está guardado e o print segue na tela.',{erro:true,acao:()=>guardarPrint(id,blob).then(ok=>ok&&dizer('Print guardado.')),rotulo:'Tentar de novo'});return false;}
  }
  function colar(blobs){
    rasc.inicio??=Date.now();
    for(const blob of blobs){
      const id=crypto.randomUUID();
      imagens.set(id,Promise.resolve(URL.createObjectURL(blob)));rasc.prints.push(id);guardarPrint(id,blob);
    }
    lembrarRascunho();pintarSinais();campo.focus();
  }
  // nota: a anotação dona do print, ou null na linha de escrever (vale o que está escrito na hora do clique).
  function miniatura(id,nota){
    const b=btn('',()=>ampliar(id,nota||{...lerLinha(),navio:navio(),navioNome:nome(navio())},b),'bloco-mini');b.dataset.print=id;b.setAttribute('aria-label','Ampliar print'+(nota?.texto?': '+nota.texto:''));
    url(id).then(u=>{
      if(u){const i=new Image();i.src=u;i.alt='';i.draggable=false;b.replaceChildren(i);}
      else{b.disabled=true;b.classList.add('bloco-sem-print');b.textContent='Print não está neste computador';}
    });
    return b;
  }
  // De onde a foto foi aberta: a lista é redesenhada a cada minuto, então guarda o caminho e não o botão.
  let deOnde=null;
  const fotosDe=()=>/** @type {HTMLButtonElement[]} */([...dialog.querySelectorAll((deOnde?.linha?'.bloco-sinais':'.bloco-listas')+' .bloco-mini')]).filter(b=>!b.disabled);
  function passarFoto(passo){
    const l=fotosDe(),i=l.findIndex(b=>b.dataset.print===deOnde.id);
    if(l.length>1)l[(i+passo+l.length)%l.length].click();
  }
  async function ampliar(id,n,origem){
    const u=await url(id);if(!u)return;
    deOnde={id,linha:!!origem.closest('.bloco-sinais')};const i=new Image();i.src=u;i.alt=n.texto||'Print';
    try{await i.decode();}catch{}
    const faixa=tag('div','bloco-zoom-texto'),foto=tag('div','bloco-zoom-foto'),p=tag('p','bloco-texto');
    if(N.quem(n))p.append(el('b',N.quem(n)+' '));
    p.append(n.texto||'Sem texto');faixa.append(p,el('small',[N.hora(n.inicio)+(n.fim!=null?' a '+N.hora(n.fim):''),n.navio?n.navioNome||'Navio':'Geral'].join(' · '),'bloco-info'));
    // Dá para selecionar e copiar o texto sem fechar a foto.
    faixa.onclick=e=>e.stopPropagation();foto.append(i);
    const l=fotosDe(),onde=l.findIndex(b=>b.dataset.print===id);
    if(l.length>1){
      const nav=tag('div','bloco-zoom-nav'),seta=(s,rotulo,passo)=>{const b=btn(s,()=>passarFoto(passo),'bloco-secundario');b.setAttribute('aria-label',rotulo);b.title=rotulo+(passo<0?' (←)':' (→)');return b;};
      nav.append(seta('‹','Foto anterior',-1),el('span',(onde+1)+' de '+l.length),seta('›','Próxima foto',1));faixa.append(nav);
    }
    // Primeiro ocupa a tela, sem passar de 3 vezes o tamanho. Clicar aproxima no ponto do clique.
    const larga=i.naturalWidth,alta=i.naturalHeight;i.style.maxWidth=larga*3+'px';i.style.maxHeight=alta*3+'px';
    i.onclick=e=>{
      const c=i.getBoundingClientRect(),k=Math.min(c.width/larga,c.height/alta),x=(e.clientX-c.left-(c.width-larga*k)/2)/(larga*k),y=(e.clientY-c.top-(c.height-alta*k)/2)/(alta*k);
      if(x<0||x>1||y<0||y>1)return;
      e.stopPropagation();
      if(zoom.classList.toggle('bloco-real')){
        const w=Math.max(larga,larga*k*2);i.style.width=w+'px';
        foto.scrollTo({left:x*w-foto.clientWidth/2,top:y*w*alta/larga-foto.clientHeight/2,behavior:'instant'});
      }else i.style.width='';
    };
    zoom.classList.remove('bloco-real');zoom.replaceChildren(faixa,foto);zoom.hidden=false;J.de(dialog)?.ocupar(true);zoom.focus();
  }
  function reduzirZoom(){zoom.hidden=true;zoom.replaceChildren();J.de(dialog)?.ocupar(false);(fotosDe().find(b=>b.dataset.print===deOnde?.id)||campo).focus();}
  zoom.onclick=reduzirZoom;

  // ---------- Linha de escrever ----------
  function etiqueta(texto,{tipo='',ligada=true,forte=false,acao=null,dica=''}={}){
    const b=acao?btn(texto,acao,'bloco-sinal'):el('span',texto,'bloco-sinal');
    if(forte)b.classList.add('bloco-forte');
    if(!ligada){b.classList.add('bloco-fora');b.setAttribute('aria-pressed','false');}
    if(dica)b.title=dica;if(tipo)b.dataset.sinal=tipo;
    return b;
  }
  function pintarSinais(){
    sugestoes=[];form.classList.toggle('bloco-editando',!!rasc.editando);
    if(buscando()){sinais.replaceChildren(el('span','Busca em tudo, inclusive no que já foi resolvido'));return;}
    if(!rasc.texto.trim()&&!rasc.prints.length&&!rasc.editando){
      sinais.replaceChildren(el('span','2 no começo = 2º terno · ? cobra em 15 min · +10 lembra em 10 min · hct 2 66 = tampas · cmo 54 50 = translado · Ctrl+V cola o print','bloco-dicas'));return;
    }
    const r=lerLinha(),mostra=N.ler(rasc.texto,{inicio:rasc.inicio??Date.now(),antes:original()}),nos=[];
    const troca=tipo=>()=>{rasc.sem=rasc.sem.includes(tipo)?rasc.sem.filter(x=>x!==tipo):[...rasc.sem,tipo];lembrarRascunho();pintarSinais();campo.focus();};
    const sinal=(tipo,texto)=>{const ligada=!rasc.sem.includes(tipo);nos.push(etiqueta(texto,{tipo,ligada,forte:ligada,acao:troca(tipo),dica:ligada?'Clique se não for isso':'Clique para voltar'}));};
    if(rasc.editando)nos.push(el('span','Editando'));
    const quando=x=>N.hora(x.inicio)+(x.fim!=null?' a '+N.hora(x.fim)+' · '+N.duracao(N.minutosDe(x.inicio,x.fim)):'');
    if(mostra.visto.includes('hora'))sinal('hora',quando(mostra));else nos.push(etiqueta(quando(r)));
    const l=frota(),opcoes=[...l.map(s=>s.id),null],atual=navio();
    nos.push(etiqueta(nome(atual),{tipo:'navio',dica:opcoes.length>1?'Clique para trocar o navio':'',acao:opcoes.length>1?()=>{const novo=opcoes[(opcoes.indexOf(atual)+1)%opcoes.length];if(aba!=='todos'&&!rasc.editando)return irPara(novo??'geral');rasc.navio=novo;lembrarRascunho();pintarSinais();campo.focus();}:null}));
    if(mostra.terno)sinal('terno',mostra.terno+'º terno');
    const doNavio=l.find(s=>s.id===atual),oc=N.ocorrencia(r.texto);
    if(r.terno&&doNavio&&r.terno>ternosDe(doNavio))nos.push(el('span','Este navio só tem '+contagem(ternosDe(doNavio),'terno','ternos')+' · conferir depois','bloco-sinal bloco-sinal-atencao'));
    if(mostra.guindaste)sinal('guindaste',equipment(mostra.guindaste));
    if(mostra.desde)sinal('desde','Aconteceu às '+N.hora(mostra.desde));
    if(oc)nos.push(el('span',TAMPAS_TITULO[oc.tipo]+' · '+oQueE(oc)+(oc.tipo==='HCT'&&!oc.acao?' · abriu ou fechou?':''),'bloco-sinal bloco-sinal-atencao'));
    if(mostra.retorno)sinal('retorno','Esperando retorno');
    if(mostra.lembrar&&(!mostra.auto||r.retorno))sinal('lembrar',(mostra.auto?'Cobrar às ':'Lembrar às ')+N.hora(mostra.lembrar));
    const fotos=rasc.prints.map((id,i)=>{
      const f=tag('span','bloco-foto'),x=btn('×',()=>{rasc.prints=rasc.prints.filter(p=>p!==id);lembrarRascunho();pintarSinais();campo.focus();},'bloco-tirar');
      x.setAttribute('aria-label','Tirar print '+(i+1));f.append(miniatura(id,null),x);return f;
    });
    sinais.replaceChildren(...nos,...fotos,...completar(r).map((t,i)=>{const b=btn('',()=>aceitar(t),'bloco-sinal bloco-sugere');if(!i)b.append(el('kbd','Tab'));b.append(t);b.setAttribute('aria-label','Completar: '+t);return b;}));
    pintarTeclas();
  }
  // Completa só o pedaço depois da última vírgula, e só se a pessoa ainda está nele.
  let pedaco='',sugestoes=[];
  function completar(r){
    pedaco=r.texto.split(/,\s*/).at(-1);sugestoes=pedaco&&rasc.texto.endsWith(pedaco)?N.sugerir(D.todas(),pedaco):[];
    return sugestoes;
  }
  function aceitar(t){
    campo.value=rasc.texto=rasc.texto.slice(0,-pedaco.length)+t;lembrarRascunho();pintarSinais();campo.focus();campo.setSelectionRange(campo.value.length,campo.value.length);
  }
  function limparLinha(){rasc=vazio();campo.value='';lembrarRascunho();pintarSinais();}
  function guardar(){
    if(buscando()){listas.querySelector('.bloco-item')?.focus();return;}
    const antes=original();
    if(!rasc.texto.trim()&&!rasc.prints.length){if(rasc.editando){limparLinha();pintar();}return;}
    let r=lerLinha();
    // Só sinais, sem texto: guarda o que foi escrito.
    if(!r.texto&&!rasc.prints.length){const so=r.lembrar&&!r.auto;r={...r,texto:so?'Lembrete':rasc.texto.trim(),...(!so&&{terno:null,guindaste:null,retorno:false,lembrar:null})};}
    const dita=r.visto.includes('hora')&&!rasc.sem.includes('hora'),intervalo=r.fim!=null&&(antes?.fim===r.fim?!!antes.intervalo:dita);
    const id=navio(),nota={...antes,id:antes?.id||crypto.randomUUID(),texto:r.texto,inicio:r.inicio,fim:r.fim,navio:id,navioNome:id?nome(id):'',
      terno:r.terno,guindaste:r.guindaste,retorno:r.retorno,lembrar:r.lembrar,avisado:!!antes?.avisado&&antes.lembrar===r.lembrar,fixado:!!antes?.fixado&&r.fim==null,prints:[...rasc.prints],
      // dito e desde: a pessoa disse a hora em que aconteceu. intervalo: disse o início e o fim. Só isso vira parada.
      dito:antes?!!antes.dito||r.inicio!==antes.inicio:dita,intervalo,desde:r.desde};
    if(r.retorno&&antes&&!antes.retorno)nota.pedido=Date.now();
    if(intervalo&&!nota.lancado)nota.falta=!!(N.parada(nota).length||N.ocorrencia(nota.texto));
    if(antes?.vos&&antes.texto!==nota.texto){nota.vos=null;nota.falta=true;nota.fim??=Date.now();}
    meio.delete(nota.id);if(!gravar(()=>D.guardar(nota)))return;
    limparLinha();if(nota.fim==null||N.paraVos(nota)||N.turno(nota.fim)===N.turno(Date.now()))mostrarNota(nota);else mostrarAba(nota);pintar();agendar();campo.focus();
    // Anotado atrasado, de outro turno: não aparece no diário de agora, então diz para onde foi.
    if(nota.fim!=null&&!linhas().some(x=>x.dataset.id===nota.id)){
      const s=+N.turno(nota.fim).split('@')[1],dois=x=>String(x%24).padStart(2,'0');
      return dizer('Guardado no turno '+dois(s)+'×'+dois(s+6)+'. Para achar depois, busque com /.',{fica:true});
    }
    dizer(antes?'Alterado.':N.paraVos(nota)?'Guardado em Para o VOS. Confira e lance quando puder.':r.auto&&r.lembrar?'Guardado. O VOS cobra às '+N.hora(r.lembrar)+'.':'Guardado.');
  }
  function editar(n){
    if(!rasc.editando&&(rasc.texto.trim()&&!buscando()||rasc.prints.length))return dizer('Guarde ou apague o que está na linha antes de editar outra anotação.');
    const {linha,sem}=N.escrever(n);
    rasc={texto:linha,inicio:n.inicio,prints:[...n.prints],sem,navio:n.navio,editando:n.id};
    escolhendo=null;etapa='';sel=n.id;campo.value=linha;lembrarRascunho();pintarSinais();pintar();campo.focus();campo.setSelectionRange(linha.length,linha.length);
  }
  form.onsubmit=e=>{e.preventDefault();guardar();};
  campo.oninput=()=>{
    const era=buscando();
    if(!rasc.texto.trim()&&!rasc.editando&&!rasc.prints.length){rasc.inicio=null;rasc.sem=[];rasc.navio=undefined;}
    rasc.texto=campo.value;if(rasc.texto.trim())rasc.inicio??=Date.now();
    lembrarRascunho();pintarSinais();
    if(era||buscando()){etapa='';if(!era)sel=null;pintar();}
  };
  dialog.addEventListener('paste',e=>{
    const itens=[...(e.clipboardData?.items||[])],fotos=itens.filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
    // O Excel copia texto e imagem juntos: vale o texto.
    if(!fotos.length||itens.some(i=>i.kind==='string'&&i.type==='text/plain')||lado.contains(/** @type {Node} */(e.target)))return;
    e.preventDefault();if(buscando())limparLinha();colar(fotos);
  });

  // ---------- Abas: uma por navio, mais Geral e Todos ----------
  const chaveDe=n=>n.navio||'geral';
  // Navio que saiu da operação continua com aba enquanto tiver anotação em aberto.
  function listaAbas(){
    const l=frota().map(s=>({chave:s.id,nome:s.name}));
    for(const n of D.todas())if(n.navio&&(n.fim==null||N.paraVos(n))&&!l.some(a=>a.chave===n.navio)&&N.lugar(n,Date.now(),ativos())!=='guardado')l.push({chave:n.navio,nome:n.navioNome||'Navio'});
    return [...l,{chave:'geral',nome:'Geral'},{chave:'todos',nome:'Todos'}];
  }
  // O que é fixado no Geral (canais do rádio, telefones) serve para qualquer navio.
  const naAba=(n,onde)=>aba==='todos'||chaveDe(n)===aba||aba!=='geral'&&!n.navio&&onde==='fixo';
  function mostrarAba(n){if(aba!=='todos'&&n&&chaveDe(n)!==aba){aba=chaveDe(n);base=navioPadrao();}}
  function irPara(chave,foco=null){
    if(buscando())limparLinha();
    escolhendo=null;etapa='';sel=null;aba=chave;base=navioPadrao();if(!rasc.editando)rasc.navio=undefined;
    lembrarRascunho();pintarSinais();pintar(foco);listas.scrollTop=0;
    if(foco==null)campo.focus();
  }
  function andar(passo,foco=null){const l=listaAbas(),i=l.findIndex(a=>a.chave===aba);irPara(l[(i+passo+l.length)%l.length].chave,foco);}
  function pintarAbas(l,g){
    const focada=abas.contains(document.activeElement);
    abas.replaceChildren(...l.map(({chave,nome:rotulo},i)=>{
      const minha=n=>chave==='todos'||chaveDe(n)===chave,cobrar=g.cobrar.filter(minha).length,total=cobrar+g.vos.filter(minha).length+g.espera.filter(minha).length+g.aberto.filter(minha).length;
      const b=btn('',()=>irPara(chave),'bloco-aba'),sel=chave===aba;
      b.setAttribute('role','tab');b.setAttribute('aria-selected',String(sel));b.tabIndex=sel?0:-1;b.dataset.aba=chave;
      b.append(el('span',rotulo));if(total){const c=el('b',String(total));c.classList.toggle('bloco-vencida',cobrar>0);b.append(c);}
      b.setAttribute('aria-label',rotulo+(total?', '+total+' em aberto':'')+(cobrar?', '+cobrar+' para cobrar':''));
      b.title=rotulo+(cobrar?' · '+cobrar+' para cobrar':'')+(i<9?' (Alt+'+(i+1)+')':'');
      return b;
    }));
    const atual=/** @type {HTMLElement} */(abas.querySelector('[aria-selected=true]'));
    atual?.scrollIntoView?.({block:'nearest',inline:'nearest'});if(focada)atual?.focus({preventScroll:true});
  }

  const traco=d=>'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const ICONE={dica:traco('M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11v5M12 7.5v.1'),radio:traco('M5 10h11l3 12H5zM6 10L4 2m5 3a3 3 0 0 1 1 3m2-6a7 7 0 0 1 2 6M9 14h5M9 17h5'),passa:traco('M4 4h16v16H4zM8 4v16m3-11h6m-6 4h6'),ok:traco('M5 12.5l4.5 4.5L19 7.5'),fixar:traco('M12 16v5M8 3h8l-1 7 3 3v3H6v-3l3-3z'),lembrar:traco('M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18'),editar:traco('M4 20l1-4L16.5 4.5l3 3L8 19zM14.5 6.5l3 3'),apagar:traco('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5')};
  marcaTopo.innerHTML=ICONE.radio;{const i=el('i','');i.innerHTML=ICONE.passa;passar.prepend(i);}

  // ---------- Listas ----------
  const linhas=()=>/** @type {HTMLElement[]} */([...listas.querySelectorAll('.bloco-item')]);
  const achar=id=>D.todas().find(n=>n.id===id);
  const varios=notas=>new Set(notas.map(n=>n.navio).filter(Boolean)).size>1;
  const lugarDe=n=>N.lugar(n,Date.now(),ativos());
  // Quatro listas. Pendentes junta o que cobrar, o que espera resposta e o que foi só anotado.
  const VISTAS=[['pendentes','Pendentes',['cobrar','espera','aberto']],['vos','Para o VOS',['vos']],['fixos','Fixados',['fixo']],['diario','Diário',['feito']]];
  const NOMES={cobrar:'Cobrar agora',espera:'Aguardando retorno',aberto:'Anotações',vos:'Conferir no VOS',fixo:'Fixados',feito:'Diário do turno'};
  const VAZIAS={pendentes:'Nada pendente aqui.',vos:'Nada para lançar. Parada, tampa ou translado anotado e ainda não lançado aparece aqui.',fixos:'Fixe o que você consulta toda hora, como canais do rádio e o plano do turno.',diario:'O que você resolver neste turno aparece aqui.'};
  const vistaDe=onde=>VISTAS.find(v=>v[2].includes(onde))?.[0];
  const barcoDe=n=>frota().find(s=>s.id===n.navio);
  const ternosDe=s=>Math.min(5,Math.max(1,Number(s?.gangs)||1));
  // Terno que o navio não tem: a anotação fica guardada até a pessoa conferir.
  const fora=n=>{const s=barcoDe(n);return !!s&&n.terno>ternosDe(s);};
  const noFiltro=n=>!filtro||(filtro==='geral'?!n.terno||fora(n):n.terno===+filtro&&!fora(n));
  const contagem=(q,um,dois)=>q+' '+(q===1?um:dois);
  const oQueE=o=>o.tipo==='HCT'?[contagem(o.qtd,'tampa','tampas'),'bay '+o.bay,o.acao.toLowerCase()].filter(Boolean).join(' · '):'bay '+o.de+' → '+o.para+(o.casaria?' · com casaria':'');
  const TAMPAS_TITULO={HCT:'Tampas',CMO:'Translado'};
  const falta=(n,o)=>o.tipo==='HCT'&&!o.acao?'Abriu ou fechou?':!n.terno?'Falta o terno':'Falta a hora';
  function chip(n){const t=el('span',n.terno?n.terno+'º terno':'Geral','bloco-terno');if(n.terno&&!fora(n)){t.style.setProperty('--cor','var(--terno-'+n.terno+')');t.style.setProperty('--fundo','var(--terno-'+n.terno+'-soft)');}return t;}
  // O que falta fazer com a anotação, à direita da linha.
  function situacao(n,onde,agora){
    const box=el('span','','bloco-estado'),min=N.espera(n,agora),pequeno=(texto,forte='')=>{const s=el('small',texto);if(forte)s.append(el('b',forte,'bloco-tempo'+(min>=30?' bloco-30':min>=15?' bloco-15':'')));box.append(s);};
    const o=N.ocorrencia(n.texto),atraso=n.lembrar?N.minutosDe(n.lembrar,agora):0;
    if(onde==='cobrar')box.append(atraso?'Atraso de '+N.duracao(atraso):'Cobrar agora');
    else if(onde==='vos')box.append(n.vos||n.intervalo?'Conferir e lançar':o?falta(n,o):'Faltam os horários');
    else if(onde==='feito')box.append(n.lancado?n.lancado+' lançado':'até '+N.hora(n.fim));
    else if(fora(n))box.append('Rever terno');
    else if(n.lembrar)box.append((n.retorno?'Cobrar ':'Lembrar ')+N.hora(n.lembrar));
    else if(o&&onde==='aberto')box.append(falta(n,o));
    if(onde==='cobrar'||onde==='vos'||onde==='aberto'&&(fora(n)||o))box.classList.add('bloco-pede');
    if(n.retorno&&(onde==='cobrar'||onde==='espera'))pequeno('Espera de ',min?N.duracao(min):'agora');
    else if(onde==='cobrar'||onde==='aberto')pequeno(N.minutosDe(n.inicio,agora)?'há '+N.duracao(N.minutosDe(n.inicio,agora)):'agora');
    else if(onde==='feito'&&!n.lancado)pequeno(N.duracao(N.minutosDe(n.inicio,n.fim)));
    return box;
  }
  function item(n,{mostraNavio=false,data=false}={}){
    const agora=Date.now(),onde=N.lugar(n,agora,ativos()),li=tag('li','bloco-item bloco-'+onde);li.tabIndex=-1;li.draggable=true;li.dataset.id=n.id;
    if(n.id===chegou)li.classList.add('bloco-chegou');
    // Um clique mostra ao lado, dois editam: clicar para ver não pode abrir a edição sem querer.
    li.onclick=e=>{if((/** @type {Element} */(e.target)).closest('button'))return;li.focus({preventScroll:true});if(window.matchMedia('(max-width:900px)').matches)lado.scrollIntoView({block:'start'});};
    li.ondblclick=e=>{if(!(/** @type {Element} */(e.target)).closest('button'))editar(n);};
    const quando=el('time',N.hora(n.inicio),'bloco-hora');
    if(data||agora-n.inicio>20*36e5)quando.prepend(el('small',Per.dateLabel(N.local(n.inicio)).slice(0,5)));
    const meio=tag('div','bloco-meio'),o=N.ocorrencia(n.texto),info=[];
    if(n.guindaste)info.push(equipment(n.guindaste));
    if(n.vos)info.push(n.vos.resumo);
    else if(onde==='vos'&&n.intervalo){const c=N.parada(n);info.push((c.length===1?c[0]+' · ':'')+N.hora(n.inicio)+' às '+N.hora(n.fim)+' · '+N.duracao(N.minutosDe(n.inicio,n.fim)));}
    else if(o)info.push(TAMPAS_TITULO[o.tipo]+' · '+oQueE(o));
    if(n.desde&&!n.vos)info.push('às '+N.hora(n.desde));
    if(n.resposta)info.push('Resposta: '+n.resposta.trim());
    else if(n.cobrancas?.length)info.push('cobrado '+contagem(n.cobrancas.length,'vez','vezes'));
    if(!n.navio){if(aba!=='geral')info.push('sem navio');}else if(mostraNavio)info.push(n.navioNome||'Navio');
    meio.append(el('p',n.texto||(n.prints.length?'Print':'Sem texto'),'bloco-texto'));
    if(info.length)meio.append(el('small',info.join(' · '),'bloco-info'));
    if(n.prints.length){const f=tag('div','bloco-fotos');f.append(...n.prints.map(p=>miniatura(p,n)));meio.append(f);}
    const feito=n.fim!=null&&onde==='feito',qual=n.texto||'print',rotulo=feito?'Reabrir':onde==='vos'?'Só arquivar':'Resolver',ok=btn('',()=>resolver(n,'campo'),'bloco-ok');
    ok.innerHTML=ICONE.ok;ok.setAttribute('aria-label',rotulo+': '+qual);ok.title=rotulo+' (Espaço)';ok.tabIndex=-1;ok.classList.toggle('bloco-marcado',feito);
    const estado=situacao(n,onde,agora);
    li.append(ok,quando,chip(n),meio,estado);
    li.setAttribute('aria-label',[N.hora(n.inicio),N.quem(n),qual,estado.innerText||estado.textContent,info.join(', ')].filter(Boolean).join(', '));
    return li;
  }
  function secao(onde,notas,opcoes,nomeDela=NOMES[onde]){
    const s=tag('section','bloco-secao bloco-s-'+onde),h=el('h3','');
    if(onde==='cobrar'){const i=el('i','');i.innerHTML=ICONE.lembrar;h.append(i);}
    h.append(nomeDela);if(notas.length)h.append(el('span',String(notas.length)));
    s.append(h);if(NOMES[onde])s.dataset.zona=onde;
    // Lista vazia só aparece ao arrastar, como lugar para soltar.
    if(!notas.length){s.classList.add('bloco-vazia');s.append(el('p','Solte aqui','bloco-nada'));return s;}
    const ul=tag('ul');ul.append(...notas.map(n=>item(n,opcoes)));s.append(ul);
    return s;
  }
  function pintarVistas(g){
    const focada=vistas.contains(document.activeElement)&&document.activeElement!==ternoFiltro;
    vistas.replaceChildren(...VISTAS.map(([chave,rotulo,zonas])=>{
      const b=btn('',()=>verVista(chave),'bloco-vista'),sel=chave===vista&&!buscando(),total=zonas.reduce((s,z)=>s+g[z].length,0);
      b.setAttribute('role','tab');b.setAttribute('aria-selected',String(sel));b.tabIndex=chave===vista?0:-1;b.dataset.vista=chave;
      // Soltar aqui: em Pendentes vira anotação; em Fixados, fixa; no Diário, resolve.
      if(chave!=='vos')b.dataset.zona=zonas.at(-1);
      b.append(rotulo,el('b',String(total)));return b;
    }));
    if(focada)/** @type {HTMLElement} */(vistas.querySelector('[tabindex="0"]')).focus({preventScroll:true});
  }
  function pintarFiltro(){
    const s=barcoVisto(),total=s?ternosDe(s):Math.max(1,...frota().map(ternosDe)),opcoes=[['','Todos os ternos'],...Array.from({length:total},(_,i)=>[String(i+1),(i+1)+'º terno']),['geral','Geral e a conferir']];
    if(!opcoes.some(o=>o[0]===filtro))filtro='';
    const chave=JSON.stringify(opcoes);
    if(ternoFiltro.dataset.opcoes!==chave){ternoFiltro.dataset.opcoes=chave;ternoFiltro.replaceChildren(...opcoes.map(([v,t])=>new Option(t,v)));}
    ternoFiltro.value=filtro;
  }
  const barcoVisto=()=>frota().find(s=>s.id===aba);
  function verVista(chave){
    if(buscando())limparLinha();
    vista=chave;etapa='';escolhendo=null;sel=null;pintar();listas.scrollTop=0;
  }
  // Leva a tela até a anotação: aba do navio, lista e filtro em que ela aparece.
  function mostrarNota(n){
    if(!n)return;
    mostrarAba(n);if(!noFiltro(n))filtro='';
    vista=vistaDe(lugarDe(n))||vista;sel=n.id;etapa='';
  }
  function pintar(foco=null){
    // Redesenhar no meio de um arraste soltaria a anotação.
    if(!dialog.open||arrastada)return;
    const antes=chegou?posicoes():null,estava=Math.max(0,linhas().findIndex(x=>x.dataset.id===sel));
    const agora=Date.now(),ativo=document.activeElement,segura=ativo?.classList.contains('bloco-item')?/** @type {HTMLElement} */(ativo).dataset.id:null;
    const notas=D.todas(),tudo=N.separar(notas,agora,ativos()),barra=listaAbas();
    if(!barra.some(a=>a.chave===aba))aba='todos';
    pintarAbas(barra,tudo);pintarFiltro();
    const g=Object.fromEntries(Object.entries(tudo).map(([onde,l])=>[onde,l.filter(n=>naAba(n,onde)&&noFiltro(n))]));
    // Quem resolveu no fim do turno ainda alcança aqui na virada.
    g.feito=g.feito.filter(n=>N.turno(n.fim)===N.turno(agora)||agora-n.fim<36e5);
    pintarVistas(g);
    const t=Per.brasilia(new Date(agora)),rola=listas.scrollTop;
    escala.textContent='Turno '+String(t.shift).padStart(2,'0')+'×'+String((t.shift+6)%24).padStart(2,'0')+' · '+N.hora(agora);
    if(buscando()){
      const termo=rasc.texto.slice(1),achados=termo.trim()?N.buscar(notas,termo).slice(0,100):[];
      listas.replaceChildren(achados.length?secao('busca',achados,{mostraNavio:true,data:true},'Busca'):el('p',termo.trim()?'Nada encontrado.':'Escreva o que procura.','bloco-nada'));
    }else{
      const zonas=VISTAS.find(v=>v[0]===vista)[2],o={mostraNavio:aba==='todos'&&varios(notas)};
      const pronta=vista==='pendentes'&&passagemPerto(agora)?[btn('Passagem pronta para copiar',()=>passagem(),'bloco-pronta')]:[];
      pronta[0]?.append(el('small','O turno termina às '+N.hora(N.fimTurno(agora))));
      listas.replaceChildren(...pronta,...(zonas.some(z=>g[z].length)?[]:[el('p',VAZIAS[vista],'bloco-nada')]),...zonas.map(z=>secao(z,g[z],o)));
    }
    listas.scrollTop=rola;
    const l=linhas();
    if(typeof foco==='string'&&foco!=='campo')sel=foco;else if(typeof foco==='number')sel=l[Math.min(foco,l.length-1)]?.dataset.id;
    if(!l.some(x=>x.dataset.id===sel))sel=l[Math.min(estava,l.length-1)]?.dataset.id??null;
    marcar();pintarLado();pintarWindows();
    const alvo=foco??segura;
    pintarTeclas();if(antes)deslizar(antes);
    if(alvo==='campo')campo.focus({preventScroll:true});
    else if(alvo!=null){
      const no=l.find(x=>x.dataset.id===(foco==null?alvo:sel));
      if(no)no.focus({preventScroll:true}),no.scrollIntoView?.({block:'nearest'});else campo.focus();
    }
  }
  const marcar=()=>{for(const x of linhas())x.classList.toggle('bloco-escolhida',x.dataset.id===sel);};
  // Andar na lista ou clicar mostra a anotação ao lado.
  listas.addEventListener('focusin',e=>{
    const li=/** @type {HTMLElement} */((/** @type {Element} */(e.target)).closest('.bloco-item'));
    if(!li||li.dataset.id===sel&&!etapa)return;
    sel=li.dataset.id;etapa='';escolhendo=null;marcar();pintarLado();
  });
  // Só as teclas que servem para o que a pessoa está fazendo agora.
  function pintarTeclas(){
    const no=document.activeElement,n=no?.classList.contains('bloco-item')?achar(/** @type {HTMLElement} */(no).dataset.id):null,onde=n&&lugarDe(n);
    teclas.textContent=etapa?'Esc volta para a anotação'
      :rasc.editando?'Enter guarda · Esc cancela a edição'
      :n?onde==='feito'?'Espaço reabre · Enter edita · Delete apaga':(onde==='vos'?'Espaço arquiva':'Espaço resolve')+' · Enter edita · F fixa · + '+(n.retorno?'cobrei, mais 10 min':'lembra em 10 min')
      :buscando()?'↓ vai aos resultados · Esc sai da busca'
      :rasc.texto?'Enter guarda'+(sugestoes.length?' · Tab completa':'')+' · Alt+← → troca o navio'
      :'↓ vai à lista · Alt+← → troca o navio · / busca · Alt+P fecha';
  }
  dialog.addEventListener('focusin',pintarTeclas);
  // As linhas que ficam deslizam para o lugar novo; a que mudou de lista acende onde chegou.
  let chegou=null,arrastada=null;
  const secoes=()=>/** @type {HTMLElement[]} */([...listas.querySelectorAll('[data-zona]')]);
  function posicoes(){
    const m=new Map();
    for(const s of secoes()){
      const topo=s.getBoundingClientRect().top;m.set(s.dataset.zona,topo);
      for(const l of /** @type {NodeListOf<HTMLElement>} */(s.querySelectorAll('.bloco-item')))m.set(s.dataset.zona+'/'+l.dataset.id,l.getBoundingClientRect().top-topo);
    }
    return m;
  }
  function deslizar(antes){
    if(!dialog.animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
    const depois=posicoes(),anda=(no,k)=>{const d=antes.get(k)-depois.get(k);if(Math.abs(d)>=1)no.animate([{transform:'translateY('+d+'px)'},{transform:'none'}],{duration:180,easing:'ease-out'});};
    for(const s of secoes()){
      anda(s,s.dataset.zona);
      for(const l of /** @type {NodeListOf<HTMLElement>} */(s.querySelectorAll('.bloco-item')))anda(l,s.dataset.zona+'/'+l.dataset.id);
    }
  }
  // foco: posição na lista pelo teclado (fica quem ocupou o lugar); 'campo' pelo mouse, sem rolar nada.
  function mexer(n,parte,recado,foco){
    const antes={...n};
    escolhendo=null;if(!gravar(()=>D.alterar(n.id,parte)))return;
    dizer(recado,{acao:()=>{gravar(()=>D.guardar(antes));chegou=n.id;pintar('campo');chegou=null;agendar();}});
    chegou=n.id;pintar(foco);chegou=null;agendar();
  }
  const posicao=id=>Math.max(0,linhas().findIndex(x=>x.dataset.id===id));
  const fixar=(n,foco)=>n.fim!=null?dizer('Reabra com Espaço antes de fixar.'):n.fixado?mexer(n,{fixado:false},'Voltou para as anotações.',foco):mexer(n,N.mover(n,'fixo'),'Fixado.',foco);
  function adiar(n,foco,t=Date.now()+10*MIN){
    if(n.fim!=null)return dizer('Já está resolvido.');
    if(n.retorno)return mexer(n,N.cobrei(n,Date.now(),t),'Cobrança anotada. O VOS cobra de novo às '+N.hora(t)+'.',foco);
    mexer(n,{lembrar:t,avisado:false},'Lembrar às '+N.hora(t)+'.',foco);
  }
  // Resolver encerra o recado, não lança nada. O que parece parada, tampa ou translado passa para Para o VOS.
  function resolver(n,foco=/** @type {any} */(posicao(n.id)),arquiva=false){
    const onde=lugarDe(n);
    if(onde==='feito')return mexer(n,{fim:null,intervalo:false},'Reaberto.',foco);
    meio.delete(n.id);
    if(onde==='vos'||arquiva)return mexer(n,N.mover(n,'feito'),'Arquivado, sem lançamento.',foco);
    const fim=Date.now(),falta=!n.lancado&&!fora(n)&&!!(N.parada(n).length||N.ocorrencia(n.texto)),min=N.minutosDe(n.inicio,fim);
    mexer(n,{...N.mover(n,'feito',fim),falta},(min?'Resolvido em '+N.duracao(min):'Resolvido')+'.'+(falta?' Falta lançar: está em Para o VOS.':''),foco);
  }
  function apagar(n,onde=/** @type {any} */(posicao(n.id))){
    if(!gravar(()=>D.apagar(n.id)))return;
    if(rasc.editando===n.id)limparLinha();
    // Os prints ficam mais um pouco: "Desfazer" precisa deles.
    const some=automated?0:setTimeout(()=>{if(!achar(n.id))D.prints.apagar(n.prints).catch(()=>{});},20000);
    dizer('Anotação apagada.',{acao:()=>{clearTimeout(some);gravar(()=>D.guardar(n));chegou=n.id;pintar('campo');chegou=null;agendar();}});chegou=n.id;pintar(onde);chegou=null;agendar();
  }

  // ---------- Arrastar: entre as listas, ou para a aba de outro navio ----------
  let fantasma=null,sobre=null;
  const navioDaAba=b=>b.dataset.aba==='geral'?null:b.dataset.aba;
  function alvoDe(e){
    const n=arrastada&&achar(arrastada);if(!n)return null;
    const no=/** @type {HTMLElement} */((/** @type {Element} */(e.target)).closest?.('[data-zona],[data-aba]'));
    if(!no)return null;
    if(no.dataset.aba)return no.dataset.aba!=='todos'&&navioDaAba(no)!==(n.navio||null)?no:null;
    if(no.dataset.vista===vista&&no.dataset.vista==='pendentes')return null;
    const z=no.dataset.zona;return z!=='vos'&&z!==lugarDe(n)?no:null;
  }
  const acender=no=>{if(no===sobre)return;sobre?.classList.remove('bloco-solta');sobre=no;sobre?.classList.add('bloco-solta');};
  // O cabeçalho fica na moldura da janela, fora do <dialog>: os dois recebem o arraste e as teclas.
  const partes=[dialog,topo];
  function largar(){acender(null);fantasma?.remove();fantasma=arrastada=null;for(const p of partes)p.classList.remove('bloco-arrastando');corpo.querySelector('.bloco-levando')?.classList.remove('bloco-levando');}
  listas.addEventListener('dragstart',e=>{
    const li=/** @type {HTMLElement} */((/** @type {Element} */(e.target)).closest?.('.bloco-item')),n=li&&achar(li.dataset.id);
    if(!n)return;
    e.stopPropagation();e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',n.texto||'print');
    fantasma=el('div',(N.quem(n)?N.quem(n)+' · ':'')+(n.texto||'Print'),'bloco-fantasma');dialog.append(fantasma);e.dataTransfer.setDragImage?.(fantasma,14,18);
    arrastada=n.id;
    // O navegador cancela o arraste se a origem muda no mesmo instante.
    setTimeout(()=>{if(arrastada!==n.id)return;for(const p of partes)p.classList.add('bloco-arrastando');li.classList.add('bloco-levando');});
  });
  for(const p of partes)for(const nomeDele of ['dragenter','dragover'])p.addEventListener(nomeDele,e=>{
    if(!arrastada)return;
    e.stopPropagation();const no=alvoDe(e);acender(no);
    if(no){e.preventDefault();(/** @type {DragEvent} */(e)).dataTransfer.dropEffect='move';}
  });
  for(const p of partes)p.addEventListener('drop',e=>{
    if(!arrastada)return;
    e.preventDefault();e.stopPropagation();const no=alvoDe(e),n=achar(arrastada);largar();
    if(!no||!n)return;
    if(no.dataset.aba){const id=navioDaAba(no);return mexer(n,{navio:id,navioNome:id?nome(id):''},'Movido para '+nome(id)+'.','campo');}
    if(no.dataset.zona==='feito')return resolver(n,'campo');
    const parte=N.mover(n,no.dataset.zona);
    mexer(n,parte,'Movido para '+NOMES[no.dataset.zona]+'.'+(no.dataset.zona==='espera'&&parte.lembrar?' O VOS cobra às '+N.hora(parte.lembrar)+'.':''),'campo');
  });
  dialog.addEventListener('dragend',()=>{const era=arrastada;largar();if(era)pintar();});

  // ---------- Ao lado: a anotação escolhida, o lançamento ou a passagem ----------
  // O que foi escolhido num formulário fica na memória: olhar outra anotação não perde nada.
  const meio=new Map();
  let assinatura='';
  const fecharEtapa=()=>{etapa='';escolhendo=null;pintar(sel);if(!dialog.contains(document.activeElement)||document.activeElement===dialog)campo.focus();};
  function pintarLado(){
    const n=sel&&achar(sel),onde=n?lugarDe(n):'';if(!n&&etapa==='parada')etapa='';
    const igual=JSON.stringify(etapa==='passagem'?[etapa]:[etapa,escolhendo,aba,n&&{...n,resposta:0,avisado:0,lembrar:onde==='vos'||etapa?0:n.lembrar},onde,frota().map(s=>[s.id,s.name,s.gangs])]);
    if(igual===assinatura){
      // Nada mudou: só o relógio da espera anda, e o que está sendo digitado fica.
      const t=lado.querySelector('[data-espera]');if(t&&n)t.textContent=esperaDe(n);
      return;
    }
    assinatura=igual;
    lado.replaceChildren(etapa==='passagem'?telaPassagem():!n?vazioAoLado():etapa==='parada'?telaParada(n):detalhe(n,onde));
    lado.scrollTop=0;
  }
  function vazioAoLado(){const b=tag('div','bloco-caso');b.append(el('h3','Nada escolhido'),el('p','Escolha uma anotação para ver os detalhes.'));return b;}
  const esperaDe=n=>{const m=N.espera(n);return m?N.duracao(m)+' de espera':'agora';};
  function dica(texto,atencao=false){const d=el('div','','bloco-dica'+(atencao?' bloco-atencao':'')),i=el('i','');i.innerHTML=ICONE.dica;d.append(i,el('span',texto));return d;}
  const botoes=(...l)=>{const d=tag('div','bloco-acoes');d.append(...l);return d;};
  const linhaDupla=(a,b)=>{const d=tag('div','bloco-par');d.append(typeof a==='string'?el('span',a):a,typeof b==='string'?el('b',b):b);return d;};
  const selo=(texto,tipo='')=>el('span',texto,'bloco-selo '+tipo);
  function campoDe(rotulo,no,classe=''){const l=el('label','','bloco-campo-de '+classe);l.append(el('span',rotulo),no);return l;}
  // Escolha entre poucas opções, em botões grandes. Funciona com as setas, como todo grupo de opções.
  let grupo=0;
  function escolha(rotulo,opcoes,valor,tipo='radio'){
    const f=el('fieldset','','bloco-escolha'),nomeDele='bloco-e'+(++grupo);f.append(el('legend',rotulo));
    for(const [v,texto] of opcoes){const l=el('label'),i=tag('input');i.type=tipo;i.name=nomeDele;i.value=v;i.checked=Array.isArray(valor)?valor.includes(v):v===valor;l.append(i,el('span',texto));f.append(l);}
    return f;
  }
  const marcados=f=>/** @type {HTMLInputElement[]} */([...f.querySelectorAll('input:checked')]).map(i=>i.value);
  const ternosPara=s=>Array.from({length:ternosDe(s)},(_,i)=>[String(i+1),(i+1)+'º terno']);

  function cabeca(n,onde){
    const o=N.ocorrencia(n.texto),topo=tag('div','bloco-caso-topo'),quem=tag('div','bloco-quem');quem.append(chip(n));if(n.guindaste)quem.append(el('b',equipment(n.guindaste)));
    topo.append(quem,el('span',onde==='feito'?'Diário':onde==='vos'?'Para o VOS':n.vao?'Vínculo N4':o?'Frase rápida':'Rádio','bloco-tipo'));
    const nos=[topo,el('h2',n.texto||(n.prints.length?'Print':'Sem texto'))],info=[n.intervalo&&n.fim!=null?'Das '+N.hora(n.inicio)+' às '+N.hora(n.fim):'Anotado às '+N.hora(n.inicio)];
    if(aba==='todos'||onde==='guardado')info.push(n.navio?n.navioNome||'Navio':'Geral');
    if(n.lembrar&&!n.retorno&&n.fim==null)info.push('lembrar às '+N.hora(n.lembrar));
    if(n.fim!=null&&!n.intervalo)info.push('resolvido às '+N.hora(n.fim));
    nos.push(el('p',info.join(' · '),'bloco-info'));
    if(n.prints.length){const f=tag('div','bloco-fotos');f.append(...n.prints.map(p=>miniatura(p,n)));nos.push(f);}
    return nos;
  }
  // Editar, fixar e apagar: servem para qualquer anotação.
  function rodape(n,onde){
    const d=tag('div','bloco-outras'),b=(icone,texto,rotulo,fn)=>{const x=btn('',fn,'bloco-outra');x.innerHTML=ICONE[icone];x.append(texto);x.setAttribute('aria-label',rotulo+': '+(n.texto||'print'));d.append(x);};
    b('editar','Editar','Editar',()=>editar(n));
    if(onde!=='feito'&&onde!=='vos')b('fixar',n.fixado?'Soltar':'Fixar',n.fixado?'Soltar':'Fixar',()=>fixar(n,'campo'));
    b('apagar','Apagar','Apagar',()=>apagar(n,'campo'));
    return d;
  }
  function prazos(n){
    const agora=Date.now(),fim=N.fimTurno(agora)-30*MIN,d=tag('div','bloco-prazos');d.append(el('span',n.retorno?'Cobrar em':'Lembrar em'));
    const opcao=(rotulo,t)=>{const b=btn(rotulo,()=>adiar(n,'campo',t()),'bloco-prazo');b.title='Às '+N.hora(t());d.append(b);};
    for(const [r,m] of /** @type {[string,number][]} */([['10 min',10],['30 min',30],['1 hora',60]]))opcao(r,()=>Date.now()+m*MIN);
    if(fim>agora)opcao('Fim do turno · '+N.hora(fim),()=>fim);
    return d;
  }
  function houveParada(n){
    const d=linhaDupla(el('h3','Houve parada?'),btn('Informar horários →',()=>{etapa='parada';pintarLado();pintarTeclas();lado.querySelector('input')?.focus({preventScroll:true});},'bloco-link'));
    d.classList.add('bloco-houve');
    return [d,dica(n.vao?'O intervalo do N4 é uma pista. Receber a resposta não lança esses minutos.':'O tempo esperando resposta não é o tempo da parada. Para lançar, confirme o início e o fim.')];
  }
  const intervaloN4=n=>{try{const [,,a,b]=JSON.parse(n.vao);return Number.isFinite(a)&&b>a?{a,b}:null;}catch{return null;}};

  function detalhe(n,onde){
    const o=N.ocorrencia(n.texto);
    if(onde==='vos')return n.vos?.tipo==='parada'||!n.vos&&!o?telaParada(n):telaMovimento(n,o||n.vos.oc);
    const b=tag('div','bloco-caso');b.append(...cabeca(n,onde));
    if(onde==='feito'){
      if(n.lancado)b.append(selo(n.lancado+' lançado','bloco-bom'));
      if(n.real)b.append(el('p','Parada das '+N.hora(n.real[0])+' às '+N.hora(n.real[1])+' · '+N.duracao(N.minutosDe(...n.real)),'bloco-info'));
      if(n.resposta){const c=tag('div','bloco-cartao');c.append(el('small','Retorno do rádio'),el('p',n.resposta));b.append(c);}
      b.append(botoes(btn('Reabrir',()=>resolver(n,'campo'),'bloco-secundario')));
      if(!n.lancado){if(o)b.append(botoes(btn('Preparar '+o.tipo,()=>{mexer(n,{falta:true},'Está em Para o VOS.','campo');vista='vos';pintar(n.id);},'bloco-secundario')));else b.append(...houveParada(n));}
      b.append(rodape(n,onde));return b;
    }
    const s=barcoDe(n);
    if(fora(n)){
      const f=escolha('Para qual terno vai a anotação?',ternosPara(s),'');
      f.onchange=()=>mexer(n,{terno:+marcados(f)[0]},'Agora é do '+marcados(f)[0]+'º terno.','campo');
      b.append(dica('O '+n.terno+'º terno não está ativo neste navio. A anotação fica guardada até você conferir.',true),f,
        botoes(btn('Manter sem terno',()=>mexer(n,{terno:null},'Ficou sem terno.','campo'),'bloco-secundario'),btn('Resolver',()=>resolver(n,'campo'),'bloco-principal')),rodape(n,onde));
      return b;
    }
    if(o&&!n.retorno&&onde!=='fixo')return telaMovimento(n,o);
    if(onde==='fixo'||onde==='guardado'){
      b.append(el('p',onde==='fixo'?'Referência para consulta durante o turno.':'O navio desta anotação saiu da operação.','bloco-nota'),botoes(btn('Voltar às anotações',()=>fixar(n,'campo'),'bloco-secundario'),btn('Resolver',()=>resolver(n,'campo'),'bloco-principal')),rodape(n,onde));
      return b;
    }
    const outro=btn('Outro horário',()=>{escolhendo=escolhendo?null:n.id;pintarLado();},'bloco-link');outro.setAttribute('aria-expanded',String(!!escolhendo));
    if(n.retorno){
      const c=tag('div','bloco-cartao'),vao=intervaloN4(n),tempo=el('b',esperaDe(n));tempo.dataset.espera='';
      if(vao)c.append(linhaDupla('Intervalo consultado',clock(vao.a)+' → '+clock(vao.b)+' · '+Math.round((vao.b-vao.a)/MIN)+' min sem baixa'));
      c.append(linhaDupla('Pedido às '+N.hora(n.pedido??n.inicio),tempo));
      if(n.lembrar)c.append(linhaDupla((onde==='cobrar'?'Cobrança às ':'Cobrar às ')+N.hora(n.lembrar),onde==='cobrar'?selo('na hora de cobrar','bloco-alerta-selo'):selo('aguardando','bloco-azul')));
      if(n.cobrancas?.length)c.append(linhaDupla('Cobrado '+contagem(n.cobrancas.length,'vez','vezes'),n.cobrancas.slice(-4).map(t=>N.hora(t)).join(' · ')));
      const resposta=tag('textarea','bloco-resposta');resposta.rows=2;resposta.maxLength=500;resposta.placeholder='O que responderam?';resposta.value=n.resposta||'';
      resposta.oninput=()=>gravar(()=>D.alterar(n.id,{resposta:resposta.value}));
      // Enter resolve, como na linha de cima; Shift+Enter quebra a linha.
      resposta.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();resolver(achar(n.id),'campo');}};
      b.append(c,campoDe('Retorno do rádio',resposta),botoes(btn('Cobrei · +10 min',()=>adiar(achar(n.id),'campo'),'bloco-secundario'),btn('Resolver recado',()=>resolver(achar(n.id),'campo'),'bloco-principal')),outro);
    }else b.append(botoes(btn('Cobrar em 10 min',()=>mexer(n,N.cobrei(n),'O VOS cobra às '+N.hora(Date.now()+10*MIN)+'.','campo'),'bloco-secundario'),btn('Resolver',()=>resolver(n,'campo'),'bloco-principal')),outro);
    if(escolhendo)b.append(prazos(n));
    b.append(...houveParada(n),rodape(n,onde));
    return b;
  }

  // ---------- Lançar no VOS ----------
  const formaFrase=t=>{const s=t.trim().replace(/\s+/g,' ').replace(/\s*[?.!]+$/,'');return s?s[0].toUpperCase()+s.slice(1)+'.':'';};
  const cascas=()=>['vos-hourly-phrases-v1','vos-valores-excel-v1','vos-calculation-basis-v1'].map(k=>localStorage.getItem(k)).join('|');
  const DIA=864e5;
  // Horário digitado, sem data. Com referência, vale o dia mais perto dela; sem, o mais recente que já passou.
  function instante(texto,base=null){
    const agora=N.local(Date.now()),ref=base??agora,t=Math.floor(ref/DIA)*DIA+Number(texto.slice(0,2))*36e5+Number(texto.slice(3))*MIN,l=[t-DIA,t,t+DIA];
    if(base==null)return l.filter(x=>x<=agora+MIN).at(-1);
    return l.sort((x,y)=>Math.abs(x-base)-Math.abs(y-base))[0];
  }
  const jaPassou=t=>{if(t>N.local(Date.now())+MIN)throw Error('Esse horário ainda não chegou. Confira a hora.');};
  // Hora do terno antes da primeira com contêiner: a planilha só aceita a frase (regra 1).
  function antesDoPrimeiro(s,terno,time){
    const r=Reg.records(s).find(x=>x.gang===terno&&(['LOAD','DISCH'].some(k=>x.row.values[k]>0)||x.mph?.load2>0||x.mph?.disch2>0));
    return !!r&&time<r.time;
  }
  const linhaVos=(s,terno,time)=>Val.snapshot({id:s.id,gang:terno,equipment:s.equipment?.[terno-1]||''},Per.keyOf(Per.period(s.id,terno,time)),Est.texts()[Per.keyOf(Per.period(s.id,terno,time))]||'',window.vosOcorrencias.summarizeOccurrences(Est.texts()[Per.keyOf(Per.period(s.id,terno,time))]||''),true);
  function escolherNavio(n,guardado){
    const barcos=frota(),qual=tag('select'),certo=barcos.some(s=>s.id===(guardado?.navio??n.navio));
    if(!certo)qual.add(new Option('Escolha o navio',''));
    for(const s of barcos)qual.add(new Option(s.name,s.id));qual.value=certo?guardado?.navio??n.navio:'';
    return {qual,nos:barcos.length&&!barcos.some(s=>s.id===n.navio)?[campoDe('Navio',qual)]:[],barco:()=>barcos.find(s=>s.id===qual.value)};
  }
  // Parte comum: prévia, lançar com desfazer, e deixar pronto para depois.
  function lancador(n,node,{montar,estado,resumo}){
    const previa=tag('div','bloco-previa'),salvar=el('button','Lançar','bloco-principal');salvar.type='submit';previa.setAttribute('role','status');
    const onde=lugarDe(n),depois=btn('Deixar para depois',()=>{
      const v=estado(),texto=resumo();
      meio.delete(n.id);etapa='';mexer(achar(n.id),{vos:{...v,resumo:texto},retorno:false,lembrar:null,fixado:false},'Está em Para o VOS. Nada foi lançado.','campo');
    },'bloco-secundario');
    let plano=null;
    const lancar=()=>{
      plano=null;salvar.disabled=true;salvar.textContent='Lançar';previa.replaceChildren();
      try{plano=montar();}catch(e){previa.append(el('p',e.message,'bloco-falta'));return;}
      const ul=tag('ul');ul.append(...plano.saida.map(([h,t])=>{const li=el('li',h);li.append(el('b',t));return li;}));previa.append(ul,...plano.alertas.map(t=>el('p',t,'bloco-alerta')));
      salvar.disabled=false;salvar.textContent=plano.soma?'Somar mesmo assim':'Lançar '+plano.codigo;
    };
    const conferir=()=>{lancar();depois.disabled=!resumo();};
    for(const tipo of ['input','change'])node.addEventListener(tipo,()=>{meio.set(n.id,estado());conferir();});
    node.onsubmit=e=>{
      e.preventDefault();conferir();if(!plano)return;
      const feito=plano,antes={...achar(n.id)};
      try{window.vosUndo?.flush();P.commit(plano.plan);window.vosUndo?.flush();}
      catch(erro){previa.append(el('p',erro.message,'bloco-falta'));return;}
      const foto=cascas();meio.delete(n.id);etapa='';
      gravar(()=>D.alterar(n.id,{lancado:feito.codigo,real:feito.real||null,terno:antes.terno??feito.terno??null,navio:feito.navio.id,navioNome:feito.navio.name,fim:antes.fim??Date.now(),vos:null,falta:false,lembrar:null,fixado:false}));
      pintar('campo');agendar();
      dizer(feito.codigo+' lançado. Confira na tabela.',{fica:true,acao:()=>{
        window.vosUndo?.flush();
        if(cascas()!==foto)return dizer('Houve outra mudança depois. Use Ctrl+Z na tabela para voltar uma por uma.');
        if(window.vosUndo?.undo()){gravar(()=>D.guardar(antes));mostrarNota(antes);pintar();agendar();dizer('Lançamento desfeito.');}
      }});
    };
    const voltar=etapa?btn('Voltar',()=>fecharEtapa(),'bloco-secundario'):btn('Só arquivar',()=>resolver(achar(n.id),'campo',true),'bloco-secundario');
    const pe=etapa?[]:[rodape(n,onde)];
    if(onde!=='vos')node.append(previa,...pe,botoes(voltar,depois,salvar));
    else node.append(previa,...pe,botoes(voltar,...(etapa?[]:[btn('Voltar às anotações',()=>mexer(achar(n.id),N.mover(n,'aberto'),'Voltou para Anotações.','campo'),'bloco-secundario')]),salvar));
    conferir();
    return {conferir};
  }

  // Parada: início e fim de verdade, dividida nas viradas da hora.
  function telaParada(n){
    const node=tag('form','bloco-caso bloco-painel'),v=meio.get(n.id)||(n.vos?.tipo==='parada'?n.vos:null),vao=intervaloN4(n);
    const codigos=N.parada({...n,texto:(n.vao?'':n.texto)+' '+(n.resposta||'')}),{qual,nos,barco}=escolherNavio(n,v);
    const codigo=tag('select'),de=tag('input'),ate=tag('input'),frase=tag('textarea'),so=tag('input'),ternos=tag('div','');
    codigo.add(new Option('Escolha o motivo',''));for(const c of [...codigos,...P.stops.filter(c=>!codigos.includes(c))])codigo.add(new Option(c+' · '+TIPOS[c],c));
    de.type=ate.type='time';frase.rows=2;frase.maxLength=1500;so.type='checkbox';
    const comeco=n.desde??(n.dito||n.intervalo?n.inicio:null);
    codigo.value=v?v.codigo:codigos.length===1?codigos[0]:'';
    de.value=v?v.de:comeco?N.hora(comeco):'';ate.value=v?v.ate:n.intervalo&&n.fim!=null?N.hora(n.fim):'';
    // A pergunta não é a causa: com intervalo do N4 a frase sai da resposta.
    frase.value=v?v.frase:formaFrase(n.resposta||(n.vao?'':n.texto));so.checked=!!v?.so;
    let tocouSo=!!v?.so;
    const pintarTernos=(marca)=>{const s=barco();ternos.replaceChildren(s?escolha('Ternos parados',ternosPara(s),marca??(n.terno?[String(n.terno)]:[]),'checkbox'):el('span',''));};
    pintarTernos(v?.ternos);
    const marca=el('label','','bloco-marca');marca.append(so,el('span','Lançar só a frase, sem minutos (antes do 1º contêiner)'));
    const horas=tag('div','bloco-linha');horas.append(campoDe('Início real',de),campoDe('Fim real',ate));
    const usarN4=vao?[btn('Usar o intervalo do N4 · '+clock(vao.a)+' às '+clock(vao.b),()=>{de.value=clock(vao.a);ate.value=clock(vao.b);node.dispatchEvent(new Event('input'));},'bloco-link')]:[];
    node.append(...cabeca(n,lugarDe(n)),...(n.resposta?[dica('Retorno do rádio: '+n.resposta.trim())]:[]),...nos,horas,...usarN4,campoDe('Motivo da parada',codigo),ternos,campoDe('Frase para o VOS',frase),marca);
    const base=()=>vao?vao.a:n.vos?.a??(comeco?N.local(comeco):n.fim!=null?N.local(n.fim):null);
    const limites=()=>{
      if(!de.value||!ate.value)throw Error('Informe o início e o fim da parada.');
      const a=instante(de.value,base());let b=Math.floor(a/DIA)*DIA+Number(ate.value.slice(0,2))*36e5+Number(ate.value.slice(3))*MIN;
      if(b===a)throw Error('O fim precisa ser depois do início.');
      if(b<a)b+=DIA;
      if(b-a>12*36e5)throw Error('A parada passaria de 12 horas. Confira o início e o fim.');
      jaPassou(b);
      return [a,b];
    };
    function montar(){
      const s=barco(),lista=marcados(ternos).map(Number),texto=frase.value.trim().replace(/\s+/g,' ');
      if(!frota().length)throw Error('Nenhum navio em operação para receber o lançamento.');
      if(!s)throw Error('Escolha o navio.');
      const [a,b]=limites();
      if(!codigo.value)throw Error('Escolha o motivo da parada.');
      if(!lista.length)throw Error('Marque o terno que parou.');
      if(!texto)throw Error('Escreva a frase.');
      const pedacos=N.porHora(a,b),cedo=lista.flatMap(g=>pedacos.filter(p=>antesDoPrimeiro(s,g,p.time)).map(p=>g+'/'+p.time));
      if(!tocouSo)so.checked=cedo.length===lista.length*pedacos.length;
      const {plan}=P.intervalPlan(s,lista,codigo.value,texto,a,b,false),antes=k=>JSON.parse(plan.raw[k]||'{}'),val=antes('values'),bases=antes('bases'),extra=antes('analysis')[s.id]?.extra||{};
      const saida=[],alertas=[];
      for(const g of lista)for(const p of pedacos){
        const k=Per.keyOf(Per.period(s.id,g,p.time)),nomeHora=g+'º terno · '+Per.label(p.time),seca=so.checked||cedo.includes(g+'/'+p.time);
        if(seca){
          // Só a frase: tempo, guindaste e intervalo ficam como estavam.
          for(const [mapa,velho] of [[plan.data.values,val],[plan.data.bases,bases],[plan.data.analysis[s.id].extra,extra]])if(velho[k]===undefined)delete mapa[k];else mapa[k]=velho[k];
        }
        const era=linhaVos(s,g,p.time),ja=era.minutes[codigo.value]||0;
        saida.push([nomeHora,seca?'só a frase':p.min+' min']);
        if(ja&&!seca)alertas.push(nomeHora+' já tem '+ja+' min de '+codigo.value+'. Vai somar e ficar com '+(ja+p.min)+'.');
        if(!seca&&era.totalMinutes+p.min>60)alertas.push(nomeHora+' passa de 60 min: '+(era.totalMinutes+p.min)+' min parados.');
        if(!seca&&!era.equipment)alertas.push(nomeHora+' está sem guindaste. Informe na tabela depois.');
      }
      if(pedacos.length>1)saida.push(['Total da parada',N.duracao(Math.round((b-a)/MIN))]);
      return {plan,saida,alertas,soma:alertas.some(x=>x.includes('Vai somar')),codigo:codigo.value,navio:s,terno:lista.length===1?lista[0]:null,real:[a,b].map(t=>N.real(t,Date.now()))};
    }
    const estado=()=>{let a=null;try{a=limites()[0];}catch{}return {tipo:'parada',navio:qual.value,codigo:codigo.value,de:de.value,ate:ate.value,ternos:marcados(ternos),frase:frase.value,so:tocouSo&&so.checked,a};};
    const resumo=()=>{try{const [a,b]=limites();return [codigo.value||'Parada',clock(a)+' às '+clock(b),N.duracao(Math.round((b-a)/MIN))].join(' · ');}catch{return '';}};
    so.addEventListener('change',()=>{tocouSo=true;});qual.addEventListener('change',()=>{const m=marcados(ternos);pintarTernos(m.length?m:undefined);});
    lancador(n,node,{montar,estado,resumo});
    return node;
  }

  // Tampas e translado: a frase, a quantidade e o tempo saem do mesmo cálculo dos botões do VOS.
  function telaMovimento(n,oc){
    const node=tag('form','bloco-caso bloco-painel'),v=meio.get(n.id)||(n.vos&&n.vos.tipo!=='parada'?n.vos:null),tampas=oc.tipo==='HCT',{qual,nos,barco}=escolherNavio(n,v);
    const ternos=tag('div',''),resto=tag('div',''),quando=tag('input'),tempo=tag('input');quando.type='time';
    tempo.type='text';tempo.inputMode='numeric';tempo.maxLength=2;tempo.autocomplete='off';
    const dito=n.desde??(n.dito?n.inicio:null);
    quando.value=v?v.hora:dito?N.hora(dito):'';let digitado=v?.tempo||'';
    const cartao=tag('div','bloco-cartao');cartao.append(linhaDupla(el('b',tampas?'Bay '+oc.bay:'Bay '+oc.de+' → '+oc.para),tampas?contagem(oc.qtd,'tampa','tampas'):'translado'));
    const terno=()=>+marcados(ternos)[0]||0,chaveHora=()=>{const s=barco();return s&&terno()&&quando.value?Per.keyOf(Per.period(s.id,terno(),instante(quando.value,v?.a??(dito?N.local(dito):null)))):'';};
    const pintarTernos=m=>{const s=barco();ternos.replaceChildren(s?escolha(tampas?'Qual terno movimentou?':'Qual terno mudou de bay?',ternosPara(s),m??(n.terno?String(n.terno):ternosDe(s)===1?'1':'')):el('span',''));};
    pintarTernos(v?.terno);
    const guindasteDe=()=>{const s=barco(),k=chaveHora();return s&&terno()?Val.equipmentFor({id:s.id,gang:terno(),equipment:s.equipment?.[terno()-1]||''},k||Per.keyOf(Per.period(s.id,terno(),N.local(Date.now()))))||'':'';};
    // A casaria só existe para o STS.
    const pintarResto=m=>resto.replaceChildren(tampas?escolha('O que houve?',[['Abertura','Abertura'],['Fechamento','Fechamento']],m??oc.acao):/^STS/.test(guindasteDe())?escolha('Passou pela casaria?',[['Não','Não'],['Sim','Sim']],m??(oc.casaria?'Sim':'')):el('span',''));
    pintarResto(v?.resposta);
    const horas=tag('div','bloco-linha');horas.append(campoDe(tampas?'Hora da movimentação':'Hora do translado',quando),campoDe('Tempo (min)',tempo));
    node.append(...cabeca(n,lugarDe(n)),...nos,cartao,ternos,resto,horas,...(dito?[]:[dica('A anotação é das '+N.hora(n.inicio)+'. Confirme a hora em que aconteceu.')]));
    function montar(){
      const s=barco(),g=terno(),resposta=marcados(resto)[0]||'';
      if(!frota().length)throw Error('Nenhum navio em operação para receber o lançamento.');
      if(!s)throw Error('Escolha o navio.');
      if(!g)throw Error(tampas?'Marque o terno que movimentou.':'Marque o terno.');
      if(tampas&&!resposta)throw Error('Marque se abriu ou fechou.');
      if(!tampas&&resto.querySelector('input')&&!resposta)throw Error('Informe se passou pela casaria.');
      if(!quando.value)throw Error('Informe a hora.');
      const t=instante(quando.value,v?.a??(dito?N.local(dito):null));jaPassou(t);
      const hora=Math.floor(t/36e5)*36e5,k=Per.keyOf(Per.period(s.id,g,hora)),bay=Fro.bayFor(s.id),guindaste=s.equipment?.[g-1]||'';
      const linha=R.guided(oc.tipo,tampas?{action:resposta,count:oc.qtd,bay:bay(oc.bay)}:{from:bay(oc.de),to:bay(oc.para),casaria:resposta||'Não'});
      if(!linha)throw Error(tampas?'Confira a quantidade e a bay.':'As duas posições são a mesma bay. Confira.');
      const plan=P.snapshot(),dados=plan.data,era=linhaVos(s,g,hora),texto=dados.texts[k]||'',alertas=[],seca=antesDoPrimeiro(s,g,hora),nomeHora=g+'º terno · '+Per.label(hora);
      const auto=L.minutesFor(dados,k,linha,oc.tipo,guindaste);
      if(!digitado)tempo.value=auto==null?'':String(auto);tempo.disabled=seca;
      if(texto.split('\n').some(l=>l.trim()===linha.trim()))alertas.push(nomeHora+' já tem essa mesma frase. Confira se não é a mesma movimentação.');
      if(tampas&&resposta==='Fechamento'){
        const aberto=window.vosAnalysis.throughHour(s,Per.period(s.id,g,hora)).overview.hatch.bays.find(x=>+x.bay===+bay(oc.bay))?.open||0;
        if(oc.qtd>aberto)alertas.push('No VOS a bay '+bay(oc.bay)+' tem '+(aberto?contagem(aberto,'tampa aberta','tampas abertas'):'nenhuma tampa aberta')+' até essa hora.');
      }
      let depois=null;
      if(seca)dados.texts[k]=R.groupSameCodes([texto.trimEnd(),linha].filter(Boolean).join('\n'));
      else{
        const min=/^\d{1,2}$/.test(tempo.value)?+tempo.value:0;if(!min)throw Error('Informe o tempo em minutos.');
        depois=L.add(dados,k,{code:oc.tipo,line:linha,minutes:min},{equipment:guindaste,group:R.groupSameCodes});
        if(depois.totalMinutes>60)alertas.push(nomeHora+' passa de 60 min: '+depois.totalMinutes+' min parados.');
        if(!era.equipment)alertas.push(nomeHora+' está sem guindaste. Informe na tabela depois.');
      }
      const ja=era.minutes[oc.tipo]||0;
      return {plan,saida:[[nomeHora,seca?'só a frase':contagem(+tempo.value,'min','min')],[linha,''],...(ja&&!seca?[['Com o que já estava na hora',ja+' + '+tempo.value+' = '+depois.minutes[oc.tipo]+' min']]:[])],alertas,soma:alertas.some(x=>x.includes('já tem essa')),codigo:oc.tipo,navio:s,terno:g};
    }
    const estado=()=>{let a=null;try{a=quando.value?instante(quando.value,v?.a??(dito?N.local(dito):null)):null;}catch{}return {tipo:oc.tipo,oc,navio:qual.value,terno:marcados(ternos)[0]||'',resposta:marcados(resto)[0]||'',hora:quando.value,tempo:digitado,a};};
    const resumo=()=>{const x=estado();return x.hora&&x.terno&&(x.resposta||!tampas)?[oc.tipo,x.terno+'º terno',tampas?x.resposta+' de '+contagem(oc.qtd,'tampa','tampas')+' bay '+oc.bay:'bay '+oc.de+' → '+oc.para,x.hora].join(' · '):'';};
    tempo.addEventListener('input',()=>{digitado=tempo.value=tempo.value.replace(/\D/g,'');});
    qual.addEventListener('change',()=>pintarTernos(marcados(ternos)[0]));
    // Outro terno ou outra hora pode ser outro guindaste: muda a casaria e o tempo.
    if(!tampas)for(const x of [ternos,quando])x.addEventListener('input',()=>pintarResto(marcados(resto)[0]));
    lancador(n,node,{montar,estado,resumo});
    return node;
  }

  // ---------- Passagem de turno ----------
  // Nos últimos 30 min do turno, com algo anotado e ainda sem copiar.
  const PASSADO='ui.notas-passagem';
  function passagemPerto(agora=Date.now()){
    if(N.fimTurno(agora)-agora>30*MIN)return false;
    const k=N.turno(agora);let feita=null;try{feita=localStorage.getItem(PASSADO);}catch{}
    return feita!==k&&D.todas().some(n=>n.fim==null?!n.fixado:N.turno(n.fim)===k);
  }
  // Aviso discreto no topo do VOS, para saber o que falta sem abrir o Bloco. Não é botão.
  const resumo=tag('div','bloco-resumo');resumo.hidden=true;resumo.title='Bloco da operação (Alt+P)';
  function pintarTopo(){
    if(!resumo.isConnected){const s=document.querySelector('body>header .save-indicator');if(!s)return;s.after(resumo);}
    const agora=Date.now(),g=N.separar(D.todas(),agora,ativos()),cobrar=g.cobrar.length,resto=g.espera.length+g.aberto.length,lancar=g.vos.length;
    const partes=[cobrar?cobrar+' para cobrar':'',resto?resto+' em aberto':'',lancar?lancar+' para lançar':'',passagemPerto(agora)?'passagem pronta':''].filter(Boolean);
    resumo.hidden=!partes.length;resumo.textContent=partes.join(' · ');resumo.classList.toggle('bloco-vencida',cobrar>0);
  }

  // Passagem de turno: a mesma em Lançamentos, em Conferir VOS e aqui. Junta os números do navio com o que veio do rádio.
  function passagem(){etapa='passagem';assinatura='';pintar();lado.querySelector('.bloco-principal')?.focus({preventScroll:true});if(window.matchMedia('(max-width:900px)').matches)lado.scrollIntoView({block:'start'});}
  function telaPassagem(){
    const node=tag('div','bloco-caso bloco-painel bloco-passagem'),area=tag('textarea','bloco-texto-passagem'),qual=tag('select'),onde=tag('select'),agora=Date.now(),atual=N.turno(agora),anterior=N.turno(agora-6*36e5);
    const rotulo=k=>{const [d,s]=k.split('@');return s.padStart(2,'0')+'×'+String((+s+6)%24).padStart(2,'0')+' de '+d.split('-').reverse().slice(0,2).join('/');};
    qual.add(new Option('Turno '+rotulo(atual),atual));qual.add(new Option('Turno '+rotulo(anterior),anterior));
    for(const s of frota())onde.add(new Option('Só '+s.name,s.id));
    onde.add(new Option('Todos os navios e geral','todos'));onde.add(new Option('Só o que é geral','geral'));onde.value=aba;
    // Na primeira hora do turno, quem abre ainda está passando o anterior.
    const feitos=k=>D.todas().filter(n=>n.fim!=null&&N.turno(n.fim)===k).length;
    if(Per.brasilia(new Date(agora)).hour===0&&feitos(anterior))qual.value=anterior;
    const marca=texto=>{const l=tag('label','bloco-marca'),i=tag('input');i.type='checkbox';i.checked=true;l.append(i,el('span',texto));return [l,i];};
    const [linhaNumeros,numeros]=marca('Números e pendências do navio'),[linhaRadio,radio]=marca('Anotações do rádio');
    const marcas=tag('div','bloco-marcas');marcas.append(linhaNumeros,linhaRadio);
    let feito='';
    const texto=()=>{
      const navios=numeros.checked&&window.vosLink?frota().filter(s=>(onde.value==='todos'||s.id===onde.value)&&Reg.records(s).length).map(s=>({id:s.id,nome:s.name,linhas:window.vosLink.report(s)})):[];
      return N.passagem(radio.checked?D.todas().filter(n=>onde.value==='todos'||chaveDe(n)===onde.value):[],qual.value,agora,navios);
    };
    const escrever=()=>{
      const antes=area.value,mudou=feito&&antes!==feito;
      area.value=feito=texto();linhaNumeros.hidden=onde.value==='geral';acertar();
      // O que a pessoa digitou não some em silêncio.
      if(mudou)dizer('O texto foi refeito e o que você tinha mudado saiu.',{acao:()=>{area.value=antes;}});
    };
    area.setAttribute('aria-label','Texto da passagem de turno');area.spellcheck=false;
    const copiar=btn('Copiar',async()=>{
      if(qual.value===N.turno(Date.now()))try{localStorage.setItem(PASSADO,qual.value);}catch{}
      listas.querySelector('.bloco-pronta')?.remove();pintarTopo();
      area.select();
      try{await navigator.clipboard.writeText(area.value);dizer('Copiado. É só colar no WhatsApp.');}
      catch{dizer(document.execCommand('copy')?'Copiado. É só colar no WhatsApp.':'O texto está selecionado. Use Ctrl+C.');}
    },'bloco-principal');
    const um=()=>frota().find(s=>s.id===onde.value);
    // Salvar fecha o Bloco, grava e volta para cá com os números de agora.
    const salvar=btn('Salvar no Excel',()=>{const s=um();if(s){fechar();window.vosLink.save(s.id,true);}},'bloco-secundario');
    const revisar=btn('Revisar pendências',()=>{
      const s=um(),lista=/** @type {HTMLSelectElement} */(document.getElementById('global-ship-select'));if(!s)return;
      fechar();lista.value=s.id;Est.showView('analysis');
    },'bloco-link');
    function acertar(){const s=um(),tem=!!s&&!!window.vosLink;salvar.hidden=revisar.hidden=!tem;if(tem)salvar.textContent=window.vosLink.peek(s.id)?.direct?'Salvar no Excel':'Baixar VOS';}
    const acoes=tag('div','bloco-acoes');acoes.append(copiar,salvar,revisar,btn('Voltar',()=>fecharEtapa(),'bloco-secundario'));
    const escolhas=tag('div','bloco-escolhas');escolhas.append(qual,onde);
    qual.onchange=onde.onchange=numeros.onchange=radio.onchange=escrever;escrever();
    node.append(el('h2','Passagem de turno'),escolhas,marcas,area,acoes);qual.setAttribute('aria-label','Turno');onde.setAttribute('aria-label','O que entra');
    return node;
  }
  // Aberta de fora: já no navio pedido.
  function abrirPassagem(id=null){
    abrir();if(frota().some(s=>s.id===id)){aba=id;base=navioPadrao();}
    passagem();
  }

  // ---------- Lembretes ----------
  let relogio=0,tiraAviso=null,primeira=true,esperando=false;
  const vencidas=()=>D.todas().filter(n=>n.fim==null&&n.lembrar&&n.lembrar<=Date.now()).sort((a,b)=>a.lembrar-b.lembrar);
  const tirar=()=>{tiraAviso?.();tiraAviso=null;};
  function avisar(){
    const todas=vencidas(),novas=todas.filter(n=>primeira||!n.avisado);
    if(!todas.length){tirar();primeira=false;return;}
    if(!novas.length){if(tiraAviso)mostrar(todas);return;}
    // Com uma pergunta do VOS na frente, o aviso ficaria escondido atrás dela.
    esperando=!dialog.open&&!!J.modal();
    if(esperando)return;
    primeira=false;
    try{for(const n of novas)D.alterar(n.id,{avisado:true});}catch{}
    if(J.visivel(dialog)){
      const longe=novas.filter(n=>!naAba(n,'cobrar'));
      if(longe.length)dizer('Cobrar agora · '+nome(longe[0].navio)+': '+fraseDe(longe),{rotulo:'Ver',fica:true,acao:()=>{if(buscando())limparLinha();mostrarNota(achar(longe[0].id));base=navioPadrao();if(!rasc.editando)rasc.navio=undefined;pintarSinais();pintar(longe[0].id);}});
      return;
    }
    mostrar(todas);noWindows(todas);
  }
  const fraseDe=l=>l.length===1?(N.quem(l[0])?N.quem(l[0])+': ':'')+(l[0].texto||'Print para ver'):l.length+' coisas para cobrar';
  let mostrado='';
  function mostrar(l){
    const texto=fraseDe(l);if(tiraAviso&&texto===mostrado)return;
    tirar();mostrado=texto;
    tiraAviso=window.vosSafety?.showToast(texto,{sticky:true,actions:[['Abrir',()=>{tiraAviso=null;abrir(l[0].id);}]]})||null;
  }
  function agendar(){
    avisar();pintarTopo();clearTimeout(relogio);if(automated)return;
    const agora=Date.now(),proximo=Math.min(...D.todas().filter(n=>n.fim==null&&n.lembrar>agora).map(n=>n.lembrar-agora+50),30000);
    relogio=setTimeout(()=>{if(dialog.open)pintar();agendar();},proximo);
  }
  // Aviso do Windows: só quando o VOS não está na frente e a pessoa já liberou no navegador.
  const Aviso=()=>'Notification' in window?window.Notification:null;
  function noWindows(l){
    if(Aviso()?.permission!=='granted'||!document.hidden&&document.hasFocus())return;
    try{const a=new Notification('VOS · Cobrar agora',{body:fraseDe(l),tag:'vos-bloco'});a.onclick=()=>{window.focus();a.close();abrir(l[0].id);};}catch{}
  }
  let recusou=false;
  function pintarWindows(){
    const velho=ajuda.querySelector('.bloco-link'),pode=Aviso()?.permission==='default'&&!recusou;
    if(!pode)return velho?.remove();
    if(velho)return;
    const b=btn('Avisar também pelo Windows',async()=>{
      let r='denied';try{r=await Notification.requestPermission();}catch{}
      recusou=r!=='granted';b.remove();dizer(r==='granted'?'Pronto. Os lembretes aparecem no Windows quando o VOS não estiver na frente.':'O navegador não liberou o aviso do Windows. Os lembretes continuam dentro do VOS.');campo.focus();
    },'bloco-link');
    b.title='O navegador vai pedir permissão';ajuda.append(b);
  }

  // ---------- Abrir, fechar e teclas ----------
  function abrir(id=null){
    // Com uma pergunta na frente, o Bloco abre por cima dela, como modal, e volta a ser gaveta depois.
    const porCima=!!J.modal()&&J.modal()!==dialog;
    if(porCima&&dialog.open)J.de(dialog)?.fechar(true);
    if(!dialog.open){
      const no=/** @type {any} */(document.activeElement),trecho=no?.matches?.('input,textarea')?{valor:no.value,de:no.selectionStart,ate:no.selectionEnd}:null;
      const naTabela=no&&no!==document.body&&!no.closest('.janela')&&document.body.dataset.view==='phrases'&&(no.closest('.excel-cells,.sheet-value')||no.id==='phrase-result');
      const refaz=naTabela?window.vosAtalhos?.leave():null;
      volta=()=>{
        if(refaz)refaz();else if(no?.isConnected&&no!==document.body)no.focus({preventScroll:true});
        // Quem estava no meio de um número continua dele, sem apagar o que já digitou.
        const agora=/** @type {any} */(document.activeElement);
        if(trecho&&agora?.matches?.('input,textarea')&&agora.value===trecho.valor&&trecho.de!=null)try{agora.setSelectionRange(trecho.de,trecho.ate);}catch{}
      };
      // Abre no navio que está no VOS. A aba escolhida fica até ele mudar; rascunho volta para a aba dele.
      if(rasc.aba)aba=rasc.aba;else if(base===undefined||base!==navioPadrao())aba=navioPadrao()??'todos';
      base=navioPadrao();if(!listaAbas().some(a=>a.chave===aba))aba='todos';
      tirar();dizer();campo.value=rasc.texto;assinatura='';
    }
    if(J.modal()){if(!dialog.open){topo.append(sair);dialog.prepend(topo);dialog.showModal();}}
    else J.abrir(dialog,{aoEscapar(){voltarUm();return true;},tipo:'bloco',chave:'bloco',unica:true,classe:'bloco',topo,titulo:'Bloco da operação',curto:'Bloco',gaveta:true,larga:larguraGuardada(),acoes:[largura],aoArrumar:pintarLargura,devolver(){devolver();return document.activeElement!==document.body;},aoFechar(){guardarEstado();agendar();},aoVoltar(){pintar();campo.focus();}});
    if(id!=null)mostrarNota(achar(id));
    pintarSinais();pintar(id);if(id==null){campo.focus();campo.setSelectionRange(campo.value.length,campo.value.length);}
    agendar();
  }
  function guardarEstado(){
    if(buscando())limparLinha();
    etapa='';escolhendo=null;vista='pendentes';filtro='';zoom.hidden=true;zoom.replaceChildren();lembrarRascunho();volta=null;
  }
  // O que está na linha de escrever fica guardado: fechar não perde nada.
  function fechar(){const j=J.de(dialog);if(j)return j.fechar(true);const f=volta;dialog.close();sair.remove();guardarEstado();f?.();agendar();}
  const sair=J.botao('x','Fechar (Esc)',()=>fechar(),'bloco-sair');
  // Gaveta estreita para anotar sem sair de onde está; larga para ler detalhes, prints e a passagem. A escolha fica.
  const larguraGuardada=()=>{try{return localStorage.getItem('ui.bloco-largo')==='1';}catch{return false;}};
  const largura=J.botao('abre','Alargar',()=>{
    const j=J.de(dialog);if(!j)return;j.alargar(!j.larga);
    try{localStorage.setItem('ui.bloco-largo',j.larga?'1':'0');}catch{}
  },'bloco-largura');
  function pintarLargura(j){const t=j.larga?'Estreitar':'Alargar';largura.replaceChildren(J.desenho(j.larga?'fecha':'abre'));largura.title=t;largura.setAttribute('aria-label',t);}
  dialog.addEventListener('cancel',e=>{e.preventDefault();voltarUm();});
  function devolver(){const f=volta;volta=null;f?.();}
  function voltarUm(){
    if(!zoom.hidden)return reduzirZoom();
    if(escolhendo){const id=escolhendo;escolhendo=null;return pintar(id);}
    if(etapa)return fecharEtapa();
    if(rasc.editando||buscando()){const id=rasc.editando;limparLinha();dizer();pintar(id);if(!id)campo.focus();return;}
    fechar();
  }
  document.addEventListener('keydown',e=>{
    if(e.code!=='KeyP'||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)J.modal()===dialog||J.de(dialog)?.ativa()&&J.visivel(dialog)&&!J.modal()?fechar():abrir();
  },true);
  dialog.addEventListener('keydown',teclar);topo.addEventListener('keydown',teclar);
  function teclar(e){
    // As teclas do Bloco não chegam aos atalhos da tabela que está atrás.
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();return voltarUm();}
    if(e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&zoom.hidden&&/^Digit[1-9]$/.test(e.code)){
      const a=listaAbas()[+e.code.slice(5)-1];e.preventDefault();if(a&&!e.repeat)irPara(a.chave);return;
    }
    // Alt+seta vale no meio do texto, e sem isto o navegador voltaria a página.
    if(e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey&&/^Arrow(Left|Right)$/.test(e.key)){e.preventDefault();if(zoom.hidden)andar(e.key==='ArrowRight'?1:-1);return;}
    if(!zoom.hidden&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&/^Arrow(Left|Right)$/.test(e.key)&&!zoom.classList.contains('bloco-real')){e.preventDefault();return passarFoto(e.key==='ArrowRight'?1:-1);}
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||!zoom.hidden)return;
    const l=linhas(),no=/** @type {HTMLElement} */(e.target);
    if(passoLista(e,no))return;
    const passo=e.shiftKey?0:e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
    if(passo&&abas.contains(no)){e.preventDefault();andar(passo);/** @type {HTMLElement} */(abas.querySelector('[aria-selected=true]')).focus();return;}
    if(no===campo){if(passo&&!campo.value&&!rasc.prints.length){e.preventDefault();return andar(passo);}if(e.key==='Tab'&&!e.shiftKey&&sugestoes.length&&campo.selectionStart===campo.value.length){e.preventDefault();return aceitar(sugestoes[0]);}if(e.key==='ArrowDown'&&l.length){e.preventDefault();l[0].focus();}return;}
    if(!no.classList.contains('bloco-item'))return;
    const n=achar(no.dataset.id),i=l.indexOf(no);if(!n)return;
    if(passo&&!buscando()){e.preventDefault();return andar(passo,0);}
    const faz={
      ArrowDown:()=>l[Math.min(l.length-1,i+1)].focus(),ArrowUp:()=>i?l[i-1].focus():campo.focus(),Home:()=>l[0].focus(),End:()=>l.at(-1).focus(),
      ' ':()=>resolver(n),Enter:()=>editar(n),Delete:()=>apagar(n),f:()=>fixar(n,posicao(n.id)),'+':()=>adiar(n,n.id),
      '/':()=>{if(rasc.texto||rasc.prints.length)return campo.focus();campo.value='/';campo.focus();campo.oninput(e);}
    }[e.key.length===1?e.key.toLowerCase():e.key];
    if(!faz)return;
    e.preventDefault();if(e.repeat&&!e.key.startsWith('Arrow'))return;faz();
  }
  // Setas dentro das quatro listas (Pendentes, Para o VOS, Fixados e Diário).
  function passoLista(e,no){
    if(!no.classList.contains('bloco-vista')||!/^Arrow(Left|Right)$/.test(e.key))return false;
    const i=VISTAS.findIndex(v=>v[0]===vista);e.preventDefault();verVista(VISTAS[(i+(e.key==='ArrowRight'?1:3))%4][0]);return true;
  }
  ternoFiltro.onchange=()=>{filtro=ternoFiltro.value;etapa='';sel=null;pintar();};

  // Outra aba, navio que saiu ou aba que voltou a aparecer.
  window.addEventListener('storage',e=>{if(e.key===D.CHAVE||e.key===null){pintar();agendar();}});
  for(const nomeDele of ['vos-ship-removed','vos-fleet-updated'])window.addEventListener(nomeDele,()=>pintar());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){pintar();agendar();}});
  document.addEventListener('close',e=>{if(e.target!==dialog&&esperando)agendar();},true);
  window.vosBloco={abrir,fechar,conferir:agendar,passagem:abrirPassagem};
  if(automated)agendar();else setTimeout(agendar,1200);
})();
