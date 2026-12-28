// O que rolou no navio: um desenho só, montado do que já está lançado.
// Em cima, o navio com os guindastes, as tampas e as gearboxes. Embaixo, a linha do
// tempo por bay. A hora escolhida manda nos dois. Só lê; não grava lançamento nenhum.
(()=>{
  'use strict';
  const Fro=window.vosFrota;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Val=window.vosValores;
  const A=window.vosAnalysis,R=window.vosRecords,E=window.vosExcel;
  if(!A||!R||!E)return;
  const HOUR=3600000,MIN=60000;
  const PAUSES=['CBR','WCY','WCB','SFT','WTH','JDL','UNS','WR','OTH'];
  const {tag:el,equipment:pretty,plural,clock}=window.vosComum;

  // ---------- A história: por onde cada guindaste passou e o que fez ----------
  // Bays da hora na ordem em que aconteceram. O N4 traz o minuto; sem ele, vale a ordem da frase.
  function visits(r,eq,resolve,before){
    const events=[...(r.n4||[]),...(r.n4second||[])].filter(e=>e.eq===eq&&e.bay).sort((a,b)=>a.t-b.t);
    if(events.length){
      const runs=[];
      const add=(bay,a,b,n)=>{const p=runs.at(-1);if(p?.bay===bay){p.b=b;p.n+=n;}else runs.push({bay,a,b,n});};
      for(const e of events)add(resolve(e.bay),e.t,e.t,1);
      // Um movimento solto no meio de outra bay não é translado.
      const kept=[];
      runs.forEach((p,i)=>{if(p.n>1||!(runs[i-1]&&runs[i+1]&&runs[i-1].bay===runs[i+1].bay))kept.push(p);});
      return kept.filter((p,i)=>!i||p.bay!==kept[i-1].bay).map(p=>({bay:p.bay,at:p.a}));
    }
    // "Bay 0" é erro de digitação: não vira lugar no navio.
    const seen=[],early=[],boxes=[],routes=[...r.routes],path=[];
    const see=(bay,list=path.length?seen:early)=>{if(Number(bay)>0&&!list.includes(bay))list.push(bay);};
    for(const {code,body,line} of r.lines){
      if(code==='CMO'){
        const m=routes.shift();
        if(m)for(const bay of [m.from,m.to])if(Number(bay)>0&&path.at(-1)!==bay)path.push(bay);
      }else if(code==='HCT')for(const e of Oco.parseHatchMovements(line))see(e.bay&&resolve(e.bay));
      else if(code==='HLT'||code==='GBM'&&/^(des|bai)/i.test(body)){const m=/\bbay\s*(\d{1,3})/i.exec(body);see(m&&resolve(m[1]),boxes);}
    }
    for(const bay of r.extra?.bays||[])see(resolve(bay));
    // Com translado lançado, a gearbox não muda o caminho: ela é só um ponto no desenho.
    if(path.length)return [...early.filter(b=>!path.includes(b)),...path,...seen.filter(b=>!path.includes(b))].map(bay=>({bay}));
    const all=[...new Set([...early,...seen,...boxes])];
    if(all.length>1&&all.includes(before))all.sort((a,b)=>(b===before)-(a===before));
    return all.map(bay=>({bay}));
  }
  function build(ship,last){
    const model=A.analyze(ship,{date:last.date,shift:last.shift,hour:0},true),resolve=Fro.bayFor(ship.id);
    const rows=model.records.filter(r=>r.data);
    if(!rows.length)return null;
    const start=rows[0].time,end=rows.at(-1).time+HOUR,options=model.options;
    const cranes=new Map(),spans=new Map();
    for(const r of rows){
      const cut=Number.isFinite(r.mph?.changeMinute)?r.time+r.mph.changeMinute*MIN:null,change=r.mph?.change;
      const parts=[];
      if(change==='TROCA'&&r.mph.second&&cut)parts.push([r.equipment,r.time,cut],[r.mph.second,cut,r.time+HOUR]);
      else parts.push([r.equipment,change==='ENTROU'&&cut?cut:r.time,change==='SAIU'&&cut?cut:r.time+HOUR]);
      for(const [eq,a,b] of parts){
        if(!eq||b<=a)continue;
        if(!cranes.has(eq))cranes.set(eq,[]);
        const list=cranes.get(eq),prev=list.at(-1);
        const stay=[];let known;
        for(let i=list.length-1;i>=0&&known===undefined;i--)known=list[i].stay.at(-1)?.bay;
        const found=visits(r,eq,resolve,known),timed=found.some(v=>v.at);
        found.forEach((v,i)=>stay.push({bay:v.bay,sure:true,
          a:!i?a:timed?Math.max(a,v.at):a+(b-a)*i/found.length,
          b:i===found.length-1?b:timed?Math.max(a,found[i+1].at):a+(b-a)*(i+1)/found.length}));
        const span={eq,r,a,b,stay,fresh:!prev||r.time-prev.r.time>2*HOUR};// uma hora vazia não tira o guindaste do lugar
        list.push(span);spans.set(r.key+eq,span);
      }
    }
    // Hora sem bay anotada: o guindaste provavelmente seguiu onde estava. Fica marcado como suposição.
    for(const list of cranes.values())list.forEach((span,i)=>{
      if(span.stay.length)return;
      let bay=null;
      for(let j=i;j>0&&!list[j].fresh&&!bay;j--)bay=list[j-1].stay.at(-1)?.bay||null;
      for(let j=i+1;j<list.length&&!list[j].fresh&&!bay;j++)bay=list[j].stay[0]?.bay||null;
      span.stay.push({bay,sure:false,a:span.a,b:span.b});
    });
    const spanOf=(time,gang,bay)=>{
      const list=[...spans.values()].filter(s=>s.r.time===time&&s.r.gang===gang);
      return list.find(s=>s.stay.some(v=>v.bay===bay))||list[0];
    };
    const place=(time,gang,bay,share)=>{
      const span=spanOf(time,gang,bay),stay=span?.stay.find(v=>v.bay===bay);
      const [a,b]=stay?[stay.a,stay.b]:span?[span.a,span.b]:[time,time+HOUR];
      return {t:a+(b-a)*share,span};
    };
    // Tampas: mesma regra do saldo oficial, somando a hora antes de descontar.
    const hatches=[],levels=new Map(),byHour=new Map();
    for(const [bay,n] of Object.entries(options.initial||{}))if(n>0){const k=resolve(bay);levels.set(k,[{t:start,open:(levels.get(k)?.[0].open||0)+Number(n)}]);}
    for(const e of model.overview.hatch.events)if(e.bay){const k=e.time+'|'+e.bay;if(!byHour.has(k))byHour.set(k,[]);byHour.get(k).push(e);}
    for(const list of byHour.values()){
      list.sort((a,b)=>(a.action==='closed')-(b.action==='closed'));
      const {bay}=list[0];if(!levels.has(bay))levels.set(bay,[]);
      const steps=levels.get(bay);
      list.forEach((e,i)=>{
        const {t,span}=place(e.time,e.gang,bay,(i+1)/(list.length+1)),open=steps.at(-1)?.open||0;
        const when=Math.max(t,steps.at(-1)?.t||0),opens=e.action==='opened';
        steps.push({t:when,open:opens?open+e.quantity:Math.max(0,open-e.quantity)});
        hatches.push({t:when,bay,quantity:e.quantity,opens,span});
      });
    }
    const gear=[],stock=[{t:start,at:Array.from({length:Number(options.gear)||0},()=>null)}],stops=[];
    for(const r of rows){
      for(const box of r.boxes){
        const bay=box.bay?resolve(box.bay):null,{t,span}=place(r.time,r.gang,bay,.5),at=[...stock.at(-1).at];
        if(box.down)for(let i=0;i<box.qty;i++)at.push(bay);
        else for(let i=0;i<box.qty&&at.length;i++)at.splice(Math.max(0,at.lastIndexOf(bay)),1);
        const when=Math.max(t,stock.at(-1).t);
        stock.push({t:when,at});gear.push({t:when,bay,quantity:box.qty,down:box.down,span});
      }
      const span=spanOf(r.time,r.gang);
      for(const code of PAUSES)if(r.row.minutes[code]>0){
        const at=r.extra?.intervals?.find(i=>i.code===code);
        stops.push({t:at?r.time+(at.start+at.end)/2*MIN:span?(span.a+span.b)/2:r.time+HOUR/2,code,minutes:r.row.minutes[code],span});
      }
    }
    const totals=[];let load=0,disch=0;
    for(let t=start;t<end;t+=HOUR){
      for(const r of rows)if(r.time===t){
        load+=(r.row.values.LOAD||0)+(Number(r.mph?.load2)||0);disch+=(r.row.values.DISCH||0)+(Number(r.mph?.disch2)||0);
      }
      totals.push({load,disch});
    }
    const lanes=[...new Set([...[...spans.values()].flatMap(s=>s.stay.map(v=>v.bay)),...levels.keys(),...gear.map(g=>g.bay)])]
      .filter(b=>Number(b)>0).sort((a,b)=>a-b);
    return {ship,model,rows,start,end,hours:totals.length,cranes:[...cranes].sort((a,b)=>order(a[0])-order(b[0])),
      hatches,levels,gear,stock,stops,totals,lanes,lost:[...spans.values()].some(s=>!s.stay[0].bay)};
  }
  const order=eq=>{const i=Val.equipmentOptions.filter(Boolean).indexOf(eq);return i<0?99:i;};
  const level=(steps,t)=>{let n=0;for(const s of steps){if(s.t>t)break;n=s.open;}return n;};
  const ashore=(story,t)=>{let at=story.stock[0].at;for(const s of story.stock){if(s.t>t)break;at=s.at;}return at;};
  // O que o terno fez na hora, em português corrido.
  function tell(span){
    const {r,eq}=span,out=[];
    const minute=Number.isFinite(r.mph?.changeMinute)?' às '+clock(r.time+r.mph.changeMinute*MIN):'';
    if(r.mph?.change==='ENTROU')out.push('entrou'+minute);
    if(r.mph?.change==='TROCA'&&r.mph.second)out.push(eq===r.mph.second?'entrou no lugar do '+pretty(r.equipment)+minute:'deu lugar ao '+pretty(r.mph.second)+minute);
    // O VOS agrupa as frases por código; aqui voltam para a ordem do caminho do guindaste.
    const routes=[...r.routes],boxes=[...r.boxes],stops=routes.length?[routes[0].from,...routes.map(m=>m.to)]:[];
    const jobs=stops.map(()=>[]),moves=[],resolve=Fro.bayFor(r.id);jobs[0]??=[];
    const add=(bay,text)=>jobs[Math.max(0,stops.indexOf(bay&&resolve(bay)))].push(text);
    const box=b=>add(b.bay,(b.down?'desceu ':'embarcou ')+plural(b.qty,'gearbox','gearboxes')+(b.bay?' na bay '+b.bay:''));
    if(!(r.mph?.change==='TROCA'&&eq===r.mph.second))for(const {code,body,line} of r.lines){
      if(code==='CMO'){const m=routes.shift();if(m)moves.push('foi da bay '+m.from+' para a '+m.to+(/casaria/i.test(body)&&!/sem passagem/i.test(body)?', passando pela casaria':''));}
      else if(code==='HCT')for(const e of Oco.parseHatchMovements(line))add(e.bay,(e.action==='opened'?'abriu ':'fechou ')+plural(e.quantity,'tampa','tampas')+(e.bay?' na bay '+e.bay:''));
      else if(code==='GBM'&&boxes.length)box(boxes.shift());
    }
    jobs.forEach((list,i)=>{if(i)out.push(moves[i-1]);out.push(...list);});
    if(r.equipment===eq){
      for(const [code,min] of Object.entries(r.row.minutes))if(min>0&&!['HCT','CMO'].includes(code))out.push((PAUSES.includes(code)?'parou '+min+' min':Val.descriptions[code].toLowerCase()+' · '+min+' min')+(PAUSES.includes(code)?' · '+Val.descriptions[code].toLowerCase():''));
    }
    if(r.mph?.change==='SAIU')out.push('saiu'+minute);
    return out;
  }
  // A frase do conferente é quem conta a parada; vai como foi escrita.
  const quotes=span=>span.r.equipment===span.eq?span.r.lines.filter(l=>PAUSES.includes(l.code)&&l.body).map(l=>l.body):[];
  const output=r=>[[(r.row.values.LOAD||0)+(Number(r.mph?.load2)||0),'carga','cargas'],[(r.row.values.DISCH||0)+(Number(r.mph?.disch2)||0),'descarga','descargas']].filter(x=>x[0]).map(x=>plural(...x)).join(' · ');

  // ---------- O desenho ----------
  const NS='http://www.w3.org/2000/svg';
  const sv=(name,attrs={},...kids)=>{const n=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);n.append(...kids);return n;};
  const calm=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  const kept=new Map();// navio → hora escolhida e se já foi apresentado
  const dayOf=t=>Per.dateLabel(t).slice(0,5);
  const HOLLOW=new Set(['MHC05','MHC06']);

  // Viagem entre duas bays: metade no fim de uma parada, metade no começo da outra.
  const travel=(a,b)=>Math.min(.2*HOUR,(a.b-a.a)/3,(b.b-b.a)/3);
  function track(list){
    const stays=[];
    list.forEach(span=>span.stay.forEach((v,i)=>stays.push({...v,span,cut:span.fresh&&!i})));
    return stays;
  }
  function where(stays,t){
    let i=-1;for(let k=0;k<stays.length&&stays[k].a<=t;k++)i=k;
    const now=stays[i];if(!now||t>now.b&&(!stays[i+1]||stays[i+1].cut))return null;
    const mix=(from,to)=>{const d=travel(from,to),p=ease((t-(from.b-d))/(2*d));return p>0&&p<1?{from:from.bay,to:to.bay,p,stay:p<.5?from:to}:null;};
    const next=stays[i+1],prev=stays[i-1];
    return next&&!next.cut&&next.bay!==now.bay&&mix(now,next)||prev&&!now.cut&&prev.bay!==now.bay&&mix(prev,now)||{from:now.bay,to:now.bay,p:0,stay:now};
  }

  function card(ship,{last,todo=[],open=()=>{}}={}){
    const story=last&&build(ship,last);
    if(!story)return null;
    const memory=kept.get(ship.id)||{hour:null,shown:false,time:0,width:960};kept.set(ship.id,memory);
    const N=story.hours,tracks=story.cranes.map(([eq,list])=>({eq,list,stays:track(list)}));
    const root=el('section','av-card hs');root.dataset.hours=N;
    let hour=memory.hour==null?N-1:Math.min(N-1,memory.hour),time=story.start+(hour+1)*HOUR,playing=0,frame=0,scene=null,line=null;

    const head=el('div','hs-head'),title=el('div','hs-title');
    title.append(el('h3','','O que rolou no navio'),el('small','','De '+dayOf(story.start)+' às '+clock(story.start).slice(0,2)+'h até '+dayOf(story.end)+' às '+clock(story.end).slice(0,2)+'h · escolha uma hora ou veja acontecer'));
    const stats=el('div','hs-stats'),stat=(name,of)=>{
      const box=el('div'),value=el('strong'),more=el('small','',of?'de '+of:'');box.append(el('span','',name),value,more);stats.append(box);return value;
    };
    const planned=k=>Number(ship.predicted?.[k])||0;
    const values={load:stat('Cargas',planned('LOAD')),disch:stat('Descargas',planned('DISCH')),hatch:stat('Tampas abertas'),gear:stat('Gearbox em terra')};
    head.append(title,stats);

    const stage=el('div','hs-stage'),bar=el('div','hs-bar'),play=el('button','hs-play'),now=el('strong','hs-hour'),legend=el('div','hs-legend');
    play.type='button';stage.setAttribute('aria-hidden','true');
    for(const [cls,text,has] of [['is-sure','bay lançada',1],['is-guess','bay provável',1],['is-open','tampa aberta',story.levels.size],['is-gear','gearbox',story.gear.length],['is-stop','parada',story.stops.length],['is-todo','falta resolver',todo.length]]){
      if(!has)continue;const item=el('span','',text);item.prepend(el('i',cls));legend.append(item);}
    bar.append(play,now,legend);
    const scroll=el('div','hs-scroll'),wide=el('div','hs-wide'),slider=el('input','hs-slider'),tip=el('div','hs-tip');
    slider.type='range';slider.min=0;slider.max=N-1;slider.step=1;slider.setAttribute('aria-label','Hora do navio');tip.hidden=true;
    scroll.append(wide);
    const feed=el('div','hs-feed');feed.setAttribute('aria-live','off');
    const all=el('details','hs-all');all.append(el('summary','','Tudo em lista'));
    all.addEventListener('toggle',()=>{if(all.open&&!all.querySelector('table'))all.append(table());});
    root.append(head,stage,bar,scroll,feed,all);

    const label=h=>dayOf(story.start+h*HOUR)+' · '+Per.label(story.start+h*HOUR);
    const at=h=>tracks.flatMap(c=>c.list.filter(s=>s.r.time===story.start+h*HOUR)).sort((a,b)=>a.r.gang-b.r.gang);
    const gang=n=>window.vosEstado.gangLabel?.(n)?.toLowerCase()||n+'º terno';
    function lineOf(span){
      const did=tell(span),made=span.r.equipment===span.eq?output(span.r):'';
      const text=did.length?did.join(', '):made||quotes(span).length?'':'sem movimento lançado';
      return {did:text?text[0].toUpperCase()+text.slice(1):'',made,said:quotes(span).join(' ')};
    }
    function rowOf(span){
      const {did,made,said}=lineOf(span),stay=span.stay.at(-1),row=el('button','hs-row');row.type='button';
      row.dataset.eq=span.eq;row.dataset.gang=span.r.gang;row.dataset.hour=span.r.hour;row.title='Abrir esta hora na grade';
      const who=el('span','hs-who'),text=el('span','hs-did');
      who.append(el('b','',pretty(span.eq)),el('small','',[gang(span.r.gang),window.vosTernos?.driverAt(span.r)].filter(Boolean).join(' · ')));
      text.append(el('span','',did||'Trabalhou'+(stay.bay?' na bay '+stay.bay:'')+(stay.sure||!stay.bay?'':' (provável)')));
      if(said)text.append(el('q','',said));
      text.append(el('small','',made||'Sem carga nem descarga'));
      row.append(el('i','hs-key'),who,text);row.onclick=()=>open(span.r);return row;
    }
    function table(){
      const t=el('table'),headRow=el('tr'),body=el('tbody');
      for(const name of ['Hora','Equipamento','O que fez','Produção'])headRow.append(el('th','',name));
      const top=el('thead');top.append(headRow);
      for(let h=0;h<N;h++)for(const span of at(h)){
        const {did,made,said}=lineOf(span),row=el('tr'),stay=span.stay.at(-1);
        row.append(el('td','',label(h)),el('td','',pretty(span.eq)+' · '+gang(span.r.gang)),el('td','',[did||(stay.bay?'Bay '+stay.bay+(stay.sure?'':' (provável)'):'—'),said].filter(Boolean).join(' · ')),el('td','',made||'—'));body.append(row);
      }
      t.append(top,body);const box=el('div','hs-table');box.append(t);return box;
    }

    // ---------- Navio ----------
    function drawScene(width){
      const small=width<620,k=small?.74:1,ground=small?142:178,height=ground+24,deck=ground-58*k-6;
      const seen=[...new Set(story.lanes)].map(Number).filter(n=>n>0);
      const top=Math.max(...seen,2),even=seen.length&&seen.every(n=>n%4===2);
      const bays=!seen.length?[]:even&&top<=110?Array.from({length:(top-2)/4+1},(_,i)=>i*4+2):seen.sort((a,b)=>a-b);
      const ref=Number(localStorage.getItem('vos-casaria-v1:'+ship.id))||0,left=4,right=width-4,house=small?26:42;
      const from=left+(small?26:48),inside=ref&&bays.some(b=>b<=ref)&&bays.some(b=>b>ref),to=right-(inside?14:house+(small?14:26));
      const cell=(to-from-(inside?house+8:0))/Math.max(1,bays.length),x=new Map();
      bays.forEach((b,i)=>x.set(String(b),from+cell*(i+.5)+(inside&&b>ref?house+8:0)));
      const houseX=inside?x.get(String(bays.filter(b=>b<=ref).at(-1)))+cell/2+4:to+(small?4:10);
      const svg=sv('svg',{viewBox:'0 0 '+width+' '+height,width,height,class:'hs-ship'});
      const water=sv('g',{class:'hs-water'}),wave=[];
      for(let i=-40;i<width+40;i+=20)wave.push((wave.length?'':'M'+i+' '+(ground-14))+'q5 -4 10 0t10 0');
      water.append(sv('rect',{x:0,y:ground-14,width,height:16}),sv('path',{d:wave.join('')}));
      const h=sv('g',{class:'hs-hull'}),low=ground-8;
      const tower=sv('g',{class:'hs-house',transform:'translate('+houseX+' '+deck+')'},sv('rect',{x:0,y:-52*k,width:house,height:52*k,rx:2}),sv('rect',{x:house*.2,y:-62*k,width:house*.6,height:11*k,rx:2}));
      for(let i=0;i<3;i++)tower.append(sv('line',{x1:4,x2:house-4,y1:(-42+i*13)*k,y2:(-42+i*13)*k}));
      h.append(tower,sv('path',{class:'hs-side',d:'M'+left+' '+(deck-10*k)+'H'+(left+20*k)+'L'+(left+28*k)+' '+deck+'H'+right+'V'+(low-10)+'Q'+right+' '+low+' '+(right-12)+' '+low+'H'+(left+34*k)+'Q'+(left+12*k)+' '+(low-14*k)+' '+left+' '+(deck-10*k)+'Z'}),
        sv('line',{class:'hs-mark',x1:left+20*k,x2:right,y1:low-9,y2:low-9}));
      const lids=new Map(),names=sv('g',{class:'hs-names'}),shown=[];
      for(const id of [...bays.map(String)].sort((a,b)=>story.lanes.includes(b)-story.lanes.includes(a)))if(shown.every(o=>Math.abs(x.get(o)-x.get(id))>=17))shown.push(id);
      bays.forEach(b=>{
        const id=String(b),cx=x.get(id),w=Math.max(5,Math.min(cell-(cell<24?3:6),64)),used=story.lanes.includes(id);
        const g=sv('g',{class:'hs-bay'+(used?' is-used':''),transform:'translate('+cx+' '+deck+')'});
        const over=sv('g',{class:'hs-bay'+(used?' is-used':''),transform:'translate('+cx+' '+deck+')'}),lid=sv('rect',{class:'hs-lid',x:-w/2,y:-5,width:w,height:5,rx:1.5}),count=sv('text',{class:'hs-count',y:36*k+6});
        g.append(sv('rect',{class:'hs-hold',x:-w/2,y:0,width:w,height:9*k,rx:1}),lid);
        if(shown.includes(id))over.append(sv('text',{class:'hs-no',y:22*k+3},id));
        over.append(count);h.append(g);names.append(over);lids.set(id,{g,count,n:null});
      });
      const quay=sv('g',{class:'hs-quay'},sv('rect',{x:0,y:ground,width,height:height-ground}),sv('line',{x1:0,x2:width,y1:ground+.5,y2:ground+.5})),boxes=sv('g',{class:'hs-boxes'});
      const cranes=new Map();
      for(const c of tracks){
        const g=sv('g',{class:'hs-crane','data-eq':c.eq}),body=sv('g',{transform:'translate(0 '+ground+') scale('+k+')'}),rope=sv('line',{class:'hs-rope',x1:0,x2:0,y1:c.eq.startsWith('MHC')?-116:-92,y2:-80});
        const load=sv('g',{class:'hs-load'},sv('rect',{class:'hs-spreader',x:-12,y:-3,width:24,height:3}),sv('rect',{class:'hs-container',x:-11,y:0,width:22,height:10,rx:1}));
        if(c.eq.startsWith('MHC'))body.append(sv('path',{class:'hs-frame',d:'M-28 -3H-4M-24 -8H-8M-16 -8V-64M-16 -60L0 -118M-16 -64L-22 -78L0 -118'}),sv('rect',{class:'hs-solid',x:-21,y:-72,width:11,height:11,rx:1.5}));
        else body.append(sv('path',{class:'hs-frame',d:'M-18 -1L-15 -94M18 -1L15 -94M-17 -34H17M-12 -98L0 -121L12 -98'}),sv('rect',{class:'hs-solid',x:-21,y:-99,width:42,height:7,rx:1.5}));
        body.append(rope,load);
        const tag=sv('g',{class:'hs-tag',transform:'translate(0 '+(ground-128*k)+')'}),name=sv('text',{class:'hs-name',y:small?-10:-13},pretty(c.eq)),note=sv('text',{class:'hs-note',y:0});
        tag.append(name,note);g.append(body,tag);cranes.set(c.eq,{g,rope,load,note,tag});
      }
      svg.append(water,h,quay,boxes,...[...cranes.values()].map(c=>c.g),names);stage.replaceChildren(svg);
      return {svg,x,lids,tight:cell<58,boxes,cranes,ground,small,width,shore:'',middle:width/2,gap:small?40:58};
    }

    // ---------- Linha do tempo ----------
    function drawLine(width){
      const small=width<620,gutter=story.lost?62:small?38:58,inner=width-gutter-10,step=Math.max(small?13:14,inner/N),plot=step*N,full=Math.ceil(gutter+plot+10);
      const lanes=[...story.lanes,...(story.lost?[null]:[])],topY=38,laneH=lanes.length>12?28:34,height=topY+laneH*lanes.length+4;
      const px=t=>gutter+(t-story.start)/HOUR*step,laneY=bay=>topY+laneH*lanes.indexOf(bay);
      const svg=sv('svg',{viewBox:'0 0 '+full+' '+height,width:full,height,class:'hs-line'});
      const grid=sv('g',{class:'hs-grid'}),bands=sv('g',{class:'hs-bands'}),paths=sv('g',{class:'hs-paths'}),marks=sv('g',{class:'hs-marks'});
      const side=sv('svg',{viewBox:'0 0 '+gutter+' '+height,width:gutter,height,class:'hs-side-lanes hs-line','aria-hidden':'true'},sv('rect',{width:gutter,height}));
      const pick=sv('rect',{class:'hs-pick',x:0,y:0,width:step,height}),hover=sv('rect',{class:'hs-hover',x:0,y:topY-16,width:step,height,visibility:'hidden'}),needle=sv('line',{class:'hs-needle',y1:topY-6,y2:height,visibility:'hidden'});
      lanes.forEach((bay,i)=>{
        const y=topY+laneH*i;
        grid.append(sv('line',{x1:gutter,x2:gutter+plot,y1:y+laneH,y2:y+laneH}));
        side.append(sv('text',{class:'hs-lane',x:gutter-8,y:y+laneH/2+4},bay?(small?bay:'Bay '+bay):'Sem bay'));
      });
      let day='';
      for(let t=story.start;t<story.end;t+=HOUR){
        const h=new Date(t).getUTCHours(),edge=[1,7,13,19].includes(h)||t===story.start;
        if(edge){
          const shift=[1,7,13,19].filter(s=>s<=h).at(-1)??19,until=Math.min(story.end,t+((shift+6)-(h<1?24:h))*HOUR),w=px(until)-px(t);
          grid.append(sv('line',{class:'is-shift',x1:px(t),x2:px(t),y1:4,y2:height}));
          const d=dayOf(t);
          if(w>=34){
            const name=sv('text',{class:'hs-shift',x:px(t)+5,y:14},w>=96?String(shift).padStart(2,'0')+'–'+String((shift+6)%24).padStart(2,'0')+'h':String(shift).padStart(2,'0')+'h');
            if(d!==day&&w>=60)name.append(sv('tspan',{class:'hs-day',dx:6},d));
            day=d;grid.append(name);
          }
        }
        if(step>=24||h%2===1&&step>=13)grid.append(sv('text',{class:'hs-tick',x:px(t)+step/2,y:30},String(h).padStart(2,'0')));
      }
      const taken=[],free=(x,y,w,h)=>{const hit=taken.some(b=>x<b.x+b.w&&b.x<x+w&&y<b.y+b.h&&b.y<y+h);if(!hit)taken.push({x,y,w,h});return !hit;};
      for(const [bay,steps] of story.levels)steps.forEach((s,i)=>{
        if(!s.open)return;
        const until=steps[i+1]?.t??story.end,x0=px(s.t),w=Math.max(4,px(until)-x0),y=laneY(bay)+2;
        bands.append(sv('rect',{class:'hs-band',x:x0,y,width:w,height:laneH-4,rx:4}));
        const text=w>86?plural(s.open,'aberta','abertas'):String(s.open);
        if(w>11&&free(x0+4,y,text.length*6.2,12))bands.append(sv('text',{class:'hs-open',x:x0+5,y:y+11},text));
      });
      const lift=new Map(tracks.map((c,i)=>[c.eq,(i-(tracks.length-1)/2)*Math.min(5,14/tracks.length)]));
      const laneLine=(eq,bay)=>laneY(bay)+laneH*.66+lift.get(eq);
      for(const c of tracks){
        const sure=[],guess=[];
        c.stays.forEach((v,i)=>{
          const next=c.stays[i+1],prev=c.stays[i-1],y=laneLine(c.eq,v.bay);
          const goes=next&&!next.cut&&next.bay!==v.bay,came=prev&&!v.cut&&prev.bay!==v.bay;
          const x0=px(v.a+(came?travel(prev,v):0)),x1=px(v.b-(goes?travel(v,next):0));
          (v.sure?sure:guess).push('M'+x0+' '+y+'H'+x1);
          if(goes){const x2=px(next.a+travel(v,next)),y2=laneLine(c.eq,next.bay),m=(x1+x2)/2;(v.sure&&next.sure?sure:guess).push('M'+x1+' '+y+'C'+m+' '+y+' '+m+' '+y2+' '+x2+' '+y2);}
        });
        const g=sv('g',{class:'hs-path'+(HOLLOW.has(c.eq)?' is-hollow':''),'data-eq':c.eq});
        if(guess.length)g.append(sv('path',{class:'is-guess',d:guess.join('')}));
        if(sure.length){g.append(sv('path',{class:'is-sure',d:sure.join('')}));if(HOLLOW.has(c.eq))g.append(sv('path',{class:'is-core',d:sure.join('')}));}
        paths.append(g);
      }
      const spot=(x,y)=>{for(let i=0;i<6;i++)if(free(x+i*13-6,y-6,12,12))return x+i*13;return x;};
      for(const s of story.stops){
        if(!s.span)continue;
        const stay=s.span.stay.find(v=>s.t<=v.b)||s.span.stay[0],y=laneLine(s.span.eq,stay.bay),x=spot(px(s.t),y);
        marks.append(sv('g',{class:'hs-stop','data-eq':s.span.eq,transform:'translate('+x+' '+y+')'},sv('circle',{r:6.5}),sv('path',{d:'M-1.8 -2.6V2.6M1.8 -2.6V2.6'})));
      }
      for(const b of story.gear){
        const y=laneY(b.bay??lanes.at(-1))+9,x=spot(px(b.t),y);
        marks.append(sv('g',{class:'hs-gear',transform:'translate('+x+' '+y+')'},sv('rect',{x:-5.5,y:-5.5,width:11,height:11,rx:2}),sv('path',{d:b.down?'M0 -3V2.6M-2.4 .4L0 2.8L2.4 .4':'M0 3V-2.6M-2.4 -.4L0 -2.8L2.4 -.4'})));
      }
      // O que falta resolver aparece no ponto em que aconteceu.
      const flagged=new Map();
      for(const i of todo){const k=i.r.key+(i.r.gang||'');if(!flagged.has(k)||i.level==='error')flagged.set(k,i);}
      for(const i of flagged.values()){
        const span=at(Math.round((i.r.time-story.start)/HOUR)).find(s=>s.r.key===i.r.key);if(!span)continue;
        const stay=span.stay.find(v=>v.bay===i.stock?.bay)||span.stay.at(-1),y=laneLine(span.eq,stay.bay),x=spot((px(stay.a)+px(stay.b))/2,y);
        const g=sv('g',{class:'hs-issue is-'+i.level,tabindex:0,role:'button',transform:'translate('+x+' '+y+')'},sv('circle',{class:'hs-target',r:13}),sv('circle',{r:7}),sv('path',{d:'M0 -3.4V.8M0 3.2V3.3'}));
        g.append(sv('title',{},i.message));g.setAttribute('aria-label',i.message);
        const go=e=>{e.stopPropagation();e.preventDefault();open(i.r,i);};
        g.addEventListener('pointerdown',e=>e.stopPropagation());g.addEventListener('click',go);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')go(e);});
        marks.append(g);
      }
      // Nome do guindaste no começo de cada trecho, onde houver espaço.
      for(const c of tracks){
        let named='';
        c.stays.forEach(v=>{
          const key=v.span.r.gang+(v.cut?'|'+v.a:'');if(!v.cut&&named.split('|')[0]===String(v.span.r.gang))return;named=key;
          const text=pretty(c.eq)+(step*N>700?' · '+v.span.r.gang+'º':''),w=text.length*6.1+4,y=laneLine(c.eq,v.bay);
          for(const [dx,dy] of [[3,-6],[3,13],[step,-6],[step,13],[step*2,-6],[step*2,13]])if(px(v.a)+dx+w<gutter+plot&&free(px(v.a)+dx,y+dy-9,w,11)){
            paths.append(sv('text',{class:'hs-label',x:px(v.a)+dx,y:y+dy},text));break;
          }
        });
      }
      const film=sv('g',{class:'hs-film'+(memory.shown||calm()?'':' is-new')},bands,paths,marks);
      svg.append(pick,hover,grid,film,needle);
      wide.style.width=full+'px';
      slider.style.marginLeft=gutter+step/2-8+'px';slider.style.width=plot-step+16+'px';
      if(small)side.append(sv('text',{class:'hs-lane',x:gutter-8,y:30},'Bay'));
      wide.replaceChildren(side,svg,slider,tip);
      const hourAt=e=>Math.max(0,Math.min(N-1,Math.floor((e.clientX-svg.getBoundingClientRect().left-gutter)/step)));
      svg.addEventListener('pointerdown',e=>{if(e.button)return;tip.hidden=true;stop();choose(hourAt(e));if(e.pointerType==='mouse'){svg.setPointerCapture?.(e.pointerId);svg.dataset.drag='1';}});
      svg.addEventListener('pointerup',()=>{delete svg.dataset.drag;});
      svg.addEventListener('pointermove',e=>{
        if(e.pointerType!=='mouse')return;
        const h=hourAt(e);
        if(svg.dataset.drag){if(h!==hour)choose(h);return;}
        hover.setAttribute('x',px(story.start+h*HOUR));hover.setAttribute('visibility','visible');
        // A hora escolhida já está escrita embaixo.
        if(playing||h===hour){tip.hidden=true;return;}
        if(tip.dataset.h!==String(h)){
          tip.dataset.h=h;tip.replaceChildren(el('strong','',label(h)));
          for(const span of at(h)){const {did,made,said}=lineOf(span),row=el('div');row.dataset.eq=span.eq;row.append(el('i','hs-key'),el('b','',pretty(span.eq)),el('span','',[did,said.length>90?said.slice(0,88)+'…':said,made].filter(Boolean).join(' · ')));tip.append(row);}
          if(tip.children.length===1)tip.append(el('div','','Nada lançado nesta hora'));
        }
        tip.hidden=false;
        const x=px(story.start+(h+1)*HOUR)+8,flip=x+tip.offsetWidth>scroll.scrollLeft+scroll.clientWidth;
        tip.style.left=Math.max(scroll.scrollLeft,flip?px(story.start+h*HOUR)-tip.offsetWidth-8:x)+'px';
      });
      svg.addEventListener('pointerleave',()=>{hover.setAttribute('visibility','hidden');tip.hidden=true;delete svg.dataset.drag;});
      return {pick,needle,px,step};
    }

    // ---------- A hora escolhida manda no navio, nos números e no texto ----------
    function show(t,rest){
      const h=Math.max(0,Math.min(N-1,rest?hour:Math.floor((t-story.start)/HOUR))),inHour=rest?1:Math.min(1,(t-story.start)/HOUR-h);
      const before=story.totals[h-1]||{load:0,disch:0},after=story.totals[h],part=k=>String(Math.round(before[k]+(after[k]-before[k])*inHour));
      values.load.textContent=part('load');values.disch.textContent=part('disch');
      let lidsOpen=0;for(const steps of story.levels.values())lidsOpen+=level(steps,t);
      const boxes=ashore(story,t);values.hatch.textContent=lidsOpen;values.gear.textContent=boxes.length;
      if(h!==show.h||rest){
        show.h=h;now.textContent=label(h);slider.value=h;slider.setAttribute('aria-valuetext',label(h));
        line.pick.setAttribute('x',line.px(story.start+h*HOUR));
        const rows=at(h).map(rowOf);feed.replaceChildren(...(rows.length?rows:[el('p','hs-none','Nenhum terno lançado nesta hora.')]));
      }
      line.needle.setAttribute('visibility',rest?'hidden':'visible');
      if(!rest){const x=line.px(t);line.needle.setAttribute('x1',x);line.needle.setAttribute('x2',x);
        if(wide.offsetWidth>scroll.clientWidth&&(x>scroll.scrollLeft+scroll.clientWidth-60||x<scroll.scrollLeft+60))scroll.scrollLeft=x-scroll.clientWidth/2;}
      root.classList.toggle('is-playing',!rest);
      for(const [bay,lid] of scene.lids){
        const n=level(story.levels.get(bay)||[],t);if(n===lid.n)continue;
        lid.n=n;lid.g.classList.toggle('is-open',n>0);lid.count.textContent=n?plural(n,'aberta','abertas').replace(scene.tight?/ .*/:/$^/,''):'';
      }
      const shore=JSON.stringify(boxes);
      if(shore!==scene.shore){
        scene.shore=shore;const pile=new Map();
        scene.boxes.replaceChildren(...boxes.map(bay=>{const i=pile.get(bay)||0;pile.set(bay,i+1);
          return sv('g',{transform:'translate('+((scene.x.get(bay)??scene.width-24)+i*15)+' '+(scene.ground+12)+')'},sv('rect',{x:-6,y:-6,width:12,height:12,rx:2}),sv('path',{d:'M-6 -2H6M0 -2V6'}));}));
      }
      const moment=story.start+h*HOUR,spots=[];
      for(const c of tracks){
        const art=scene.cranes.get(c.eq),span=c.list.find(s=>s.r.time===moment);
        const pos=rest?span&&{from:span.stay.at(-1).bay,to:span.stay.at(-1).bay,p:0,stay:{...span.stay.at(-1),span}}:where(c.stays,t);
        const gone=art.g.classList.contains('is-away')||!art.g.style.transform;
        art.g.classList.toggle('is-away',!pos);if(!pos)continue;
        const xa=scene.x.get(pos.from)??scene.middle,xb=scene.x.get(pos.to)??scene.middle;
        spots.push({art,c,pos,gone,x:xa+(xb-xa)*pos.p});
      }
      spots.sort((a,b)=>a.x-b.x);
      const gap=scene.gap*.8;for(let i=1;i<spots.length;i++)if(spots[i].x-spots[i-1].x<gap){const d=(gap-(spots[i].x-spots[i-1].x))/2;spots[i-1].x-=d;spots[i].x+=d;}
      spots.forEach(({art,pos,x,gone},i)=>{
        x=Math.max(scene.gap/2,Math.min(scene.width-scene.gap/2,x));
        if(gone)art.g.style.transition='none';
        art.g.style.transform='translateX('+x.toFixed(1)+'px)';
        if(gone){art.g.getBoundingClientRect();art.g.style.transition='';}
        const span=pos.stay.span,r=span.r,halt=story.stops.find(s=>s.span===span&&s.minutes);
        art.g.classList.toggle('is-stopped',!!halt);
        const note=halt?'parou '+halt.minutes+' min':pos.p?'bay '+pos.from+' → '+pos.to:pos.stay.bay?'bay '+pos.stay.bay+(pos.stay.sure?'':'?'):'bay ?';
        if(art.note.textContent!==note)art.note.textContent=note;
        const near=i&&x-spots[i-1].x<60;
        art.tag.style.transform=near&&!spots[i-1].up?'translateY(-24px)':'';spots[i].up=near&&!spots[i-1].up;
        // Um ciclo do spreader a cada três movimentos: mostra trabalho, não conta contêiner.
        const busy=!rest&&r.moves&&!pos.p,beat=busy?(1-Math.cos((t-r.time)/HOUR*Math.PI*2*Math.max(2,Math.round(r.moves/6))))/2:.15,y=-88+beat*28;
        art.rope.setAttribute('y2',y-3);art.load.setAttribute('transform','translate(0 '+y+')');art.load.classList.toggle('is-full',Boolean(busy));
      });
    }
    function rest(){time=story.start+(hour+1)*HOUR-1;show(time,true);}
    function choose(h){
      hour=h;memory.hour=h===N-1?null:h;rest();
      const x=line.px(story.start+h*HOUR),left=scroll.scrollLeft;
      if(wide.offsetWidth>scroll.clientWidth&&(x<left+70||x+line.step>left+scroll.clientWidth))scroll.scrollLeft=x-scroll.clientWidth/2;
    }
    function face(){play.textContent=playing?'Pausar':'Ver acontecer';play.classList.toggle('is-on',Boolean(playing));}
    function stop(){if(!playing)return;cancelAnimationFrame(frame);playing=memory.time=0;hour=Math.max(0,Math.min(N-1,Math.floor((time-story.start)/HOUR)));memory.hour=hour===N-1?null:hour;face();rest();}
    function start(from){
      if(playing)return stop();
      tip.hidden=true;
      time=from>story.start&&from<story.end?from:hour>=N-1?story.start:story.start+hour*HOUR;playing=1;face();
      const pace=HOUR/Math.max(260,Math.min(800,24000/N));let before=0;
      const tick=stamp=>{
        if(!playing)return;
        if(!root.isConnected){playing=0;return;}
        if(root.closest('[hidden]'))return stop();
        memory.time=time;
        if(calm()){if(!before||stamp-before>900){before=stamp;time+=HOUR;}}
        else{if(before)time+=Math.min(80,stamp-before)*pace;before=stamp;}
        if(time>=story.end){hour=N-1;time=story.end-1;return stop();}
        if(calm()){hour=Math.floor((time-story.start)/HOUR);rest();}else show(time,false);
        frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    }
    play.onclick=()=>start();face();
    slider.oninput=()=>{const h=+slider.value;stop();choose(h);};
    let drawn=0;
    function draw(width){
      width=Math.max(280,Math.floor(width));if(width===drawn)return;drawn=width;
      scene=drawScene(width);line=drawLine(width);show.h=-1;
      playing?show(time,false):rest();
      if(wide.offsetWidth>scroll.clientWidth)scroll.scrollLeft=line.px(time)-scroll.clientWidth/2;
    }
    draw(memory.width);
    if(typeof ResizeObserver==='function')new ResizeObserver(list=>{
      const w=list[0].contentRect.width;if(!w)return;
      draw(w);memory.width=w;memory.shown=true;
    }).observe(stage);
    // A tela pode se atualizar no meio (planilha, outra aba): continua de onde estava.
    if(memory.time)start(memory.time);
    root.vos={story,choose,start,stop};
    return root;
  }
  window.vosHistoria={build,card,level,ashore,tell,output,pretty,plural,clock};
})();
