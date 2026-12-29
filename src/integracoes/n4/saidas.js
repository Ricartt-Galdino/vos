// VOS · SAIU e ENTROU no MoveEvent: guindaste que mudou de terno ou que saiu e voltou.
// Aqui só se procura e se calcula. Quem pergunta e grava é automatic.js.
(() => {
  'use strict';
  const Per=window.vosPeriodo,Val=window.vosValores,Fro=window.vosFrota;
  const hour=3600000,minute=60000,floor=t=>Math.floor(t/hour)*hour;
  const stops=/^\s*(?:CBR|WCH|WCY|WCB|UNS|WR|OTH|JDL|HLT|SFT|WTH)\s*:/im;
  const crane=(input,eq)=>[...input.cranes.values()].find(c=>c.eq===eq);
  const keyAt=(ship,gang,time)=>Per.keyOf(Per.period(ship.id,gang,time));
  // Movimentos de cada guindaste em ordem: os que o VOS já tem (com o terno) e os do arquivo.
  function history(ship,input){
    const map=new Map(),seen=new Set(),resolve=Fro.bayFor(ship.id);
    const add=(eq,m)=>{if(!map.has(eq))map.set(eq,[]);map.get(eq).push({...m,bay:m.bay?resolve(m.bay):''});};
    for(const [key,list] of Object.entries(window.vosComum.read('vos-n4-moves-v1'))){
      const r=Per.decode(key);if(r?.id!==ship.id)continue;
      for(const e of list){add(e.eq,{t:e.t,bay:e.bay,gang:r.gang});seen.add((e.n4eq||e.eq)+'@'+e.t);}
    }
    for(const c of input.cranes.values())if(c.eq&&c.gang!=='skip')for(const m of c.moves||[])if(!seen.has(c.eq+'@'+m.t))add(c.eq,{t:m.t,bay:m.bay});
    for(const list of map.values())list.sort((a,b)=>a.t-b.t);
    return map;
  }
  // Na mesma hora, a planilha quer o mesmo horário nos dois ternos. Em horas diferentes, cada um tem o seu.
  function item(kind,eq,a,b,more){
    const same=floor(a.t)===floor(b.t),inside=t=>Math.floor((t-floor(t))/minute);
    const at=Math.max(1,inside(b.t));
    return {id:kind+eq+'@'+b.t,kind,eq,stop:a.t,start:b.t,from:a.bay,bay:b.bay,same,
      out:{time:floor(a.t),minute:same?at:Math.max(1,Math.ceil((a.t-floor(a.t))/minute))},in:{time:floor(b.t),minute:same?at:inside(b.t)},...more};
  }
  // Na virada de turno a planilha não aceita SAIU na última hora nem ENTROU na primeira: lá vai a passagem de serviço.
  const crosses=s=>s.in.time-s.out.time===hour&&new Date(s.in.time).getUTCHours()%6===1;
  const recorded=(ship,gang,time,change)=>{const mph=gang&&Val.mphData(keyAt(ship,gang,time));return mph?.change===change?mph.changeMinute:undefined;};
  function find(ship,input){
    const all=history(ship,input),before=new Map((input.changes||[]).map(s=>[s.id,s])),list=(input.changes||[]).filter(s=>s.manual);
    const texts=window.vosEstado.texts(),swaps=(input.swaps||[]).filter(s=>s.yes!==false);
    const put=s=>{if(!list.some(x=>x.id===s.id))list.push(before.get(s.id)||s);};
    for(const [eq,moves] of all){
      const own=crane(input,eq);if(!own||own.gang==='skip')continue;
      for(let i=1;i<moves.length;i++){
        const a=moves[i-1],b=moves[i];
        // Já importado em dois ternos: a mudança está feita, só falta garantir SAIU e ENTROU.
        if(a.gang&&b.gang&&a.gang!==b.gang){
          const s=item('T',eq,a,b,{gang:b.gang,yes:true});
          s.out.minute=recorded(ship,a.gang,s.out.time,'SAIU')??s.out.minute;
          s.in.minute=recorded(ship,b.gang,s.in.time,'ENTROU')??recorded(ship,b.gang,s.in.time,'TROCA')??s.in.minute;
          const lead=[...all].find(([other,m])=>other!==eq&&m.some(x=>x.gang===b.gang&&x.t<b.t&&x.t>=s.in.time));
          if(lead)s.follow=lead[0];
          put(s);continue;
        }
        if(b.gang==null&&b.bay&&b.bay!==a.bay&&!moves.slice(0,i).some(m=>m.bay===b.bay)){
          const other=[...all].find(([y,m])=>{
            if(y===eq)return false;
            const last=m.filter(x=>x.t<b.t).at(-1);
            return last?.bay===b.bay&&b.t-last.t<=2*hour&&!m.some(x=>x.t>=b.t&&x.t<b.t+hour);
          });
          const mates=other&&own.gang&&own.gang===crane(input,other[0])?.gang;
          if(other&&!mates&&!(input.swaps||[]).some(s=>s.first===other[0]&&s.second===eq&&s.time===floor(b.t))){
            const inFile=crane(input,other[0]);
            put(item('T',eq,a,b,{follow:other[0],gang:inFile?0:other[1].filter(x=>x.t<b.t).at(-1).gang||0}));
          }
        }
        if(b.t-a.t<hour||list.some(s=>s.kind==='T'&&s.eq===eq&&s.start===b.t&&s.yes!==false))continue;
        // Se por mais da metade do tempo ninguém trabalhou, foi o navio que parou, não este guindaste que saiu.
        const others=[a.t,...[...all].flatMap(([y,m])=>y===eq?[]:m.map(x=>x.t).filter(t=>t>a.t&&t<b.t)).sort((x,y)=>x-y),b.t];
        if(Math.max(...others.slice(1).map((t,n)=>t-others[n]))>(b.t-a.t)/2)continue;
        // Nem quem teve outro guindaste no lugar.
        if(swaps.some(s=>s.first===eq&&s.start>a.t&&s.start<b.t)||list.some(s=>s.kind==='T'&&s.follow===eq&&s.yes!==false&&s.start>a.t&&s.start<b.t))continue;
        const gang=a.gang||Number(own.gang)||0,s=item('P',eq,a,b);
        if(crosses(s))continue;
        if(gang){
          let told=false;
          for(let t=s.out.time;t<=s.in.time;t+=hour)told||=stops.test(texts[keyAt(ship,gang,t)]||'');
          const out=recorded(ship,gang,s.out.time,'SAIU'),back=recorded(ship,gang,s.in.time,'ENTROU');
          if(out!=null||back!=null){s.yes=true;s.out.minute=out??s.out.minute;s.in.minute=back??s.in.minute;}
          else if(told)continue;
        }
        put(s);
      }
    }
    // O outro guindaste pode ter sido lido depois: a pausa explicada por ele não vira pergunta.
    return list.filter(s=>s.kind!=='P'||s.yes!==undefined||!list.some(x=>x.kind==='T'&&x.follow===s.eq&&x.yes!==false&&x.start>s.stop&&x.start<s.start)).sort((a,b)=>a.start-b.start);
  }
  const target=(input,s)=>Number(s.gang)||(s.follow?gangAt(input,s.follow,s.start-1):0);
  // Terno do guindaste naquele instante, contando as mudanças confirmadas.
  function gangAt(input,eq,t){
    let gang=Number(crane(input,eq)?.gang)||0;
    for(const s of input.changes||[])if(s.yes&&s.kind==='T'&&s.eq===eq&&t>=s.start)gang=target(input,s);
    return gang;
  }
  // Primeiro terno do guindaste neste navio, pelos movimentos que o VOS já tem.
  const origin=(ship,input,eq)=>history(ship,input).get(eq)?.find(m=>m.gang)?.gang||'';
  // O que as respostas viram na planilha: SAIU e ENTROU por hora e, se o outro ainda trabalhou nela, TROCA.
  function plan(ship,input){
    const cuts=new Map(),swaps=new Map(),leaves=[],all=history(ship,input);
    const put=(gang,at,eq,change)=>{const k=keyAt(ship,gang,at.time);if(!cuts.has(k))cuts.set(k,{eq,change,minute:at.minute});};
    for(const s of input.changes||[]){
      if(!s.yes||!crane(input,s.eq))continue;
      const from=gangAt(input,s.eq,s.stop),to=s.kind==='T'?gangAt(input,s.eq,s.start):from;
      if(!from||!to||s.kind==='T'&&from===to)continue;
      const turn=crosses(s);
      if(turn&&from!==to)leaves.push({gang:from,eq:s.eq,time:s.in.time});
      if(!turn&&s.out.minute<60)put(from,s.out,s.eq,'SAIU');
      const lead=s.kind==='T'&&s.follow&&all.get(s.follow)?.some(m=>m.t>=s.in.time&&m.t<s.start);
      if(lead)swaps.set(keyAt(ship,to,s.in.time),{first:s.follow,second:s.eq,minute:Math.max(1,s.in.minute)});
      else if(!turn&&s.in.minute>0)put(to,s.in,s.eq,'ENTROU');
    }
    return {cuts,swaps,leaves};
  }
  // Mudanças de bay ainda não importadas, para a pessoa apontar uma troca de terno que o VOS não viu.
  function places(ship,input,eq){
    const moves=history(ship,input).get(eq)||[];
    return moves.flatMap((b,i)=>{
      const a=moves[i-1];
      return a&&b.gang==null&&a.bay&&b.bay&&a.bay!==b.bay&&!(input.changes||[]).some(s=>s.kind==='T'&&s.eq===eq&&s.start===b.t&&s.yes)?[item('T',eq,a,b,{manual:true,yes:true,gang:0})]:[];
    });
  }
  window.vosSaidas={find,crosses,gangAt,target,origin,plan,places};
})();
