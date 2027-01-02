// VOS · Aba Tampas: cole os prints Stow (descarga) e Current (carga) e veja quantas tampas abrir.
// As imagens são lidas aqui mesmo, no navegador, e não ficam guardadas: só o desenho das bays.
(()=>{
  'use strict';
  const {byId:$,el,btn,plural,read}=window.vosComum,T=window.vosTampas,CHAVE='vos-tampas-v1',MEMORIA='vos-tampas-navios-v1';
  const page=$('tampas-view'),LADOS=/** @type {const} */(['descarga','carga']);
  const NOME={descarga:'Descarga',carga:'Carga'},TELA={descarga:'Stow',carga:'Current'};
  const TINTA={rosa:'#f0abfc',amarelo:'#facc15',azul:'#3b82f6',verde:'#22c55e',vermelho:'#ef4444',laranja:'#f97316',ciano:'#06b6d4',roxo:'#8b5cf6'};
  /** @type {{lidas:Record<string,any>,divisoes:Record<string,number[]>,paradas:string[]|null,navio?:string}} */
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

  // Formato do navio: bays e fileiras. Muda de navio, muda o formato.
  const forma=l=>l.bays.map(b=>b.bay+':'+b.conves.length+':'+b.porao.length).sort().join(' ');
  // Assinatura curta do formato, para lembrar as divisões corrigidas de cada navio.
  const marca=l=>{let h=5381;for(const c of forma(l))h=(h*33^c.charCodeAt(0))>>>0;return h.toString(36);};
  function lembrar(){
    const l=LADOS.map(k=>st.lidas[k]).find(Boolean);if(!l)return;
    try{const m=read(MEMORIA);m[marca(l)]={d:st.divisoes,t:Date.now()};localStorage.setItem(MEMORIA,JSON.stringify(Object.fromEntries(Object.entries(m).sort((a,b)=>b[1].t-a[1].t).slice(0,40))));}catch{/* sem espaço: vale só agora */}
  }
  async function receber(arquivos){
    const fotos=[...arquivos].filter(f=>f.type.startsWith('image/'));if(!fotos.length||lendo)return;
    lendo=true;erro='';desenhar();
    for(const foto of fotos.slice(0,2)){
      try{
        const bmp=await createImageBitmap(foto);
        if(bmp.width*bmp.height>40e6)throw Error('Imagem grande demais. Use o print da tela.');
        const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
        const x=/** @type {CanvasRenderingContext2D} */(c.getContext('2d',{willReadFrequently:true}));x.drawImage(bmp,0,0);bmp.close();
        const l=T.ler(x.getImageData(0,0,c.width,c.height)),onde=l.tipo||LADOS.find(k=>!st.lidas[k])||'descarga',par=onde==='carga'?'descarga':'carga';
        // Print de outro navio: o que estava na tela era do anterior e sai, com os ajustes dele.
        const antes=st.lidas[onde]||st.lidas[par];
        if(antes&&forma(antes)!==forma(l))st={lidas:{},divisoes:{},paradas:null};
        // Navio já visto: volta com a divisão que a pessoa corrigiu da outra vez.
        const sabe=read(MEMORIA)[marca(l)];if(sabe&&!Object.keys(st.divisoes).length)st.divisoes={...sabe.d};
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
  function cartao(h,conta,feito){
    const card=el('article','','tp-boca'),n=h.abrir.reduce((a,b)=>a+b,0),topo=el('header');
    topo.append(el('h3','Bay '+h.titulo),el('strong',plural(n,'tampa','tampas')));
    const sinal=feito?el('p',feito.agora?plural(feito.agora,'tampa aberta agora','tampas abertas agora'):feito.abertas>=n?'✓ Já abriu e fechou':feito.abertas+' de '+n+' já abriu',feito.agora?'tp-chip tp-agora':'tp-chip'):null;
    const figuras=el('div','','tp-figs');for(const l of LADOS){if(h.tampas.some(t=>t[l]||t.remocao)){const f=desenho(h,l,conta);if(f)figuras.append(f);}}
    const lista=el('ol');
    for(const p of T.passos(h))lista.append(el('li',p.replace(/^!/,''),p[0]==='!'?'tp-alerta':''));
    const pe=el('label','','tp-divisao'),campo=el('input'),total=h.base.partes.reduce((s,p)=>s+p.n,0);
    campo.value=T.textoDivisao(h.divisao);campo.inputMode='numeric';campo.autocomplete='off';campo.setAttribute('aria-label','Divisão das tampas da bay '+h.titulo);
    campo.onchange=()=>{
      const d=T.lerDivisao(campo.value,h.base);
      if(!d){campo.setCustomValidity('A soma precisa dar '+total+' fileiras.');campo.reportValidity();campo.oninput=()=>campo.setCustomValidity('');return;}
      // Navio costuma ter a mesma divisão nas bays da mesma largura: vale para todas elas.
      for(const o of conta.bocas)if(o.base.partes.length===h.base.partes.length&&T.lerDivisao(campo.value,o.base))st.divisoes[o.boca]=d;
      lembrar();salvar();desenhar();
    };
    pe.append(el('span','Fileiras por tampa'),campo);pe.title='Da esquerda para a direita do desenho. Vale para todas as bays com '+total+' fileiras.';
    pe.append(el('small',{sua:'corrigida por você',desenho:'deduzida do desenho',partes:'convés em partes',suposta:'suposta, confira'}[h.origem],h.origem==='suposta'?'tp-alerta':''));
    card.append(topo,...(sinal?[sinal]:[]),figuras,lista,pe);return card;
  }
  // Uma área só: cada print é reconhecido pela caixinha do canto, em qualquer ordem.
  function area(){
    const box=el('div','','tp-vaga'+(LADOS.every(k=>st.lidas[k])?' tp-lida':'')),entra=el('input'),txt=el('div'),tem=LADOS.filter(k=>st.lidas[k]),falta=LADOS.find(k=>!st.lidas[k]);
    entra.type='file';entra.accept='image/*';entra.multiple=true;entra.hidden=true;entra.onchange=()=>{receber(entra.files||[]);entra.value='';};
    txt.append(el('strong',!tem.length?'Cole aqui os dois prints com Ctrl+V':falta?'Agora cole o print '+TELA[falta]+' ('+NOME[falta].toLowerCase()+')':'Os dois prints foram lidos'),
      el('span',falta?'Em qualquer ordem: o VOS reconhece qual é a descarga e qual é a carga. Também dá para arrastar.':'Para outro navio, é só colar os prints novos.'));
    const chips=el('div','','tp-chips');
    for(const k of tem)chips.append(el('span','✓ '+NOME[k]+' · '+TELA[k],'tp-chip'));
    // Sem a caixinha no print, o lado foi suposto: a pessoa pode trocar.
    if(tem.some(k=>!st.lidas[k].tipo))chips.append(btn('Inverter descarga e carga',()=>{st.lidas=Object.fromEntries(tem.map(k=>[k==='carga'?'descarga':'carga',st.lidas[k]]));salvar();desenhar();},'tp-botao'));
    if(tem.length)txt.append(chips);
    box.append(txt,btn('Escolher imagens',()=>entra.click(),'tp-botao'),entra);
    box.ondragover=e=>{e.preventDefault();box.classList.add('tp-sobre');};box.ondragleave=()=>box.classList.remove('tp-sobre');
    return box;
  }
  // Navio do VOS a que o plano pertence. Só escolhe sozinho quando os totais batem com o previsto.
  function cruzar(c){
    const Fro=window.vosFrota,frota=Fro.fleet().filter(s=>s.name?.trim());if(!frota.length)return null;
    const perto=(a,b)=>a>0&&b>0&&Math.abs(a-b)<=Math.max(2,b*.03),iguais=frota.filter(s=>perto(s.predicted?.DISCH,c.conteineres.descarga)&&perto(s.predicted?.LOAD,c.conteineres.carga));
    const ship=frota.find(s=>s.id===st.navio)||(st.navio===undefined&&iguais.length===1?iguais[0]:null);
    const faixa=el('div','','tp-navio'),rotulo=el('label'),sel=el('select');sel.append(new Option('Escolha o navio',''),...frota.map(s=>new Option(s.name,s.id)));sel.value=ship?.id||'';
    sel.onchange=()=>{st.navio=sel.value;salvar();desenhar();};rotulo.append(el('span','Comparar com o VOS de'),sel);faixa.append(rotulo);page.append(faixa);
    if(!ship)return null;
    const saldo=window.vosOcorrencias.hatchBalances(window.vosRegistros.records(ship),Fro.initialHatches(ship.id),Fro.bayFor(ship.id)),a=T.andamento(c,saldo);
    faixa.append(el('span',a.abertas+' de '+c.total+' já abertas pelos lançamentos'));
    if(a.fora.length)faixa.append(el('span','Aberta fora do plano: bay '+a.fora.map(f=>f.bay).join(', '),'tp-alerta'));
    if(saldo.unknown)faixa.append(el('span','Há lançamento de tampa sem bay','tp-alerta'));
    if(LADOS.every(k=>st.lidas[k])&&ship.predicted?.HCM!==c.movimentos)faixa.append(btn('Usar '+c.movimentos+' como previsto de tampas',()=>{
      const s=Fro.fleet().find(s=>s.id===ship.id);if(!s)return;
      window.vosEstado.notify(window.vosEstado.updateShip(s.id,{predicted:{...s.predicted,HCM:c.movimentos}})?'Previsto de tampas do '+s.name+': '+c.movimentos+'.':'Não foi possível salvar o previsto.');desenhar();
    },'tp-botao'));
    return a;
  }
  function desenhar(){
    const cab=el('div','','tp-cab'),tit=el('div');tit.append(el('h1','Tampas a abrir'),el('p','Pelos prints Stow (descarga) e Current (carga) da tela "all bays".'));cab.append(tit);
    if(Object.keys(st.lidas).length)cab.append(btn('Limpar',()=>{st={lidas:{},divisoes:{},paradas:null};erro='';salvar();desenhar();},'tp-botao'));
    const aviso=el('p',lendo?'Lendo a imagem…':erro,erro?'tp-erro':'tp-aviso');aviso.setAttribute('role','status');aviso.hidden=!lendo&&!erro;
    page.replaceChildren(cab,area(),aviso);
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
    const navio=cruzar(c),feitas=navio?.feitas;
    const abertas=c.bocas.filter(h=>h.abrir.some(Boolean)),grade=el('div','','tp-grade');grade.append(...abertas.map(h=>cartao(h,c,feitas?.get(h.boca))));page.append(grade);
    const fechadas=c.bocas.filter(h=>!h.abrir.some(Boolean)&&(h.conves.descarga||h.conves.carga));
    if(fechadas.length)page.append(el('p','Só têm serviço no convés, não precisam abrir: bay '+fechadas.map(h=>h.titulo).join(', ')+'.','tp-nota'));
    const mexidos=c.bocas.filter(h=>h.remocaoConves);if(mexidos.length)page.append(el('p','Contêiner de bordo muda de lugar no convés (possível remoção): bay '+mexidos.map(h=>h.titulo).join(', ')+'.','tp-nota'));
    const leg=el('fieldset','','tp-cores');leg.append(el('legend','Cores que mexem neste porto'));
    for(const q of c.cores){
      const r=el('label'),k=el('input'),p=el('i');k.type='checkbox';k.checked=!q.parada;p.style.background=TINTA[q.cor];
      k.onchange=()=>{const s=new Set(c.cores.filter(x=>x.parada).map(x=>x.cor));if(k.checked)s.delete(q.cor);else s.add(q.cor);st.paradas=[...s];salvar();desenhar();};
      r.append(k,p,document.createTextNode(q.cor));leg.append(r);
    }
    page.append(leg,el('p','A divisão das tampas não vem escrita no print: o VOS deduz pelo jeito que as pilhas mudam nas bays. Se corrigir em "Fileiras por tampa", ele lembra quando este navio voltar.','tp-nota'));
  }
  page.ondragover=e=>e.preventDefault();page.ondrop=e=>{e.preventDefault();page.querySelector('.tp-sobre')?.classList.remove('tp-sobre');receber(e.dataTransfer?.files||[]);};
  document.addEventListener('paste',e=>{
    if(document.body.dataset.view!=='tampas'||document.querySelector('dialog[open]'))return;
    const fotos=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));
    if(fotos.length){e.preventDefault();receber(fotos);}
  });
  // Volta à aba com os lançamentos de agora.
  window.addEventListener('vos-view',e=>{if(/** @type {CustomEvent} */(e).detail==='tampas'&&!lendo)desenhar();});
  $('nav-tampas').onclick=()=>{window.vosEstado.showView('tampas');$('nav-tampas').scrollIntoView({block:'nearest',inline:'nearest'});window.scrollTo({top:0});};
  desenhar();
})();
