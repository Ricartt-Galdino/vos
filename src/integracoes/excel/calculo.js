// VOS · Resultado das fórmulas da própria planilha, para o arquivo baixado já abrir com os números.
// O Excel não calcula nada no Modo de Exibição Protegido: mostra o último resultado guardado no arquivo.
// Aqui as fórmulas são lidas da planilha e só o resultado guardado é atualizado. Nenhuma fórmula muda, e o
// Excel continua recalculando tudo ao abrir. Fórmula que não se sabe resolver fica como estava.
(()=>{
  'use strict';
  class Falha{constructor(code){this.code=code;}}
  const erro=Object.fromEntries(['#DIV/0!','#VALUE!','#N/A','#NUM!','#REF!','#NAME?','#NULL!'].map(c=>[c,new Falha(c)]));
  const VALUE=erro['#VALUE!'],DIV=erro['#DIV/0!'],NA=erro['#N/A'],NUM=erro['#NUM!'],REF=erro['#REF!'];
  // Sem suporte: não é um erro do Excel. A célula e quem depende dela ficam com o valor antigo.
  const desconhecida=why=>{throw Object.assign(Error(why),{semSuporte:true});};
  class Faixa{constructor(sh,r1,c1,r2,c2){Object.assign(this,{sh,r1,c1,r2,c2});}get rows(){return this.r2-this.r1+1;}get cols(){return this.c2-this.c1+1;}at(i,j){return valor(this.sh,this.r1+i,this.c1+j);}}
  class Matriz{constructor(rows,cols,data){Object.assign(this,{rows,cols,data});}at(i,j){return this.data[i*this.cols+j];}}
  const varios=v=>v instanceof Faixa||v instanceof Matriz,erra=v=>v instanceof Falha;
  const entidades={lt:'<',gt:'>',quot:'"',apos:"'",amp:'&'};
  const texto=s=>s.replace(/\r\n?/g,'\n').replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi,(_,h,d,n)=>n?entidades[n]:String.fromCodePoint(h?parseInt(h,16):+d));
  const xml=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const colunaDe=s=>{let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;return n;};
  const id=(r,c)=>r*1000+c;

  // ---- Conversões, como no Excel em português ----
  const curto=x=>Number(x.toPrecision(15));
  function numero(v){
    if(typeof v==='number')return v;if(v==null)return 0;if(typeof v==='boolean')return +v;if(erra(v))return v;
    const s=v.trim();let m;
    if(/^[-+]?(\d+([.,]\d*)?|[.,]\d+)(e[-+]?\d+)?$/i.test(s))return Number(s.replace(',','.'));
    if((m=/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(s)))return (+m[1]*3600+ +m[2]*60+(+m[3]||0))/86400;
    if((m=/^(\d+(?:[.,]\d+)?)%$/.exec(s)))return Number(m[1].replace(',','.'))/100;
    return VALUE;
  }
  function escrita(v){
    if(v==null)return '';if(typeof v==='boolean')return v?'VERDADEIRO':'FALSO';
    if(typeof v!=='number')return v;
    const s=String(curto(v));return (s.includes('e')&&Math.abs(v)<1?curto(v).toFixed(20).replace(/0+$/,''):s).replace('.',',');
  }
  function logico(v){
    if(typeof v==='boolean')return v;if(erra(v))return v;if(v==null)return false;if(typeof v==='number')return v!==0;
    const s=v.toUpperCase();return s==='TRUE'||s==='VERDADEIRO'?true:s==='FALSE'||s==='FALSO'?false:VALUE;
  }
  const arredonda=(x,n)=>{const k=10**n,y=curto(Math.abs(x)*k);return Math.sign(x)*Math.floor(y+.5)/k;};
  const dois=n=>String(n).padStart(2,'0');
  function formato(x,f){
    let m;
    if((m=/^0(?:\.(0+))?(%?)$/.exec(f)))return arredonda(m[2]?x*100:x,m[1]?.length||0).toFixed(m[1]?.length||0).replace('.',',')+m[2];
    if(x<0)desconhecida('TEXT negativo');
    const total=Math.floor(curto(x*86400)+1e-6),min=Math.floor(total/60);
    if(f==='[h]:mm')return Math.floor(min/60)+':'+dois(min%60);
    const d=new Date(Date.UTC(1899,11,30)+Math.floor(min/1440)*864e5),h=Math.floor(min/60)%24;
    const parts={'hh:mm':()=>dois(h)+':'+dois(min%60),'dd/mm':()=>dois(d.getUTCDate())+'/'+dois(d.getUTCMonth()+1),'dd/mm/yyyy':()=>dois(d.getUTCDate())+'/'+dois(d.getUTCMonth()+1)+'/'+d.getUTCFullYear()};
    const out=f.split(' ').map(p=>parts[p]?.());
    return out.some(p=>p===undefined)?desconhecida('TEXT '+f):out.join(' ');
  }
  const ordem=v=>typeof v==='number'?0:typeof v==='string'?1:2;
  function compara(a,b){
    if(a==null)a=typeof b==='string'?'':typeof b==='boolean'?false:0;
    if(b==null)b=typeof a==='string'?'':typeof a==='boolean'?false:0;
    if(ordem(a)!==ordem(b))return ordem(a)-ordem(b);
    if(typeof a==='string'){a=a.toLowerCase();b=b.toLowerCase();return a===b?0:a<b?-1:1;}
    if(typeof a==='number'){a=curto(a);b=curto(b);}
    return a===b?0:a<b?-1:1;
  }
  function criterio(c){
    if(erra(c)||varios(c))desconhecida('critério');
    let op='=',alvo=c;
    if(typeof c==='string'){const m=/^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(c);op=m[1]||'=';alvo=m[2];const n=alvo.trim()===''?VALUE:numero(alvo);if(!erra(n))alvo=n;}
    if(alvo==null)alvo=0;
    if(typeof alvo==='number')return v=>{
      if(op==='<>')return !(typeof v==='number'&&compara(v,alvo)===0);
      if(typeof v!=='number')return op==='='&&typeof v==='string'&&numero(v)===alvo;
      const d=compara(v,alvo);return op==='='?d===0:op==='<'?d<0:op==='>'?d>0:op==='<='?d<=0:d>=0;
    };
    if(op!=='='&&op!=='<>')desconhecida('critério '+op);
    if(alvo==='')return op==='='?v=>v==null||v==='':v=>v!=null&&v!=='';
    const re=new RegExp('^'+alvo.replace(/~([*?~])|([*?])|[.+^${}()|[\]\\]/g,(s,esc,w)=>esc?'\\'+esc:w==='*'?'[\\s\\S]*':w==='?'?'[\\s\\S]':'\\'+s)+'$','i');
    const bate=v=>typeof v==='string'&&re.test(v);return op==='='?bate:v=>!bate(v);
  }

  // ---- Células: calculadas quando alguém precisa, uma vez só ----
  function valor(sh,r,c){
    const cell=sh.cells.get(id(r,c));if(!cell)return null;
    if(cell.estado===2)return cell.v;
    if(cell.estado===3)desconhecida('depende');
    if(cell.estado===1)desconhecida('circular');
    cell.estado=1;
    try{
      let v=cell.run({sh,r,c,dr:cell.dr,dc:cell.dc,arr:cell.arr});
      v=varios(v)?cell.arr?v.at(0,0):unico(v,{sh,r,c}):v;
      cell.v=v??0;cell.estado=2;return cell.v;
    }catch(e){cell.estado=3;if(!e.semSuporte&&!(e instanceof RangeError))throw e;throw e.semSuporte?e:Object.assign(Error('fundo'),{semSuporte:true});}
  }
  function unico(v,e){
    if(v instanceof Matriz)return v.at(0,0);
    if(!(v instanceof Faixa))return v;
    if(v.rows===1&&v.cols===1)return v.at(0,0);
    if(v.cols===1&&e.r>=v.r1&&e.r<=v.r2)return v.at(e.r-v.r1,0);
    if(v.rows===1&&e.c>=v.c1&&e.c<=v.c2)return v.at(0,e.c-v.c1);
    return VALUE;
  }
  // Aplica f a valores simples ou, em fórmula de matriz, posição por posição.
  function cada(e,args,f){
    if(e.arr&&args.some(a=>varios(a)&&a.rows*a.cols>1)){
      const rows=Math.max(...args.map(a=>varios(a)?a.rows:1)),cols=Math.max(...args.map(a=>varios(a)?a.cols:1)),data=[];
      for(let i=0;i<rows;i++)for(let j=0;j<cols;j++)data.push(f(...args.map(a=>!varios(a)?a:a.rows>1&&i>=a.rows||a.cols>1&&j>=a.cols?NA:a.at(a.rows>1?i:0,a.cols>1?j:0))));
      return new Matriz(rows,cols,data);
    }
    return f(...args.map(a=>unico(a,e)));
  }
  const conta=f=>(a,b)=>{const x=numero(a);if(erra(x))return x;const y=numero(b);return erra(y)?y:f(x,y);};
  // O Excel zera a sobra de arredondamento só quando a soma ou subtração é a última conta da fórmula.
  const soma=(x,y)=>{const r=x+y;return r!==0&&Math.abs(r)<Math.max(Math.abs(x),Math.abs(y))*1.6e-15?0:r;};
  const relacao=f=>(a,b)=>erra(a)?a:erra(b)?b:f(compara(a,b));
  const operadores={'+':conta((x,y)=>x+y),'-':conta((x,y)=>x-y),'*':conta((x,y)=>x*y),'/':conta((x,y)=>y===0?DIV:x/y),'^':conta((x,y)=>x**y),
    '&':(a,b)=>erra(a)?a:erra(b)?b:escrita(a)+escrita(b),
    '=':relacao(d=>d===0),'<>':relacao(d=>d!==0),'<':relacao(d=>d<0),'>':relacao(d=>d>0),'<=':relacao(d=>d<=0),'>=':relacao(d=>d>=0)};

  const finais=new Map([[operadores['+'],conta(soma)],[operadores['-'],conta((x,y)=>soma(x,-y))]]);

  function* itens(v){for(let i=0;i<v.rows;i++)for(let j=0;j<v.cols;j++)yield v.at(i,j);}
  // Números de uma lista de argumentos: em faixa, texto e vazio não contam; solto, texto vira número.
  function numeros(args){
    const out=[];
    for(const a of args){
      if(varios(a)){for(const v of itens(a)){if(erra(v))return v;if(typeof v==='number')out.push(v);}continue;}
      if(a===undefined||a===null){out.push(0);continue;}
      const n=numero(a);if(erra(n))return n;out.push(n);
    }
    return out;
  }
  const lista=f=>(e,a)=>{const n=numeros(a);return erra(n)?n:f(n);};
  // Função de valores simples: erro em qualquer argumento passa adiante.
  const simples=f=>(e,a)=>cada(e,a,(...v)=>v.find(erra)||f(...v));
  const matematica=f=>simples((...v)=>{const n=v.map(numero);return n.find(erra)||f(...n);});
  const juntos=todos=>(e,a)=>{
    let r=todos;
    for(const x of a)for(const v of varios(x)?itens(x):[x]){
      if(varios(x)&&(v==null||typeof v==='string'))continue;
      const b=logico(v);if(erra(b))return b;r=todos?r&&b:r||b;
    }
    return r;
  };
  function somases(alvo,pares){
    const testes=pares.map(([f,c])=>[f,criterio(c)]);let t=0;const base=testes[0][0];
    for(let i=0;i<base.rows;i++)for(let j=0;j<base.cols;j++){
      if(!testes.every(([f,ok])=>ok(f.at(i,j))))continue;
      const v=valor(alvo.sh,alvo.r1+i,alvo.c1+j);if(erra(v))return v;if(typeof v==='number')t+=v;
    }
    return t;
  }
  const faixa=v=>v instanceof Faixa?v:desconhecida('faixa');
  const ordenado=maior=>(e,[f,k])=>{const n=numeros([f]);k=numero(unico(k,e));if(erra(n))return n;if(erra(k))return k;n.sort((a,b)=>maior?b-a:a-b);return n[Math.ceil(k)-1]??NUM;};
  const funcoes={
    SUM:lista(n=>n.reduce((a,b)=>a+b,0)),MIN:lista(n=>n.length?Math.min(...n):0),MAX:lista(n=>n.length?Math.max(...n):0),
    COUNT:(e,a)=>{let n=0;for(const x of a)if(varios(x)){for(const v of itens(x))if(typeof v==='number')n++;}else if(!erra(numero(x)))n++;return n;},
    COUNTA:(e,a)=>{let n=0;for(const x of a)for(const v of varios(x)?itens(x):[x])if(v!=null)n++;return n;},
    COUNTIF:(e,[f,c])=>{const ok=criterio(unico(c,e));let n=0;for(const v of itens(f))if(ok(v))n++;return n;},
    SUMIF:(e,[f,c,s])=>somases(faixa(s||f),[[faixa(f),unico(c,e)]]),
    SUMIFS:(e,[s,...p])=>{const pares=[];for(let i=0;i<p.length;i+=2)pares.push([faixa(p[i]),unico(p[i+1],e)]);return somases(faixa(s),pares);},
    SUMPRODUCT:(e,a)=>{
      if(a.length===1&&!varios(a[0]))return typeof a[0]==='number'||erra(a[0])?a[0]:0;
      const [b]=a;if(a.some(x=>!varios(x)||x.rows!==b.rows||x.cols!==b.cols))return VALUE;let t=0;
      for(let i=0;i<b.rows;i++)for(let j=0;j<b.cols;j++){let p=1;for(const x of a){const v=x.at(i,j);if(erra(v))return v;p*=typeof v==='number'?v:0;}t+=p;}
      return t;
    },
    AND:juntos(true),OR:juntos(false),NOT:simples(v=>{const b=logico(v);return erra(b)?b:!b;}),
    ROUND:matematica(arredonda),INT:matematica(x=>Math.floor(curto(x))),ABS:matematica(Math.abs),MOD:matematica((x,y)=>y===0?DIV:x-y*Math.floor(curto(x/y))),
    ROUNDUP:matematica((x,n)=>Math.sign(x)*Math.ceil(curto(Math.abs(x)*10**n))/10**n),
    TIME:matematica((h,m,s)=>{const t=Math.trunc(h)*3600+Math.trunc(m)*60+Math.trunc(s);return t<0?NUM:t%86400/86400;}),
    N:(e,[v])=>{v=unico(v,e);return erra(v)||typeof v==='number'?v:v===true?1:0;},
    ISNUMBER:(e,a)=>cada(e,a,v=>typeof v==='number'),ISERROR:(e,a)=>cada(e,a,erra),
    VALUE:simples(numero),LEN:simples(v=>escrita(v).length),SEARCH:simples((q,v,n=1)=>{
      const i=Math.trunc(numero(n))-1,t=escrita(v),m=i<0||i>t.length?null:new RegExp(escrita(q).replace(/~([?*~])|([?*])|[.+^${}()|[\]\\]/g,(x,lit,cor)=>lit?'\\'+lit:cor?(cor==='?'?'[^]':'[^]*?'):'\\'+x),'i').exec(t.slice(i));
      return m?m.index+i+1:VALUE;}),TRIM:simples(v=>escrita(v).trim().replace(/ +/g,' ')),UPPER:simples(v=>escrita(v).toUpperCase()),
    LEFT:simples((v,n=1)=>[...escrita(v)].slice(0,numero(n)).join('')),RIGHT:simples((v,n=1)=>{const s=[...escrita(v)];return s.slice(Math.max(0,s.length-numero(n))).join('');}),REPT:simples((v,n)=>escrita(v).repeat(Math.max(0,Math.trunc(numero(n))))),
    CONCATENATE:simples((...v)=>v.map(escrita).join('')),
    FIXED:simples((v,n=2)=>{v=numero(v);n=numero(n);if(erra(v))return v;const [a,b]=arredonda(v,n).toFixed(n).split('.');return a.replace(/\B(?=(\d{3})+$)/g,'.')+(b?','+b:'');}),
    TEXT:simples((v,f)=>{const n=numero(v);return erra(n)?escrita(v):formato(n,f);}),
    TEXTJOIN:(e,[sep,skip,...a])=>{const out=[];for(const x of a)for(const v of varios(x)?itens(x):[x]){if(erra(v))return v;const s=escrita(v);if(s!==''||!logico(skip))out.push(s);}return out.join(escrita(unico(sep,e)));},
    ISFORMULA:(e,[f])=>{
      faixa(f);const tem=(i,j)=>!!f.sh.cells.get(id(f.r1+i,f.c1+j))?.formula;
      if(!e.arr||f.rows*f.cols===1)return tem(0,0);
      return new Matriz(f.rows,f.cols,Array.from({length:f.rows*f.cols},(_,n)=>tem(Math.floor(n/f.cols),n%f.cols)));
    },
    ROW:(e,[f])=>{if(!f)return e.r;faixa(f);return e.arr&&f.rows>1?new Matriz(f.rows,1,Array.from({length:f.rows},(_,i)=>f.r1+i)):f.r1;},
    INDEX:(e,[f,i,j])=>{
      if(!varios(f))return f;
      i=numero(unico(i,e));j=j===undefined?undefined:numero(unico(j,e));if(erra(i))return i;if(erra(j))return j;
      if(j===undefined&&Math.trunc(i)===0)return f;
      if(j===undefined)[i,j]=f.rows===1&&f.cols>1?[1,i]:[i,1];
      i=Math.trunc(i);j=Math.trunc(j);if(i<1||j<1)desconhecida('INDEX inteiro');
      if(i>f.rows||j>f.cols)return REF;
      return f instanceof Faixa?new Faixa(f.sh,f.r1+i-1,f.c1+j-1,f.r1+i-1,f.c1+j-1):f.at(i-1,j-1);
    },
    MATCH:(e,[v,f,t])=>{
      if(numero(unico(t??1,e))!==0)desconhecida('MATCH aproximado');
      v=unico(v,e);if(erra(v))return v;if(v==null)v=0;
      const ok=typeof v==='string'&&/[*?~]/.test(v)?criterio('='+v):x=>x!=null&&ordem(x)===ordem(v)&&!erra(x)&&compara(x,v)===0;
      let n=0;for(const x of itens(f)){n++;if(ok(x))return n;}return NA;
    },
    SMALL:ordenado(false),LARGE:ordenado(true),
    OFFSET:(e,[f,r,c,h,w])=>{
      const n=[r,c,h??f.rows,w??f.cols].map(x=>numero(unico(x,e)));const bad=n.find(erra);if(bad)return bad;
      const r1=f.r1+n[0],c1=f.c1+n[1];return n[2]<1||n[3]<1||r1<1||c1<1?REF:new Faixa(f.sh,r1,c1,r1+n[2]-1,c1+n[3]-1);
    }
  };
  // IF e IFERROR só calculam o lado escolhido.
  const preguicosas={
    IF:(e,[c,a,b])=>{
      const t=c(e),sim=()=>a?a(e):0,nao=()=>b?b(e):false;
      if(e.arr&&varios(t)&&t.rows*t.cols>1)return cada(e,[t,sim(),nao()],(q,x,y)=>{const l=logico(q);return erra(l)?l:l?x:y;});
      const l=logico(unico(t,e));return erra(l)?l:l?sim():nao();
    },
    IFERROR:(e,[a,b])=>{
      const v=a(e);
      if(e.arr&&varios(v)&&v.rows*v.cols>1)return cada(e,[v,b(e)],(x,y)=>erra(x)?y:x);
      const u=unico(v,e);return erra(u)?b(e):u??0;
    }
  };

  // ---- Leitura da fórmula ----
  const fichas=/\s*(?:("(?:[^"]|"")*")|(#(?:DIV\/0!|VALUE!|N\/A|NUM!|REF!|NAME\?|NULL!))|((?:'(?:[^']|'')+'|[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*)!)|(\$?[A-Z]{1,3}\$?\d+)(?![\w(.])|(\d+(?:\.\d*)?(?:E[-+]?\d+)?|\.\d+)|([A-Za-zÀ-ÿ_][\wÀ-ÿ.]*)|(<=|>=|<>|[-+*\/^&=<>(),:%]))/gy;
  function compila(src,ctx){
    const t=[];fichas.lastIndex=0;
    while(fichas.lastIndex<src.length){
      if(/^\s*$/.test(src.slice(fichas.lastIndex)))break;
      const m=fichas.exec(src);if(!m)desconhecida('fórmula');
      const k=[1,2,3,4,5,6,7].find(i=>m[i]!==undefined);t.push([k,m[k]]);
    }
    let p=0;const op=s=>t[p]?.[0]===7&&t[p][1]===s,come=s=>op(s)?(p++,true):false,exige=s=>{if(!come(s))desconhecida('fórmula');};
    const nivel=(proximo,...ops)=>()=>{
      let a=proximo();
      while(t[p]?.[0]===7&&ops.includes(t[p][1])){const f=operadores[t[p++][1]],x=a,y=proximo();a=e=>cada(e,[x(e),y(e)],f);const ultima=finais.get(f);if(ultima)a.final=e=>cada(e,[x(e),y(e)],ultima);}
      return a;
    };
    const celula=(folha,s)=>{
      const m=/^(\$?)([A-Z]+)(\$?)(\d+)$/.exec(s),c=colunaDe(m[2]),r=+m[4],sh=folha===undefined?null:ctx.sheets.get(folha.replace(/^'|'$/g,'').replace(/''/g,"'").toUpperCase());
      if(sh===undefined)desconhecida('aba');
      return e=>[sh||e.sh,r+(m[3]?0:e.dr),c+(m[1]?0:e.dc)];
    };
    function referencia(){
      let folha;if(t[p]?.[0]===3)folha=t[p++][1].slice(0,-1);
      if(t[p]?.[0]!==4)desconhecida('referência');
      return celula(folha,t[p++][1]);
    }
    // Nome definido na planilha: do livro todo ou só de uma aba.
    function nomeado(s,folha){
      const nome=folha!==undefined&&ctx.nomes.get((folha+'!'+s).toUpperCase())||ctx.nomes.get(s.toUpperCase());if(!nome)desconhecida('nome '+s);
      return e=>(nome.run??=compila(nome.src,ctx))({...e,dr:0,dc:0});
    }
    function base(){
      const [k,s]=t[p]||[];
      if(k===1){p++;const v=s.slice(1,-1).replace(/""/g,'"');return ()=>v;}
      if(k===2){p++;return ()=>erro[s];}
      if(k===5){p++;const v=Number(s);return ()=>v;}
      if(k===3&&t[p+1]?.[0]===6){p++;return nomeado(t[p++][1],s.slice(0,-1).replace(/^'|'$/g,'').replace(/''/g,"'"));}
      if(k===3||k===4){
        const a=referencia();
        if(come(':')){
          // O fim da faixa pode ser um INDEX: soma até a linha em que se está.
          const fim=t[p]?.[0]===6?base():null,b=fim?e=>{const v=fim(e);return erra(v)?v:(faixa(v),[v.sh,v.r1,v.c1]);}:referencia();
          return e=>{const [sh,r1,c1]=a(e),y=b(e);if(erra(y))return y;const [,r2,c2]=y;return new Faixa(sh,Math.min(r1,r2),Math.min(c1,c2),Math.max(r1,r2),Math.max(c1,c2));};
        }
        return e=>{const [sh,r,c]=a(e);return new Faixa(sh,r,c,r,c);};
      }
      if(k===6){
        p++;
        if(!come('(')){
          if(/^(TRUE|FALSE)$/i.test(s)){const v=/^t/i.test(s);return ()=>v;}
          return nomeado(s);
        }
        const nome=s.toUpperCase().replace(/^_XLFN\./,''),args=[];
        if(!come(')')){do{args.push(op(',')||op(')')?()=>null:expressao());}while(come(','));exige(')');}
        if(Object.hasOwn(preguicosas,nome))return e=>preguicosas[nome](e,args);
        if(!Object.hasOwn(funcoes,nome))desconhecida('função '+nome);
        const f=funcoes[nome];
        // O 1º argumento do INDEX também é calculado célula a célula, como no Excel.
        if(nome==='INDEX')return e=>f(e,args.map((a,n)=>a(n?e:{...e,arr:true})));
        return nome==='SUMPRODUCT'?e=>{const x={...e,arr:true};return f(x,args.map(a=>a(x)));}:e=>f(e,args.map(a=>a(e)));
      }
      if(come('(')){const a=expressao();exige(')');return e=>a(e);}
      return desconhecida('fórmula');
    }
    const porcento=()=>{let a=base();while(come('%')){const x=a;a=e=>cada(e,[x(e)],v=>operadores['/'](v,100));}return a;};
    const sinal=()=>come('-')?(x=>e=>cada(e,[x(e)],v=>operadores['*'](v,-1)))(sinal()):come('+')?sinal():porcento();
    const expressao=nivel(nivel(nivel(nivel(nivel(sinal,'^'),'*','/'),'+','-'),'&'),'=','<>','<','>','<=','>=');
    const run=expressao();if(p!==t.length)desconhecida('fórmula');
    return run.final||run;
  }

  const celulas=/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,atributo=(s,n)=>new RegExp('(?:^|\\s)'+n+'="([^"]*)"').exec(s)?.[1];
  function abre(raw,strings,ctx){
    const sh={cells:new Map(),raw},mestres=new Map();
    for(const [,attrs,inner] of raw.matchAll(celulas)){
      if(!inner)continue;
      const ref=atributo(attrs,'r'),m=/^([A-Z]+)(\d+)$/.exec(ref||'');if(!m)continue;
      const c=colunaDe(m[1]),r=+m[2],tipo=atributo(attrs,'t'),f=/<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner),v=/<v[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      if(f){
        const src=texto(f[2]||''),kind=atributo(f[1],'t'),si=atributo(f[1],'si'),cell={estado:0,v:null,dr:0,dc:0,arr:kind==='array',run:null,formula:true};
        let master={src,r,c,run:null};
        if(kind==='shared'){if(src)mestres.set(si,master);else master=mestres.get(si);}
        const alvo=atributo(f[1],'ref');
        if(!master||kind==='dataTable'||kind==='array'&&alvo&&alvo!==ref){cell.estado=3;sh.cells.set(id(r,c),cell);continue;}
        cell.dr=r-master.r;cell.dc=c-master.c;cell.run=e=>(master.run??=compila(master.src,ctx))(e);
        sh.cells.set(id(r,c),cell);continue;
      }
      let value=null;
      if(tipo==='inlineStr')value=[...inner.replace(/<rPh[\s\S]*?<\/rPh>/g,'').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x=>texto(x[1])).join('');
      else if(v===undefined)continue;
      else value=tipo==='s'?strings[+v]:tipo==='str'?texto(v):tipo==='b'?v==='1':tipo==='e'?erro[v]||VALUE:Number(v);
      sh.cells.set(id(r,c),{estado:2,v:value});
    }
    return sh;
  }
  // O gráfico guarda uma cópia dos pontos. Refaz a cópia a partir das células já calculadas.
  function grafico(raw,ctx){
    // Na planilha vazia as horas do gráfico vêm sem cópia nenhuma. Com horas lançadas, viram uma lista de textos.
    const cheio=f=>{try{const v=compila(texto(f),ctx)({sh:null,r:0,c:0,dr:0,dc:0,arr:false});return v instanceof Faixa&&v.cols===1&&[...itens(v)].some(x=>typeof x==='string'&&x);}catch(e){if(!e.semSuporte)throw e;return false;}};
    raw=raw.replace(/<c:multiLvlStrRef>(<c:f>([^<]*)<\/c:f>)<\/c:multiLvlStrRef>/g,(original,ref,f)=>cheio(f)?'<c:strRef>'+ref+'<c:strCache></c:strCache></c:strRef>':original);
    return raw.replace(/<c:f>([^<]*)<\/c:f>(\s*)<c:(num|str)Cache>([\s\S]*?)<\/c:\3Cache>/g,(original,f,gap,kind,old)=>{
      try{
        const v=compila(texto(f),ctx)({sh:null,r:0,c:0,dr:0,dc:0,arr:false});if(!(v instanceof Faixa))return original;
        const pontos=[...itens(v)].map((x,i)=>{
          if(x==null||erra(x)&&kind==='str')return '';
          if(kind==='num'&&typeof x!=='number')return erra(x)?'<c:pt idx="'+i+'"><c:v>'+x.code+'</c:v></c:pt>':'<c:pt idx="'+i+'"><c:v>0</c:v></c:pt>';
          return '<c:pt idx="'+i+'"><c:v>'+(kind==='num'?x:xml(escrita(x)))+'</c:v></c:pt>';
        });
        const molde=/<c:formatCode>[\s\S]*?<\/c:formatCode>/.exec(old)?.[0]||'';
        return '<c:f>'+f+'</c:f>'+gap+'<c:'+kind+'Cache>'+molde+'<c:ptCount val="'+pontos.length+'"/>'+pontos.join('')+'</c:'+kind+'Cache>';
      }catch(e){if(!e.semSuporte)throw e;return original;}
    });
  }
  // sheets: Map(aba → xml). nomes: Map(nome ou aba!nome → fórmula). graficos: Map(caminho → xml).
  // Devolve os mesmos mapas, só com os resultados trocados.
  function atualiza(sheets,strings,nomes,graficos=new Map()){
    const ctx={sheets:new Map(),nomes:new Map([...nomes].map(([k,src])=>[k.toUpperCase(),{src}]))};
    for(const [name,raw] of sheets)ctx.sheets.set(name.toUpperCase(),abre(raw,strings,ctx));
    const out=new Map();let total=0,puladas=0;
    for(const [name,raw] of sheets){
      const sh=ctx.sheets.get(name.toUpperCase());
      out.set(name,raw.replace(celulas,(original,attrs,inner)=>{
        if(!inner||!/<f\b/.test(inner))return original;
        const m=/^([A-Z]+)(\d+)$/.exec(atributo(attrs,'r')||'');if(!m)return original;
        total++;let v;
        try{v=valor(sh,+m[2],colunaDe(m[1]));}catch(e){if(!e.semSuporte)throw e;puladas++;return original;}
        if(typeof v==='number'&&!Number.isFinite(v))v=NUM;
        const tipo=typeof v==='string'?'str':typeof v==='boolean'?'b':erra(v)?'e':'',f=/<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(inner)[0];
        return '<c '+attrs.replace(/(^|\s)t="[^"]*"/,'').trim()+(tipo?' t="'+tipo+'"':'')+'>'+f+'<v>'+(tipo==='str'?xml(v):tipo==='b'?+v:tipo==='e'?v.code:v)+'</v></c>';
      }));
    }
    return {sheets:out,graficos:new Map([...graficos].map(([k,raw])=>[k,grafico(raw,ctx)])),total,puladas};
  }
  window.vosCalculo={atualiza};
})();
