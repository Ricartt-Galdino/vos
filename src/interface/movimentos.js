// VOS · Movimentações da hora: contêineres do N4, tempos sem baixa e o registro do que houve em cada um.
// Abre com dois cliques na coluna HORA, com outro toque na hora já aberta (celular) ou com Enter.
// Cada janela guarda o próprio navio, terno, hora e intervalo: consultar aqui não muda a hora de Lançamentos
// nem a da leitura ao lado. Clicar em um intervalo abre a investigação ao lado. Nada é gravado sem confirmar.
// Tipos: 'hora' (leitura), 'vao' (investigação de um intervalo), 'parada' (registro sem N4) e 'navio' (pendentes).
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Fro=window.vosFrota,Val=window.vosValores;
  const Int=window.vosIntervalos,Lan=window.vosLancamento,Form=window.vosFormulario;
  const A=window.vosAnalysis,P=window.vosAssistant,R=window.vosRecords,J=window.vosJanelas;
  if(!A||!P||!R)return;
  const {el,btn,clock,equipment,plural,read,byId}=window.vosComum;
  const {discount}=window.vosProdutividade,fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
  const minute=60000,hour=60*minute,shortest=3;
  const floor=t=>Math.floor(t/minute)*minute;
  const kinds={LOAD:'Carga',DISCH:'Descarga'},casual={Abertura:'Abrir',Fechamento:'Fechar'};

  // Todas as horas do navio, inclusive as vizinhas de outros períodos: um intervalo pode atravessar a hora.
  function vessel(ship,slot){
    const last=A.whole(ship).last,start=s=>Per.stamp({...s,hour:0}),until=last&&start(last)>start(slot)?last:slot;
    return A.analyze(ship,{date:until.date,shift:until.shift,hour:0},true).records.filter(r=>r.id===ship.id);
  }
  const saved=id=>Fro.prefs(id).pausas||{};
  // Tudo o que a janela mostra de uma hora. Não grava nada.
  function model(ship,slot){
    const time=Per.stamp(slot),end=time+hour,gang=slot.gang,resolve=Fro.bayFor(ship.id);
    const records=vessel(ship,slot),key=Per.keyOf({...slot,id:ship.id});
    const r=records.find(x=>x.key===key)||A.analyze(ship,slot).records.find(x=>x.key===key);
    const moves=r?Int.eventsOf(r).sort((a,b)=>a.t-b.t).map(e=>movement(e,resolve)):[];
    const notes=saved(ship.id),limit=g=>P.gapMinutes(ship.id,g),every=Int.list(ship,records,limit),gaps=every.filter(g=>g.gang===gang);
    const here=gaps.filter(g=>g.a<end&&g.b>time).sort((x,y)=>y.length-x.length||x.a-y.a);
    const top=here.filter((g,i)=>g.long||i<3&&g.length>=shortest).map(g=>({...g,view:Int.review(g,records,notes)}));
    const count=code=>moves.filter(m=>m.code===code).length;
    const typed=r?r.moves+(r.mph.load2||0)+(r.mph.disch2||0):0;
    const swap=r?.mph.change==='TROCA'&&Number.isFinite(r.mph.changeMinute)?{minute:r.mph.changeMinute,eq:r.mph.second}:null;
    return {ship,r,time,end,gang,records,gaps,here,left:Int.pending(ship,records,limit,notes),small:Int.small(ship,records,limit,notes),measured:every.length>0,pace:Int.rhythms(every),first:Math.min(...gaps.map(g=>g.a),...moves.map(e=>floor(e.t))),notes,moves,top,typed,swap,load:count('LOAD'),disch:count('DISCH'),
      bays:[...new Set(moves.map(m=>m.bay).filter(Boolean))],cranes:[...new Set(moves.map(m=>m.eq))],
      posted:r?Object.entries(r.row.minutes).filter(([,n])=>n>0):[]};
  }
  const periodOf=(id,g)=>window.vosMetas.periodOf(Per.period(id,g.gang,Int.home(g)));
  // Todos os intervalos longos do navio ainda sem explicação, em qualquer terno.
  function pending(ship){
    return Int.pending(ship,vessel(ship,Est.schedule()),g=>P.gapMinutes(ship.id,g),saved(ship.id)).map(g=>({...g,period:periodOf(ship.id,g)}));
  }

  const span=g=>clock(g.a)+' – '+clock(g.b);
  function gapState(g,pace){
    const v=g.view;
    if(v.done)return ['ok','Conferido'];
    if(v.used&&!v.rest)return ['ok','Justificado'];
    const usual=pace?.get(Int.crewOf(g));
    if(!g.long&&v.used&&usual&&v.used>=g.length-usual)return ['ok',v.items.filter(i=>i.here).map(i=>i.code).join(' e ')+' explica a diferença estimada'];
    if(!g.long)return ['',''];
    return ['falta',v.used?v.rest+' min a conferir':'A conferir'];
  }
  const draws={ship:'M3 11l9-4 9 4-3 8-6 2-6-2-3-8M12 7v14M7 9V4h10v5M12 4V2',time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',box:'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10',list:'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',swap:'M4 8h16l-4-4m4 12H4l4 4',elo:'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.6-5.7l-1.3 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.6 5.7l1.3-1.2',go:'M5 12h14m-6-6 6 6-6 6',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v6M12 7v.2'};
  // Só desenhos fixos daqui passam por innerHTML; nada que venha do N4.
  function drawing(inner,cls){const i=el('span','',cls);i.setAttribute('aria-hidden','true');i.innerHTML=inner;return i;}
  const icon=name=>drawing('<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+draws[name]+'"/></svg>','bh-icone');
  const hull=deck=>{const y=deck?3:12;return drawing('<svg viewBox="0 0 25 21" fill="none"><path fill="currentColor" opacity=".2" d="M2 11h21l-4 7H6Z"/><path d="M2 11h21l-4 7H6Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><rect x="6" y="'+y+'" width="6" height="5" rx="1" fill="currentColor"/><rect x="13" y="'+y+'" width="6" height="5" rx="1" fill="currentColor"/></svg>','bh-casco');};
  const longArrow=()=>drawing('<svg viewBox="0 0 46 12"><path d="M1 6h43l-5-5m5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>','bh-seta');
  const cap=s=>s?s[0].toUpperCase()+s.slice(1):'',two=n=>String(n).padStart(2,'0');
  const tag=(text,cls='')=>el('span',text,'bh-selo '+cls);
  const link=(text,run)=>{const b=btn(text,run,'mov-link bh-link');b.append(icon('go'));return b;};
  const movement=(e,resolve)=>({t:e.t,eq:e.eq,code:e.code,unit:Int.unitOf(e)||'—',bay:resolve(e.bay)||'',raw:e.bay,zone:Int.zoneOf(e.tier),place:Int.placeOf(e),yard:e.yard||''});
  const group=(list,key)=>{
    const out=new Map();
    for(const x of list){const k=key(x);if(!out.has(k))out.set(k,[]);out.get(k).push(x);}
    return out;
  };
  const extraOf=list=>list.reduce((n,g)=>n+g.extra,0);
  const smallText=list=>plural(list.length,'pausa pequena','pausas pequenas')+' · '+extraOf(list)+' min além do ritmo';
  // Pendente em que nada mudou de um contêiner para o outro: a resposta não está no N4.
  const noClue=(m,g)=>g.long&&g.view.state==='falta'&&!g.view.used&&Int.quiet(m.ship,g,m.records);
  const spanKeys=(ship,g)=>{const out=[];for(let t=Math.floor(g.a/hour)*hour;t<g.b;t+=hour)out.push(Per.keyOf(Per.period(ship.id,g.gang,t)));return out;};
  const hourOf=key=>Per.label(Per.stamp(Per.decode(key)));
  // Maior trecho do intervalo ainda sem parada com horário.
  function freeStretch(g,covered){
    let best={a:g.a,b:g.b},most=0,from=null;
    for(let t=g.a;t<=g.b;t+=minute){
      if(t<g.b&&!covered.has(t)){from??=t;continue;}
      if(from!==null&&t-from>most){most=t-from;best={a:from,b:t};}
      from=null;
    }
    return best;
  }
  const notas=(list,g)=>list.filter(n=>n.vao!==g.id);
  // Mesma bay ou mesmo caminho do intervalo: provavelmente é daqui, mas quem diz é a pessoa.
  function fits(item,g,resolve){
    if(item.code==='CMO')return item.r.routes.some(m=>m.from===g.prev.bay&&m.to===g.next.bay);
    if(item.code!=='HCT')return false;
    return item.lines.flatMap(l=>window.vosOcorrencias.parseHatchMovements(l)).some(h=>h.bay&&resolve(h.bay)===(h.action==='opened'?g.next.bay:g.prev.bay));
  }
  function describe(s){
    const {code,v={}}=s;
    if(code==='HCT'&&v.action)return casual[v.action]+' bay '+v.bay;
    if(code==='CMO'&&v.from)return v.from+' → '+v.to;
    return Form.titles[code];
  }
  // Fechar, transladar e abrir costumam vir juntos. Junta o que se sugere com o que já está lançado e combina.
  function sequence(m,g,hints){
    const resolve=Fro.bayFor(m.ship.id),place=s=>s.code==='CMO'?1:s.v?.action==='Abertura'?2:0,steps=[];
    for(const o of hints.list)if(o.code==='CMO'||o.code==='HCT')steps.push({...o,on:true});
    for(const o of hints.maybe)steps.push({...o,on:false});
    for(const item of g.view.items)if(!item.timed&&!item.linked&&item.free&&fits(item,g,resolve)){
      const h=item.code==='HCT'&&item.lines.flatMap(l=>window.vosOcorrencias.parseHatchMovements(l))[0];
      steps.push({code:item.code,item,on:true,v:item.code==='CMO'?{from:g.prev.bay,to:g.next.bay}:{action:h.action==='opened'?'Abertura':'Fechamento',bay:resolve(h.bay)}});
    }
    return steps.length>1?steps.sort((x,y)=>place(x)-place(y)):[];
  }
  // Até onde faz sentido andar: da primeira à última hora deste terno com N4.
  function reach(id,gang){
    const times=Object.entries(read('vos-n4-moves-v1')).filter(([,list])=>list?.length).map(([k])=>Per.decode(k)).filter(x=>x?.id===id&&x.gang===gang).map(Per.stamp);
    return [Math.min(...times),Math.max(...times)];
  }
  const navioDe=id=>Fro.fleet().find(s=>s.id===id);
  const idOf=e=>[e.t,e.eq,e.code,e.unit].join('|');
  const mesmo=(e,x)=>e.t===x.t&&e.code===x.code&&e.unit===(x.unit||'—');

  // ---- Janelas abertas ----
  const abertas=new Set();let numero=0;
  const janelasDe=(tipo,id)=>[...abertas].filter(w=>w.tipo===tipo&&(!id||w.navio===id));
  function remarcar(){for(const w of abertas){if(w.tipo==='hora'){w.marcar();w.pintarComparar();}else w.pintarVer();}}
  // Qualquer lançamento, importação ou desfazer chega a todas. A que não mudou não é refeita.
  let espera=0;
  const avisar=()=>{clearTimeout(espera);espera=+setTimeout(()=>{for(const w of [...abertas])w.atualizar();},160);};
  for(const nome of ['vos-records-synced','vos-rates-updated','vos-equipment-updated','vos-analysis-settings','vos-fleet-updated','vos-progress-updated','vos-ship-removed','vos-notas','storage'])window.addEventListener(nome,avisar);

  function criar(tipo,inicio){
    const n=++numero,ficha={tipo,navio:inicio.navio},st={tab:0,minutes:false,sel:null,wide:false,anchor:null,help:false,busca:'',bay:''};
    let slot={date:inicio.slot.date,shift:inicio.slot.shift,hour:inicio.slot.hour,gang:Number(inicio.slot.gang)},current=inicio.vao||'';
    let origem=inicio.origem||null,goal=inicio.metas||null,seed=inicio.seed||null,draft=null,sujo=false,gapNow=null,feitos=[],marca='',perdido=false,destacar=()=>{},janela=null;
    const shipNow=()=>navioDe(ficha.navio),slotNow=()=>({...slot});
    const dialog=el('dialog','','mov'),head=el('div','','mov-topo'),scroll=el('div','','mov-corpo'),foot=el('div','','mov-pe');
    dialog.dataset.tipo=tipo;scroll.tabIndex=-1;scroll.dataset.foco='';
    const back=arrow('‹','Hora anterior',-1),forward=arrow('›','Próxima hora',1),title=el('h2','','mov-titulo');title.setAttribute('aria-live','polite');
    const where=el('div','','mov-onde'),steps=el('div','','mov-horas');steps.append(el('span','Hora','mov-rotulo'),back,title,forward);
    // Ternos da hora: só na leitura por bay, no lugar da etiqueta do terno.
    const deck=el('div','','bh-ternos');deck.setAttribute('role','group');deck.setAttribute('aria-label','Terno');
    head.append(where,deck,steps);
    const destino=el('div','','mov-destino'),said=el('p','','mov-aviso');said.setAttribute('role','status');
    const revert=btn('Desfazer',undo,'mov-desfazer'),buttons=el('div','','mov-botoes');
    foot.append(destino,said,revert,buttons);dialog.append(scroll,foot);
    function arrow(text,name,step){
      const b=btn(text,()=>move(step),'mov-seta');b.title=name+' ('+(step<0?'←':'→')+')';b.setAttribute('aria-label',name);return b;
    }
    // Não mexe em Lançamentos. Lado a lado, a outra leitura acompanha o horário no terno dela.
    function irPara(time,gang=slot.gang,sozinha=false){
      const deAntes=slot.gang,p=Per.period(ficha.navio,gang,time);slot={date:p.date,shift:p.shift,hour:p.hour,gang};
      Object.assign(st,{sel:null,wide:false,anchor:null,help:false,busca:'',bay:''});tell('');draw();scroll.scrollTop=0;
      // Se o terno escolhido já está na outra coluna, as duas trocam de lugar.
      if(!sozinha)for(const w of janelasDe('hora',ficha.navio))if(w!==ficha)w.irPara(time,w.slot().gang===gang?deAntes:undefined,true);
      remarcar();
    }
    function move(step){
      if((step<0?back:forward).disabled)return;
      irPara(Per.stamp(slotNow())+step*hour);
    }
    function tell(text,wrong=false){said.textContent=text;said.classList.toggle('mov-erro',wrong);}
  // A seleção é local à janela. Linhas de outros ternos servem apenas para comparação.
  function explorer(m){
    const resolve=Fro.bayFor(m.ship.id);
    const all=m.records.filter(r=>r.time===m.time&&r.gang!==m.gang).flatMap(r=>
      Int.eventsOf(r).map(e=>({...movement(e,resolve),gang:r.gang})))
      .concat(m.moves).sort((a,b)=>a.t-b.t);
    const gang=e=>e.gang??m.gang,who=e=>gang(e)+'º terno · '+equipment(e.eq);
    const at=e=>Math.floor((e.t-m.time)/minute),hh=clock(m.time).slice(0,2),stamp=n=>hh+':'+two(n);
    const bay=e=>'Bay '+(e.bay||'—'),where=e=>[bay(e),cap(e.zone)].filter(Boolean).join(' · ');
    const describe=e=>[clock(e.t),who(e),kinds[e.code],e.place||where(e),e.unit,e.yard].filter(Boolean).join(' · ');
    const amount=(n,code)=>code==='LOAD'?plural(n,'carga','cargas'):plural(n,'descarga','descargas');
    const blocks=[];
    for(const x of m.moves){
      const p=blocks.at(-1)?.[0];
      if(!p||p.eq!==x.eq||p.bay!==x.bay||p.zone!==x.zone||p.code!==x.code)blocks.push([]);
      blocks.at(-1).push(x);
    }
    // Somente um registro na bay, cercado por baixas de outro equipamento nessa mesma bay.
    const checks=new Map();
    for(const x of m.moves){
      if(!x.bay||m.moves.some(y=>y!==x&&y.eq===x.eq&&y.bay===x.bay))continue;
      const peers=all.filter(y=>y.eq!==x.eq&&y.bay===x.bay);
      for(const list of group(peers,who).values()){
        const a=list.filter(y=>floor(y.t)<floor(x.t)).at(-1),b=list.find(y=>floor(y.t)>floor(x.t));
        if(a&&b){checks.set(x,[a,x,b]);break;}
      }
    }
    const root=el('div','','bh'),top=el('div','','bh-top'),path=el('div','','bh-path');
    const layout=el('div','','bh-layout'),left=el('div','','bh-left'),side=el('aside','','bh-side');
    const tabs=el('div','','bh-tabs'),view=el('div','','bh-view'),gaps=gapList(m);
    const start=()=>checks.keys().next().value||m.moves[0];
    // Seleção, aba, busca e agrupamento ficam em st: sobrevivem quando os dados mudam e a leitura é refeita.
    let selection=(st.sel||[]).map(k=>all.find(x=>idOf(x)===k)).filter(Boolean);if(!selection.length)selection=[start()];
    const linhasDe=new WeakMap();
    const tone=rows=>rows.some(x=>checks.has(x))?'warn':rows.every(x=>x.code==='DISCH')?'out':rows.every(x=>x.code==='LOAD')?'in':'both';
    const listing=listBox();
    const near=n=>n>=st.anchor-3&&n<=st.anchor+7;
    const narrow=()=>scroll.clientWidth<=875;
    const pick=(rows,focus=true)=>{
      selection=rows;st.help=false;if(st.tab===2&&!near(at(rows[0])))st.wide=true;
      const pos=view.querySelector('.bh-rola')?.scrollTop;
      render();const box=view.querySelector('.bh-rola');if(box&&pos!=null)box.scrollTop=pos;
      if(focus&&narrow())side.scrollIntoView({block:'nearest'});
    };
    const show=(to,rows)=>{
      if(rows)selection=rows;
      if((to===0||to===3)&&gang(selection[0])!==m.gang)selection=[start()];
      st.tab=to;st.help=false;st.wide=false;st.anchor=at(selection[0]);render();
      if(narrow())tabs.scrollIntoView({block:'nearest'});
    };
    const chosen=rows=>rows.includes(selection[0]);
    // O clique troca o conteúdo; o foco volta para o mesmo botão.
    const cell=(rows,text,cls='',run=()=>pick([rows[0]]))=>{
      if(!rows?.length)return el('span','','bh-blank');
      const b=btn(String(text),run,'bh-hit '+tone(rows)+' '+cls);
      b.title=rows.map(describe).join('\n');b.setAttribute('aria-label',b.title);
      b.setAttribute('aria-pressed',String(chosen(rows)));linhasDe.set(b,rows);
      return b;
    };
    const switcher=(names,on,run)=>{
      const box=el('div','','bh-troca');
      names.forEach((name,i)=>{const b=btn(name,()=>run(i),'bh-tab');b.setAttribute('aria-pressed',String(i===on));box.append(b);});
      return box;
    };
    const heading=(text,extra)=>{const h=el('div','','bh-linha');h.append(el('h3',text),extra||'');return h;};

    // Ternos desta hora, no cabeçalho.
    deck.replaceChildren(...[...group(all,gang)].sort(([a],[b])=>a-b).map(([n,rows])=>{
      const b=btn(n+'º terno · '+[...new Set(rows.map(x=>equipment(x.eq)))].join(' → '),()=>{
        if(n===m.gang)return;
        irPara(m.time,n);
        /** @type {HTMLElement|null} */(deck.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});
      },'bh-terno');
      b.style.setProperty('--cor','var(--terno-'+n+')');b.setAttribute('aria-pressed',String(n===m.gang));return b;
    }));
    top.append(el('h3','Percurso registrado no N4'),summary(m));

    const cards=blocks.map((rows,i)=>{
      const f=rows[0],l=rows.at(-1),prev=blocks[i-1]?.at(-1);
      if(prev){
        const g=m.gaps.find(g=>g.eq===f.eq&&g.a===floor(prev.t)&&g.b===floor(f.t));
        const label=prev.eq!==f.eq?'Troca':at(f)===at(prev)?'Mesmo min':(at(f)-at(prev))+' min';
        const bridge=g&&prev.eq===f.eq?btn(label,()=>inspect(g),'bh-bridge'):el('span',label,'bh-bridge');
        bridge.title=g?'Revisar o intervalo entre as duas bays':'Tempo entre baixas';bridge.append(longArrow());if(g)bridge.dataset.vao=g.id;path.append(bridge);
      }
      const card=btn('',()=>st.tab===3?show(0,[f]):st.tab===2?show(2,[f]):pick([f],false),'bh-card '+tone(rows));
      const head=el('div'),line=el('div'),floorName=el('span','','bh-nivel');
      if(f.zone)floorName.append(hull(f.zone==='deck'));
      floorName.append([m.cranes.length>1?equipment(f.eq):'',cap(f.zone)].filter(Boolean).join(' · '));
      head.append(el('strong',bay(f)),floorName);line.append(el('b',amount(rows.length,f.code)));
      const yard=f.yard.slice(0,4);
      if(checks.has(f))line.append(tag('Conferir '+equipment(f.eq).split(' ')[0],'warn'));
      else if(yard&&rows.every(x=>x.yard.startsWith(yard)))line.append(el('small',(f.code==='LOAD'?'Do pátio ':'Para o pátio ')+yard));
      card.append(head,el('small',clock(f.t)+(at(l)!==at(f)?' – '+clock(l.t):rows.length===1?' · baixa isolada':' · mesmo minuto')),line);
      linhasDe.set(card,rows);path.append(card);return card;
    });

    const legend=(box,...extra)=>{
      const hint=el('div','','bh-legend');
      for(const [k,t] of [['in','Carga'],['out','Descarga'],['both','Carga e descarga'],['warn','Conferir']])
        if(box.querySelector('.bh-hit.'+k))hint.append(el('span',t,k));
      hint.append(...extra.map(t=>el('span',t)));return hint;
    };
    function heat(){
      const first=at(m.moves[0]),grid=el('div','',st.minutes?'bh-min':'bh-grid');
      const early=n=>{const s=el('span','','bh-blank bh-antes');s.title='Antes da primeira baixa';if(st.minutes)s.textContent=n;return s;};
      view.append(heading(st.minutes?'Minutos das '+hh+'h':'Baixas por bay · '+hh+'h',switcher(['A cada 5 min','Por minuto'],+st.minutes,i=>{st.minutes=!!i;selection=selection.slice(0,1);render();})));
      if(st.minutes){
        const byMinute=group(m.moves,at);
        for(let i=0;i<60;i++){
          const xs=byMinute.get(i),b=xs?cell(xs,two(i)):i<first?early(two(i)):el('span',two(i),'bh-blank');
          if(xs?.length>1)b.append(el('small','×'+xs.length));
          b.dataset.de=String(i);b.dataset.ate=String(i);
          grid.append(b);
        }
      }else{
        view.append(el('p','Cada coluna começa no minuto indicado. Clique em um número para ver os contêineres.','bh-nota'));
        grid.append(el('small','Bay','bh-bay'));
        for(let i=0;i<60;i+=5){const s=el('small',two(i));s.dataset.de=String(i);s.dataset.ate=String(i+4);grid.append(s);}
        for(const rows of group(m.moves,x=>x.eq+'|'+x.bay).values()){
          const f=rows[0],bins=group(rows,x=>Math.floor(at(x)/5));
          const key=btn(f.bay||'—',()=>pick([f]),'bh-bay '+tone(rows));key.title='Ver a primeira baixa da '+bay(f).toLowerCase();
          if(m.cranes.length>1)key.append(el('small',equipment(f.eq)));
          grid.append(key);
          for(let i=0;i<12;i++){
            const xs=bins.get(i);
            const c=xs?cell(xs,xs.length,'v'+Math.min(4,xs.length),()=>pick(xs)):i*5+5<=first?early():el('span','','bh-blank');
            c.dataset.de=String(i*5);c.dataset.ate=String(i*5+4);c.dataset.eq=f.eq;grid.append(c);
          }
        }
      }
      view.append(grid,legend(grid,st.minutes?'×2 Duas baixas no minuto':'Cor mais forte = mais baixas'),gaps);
    }
    function board(){
      const e=selection[0],raw=e.raw||e.bay,points=all.filter(x=>raw&&(x.raw||x.bay)===raw&&x.place&&x.zone);
      const chips=el('div','','bh-chips');
      for(const [name,rows] of group(m.moves.filter(x=>x.raw||x.bay),x=>String(x.raw||x.bay))){
        const b=btn(name,()=>pick([rows[0]],false),'bh-chip');b.setAttribute('aria-pressed',String(name===String(raw)));b.setAttribute('aria-label','Bay '+name);chips.append(b);
      }
      view.append(heading('Posições a bordo · Bay '+(raw||'—'),chips));
      if(!points.length){view.append(el('p','Sem posição completa para esta bay. Importe o MoveEvent de novo para ver a fila e a altura.','bh-nota'));return;}
      view.append(el('p','Leia o minuto da baixa em cada posição. Clique para ver o contêiner.','bh-nota'));
      const row=x=>x.place.split('-')[1],tier=x=>x.place.split('-')[2],ord=x=>+x%2?+x:-x;
      const rows=[...new Set(points.map(row))].sort((a,b)=>ord(a)-ord(b)),cut=el('div','','bh-corte');
      const plan=(zone,names)=>{
        const own=points.filter(x=>x.zone===zone),grid=el('div','','bh-plano');
        grid.style.gridTemplateColumns='48px repeat('+rows.length+',minmax(40px,1fr))';
        if(names)grid.append(el('small','Fila'),...rows.map(s=>el('small',s)));
        for(const [z,slice] of [...group(own,tier)].sort(([a],[b])=>+b-+a)){
          grid.append(el('b',z));
          for(const s of rows){const xs=slice.filter(x=>row(x)===s);grid.append(cell(xs,xs.length?xs.map(x=>':'+two(at(x))).join(' '):''));}
        }
        return grid;
      };
      const above=points.some(x=>x.zone==='deck'),below=points.some(x=>x.zone!=='deck');
      cut.append(plan('deck',true),el('div',[above&&'Deck ↑',below&&'Porão ↓'].filter(Boolean).join(' · '),'bh-agua'),plan('porão',false));
      const hint=el('div','','bh-legend');
      for(const [text,xs] of group(points,x=>checks.has(x)?equipment(x.eq)+' · '+clock(x.t):equipment(x.eq)+' · '+kinds[x.code]))hint.append(el('span',text,tone(xs)));
      hint.append(el('span','Altura na vertical'));
      view.append(cut,hint,el('p','Recorte das filas e alturas com registro. Um espaço sem baixa nesta hora não indica que a posição esteja vazia.','bh-nota'));
    }
    function compare(){
      const lanes=[...group(all,who)].sort(([a],[b])=>a<b?-1:1),box=el('div','','bh-rola bh-cmp'),head=el('div','','bh-par bh-cab');
      const others=all.some(x=>!near(at(x))),switchText=st.wide?'Ver '+stamp(Math.max(0,st.anchor-3))+' – '+stamp(Math.min(59,st.anchor+7)):'Ver a hora inteira';
      view.append(heading(st.wide||!others?'As '+all.length+' baixas':'Em torno da baixa das '+stamp(st.anchor),others?btn(switchText,()=>{st.wide=!st.wide;render();},'mov-link'):''));
      box.style.setProperty('--colunas',String(lanes.length));head.append(el('b','Hora'));
      for(const [name,rows] of lanes){const h=el('b',equipment(rows[0].eq));h.title=name;head.append(h);}
      box.append(head);
      for(const [n,rows] of group(all,at)){
        if(!st.wide&&!near(n))continue;
        const line=el('div','','bh-par');line.append(el('b',stamp(n)));
        for(const [name] of lanes){
          const xs=rows.filter(x=>who(x)===name);
          line.append(xs.length?cell(xs,[...group(xs,x=>where(x)+' · '+kinds[x.code])].map(([text,l])=>text+(l.length>1?' ×'+l.length:'')).join(' / ')):el('span','—','bh-traco'));
        }
        box.append(line);
      }
      view.append(box,el('p','O traço indica que não houve baixa nesse minuto. Cada coluna mostra o equipamento informado no N4.','bh-nota'));
    }
    function listBox(){
      const box=el('div','','bh-list'),find=el('div','','bh-busca'),input=el('input'),choose=el('select'),wrap=el('div','','bh-rola'),table=el('table'),headRow=table.createTHead().insertRow(),body=table.createTBody();
      // Pátio e posição completa existem nos MoveEvent importados depois de 30/12/2026. Sem eles, fica só a bay.
      const full=m.moves.some(e=>e.place||e.yard),pair=m.cranes.length>1;
      input.type='search';input.placeholder='Buscar por contêiner, posição ou hora';input.setAttribute('aria-label','Buscar por contêiner, posição, pátio ou hora');
      choose.setAttribute('aria-label','Bay');choose.append(new Option('Todas as bays',''),...m.bays.map(b=>new Option('Bay '+b,b)));
      find.append(input,choose);
      for(const name of ['Baixa','Contêiner','Movimento','A bordo',...full?['Pátio']:[],...pair?['Guindaste']:[]]){const th=el('th',name);th.scope='col';headRow.append(th);}
      m.moves.forEach((e,i)=>{
        const tr=body.insertRow();tr.dataset.mov=String(i);if(checks.has(e))tr.className='bh-conferir';
        tr.insertCell().textContent=clock(e.t);tr.insertCell().append(btn(e.unit,()=>pick([e]),'bh-unidade'));
        tr.insertCell().append(el('span',kinds[e.code],tone([e])));
        const place=tr.insertCell();place.textContent=e.place?[e.place,cap(e.zone)].filter(Boolean).join(' · '):where(e);
        if(e.raw&&e.raw!==e.bay)place.title='No N4: bay '+e.raw;
        if(full)tr.insertCell().textContent=e.yard||'—';if(pair)tr.insertCell().textContent=equipment(e.eq);
        tr.onclick=ev=>{if(!/** @type {Element} */(ev.target).closest('button'))pick([e]);};
      });
      const none=el('p','Nenhuma baixa encontrada.','bh-nota');none.hidden=true;
      const filtrar=()=>{
        st.busca=input.value;st.bay=choose.value;
        const term=input.value.trim().toLowerCase();let seen=0;
        for(const tr of body.rows){const e=m.moves[+tr.dataset.mov];tr.hidden=!!choose.value&&e.bay!==choose.value||!!term&&!(describe(e)+' '+e.place.replaceAll('-','')).toLowerCase().includes(term);if(!tr.hidden)seen++;}
        none.hidden=seen>0;wrap.scrollTop=0;
      };
      input.oninput=choose.onchange=filtrar;input.value=st.busca;choose.value=m.bays.includes(st.bay)?st.bay:'';if(st.busca||choose.value)filtrar();
      wrap.append(table,none);box.append(find,wrap);
      if(!full)box.append(el('p','Para ver o pátio e a posição a bordo, importe o MoveEvent de novo.','bh-nota'));
      return box;
    }

    const unit=x=>{
      const box=el('div','','bh-unit'),line=el('div'),yard='Pátio '+(x.yard||'—'),ship='Navio '+(x.place||bay(x));
      line.append(el('b',x.unit),tag(kinds[x.code],x.code==='LOAD'?'in':'out'));
      box.append(line,el('small',x.code==='LOAD'?yard+'  →  '+ship:ship+'  →  '+yard));return box;
    };
    const caption=(text,badge)=>{const h=el('div','','bh-info');h.append(el('span',text,'bh-caption'),badge);return h;};
    const focusLine=(time,extra)=>{const h=el('div','','bh-info bh-foco');h.append(el('strong',time),extra);return h;};
    function details(){
      const f=selection[0];side.replaceChildren();
      if(st.help){
        side.append(caption('Como ler esta hora',btn('Fechar',()=>{st.help=false;details();},'mov-link')));
        for(const text of ['Cada bloco reúne baixas seguidas na mesma bay, no mesmo nível e no mesmo sentido. Os minutos nas setas são o tempo entre as baixas que separam os blocos.',
          'Na grade, o hachurado vem antes da primeira baixa e não conta como pausa. Um minuto sem baixa não comprova que o guindaste parou.',
          'A marca ×2 indica dois contêineres registrados no mesmo minuto, sem dizer se foram içados juntos.',
          'A posição a bordo é bay, fila e altura. Por exemplo, 50-14-08 é bay 50, fila 14 e altura 08.',
          'O destaque âmbar pede conferência. Nada foi corrigido nem lançado.'])side.append(el('p',text));
        return;
      }
      if(selection.length>1){
        const from=Math.floor(at(f)/5)*5;
        side.append(caption(where(f),tag(equipment(f.eq))),focusLine(stamp(from)+' – '+stamp(from+4),tone(selection)==='both'?tag(plural(selection.length,'baixa','baixas')):tag(amount(selection.length,f.code),tone(selection))),
          el('p','Selecione um contêiner para ver a origem e o destino.'));
        const rows=el('div','','bh-pares');
        for(const x of selection){const b=btn('',()=>pick([x]),'bh-row');b.append(el('span',clock(x.t)),el('b',x.unit),el('small',x.place||bay(x)));rows.append(b);}
        side.append(rows,link('Ver posições a bordo',()=>show(1)));return;
      }
      const check=checks.get(f),lane=all.filter(x=>who(x)===who(f)),same=lane.filter(x=>x!==f&&at(x)===at(f));
      side.append(caption(same.length?(same.length===1?'Duas':String(same.length+1))+' baixas no minuto':'Baixa selecionada',check?tag('Conferir equipamento','warn'):tag(equipment(f.eq))),focusLine(clock(f.t),el('b',where(f))));
      if(gang(f)!==m.gang)side.append(el('p','Comparando com o '+gang(f)+'º terno.'));
      side.append(...[f,...same].map(unit));
      if(check){
        const crane=equipment(f.eq),rows=el('div','','bh-mini'),head=el('div','','bh-row bh-cab');
        side.append(el('h3','O '+crane+' fez essa '+kinds[f.code].toLowerCase()+'?'),el('p','É a única baixa do '+crane+' na bay '+f.bay+' nesta hora. O '+equipment(check[0].eq)+' registrou baixas nessa bay antes e depois. Confira antes de lançar um translado.'));
        head.append(el('span','Hora'),el('span','Guindaste'),el('span','Posição a bordo'));rows.append(head);
        for(const x of check){
          const b=btn('',()=>pick([x]),'bh-row'+(x===f?' warn':''));
          b.append(el('span',clock(x.t)),el('span',equipment(x.eq)),el('span',x.place||bay(x)));rows.append(b);
        }
        side.append(rows);
      }else{
        const seq=el('div','','bh-seq'),before=lane.filter(x=>at(x)<at(f)).at(-1),after=lane.find(x=>at(x)>at(f));
        const row=(word,x,run,more)=>{const b=btn('',run,'bh-row');b.append(el('small',word),el('b',clock(x.t)),el('span',[bay(x),kinds[x.code]||'',more].filter(Boolean).join(' · ')));seq.append(b);};
        // A primeira e a última baixa da hora se ligam às horas vizinhas pelo intervalo.
        const edge=previous=>{
          const g=gang(f)===m.gang&&m.gaps.find(g=>g.eq===f.eq&&(previous?g.b===floor(f.t)&&g.a<m.time:g.a===floor(f.t)&&g.b>=m.end));
          if(g)row(previous?'Antes':'Depois',previous?g.prev:g.next,()=>inspect(g),'Revisar');
          else seq.append(el('p',(previous?'Primeiro':'Último')+' minuto com baixa nesta hora.'));
        };
        seq.append(el('h3','Sequência do '+equipment(f.eq)));
        if(before)row('Antes',before,()=>pick([before]));else edge(true);
        if(after)row('Depois',after,()=>pick([after]));else edge(false);
        side.append(seq);
        if(same.length)side.append(el('p','O arquivo só informa o minuto. A ordem dessas baixas é desconhecida.'));
      }
      side.append(check&&st.tab!==2?link('Comparar guindastes',()=>show(2)):st.tab===1?link('Localizar na lista',()=>show(3)):link('Ver posições a bordo',()=>show(1)));
    }
    const names=[['Baixas','time'],['A bordo','box'],['Comparar','swap'],['Lista','list']];
    const tabButtons=names.map(([name,draw],i)=>{const b=btn('',()=>show(i),'bh-tab');b.append(icon(draw),name);return b;});
    tabs.append(...tabButtons);
    // O botão clicado é refeito; sem isto o teclado perderia o lugar.
    function render(){
      const had=view.contains(document.activeElement)||side.contains(document.activeElement);
      cards.forEach((b,i)=>b.setAttribute('aria-pressed',String(blocks[i].includes(selection[0]))));
      tabButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(st.tab===i)));
      view.replaceChildren();listing.hidden=st.tab!==3;
      if(st.tab===0)heat();if(st.tab===1)board();if(st.tab===2)compare();
      for(const tr of /** @type {NodeListOf<HTMLElement>} */(listing.querySelectorAll('[data-mov]')))tr.classList.toggle('bh-escolhida',m.moves[+tr.dataset.mov]===selection[0]);
      st.sel=selection.map(idOf);details();destacar();
      const now=/** @type {HTMLElement|null} */((st.tab===3?listing:view).querySelector('.bh-hit[aria-pressed=true],.bh-escolhida'));
      if(had)(now?.matches('button')?now:tabButtons[st.tab]).focus({preventScroll:true});
      const box=now?.closest('.bh-rola');
      if(box)requestAnimationFrame(()=>{
        const a=now.getBoundingClientRect(),b=box.getBoundingClientRect();
        if(a.top<b.top+34||a.bottom>b.bottom)box.scrollTop+=a.top-b.top-b.height*.45;
      });
    }
    st.anchor??=at(selection[0]);
    // O intervalo em investigação aparece aqui: os minutos parados e as baixas logo antes e logo depois.
    destacar=()=>{
      const vaos=janelasDe('vao',ficha.navio).map(w=>w.vao()).filter(g=>g&&g.gang===m.gang&&g.a<m.end&&g.b>m.time);
      const beira=x=>vaos.some(g=>x.gang==null&&x.eq===g.eq&&(mesmo(x,g.prev)||mesmo(x,g.next)));
      const parado=(de,ate,eq)=>vaos.some(g=>(!eq||g.eq===eq)&&m.time+de*minute<g.b&&m.time+(ate+1)*minute>g.a+minute);
      for(const b of /** @type {NodeListOf<HTMLElement>} */(root.querySelectorAll('.bh-hit,.bh-card')))b.classList.toggle('bh-beira',!!linhasDe.get(b)?.some(beira));
      for(const b of /** @type {NodeListOf<HTMLElement>} */(view.querySelectorAll('[data-de]')))b.classList.toggle('bh-parado',!b.matches('.bh-hit')&&parado(+b.dataset.de,+b.dataset.ate,b.dataset.eq));
      for(const tr of /** @type {NodeListOf<HTMLElement>} */(listing.querySelectorAll('[data-mov]')))tr.classList.toggle('bh-beira',beira(m.moves[+tr.dataset.mov]));
      for(const b of /** @type {NodeListOf<HTMLElement>} */(root.querySelectorAll('[data-vao]'))){const on=vaos.some(g=>g.id===b.dataset.vao);b.classList.toggle('mov-aceso',on);on?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current');}
    };
    left.append(tabs,view,listing);layout.append(left,side);
    root.append(top,path,layout,footer(m,()=>{st.help=!st.help;details();if(st.help&&narrow())side.scrollIntoView({block:'nearest'});}));render();return root;
  }
  // O que já está no VOS nesta hora e os caminhos que saem dela.
  function footer(m,explain){
    const box=el('div','','bh-footer'),info=el('p','','bh-ja'),links=el('div','','bh-acoes');info.append(icon('info'));
    if(m.posted.length){
      const items=m.here.flatMap(g=>Int.review(g,m.records,m.notes).items),sure=code=>items.some(i=>i.code===code&&(i.timed||i.here));
      const loose=m.posted.filter(([code])=>!sure(code)).map(([code])=>code);
      for(const [code,n] of m.posted){const b=el('b',code+' · '+n+' min no VOS');b.title=Val.descriptions[code]||'';info.append(b);}
      info.append(el('span',!loose.length?'Intervalo confirmado.':loose.length===m.posted.length?'Sem intervalo confirmado.':loose.join(' e ')+' sem intervalo confirmado.'));
    }else info.append(el('span',m.cranes.map(equipment).join(' → ')+' · Primeira baixa às '+clock(m.moves[0].t)+' e última às '+clock(m.moves.at(-1).t)+'.'));
    links.append(btn('Registrar intervalo',()=>abrirParada(m.ship,slotNow(),{origem:ficha}),'mov-registrar'),...shipLink(m),btn('Abrir em Lançamentos',lancar,'mov-link mov-lancar'),btn('Como ler os dados',explain,'mov-link bh-ajuda'));
    box.append(info,links);return box;
  }
  function gapList(m){
    const box=el('section','','mov-tempos'),line=el('div','','bh-linha'),least=P.gapMinutes(m.ship.id,m.gang),long=m.top.filter(g=>g.long);
    const open=long.some(g=>gapState(g,m.pace)[0]==='falta');
    line.append(el('h3','Maiores intervalos entre baixas'),tag((long.length||'Nenhum')+' de '+least+' min ou mais',open?'warn':'out'));box.append(line);
    if(!m.top.length)box.append(el('p',m.moves.length?'Nenhum intervalo de '+shortest+' min ou mais nesta hora.':'Nenhum intervalo medido nesta hora.','bh-nota'));
    const rows=el('div','','bh-vaos');if(m.top.length)box.append(rows);
    for(const g of m.top){
      const [state,text]=gapState(g,m.pace),row=btn('',()=>inspect(g),'mov-tempo'+(state?' mov-'+state:'')),middle=el('span','','mov-quando');
      const notes=[g.route];
      if(m.cranes.length>1)notes.unshift(equipment(g.eq));
      if(g.a<m.time)notes.push('vem da hora anterior');
      if(g.b>=m.end)notes.push('segue na próxima hora');
      middle.append(el('b',span(g)),el('small',notes.join(' · ')));
      if(text)middle.append(el('em',(state==='ok'?'✓ ':'')+text));
      if(g.long)for(const o of Int.compare(m.ship,g,m.records,x=>P.gapMinutes(m.ship.id,x)).filter(o=>o.stop))
        middle.append(el('small',o.stop.both+' min sem baixa junto com o '+o.gang+'º terno'));
      if(noClue(m,g))middle.append(el('span','Sem pista no N4','mov-sempista'));
      row.append(middle,el('strong',g.length+' min'));
      row.dataset.vao=g.id;row.title='Revisar: ver o que houve antes e depois e registrar o motivo';
      rows.append(row);
    }
    // Empates com o último mostrado: ficam à mão, sem ocupar mais um cartão.
    const last=m.top.at(-1),ties=last?m.here.filter(g=>g.length===last.length&&!m.top.some(x=>x.id===g.id)):[];
    if(ties.length===1){
      const p=el('p','Outro intervalo de '+last.length+' min entre '+clock(ties[0].a)+' e '+clock(ties[0].b)+'. ','bh-nota');
      p.append(btn('Ver trecho',()=>inspect(ties[0]),'bh-trecho'));box.append(p);
    }else if(ties.length){
      const p=el('p','Outros '+ties.length+' intervalos de '+last.length+' min: ','bh-nota');
      ties.sort((x,y)=>x.a-y.a).forEach((g,i)=>p.append(i?', ':'',btn(span(g),()=>inspect(g),'bh-trecho')));box.append(p);
    }
    const few=m.small.filter(g=>g.gang===m.gang&&Int.home(g)===m.time);
    if(few.length){
      const p=box.querySelector('.bh-vaos+.bh-nota')||el('p','','bh-nota');
      p.append(el('span',(p.textContent?' · ':'')+smallText(few)+' nesta hora','mov-curtas'));box.append(p);
    }
    return box;
  }
  function postedNow(m){
    if(!m.posted.length)return [];
    const done=el('p','','mov-lancado');done.append(el('span','Já lançado nesta hora'));
    for(const [code,n] of m.posted){const chip=el('b',code+' '+n+' min');chip.title=Val.descriptions[code]||'';done.append(chip);}
    return [done];
  }
  const shipLink=m=>m.measured?[btn((m.left.length?plural(m.left.length,'pendente','pendentes')+' no navio':'Ver o navio todo')+' →',()=>abrirNavio(m.ship,slotNow(),ficha),'mov-link mov-do-navio')]:[];
  // Leva Lançamentos para esta hora, só quando a pessoa pede.
  function lancar(){
    const ship=shipNow();if(!ship)return;
    J.ceder(dialog);
    R.open(ship,{...Per.period(ship.id,slot.gang,Per.stamp(slotNow())),gang:slot.gang});
  }
  // Pausas pequenas do terno, somadas por hora. Tocar na hora leva até ela.
  function smallList(list){
    const box=el('details','','mov-pequenas'),hours=new Map(),rows=el('div','','mov-horas-curtas'),rhythms=new Map(list.map(g=>[g.eq,g.rhythm]));
    box.append(el('summary',smallText(list)));
    box.append(el('small','Ritmo: '+[...rhythms].map(([eq,n])=>equipment(eq)+', 1 contêiner a cada '+n+' min').join(' · ')));
    for(const g of list){const t=Int.home(g);if(!hours.has(t))hours.set(t,[]);hours.get(t).push(g);}
    for(const [t,own] of [...hours].sort((x,y)=>x[0]-y[0])){
      const b=btn('',()=>abrirHora(shipNow(),{...Per.period(ficha.navio,own[0].gang,t),gang:own[0].gang},{junto:janelasDe('hora',ficha.navio).length?null:ficha}));
      b.append(el('b',Per.label(t)),el('span',plural(own.length,'pausa','pausas')+' · '+extraOf(own)+' min'));b.title=Per.dateLabel(t)+' · '+own.map(span).join(', ');rows.append(b);
    }
    box.append(rows);return box;
  }

  // ---- O que falta conferir no navio, em todos os ternos ----
  function shipList(m){
    const box=el('section','','mov-navio');
    if(!m.left.length)box.append(el('p','Nenhum intervalo a conferir neste navio.','mov-nota mov-limpo'));
    for(const gang of new Set([...m.left,...m.small].map(g=>g.gang).sort((a,b)=>a-b))){
      const own=m.left.filter(g=>g.gang===gang),few=m.small.filter(g=>g.gang===gang),title=el('h3',Est.gangLabel(gang));title.className='mov-crew';title.style.setProperty('--cor','var(--terno-'+gang+')');
      if(own.length)title.append(el('small',plural(own.length,'intervalo','intervalos')));box.append(title);
      const rows=el('div','','mov-grade');box.append(rows);
      for(const g of own){
        const row=btn('',()=>inspect(g),'mov-tempo mov-falta'),middle=el('span','','mov-quando'),size=el('span','','mov-tamanho');
        size.append(el('b',String(g.length)),el('small','min'));
        middle.append(el('b',span(g)),el('small',[Per.dateLabel(g.a).slice(0,5),equipment(g.eq),g.route].join(' · ')));
        if(g.view.used)middle.append(el('em',g.view.rest+' min a conferir'));
        if(noClue(m,g))middle.append(el('span','Sem pista no N4','mov-sempista'));
        row.dataset.vao=g.id;row.append(size,middle,el('span','Revisar','mov-acao'));rows.append(row);
      }
      if(few.length)box.append(smallList(few));
    }
    return box;
  }
  function limits(m){
    const box=el('fieldset','','mov-limites'),{ship}=m;box.append(el('legend','Mostrar a partir de quantos minutos'));
    for(let gang=1;gang<=ship.gangs;gang++){
      const l=el('label',gang+'º terno'),i=el('input');i.type='text';i.inputMode='numeric';i.maxLength=3;i.value=String(P.gapMinutes(ship.id,gang));i.dataset.gang=String(gang);
      i.onfocus=()=>i.select();
      i.onchange=()=>{
        const values={};for(let g=1;g<=5;g++)values[g]=P.gapMinutes(ship.id,g);
        values[gang]=Number(i.value.replace(/\D/g,''))||P.gapDefault;
        try{P.saveGapMinutes(ship.id,values);}catch{return tell('Não foi possível salvar. Tente de novo.',true);}
        P.refresh();avisar();
        // Quem saiu do campo com Tab já está no próximo: a lista é refeita e o lugar continua o mesmo.
        setTimeout(()=>{
          const at=/** @type {HTMLElement} */(document.activeElement)?.dataset?.gang;draw();
          if(at)/** @type {HTMLElement|null} */(scroll.querySelector('.mov-limites [data-gang="'+at+'"]'))?.focus({preventScroll:true});
        });
      };
      l.append(i,'min');box.append(l);
    }
    return box;
  }
  function summary(m){
    const box=el('div','','mov-resumo'),every=el('span','','bh-baixas');every.append(el('b',String(m.moves.length)),m.moves.length===1?'baixa':'baixas');box.append(every);
    for(const [n,one,many,cls] of [[m.load,'carga','cargas','carga'],[m.disch,'descarga','descargas','descarga']])
      if(n){const s=el('span','','mov-total mov-'+cls);s.append(el('b',String(n)),n===1?one:many);box.append(s);}
    if(m.typed!==m.moves.length)box.append(el('span','Na tabela: '+m.typed,'mov-difere'));
    return box;
  }

  // ---- Revisão de um intervalo ----
  const inspect=g=>abrirVao(shipNow(),g,{origem:ficha});
  // Outro intervalo na mesma janela de investigação.
  function trocarVao(g,de=origem,metas=goal){
    gapNow=null;current=g.id;origem=de;goal=metas;draft=null;sujo=false;perdido=false;slot={...Per.period(ficha.navio,g.gang,Int.home(g)),gang:g.gang};
    tell('');draw();scroll.scrollTop=0;scroll.focus({preventScroll:true});remarcar();
  }
  // O mesmo horário nos outros ternos e no rádio. É pista: quem diz o que houve é a pessoa.
  function crossings(m,g){
    const out=[],others=Int.compare(m.ship,g,m.records,x=>P.gapMinutes(m.ship.id,x)),notes=window.vosNotas?.todas()||[];
    if(others.length){
      const box=el('section','','mov-cruza');box.append(el('h3','No mesmo horário'));
      for(const o of others){
        const row=el('div','','mov-outro');row.style.setProperty('--cor','var(--terno-'+o.gang+')');
        row.append(el('b',o.gang+'º terno · '+equipment(o.eq)));
        if(o.stop)row.append(el('span','Também ficou sem baixa das '+clock(o.stop.a)+' às '+clock(o.stop.b)+'. '+o.stop.both+' min juntos: pode ser a mesma causa.'));
        else row.append(el('span','Teve '+plural(o.moves.length,'baixa','baixas')+' às '+o.moves.slice(0,5).map(clock).join(', ')+(o.moves.length>5?'…':'')+'. A parada pode ser só deste terno.'));
        box.append(row);
      }
      out.push(box);
    }
    const asked=notes.find(n=>n.vao===g.id),near=(window.vosNotasRegras?.perto(notas(notes,g),g,m.ship.id)||[]).slice(0,3);
    if(window.vosNotas){
      const box=el('section','','mov-radio');box.append(el('h3','Bloco da operação'));
      for(const n of near){
        const row=el('div','','mov-pista');
        row.append(el('b','Pista do rádio · '+window.vosNotasRegras.hora(n.inicio)+(n.fim!=null?' às '+window.vosNotasRegras.hora(n.fim):'')),el('span',n.texto));
        box.append(row);
      }
      if(near.length)box.append(el('p','A anotação não confirma o motivo nem a duração da parada.','mov-nota'));
      if(asked)box.append(el('p',asked.fim==null?'Retorno pedido às '+window.vosNotasRegras.hora(asked.inicio)+'. O Bloco vai cobrar.':'Retorno recebido às '+window.vosNotasRegras.hora(asked.fim)+(asked.resposta||asked.texto?' · '+(asked.resposta||asked.texto):''),'mov-nota'));
      else if(g.view.state==='falta'){
        const ask=btn('Pedir retorno',()=>{
          const now=Date.now();
          try{window.vosNotas.guardar({id:crypto.randomUUID(),texto:'O que houve das '+clock(g.a)+' às '+clock(g.b)+(g.next.bay?' na bay '+g.next.bay:''),inicio:now,fim:null,navio:m.ship.id,navioNome:m.ship.name,terno:g.gang,guindaste:g.eq,retorno:true,lembrar:now+15*minute,avisado:false,fixado:false,prints:[],vao:g.id});}
          catch{return tell('Não foi possível guardar o lembrete. Tente de novo.',true);}
          window.vosBloco?.conferir();draw(rascunho());avisar();tell('Guardado no Bloco. O VOS cobra em 15 minutos. Nada foi lançado.');
        },'mov-registrar');
        ask.title='Guarda um lembrete no Bloco da operação. Não lança nada na planilha';box.append(ask);
      }
      if(box.children.length>1)out.push(box);
    }
    return out;
  }
  function writePauses(change){
    const id=ficha.navio;window.vosUndo?.flush();
    if(!Fro.save(id,{...Fro.prefs(id),pausas:change(saved(id))}))return tell('Não foi possível salvar. Tente de novo.',true);
    anotarPasso();
    window.dispatchEvent(new Event('vos-analysis-settings'));P.refresh();return true;
  }
  function undo(){
    // Só desfaz daqui se nada mudou depois em outro lugar.
    const steps=window.vosUndo.steps();feitos=feitos.filter(s=>steps.includes(s));
    if(!feitos.length)return void(revert.hidden=true);
    if(steps.at(-1)!==feitos.at(-1))return tell('Houve outra mudança depois. Use Ctrl+Z em Lançamentos ou o Histórico para voltar aos poucos.',true);
    feitos.pop();window.vosUndo.undo();draw();tell('Desfeito.');(revert.hidden?scroll:revert).focus({preventScroll:true});
  }
  function posted(m,g){
    const box=el('section','','mov-ja'),v=g.view,resolve=Fro.bayFor(m.ship.id),many=v.rows.length>1;
    box.append(el('h3','O que já foi lançado'));
    if(!v.items.length){box.append(el('p','Nada lançado '+(many?'nas horas deste intervalo.':'nesta hora.'),'mov-nota'));return box;}
    const free=v.items.filter(i=>!i.timed&&!i.linked&&i.free),match=free.filter(i=>fits(i,g,resolve));
    for(const item of v.items){
      const row=el('div','','mov-item'+(item.here?' mov-ok':'')),text=el('div');
      const size=item.missing?'sem tempo':Val.timeFields.has(item.code)?item.minutes+' min':'';
      text.append(el('b',[item.code,size,many?hourOf(item.key):''].filter(Boolean).join(' · ')),el('span',item.text||'Sem frase'));
      if(!item.timed&&!item.linked&&item.free&&fits(item,g,resolve))text.append(el('small','Combina com este intervalo'));
      if(item.elsewhere.length)text.append(el('small','Já contado em '+item.elsewhere.map(x=>clock(x.a)+'–'+clock(x.b)).join(', ')));
      row.append(text);
      if(item.timed)row.append(el('span','✓ '+item.here+' min aqui, pelo horário','mov-selo'));
      else if(item.linked||item.free){
        // Só um lançamento combina: o botão já diz o que será contado.
        const only=match.length===1&&match[0]===item;
        const b=btn(only?'Vincular '+item.code+' · '+item.free+' min':(item.linked?'✓ ':'')+'Ocorreu aqui',()=>{
          if(!writePauses(p=>Int.link(p,g,item,!item.linked)))return;
          tell(item.linked?item.code+' não conta mais neste intervalo.':item.code+' confirmado neste intervalo.');draw(rascunho());
          [...scroll.querySelectorAll('.mov-aqui')].find(n=>n.dataset.item===item.id)?.focus({preventScroll:true});
        },'mov-aqui');
        b.dataset.item=item.id;b.setAttribute('aria-pressed',String(item.linked));row.append(b);
      }
      box.append(row);
    }
    return box;
  }
  // Um passo por linha, cada um com a sua marca. Lê tudo de uma vez.
  function chain({steps,ship,gap,key,keys,bays}){
    const node=el('div','','mov-passos'),form={node,read,changed(){}},change=()=>form.changed(),parts=[];let target=key;
    if(keys.length>1){
      const box=el('fieldset','','mov-opcoes mov-hora');box.append(el('legend','Lançar em'));
      for(const k of keys){const l=el('label'),i=el('input');i.type='radio';i.name='mov-seq'+n;i.checked=k===key;i.onchange=()=>{target=k;for(const p of parts)p.form?.move(k);change();};l.append(i,el('span',hourOf(k)));box.append(l);}
      node.append(box);
    }
    for(const step of steps){
      const box=el('div','','mov-passo'),head=el('label'),tick=el('input'),name=el('span');tick.type='checkbox';tick.checked=step.on;
      name.append(el('b',step.code+' '),step.code==='CMO'?'Translado '+describe(step):describe(step));head.append(tick,name);box.append(head);
      const part={step,tick,form:null};
      if(step.item)head.append(el('small','já lançado, '+step.item.free+' min'));
      else{
        if(!step.on)box.append(el('small',step.why));
        part.form=Form.create({ship,gap,code:step.code,v:step.v,key,keys:[],bays,free:null,brief:true});part.form.changed=change;
        part.form.node.hidden=!step.on;box.append(part.form.node);
      }
      tick.onchange=()=>{if(part.form)part.form.node.hidden=!tick.checked;change();};
      parts.push(part);node.append(box);
    }
    function read(){
      const on=parts.filter(p=>p.tick.checked),occs=[],base={code:'Sequência',seq:occs,key:target,links:on.filter(p=>p.step.item).map(p=>p.step.item)};
      if(!on.length)return {...base,error:'Marque pelo menos um passo.'};
      for(const p of on)if(p.form){
        const occ=p.form.read();
        if(occ.error)return {...base,error:describe(p.step)+': '+occ.error.replace(/^\p{L}/u,c=>c.toLowerCase())};
        occs.push(occ);
      }
      if(occs.filter(o=>o.code==='HCT').length>1&&occs.some(o=>o.code==='HCT'&&o.same))return {...base,error:'O tempo de HCT já está na tabela, sem frase. Lance cada tampa separada.'};
      return base;
    }
    return form;
  }
  // kept: o que a pessoa já estava preenchendo continua na tela quando só o contexto muda.
  function review(m,g,kept){
    const {ship}=m,hints=Int.suggest(ship,g,m.records),v=g.view,keys=spanKeys(ship,g),home=Per.keyOf(Per.period(ship.id,g.gang,Int.home(g)));
    const form=el('form','','mov-revisao'),left=el('div','','mov-preencher'),right=el('div','','mov-contexto');
    form.noValidate=true;form.onsubmit=e=>{e.preventDefault();confirm();};
    form.id='mov-form-'+n;
    const bar=el('div','','mov-sub'),[state,label]=gapState(g),what=el('div','','mov-intervalo');
    what.append(el('small',ship.name+' · '+Per.dateLabel(g.a).slice(0,5)+' · '+hourOf(home)),el('b',clock(g.a)+' – '+clock(g.b)));
    bar.append(btn('Ver movimentações',verHora,'mov-link mov-ver'),what,el('span',g.length+' min sem baixa'+(state==='ok'?' · '+label.toLowerCase():''),'mov-selo mov-'+(state||'neutro')));

    // Esquerda: o que já existe e o que falta contar.
    const choose=el('section','','mov-motivos'),tiles=el('div','','mov-siglas'),rest=el('div','','mov-outras'),why=el('p','','mov-porque'),fields=el('div');
    choose.append(el('h3',v.items.some(i=>i.here)?'Adicionar outra ocorrência':'O que houve aqui?'),tiles,rest,why,fields);
    const options=[...hints.list],used=new Set(options.map(o=>o.code));
    for(const code of Form.order)if(!used.has(code))options.push({code});
    // Vindo das Metas, as quatro paradas que descontam das horas ficam à vista, depois das sugestões do N4.
    const top=goal?options.filter(o=>o.why||discount.includes(o.code)):options.slice(0,Math.max(3,hints.list.length));
    const first=top,others=options.filter(o=>!top.includes(o)),controls=[];
    const tile=(o,small)=>{
      const b=btn('',()=>pick(draft?.option===o?null:o),small?'mov-outra':'mov-sigla'+(o.why?' mov-sugerida':''));
      b.append(el('b',o.code),el('span',describe(o)));b.dataset.sigla=o.code;b.setAttribute('aria-pressed','false');controls.push([b,o]);return b;
    };
    const steps=sequence(m,g,hints),whole=steps.length?{code:'Sequência',steps}:null;
    if(whole){
      const b=btn('',()=>pick(draft?.option===whole?null:whole),'mov-sigla mov-sugerida mov-sequencia');
      b.append(el('b','Sequência'),el('span',steps.map(describe).join(' + ')));b.dataset.sigla='SEQ';b.setAttribute('aria-pressed','false');controls.push([b,whole]);tiles.append(b);
    }
    const more=btn('',()=>{rest.hidden=!rest.hidden;more.setAttribute('aria-expanded',String(!rest.hidden));},'mov-sigla');
    // Escolhido um dos outros motivos, a lista se recolhe e ele fica no lugar de "Mais".
    const nameMore=o=>{more.replaceChildren(el('b',o?o.code:'Mais'),el('span',o?describe(o):'Outros motivos'));more.classList.toggle('mov-escolhida',!!o);rest.hidden=true;more.setAttribute('aria-expanded','false');};
    tiles.append(...first.map(o=>tile(o)),more);rest.append(...others.map(o=>tile(o,true)));

    // Direita: antes e depois, prévia e distribuição do tempo.
    const around=el('section','','mov-antes');around.append(el('h3','Antes e depois da pausa'));
    for(const [word,e] of [['Última',g.prev],['Primeira',g.next]]){
      const line=el('div','','mov-ponto mov-'+(e.code==='DISCH'?'descarga':'carga')),zone=e.zone?(e.zone==='deck'?' no deck':' no porão'):'';
      const text=el('div');text.append(el('b',word+' '+kinds[e.code].toLowerCase()+zone),el('small',[e.place||(e.bay?'Bay '+e.bay:'Bay não informada'),e.unit,e.yard&&'pátio '+e.yard].filter(Boolean).join(' · ')));
      line.append(el('strong',clock(e.t)),text);around.append(line);
    }
    if(noClue(m,g))around.append(el('p','Sem pista no N4: mesma bay, mesmo '+(g.next.zone||'lugar')+(g.prev.yard&&g.next.yard?' e mesma quadra do pátio':'')+' antes e depois. Vale perguntar ao conferente.','mov-alerta'));
    if(hints.notes.length){const list=el('ul','','mov-notas');for(const n of hints.notes)list.append(el('li',n));around.append(list);}
    const preview=el('section','','mov-previa'),share=el('section','','mov-divisao');
    left.append(posted(m,g),choose);right.append(around,preview,share,...crossings(m,g));
    form.append(bar,left,right);

    function pick(option,ready){
      draft=null;if(!ready)sujo=false;fields.replaceChildren();why.textContent=option?.why||'';why.hidden=!option?.why;
      for(const [b,o] of controls)b.setAttribute('aria-pressed',String(o===option));
      if(option){
        const bays=[...new Set([g.next.bay,g.prev.bay,...m.gaps.flatMap(x=>[x.prev.bay,x.next.bay])].filter(Boolean))];
        const form=ready||(whole&&option===whole?chain({steps,ship,gap:g,key:home,keys,bays}):null)||Form.create({ship,gap:g,code:option.code,v:option.v,key:option.key||home,keys,bays,free:freeStretch(g,v.covered)});form.changed=()=>{sujo=true;show();};
        draft={option,form};fields.append(form.node);
      }
      const extra=others.includes(option)?option:null,inside=rest.contains(document.activeElement);nameMore(extra);if(inside)more.focus({preventScroll:true});
      show();
    }
    function show(){
      const plan=draft&&prepare(m,g,draft.form.read());
      if(draft)draft.plan=plan;
      drawPreview(preview,plan);drawShare(share,g,plan);drawDestino(m,g,plan);
      const save=buttons.querySelector('.mov-confirmar');
      buttons.classList.toggle('mov-seguir',!draft);
      if(save){save.hidden=!draft;save.disabled=perdido||!plan||!!plan.error||!!plan.blocked;save.textContent=draft?'Confirmar '+(draft.option.steps?'sequência':draft.option.code)+' e continuar →':'Confirmar e continuar →';}
    }
    scroll.replaceChildren(form);actions(m,g);
    // Nada vem marcado: quem diz o que houve é a pessoa. As sugestões só ficam na frente.
    const same=kept&&options.find(o=>o.code===kept.option.code&&describe(o)===describe(kept.option));
    pick(same||kept?.option||null,kept?.form);
  }
  // ---- Parada com início e fim, em um ou mais ternos. Não precisa de N4 ----
  function stoppage(m,kept){
    const {ship}=m,none={bay:'',code:'',zone:''},form=el('form','','mov-revisao'),left=el('div','','mov-preencher'),right=el('div','','mov-contexto');
    const g={manual:true,id:'',gang:m.gang,a:m.time,b:m.end,length:60,prev:none,next:none,view:{covered:new Set(),rest:60,items:[]}};gapNow=g;
    form.noValidate=true;form.id='mov-form-'+n;form.onsubmit=e=>{e.preventDefault();confirm();};
    const bar=el('div','','mov-sub'),what=el('div','','mov-intervalo');what.append(el('small',ship.name+' · '+Per.dateLabel(m.time).slice(0,5)+' · '+Per.label(m.time)),el('b','Registrar intervalo'));
    bar.append(btn('Ver movimentações',verHora,'mov-link mov-ver'),what);bar.firstChild.hidden=!!seed;
    const choose=el('section','','mov-motivos'),tiles=el('div','','mov-siglas mov-paradas'),fields=el('div'),preview=el('section','','mov-previa');
    choose.append(el('h3','O que parou?'),tiles,fields);
    for(const code of P.stops){
      const b=btn('',()=>pick(code),'mov-sigla');b.append(el('b',code),el('span',Form.titles[code]));b.dataset.sigla=code;b.setAttribute('aria-pressed','false');tiles.append(b);
    }
    left.append(choose);right.append(preview);form.append(bar,left,right);scroll.replaceChildren(form);
    const save=el('button','Confirmar','mov-confirmar');save.type='submit';save.setAttribute('form','mov-form-'+n);buttons.classList.remove('mov-seguir');buttons.replaceChildren(save);
    function pick(code,first=null,ready=null){
      // Trocar a sigla não apaga horário nem ternos já escolhidos.
      const before=first||draft?.form.read();
      for(const b of tiles.children)b.setAttribute('aria-pressed',String(b.dataset.sigla===code));
      const f=ready||Form.create({ship,gap:g,code,key:Per.keyOf({...slotNow(),id:ship.id}),keys:[],bays:[],free:{a:m.time},kept:before});
      f.changed=()=>{sujo=true;show();};draft={option:{code},form:f};fields.replaceChildren(f.node);show();
    }
    function show(){
      const plan=draft&&prepare(m,g,draft.form.read());if(draft)draft.plan=plan;
      drawPreview(preview,plan);drawDestino(m,g,plan);save.disabled=!plan||!!plan.error||!!plan.blocked;save.textContent=draft?'Confirmar '+draft.option.code:'Confirmar';
    }
    if(kept)pick(kept.option.code,null,kept.form);else if(seed)pick(seed.code,seed);else show();
  }
  // Como a hora ficaria, com os mesmos cálculos da tabela. Trabalha em uma cópia.
  function prepare(m,g,occ){
    const {ship}=m,equipmentNow=ship.equipment?.[g.gang-1]||'',crew=k=>Per.decode(k).gang,base={...occ,cells:[],alerts:[],blocked:'',rows:[]};
    if(occ.error)return base;
    try{
      let data,keys;
      if(occ.seq){
        const one=map=>map[occ.key]===undefined?{}:{[occ.key]:JSON.parse(JSON.stringify(map[occ.key]))};
        data={texts:one(Est.texts()),values:one(Val.overrides),bases:one(Val.bases)};keys=[occ.key];
        for(const o of occ.seq){Lan.add(data,occ.key,o,{equipment:equipmentNow,group:R.groupSameCodes});base.alerts.push(...Int.doubts(ship,g,m.records,o.code,o.values,occ.key));}
        base.inside=[...occ.seq.map(o=>o.minutes),...occ.links.map(i=>i.free)].reduce((n,x)=>n+x,0);
      }else if(occ.timed){
        data=P.intervalPlan(ship,occ.gangs,occ.code,occ.phrase,occ.start,occ.end,!!occ.replace).plan.data;
        keys=[];for(const gang of g.manual?occ.gangs:occ.gangs.filter(x=>x===g.gang))for(let t=Math.floor(occ.start/hour)*hour;t<occ.end;t+=hour)keys.push(Per.keyOf(Per.period(ship.id,gang,t)));
        for(let t=occ.start;t<occ.end;t+=minute)if(t>=g.a&&t<g.b&&!g.view.covered.has(t))base.inside=(base.inside||0)+1;
        base.inside=occ.gangs.includes(g.gang)?base.inside||0:0;
        // Parada que desconta das horas não pode cobrir minuto em que saiu contêiner.
        if(discount.includes(occ.code)||g.manual)for(const gang of occ.gangs){
          const n=m.records.filter(r=>r.gang===gang&&r.n4).flatMap(Int.eventsOf).filter(e=>floor(e.t)>occ.start&&floor(e.t)<occ.end).length;
          if(n&&!discount.includes(occ.code))base.alerts.push(gang+'º terno teve '+plural(n,'contêiner','contêineres')+' entre '+clock(occ.start)+' e '+clock(occ.end)+'. Confira se parou mesmo.');
          else if(n)base.blocked=gang+'º terno teve '+plural(n,'contêiner','contêineres')+' entre '+clock(occ.start)+' e '+clock(occ.end)+'. Ajuste o horário'+(gang===g.gang?'.':' ou desmarque esse terno.');
        }
        if(!base.inside&&!g.manual)base.alerts.push('Este horário fica fora do intervalo revisado.');
      }else{
        const one=map=>map[occ.key]===undefined?{}:{[occ.key]:JSON.parse(JSON.stringify(map[occ.key]))};
        data={texts:one(Est.texts()),values:one(Val.overrides),bases:one(Val.bases)};
        Lan.add(data,occ.key,occ,{equipment:equipmentNow,group:R.groupSameCodes});
        keys=[occ.key];base.inside=occ.counted?occ.minutes:0;
        if(discount.includes(occ.code)&&base.inside>g.view.rest)base.blocked=occ.code+' passa do tempo livre deste intervalo ('+g.view.rest+' min).';
        base.alerts.push(...Int.doubts(ship,g,m.records,occ.code,occ.values,occ.key));
      }
      for(const key of keys){
        const eq=ship.equipment?.[crew(key)-1]||'',at=(g.manual?crew(key)+'º terno · ':'')+hourOf(key);
        const row=Lan.row(data,key,eq),before=Lan.row({texts:Est.texts(),values:Val.overrides,bases:Val.bases},key,eq);
        const out=m.records.find(r=>r.key===key)?.mph.gut||0,total=row.totalMinutes+out;
        base.cells.push({key,row:Val.fields.filter(f=>row.shown[f]&&!['LOAD','DISCH'].includes(f)&&(row.minutes[f]||row.values[f])).map(f=>[f,row.shown[f],row.shown[f]!==before.shown[f]])});
        base.rows.push({key,row});
        if(total>60&&row.totalMinutes>before.totalMinutes)base.blocked=at+' passa de 60 min: '+total+' min com esta ocorrência'+(out?' e o GUT':'')+'. Diminua o tempo.';
        else if(total>60)base.alerts.push(at+' já soma '+total+' min de paradas'+(out?' e GUT':'')+'.');
      }
    }catch(e){return {...base,error:g.manual?e.message:e.message.replace(/^\d+º terno · [^·]+ · ([^·]+) · /,'$1: '),wrong:true};}
    return base;
  }
  function drawPreview(box,plan){
    box.hidden=!plan;box.replaceChildren();if(!plan)return;
    box.append(el('h3','Como ficaria no VOS'));
    const card=el('div','','mov-cartao');box.append(card);
    if(plan.error){card.append(el('p',plan.error,plan.wrong?'mov-erro':'mov-nota'));return;}
    for(const o of plan.seq||[plan]){const line=el('p','','mov-frase');line.append(el('b',o.code),' '+o.line.replace(/^[^:]+:\s*/,''));card.append(line);}
    for(const i of plan.links||[])card.append(el('p','✓ '+i.code+' '+i.free+' min, já lançado, passa a contar neste intervalo.','mov-nota'));
    if(gapNow?.manual)for(const gang of plan.gangs){
      const own=plan.rows.filter(r=>Per.decode(r.key).gang===gang),list=el('dl');card.append(el('small',Est.gangLabel(gang)));
      for(const {key,row} of own){const cell=el('div','','mov-novo');cell.append(el('dt',hourOf(key)),el('dd',Val.format(row.minutes[plan.code])));list.append(cell);}
      card.append(list);gross(own);
    }else for(const {key,row} of plan.cells){
      if(plan.cells.length>1||key!==Per.keyOf({...slotNow(),id:ficha.navio}))card.append(el('small',hourOf(key)));
      const list=el('dl');
      for(const [f,value,changed] of row){const cell=el('div','',changed?'mov-novo':'');cell.append(el('dt',f),el('dd',value));cell.title=Val.descriptions[f]||'';list.append(cell);}
      card.append(list);
    }
    if(!gapNow?.manual)gross(plan.rows);
    function gross(rows){for(const p of window.vosMetas.compare(ficha.navio,rows)){
      const was=p.before==null?'—':fmt.format(p.before),now=fmt.format(p.after),same=was===now,row=el('p','','mov-gross');
      row.append(el('span','Gross '+p.name),el('b',same?now:was+' → '+now),el('small',(same?'não muda com '+plan.code+' · ':'')+'meta '+fmt.format(p.target)));card.append(row);
    }}
    if(plan.blocked)card.append(el('p',plan.blocked,'mov-erro'));
    for(const text of plan.alerts)card.append(el('p',text,'mov-alerta'));
  }
  function drawShare(box,g,plan){
    const v=g.view,extra=plan&&!plan.error?plan.inside||0:0,sum=v.used+extra,rest=Math.max(0,g.length-sum),over=Math.max(0,sum-g.length),scale=Math.max(g.length,sum);
    const strip=el('div','','mov-barra'),legend=el('div','','mov-legenda');
    const part=(n,cls,text)=>{
      if(!n)return;const i=el('i','','mov-'+cls);i.style.width=n/scale*100+'%';strip.append(i);
      const t=el('span','','mov-'+cls);t.append(el('b',n+' min'),' '+text);legend.append(t);
    };
    for(const item of v.items.filter(i=>i.here))part(item.here,'confirmado',item.code);
    part(extra,'novo',(plan?.seq?'da sequência':plan?.code||'')+', ao confirmar');part(rest,v.done?'visto':'resta',v.done?'conferidos por você':'a conferir');
    if(over){const mark=el('u');mark.style.left=g.length/scale*100+'%';strip.append(mark);}
    strip.setAttribute('role','img');strip.setAttribute('aria-label',g.length+' minutos: '+[...legend.children].map(n=>n.textContent).join(', '));
    box.replaceChildren(el('h3','Distribuição dos '+g.length+' min'),strip,legend);
    if(over)box.append(el('p','Passa '+over+' min do intervalo. Confira os tempos ou se tudo ocorreu aqui.','mov-alerta'));
    else box.append(el('p','Lance só o que aconteceu. O resto pode ficar para depois.','mov-nota'));
  }
  // Próximo intervalo a conferir depois deste: primeiro no mesmo terno, depois nos outros.
  function following(m,g){
    const left=m.left.filter(x=>x.id!==g.id),own=left.filter(x=>x.gang===g.gang);
    if(goal){
      const rest=x=>Int.review(x,m.records,m.notes).rest;
      return left.filter(x=>periodOf(m.ship.id,x)===goal.period&&!goal.skipped.has(x.id)).sort((x,y)=>rest(y)-rest(x)||x.a-y.a)[0];
    }
    return own.find(x=>x.a>=g.a)||own[0]||left[0];
  }
  function actions(m,g){
    const next=following(m,g),done=g.view.done;
    const seen=btn(done?'Reabrir':'Já conferi',()=>{
      if(!writePauses(p=>Int.mark(p,g,!done)))return;
      tell(done?'Intervalo reaberto.':'Conferido.');draw();
      /** @type {HTMLElement} */(buttons.querySelector('.mov-proxima')||buttons.querySelector('.mov-visto')).focus({preventScroll:true});
    },'mov-visto');
    seen.title=done?'Voltar a mostrar como pendente':'Marcar como revisado, sem lançar nada';
    const save=el('button','','mov-confirmar');save.type='submit';save.setAttribute('form','mov-form-'+n);
    buttons.replaceChildren(seen);
    if(g.view.state==='falta'){
      const unknown=btn('Não sei',()=>{
        goal?.skipped.add(g.id);
        const after=following(m,g);
        if(after)trocarVao(after);else {draft=null;sujo=false;fecharJa();}
        tell('Nada foi lançado. O intervalo '+span(g)+' continua na lista.');
      },'mov-naosei');
      unknown.title='Não lança nada. O intervalo continua na lista e abre o próximo';buttons.append(unknown);
    }else if(next)buttons.append(btn('Próxima pendência',()=>trocarVao(next),'mov-proxima'));
    buttons.append(save);
  }
  function confirm(){
    // Se algo mudou em outro lugar, a prévia é refeita e a pessoa confere antes de gravar.
    if(atualizar(true))return tell('Os dados mudaram. Confira a prévia e confirme de novo.',true);
    const ship=shipNow(),occ=draft?.plan,g=draft&&gapNow;
    if(!ship||perdido||!occ||occ.error||occ.blocked)return;
    try{
      window.vosUndo?.flush();
      if(occ.timed)P.commit(P.intervalPlan(ship,occ.gangs,occ.code,occ.phrase,occ.start,occ.end,!!occ.replace).plan);
      else if(occ.seq){
        // Tudo em uma gravação só: um Desfazer volta a sequência inteira.
        const plan=P.snapshot(),settings=plan.data.analysis[ship.id]??={};let own=settings.pausas||{};
        for(const item of occ.links)own=Int.link(own,g,item,true);
        for(const o of occ.seq){
          const after=Lan.add(plan.data,occ.key,o,{equipment:ship.equipment?.[g.gang-1]||'',group:R.groupSameCodes});
          own=Int.join(own,g,{key:occ.key,code:o.code,line:window.vosOcorrencias.canonicalLine(o.line).trim(),min:o.minutes,of:after.minutes[o.code]});
        }
        settings.pausas=own;P.commit(plan);
      }else{
        const plan=P.snapshot(),after=Lan.add(plan.data,occ.key,occ,{equipment:ship.equipment?.[g.gang-1]||'',group:R.groupSameCodes});
        if(occ.counted){
          const settings=plan.data.analysis[ship.id]??={};
          settings.pausas=Int.join(settings.pausas||{},g,{key:occ.key,code:occ.code,line:window.vosOcorrencias.canonicalLine(occ.line).trim(),min:occ.minutes,of:after.minutes[occ.code]});
        }
        P.commit(plan);
      }
      anotarPasso();
    }catch(e){return tell(e.message,true);}
    draft=null;sujo=false;
    if(seed){Est.notify('✓ '+occ.code+' lançado de '+clock(occ.start)+' a '+clock(occ.end)+' · Ctrl+Z desfaz');seed.feito=true;return dialog.close();}
    draw();avisar();tell(occ.seq?'✓ Sequência lançada em '+hourOf(occ.key)+'.':'✓ '+occ.code+' lançado'+(occ.timed?' de '+clock(occ.start)+' a '+clock(occ.end):' em '+hourOf(occ.key))+'.');
    scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }
  // Para onde vai: navio, terno e hora ficam escritos ao lado de Confirmar.
  function drawDestino(m,g,plan){
    const chaves=plan&&!plan.error&&(plan.rows.length?plan.rows.map(r=>r.key):[plan.key]).filter(Boolean),horas=new Map();
    for(const k of chaves?.length?chaves:[Per.keyOf(Per.period(m.ship.id,g.gang,g.manual?m.time:Int.home(g)))]){const s=Per.decode(k),t=Per.stamp(s);if(!horas.has(s.gang))horas.set(s.gang,new Set());horas.get(s.gang).add(t);}
    // Uma parada pode atingir ternos que não são o do intervalo revisado.
    for(const gang of plan&&!plan.error&&plan.gangs||[])if(!horas.has(gang))horas.set(gang,new Set(P.split(plan.start,plan.end).map(x=>x.time)));
    const ternos=[...horas].sort((a,b)=>a[0]-b[0]).map(([gang,ts])=>{
      const s=el('span',gang+'º terno · '+[...ts].sort((a,b)=>a-b).map(Per.label).join(', '),'mov-alvo');s.style.setProperty('--cor','var(--terno-'+gang+')');return s;
    });
    destino.replaceChildren(el('small','Lançar em'),el('b',m.ship.name),...ternos);destino.hidden=false;
  }
  function anotarPasso(){window.vosUndo?.flush();const s=window.vosUndo?.steps().at(-1);if(s&&!feitos.includes(s))feitos.push(s);}
  const rascunho=()=>draft&&{option:draft.option,form:draft.form};
  // A leitura da hora de onde veio este intervalo, com a investigação ao lado.
  function verHora(){
    const aqui=janelasDe('hora',ficha.navio)[0];
    // A leitura já está aberta atrás (celular, tela estreita): volta para ela, na hora deste intervalo.
    if(aqui){aqui.irPara(Per.stamp(slotNow()),slot.gang);return aqui.mostrar();}
    origem=abrirHora(shipNow(),slotNow(),{junto:ficha});pintarVer();
  }
  // O que muda a tela desta janela. Igual ao de antes, nada é refeito e ninguém perde o lugar.
  function assinar(m){
    const perto=m.records.filter(r=>Math.abs(r.time-m.time)<=7*hour).map(r=>[r.key,r.moves,r.row.equipment,r.row.minutes,r.row.values,r.row.text,r.mph,r.n4?.length]);
    const notas=window.vosNotas?.todas().filter(n=>!n.navio||n.navio===ficha.navio).map(n=>[n.id,n.texto,n.inicio,n.fim,n.vao,n.resposta]);
    return JSON.stringify([m.ship,slot,current,m.moves,perto,m.notes,m.left.map(g=>[g.id,g.view.rest]),m.small.length,tipo==='vao'?notas:0,[1,2,3,4,5].map(g=>P.gapMinutes(ficha.navio,g))]);
  }
  function atualizar(agora=false){
    const ship=shipNow();if(!ship){fecharJa();return false;}
    if(janela?.guardada&&!agora){marca='';return false;}
    const m=model(ship,slotNow());if(assinar(m)===marca)return false;
    manter(()=>draw(rascunho(),m));return true;
  }
  // Refaz a tela sem perder rolagem, foco nem o que está digitado.
  function manter(fn){
    const rolos=['.mov-corpo','.mov-preencher','.mov-contexto','.bh-rola','.bh-path','.bh-corte'],antes=rolos.map(s=>{const n=dialog.querySelector(s);return n&&[n.scrollTop,n.scrollLeft];});
    const foco=/** @type {any} */(document.activeElement),nosso=dialog.contains(foco)||head.contains(foco),cursor=nosso&&foco.matches('input,textarea')&&foco.type!=='checkbox'&&foco.type!=='radio'?[foco.selectionStart,foco.selectionEnd]:null;
    const igual=nosso&&(x=>x.tagName===foco.tagName&&x.className.split(' ')[0]===foco.className.split(' ')[0]&&x.textContent===foco.textContent&&x.dataset.vao===foco.dataset.vao&&x.dataset.gang===foco.dataset.gang&&x.type===foco.type);
    fn();
    rolos.forEach((s,i)=>{const n=dialog.querySelector(s);if(n&&antes[i])[n.scrollTop,n.scrollLeft]=antes[i];});
    if(!nosso||document.activeElement===foco&&foco.isConnected)return;
    const alvo=foco.isConnected?foco:[...dialog.querySelectorAll('button,input,select,textarea')].find(igual)||scroll;
    alvo.focus({preventScroll:true});if(cursor&&cursor[0]!=null)try{alvo.setSelectionRange(...cursor);}catch{}
  }
  function fecharJa(){janela?janela.fechar(true):dialog.close();}

  function draw(kept=null,pronto=null){
    const ship=shipNow();if(!ship)return fecharJa();
    const s=slotNow(),m=pronto||model(ship,s),held=document.activeElement,[first,last]=reach(ship.id,s.gang),leitura=tipo==='hora'&&!!m.moves.length;
    marca=assinar(m);
    const vaoAntes=gapNow;draft=null;gapNow=null;destacar=()=>{};deck.replaceChildren();destino.hidden=true;destino.replaceChildren();
    for(const n of [dialog,janela?.moldura])n?.classList.toggle('mov-leitura',leitura);
    title.textContent=Per.label(m.time);
    const names=m.cranes.length?m.cranes:[m.r?.equipment].filter(Boolean),crew=el('span',Est.gangLabel(s.gang),'mov-terno');
    crew.style.setProperty('--cor','var(--terno-'+s.gang+')');
    const found=current&&m.gaps.find(g=>g.id===current),vao=found||tipo==='vao'&&vaoAntes;
    where.replaceChildren(...tipo==='navio'?[el('strong','Pendentes'),el('span',ship.name)]:[...tipo==='hora'?[el('strong',ship.name)]:[el('strong',tipo==='vao'?'Investigação':'Registrar intervalo')],crew]);
    if(names.length&&tipo!=='navio'&&tipo!=='parada')where.append(el('b',tipo==='vao'&&vao?equipment(vao.eq):names.map(x=>equipment(x)).join(' → ')));
    if(tipo==='hora')where.append(el('span',Per.dateLabel(m.time),'mov-data'));
    steps.hidden=tipo!=='hora';back.disabled=!(first<m.time);forward.disabled=!(last>m.time);
    if((held===back||held===forward)&&/** @type {HTMLButtonElement} */(held).disabled)scroll.focus({preventScroll:true});
    const steps_=window.vosUndo?.steps()||[];feitos=feitos.filter(x=>steps_.includes(x));revert.hidden=!feitos.length;
    const hora=Per.label(m.time),dia=Per.dateLabel(m.time).slice(0,5),terno=s.gang+'º T',outroNavio=ship.id!==Est.context?.()?.id?ship.name+' · ':'',cor='var(--terno-'+s.gang+')';
    janela?.rotular(tipo==='hora'?{titulo:'Movimentações N4 · '+ship.name+' · '+s.gang+'º terno · '+hora,curto:outroNavio+'N4 · '+terno+' · '+hora,detalhe:dia,cor}:
      tipo==='vao'?{titulo:'Investigação · '+ship.name+' · '+s.gang+'º terno · '+(vao?span(vao):hora),curto:outroNavio+'Parada · '+(vao?vao.length+' min':hora)+' · '+terno,detalhe:dia+' · '+hora,cor}:
      tipo==='parada'?{titulo:'Registrar intervalo · '+ship.name+' · '+s.gang+'º terno · '+hora,curto:outroNavio+'Registrar · '+terno+' · '+hora,detalhe:dia,cor}:
      {titulo:'Pendentes · '+ship.name,curto:'Pendentes'+(outroNavio?' · '+ship.name:'')});
    if(tipo==='vao'){
      foot.hidden=false;
      if(!vao){buttons.replaceChildren();scroll.replaceChildren(el('p','Este intervalo não existe mais no N4.','mov-nota mov-limpo'));return;}
      // O N4 mudou e o intervalo sumiu: o que foi digitado continua à vista, mas não dá para confirmar.
      perdido=!found;gapNow={...vao,view:Int.review(vao,m.records,m.notes)};review(m,gapNow,kept);
      if(perdido)tell('Este intervalo mudou no N4. Volte às movimentações antes de lançar.',true);
      return;
    }
    if(tipo==='parada'){stoppage(m,kept);foot.hidden=false;return;}
    buttons.replaceChildren();foot.hidden=!feitos.length;
    if(tipo==='navio'){scroll.replaceChildren(shipList(m),limits(m));return;}
    if(leitura){
      where.replaceChildren(icon('ship'),el('strong',ship.name),el('span',Per.dateLabel(m.time),'mov-data'));
      if(m.swap)where.append(el('span','TROCA · '+clock(m.time+m.swap.minute*minute)+' · '+equipment(m.swap.eq),'mov-troca'));
      scroll.replaceChildren(explorer(m));
      return;
    }
    const empty=el('div','','mov-vazio');
    empty.append(el('b',m.typed?'Hora digitada à mão':'Nenhum contêiner do N4 nesta hora'),
      el('p',m.typed?'A lista de contêineres só aparece nas horas importadas do N4.':'Depois de importar o N4, os contêineres desta hora aparecem aqui.'));
    const links=el('div','','mov-atalhos');links.append(btn('Registrar intervalo',()=>abrirParada(ship,slotNow(),{origem:ficha}),'mov-registrar'),btn('Abrir em Lançamentos',lancar,'mov-link mov-lancar'),...shipLink(m));empty.append(...postedNow(m),links);
    scroll.replaceChildren(empty);
    if(m.top.length)scroll.append(gapList(m));
  }

  dialog.addEventListener('keydown',teclas);head.addEventListener('keydown',teclas);
  function teclas(e){
    if(e.defaultPrevented)return;
    // Ctrl+Z aqui desfaz só o que foi salvo nesta janela.
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&feitos.length&&!/** @type {Element} */(e.target).matches('input,textarea')){e.preventDefault();return undo();}
    const step={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(tipo!=='hora'||!step||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||/** @type {Element} */(e.target).matches('input,textarea,select'))return;
    e.preventDefault();e.stopPropagation();move(step);
  }
  // Outro terno ao lado, na mesma hora. O mesmo botão volta a uma coluna só.
  const comparar=btn('',()=>{
    const outra=janelasDe('hora',ficha.navio).find(w=>w!==ficha);
    if(outra)return void outra.janela().fechar(true);
    const gang=outroTerno();if(gang)abrirHora(shipNow(),{...slotNow(),gang},{junto:ficha});
  },'jan-botao jan-comparar');comparar.append(J.desenho('lado'),el('span','Lado a lado'));comparar.title='Ver outro terno ao lado, na mesma hora';comparar.setAttribute('aria-label','Lado a lado');
  function outroTerno(){
    const ship=shipNow(),t=Per.stamp(slotNow());if(!ship)return 0;
    return vessel(ship,slotNow()).filter(r=>r.time===t&&r.gang!==slot.gang&&Int.eventsOf(r).length).map(r=>r.gang).sort((a,b)=>(a<slot.gang?1:0)-(b<slot.gang?1:0)||a-b)[0]||0;
  }
  // Só aparece na primeira coluna, quando há outro terno para ver e espaço para os dois.
  function pintarComparar(){
    const horas=janelasDe('hora',ficha.navio),dupla=horas.length>1;
    comparar.hidden=tipo!=='hora'||horas[0]!==ficha&&dupla||!dupla&&(!J.cabeAoLado()||!outroTerno());
    comparar.setAttribute('aria-pressed',String(dupla));
  }
  // "Ver movimentações" só serve quando a leitura deste intervalo não está à vista.
  function pintarVer(){
    const ver=/** @type {HTMLElement|null} */(scroll.querySelector('.mov-ver'));if(!ver||seed)return;
    ver.hidden=janelasDe('hora',ficha.navio).some(w=>w.janela()?.visivel()&&w.slot().gang===slot.gang&&Math.abs(Per.stamp(w.slot())-Per.stamp(slotNow()))<=hour);
  }
  Object.assign(ficha,{irPara,marcar:()=>destacar(),atualizar,trocarVao,tell,pintarVer,pintarComparar,vao:()=>tipo==='vao'?gapNow:null,sujo:()=>sujo,metade:()=>!!seed&&!!draft,origem:()=>origem,janela:()=>janela,slot:slotNow,
    chave:()=>chaveDe(ficha.navio,slot),mostrar(){janela?.mostrar();}});
  abertas.add(ficha);
  const fechou=()=>{
    abertas.delete(ficha);remarcar();
    if(seed)inicio.volta(!!seed.feito);
  };
  if(inicio.modal){
    // Veio do meio da digitação: termina antes de voltar ao texto, então continua modal.
    const shut=btn('×',()=>dialog.close(),'mov-fechar');shut.title='Fechar';shut.setAttribute('aria-label','Fechar');head.append(shut);dialog.prepend(head);dialog.classList.add('mov-modal');
    document.body.append(dialog);draw();dialog.addEventListener('close',()=>{dialog.remove();fechou();});dialog.showModal();
    /** @type {HTMLElement|null} */(buttons.querySelector('.mov-confirmar'))?.focus({preventScroll:true});return ficha;
  }
  const [larg,alt]={hora:[1180,822],vao:[1040,780],parada:[820,660],navio:[720,760]}[tipo];
  J.abrir(dialog,{tipo:'n4-'+tipo,classe:'mov',titulo:'Movimentações N4',topo:head,larg,alt,coluna:tipo==='hora'?'leitura':'detalhe',junto:inicio.junto?.janela(),
    acoes:tipo==='hora'?[comparar]:null,
    podeFechar:()=>sujo&&draft?'Há uma ocorrência sem confirmar.':'',aoFechar:fechou,aoVoltar:()=>{atualizar(true);remarcar();},
    aoArrumar:()=>tipo==='hora'?pintarComparar():pintarVer(),
    devolver(){if(tipo!=='hora'||document.body.dataset.view!=='phrases'||J.visiveis().length)return false;const h=/** @type {HTMLElement|null} */(document.querySelector('#phrase-hours [aria-pressed=true]'));h?.focus({preventScroll:true});return !!h;},
    aoAbrir(j){janela=j;draw();scroll.scrollTop=0;scroll.focus({preventScroll:true});}});
  if(tipo==='vao')remarcar();
  return ficha;
  }

  // ---- Abrir ----
  const chaveDe=(id,s)=>[id,s.gang,Per.stamp(s)].join('|');
  // junto: abre como segunda coluna, ou à esquerda de uma investigação. Sem isso, a leitura aberta muda de hora.
  function abrirHora(ship,slot,{junto=null}={}){
    if(!ship)return null;
    const s={...slot,gang:Number(slot.gang)},livre=!junto&&janelasDe('hora',ship.id)[0];
    if(livre){if(livre.chave()!==chaveDe(ship.id,s))livre.irPara(Per.stamp(s),s.gang);livre.mostrar();return livre;}
    return criar('hora',{navio:ship.id,slot:s,junto});
  }
  // A investigação da mesma origem é reaproveitada. A que tem algo digitado fica guardada, para retomar.
  function abrirVao(ship,g,{origem=null,metas=null}={}){
    if(!ship)return null;
    const todas=janelasDe('vao',ship.id),ja=todas.find(w=>w.vao()?.id===g.id);
    if(ja){ja.mostrar();return ja;}
    const livre=todas.find(w=>w.origem()===origem&&!w.sujo());
    if(livre){livre.mostrar();livre.trocarVao(g,origem,metas);return livre;}
    for(const w of todas)if(w.sujo())w.janela().guardar();
    return criar('vao',{navio:ship.id,slot:{...Per.period(ship.id,g.gang,Int.home(g)),gang:g.gang},vao:g.id,origem,junto:origem,metas});
  }
  function abrirParada(ship,slot,{origem=null}={}){
    const ja=janelasDe('parada',ship.id).find(w=>w.chave()===chaveDe(ship.id,slot));
    if(ja){ja.mostrar();return ja;}
    return criar('parada',{navio:ship.id,slot,origem,junto:origem});
  }
  function abrirNavio(ship,slot,origem=null){
    const ja=janelasDe('navio',ship.id)[0];if(ja){ja.mostrar();return ja;}
    return criar('navio',{navio:ship.id,slot,junto:origem});
  }
  const daPagina=()=>({...Est.schedule(),gang:Number(Est.context().gang)});
  function open(){
    if(J.modal()||document.body.dataset.view!=='phrases'||!Est.context()||!P.ship())return;
    abrirHora(P.ship(),daPagina());
  }
  // Direto no intervalo, sem mudar a hora de Lançamentos. metas: segue só os intervalos daquele período.
  function openGap(g,{ship=P.ship(),metas=false}={}){
    if(!ship||J.modal())return;
    abrirVao(ship,g,{metas:metas?{period:periodOf(ship.id,g),skipped:new Set()}:null});
  }
  function stop(from,volta){
    if(J.modal()||!Est.context()||!P.ship())return false;
    criar('parada',{navio:P.ship().id,slot:daPagina(),seed:{...from},volta,modal:true});return true;
  }
  // Antes de gravar no Excel: ocorrência pela metade neste navio vem para a frente.
  function release(id){
    const w=[...abertas].find(w=>w.navio===id&&(w.sujo()||w.metade()));if(!w)return true;
    w.mostrar();w.tell('Confirme ou cancele esta ocorrência antes de salvar no Excel.',true);return false;
  }

  const hourCell=n=>!!n.closest?.('#phrase-hours button')||!!n.closest?.('.period-hour')&&n.closest('span')===n.closest('.period-hour').firstElementChild;
  const nowKey=()=>JSON.stringify([Est.context()?.id,Est.context()?.gang,Est.schedule()]);
  let kind='mouse',before='',onHour=false,last={key:'',time:0};
  document.addEventListener('pointerdown',e=>{kind=e.pointerType||'mouse';},true);
  // Lido antes da troca: depois dela o elemento clicado já saiu da tela.
  document.addEventListener('click',e=>{before=nowKey();onHour=hourCell(/** @type {Element} */(e.target));},true);
  // A linha é refeita ao trocar de hora, então os dois cliques são contados pela hora, não pelo elemento.
  document.addEventListener('click',e=>{
    if(!e.detail||e.shiftKey||e.ctrlKey||!onHour)return;
    const key=nowKey(),twice=last.key===key&&e.timeStamp-last.time<500;
    last={key,time:e.timeStamp};
    if(kind==='mouse'?twice:before===key){last.key='';open();}
  });
  byId('phrase-hours').addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.target.getAttribute('aria-pressed')!=='true')return;
    e.preventDefault();open();
  });
  // Uma linha com a melhor pista do intervalo: primeiro o rádio, depois outro terno parado junto.
  function clue(g){
    const ship=P.ship();if(!ship||!window.vosNotasRegras)return '';
    const n=window.vosNotasRegras.perto(notas(window.vosNotas.todas(),g),g,ship.id)[0];
    if(n)return 'Rádio '+window.vosNotasRegras.hora(n.inicio)+': '+n.texto;
    const o=Int.compare(ship,g,vessel(ship,Est.schedule()),x=>P.gapMinutes(ship.id,x)).find(x=>x.stop);
    return o?o.gang+'º terno parou junto por '+o.stop.both+' min':'';
  }
  // Ternos que ficaram sem baixa ao mesmo tempo, entre os intervalos ainda a conferir. Cada par aparece uma vez.
  function together(ship){
    const out=[],seen=new Set(),records=vessel(ship,Est.schedule()),limit=x=>P.gapMinutes(ship.id,x);
    for(const g of pending(ship))for(const o of Int.compare(ship,g,records,limit)){
      if(!o.stop||o.stop.both<limit(g.gang))continue;
      const k=[g.id,o.stop.id].sort().join('|');if(seen.has(k))continue;
      seen.add(k);out.push({g,gangs:[g.gang,o.gang].sort(),a:Math.max(g.a,o.stop.a),b:Math.min(g.b,o.stop.b),both:o.stop.both});
    }
    return out.sort((x,y)=>y.both-x.both);
  }
  window.vosMovimentos={open,stop,release,model,pending,together,clue,review:openGap};
})();
