// VOS · Tampas a abrir, lidas das imagens do plano: Stow (descarga) e Current (carga).
// Só contas: recebe os pixels e devolve as bays, as células pintadas e as tampas. Não desenha nem grava.
(()=>{
  'use strict';
  /** @typedef {{x:number,y:number,w:number,h:number,n:number,coberta?:boolean}} Peca */
  // Algarismos do rótulo das bays, reduzidos a 5×8 tons (0 claro, 9 escuro).
  const DIGITOS=/*DIGITOS*/{'0':['0464114142340443303433034340441414204641','0465114143240343303433034240341414304652','0266415215250053500435004250051521502664'],'1':['1471022710117100171001710017101272189998','1471022710117100161001610016101272189998','1471022710116100161001610016101272189998','1471022610116100161001610016101272189998','1472022610116100161001610016101263179998','1471022610116100161001610016101272179998'],'2':['6897321235001360024402331243006421189987','6897321235001360024402331243106421189987'],'3':['6897321236001351455314554001372124778973','5897421235001351455314554001372123668974','5897321235001351455314554001372124668973','5897321235001351455314554001372123668973','6897321235001351455314554001372124668973'],'4':['0037101661043612315155473567850015100151','0036101661043512315155473567850015100151','0036101661043612315155473567850015100151','0026101661033512315155473567850015100151'],'5':['8998463211520007642045542003541245489741','8998463111520007642045542003541245489740','7898453211520006642045552003541135489751','7898553211520006642145552003541135489751','7998463211520006642045552003541245489741','7998453211520006642045552003541245489741'],'6':['0598246221530006454074563730465414517971','0598246221530006454174563730465414517971'],'7':['8999911136001330034102330043102530044200','7999311261002300042002400052002510044000','8999911136001330024102330043102530044200','7999311262002310042002410052002510044000'],'9':['2895153252720554555615545000531137249830','2895053262720555655625545000531137249830','2895153253620555555625545000541137249830','2895153253620554555615545000541137249830','2895153252620554555615545000531137249830']}/*FIM*/;
  const RUIM='A imagem perdeu nitidez e a contagem sairia errada. Use o print direto da tela (Win+Shift+S e Ctrl+V), não a foto enviada por mensagem.';
  // Junta pixels vizinhos que passam no teste. Devolve a caixa e o tamanho de cada grupo.
  /** @returns {Peca[]} */
  function pecas(mapa,W,H,diagonal){
    const visto=new Uint8Array(W*H),fila=new Int32Array(W*H),out=[];
    for(let s=0;s<W*H;s++){
      if(!mapa[s]||visto[s])continue;
      let a=0,b=0,x0=W,x1=0,y0=H,y1=0;fila[b++]=s;visto[s]=1;
      while(a<b){
        const p=fila[a++],x=p%W,y=(p-x)/W;
        if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          if(!dx&&!dy||!diagonal&&dx&&dy)continue;
          const u=x+dx,v=y+dy,q=v*W+u;
          if(u<0||v<0||u>=W||v>=H||visto[q]||!mapa[q])continue;
          visto[q]=1;fila[b++]=q;
        }
      }
      out.push({x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,n:b});
    }
    return out;
  }
  const moda=lista=>{const m=new Map();for(const v of lista)m.set(v,(m.get(v)||0)+1);return [...m].sort((a,b)=>b[1]-a[1])[0]?.[0];};
  const matiz=(r,g,b)=>{const M=Math.max(r,g,b),d=M-Math.min(r,g,b);if(!d)return 0;const h=M===r?(g-b)/d:M===g?2+(b-r)/d:4+(r-g)/d;return (h*60+360)%360;};
  const CORES=[[20,'vermelho'],[45,'laranja'],[75,'amarelo'],[165,'verde'],[190,'ciano'],[255,'azul'],[285,'roxo'],[335,'rosa'],[361,'vermelho']];
  const nomeCor=h=>CORES.find(([ate])=>h<ate)[1];
  // Cor de uma célula: a mais comum, sem contar letra, marca e fundo branco. Vazio quando não está pintada.
  function corDe(d,W,c,minimo=.3){
    const m=new Map();let total=0;
    for(let y=c.y;y<c.y+c.h;y++)for(let x=c.x;x<c.x+c.w;x++){
      const k=(y*W+x)*4,r=d[k],g=d[k+1],b=d[k+2];total++;
      if(Math.max(r,g,b)-Math.min(r,g,b)<70||Math.max(r,g,b)<110)continue;
      const nome=nomeCor(matiz(r,g,b)),o=m.get(nome)||{n:0,r:0,g:0,b:0};o.n++;o.r+=r;o.g+=g;o.b+=b;m.set(nome,o);
    }
    const [nome,o]=[...m].sort((a,b)=>b[1].n-a[1].n)[0]||[];
    return o&&o.n>total*minimo?{nome,rgb:'#'+[o.r,o.g,o.b].map(v=>Math.round(v/o.n).toString(16).padStart(2,'0')).join('')}:null;
  }
  // Reduz um algarismo à grade 5×8, pela média de escuro em cada pedaço.
  function reduz(d,W,c){
    const v=[];
    for(let j=0;j<8;j++)for(let i=0;i<5;i++){
      const xa=c.x+i*c.w/5,xb=c.x+(i+1)*c.w/5,ya=c.y+j*c.h/8,yb=c.y+(j+1)*c.h/8;let s=0,p=0;
      for(let y=Math.floor(ya);y<Math.ceil(yb);y++)for(let x=Math.floor(xa);x<Math.ceil(xb);x++){
        const peso=(Math.min(x+1,xb)-Math.max(x,xa))*(Math.min(y+1,yb)-Math.max(y,ya)),k=(y*W+x)*4;
        s+=peso*(255-(d[k]+d[k+1]+d[k+2])/3);p+=peso;
      }
      v.push(Math.round(s/p/255*9));
    }
    return v.join('');
  }
  function algarismo(v){
    let melhor='',menor=Infinity;
    for(const [n,modelos] of Object.entries(DIGITOS))for(const m of modelos){let e=0;for(let i=0;i<40;i++)e+=(+m[i]-+v[i])**2;if(e<menor){menor=e;melhor=n;}}
    return menor<420?melhor:'';
  }
  // Rótulos das bays: textos fora das células. Fica a posição e os dois primeiros algarismos.
  function rotulos(d,W,H,celulas,passo){
    const escuro=new Uint8Array(W*H);
    for(let p=0;p<W*H;p++)escuro[p]=(d[p*4]+d[p*4+1]+d[p*4+2])/3<170?1:0;
    // Tira as grades: o que sobra é texto.
    for(const c of celulas)for(let y=Math.max(0,c.y-2);y<Math.min(H,c.y+c.h+2);y++)for(let x=Math.max(0,c.x-2);x<Math.min(W,c.x+c.w+2);x++)escuro[y*W+x]=0;
    // Dois algarismos encostados viram uma peça larga: corta ao meio.
    const letras=pecas(escuro,W,H,true).filter(c=>c.h<=passo*1.5&&c.w<=passo*1.6&&c.h>=2).flatMap(c=>c.w>c.h*1.05&&c.h>=passo*.55?[{...c,w:Math.floor(c.w/2)},{...c,x:c.x+Math.ceil(c.w/2),w:Math.floor(c.w/2)}]:[c]).sort((a,b)=>a.x-b.x),linhas=[];
    for(const c of letras){
      const meio=c.y+c.h/2,l=linhas.find(l=>Math.abs(l.meio-meio)<passo*.5&&c.x-l.fim<passo*1.7&&c.x-l.fim>-passo*.6);
      if(l){
        const u=l.pecas.at(-1);
        // Algarismo partido em dois pedaços: junta quando um está em cima do outro.
        if(c.x<u.x+u.w-1){const x=Math.min(u.x,c.x),y=Math.min(u.y,c.y);u.w=Math.max(u.x+u.w,c.x+c.w)-x;u.h=Math.max(u.y+u.h,c.y+c.h)-y;u.x=x;u.y=y;}else l.pecas.push({...c});
        l.fim=Math.max(l.fim,c.x+c.w);
      }else linhas.push({meio,fim:c.x+c.w,pecas:[{...c}]});
    }
    return linhas.map(l=>{
      const altos=l.pecas.filter(c=>c.h>=passo*.55),[a,b]=altos;
      if(!a||!b||altos.length>7||l.fim-a.x>passo*7)return null;
      const lido=[a,b].map(c=>reduz(d,W,c));
      return {x:(a.x+l.fim)/2,y:a.y+a.h,bay:lido.map(algarismo).join(''),par:altos.length>3,lido};
    }).filter(Boolean);
  }
  // Stow e Current pela caixinha do canto: ciano na Stow, amarela na Current.
  function tipoDe(d,W,H,passo){
    let ciano=0,amarelo=0;
    for(let y=Math.floor(H-passo*3);y<H;y++)for(let x=0;x<Math.min(W,passo*9);x++){
      const k=(y*W+x)*4,r=d[k],g=d[k+1],b=d[k+2];
      if(r<90&&g>190&&b>190)ciano++;else if(r>190&&g>190&&b<90)amarelo++;
    }
    const minimo=passo*passo*2;
    return ciano>minimo&&ciano>amarelo?'descarga':amarelo>minimo&&amarelo>ciano?'carga':'';
  }
  /** Lê uma imagem. @param {{width:number,height:number,data:ArrayLike<number>}} img */
  function ler(img){
    const {width:W,height:H,data:d}=img,claro=new Uint8Array(W*H);
    for(let p=0;p<W*H;p++)claro[p]=Math.max(d[p*4],d[p*4+1],d[p*4+2])>=110?1:0;
    const quadrados=pecas(claro,W,H,false).filter(c=>c.w>=5&&c.w<=60&&Math.abs(c.w-c.h)<=Math.max(1,c.w*.2)&&c.n>c.w*c.h*.4);
    const lado=moda(quadrados.map(c=>c.w));
    let celulas=quadrados.filter(c=>Math.abs(c.w-lado)<=Math.max(1,lado*.15)&&Math.abs(c.h-lado)<=Math.max(1,lado*.15));
    if(celulas.length<60)throw Error('Não achei a grade das bays nesta imagem. Use a tela "all bays" inteira, sem reduzir.');
    // No print direto toda célula tem o mesmo tamanho. Se variam, a imagem foi reduzida, ampliada ou comprimida.
    const exatas=celulas.filter(c=>c.w===lado&&c.h===lado).length/celulas.length;
    // Compressão (foto de mensagem) suja o branco perto das linhas; no print ele é limpo.
    let sujo=0,branco=0;
    for(const c of celulas)for(let i=0;i<c.w;i++){const k=((c.y+1)*W+c.x+i)*4,m=Math.min(d[k],d[k+1],d[k+2]);if(m>200){branco++;if(m<248)sujo++;}}
    if(exatas<.95||sujo>branco*.1)throw Error(RUIM);
    const saltos=celulas.map(c=>{let m=Infinity;for(const o of celulas)if(o.x>c.x&&Math.abs(o.y-c.y)<2&&o.x-c.x<m)m=o.x-c.x;return m;}).filter(Number.isFinite),comum=moda(saltos)||lado,iguais=saltos.filter(v=>Math.abs(v-comum)<=comum*.15);
    // Média, e não o valor mais comum: com a tela ampliada a fileira pode ter 12,5 pixels.
    const passo=iguais.reduce((a,b)=>a+b,0)/iguais.length;
    // Blocos: células encostadas. Convés e porão ficam separados por um vão.
    const perto=new Map(),chave=(x,y)=>Math.round(x/passo)+','+Math.round(y/passo);
    celulas.forEach((c,i)=>{const k=chave(c.x,c.y);if(!perto.has(k))perto.set(k,[]);perto.get(k).push(i);});
    const dono=new Int32Array(celulas.length).fill(-1),blocos=[],folga=passo*.2;let furos=0;
    const vizinhos=i=>{
      const c=celulas[i],out=[];
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const x=c.x+dx*passo,y=c.y+dy*passo,gx=Math.round(x/passo),gy=Math.round(y/passo);
        for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++)for(const j of perto.get((gx+u)+','+(gy+v))||[])if(Math.abs(celulas[j].x-x)<=folga&&Math.abs(celulas[j].y-y)<=folga)out.push(j);
      }
      return out;
    };
    for(let i=0;i<celulas.length;i++){
      if(dono[i]>=0)continue;
      const lista=[i];dono[i]=blocos.length;
      for(let a=0;a<lista.length;a++)for(const j of vizinhos(lista[a]))if(dono[j]<0){dono[j]=blocos.length;lista.push(j);}
      const cs=lista.map(j=>celulas[j]);
      // Célula coberta por uma marca não fecha um quadrado: com três vizinhas em volta, entra no lugar dela.
      const tem=(x,y)=>cs.some(c=>Math.abs(c.x-x)<=folga&&Math.abs(c.y-y)<=folga),novas=[];
      for(const c of cs)for(const dx of [-passo,passo]){
        const x=c.x+dx,y=c.y;if(tem(x,y)||novas.some(n=>Math.abs(n.x-x)<=folga&&Math.abs(n.y-y)<=folga))continue;
        if([[passo,0],[-passo,0],[0,passo],[0,-passo]].filter(([u,v])=>tem(x+u,y+v)).length>=3)novas.push({...c,x,y,coberta:true});
      }
      cs.push(...novas);furos+=novas.length;
      blocos.push({cs,x0:Math.min(...cs.map(c=>c.x)),x1:Math.max(...cs.map(c=>c.x))+passo,y0:Math.min(...cs.map(c=>c.y)),y1:Math.max(...cs.map(c=>c.y))+passo});
    }
    const grandes=blocos.filter(b=>b.cs.length>=4);celulas=grandes.flatMap(b=>b.cs);
    // Imagem comprimida ou reduzida perde células: melhor recusar do que contar errado.
    if(furos>Math.max(4,celulas.length*.01))throw Error(RUIM);
    const nomes=rotulos(d,W,H,celulas,passo),porRotulo=new Map();
    // Cada bloco é da bay cujo rótulo está logo acima dele.
    let sobras=0;
    for(const b of grandes){
      const meio=(b.x0+b.x1)/2,acima=nomes.filter(r=>r.y<b.y0+passo*.3&&Math.abs(r.x-meio)<passo*8).sort((a,c)=>c.y-a.y);
      const r=acima.filter(r=>acima[0].y-r.y<passo*3).sort((a,c)=>Math.abs(a.x-meio)-Math.abs(c.x-meio))[0];
      if(r&&b.y0-r.y<passo*22){if(!porRotulo.has(r))porRotulo.set(r,[]);porRotulo.get(r).push(b);}else sobras++;
    }
    const bays=[];
    for(const [r,bs] of porRotulo){
      const topo=Math.min(...bs.map(b=>b.y0));if(topo-r.y>passo*4)continue;
      const conves=bs.filter(b=>b.y0-topo<passo*1.5).sort((a,b)=>a.x0-b.x0),porao=bs.filter(b=>!conves.includes(b)),x0=conves[0].x0;
      const fundo=Math.max(...conves.map(b=>b.y1)),arruma=lista=>lista.flatMap(b=>b.cs).map(c=>{
        const cor=corDe(d,W,c,c.coberta?.12:.3);return {x:+((c.x-x0)/passo).toFixed(1),y:Math.round((c.y-topo)/passo*2)/2,cor:cor?.nome||'',rgb:cor?.rgb||''};});
      bays.push({bay:r.bay,par:r.par,lido:r.lido,x:r.x,y:r.y,partes:conves.map(b=>({x:+((b.x0-x0)/passo).toFixed(1),n:Math.round((b.x1-b.x0)/passo)})),
        convesAte:Math.round((fundo-topo)/passo*2)/2,conves:arruma(conves),porao:arruma(porao)});
    }
    if(!bays.length)throw Error('Achei a grade, mas não os números das bays. Use a tela "all bays" inteira.');
    const lidos=bays.map(b=>b.bay).filter(Boolean),pares=bays.filter(b=>b.par&&b.bay).map(b=>+b.bay);
    // Número repetido ou bay de 40 pés fora da sequência: algum rótulo saiu errado.
    if(new Set(lidos).size!==lidos.length||bays.some(b=>!b.bay)||bays.some(b=>b.bay&&+b.bay%2===0)||!pares.length||sobras>4)throw Error(RUIM);
    return {tipo:tipoDe(d,W,H,passo),bays};
  }
  // Divisão que se vê no convés: 4 fileiras no centro e o resto repartido nos lados. Convés em duas partes: uma tampa em cada.
  function divisao(bay){
    if(bay.partes.length>1)return bay.partes.map(p=>p.n);
    const n=bay.partes[0].n;
    if(n<10)return [n];
    const lado=Math.floor((n-4)/2);return [lado,n-2*lado,lado];
  }
  // Divisão aprendida com o navio inteiro: onde termina uma tampa, a pilha costuma mudar (cheio ao lado de vazio,
  // fica a bordo ao lado do que mexe). Conta essas mudanças em cada vão e procura o par simétrico que mais se repete.
  function aprender(bays,paradas){
    const porLargura=new Map(),out=new Map();
    for(const b of bays)if(b.partes.length===1&&b.partes[0].n>=10){const n=b.partes[0].n;if(!porLargura.has(n))porLargura.set(n,[]);porLargura.get(n).push(b);}
    for(const [n,lista] of porLargura){
      const mostra=Array(n+1).fill(0);let uteis=0;
      for(const b of lista){
        const linhas=new Map(),muda=Array(n+1).fill(0);
        for(const parte of ['conves','porao'])for(const c of b[parte]){const k=parte+c.y;if(!linhas.has(k))linhas.set(k,[]);linhas.get(k)[Math.round(c.x)]=c.cor?paradas.has(c.cor)?'f':'m':'v';}
        for(const l of linhas.values())for(let i=1;i<n;i++)if(l[i-1]&&l[i]&&l[i-1]!==l[i])muda[i]++;
        // Cada bay vale um voto por vão, para uma bay cheia de degraus não mandar sozinha.
        let votou=false;for(let i=1;i<n;i++)if(muda[i]>=3){mostra[i]++;votou=true;}
        if(votou)uteis++;
      }
      const pares=[];for(let lado=3;lado<=(n-2)/2;lado++)pares.push({lado,votos:mostra[lado]+mostra[n-lado]});
      pares.sort((a,b)=>b.votos-a.votos);const [um,dois]=pares;
      if(um&&um.votos>=4&&um.votos>=(dois?.votos||0)*1.5)out.set(n,{divisao:[um.lado,n-2*um.lado,um.lado],bays:Math.round(um.votos/2),uteis});
    }
    return out;
  }
  const textoDivisao=d=>d.join('-');
  // "6-4-6" vale se somar as fileiras do convés.
  function lerDivisao(texto,bay){
    const d=(String(texto).match(/\d+/g)||[]).map(Number),n=bay.partes.reduce((s,p)=>s+p.n,0);
    return d.length&&d.every(v=>v>0)&&d.reduce((a,b)=>a+b,0)===n?d:null;
  }
  // Limites de cada tampa, em fileiras a partir da esquerda do desenho. O vão entre duas partes fica no meio.
  function limites(bay,d){
    const pos=[];for(const p of bay.partes)for(let i=0;i<p.n;i++)pos.push(p.x+i);
    const out=[];let a=0;
    for(const n of d){out.push({de:pos[a],ate:pos[a+n-1]+1});a+=n;}
    return out;
  }
  const tampaDe=(x,lims)=>{const m=x+.5;let k=0;while(k<lims.length-1&&m>(lims[k].ate+lims[k+1].de)/2)k++;return k;};
  // Bays da mesma boca: 03 (04) e 05 dividem as tampas. A bay sem par entra na que vem antes dela.
  function bocas(bays){
    const nums=new Map(bays.filter(b=>b.bay).map(b=>[+b.bay,b]));
    return b=>{const n=+b.bay,antes=nums.get(n-2);return b.bay&&!b.par&&antes?.par?antes.bay:b.bay;};
  }
  // Cor que não mexe: a que está nos mesmos lugares nas duas imagens. Com uma imagem só, o rosa.
  function coresParadas(leituras){
    const lugar=new Map(),conta=new Map();
    for(const [k,l] of leituras.entries())for(const b of l.bays)for(const p of ['conves','porao'])for(const c of b[p])if(c.cor){
      const q=conta.get(c.cor)||{n:0,iguais:0};q.n++;conta.set(c.cor,q);
      const id=[b.bay,p,Math.round(c.x),c.y,c.cor].join('|');
      if(k===0)lugar.set(id,1);else if(lugar.has(id))q.iguais+=2;
    }
    if(leituras.length<2)return conta.has('rosa')?['rosa']:[];
    return [...conta].filter(([,q])=>q.iguais>=q.n*.6).map(([c])=>c);
  }
  /**
   * Junta Stow e Current e diz que tampas abrir.
   * @param {{descarga?:any,carga?:any}} lidas
   * @param {{paradas?:string[],divisoes?:Record<string,number[]>}} [opcoes]
   */
  function calcular(lidas,opcoes={}){
    const lados=/** @type {('descarga'|'carga')[]} */(['descarga','carga']).filter(k=>lidas[k]),paradas=new Set(opcoes.paradas||coresParadas(lados.map(k=>lidas[k])));
    // Uma célula vermelha ou laranja sozinha é o cursor de seleção da tela, não um contêiner.
    if(!opcoes.paradas)for(const cor of ['vermelho','laranja'])if(lados.every(k=>lidas[k].bays.reduce((s,b)=>s+[...b.conves,...b.porao].filter(c=>c.cor===cor).length,0)<2))paradas.add(cor);
    const mapa=new Map(),semNome=[];
    for(const lado of lados){
      const boca=bocas(lidas[lado].bays);
      for(const b of lidas[lado].bays){
        if(!b.bay){semNome.push({lado,bay:b});continue;}
        const nome=boca(b);
        if(!mapa.has(nome))mapa.set(nome,{boca:nome,titulo:'',ordem:+nome,bays:{descarga:[],carga:[]},tampas:[],divisao:[]});
        mapa.get(nome).bays[lado].push(b);
      }
    }
    const lista=[...mapa.values()].sort((a,b)=>a.ordem-b.ordem),aprendida=aprender(lados.flatMap(k=>lidas[k].bays),paradas);
    // Contêiner que fica a bordo mas muda de lugar entre as duas imagens: é remoção, e no porão também pede tampa.
    const fixos=Object.fromEntries(lados.map(k=>[k,new Map(lidas[k].bays.map(b=>[b.bay,new Set(['conves','porao'].flatMap(p=>b[p].filter(c=>paradas.has(c.cor)).map(c=>p+Math.round(c.x)+','+c.y)))]))]));
    const mudou=(lado,bay,parte,c)=>{const o=fixos[lado==='carga'?'descarga':'carga']?.get(bay);return !!o&&!o.has(parte+Math.round(c.x)+','+c.y);};
    for(const h of lista){
      const todas=[...h.bays.descarga,...h.bays.carga],base=todas.find(b=>b.bay===h.boca)||todas[0];
      const irma=todas.find(b=>b.bay!==h.boca);
      h.titulo=h.boca+(base.par?' ('+String(+h.boca+1).padStart(2,'0')+')':'')+(irma?' / '+irma.bay:'');
      h.base=base;const propria=opcoes.divisoes?.[h.boca];
      const certa=propria&&lerDivisao(textoDivisao(propria),base),achada=base.partes.length===1&&aprendida.get(base.partes[0].n);
      h.divisao=certa||achada&&achada.divisao||divisao(base);
      h.origem=certa?'sua':achada?'desenho':base.partes.length>1?'partes':'suposta';h.votos=achada?achada.bays:0;
      h.tampas=h.divisao.map(()=>({descarga:0,carga:0,emCima:{descarga:0,carga:0},saiAntes:0,entraDepois:0,remocao:0}));h.remocaoConves=0;
      h.conves={descarga:0,carga:0};
      for(const lado of lados)for(const b of h.bays[lado]){
        const lims=limites(b,lerDivisao(textoDivisao(h.divisao),b)||divisao(b)),alvo=x=>h.tampas[Math.min(tampaDe(x,lims),h.tampas.length-1)];
        for(const c of b.porao)if(c.cor){if(!paradas.has(c.cor))alvo(c.x)[lado]++;else if(mudou(lado,b.bay,'porao',c))alvo(c.x).remocao++;}
        for(const c of b.conves)if(c.cor){
          if(!paradas.has(c.cor)){h.conves[lado]++;alvo(c.x)[lado==='descarga'?'saiAntes':'entraDepois']++;}
          else if(mudou(lado,b.bay,'conves',c))h.remocaoConves++;else alvo(c.x).emCima[lado]++;
        }
      }
      h.abrir=h.tampas.map(t=>t.descarga||t.carga||t.remocao?1:0);
    }
    const soma=f=>lista.reduce((s,h)=>s+h.tampas.filter(f).length,0),partes=(lado,parte)=>lidas[lado]?lidas[lado].bays.reduce((s,b)=>s+b[parte].filter(c=>c.cor&&!paradas.has(c.cor)).length,0):0;
    const total=soma(t=>t.descarga||t.carga||t.remocao),dupla=soma(t=>t.descarga&&t.carga),cores=new Map();
    for(const lado of lados)for(const b of lidas[lado].bays)for(const c of [...b.conves,...b.porao])if(c.cor){const o=cores.get(c.cor)||{cor:c.cor,rgb:c.rgb,n:0,parada:paradas.has(c.cor)};o.n++;cores.set(c.cor,o);}
    return {bocas:lista,total,movimentos:total*2,descarga:soma(t=>t.descarga),carga:soma(t=>t.carga),dupla,semNome,
      cores:[...cores.values()].sort((a,b)=>b.n-a.n),conteineres:{descarga:partes('descarga','conves')+partes('descarga','porao'),carga:partes('carga','conves')+partes('carga','porao')}};
  }
  const lugar=(i,n)=>n===1?'':n===2?['esquerda','direita'][i]:n===3?['esquerda','centro','direita'][i]:(i+1)+'ª';
  // A ordem do serviço numa bay: limpar em cima, abrir, porão, fechar, convés.
  function passos(h){
    const abre=h.tampas.map((t,i)=>({...t,i})).filter(t=>h.abrir[t.i]),s=k=>abre.reduce((n,t)=>n+t[k],0),cn=n=>n+(n===1?' contêiner':' contêineres');
    const nomes=abre.map(t=>lugar(t.i,h.tampas.length)).filter(Boolean),quais=nomes.length?' ('+nomes.join(' e ')+')':'',preso=abre.reduce((n,t)=>n+Math.max(t.emCima.descarga,t.emCima.carga),0),out=[];
    if(s('saiAntes'))out.push('Descarregar '+cn(s('saiAntes'))+' de cima da tampa');
    if(preso)out.push('!Tirar de cima '+cn(preso)+' que '+(preso===1?'fica':'ficam')+' a bordo');
    out.push('Abrir '+abre.length+(abre.length===1?' tampa':' tampas')+quais);
    if(s('descarga'))out.push('Descarregar '+cn(s('descarga'))+' do porão');
    if(s('remocao'))out.push('!Conferir remoção no porão: contêiner de bordo muda de lugar');
    if(s('carga'))out.push('Carregar '+cn(s('carga'))+' no porão');
    out.push('Fechar');
    if(s('entraDepois'))out.push('Carregar '+cn(s('entraDepois'))+' em cima da tampa');
    return out;
  }
  // Cruza o plano com as tampas já lançadas no navio. saldo: resultado de hatchBalances.
  function andamento(conta,saldo){
    const de=new Map();for(const h of conta.bocas)for(const b of [...h.bays.descarga,...h.bays.carga]){de.set(+b.bay,h.boca);if(b.par)de.set(+b.bay+1,h.boca);}
    const feitas=new Map(),fora=[];
    for(const b of saldo.bays){
      const boca=de.get(+b.bay),h=conta.bocas.find(h=>h.boca===boca),precisa=h?h.abrir.reduce((a,v)=>a+v,0):0,abertas=b.opened+(b.initial||0);if(!abertas&&!b.closed)continue;
      if(!precisa){if(abertas)fora.push({bay:b.bay,abertas});continue;}
      const o=feitas.get(boca)||{abertas:0,agora:0,precisa};o.abertas+=abertas;o.agora+=b.open;feitas.set(boca,o);
    }
    return {feitas,fora,abertas:[...feitas.values()].reduce((s,o)=>s+Math.min(o.abertas,o.precisa),0)};
  }
  window.vosTampas={passos,andamento,aprender,ler,calcular,divisao,lerDivisao,textoDivisao,limites};
})();
