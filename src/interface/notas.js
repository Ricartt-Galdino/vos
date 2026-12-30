// VOS · Bloco da operação (Alt+P): anotar o que vem do rádio, colar prints, cobrar e resolver.
// Nada daqui vai para a planilha sem a pessoa conferir e clicar em Lançar.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Val=window.vosValores,Fro=window.vosFrota,Reg=window.vosRegistros,Nav=window.vosNavio;
  const D=window.vosNotas,N=window.vosNotasRegras,P=window.vosAssistant,R=window.vosRecords;
  if(!D||!N)return;
  const {tag,el,btn,plural,equipment,clock}=window.vosComum;
  const MIN=60000,RASCUNHO='ui.notas-rascunho',automated=/jsdom/i.test(navigator.userAgent||'');
  const TIPOS={WTH:'Clima',CBR:'Quebra do guindaste',WCB:'Quebra no pátio',WCY:'Congestionamento',SFT:'Segurança',JDL:'Navio / tripulação',UNS:'Falha dos TPAs',WR:'Reefer',OTH:'Outros'};

  // ---------- Tela ----------
  const dialog=tag('dialog','bloco');dialog.setAttribute('aria-labelledby','bloco-titulo');
  const titulo=el('h2','Bloco da operação');titulo.id='bloco-titulo';
  const escala=el('span','','bloco-escala'),shut=btn('×',()=>fechar(),'bloco-fechar');shut.setAttribute('aria-label','Fechar');shut.title='Fechar (Esc)';
  const topo=tag('div','bloco-topo'),abas=tag('div','bloco-abas');abas.setAttribute('role','tablist');abas.setAttribute('aria-label','Navio');topo.append(titulo,abas,escala,shut);
  const form=tag('form','bloco-escrever'),campo=tag('input','bloco-campo'),sinais=tag('div','bloco-sinais'),aviso=tag('div','bloco-aviso');
  campo.type='text';campo.autocomplete='off';campo.spellcheck=false;campo.maxLength=500;campo.setAttribute('aria-label','O que aconteceu');campo.placeholder='O que aconteceu?';
  aviso.setAttribute('role','status');form.append(campo,sinais,aviso);
  const corpo=tag('div','bloco-corpo'),listas=tag('div','bloco-listas'),lado=tag('div','bloco-lado');corpo.append(listas,lado);
  const ajuda=tag('div','bloco-ajuda'),teclas=el('small','','bloco-teclas');ajuda.append(teclas);
  const zoom=tag('div','bloco-zoom');zoom.hidden=true;zoom.tabIndex=-1;
  dialog.append(topo,form,corpo,ajuda,zoom);document.body.append(dialog);

  // ---------- Estado ----------
  // rasc: o que está na linha de escrever. painel: lançamento ou passagem no lugar das listas.
  const vazio=()=>({texto:'',inicio:null,prints:[],sem:[],navio:undefined,editando:null,aba:null});
  // aba: id do navio, 'geral' ou 'todos'. base: navio aberto no VOS quando ela foi escolhida.
  let aba='todos',base;
  let rasc=vazio(),painel=null,volta=null,limpaAviso=0;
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
  const fotosDe=()=>/** @type {HTMLButtonElement[]} */([...dialog.querySelectorAll((deOnde?.linha?'.bloco-sinais':'.bloco-corpo')+' .bloco-mini')]).filter(b=>!b.disabled);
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
    zoom.classList.remove('bloco-real');zoom.replaceChildren(faixa,foto);zoom.hidden=false;zoom.focus();
  }
  function reduzirZoom(){zoom.hidden=true;zoom.replaceChildren();(fotosDe().find(b=>b.dataset.print===deOnde?.id)||campo).focus();}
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
      sinais.replaceChildren(el('span','2 no começo = 2º terno · ? no fim cobra em 15 min · +10 no fim lembra em 10 min · Ctrl+V cola o print'));return;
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
    if(mostra.guindaste)sinal('guindaste',equipment(mostra.guindaste));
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
    const id=navio(),nota={...antes,id:antes?.id||crypto.randomUUID(),texto:r.texto,inicio:r.inicio,fim:r.fim,navio:id,navioNome:id?nome(id):'',
      terno:r.terno,guindaste:r.guindaste,retorno:r.retorno,lembrar:r.lembrar,avisado:!!antes?.avisado&&antes.lembrar===r.lembrar,fixado:!!antes?.fixado&&r.fim==null,prints:[...rasc.prints]};
    if(!gravar(()=>D.guardar(nota)))return;
    limparLinha();mostrarAba(nota);pintar();agendar();campo.focus();
    // Anotado atrasado, de outro turno: não aparece no diário de agora, então diz para onde foi.
    if(nota.fim!=null&&!linhas().some(x=>x.dataset.id===nota.id)){
      const s=+N.turno(nota.fim).split('@')[1],dois=x=>String(x%24).padStart(2,'0'),c=!nota.lancado&&P?N.parada(nota):[];
      return dizer('Guardado no turno '+dois(s)+'×'+dois(s+6)+'. Para achar depois, busque com /.',c.length?{rotulo:'Lançar '+(c.length===1?c[0]:'parada'),acao:()=>lancar(nota),fica:true}:{fica:true});
    }
    dizer(antes?'Alterado.':r.auto&&r.lembrar?'Guardado. O VOS cobra às '+N.hora(r.lembrar)+'.':'Guardado.');
  }
  function editar(n){
    if(!rasc.editando&&(rasc.texto.trim()&&!buscando()||rasc.prints.length))return dizer('Guarde ou apague o que está na linha antes de editar outra anotação.');
    const {linha,sem}=N.escrever(n);
    rasc={texto:linha,inicio:n.inicio,prints:[...n.prints],sem,navio:n.navio,editando:n.id};
    escolhendo=null;fecharPainel(false);campo.value=linha;lembrarRascunho();pintarSinais();pintar();campo.focus();campo.setSelectionRange(linha.length,linha.length);
  }
  form.onsubmit=e=>{e.preventDefault();guardar();};
  campo.oninput=()=>{
    const era=buscando();
    if(!rasc.texto.trim()&&!rasc.editando&&!rasc.prints.length){rasc.inicio=null;rasc.sem=[];rasc.navio=undefined;}
    rasc.texto=campo.value;if(rasc.texto.trim())rasc.inicio??=Date.now();
    lembrarRascunho();pintarSinais();
    if(era||buscando()){fecharPainel(false);pintar();}
  };
  dialog.addEventListener('paste',e=>{
    const itens=[...(e.clipboardData?.items||[])],fotos=itens.filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
    // O Excel copia texto e imagem juntos: vale o texto.
    if(!fotos.length||itens.some(i=>i.kind==='string'&&i.type==='text/plain')||painel?.node.contains(/** @type {Node} */(e.target)))return;
    e.preventDefault();if(buscando())limparLinha();colar(fotos);
  });

  // ---------- Abas: uma por navio, mais Geral e Todos ----------
  const chaveDe=n=>n.navio||'geral';
  // Navio que saiu da operação continua com aba enquanto tiver anotação em aberto.
  function listaAbas(){
    const l=frota().map(s=>({chave:s.id,nome:s.name}));
    for(const n of D.todas())if(n.navio&&n.fim==null&&!l.some(a=>a.chave===n.navio)&&N.lugar(n,Date.now(),ativos())!=='guardado')l.push({chave:n.navio,nome:n.navioNome||'Navio'});
    return [...l,{chave:'geral',nome:'Geral'},{chave:'todos',nome:'Todos'}];
  }
  // O que é fixado no Geral (canais do rádio, telefones) serve para qualquer navio.
  const naAba=(n,onde)=>aba==='todos'||chaveDe(n)===aba||aba!=='geral'&&!n.navio&&onde==='fixo';
  function mostrarAba(n){if(aba!=='todos'&&n&&chaveDe(n)!==aba){aba=chaveDe(n);base=navioPadrao();}}
  function irPara(chave,foco=null){
    if(buscando())limparLinha();
    painel=escolhendo=null;aba=chave;base=navioPadrao();if(!rasc.editando)rasc.navio=undefined;
    lembrarRascunho();pintarSinais();pintar(foco);listas.scrollTop=lado.scrollTop=0;
    if(foco==null)campo.focus();
  }
  function andar(passo,foco=null){const l=listaAbas(),i=l.findIndex(a=>a.chave===aba);irPara(l[(i+passo+l.length)%l.length].chave,foco);}
  function pintarAbas(l,g){
    const focada=abas.contains(document.activeElement);
    abas.replaceChildren(...l.map(({chave,nome:rotulo},i)=>{
      const minha=n=>chave==='todos'||chaveDe(n)===chave,cobrar=g.cobrar.filter(minha).length,total=cobrar+g.espera.filter(minha).length+g.aberto.filter(minha).length;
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

  // ---------- Listas ----------
  const linhas=()=>/** @type {HTMLElement[]} */([...corpo.querySelectorAll('.bloco-item')]);
  const achar=id=>D.todas().find(n=>n.id===id);
  const varios=notas=>new Set(notas.map(n=>n.navio).filter(Boolean)).size>1;
  const traco=d=>'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const ICONE={ok:traco('M5 12.5l4.5 4.5L19 7.5'),fixar:traco('M12 16v5M8 3h8l-1 7 3 3v3H6v-3l3-3z'),lembrar:traco('M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18'),editar:traco('M4 20l1-4L16.5 4.5l3 3L8 19zM14.5 6.5l3 3'),apagar:traco('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5')};
  function item(n,{mostraNavio,data=false}){
    const agora=Date.now(),li=tag('li','bloco-item'),onde=N.lugar(n,agora,ativos());li.tabIndex=-1;li.draggable=true;li.dataset.id=n.id;li.classList.add('bloco-'+onde);
    if(n.id===chegou)li.classList.add('bloco-chegou');
    // Um clique marca, dois editam: clicar para marcar não pode abrir a edição sem querer.
    li.onclick=e=>{if(!(/** @type {Element} */(e.target)).closest('button'))li.focus({preventScroll:true});};
    li.ondblclick=e=>{if(!(/** @type {Element} */(e.target)).closest('button'))editar(n);};
    const quando=el('time',N.hora(n.inicio),'bloco-hora');
    if(data||agora-n.inicio>20*36e5)quando.prepend(el('small',Per.dateLabel(N.local(n.inicio)).slice(0,5)));
    const meio=tag('div','bloco-meio'),texto=tag('p','bloco-texto');
    if(n.terno){const t=el('b',n.terno+'º terno','bloco-terno');t.style.setProperty('--cor','var(--terno-'+n.terno+')');texto.append(t);}
    if(n.guindaste)texto.append(el('b',equipment(n.guindaste),'bloco-eq'));
    texto.append(n.texto||(n.prints.length?'':'Sem texto'));
    // Quem deve resposta mostra o tempo de espera grande: amarelo com 15 min, vermelho com 30.
    const min=N.minutosDe(n.inicio,n.fim??agora),info=[],cobra=n.retorno&&(onde==='espera'||onde==='cobrar');
    if(n.fim!=null)info.push('até '+N.hora(n.fim)+' · '+N.duracao(min));
    else{if(!cobra)info.push(min?'há '+N.duracao(min):'agora');if(n.lembrar)info.push(n.lembrar<=agora?'era para '+N.hora(n.lembrar):(n.retorno?'cobra às ':'lembra às ')+N.hora(n.lembrar));if(n.retorno&&onde!=='espera')info.push('esperando retorno');}
    if(!n.navio){if(aba!=='geral')info.push('Geral');}else if(mostraNavio)info.push(n.navioNome||'Navio');
    if(n.lancado)info.push(n.lancado+' lançado');
    meio.append(texto,el('small',info.join(' · '),'bloco-info'));
    if(n.prints.length){const f=tag('div','bloco-fotos');f.append(...n.prints.map(p=>miniatura(p,n)));meio.append(f);}
    const feito=n.fim!=null,qual=n.texto||'print',ok=btn('',()=>resolver(n,'campo'),'bloco-ok');
    ok.innerHTML=ICONE.ok;ok.setAttribute('aria-label',(feito?'Reabrir: ':'Resolver: ')+qual);ok.title=(feito?'Reabrir':'Resolver')+' (Espaço)';ok.tabIndex=-1;ok.classList.toggle('bloco-marcado',feito);
    const acoes=tag('div','bloco-mais'),acao=(icone,rotulo,tecla,fn)=>{const b=btn('',fn,'bloco-acao');b.innerHTML=ICONE[icone];b.setAttribute('aria-label',rotulo+': '+qual);b.title=rotulo+' ('+tecla+')';b.tabIndex=-1;acoes.append(b);return b;};
    if(!feito){acao('fixar',n.fixado?'Soltar':'Fixar','F',()=>fixar(n,'campo')).classList.toggle('bloco-ligada',!!n.fixado);acao('lembrar','Lembrar','+ = 10 min',()=>{escolhendo=n.id;pintar(n.id);});}
    if(escolhendo===n.id){
      const fim=N.fimTurno(agora)-30*MIN,opcao=(rotulo,t)=>{const b=btn(rotulo,()=>adiar(n,'campo',t()),'bloco-acao bloco-prazo');b.tabIndex=-1;b.title='Lembrar às '+N.hora(t());return b;};
      acoes.classList.add('bloco-aberta');acoes.replaceChildren(el('span','Lembrar em'),...[['10 min',10],['30 min',30],['1 hora',60]].map(([r,m])=>opcao(r,()=>Date.now()+Number(m)*MIN)),...(fim>agora?[opcao('Fim do turno · '+N.hora(fim),()=>fim)]:[]));
      li.append(ok,quando,meio,acoes);
    }else{

    acao('editar','Editar','Enter',()=>editar(n));acao('apagar','Apagar','Delete',()=>apagar(n,'campo'));
    li.append(ok,quando,meio,acoes);
    }
    if(cobra){const t=el('span',min?N.duracao(min):'agora','bloco-tempo'+(min>=30?' bloco-30':min>=15?' bloco-15':''));t.title='Tempo esperando';li.classList.add('bloco-com-tempo');li.append(t);}
    const codigos=n.fim!=null&&!n.lancado&&P&&min>0?N.parada(n):[];
    if(codigos.length)meio.append(btn('Lançar '+(codigos.length===1?codigos[0]:'parada')+' · '+min+' min',()=>lancar(n),'bloco-link'));
    li.setAttribute('aria-label',[N.hora(n.inicio),N.quem(n),n.texto||'print',cobra&&'esperando há '+N.duracao(min),info.join(', ')].filter(Boolean).join(', '));
    return li;
  }
  function secao(nomeDela,notas,classe,vazia,opcoes,zona=''){
    const s=tag('section','bloco-secao '+classe),h=el('h3',nomeDela);if(notas.length)h.append(el('span',String(notas.length)));
    s.append(h);if(zona)s.dataset.zona=zona;
    // Lista vazia é só uma linha. A caixa abre ao arrastar.
    if(!notas.length&&zona){h.append(el('small',vazia));s.classList.add('bloco-vazia');s.append(el('p','Solte aqui','bloco-nada'));return s;}
    if(notas.length){const ul=tag('ul');ul.append(...notas.map(n=>item(n,opcoes)));s.append(ul);}else s.append(el('p',vazia,'bloco-nada'));
    return s;
  }
  function pintar(foco=null){
    // Redesenhar no meio de um arraste soltaria a anotação.
    if(!dialog.open||arrastada)return;
    const antes=chegou?posicoes():null;
    const agora=Date.now(),ativo=document.activeElement?.closest?.('.bloco-item'),segura=ativo&&document.activeElement===ativo?/** @type {HTMLElement} */(ativo).dataset.id:null;
    const notas=D.todas(),tudo=N.separar(notas,agora,ativos()),barra=listaAbas();
    if(!barra.some(a=>a.chave===aba))aba='todos';
    pintarAbas(barra,tudo);
    const g=Object.fromEntries(Object.entries(tudo).map(([onde,l])=>[onde,l.filter(n=>naAba(n,onde))])),t=Per.brasilia(new Date(agora)),mostraNavio=aba==='todos'&&varios(notas.filter(n=>n.fim==null));
    escala.textContent='Turno '+String(t.shift).padStart(2,'0')+'×'+String((t.shift+6)%24).padStart(2,'0');
    // Quem resolveu no fim do turno ainda alcança aqui na virada.
    const feitos=g.feito.filter(n=>N.turno(n.fim)===N.turno(agora)||agora-n.fim<36e5),o={mostraNavio},rola=[listas.scrollTop,lado.scrollTop];
    if(painel)listas.replaceChildren(painel.node);
    else if(buscando()){
      const termo=rasc.texto.slice(1),achados=termo.trim()?N.buscar(notas,termo):[];
      listas.replaceChildren(secao('Busca',achados.slice(0,100),'bloco-busca',termo.trim()?'Nada encontrado.':'Escreva o que procura.',{mostraNavio:true,data:true}));
    }else listas.replaceChildren(secao('Cobrar agora',g.cobrar,'bloco-agora','Nada para cobrar.',o,'cobrar'),secao('Esperando retorno',g.espera,'','Ninguém te deve resposta.',o,'espera'),secao('Em aberto',g.aberto,'','Nada em aberto.',o,'aberto'));
    const diario=secao('Diário do turno',feitos,'bloco-diario','O que você resolver aparece aqui.',{mostraNavio:varios(feitos)},'feito');
    const passa=btn('Passagem',()=>passagem(),'bloco-link');passa.title='Texto da passagem de turno para copiar';diario.querySelector('h3').append(passa);
    const pronta=passagemPerto(agora)?[btn('Passagem pronta para copiar',()=>passagem(),'bloco-pronta')]:[];
    pronta[0]?.append(el('small','O turno termina às '+N.hora(N.fimTurno(agora))));
    lado.replaceChildren(...pronta,secao('Fixados',g.fixo,'bloco-fixos','Arraste para cá o que você consulta toda hora.',o,'fixo'),diario);
    [listas.scrollTop,lado.scrollTop]=rola;
    pintarWindows();
    const alvo=foco??segura;
    pintarTeclas();if(antes)deslizar(antes);
    if(alvo==='campo')campo.focus({preventScroll:true});
    else if(alvo!=null){
      const l=linhas(),no=typeof alvo==='number'?l[Math.min(alvo,l.length-1)]:l.find(x=>x.dataset.id===alvo);
      if(no)no.focus({preventScroll:true}),no.scrollIntoView?.({block:'nearest'});else campo.focus();
    }
  }
  // Só as teclas que servem para o que a pessoa está fazendo agora.
  function pintarTeclas(){
    const no=document.activeElement,n=no?.classList.contains('bloco-item')?achar(/** @type {HTMLElement} */(no).dataset.id):null;
    teclas.textContent=painel?'Esc volta para as listas'
      :rasc.editando?'Enter guarda · Esc cancela a edição'
      :n?n.fim!=null?'Espaço reabre · Enter edita · Delete apaga':'Espaço resolve · Enter edita · F fixa · + lembra em 10 min'
      :buscando()?'↓ vai aos resultados · Esc sai da busca'
      :rasc.texto?'Enter guarda'+(sugestoes.length?' · Tab completa':'')+' · Alt+← → troca o navio'
      :'↓ vai à lista · Alt+← → troca o navio · / busca · Alt+P fecha';
  }
  dialog.addEventListener('focusin',pintarTeclas);
  // As linhas que ficam deslizam para o lugar novo; a que mudou de lista acende onde chegou.
  let chegou=null,arrastada=null,escolhendo=null;
  const secoes=()=>/** @type {HTMLElement[]} */([...corpo.querySelectorAll('[data-zona]')]);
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
  const NOMES={cobrar:'Cobrar agora',espera:'Esperando retorno',aberto:'Em aberto',fixo:'Fixados'};
  const fixar=(n,foco)=>n.fim!=null?dizer('Reabra com Espaço antes de fixar.'):n.fixado?mexer(n,{fixado:false},'Solto.',foco):mexer(n,N.mover(n,'fixo'),'Fixado.',foco);
  function adiar(n,foco,t=Date.now()+10*MIN){
    if(n.fim!=null)return dizer('Já está resolvido.');
    mexer(n,{lembrar:t,avisado:false},'Lembrar às '+N.hora(t)+'.',foco);
  }
  function resolver(n,foco=posicao(n.id)){
    if(n.fim!=null)return mexer(n,{fim:null},'Reaberto.',foco);
    const fim=Date.now(),c=N.parada(n),min=N.minutosDe(n.inicio,fim);
    mexer(n,N.mover(n,'feito',fim),'Resolvido em '+N.duracao(min)+'.'+(c.length&&min?' Dá para lançar pelo diário.':''),foco);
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
    return no.dataset.zona!==N.lugar(n,Date.now(),ativos())?no:null;
  }
  const acender=no=>{if(no===sobre)return;sobre?.classList.remove('bloco-solta');sobre=no;sobre?.classList.add('bloco-solta');};
  function largar(){acender(null);fantasma?.remove();fantasma=arrastada=null;dialog.classList.remove('bloco-arrastando');corpo.querySelector('.bloco-levando')?.classList.remove('bloco-levando');}
  corpo.addEventListener('dragstart',e=>{
    const li=/** @type {HTMLElement} */((/** @type {Element} */(e.target)).closest?.('.bloco-item')),n=li&&achar(li.dataset.id);
    if(!n)return;
    e.stopPropagation();e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',n.texto||'print');
    fantasma=el('div',(N.quem(n)?N.quem(n)+' · ':'')+(n.texto||'Print'),'bloco-fantasma');dialog.append(fantasma);e.dataTransfer.setDragImage?.(fantasma,14,18);
    arrastada=n.id;
    // O navegador cancela o arraste se a origem muda no mesmo instante.
    setTimeout(()=>{if(arrastada!==n.id)return;dialog.classList.add('bloco-arrastando');li.classList.add('bloco-levando');});
  });
  for(const nomeDele of ['dragenter','dragover'])dialog.addEventListener(nomeDele,e=>{
    if(!arrastada)return;
    e.stopPropagation();const no=alvoDe(e);acender(no);
    if(no){e.preventDefault();(/** @type {DragEvent} */(e)).dataTransfer.dropEffect='move';}
  });
  dialog.addEventListener('drop',e=>{
    if(!arrastada)return;
    e.preventDefault();e.stopPropagation();const no=alvoDe(e),n=achar(arrastada);largar();
    if(!no||!n)return;
    if(no.dataset.aba){const id=navioDaAba(no);return mexer(n,{navio:id,navioNome:id?nome(id):''},'Movido para '+nome(id)+'.','campo');}
    if(no.dataset.zona==='feito')return resolver(n,'campo');
    const parte=N.mover(n,no.dataset.zona);
    mexer(n,parte,'Movido para '+NOMES[no.dataset.zona]+'.'+(no.dataset.zona==='espera'&&parte.lembrar?' O VOS cobra às '+N.hora(parte.lembrar)+'.':''),'campo');
  });
  dialog.addEventListener('dragend',()=>{const era=arrastada;largar();if(era)pintar();});

  // ---------- Parada vira lançamento ----------
  function fecharPainel(redesenha=true){if(!painel)return;const id=painel.id;painel=null;if(redesenha){pintar(id);if(!dialog.contains(document.activeElement)||document.activeElement===dialog)campo.focus();}}
  function campoDe(rotulo,no,classe=''){const l=el('label','','bloco-campo-de '+classe);l.append(el('span',rotulo),no);return l;}
  const formaFrase=t=>{const s=t.trim().replace(/\s*[?.!]+$/,'');return s?s[0].toUpperCase()+s.slice(1)+'.':'';};
  const cascas=()=>['vos-hourly-phrases-v1','vos-valores-excel-v1','vos-calculation-basis-v1'].map(k=>localStorage.getItem(k)).join('|');
  function lancar(n){
    const barcos=frota();
    if(!barcos.length)return dizer('Nenhum navio em operação para receber o lançamento.');
    const codigos=N.parada(n),node=tag('form','bloco-painel');
    const barco=tag('select'),codigo=tag('select'),de=tag('input'),ate=tag('input'),frase=tag('textarea'),ternos=el('fieldset','','bloco-ternos'),so=tag('input'),previa=tag('div','bloco-previa');
    if(!barcos.some(s=>s.id===n.navio))barco.add(new Option('Escolha o navio',''));
    for(const s of barcos)barco.add(new Option(s.name,s.id));barco.value=barcos.some(s=>s.id===n.navio)?n.navio:'';
    if(codigos.length!==1)codigo.add(new Option('Escolha o motivo',''));
    for(const c of [...codigos,...P.stops.filter(c=>!codigos.includes(c))])codigo.add(new Option(c+' · '+TIPOS[c],c));
    codigo.value=codigos.length===1?codigos[0]:'';
    de.type=ate.type='time';const a0=Math.floor(N.local(n.inicio)/MIN)*MIN,b0=Math.floor(N.local(n.fim)/MIN)*MIN;de.value=clock(a0);ate.value=clock(b0);
    frase.rows=2;frase.maxLength=1500;frase.value=formaFrase(n.texto);so.type='checkbox';
    const marca=el('label','','bloco-marca');marca.append(so,el('span','Lançar só a frase, sem minutos (antes do 1º contêiner)'));
    const salvar=el('button','Lançar','bloco-principal');salvar.type='submit';
    const acoes=tag('div','bloco-acoes');acoes.append(salvar,btn('Cancelar',()=>fecharPainel(),'bloco-secundario'));
    const horas=tag('div','bloco-linha');horas.append(campoDe('Início',de),campoDe('Fim',ate),campoDe('Motivo',codigo,'bloco-largo'));
    previa.setAttribute('role','status');
    node.append(el('h3','Lançar no VOS'),el('p','Confira antes. Só entra na tabela quando você clicar em Lançar.','bloco-nada'),...(barcos.length>1||!barco.value?[campoDe('Navio',barco)]:[]),horas,ternos,campoDe('Frase',frase),marca,previa,acoes);
    let tocouSo=false,plano=null;
    // Dias inteiros não aparecem: o horário digitado vale para o dia mais perto da anotação.
    const perto=(texto,base)=>{const dia=864e5,t=Math.floor(base/dia)*dia+Number(texto.slice(0,2))*36e5+Number(texto.slice(3))*MIN;return [t-dia,t,t+dia].sort((x,y)=>Math.abs(x-base)-Math.abs(y-base))[0];};
    const escolhidos=()=>[...ternos.querySelectorAll('input:checked')].map(i=>+/** @type {HTMLInputElement} */(i).value);
    function pintarTernos(){
      const s=barcos.find(x=>x.id===barco.value),total=Math.max(Number(s?.gangs)||1,n.terno||1);
      ternos.replaceChildren(el('legend','Ternos parados'),...Array.from({length:total},(_,i)=>{const l=el('label'),c=tag('input');c.type='checkbox';c.value=String(i+1);c.checked=n.terno===i+1;l.append(c,el('span',(i+1)+'º'));return l;}));
    }
    // Hora do terno antes da primeira com contêiner: a planilha só aceita a frase (regra 1).
    function antesDoPrimeiro(s,terno,time){
      const r=Reg.records(s).find(x=>x.gang===terno&&(['LOAD','DISCH'].some(k=>x.row.values[k]>0)||x.mph?.load2>0||x.mph?.disch2>0));
      return !!r&&time<r.time;
    }
    function montar(){
      const s=barcos.find(x=>x.id===barco.value),lista=escolhidos(),texto=frase.value.trim();
      if(!s)throw Error('Escolha o navio.');
      if(!codigo.value)throw Error('Escolha o motivo da parada.');
      if(!lista.length)throw Error('Marque o terno que parou.');
      if(!de.value||!ate.value)throw Error('Informe o início e o fim.');
      const a=perto(de.value,a0),b=perto(ate.value,b0);
      if(b<=a)throw Error('O fim precisa ser depois do início.');
      if(b-a>12*36e5)throw Error('A parada passa de 12 horas. Confira o início e o fim.');
      if(!texto)throw Error('Escreva a frase.');
      const pedacos=N.porHora(a,b),cedo=lista.flatMap(g=>pedacos.filter(p=>antesDoPrimeiro(s,g,p.time)).map(p=>g+'/'+p.time));
      if(!tocouSo)so.checked=cedo.length===lista.length*pedacos.length;
      const {plan}=P.intervalPlan(s,lista,codigo.value,texto,a,b,false),antes=k=>JSON.parse(plan.raw[k]||'{}'),v=antes('values'),bases=antes('bases'),extra=antes('analysis')[s.id]?.extra||{};
      const saida=[],alertas=[];
      for(const g of lista)for(const p of pedacos){
        const r=Per.period(s.id,g,p.time),k=Per.keyOf(r),nomeHora=g+'º terno · '+Per.label(p.time);
        const seca=so.checked||cedo.includes(g+'/'+p.time);
        if(seca){
          // Só a frase: tempo, guindaste e intervalo ficam como estavam.
          for(const [mapa,velho] of [[plan.data.values,v],[plan.data.bases,bases],[plan.data.analysis[s.id].extra,extra]])if(velho[k]===undefined)delete mapa[k];else mapa[k]=velho[k];
        }
        const era=Val.snapshot({id:s.id,gang:g,equipment:s.equipment?.[g-1]||''},k,Est.texts()[k]||'',window.vosOcorrencias.summarizeOccurrences(Est.texts()[k]||''),true);
        const ja=era.minutes[codigo.value]||0;
        saida.push([nomeHora,seca?'só a frase':p.min+' min']);
        if(ja&&!seca)alertas.push(nomeHora+' já tem '+ja+' min de '+codigo.value+'. Vai somar e ficar com '+(ja+p.min)+'.');
        if(!seca&&era.totalMinutes+p.min>60)alertas.push(nomeHora+' passa de 60 min: '+(era.totalMinutes+p.min)+' min parados.');
        if(!seca&&!era.equipment)alertas.push(nomeHora+' está sem guindaste. Informe na tabela depois.');
      }
      return {plan,saida,alertas,soma:alertas.some(x=>x.includes('Vai somar')),codigo:codigo.value,total:saida.length};
    }
    function conferir(){
      plano=null;salvar.disabled=true;salvar.textContent='Lançar';previa.replaceChildren();
      try{plano=montar();}catch(e){previa.append(el('p',e.message,'bloco-falta'));return;}
      const ul=tag('ul');ul.append(...plano.saida.map(([h,t])=>{const li=el('li',h);li.append(el('b',t));return li;}));previa.append(ul,...plano.alertas.map(t=>el('p',t,'bloco-alerta')));
      salvar.disabled=false;salvar.textContent=plano.soma?'Somar mesmo assim':'Lançar '+plano.codigo;
    }
    so.onchange=()=>{tocouSo=true;};barco.addEventListener('change',()=>{pintarTernos();conferir();});
    node.addEventListener('input',conferir);
    node.onsubmit=e=>{
      e.preventDefault();conferir();if(!plano)return;
      const feito=plano.codigo;
      try{window.vosUndo?.flush();P.commit(plano.plan);window.vosUndo?.flush();}
      catch(erro){previa.append(el('p',erro.message,'bloco-falta'));return;}
      const depois=cascas();
      gravar(()=>D.alterar(n.id,{lancado:feito}));fecharPainel();
      dizer(feito+' lançado. Confira na tabela.',{fica:true,acao:()=>{
        window.vosUndo?.flush();
        if(cascas()!==depois)return dizer('Houve outra mudança depois. Use Ctrl+Z na tabela para voltar uma por uma.');
        if(window.vosUndo?.undo()){gravar(()=>D.alterar(n.id,{lancado:null}));pintar();dizer('Lançamento desfeito.');}
      }});
    };
    painel={node,id:n.id};pintarTernos();conferir();pintar();
    /** @type {HTMLElement} */(!barco.value?barco:!codigo.value?codigo:!n.terno?ternos.querySelector('input'):salvar).focus({preventScroll:true});listas.scrollTop=0;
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
    const agora=Date.now(),g=N.separar(D.todas(),agora,ativos()),cobrar=g.cobrar.length,resto=g.espera.length+g.aberto.length;
    const partes=[cobrar?cobrar+' para cobrar':'',resto?resto+' em aberto':'',passagemPerto(agora)?'passagem pronta':''].filter(Boolean);
    resumo.hidden=!partes.length;resumo.textContent=partes.join(' · ');resumo.classList.toggle('bloco-vencida',cobrar>0);
  }

  // Passagem de turno: a mesma em Lançamentos, em Conferir VOS e aqui. Junta os números do navio com o que veio do rádio.
  function passagem(){
    const node=tag('div','bloco-painel bloco-passagem'),area=tag('textarea','bloco-texto-passagem'),qual=tag('select'),onde=tag('select'),agora=Date.now(),atual=N.turno(agora),anterior=N.turno(agora-6*36e5);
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
      lado.querySelector('.bloco-pronta')?.remove();pintarTopo();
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
    const acoes=tag('div','bloco-acoes');acoes.append(copiar,salvar,revisar,btn('Voltar',()=>fecharPainel(),'bloco-secundario'));
    const escolhas=tag('div','bloco-escolhas');escolhas.append(qual,onde);
    qual.onchange=onde.onchange=numeros.onchange=radio.onchange=escrever;escrever();
    node.append(el('h3','Passagem de turno'),escolhas,marcas,area,acoes);qual.setAttribute('aria-label','Turno');onde.setAttribute('aria-label','O que entra');
    painel={node,id:null};pintar();copiar.focus({preventScroll:true});listas.scrollTop=0;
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
    // Com outra janela do VOS na frente, o aviso ficaria escondido atrás dela.
    esperando=!dialog.open&&!!document.querySelector('dialog[open]');
    if(esperando)return;
    primeira=false;
    try{for(const n of novas)D.alterar(n.id,{avisado:true});}catch{}
    if(dialog.open){
      const longe=novas.filter(n=>!naAba(n,'cobrar'));
      if(longe.length)dizer('Cobrar agora · '+nome(longe[0].navio)+': '+fraseDe(longe),{rotulo:'Ver',fica:true,acao:()=>irPara(chaveDe(longe[0]),longe[0].id)});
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
    relogio=setTimeout(()=>{if(dialog.open&&!painel)pintar();agendar();},proximo);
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
    if(!dialog.open){
      const no=/** @type {any} */(document.activeElement),trecho=no?.matches?.('input,textarea')?{valor:no.value,de:no.selectionStart,ate:no.selectionEnd}:null;
      const naTabela=no&&no!==document.body&&!document.querySelector('dialog[open]')&&document.body.dataset.view==='phrases'&&(no.closest('.excel-cells,.sheet-value')||no.id==='phrase-result');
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
      tirar();dizer();campo.value=rasc.texto;dialog.showModal();
    }
    if(id!=null)mostrarAba(achar(id));
    pintarSinais();pintar(id);if(id==null){campo.focus();campo.setSelectionRange(campo.value.length,campo.value.length);}
    agendar();
  }
  function fechar(){
    if(buscando())limparLinha();
    painel=escolhendo=null;zoom.hidden=true;zoom.replaceChildren();lembrarRascunho();dialog.close();
  }
  dialog.addEventListener('close',()=>{const f=volta;volta=null;f?.();agendar();});
  function voltarUm(){
    if(!zoom.hidden)return reduzirZoom();
    if(escolhendo){const id=escolhendo;escolhendo=null;return pintar(id);}
    if(painel)return fecharPainel();
    if(rasc.editando||buscando()){const id=rasc.editando;limparLinha();dizer();pintar(id);if(!id)campo.focus();return;}
    fechar();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();voltarUm();});
  document.addEventListener('keydown',e=>{
    if(e.code!=='KeyP'||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)dialog.open?fechar():abrir();
  },true);
  dialog.addEventListener('keydown',e=>{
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
  });
  let fora=false;
  dialog.addEventListener('pointerdown',e=>{fora=e.target===dialog;});
  dialog.addEventListener('click',e=>{if(escolhendo&&!(/** @type {Element} */(e.target)).closest('.bloco-mais')){escolhendo=null;pintar();}});
  dialog.addEventListener('click',e=>{if(fora&&e.target===dialog)fechar();});

  // Outra aba, navio que saiu ou aba que voltou a aparecer.
  window.addEventListener('storage',e=>{if(e.key===D.CHAVE||e.key===null){if(!painel)pintar();agendar();}});
  for(const nomeDele of ['vos-ship-removed','vos-fleet-updated'])window.addEventListener(nomeDele,()=>{if(!painel)pintar();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!painel)pintar();agendar();}});
  document.addEventListener('close',e=>{if(e.target!==dialog&&esperando)agendar();},true);
  window.vosBloco={abrir,fechar,conferir:agendar,passagem:abrirPassagem};
  if(automated)agendar();else setTimeout(agendar,1200);
})();
