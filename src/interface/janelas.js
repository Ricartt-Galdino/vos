// VOS · Telas que abrem sobre Lançamentos. São só dois jeitos, para ninguém ter que arrumar janela:
//  1. Tela: abre na frente, centralizada, com o fundo apagado. Esc, × ou um clique fora voltam.
//     Telas que se completam dividem o mesmo quadro: a leitura do N4 à esquerda e a investigação à direita.
//  2. Gaveta (Bloco da operação): encosta na direita e fica aberta enquanto a pessoa trabalha.
// O que estiver pela metade nunca se perde nem pergunta: fica guardado num botão, para retomar.
// Aqui não entra regra da operação nem dado do navio. Perguntas curtas continuam modais (showModal).
(()=>{
  'use strict';
  const {tag,el,btn}=window.vosComum,Est=window.vosEstado;
  const ESTREITA=800,PAR=1000,GAVETA_LARGA=1180,MEIA=600;
  const limite=(n,a,b)=>Math.max(a,Math.min(b,n)),html=document.documentElement;
  // niveis: uma tela por cima da outra, a última é a da frente. As que dividem o quadro estão no mesmo nível.
  const lista=[],niveis=[];
  let ativa=null,serie=0;
  const empilhado=()=>innerWidth<=ESTREITA;
  const modal=()=>document.querySelector('dialog[open]:not(.em-janela)');
  const dentro=n=>lista.find(j=>j.moldura.contains(n))||null;
  const gaveta=()=>lista.find(j=>j.o.gaveta)||null;
  const caminhos={x:'M6 6l12 12M18 6 6 18',lado:'M4 5h16v14H4zM12 5v14',abre:'M15 5l-7 7 7 7M20 5v14',fecha:'M9 5l7 7-7 7M4 5v14'};
  const desenho=d=>{const s=tag('span','jan-icone');s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+caminhos[d]+'"/></svg>';return s;};
  function nomear(b,nome){b.title=nome;b.setAttribute('aria-label',nome);}
  function botao(icone,nome,run,cls=''){const b=btn('',run,'jan-botao '+cls);b.append(desenho(icone));nomear(b,nome);return b;}

  const fundo=tag('div','jan-fundo'),guardadas=tag('div','jan-guardadas');
  fundo.hidden=true;guardadas.hidden=true;guardadas.setAttribute('role','status');
  document.body.append(fundo,guardadas);

  // ---- Lugar de cada uma ----
  const faixa=w=>Math.round(limite(w*.3,420,520));
  function area(){
    const w=html.clientWidth||innerWidth,h=innerHeight;
    if(empilhado())return {x:0,y:0,w,h};
    // Com a gaveta aberta e espaço sobrando, a tela fica ao lado dela. Sem espaço, a gaveta passa por cima.
    const g=gaveta(),tira=g&&!g.larga&&w-faixa(w)>=PAR+40?faixa(w):0;
    return {x:16,y:12,w:w-tira-32,h:h-24};
  }
  const detalheDe=n=>n.js.filter(j=>j.o.coluna!=='leitura').at(-1)||null;
  const larguraDetalhe=a=>Math.round(limite(a.w*.3,430,500));
  // O que cabe à vista em um nível, da esquerda para a direita. Em tela estreita, só a última aberta.
  function vistas(n,a=area()){
    if(empilhado()||a.w<PAR)return [n.js.at(-1)];
    const d=detalheDe(n),l=n.js.filter(j=>j.o.coluna==='leitura').sort((x,y)=>x.id-y.id).slice(0,2);
    if(!d||!l.length)return d?[d]:l;
    if(l.length===2&&a.w-larguraDetalhe(a)<2*MEIA)return [l.includes(d.o.junto)?d.o.junto:l[0],d];
    return [...l,d];
  }
  function por(j,x,y,w,h,pos){
    const s=j.moldura.style,antes=j.x;
    s.left=x+'px';s.top=y+'px';s.width=w+'px';s.height=h+'px';j.moldura.dataset.pos=pos;j.x=x;
    // Quando a investigação chega, a leitura desliza para o lado em vez de pular.
    if(antes!=null&&Math.abs(antes-x)>4&&!empilhado()&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      j.moldura.animate?.([{transform:'translateX('+(antes-x)+'px)'},{transform:'none'}],{duration:180,easing:'cubic-bezier(.2,.7,.2,1)'});
  }
  function arrumar(){
    const a=area(),g=gaveta(),w=html.clientWidth||innerWidth;
    niveis.forEach((n,i)=>{
      const v=vistas(n,a);
      for(const j of n.js){j.moldura.classList.toggle('jan-atras',!v.includes(j));j.moldura.style.zIndex=String(50+i*2);}
      if(empilhado()){por(v[0],0,0,a.w,a.h,'cheia');return;}
      const d=v.length>1&&v.at(-1).o.coluna!=='leitura'?v.at(-1):null,resto=v.filter(j=>j!==d),wd=d?larguraDetalhe(a):0;
      const cada=Math.floor(Math.min(resto.length>1?900:resto[0].o.larg||900,(a.w-wd)/resto.length)),total=cada*resto.length+wd;
      const h=Math.round(Math.min(a.h,Math.max(...v.map(j=>j.o.alt||680)))),y=Math.round(a.y+(a.h-h)/2);
      let x=Math.round(a.x+(a.w-total)/2);
      v.forEach((j,k)=>{const lw=j===d?wd:cada;por(j,x,y,lw,h,v.length===1?'so':k===0?'inicio':k===v.length-1?'fim':'meio');x+=lw;});
    });
    fundo.hidden=!niveis.length;fundo.style.zIndex=String(47+niveis.length*2);
    const empurra=!!g&&!g.larga&&w-faixa(w)>=1280;
    document.body.classList.toggle('com-gaveta',empurra);html.style.setProperty('--gaveta',empurra?faixa(w)+'px':'0px');
    if(g){
      const alto=empilhado()?0:Math.max(0,Math.round(document.querySelector('body>header')?.getBoundingClientRect().bottom||0)),lw=empilhado()||g.cheia?w:Math.min(g.larga?GAVETA_LARGA:faixa(w),w-40),s=g.moldura.style;
      s.zIndex='95';s.left=w-lw+'px';s.top=alto+'px';s.width=lw+'px';s.height=innerHeight-alto+'px';g.moldura.dataset.pos=empilhado()?'cheia':'gaveta';
    }
    for(const j of lista)j.o.aoArrumar?.(j);
  }
  function pintar(){for(const j of lista)j.moldura.classList.toggle('jan-ativa',j===ativa);}

  // ---- Foco ----
  const focavel=n=>n?.isConnected&&n!==document.body&&n.getClientRects().length>0&&!n.closest('.jan-atras');
  function ativar(j,focar=true){
    ativa=j;pintar();
    if(!j||!focar||j.moldura.contains(document.activeElement))return;
    if(focavel(j.foco))j.foco.focus({preventScroll:true});
    if(!j.moldura.contains(document.activeElement))j.miolo().focus({preventScroll:true});
  }
  const frente=()=>niveis.length?vistas(niveis.at(-1)).at(-1):null;

  // ---- Abrir, mostrar, guardar e fechar ----
  function entrar(j){
    if(j.o.gaveta)return;
    const par=j.o.junto,n=par&&lista.includes(par)&&par.nivel;
    if(n){while(niveis.at(-1)!==n)fecharNivel(niveis.at(-1));n.js.push(j);j.nivel=n;}
    else{j.nivel={js:[j]};niveis.push(j.nivel);}
  }
  function sair(j){
    const n=j.nivel;if(!n)return;
    n.js.splice(n.js.indexOf(j),1);j.nivel=null;j.x=null;if(!n.js.length)niveis.splice(niveis.indexOf(n),1);
  }
  function fecharNivel(n){for(const j of n.js.slice().reverse())j.fechar();}
  function mostrar(j){
    if(!lista.includes(j))return;
    const estava=j.guardada;
    if(estava){j.guardada=false;j.dialogo.classList.remove('nao-prende');j.moldura.classList.remove('jan-guardada');entrar(j);pintarGuardadas();}
    else if(j.nivel){
      const n=j.nivel;while(niveis.at(-1)!==n)fecharNivel(niveis.at(-1));
      n.js.push(...n.js.splice(n.js.indexOf(j),1));
    }
    arrumar();ativar(j);if(estava)j.o.aoVoltar?.();
  }
  // Pela metade: sai da frente com tudo o que foi digitado e deixa um botão para retomar.
  function guardar(j){
    if(j.guardada||!lista.includes(j))return;
    const tinha=ativa===j||j.moldura.contains(document.activeElement);
    sair(j);j.guardada=true;j.dialogo.classList.add('nao-prende');j.moldura.classList.add('jan-guardada');pintarGuardadas();arrumar();
    if(tinha)devolverFoco(j);
  }
  function pintarGuardadas(){
    const l=lista.filter(j=>j.guardada);guardadas.hidden=!l.length;
    guardadas.replaceChildren(...l.map(j=>{
      const box=tag('div','jan-guardada-item'),abre=btn('',()=>{if(!modal())mostrar(j);},'jan-retomar'),fora=btn('Descartar',()=>j.fechar(true),'jan-descartar');
      abre.append(el('b','Retomar'),el('span',j.curto));abre.title='Ficou pela metade e não foi lançado. Clique para continuar';
      fora.title='Apagar o que ficou pela metade';box.append(abre,fora);return box;
    }));
  }
  function devolverFoco(j){
    ativa=null;
    const f=frente();if(f)return ativar(f);
    if(focavel(j.volta)&&!dentro(j.volta)){pintar();return j.volta.focus({preventScroll:true});}
    if(j.o.devolver?.())return pintar();
    pintar();
    if(document.body.dataset.view==='phrases')/** @type {HTMLElement|null} */(document.querySelector('#phrase-hours [aria-pressed=true]'))?.focus({preventScroll:true});
    if(dentro(document.activeElement))/** @type {HTMLElement} */(document.activeElement).blur();
  }
  // × da leitura fecha o quadro todo; o da coluna ao lado fecha só ela.
  function fecharPeloX(j){
    const n=j.nivel;
    if(n&&j.o.coluna==='leitura'&&vistas(n).length>1&&vistas(n)[0]===j)return fecharNivel(n);
    j.fechar();
  }
  // Esc volta um passo: primeiro a coluna da direita, depois a leitura.
  function escapar(j){
    const alvo=j.o.gaveta?j:frente();
    if(alvo&&!alvo.o.aoEscapar?.())alvo.fechar();
  }
  function criar(dialogo,o){
    const moldura=tag('section','janela '+(o.classe||'')),topo=tag('div','jan-topo'),nome=tag('div','jan-nome'),texto=el('strong'),detalhe=el('small'),botoes=tag('div','jan-botoes'),corpo=tag('div','jan-corpo');
    const j={id:++serie,o,dialogo,moldura,topo,nivel:null,x:null,guardada:false,larga:!!o.larga,cheia:false,foco:null,curto:'',volta:document.activeElement,
      miolo:()=>/** @type {HTMLElement} */(corpo.querySelector('[data-foco]')||moldura),
      rotular,fechar,guardar:()=>guardar(j),mostrar:()=>mostrar(j),ativa:()=>ativa===j,
      visivel:()=>lista.includes(j)&&!j.guardada&&!j.moldura.classList.contains('jan-atras'),
      alargar(sim){j.larga=sim;arrumar();},
      // Só por um momento, como para ver uma foto: usa a largura toda e depois volta à que estava.
      ocupar(sim){if(j.cheia!==sim){j.cheia=sim;arrumar();}}};
    const morada=dialogo.parentNode;moldura.tabIndex=-1;moldura.dataset.tipo=o.tipo;nome.append(texto,detalhe);
    topo.append(o.topo||nome);if(o.acoes)botoes.append(...o.acoes);
    botoes.append(botao('x','Fechar (Esc)',()=>fecharPeloX(j),'jan-fechar'));
    topo.append(botoes);corpo.append(dialogo);moldura.append(topo,corpo);
    function rotular({titulo,curto=titulo,detalhe:mais='',cor=''}){
      texto.textContent=titulo;detalhe.textContent=mais;moldura.setAttribute('aria-label',titulo);dialogo.setAttribute('aria-label',titulo);
      j.curto=curto;moldura.style.setProperty('--cor',cor||'transparent');if(j.guardada)pintarGuardadas();
    }
    function limpar(){
      if(!lista.includes(j))return;
      const tinha=ativa===j||moldura.contains(document.activeElement);
      lista.splice(lista.indexOf(j),1);sair(j);
      dialogo.removeEventListener('close',aoFechar);dialogo.classList.remove('em-janela','nao-prende');
      // Tela única volta para onde morava e continua pronta para a próxima vez.
      if(o.unica)(morada?.isConnected?morada:document.body).append(dialogo);
      moldura.remove();pintarGuardadas();arrumar();
      if(tinha)devolverFoco(j);else pintar();
      o.aoFechar?.();
    }
    const aoFechar=()=>{if(!dialogo.open)limpar();};
    // forcar: a tela já decidiu fechar. Sem isso, o que está pela metade fica guardado.
    function fechar(forcar=false){
      if(!lista.includes(j))return true;
      if(!forcar&&o.podeFechar?.()){guardar(j);return false;}
      dialogo.close();limpar();return true;
    }
    dialogo.addEventListener('close',aoFechar);
    moldura.addEventListener('focusin',e=>{if(!/** @type {Element} */(e.target).closest('.jan-botoes'))j.foco=e.target;if(ativa!==j)ativar(j,false);});
    moldura.addEventListener('pointerdown',()=>{if(ativa!==j)ativar(j,false);},true);
    moldura.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
      e.preventDefault();e.stopPropagation();if(!e.repeat)escapar(j);
    });
    return j;
  }
  // coluna: 'leitura' fica à esquerda, 'detalhe' à direita. junto: divide o quadro com esta. gaveta: encosta na direita.
  // A gaveta e o que está guardado levam a classe nao-prende: os atalhos da tabela seguem valendo.
  // chave evita duas iguais. podeFechar devolve texto quando há algo pela metade.
  function abrir(dialogo,o){
    const igual=o.chave&&lista.find(j=>j.o.chave===o.chave);
    if(igual){dialogo.open=true;mostrar(igual);return igual;}
    const j=criar(dialogo,o);
    lista.push(j);entrar(j);dialogo.classList.add('em-janela');if(o.gaveta)dialogo.classList.add('nao-prende');dialogo.open=true;
    j.rotular(o);document.body.append(j.moldura);arrumar();
    ativar(j);o.aoAbrir?.(j);return j;
  }

  // ---- Página, tamanho da tela e teclado ----
  fundo.addEventListener('click',()=>{if(niveis.length)fecharNivel(niveis.at(-1));});
  fundo.addEventListener('wheel',e=>e.preventDefault(),{passive:false});
  document.addEventListener('focusin',e=>{
    const n=/** @type {HTMLElement} */(e.target);if(dentro(n)||n.closest('dialog'))return;
    // Com uma tela na frente, o que está atrás do fundo apagado não recebe o teclado.
    if(niveis.length&&!modal()&&n.closest('main,body>header'))return ativar(frente());
    if(ativa){ativa=null;pintar();}
  });
  document.addEventListener('pointerdown',e=>{const n=/** @type {Element} */(e.target);if(ativa&&n!==fundo&&!dentro(n)&&!n.closest?.('dialog')){ativa=null;pintar();}},true);
  let quadro=0;
  window.addEventListener('resize',()=>{
    if(quadro||!lista.length)return;
    const run=()=>{quadro=0;arrumar();};
    quadro=typeof requestAnimationFrame==='function'?requestAnimationFrame(run):+setTimeout(run,0);
  });
  document.addEventListener('keydown',e=>{
    if(!niveis.length&&!ativa||modal()||e.defaultPrevented||e.isComposing)return;
    const aqui=document.activeElement,daVez=ativa?.o.gaveta?ativa:frente();
    // Redesenhar uma tela pode tirar o foco do que foi clicado. O Esc continua sendo da que está na frente.
    if(e.key==='Escape'&&!e.repeat&&(!aqui||aqui===document.body)){e.preventDefault();e.stopPropagation();return escapar(daVez);}
    if(e.key!=='Tab'||!niveis.length||e.ctrlKey||e.altKey||gaveta()?.moldura.contains(aqui))return;
    // Tab dá a volta dentro da tela da frente.
    const alvos=vistas(niveis.at(-1)).flatMap(j=>[...j.moldura.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex="0"]')]).filter(n=>!(/** @type {any} */(n)).disabled&&n.tabIndex>=0&&n.getClientRects().length);
    if(!alvos.length)return;
    const i=alvos.indexOf(aqui),ponta=e.shiftKey?i<=0:i===alvos.length-1;
    if(!ponta||i<0&&dentro(aqui)&&!e.shiftKey)return;
    e.preventDefault();/** @type {HTMLElement} */(e.shiftKey?alvos.at(-1):alvos[0]).focus();
  },true);
  (Est.pendingEdits??=[]).push(()=>lista.some(j=>!!j.o.podeFechar?.()));
  const de=dialogo=>lista.find(j=>j.dialogo===dialogo)||null;
  const visivel=dialogo=>!!de(dialogo)?.visivel();
  // Depois de levar a pessoa a um lugar da página, o quadro sai da frente.
  function ceder(dialogo){const j=de(dialogo);if(j?.nivel)fecharNivel(j.nivel);else j?.fechar();}
  // Refaz o miolo quando os dados mudam, uma vez só por rajada. Escondida, espera voltar.
  function acompanhar(dialogo,eventos,fn){
    let t=0,sujo=false;
    const run=()=>{if(!dialogo.open){sujo=false;return;}if(!visivel(dialogo)){sujo=true;return;}sujo=false;const y=dialogo.scrollTop;fn();dialogo.scrollTop=y;};
    for(const e of eventos)window.addEventListener(e,()=>{if(!dialogo.open)return;clearTimeout(t);t=+setTimeout(run,180);});
    return ()=>{if(sujo)run();};
  }
  window.vosJanelas={de,visivel,ceder,acompanhar,abrir,modal,dentro,lista:()=>lista.slice(),visiveis:()=>lista.filter(j=>j.visivel()),empilhado,desenho,botao,cabeAoLado:()=>!empilhado()&&area().w>=2*MEIA};
})();
