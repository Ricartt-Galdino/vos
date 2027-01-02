// VOS · Aba Tampas: cole os prints Stow (descarga) e Current (carga) e veja quantas tampas abrir.
// As imagens são lidas aqui mesmo, no navegador, e não ficam guardadas: só o desenho das bays.
(()=>{
  'use strict';
  const {byId:$,el,btn,plural}=window.vosComum,T=window.vosTampas,CHAVE='vos-tampas-v1';
  const page=$('tampas-view'),LADOS=/** @type {const} */(['descarga','carga']);
  const NOME={descarga:'Descarga',carga:'Carga'},TELA={descarga:'Stow',carga:'Current'};
  const TINTA={rosa:'#f0abfc',amarelo:'#facc15',azul:'#3b82f6',verde:'#22c55e',vermelho:'#ef4444',laranja:'#f97316',ciano:'#06b6d4',roxo:'#8b5cf6'};
  /** @type {{lidas:Record<string,any>,divisoes:Record<string,number[]>,paradas:string[]|null}} */
  let st={lidas:{},divisoes:{},paradas:null},erro='',lendo=false;
  // Guardado enxuto: cada célula vira três números em vez de um registro.
  const cores=Object.keys(TINTA),guarda=b=>({...b,lido:undefined,conves:b.conves.map(c=>[c.x,c.y,cores.indexOf(c.cor)]),porao:b.porao.map(c=>[c.x,c.y,cores.indexOf(c.cor)])});
  const abre=b=>{const f=([x,y,c])=>({x,y,cor:cores[c]||'',rgb:TINTA[cores[c]]||''});return {...b,conves:b.conves.map(f),porao:b.porao.map(f)};};
  const troca=(lidas,f)=>Object.fromEntries(Object.entries(lidas).map(([k,l])=>[k,{...l,bays:l.bays.map(f)}]));
  function salvar(){
    try{if(Object.keys(st.lidas).length)localStorage.setItem(CHAVE,JSON.stringify({...st,lidas:troca(st.lidas,guarda)}));else localStorage.removeItem(CHAVE);}
    catch{window.vosEstado.notify?.('A leitura das tampas não coube neste navegador. Ela vale até fechar a página.');}
  }
  try{const v=JSON.parse(localStorage.getItem(CHAVE)||'null');if(v?.lidas)st={divisoes:{},paradas:null,...v,lidas:troca(v.lidas,abre)};}catch{/* leitura antiga ilegível: começa vazia */}

  async function receber(arquivos,lugar=''){
    const fotos=[...arquivos].filter(f=>f.type.startsWith('image/'));if(!fotos.length||lendo)return;
    lendo=true;erro='';desenhar();
    for(const foto of fotos.slice(0,2)){
      try{
        const bmp=await createImageBitmap(foto);
        if(bmp.width*bmp.height>40e6)throw Error('Imagem grande demais. Use o print da tela.');
        const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
        const x=/** @type {CanvasRenderingContext2D} */(c.getContext('2d',{willReadFrequently:true}));x.drawImage(bmp,0,0);bmp.close();
        const l=T.ler(x.getImageData(0,0,c.width,c.height)),onde=l.tipo||lugar||LADOS.find(k=>!st.lidas[k])||'descarga';
        // Print de outro navio: as cores e divisões ajustadas eram do anterior.
        const outro=st.lidas[onde==='carga'?'descarga':'carga'];
        if(!outro){st.divisoes={};}
        st.paradas=null;st.lidas[onde]={tipo:l.tipo,bays:l.bays.map(b=>abre(guarda(b)))};
      }catch(e){erro=e instanceof Error&&e.message||'Não consegui ler a imagem.';}
    }
    lendo=false;salvar();desenhar();
  }

  const NS='http://www.w3.org/2000/svg';
  const svg=(tipo,at)=>{const n=document.createElementNS(NS,tipo);for(const [k,v] of Object.entries(at))n.setAttribute(k,String(v));return n;};
  // Desenho de uma boca: só o que mexe fica colorido, e as tampas a abrir aparecem entre convés e porão.
  function desenho(h,lado,conta){
    const bays=h.bays[lado];if(!bays.length)return null;
    const b0=bays.find(b=>b.bay===h.boca)||bays[0],P=8,celulas=new Map(),parada=new Set(conta.cores.filter(c=>c.parada).map(c=>c.cor));
    // As duas bays da boca (40 e 20 pés) no mesmo desenho: vale a célula que mexe.
    for(const b of bays)for(const parte of ['conves','porao'])for(const c of b[parte]){const k=parte+Math.round(c.x*2)+','+c.y,v=celulas.get(k),mexe=c.cor&&!parada.has(c.cor);if(!v||mexe||!v.cor&&c.cor)if(!v?.mexe)celulas.set(k,{...c,parte,mexe});}
    const cs=[...celulas.values()],x0=Math.min(...cs.map(c=>c.x)),larg=(Math.max(...cs.map(c=>c.x))-x0+1)*P,alt=(Math.max(...cs.map(c=>c.y))+1.6)*P;
    const n=svg('svg',{viewBox:'-1 -1 '+(larg+2)+' '+(alt+2),width:larg+2,height:alt+2,role:'img','aria-label':NOME[lado]+' na bay '+h.titulo});
    for(const c of cs){
      const y=(c.y+(c.parte==='porao'?.6:0))*P,r=svg('rect',{x:(c.x-x0)*P,y,width:P,height:P,class:c.mexe?'tp-mexe tp-'+lado:c.cor?'tp-fica':'tp-vazia'});n.append(r);
    }
    T.limites(b0,T.lerDivisao(T.textoDivisao(h.divisao),b0)||T.divisao(b0)).forEach((l,i)=>{
      const t=h.tampas[i];n.append(svg('rect',{x:(l.de-x0)*P+1,y:b0.convesAte*P+2,width:(l.ate-l.de)*P-2,height:4.5,rx:1.5,class:t?.[lado]?'tp-tampa tp-abre':'tp-tampa'}));
    });
    const f=el('figure','','tp-fig');f.append(n,el('figcaption',NOME[lado]));return f;
  }
  const lugar=(i,n)=>n===1?'única':n===2?['esquerda','direita'][i]:n===3?['esquerda','centro','direita'][i]:(i+1)+'ª';
  function cartao(h,conta){
    const card=el('article','','tp-boca'),n=h.abrir.reduce((a,b)=>a+b,0),topo=el('header');
    topo.append(el('h3','Bay '+h.titulo),el('strong',plural(n,'tampa','tampas')));
    const figuras=el('div','','tp-figs');for(const l of LADOS){if(h.tampas.some(t=>t[l])){const f=desenho(h,l,conta);if(f)figuras.append(f);}}
    const lista=el('ul');
    h.tampas.forEach((t,i)=>{
      if(!h.abrir[i])return;
      const partes=LADOS.filter(l=>t[l]).map(l=>NOME[l].toLowerCase()+' '+t[l]),li=el('li');
      li.append(el('b',lugar(i,h.tampas.length)),document.createTextNode(' · no porão: '+partes.join(', ')));
      if(t.saiAntes)li.append(el('small',plural(t.saiAntes,'contêiner descarrega','contêineres descarregam')+' de cima dela antes.'));
      const preso=Math.max(t.emCima.descarga,t.emCima.carga);
      if(preso)li.append(el('small','Atenção: '+plural(preso,'contêiner que fica a bordo está','contêineres que ficam a bordo estão')+' em cima dela.','tp-alerta'));
      lista.append(li);
    });
    const pe=el('label','','tp-divisao'),campo=el('input'),total=h.base.partes.reduce((s,p)=>s+p.n,0);
    campo.value=T.textoDivisao(h.divisao);campo.inputMode='numeric';campo.autocomplete='off';campo.setAttribute('aria-label','Divisão das tampas da bay '+h.titulo);
    campo.onchange=()=>{
      const d=T.lerDivisao(campo.value,h.base);
      if(!d){campo.setCustomValidity('A soma precisa dar '+total+' fileiras.');campo.reportValidity();campo.oninput=()=>campo.setCustomValidity('');return;}
      // Navio costuma ter a mesma divisão nas bays da mesma largura: vale para todas elas.
      for(const o of conta.bocas)if(o.base.partes.length===h.base.partes.length&&T.lerDivisao(campo.value,o.base))st.divisoes[o.boca]=d;
      salvar();desenhar();
    };
    pe.append(el('span','Fileiras por tampa'),campo);pe.title='Da esquerda para a direita do desenho. Vale para todas as bays com '+total+' fileiras.';
    card.append(topo,figuras,lista,pe);return card;
  }
  function vaga(lado){
    const l=st.lidas[lado],box=el('div','','tp-vaga'+(l?' tp-lida':'')),entra=el('input');entra.type='file';entra.accept='image/*';entra.hidden=true;
    entra.onchange=()=>{receber(entra.files||[],lado);entra.value='';};
    const txt=el('div');txt.append(el('strong',NOME[lado]+' · '+TELA[lado]),el('span',l?'Imagem lida · '+l.bays.length+' bays':'Cole com Ctrl+V, arraste ou escolha o print'));
    const b=btn(l?'Trocar':'Escolher imagem',()=>entra.click(),'tp-botao');b.setAttribute('aria-label',(l?'Trocar':'Escolher')+' imagem de '+lado);
    box.append(txt,b,entra);
    box.ondragover=e=>{e.preventDefault();box.classList.add('tp-sobre');};box.ondragleave=()=>box.classList.remove('tp-sobre');
    box.ondrop=e=>{e.preventDefault();e.stopPropagation();receber(e.dataTransfer?.files||[],lado);};
    return box;
  }
  function desenhar(){
    const cab=el('div','','tp-cab'),tit=el('div');tit.append(el('h1','Tampas a abrir'),el('p','Cole os prints da tela "all bays": Stow é a descarga, Current é a carga.'));cab.append(tit);
    if(Object.keys(st.lidas).length)cab.append(btn('Limpar',()=>{st={lidas:{},divisoes:{},paradas:null};erro='';salvar();desenhar();},'tp-botao'));
    const vagas=el('div','','tp-vagas');vagas.append(...LADOS.map(vaga));
    const aviso=el('p',lendo?'Lendo a imagem…':erro,erro?'tp-erro':'tp-aviso');aviso.setAttribute('role','status');aviso.hidden=!lendo&&!erro;
    page.replaceChildren(cab,vagas,aviso);
    const tem=LADOS.filter(k=>st.lidas[k]);if(!tem.length)return;
    const c=T.calcular(st.lidas,{paradas:st.paradas||undefined,divisoes:st.divisoes});
    const faixa=el('section','','tp-total'),grande=el('div');
    grande.append(el('strong',plural(c.total,'tampa','tampas')),el('span',c.movimentos+' movimentos, contando abrir e fechar'));
    const nums=el('dl');for(const l of LADOS){const d=el('div');d.append(el('dt',NOME[l]),el('dd',st.lidas[l]?plural(c[l],'tampa','tampas'):'falta a imagem'));nums.append(d);}
    faixa.append(grande,nums);page.append(faixa);
    const notas=[];
    if(tem.length===2){
      const so=(a,b)=>st.lidas[a].bays.filter(x=>!st.lidas[b].bays.some(y=>y.bay===x.bay)).map(x=>x.bay),dif=[...new Set([...so('descarga','carga'),...so('carga','descarga')])];
      if(dif.length)notas.push(['As duas imagens têm bays diferentes ('+dif.join(', ')+'). Confira se são do mesmo navio.',true]);
    }
    if(c.dupla){const q=c.bocas.filter(h=>h.tampas.some(t=>t.descarga&&t.carga)).map(h=>h.titulo).join(', ');
      notas.push(['Descarga e carga na mesma tampa: bay '+q+'. Conta uma vez só. Se fechar entre uma e outra, são '+(c.total+c.dupla)+' tampas e '+(c.total+c.dupla)*2+' movimentos.']);}
    for(const [t,ruim] of notas)page.append(el('p',t,ruim?'tp-erro':'tp-nota'));
    const abertas=c.bocas.filter(h=>h.abrir.some(Boolean)),grade=el('div','','tp-grade');grade.append(...abertas.map(h=>cartao(h,c)));page.append(grade);
    const fechadas=c.bocas.filter(h=>!h.abrir.some(Boolean)&&(h.conves.descarga||h.conves.carga));
    if(fechadas.length)page.append(el('p','Só têm serviço no convés, não precisam abrir: bay '+fechadas.map(h=>h.titulo).join(', ')+'.','tp-nota'));
    const leg=el('fieldset','','tp-cores');leg.append(el('legend','Cores que mexem neste porto'));
    for(const q of c.cores){
      const r=el('label'),k=el('input'),p=el('i');k.type='checkbox';k.checked=!q.parada;p.style.background=TINTA[q.cor];
      k.onchange=()=>{const s=new Set(c.cores.filter(x=>x.parada).map(x=>x.cor));if(k.checked)s.delete(q.cor);else s.add(q.cor);st.paradas=[...s];salvar();desenhar();};
      r.append(k,p,document.createTextNode(q.cor));leg.append(r);
    }
    page.append(leg,el('p','A imagem não mostra a divisão das tampas. O VOS supõe 4 fileiras no centro e o resto nos lados: confira no plano do navio e corrija em "Fileiras por tampa", principalmente na proa.','tp-nota'));
  }
  page.ondragover=e=>e.preventDefault();page.ondrop=e=>{e.preventDefault();receber(e.dataTransfer?.files||[]);};
  document.addEventListener('paste',e=>{
    if(document.body.dataset.view!=='tampas'||document.querySelector('dialog[open]'))return;
    const fotos=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));
    if(fotos.length){e.preventDefault();receber(fotos);}
  });
  $('nav-tampas').onclick=()=>{window.vosEstado.showView('tampas');$('nav-tampas').scrollIntoView({block:'nearest',inline:'nearest'});window.scrollTo({top:0});};
  desenhar();
})();
