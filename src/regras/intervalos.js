// VOS · Intervalos sem baixa entre os movimentos do N4: o que há antes e depois de cada um,
// quais ocorrências já lançadas a pessoa confirmou ali e o que vale a pena conferir.
// Só lê. Nenhuma sugestão vira lançamento: quem grava é a janela, depois da confirmação.
(()=>{
  'use strict';
  const Per=window.vosPeriodo,Val=window.vosValores,Oco=window.vosOcorrencias,Fro=window.vosFrota;
  const {clock,equipment:pretty}=window.vosComum;
  const minute=60000,hour=60*minute,longest=6*hour;
  const floor=t=>Math.floor(t/minute)*minute,slotStart=t=>Math.floor(t/hour)*hour;
  const zoneOf=tier=>tier>=80?'deck':tier>=2?'porão':'';
  // Posição a bordo como se fala: 50-07-08 (bay, fila e altura).
  const placeOf=e=>e.bay&&e.row?[e.bay,e.row,e.tier].map(n=>String(n).padStart(2,'0')).join('-'):'';
  const eventsOf=r=>[...(r.n4||[]),...(r.n4second||[])];
  const plural=(n,a,b)=>n+' '+(n===1?a:b);
  const unitOf=e=>{try{return JSON.parse(e.id)[0];}catch{return '';}};
  // Horas que o intervalo toca, no terno dele.
  const touched=(g,records)=>records.filter(r=>r.gang===g.gang&&r.time+hour>g.a&&r.time<g.b);
  // A hora com a maior parte do intervalo. No empate, a do movimento seguinte.
  function home(g){
    let best=slotStart(g.a),most=0;
    for(let t=slotStart(g.a);t<g.b;t+=hour){const n=Math.min(g.b,t+hour)-Math.max(g.a,t);if(n>=most){most=n;best=t;}}
    return best;
  }

  // Tempo entre dois movimentos seguidos do mesmo guindaste, no mesmo terno.
  function list(ship,records,limitOf){
    const resolve=Fro.bayFor(ship.id),mine=records.filter(r=>r.id===ship.id&&r.n4),cranes=new Map(),out=[];
    for(const rec of mine)for(const e of eventsOf(rec)){if(!cranes.has(e.eq))cranes.set(e.eq,[]);cranes.get(e.eq).push({e,rec});}
    const side=({e,rec})=>({t:e.t,code:e.code,unit:unitOf(e),bay:resolve(e.bay)||'',raw:e.bay,zone:zoneOf(e.tier),place:placeOf(e),yard:e.yard||'',rec});
    for(const [eq,moves] of cranes){
      moves.sort((x,y)=>x.e.t-y.e.t);
      for(let i=1;i<moves.length;i++){
        const p=moves[i-1],n=moves[i],a=floor(p.e.t),b=floor(n.e.t),gang=p.rec.gang;
        // Guindaste que foi a outro terno não estava parado neste.
        if(n.rec.gang!==gang||b<=a||b-a>longest)continue;
        // Hora digitada à mão no meio: houve movimento, só não se sabe quando.
        if(mine.some(r=>r.gang===gang&&r.time>p.rec.time&&r.time<n.rec.time&&r.moves))continue;
        const prev=side(p),next=side(n);
        out.push({id:JSON.stringify([gang,eq,a,b]),gang,eq,a,b,length:(b-a)/minute,long:n.e.t-p.e.t>=limitOf(gang)*minute,prev,next,
          route:prev.bay&&next.bay?(prev.bay===next.bay?'Bay '+next.bay:'Bay '+prev.bay+' → '+next.bay):'Bay não informada'});
      }
    }
    return out.sort((x,y)=>x.a-y.a||x.gang-y.gang);
  }

  // Intervalos longos ainda sem explicação, no navio inteiro. É a única conta de "tempo sem baixa a conferir" do site.
  const pending=(ship,records,limitOf,saved={})=>list(ship,records,limitOf).filter(g=>g.long).map(g=>({...g,view:review(g,records,saved)})).filter(g=>g.view.state==='falta');

  // Pausas curtas demais para a lista de pendentes, mas acima do ritmo do guindaste naquele terno.
  // Só soma e mostra: não vira parada nem muda cálculo. Com poucos contêineres o ritmo não diz nada.
  // De quantos em quantos minutos cada guindaste costuma dar baixa em cada terno (mediana das pausas curtas).
  const crewOf=g=>JSON.stringify([g.gang,g.eq]);
  function rhythms(every){
    const crews=new Map();
    for(const g of every)if(!g.long){const k=crewOf(g);if(!crews.has(k))crews.set(k,[]);crews.get(k).push(g.length);}
    return new Map([...crews].filter(([,l])=>l.length>=10).map(([k,l])=>[k,l.sort((x,y)=>x-y)[l.length>>1]]));
  }
  function small(ship,records,limitOf,saved={}){
    const out=[],every=list(ship,records,limitOf),pace=rhythms(every);
    for(const [k,rhythm] of pace){
      for(const g of every){
        if(g.long||crewOf(g)!==k||g.length<rhythm+2)continue;
        const v=review(g,records,saved),extra=v.done?0:Math.max(0,g.length-rhythm-v.used);
        if(extra>0)out.push({...g,rhythm,extra});
      }
    }
    return out;
  }
  // O que mudou entre o último contêiner e o seguinte. Vazio: o N4 não dá pista da parada.
  function changes({prev,next}){
    const out=[],block=y=>y.slice(0,2);
    if(prev.bay!==next.bay)out.push('bay');
    if(prev.zone!==next.zone)out.push('deck ou porão');
    if(prev.code!==next.code)out.push('carga ou descarga');
    if(prev.yard&&next.yard&&block(prev.yard)!==block(next.yard))out.push('quadra do pátio');
    return out;
  }
  const quiet=(ship,g,records)=>!!(g.prev.bay&&g.next.bay&&g.prev.zone&&g.next.zone)&&!changes(g).length&&
    !touched(g,records).some(r=>r.mph?.change)&&!serviceDue(ship,g,records);

  // ---- O que já está lançado nas horas do intervalo ----
  function lineMinutes(r,line,code){
    const auto=Val.calculateValues({id:r.id,gang:r.gang,equipment:r.equipment},line,Oco.summarizeOccurrences(line),r.key,true);
    return Val.timeMinutes(auto[code]||'')||0;
  }
  function items(r){
    const out=[],codes=new Set([...r.lines.map(l=>l.code),...Object.keys(r.row.minutes)]);
    for(const code of codes){
      if(!Val.timeFields.has(code)&&code!=='GBM')continue;
      const lines=r.lines.filter(l=>l.code===code).map(l=>l.line.trim()),total=r.row.minutes[code]??null;
      if(!lines.length&&!total)continue;
      const spans=(r.extra.intervals||[]).filter(i=>i.code===code).map(i=>({a:r.time+i.start*minute,b:r.time+i.end*minute}));
      const timed=spans.reduce((n,s)=>n+(s.b-s.a)/minute,0),free=Math.max(0,(total||0)-timed);
      const push=(own,minutes,spans=[])=>out.push({id:JSON.stringify([r.key,code,own.join('\n'),spans.length>0]),r,key:r.key,code,lines:own,
        text:own.map(l=>l.replace(/^[^:]+:\s*/,'')).join(' '),minutes,spans,missing:total===null&&code!=='GBM'});
      if(spans.length)push(lines,timed,spans);
      if(spans.length&&!free)continue;
      // Duas frases da mesma sigla só se separam quando o tempo de cada uma é conhecido.
      const each=lines.map(l=>lineMinutes(r,l,code));
      if(new Set(lines).size===lines.length&&lines.length>1&&!spans.length&&each.every(Boolean)&&each.reduce((a,b)=>a+b,0)===free)lines.forEach((l,i)=>push([l],each[i]));
      else push(lines,free);
    }
    return out;
  }
  const same=(item,link)=>link.key===item.key&&link.code===item.code&&(item.lines.length?item.lines.includes(link.line):!link.line);
  // Tempo mudado depois na tabela acompanha, se a ocorrência inteira era deste intervalo.
  const worth=(item,links)=>links.length===1&&item.lines.length<2&&links[0].min===links[0].of?item.minutes:Math.min(item.minutes,links.reduce((n,l)=>n+l.min,0));
  // Só conta o que tem horário dentro do intervalo ou o que a pessoa confirmou. Nunca por suposição.
  function review(g,records,saved={}){
    const rows=touched(g,records),mine=saved[g.id]||{},covered=new Set(),out=[];
    for(const item of rows.flatMap(items)){
      if(item.spans.length){
        let inside=0;
        for(const s of item.spans)for(let t=Math.max(s.a,g.a);t<Math.min(s.b,g.b);t+=minute){covered.add(t);inside++;}
        out.push({...item,timed:true,here:inside,free:0,elsewhere:[]});continue;
      }
      const elsewhere=[];let taken=0;
      for(const [id,other] of Object.entries(saved)){
        if(id===g.id)continue;
        const links=other.links?.filter(l=>same(item,l));if(!links?.length)continue;
        const [,,a,b]=JSON.parse(id);elsewhere.push({a,b});taken+=worth(item,links);
      }
      const free=Math.max(0,item.minutes-taken),links=mine.links?.filter(l=>same(item,l))||[];
      out.push({...item,timed:false,linked:links.length>0,here:links.length?Math.min(free,worth(item,links)):0,free,elsewhere});
    }
    const timed=covered.size,confirmed=out.filter(i=>!i.timed).reduce((n,i)=>n+i.here,0),used=timed+confirmed;
    const rest=Math.max(0,g.length-used),done=!!mine.done;
    return {items:out.filter(i=>!i.timed||i.here),rows,covered,timed,confirmed,used,rest,over:Math.max(0,used-g.length),done,
      state:done||!rest?'ok':g.long?'falta':''};
  }
  // Marca ou desmarca uma ocorrência como sendo deste intervalo. Devolve o novo mapa.
  function link(saved,g,item,on){
    const mine=saved[g.id]||{},links=(mine.links||[]).filter(l=>!same(item,l));
    if(on)links.push({key:item.key,code:item.code,line:item.lines[0]||'',min:item.free,of:item.minutes});
    return put(saved,g.id,{...mine,links});
  }
  // Ocorrência lançada pela própria janela: já nasce confirmada neste intervalo.
  function join(saved,g,{key,code,line='',min,of=min}){
    const mine=saved[g.id]||{},links=[...(mine.links||[])],old=links.findIndex(l=>l.key===key&&l.code===code&&l.line===line);
    if(old>=0)links[old]={...links[old],min:links[old].min+min,of};else links.push({key,code,line,min,of});
    return put(saved,g.id,{...mine,links});
  }
  // Período apagado: o que foi conferido nele sai junto, para não valer em uma nova importação.
  const forget=(saved,gang,from,until)=>Object.fromEntries(Object.entries(saved).filter(([id])=>{
    const [g,,a,b]=JSON.parse(id);return g!==gang||b<=from||a>=until;
  }));
  const mark=(saved,g,done)=>put(saved,g.id,{...saved[g.id],done});
  function put(saved,id,{links=[],done}){
    const next={...saved},value={...(links.length&&{links}),...(done&&{done:true})};
    if(Object.keys(value).length)next[id]=value;else delete next[id];
    return next;
  }

  // ---- O que vale conferir ----
  function hatches(ship,records,until){
    return Oco.hatchBalances(records.filter(r=>r.id===ship.id&&r.time<=until),Fro.initialHatches(ship.id),Fro.bayFor(ship.id));
  }
  const openIn=(state,bay)=>state.bays.find(b=>+b.bay===+bay)?.open||0;
  const crewHour=e=>e.gang+'º terno, '+Per.label(e.time);
  function linked(rows,from,to){
    const seen=new Set([from]);
    for(const bay of seen)for(const r of rows)for(const m of r.routes)if(m.from===bay)seen.add(m.to);
    return seen.has(to);
  }
  // Hora em que a passagem de serviço é esperada e ainda não foi lançada (regras 1 e 7).
  function serviceDue(ship,g,records){
    const filled=records.filter(r=>r.id===ship.id&&r.data);
    const start=Math.min(ship.vos?.start??Infinity,...filled.slice(0,1).map(r=>Per.stamp({...r,hour:0})));
    return touched(g,filled).find(r=>{
      if(Per.stamp({...r,hour:0})<=start)return false;
      const shift=filled.filter(x=>x.gang===r.gang&&Per.shiftKey(x)===Per.shiftKey(r));
      return !shift.some(x=>x.total.codes.HSC||x.row.minutes.HSC>0)&&shift.find(x=>x.moves>0||x.mph.load2>0||x.mph.disch2>0)===r;
    });
  }
  function suggest(ship,g,records){
    const rows=touched(g,records),out=[],notes=[],maybe=[],{prev,next}=g,from=prev.bay,to=next.bay,crane=pretty(g.eq);
    const all=records.filter(r=>r.id===ship.id),resolve=Fro.bayFor(ship.id);
    const until=slotStart(g.b),state=hatches(ship,all,until),starts=slotStart(g.a);
    const near=(bay,action)=>state.events.filter(e=>e.bay&&+e.bay===+bay&&e.action===action&&e.time>=starts&&e.time<=until);
    const stream=all.flatMap(eventsOf).filter(e=>zoneOf(e.tier));
    const zoneBefore=bay=>stream.filter(e=>+resolve(e.bay)===+bay&&e.t<next.t).sort((a,b)=>b.t-a.t)[0];
    const holdAfter=bay=>stream.some(e=>+resolve(e.bay)===+bay&&e.t>next.t&&zoneOf(e.tier)==='porão');
    const vague=rows.some(r=>r.total.codes.HCT&&(Oco.hatchBalances([r]).unknown||!Oco.hatchBalances([r]).events.length));
    if(from&&to&&from!==to&&!linked(rows,from,to)){
      if(rows.some(r=>(r.total.codes.CMO||r.row.minutes.CMO)&&!r.routes.length))notes.push('Já há CMO nesta hora sem as bays na frase. Confira antes de lançar outro.');
      else out.push({code:'CMO',v:{from,to},why:'O '+crane+' foi da bay '+from+' para a '+to+' e não há translado lançado.'});
    }
    if(vague)notes.push('Há HCT nesta hora sem quantidade ou bay reconhecida. Confira antes de lançar outra tampa.');
    else{
      if(to&&next.zone==='porão'){
        const open=openIn(state,to),before=near(to,'opened'),old=zoneBefore(to);
        if(before.length)notes.push('Abertura da bay '+to+' já lançada: '+before.map(e=>plural(e.quantity,'tampa','tampas')+' ('+crewHour(e)+')').join(', ')+'.');
        else if(open)notes.push('A bay '+to+' já tinha '+plural(open,'tampa aberta','tampas abertas')+' no navio.');
        else if(zoneOf(old?.tier)!=='porão'){
          const past=state.events.filter(e=>+e.bay===+to&&e.action==='opened').at(-1);
          out.push({code:'HCT',v:{action:'Abertura',bay:to,count:past?.quantity||''},why:'Primeiro movimento no porão da bay '+to+', sem abertura lançada por nenhum terno.'+(past?' Da última vez foram '+past.quantity+'.':'')});
        }
      }
      const shut=(bay,why)=>{
        const open=openIn(state,bay),done=near(bay,'closed');
        if(done.length)notes.push('Fechamento da bay '+bay+' já lançado: '+done.map(e=>plural(e.quantity,'tampa','tampas')+' ('+crewHour(e)+')').join(', ')+'.');
        else if(open&&!holdAfter(bay))out.push({code:'HCT',v:{action:'Fechamento',bay,count:open},why:why+' A bay '+bay+' tem '+plural(open,'tampa aberta','tampas abertas')+'. Pode ter havido fechamento.'});
        else if(!open&&!holdAfter(bay)){
          maybe.push({code:'HCT',v:{action:'Fechamento',bay},why:'Sem abertura registrada na bay '+bay+'. Marque só se houve fechamento.'});
          notes.push(why+' Não há tampa aberta na bay '+bay+' nos registros. Se houve fechamento, confira também a abertura.');
        }
      };
      if(to&&next.zone==='deck'&&zoneOf(zoneBefore(to)?.tier)==='porão')shut(to,'O trabalho voltou ao deck.');
      if(from&&to&&from!==to&&prev.zone==='porão')shut(from,'O '+crane+' saiu do porão da bay '+from+'.');
    }
    const due=serviceDue(ship,g,all);
    if(due)out.push({code:'HSC',key:due.key,v:{},why:'Primeira hora com contêiner do período, ainda sem passagem de serviço.'});
    for(const r of rows){
      const {change,changeMinute:at,second}=r.mph||{};
      if(!change)continue;
      const when=Number.isFinite(at)?' às '+clock(r.time+at*minute):'';
      notes.push(change==='TROCA'?'TROCA registrada'+when+': '+pretty(r.equipment)+' → '+pretty(second)+'. As paradas da hora ficam com o '+pretty(r.equipment)+'.'
        :change+' registrado'+when+' neste terno. Confira se a parada é da mudança do guindaste.');
    }
    if(!rows.some(r=>r.mph?.change)){
      const other=all.filter(r=>r.gang===g.gang).flatMap(eventsOf).find(e=>e.eq!==g.eq&&e.t>prev.t&&e.t<next.t);
      if(other)notes.push('O '+pretty(other.eq)+' movimentou neste terno às '+clock(other.t)+'. Confira se houve TROCA.');
    }
    return {list:out,maybe,notes:[...new Set(notes)]};
  }
  // O que os outros ternos fizeram durante este intervalo: as baixas de cada guindaste e se ele também parou.
  function compare(ship,g,records,limitOf){
    const every=list(ship,records,limitOf),out=new Map();
    for(const r of records)if(r.id===ship.id&&r.gang!==g.gang)for(const e of eventsOf(r)){
      const k=JSON.stringify([r.gang,e.eq]);
      if(!out.has(k))out.set(k,{gang:r.gang,eq:e.eq,moves:[],stop:null});
      if(e.t>=g.a&&e.t<=g.b)out.get(k).moves.push(floor(e.t));
    }
    for(const x of out.values()){
      x.moves=[...new Set(x.moves)].sort((a,b)=>a-b);
      for(const o of every)if(o.gang===x.gang&&o.eq===x.eq){
        const both=(Math.min(o.b,g.b)-Math.max(o.a,g.a))/minute;
        if(both>=5&&both>(x.stop?.both||0))x.stop={a:o.a,b:o.b,length:o.length,both,id:o.id};
      }
    }
    return [...out.values()].filter(x=>x.moves.length||x.stop).sort((a,b)=>a.gang-b.gang||a.eq.localeCompare(b.eq));
  }
  // Ocorrência que a pessoa está montando e que parece já existir. Avisa, não impede.
  function doubts(ship,g,records,code,v,key){
    if(code==='HSC')return serviceDue(ship,g,records)?.key===key?[]:['A passagem de serviço vai na 1ª hora com contêiner do período e não existe no 1º período do navio. Confira se é nesta hora.'];
    if(code!=='HCT'||!v.action||!v.bay)return [];
    const bay=Fro.bayFor(ship.id)(String(v.bay)),until=slotStart(g.b),state=hatches(ship,records,until),out=[];
    const action=v.action==='Abertura'?'opened':'closed';
    const done=state.events.filter(e=>+e.bay===+bay&&e.action===action&&e.time>=slotStart(g.a)&&e.time<=until);
    if(done.length)out.push((action==='opened'?'Já há abertura':'Já há fechamento')+' da bay '+bay+' lançado no '+done.map(crewHour).join(' e no ')+'. Confirme se é outro.');
    else if(action==='opened'&&openIn(state,bay))out.push('A bay '+bay+' já tem '+plural(openIn(state,bay),'tampa aberta','tampas abertas')+'.');
    if(action==='closed'&&+v.count>openIn(state,bay))out.push((openIn(state,bay)?'Só há '+plural(openIn(state,bay),'tampa aberta','tampas abertas'):'Nenhuma tampa aberta')+' na bay '+bay+' nos registros.');
    return out;
  }
  window.vosIntervalos={list,pending,compare,small,rhythms,crewOf,changes,quiet,review,touched,home,items,link,join,mark,forget,suggest,doubts,eventsOf,unitOf,zoneOf,placeOf};
})();
