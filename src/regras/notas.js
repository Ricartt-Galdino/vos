// VOS · Bloco da operação: entender o que foi escrito, separar nas listas, medir e resumir.
// Só funções puras. Os horários das anotações são instantes reais (Date.now), não os "UTC" das horas do VOS.
(()=>{
  'use strict';
  const Per=window.vosPeriodo;
  const {semAcento,equipment,clock}=window.vosComum;
  const MIN=60000,HORA=60*MIN,DIA=24*HORA,LONGE=12*HORA,COBRA=15*MIN;
  // Instante real no jeito que o VOS guarda horas (Brasília como se fosse UTC), e o caminho de volta.
  const local=t=>Per.stamp(Per.brasilia(new Date(t)))+((t%HORA)+HORA)%HORA;
  const real=(l,perto)=>l-(local(perto)-perto);
  const hora=t=>clock(local(t));
  const turno=t=>Per.shiftKey(Per.brasilia(new Date(t)));

  // Quantidade não é terno: "2 tampas bay 50" fica no texto. Com 1, só o que quase sempre é contagem.
  const UNIDADE=/^(tampas?|conteine?r(es)?|containers?|cntrs?|conts?|cx|caixas?|reefers?|min|mins|minutos?|h|hs|horas?|remocao|remocoes|gearbox(es)?|gear|box(es)?|caminhao|caminhoes|carretas?|und|unidades?|teus?|x|vezes|pes|movs?|movimentos?|lifts?)\b/;
  const VARIOS=/^(sapatas|homens|pessoas|tpas|estivadores|navios|bays|guindastes|cabos|travas|castanhas|lacres|ternos|rtgs|maquinas|operadores|sts|mhc)\b(?!\s*0?\d)/;
  const conta=(n,resto)=>{
    const t=semAcento(resto).toLowerCase().trimStart();
    return UNIDADE.test(t)||n>1&&VARIOS.test(t)||/^(a|ou|e|de|\/|-)\s*\d/.test(t);
  };
  const RELOGIO='(?:([01]?\\d|2[0-3])[:h]([0-5]\\d)|([01]\\d|2[0-3])([0-5]\\d))';
  const minutos=m=>(+(m[0]??m[2]))*60+ +(m[1]??m[3]);

  // Horário sem data: o mais recente que já passou. Mais de 12 horas atrás não é horário.
  function passado(min,agora,limite=LONGE){
    const l=local(agora);let t=Math.floor(l/DIA)*DIA+min*MIN;
    if(t>l)t-=DIA;
    return l-t>limite?null:real(t,agora);
  }
  function futuro(min,agora){
    const l=local(agora);let t=Math.floor(l/DIA)*DIA+min*MIN;
    if(t<=l)t+=DIA;
    return real(t,agora);
  }

  // Tampas e translado escritos do jeito curto: "hct 2 66", "abriu 2 tampas bay 66", "cmo 54 50".
  function ocorrencia(texto){
    const t=semAcento(texto).toLowerCase().trim().replace(/[.!]+$/,'');
    let m=/^(?:cmo|translado)\s+(?:d[ae] )?(?:bay )?(\d{1,3})(?:\s*(?:->|→|-|\/|x)\s*|\s+(?:(?:para|p\/)\s*(?:a )?)?)(?:bay )?(\d{1,3})((?:,|\s)+(?:com |passagem |pela |de |da )*casaria)?$/.exec(t);
    if(m)return +m[1]===+m[2]?null:{tipo:'CMO',de:String(+m[1]),para:String(+m[2]),casaria:!!m[3]};
    const abriu=/\b(abriu|abriram|abrir|abertura)\b/.test(t),fechou=/\b(fechou|fecharam|fechar|fechamento)\b/.test(t);
    m=/^(hct )?(\d{1,2})( tampas?)? (\d{1,3})$/.exec(t.replace(/\b(abriu|abriram|abrir|abertura|fechou|fecharam|fechar|fechamento|de|da|na|bay)\b|[:,]/g,' ').replace(/\s+/g,' ').trim());
    if(!m||!m[1]&&!m[3]||!+m[2]||!+m[4])return null;
    return {tipo:'HCT',qtd:+m[2],bay:String(+m[4]),acao:abriu===fechou?'':abriu?'Abertura':'Fechamento'};
  }

  // linha: o que foi escrito. inicio: quando começou a escrever. sem: sinais que a pessoa tirou.
  // antes: a anotação em edição; horário que não mudou continua sendo o mesmo instante.
  function ler(linha,{agora=Date.now(),inicio=agora,sem=[],antes=null,guindastes=window.vosValores?.equipmentOptions||[]}={}){
    let s=String(linha).trim().replace(/\s+/g,' ');
    const visto=[],fora=new Set(sem),r={texto:'',inicio:antes?antes.inicio:inicio,fim:antes?.fim??null,terno:null,guindaste:null,retorno:false,lembrar:null,desde:null,auto:false,visto};
    const usa=tipo=>{visto.push(tipo);return !fora.has(tipo);};

    // No fim, em qualquer ordem: "?" espera retorno, "+10" ou "+04:30" lembra.
    for(let quer=true,lembra=true,m;;){
      if(quer&&(m=/\s*\?+$/.exec(s))){
        quer=false;if(!usa('retorno'))break;
        r.retorno=true;s=s.slice(0,m.index);continue;
      }
      if(lembra&&(m=new RegExp('(?:^|\\s)\\+(?:'+RELOGIO+'|(\\d{1,2})h|(\\d{1,3})(?: ?min)?)$','i').exec(s))){
        const quando=m[5]?agora+m[5]*HORA:m[6]?(+m[6]?agora+m[6]*MIN:null):null;
        const alvo=m[5]||m[6]?quando:antes?.lembrar&&clock(minutos(m.slice(1,5))*MIN)===hora(antes.lembrar)?antes.lembrar:futuro(minutos(m.slice(1,5)),agora);
        if(alvo){lembra=false;if(!usa('lembrar'))break;r.lembrar=alvo;s=s.slice(0,m.index);continue;}
      }
      break;
    }

    // No começo: horário ou intervalo, terno e guindaste.
    let m=new RegExp('^'+RELOGIO+'(?:\\s?[-–]\\s?'+RELOGIO+')?(?=\\s|$)','i').exec(s);
    if(m&&!conta(2,s.slice(m[0].length))){
      const a=minutos(m.slice(1,5)),dois=m[5]!=null||m[7]!=null;
      let de,ate=null;
      if(dois){
        const b=minutos(m.slice(5,9));
        ate=antes?.fim&&clock(b*MIN)===hora(antes.fim)?antes.fim:passado(b,agora);
        de=antes?.fim===ate&&ate&&clock(a*MIN)===hora(antes.inicio)?antes.inicio:ate&&passado(a,ate);
      }else de=antes&&clock(a*MIN)===hora(antes.inicio)?antes.inicio:passado(a,agora);
      if(de!=null&&usa('hora')){r.inicio=de;r.fim=ate;s=s.slice(m[0].length).trim();}
    }
    for(let volta=0;volta<2;volta++){
      if(r.terno==null&&!visto.includes('terno')&&(m=/^([1-5])\s?[ºª°o]?\s?terno\b[\s:,-]*|^terno\s?([1-5])\b[\s:,-]*|^([1-5])\s?[º°]?(?=\s|$)[\s]*/i.exec(s))){
        if(m[3]&&conta(+m[3],s.slice(m[0].length)))break;
        if(usa('terno')){r.terno=+(m[1]||m[2]||m[3]);s=s.slice(m[0].length);}
      }
      if(!r.guindaste&&!visto.includes('guindaste')&&(m=/^(sts|mhc)\s?0?(\d)\b[\s:,-]*|^([sm])0{1,2}(\d)\b[\s:,-]*/i.exec(s))){
        const eq=(m[1]?m[1].toUpperCase():/s/i.test(m[3])?'STS':'MHC')+'0'+(m[2]||m[4]);
        if(guindastes.includes(eq)&&usa('guindaste')){r.guindaste=eq;s=s.slice(m[0].length);}
      }
    }
    // No fim de uma parada, tampa ou translado: "chuva 22:10" ou "chuva das 22:10 às 22:20". É quando aconteceu, não quando foi anotado.
    const RUM='(?:([01]?\\d|2[0-3])[:h]([0-5]\\d))',conhecida=x=>x.trim()&&(ocorrencia(x)||parada({texto:x,guindaste:r.guindaste}).length);
    m=new RegExp('[\\s,]+(?:das |de )?'+RUM+'\\s?(?:às|as|a|até|ate|-|–)\\s?'+RUM+'$','i').exec(s);
    if(m){
      if(!visto.includes('hora')&&conhecida(s.slice(0,m.index))){
        const ate=passado(+m[3]*60+ +m[4],agora),de=ate&&passado(+m[1]*60+ +m[2],ate);
        if(de&&usa('hora')){r.inicio=de;r.fim=ate;s=s.slice(0,m.index);}
      }
    }else if((m=new RegExp('[\\s,]+(?:desde )?(?:às |as )?'+RUM+'$','i').exec(s))&&conhecida(s.slice(0,m.index))){
      const min=+m[1]*60+ +m[2],de=antes?.desde&&clock(min*MIN)===hora(antes.desde)?antes.desde:passado(min,agora);
      if(de&&usa('desde')){r.desde=de;s=s.slice(0,m.index);}
    }
    // Pediu e espera resposta: cobra sozinho em 15 min, a não ser que a pessoa diga outro horário ou tire.
    if(r.retorno&&r.fim==null&&!visto.includes('lembrar')&&!antes?.retorno){r.auto=true;if(usa('lembrar'))r.lembrar=agora+COBRA;}
    r.texto=s.trim();
    return r;
  }
  // A anotação de volta em uma linha, para editar. sem: sinais que ela não tinha e o texto parece ter.
  function escrever(n,agora=Date.now()){
    const linha=[hora(n.inicio).replace(':','')+(n.fim!=null?'-'+hora(n.fim).replace(':',''):''),n.terno||'',n.guindaste?equipment(n.guindaste).replace(' ',''):'',
      n.texto+(n.desde?' '+hora(n.desde):'')+(n.retorno?'?':''),n.lembrar?'+'+hora(n.lembrar):''].filter(Boolean).join(' ');
    const r=ler(linha,{agora,antes:n}),sem=['terno','guindaste','retorno','lembrar','desde'].filter(k=>r[k]&&!n[k]);
    return {linha,sem};
  }

  // Frases para completar o que está sendo escrito: as que a pessoa repete e algumas comuns.
  // Frase com número não entra, e a bay sai: sugerir a bay de ontem seria um erro fácil de aceitar.
  const COMUNS=['chamei manutenção','spreader com problema','tampa travada','sapata presa','parou por chuva','aguardando caminhão','aguardando reefer service','RTG quebrou'];
  function sugerir(notas,trecho,max=3){
    const limpo=t=>semAcento(t).toLowerCase().trim(),alvo=limpo(trecho),achou=new Map();
    if(alvo.length<2)return [];
    const soma=(texto,peso)=>{
      const t=texto.replace(/[\s,]+(?:(?:na|da|no|do|a|de)\s+)?bays?\s*\d.*$/i,'').trim(),k=limpo(t);
      if(k.length<=alvo.length||k.length>60||/\d/.test(k)||!k.startsWith(alvo))return;
      const v=achou.get(k)||{t,p:0};v.p+=peso;achou.set(k,v);
    };
    for(const n of notas)for(const p of n.texto.split(/,\s*/))soma(p,2);
    for(const p of COMUNS)soma(p,1);
    return [...achou.values()].sort((a,b)=>b.p-a.p).slice(0,max).map(v=>v.t);
  }
  // Quanto falta para o turno acabar.
  const fimTurno=t=>t-local(t)%HORA+(6-Per.brasilia(new Date(t)).hour)*HORA;

  // O que falta lançar: já preparado (vos), ou resolvido que parece parada, tampa ou translado (falta).
  const paraVos=n=>!n.lancado&&(!!n.vos||n.fim!=null&&!!n.falta);
  // Onde a anotação aparece. Cada uma em um lugar só. ativos: ids dos navios em operação.
  function lugar(n,agora=Date.now(),ativos=null){
    if(paraVos(n))return 'vos';
    if(n.fim!=null)return 'feito';
    if(n.lembrar&&n.lembrar<=agora)return 'cobrar';
    if(n.fixado)return !n.navio||!ativos||ativos.includes(n.navio)?'fixo':'guardado';
    return n.retorno?'espera':'aberto';
  }
  function separar(notas,agora=Date.now(),ativos=null){
    const g={vos:[],cobrar:[],espera:[],aberto:[],fixo:[],guardado:[],feito:[]};
    for(const n of [...notas].sort((a,b)=>a.inicio-b.inicio))g[lugar(n,agora,ativos)].push(n);
    g.feito.sort((a,b)=>b.fim-a.fim);
    return g;
  }
  // O que muda na anotação para ela ir a uma lista. Lembrete vencido sai, senão ela voltaria para "Cobrar agora".
  function mover(n,lista,agora=Date.now()){
    const r={fim:null,intervalo:false,fixado:lista==='fixo',vos:null,falta:false};
    if(lista==='feito')return {fim:n.fim??agora,fixado:false,vos:null,falta:false};
    if(lista==='cobrar')return {...r,lembrar:agora,avisado:true};
    if(n.lembrar&&n.lembrar<=agora)r.lembrar=null;
    if(lista!=='fixo')r.retorno=lista==='espera';
    if(lista==='espera'&&!n.retorno)r.pedido=agora;
    if(lista==='espera'&&!(n.lembrar>agora)){r.lembrar=agora+COBRA;r.avisado=false;}
    return r;
  }
  const minutosDe=(a,b)=>Math.max(0,Math.floor(b/MIN)-Math.floor(a/MIN));
  function duracao(n){
    if(n<60)return n+' min';
    if(n<2880)return Math.floor(n/60)+' h'+(n%60?' '+String(n%60).padStart(2,'0'):'');
    return Math.floor(n/1440)+' dias';
  }
  // Espera pela resposta: do pedido até agora. Não é o tempo da parada.
  const espera=(n,agora=Date.now())=>minutosDe(n.pedido??n.inicio,agora);
  // Cobrou de novo: renova o lembrete e guarda a hora de cada cobrança.
  const cobrei=(n,agora=Date.now(),t=agora+10*MIN)=>({retorno:true,pedido:n.retorno?n.pedido??n.inicio:agora,lembrar:t,avisado:false,cobrancas:[...(Array.isArray(n.cobrancas)?n.cobrancas:[]),...(n.retorno?[agora]:[])]});
  const quem=n=>[n.terno?n.terno+'º terno':'',n.guindaste?equipment(n.guindaste):''].filter(Boolean).join(' · ');
  function buscar(notas,termo){
    const partes=semAcento(termo).toLowerCase().split(/\s+/).filter(Boolean);
    return notas.filter(n=>{const t=semAcento([n.texto,n.resposta||'',n.navioNome||'geral',quem(n),n.guindaste||''].join(' ')).toLowerCase();return partes.every(p=>t.includes(p));})
      .sort((a,b)=>b.inicio-a.inicio);
  }

  // Parece parada? [] = não. Um código = quase certo. Vários = a pessoa escolhe.
  const RUIM=/quebr|pane\b|defeito|falh|enrosc|travad|travou|problema|avari/,GRUA=/spreader|guindaste|\bsts|\bmhc|\bcabo|\blanca\b|twist/;
  function parada({texto,guindaste}){
    const t=semAcento((guindaste||'')+' '+texto).toLowerCase(),tem=re=>re.test(t),ruim=tem(RUIM),achou=[];
    if(tem(/\bchuva|\bchov|temporal|\braios?\b|\bvento|neblina/))achou.push('WTH');
    if(ruim&&tem(/\brtg|caminh|carreta|reach|empilhadeira|\bpatio\b|\btt\b/))achou.push('WCB');
    if(ruim&&tem(GRUA))achou.push('CBR');
    if(tem(/sapata.*(pres|trav|emperr)|tampa.*(trav|emperr)|mudanca de plano|tripula/))achou.push('JDL');
    if(tem(/acidente|seguranca|feri(do|u)/))achou.push('SFT');
    if(tem(/\btpas?\b|estiva/)&&(ruim||tem(/falt|atras|erro/)))achou.push('UNS');
    if(tem(/congestion|\bfila\b|sem (caminh|carreta)/))achou.push('WCY');
    if(tem(/reefer/)&&tem(/unplug|desplug|reparo|deslig/))achou.push('WR');
    if(achou.length)return achou;
    const parou=tem(/\bparou|\bparad[ao]s?\b/);
    return ruim&&tem(/quebr|pane\b/)?['CBR','WCB']:parou&&tem(GRUA)&&!guindaste?['CBR']:parou?['CBR','WCY','WCB','SFT','WTH','JDL','UNS','WR','OTH']:[];
  }
  // Minutos por hora cheia: 22:50 a 23:12 são 10 em 22×23 e 12 em 23×00. Recebe horas do VOS.
  function porHora(a,b){
    const l=[];
    for(let t=Math.floor(a/HORA)*HORA;t<b;t+=HORA)l.push({time:t,min:(Math.min(b,t+HORA)-Math.max(a,t))/MIN});
    return l;
  }

  // Anotações do rádio que caem no intervalo do N4: mesmo navio, mesmo terno ou guindaste (ou sem dizer qual), até 10 min de distância.
  // É pista: não confirma o motivo nem a duração.
  function perto(notas,g,navio,folga=10*MIN){
    const longe=n=>{const a=local(n.inicio),b=n.fim!=null?local(n.fim):a;return Math.max(0,g.a-b,a-g.b);};
    return notas.filter(n=>n.navio===navio&&n.texto&&(!n.terno||n.terno===g.gang)&&(!n.guindaste||equipment(n.guindaste)===equipment(g.eq))&&longe(n)<=folga)
      .sort((x,y)=>longe(x)-longe(y)||Number(!x.terno)-Number(!y.terno)||x.inicio-y.inicio);
  }

  // Texto da passagem de turno, pronto para o WhatsApp. chave: turno (data@início).
  // navios: números de cada navio, já escritos em linhas, para sair junto do que veio do rádio.
  function passagem(notas,chave,agora=Date.now(),navios=[]){
    const [data,inicio]=chave.split('@'),pad=n=>String(n%24).padStart(2,'0');
    const grupos=new Map(navios.map(n=>[n.id,{nome:n.nome,linhas:n.linhas,aberto:[],vos:[],feito:[]}]));
    const por=n=>{const k=n.navio||'';if(!grupos.has(k))grupos.set(k,{nome:n.navio?n.navioNome||'Navio':'Geral',linhas:[],aberto:[],vos:[],feito:[]});return grupos.get(k);};
    const ordem=[...notas].sort((a,b)=>Number(!a.navio)-Number(!b.navio)||a.inicio-b.inicio);
    const frase=n=>(quem(n)?quem(n)+': ':'')+(n.texto||'Print, ver no VOS')+(n.resposta?' — '+n.resposta.trim().replace(/\s+/g,' '):'');
    const dia=t=>agora-t>LONGE?Per.dateLabel(local(t)).slice(0,5)+' ':'';
    const tempo=n=>{const [a,b]=n.real||[n.inicio,n.fim];return hora(a)+' a '+hora(b)+' '+frase(n)+' ('+duracao(minutosDe(a,b))+(n.lancado?', '+n.lancado+' lançado':'')+')';};
    for(const n of ordem){
      if(paraVos(n))por(n).vos.push(n);
      else if(n.fim!=null){if(turno(n.fim)===chave)por(n).feito.push(n);}
      else if(!n.fixado||n.lembrar&&n.lembrar<=agora)por(n).aberto.push(n);
    }
    const linhas=['*Passagem '+pad(+inicio)+'×'+pad(+inicio+6)+' · '+data.split('-').reverse().slice(0,2).join('/')+'*'];
    for(const g of grupos.values()){
      if(!g.linhas.length&&!g.aberto.length&&!g.vos.length&&!g.feito.length)continue;
      linhas.push('','*'+g.nome+'*',...g.linhas);
      if(g.aberto.length)linhas.push('Em aberto:',...g.aberto.map(n=>'- '+frase(n)+' (desde '+dia(n.inicio)+hora(n.inicio)+(n.retorno?', esperando retorno':'')+')'));
      if(g.vos.length)linhas.push('Falta lançar no VOS:',...g.vos.map(n=>'- '+(n.intervalo&&!n.vos?dia(n.inicio)+tempo(n):frase(n)+(n.vos?.resumo?' ('+n.vos.resumo+')':' (anotado '+dia(n.inicio)+hora(n.inicio)+', conferir horários)'))));
      if(g.feito.length)linhas.push('Resolvido:',...g.feito.map(n=>'- '+tempo(n)));
    }
    if(linhas.length===1)linhas.push('Nada anotado neste turno.');
    return linhas.join('\n');
  }
  window.vosNotasRegras={ler,escrever,ocorrencia,paraVos,espera,cobrei,real,lugar,mover,sugerir,fimTurno,separar,buscar,parada,porHora,perto,passagem,duracao,minutosDe,quem,hora,local,turno};
})();
