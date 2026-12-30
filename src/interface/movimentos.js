// VOS · Movimentações da hora: contêineres do N4, tempos sem baixa e o registro do que houve em cada um.
// Abre com dois cliques na coluna HORA, com outro toque na hora já aberta (celular) ou com Enter.
// Clicar em um intervalo troca o conteúdo desta mesma janela pela revisão. Nada é gravado sem confirmar.
// Também é daqui que se vê o que falta conferir no navio inteiro e se registra uma parada sem N4.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Fro=window.vosFrota,Val=window.vosValores;
  const Int=window.vosIntervalos,Lan=window.vosLancamento,Form=window.vosFormulario;
  const A=window.vosAnalysis,P=window.vosAssistant,R=window.vosRecords;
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
    const moves=r?.n4?Int.eventsOf(r).sort((a,b)=>a.t-b.t).map(e=>({t:e.t,eq:e.eq,code:e.code,unit:Int.unitOf(e)||'—',bay:resolve(e.bay)||'',raw:e.bay,zone:Int.zoneOf(e.tier),place:Int.placeOf(e),yard:e.yard||''})):[];
    const notes=saved(ship.id),limit=g=>P.gapMinutes(ship.id,g),every=Int.list(ship,records,limit),gaps=every.filter(g=>g.gang===gang);
    const here=gaps.filter(g=>g.a<end&&g.b>time).sort((x,y)=>y.length-x.length||x.a-y.a);
    const top=here.filter((g,i)=>g.long||i<3&&g.length>=shortest).map(g=>({...g,view:Int.review(g,records,notes)}));
    const count=code=>moves.filter(m=>m.code===code).length;
    const typed=r?r.moves+(r.mph.load2||0)+(r.mph.disch2||0):0;
    const swap=r?.mph.change==='TROCA'&&Number.isFinite(r.mph.changeMinute)?{minute:r.mph.changeMinute,eq:r.mph.second}:null;
    return {ship,r,time,end,gang,records,gaps,left:Int.pending(ship,records,limit,notes),small:Int.small(ship,records,limit,notes),measured:every.length>0,pace:Int.rhythms(every),first:Math.min(...gaps.map(g=>g.a),...moves.map(e=>floor(e.t))),notes,moves,top,typed,swap,load:count('LOAD'),disch:count('DISCH'),
      bays:[...new Set(moves.map(m=>m.bay).filter(Boolean))],cranes:[...new Set(moves.map(m=>m.eq))],
      posted:r?Object.entries(r.row.minutes).filter(([,n])=>n>0):[]};
  }
  const periodOf=(id,g)=>window.vosMetas.periodOf(Per.period(id,g.gang,Int.home(g)));
  // Todos os intervalos longos do navio ainda sem explicação, em qualquer terno.
  function pending(ship){
    return Int.pending(ship,vessel(ship,Est.schedule()),g=>P.gapMinutes(ship.id,g),saved(ship.id)).map(g=>({...g,period:periodOf(ship.id,g)}));
  }

  // ---- Moldura ----
  const dialog=el('dialog','','mov'),head=el('div','','mov-topo'),scroll=el('div','','mov-corpo'),foot=el('div','','mov-pe');
  dialog.id='mov-dialog';scroll.tabIndex=-1;dialog.setAttribute('aria-labelledby','mov-titulo');
  const back=arrow('‹','Hora anterior',-1),forward=arrow('›','Próxima hora',1),title=el('h2');title.id='mov-titulo';
  title.setAttribute('aria-live','polite');
  const where=el('div','','mov-onde'),shut=btn('×',()=>dialog.close(),'mov-fechar');
  shut.title='Fechar';shut.setAttribute('aria-label','Fechar');
  const steps=el('div','','mov-horas');steps.append(back,title,forward);
  head.append(where,steps,shut);
  const said=el('p','','mov-aviso');said.setAttribute('role','status');
  const revert=btn('Desfazer',undo,'mov-desfazer'),buttons=el('div','','mov-botoes');
  foot.append(said,revert,buttons);
  dialog.append(head,scroll,foot);document.body.append(dialog);
  // goal: aberta pelas Metas. Segue os intervalos daquele período e volta para lá ao fechar.
  // page: 'hora' mostra a hora, 'navio' o que falta conferir em todos os ternos, 'parada' registra sem depender do N4.
  // seed: parada que veio da digitação rápida. Confirmou ou desistiu, a janela fecha.
  let current='',page='hora',edits=0,draft=null,goal=null,seed=null;
  function arrow(text,name,step){
    const b=btn(text,()=>move(step),'mov-seta');b.title=name+' ('+(step<0?'←':'→')+')';b.setAttribute('aria-label',name);return b;
  }
  const slotNow=()=>({...Est.schedule(),gang:Number(Est.context().gang)});
  // Até onde faz sentido andar: da primeira à última hora deste terno com N4.
  function reach(id,gang){
    const times=Object.entries(read('vos-n4-moves-v1')).filter(([,list])=>list?.length).map(([k])=>Per.decode(k)).filter(x=>x?.id===id&&x.gang===gang).map(Per.stamp);
    return [Math.min(...times),Math.max(...times)];
  }
  function go(time){
    const next=Per.period(Est.context().id,slotNow().gang,time);
    if(Per.stamp(slotNow())!==time)R.switchHour(next.date,next.shift,next.hour);
  }
  function move(step){
    if((step<0?back:forward).disabled)return;
    go(Per.stamp(slotNow())+step*hour);current='';tell('');draw();scroll.scrollTop=0;
  }
  function tell(text,wrong=false){said.textContent=text;said.classList.toggle('mov-erro',wrong);}
  function gapState(g,pace){
    const v=g.view;
    if(v.done)return ['ok','Conferido'];
    if(v.used&&!v.rest)return ['ok','Justificado'];
    const usual=pace?.get(Int.crewOf(g));
    if(!g.long&&v.used&&usual&&v.used>=g.length-usual)return ['ok',v.items.filter(i=>i.here).map(i=>i.code).join(' e ')+' explica a diferença estimada'];
    if(!g.long)return ['',''];
    return ['falta',v.used?v.rest+' min a conferir':'A conferir'];
  }
  const span=g=>clock(g.a)+' → '+clock(g.b);
  // A mesma parada aparece na faixa, na lista de tempos e entre os contêineres.
  function light(i,on){for(const n of dialog.querySelectorAll('[data-vao="'+i+'"]'))n.classList.toggle('mov-aceso',on);}
  function linked(node,i){
    node.dataset.vao=i;
    node.addEventListener('pointerenter',()=>light(i,true));node.addEventListener('pointerleave',()=>light(i,false));
    return node;
  }
  function reveal(node){
    if(!node)return;
    node.scrollIntoView?.({block:'center'});node.classList.add('mov-achado');setTimeout(()=>node.classList.remove('mov-achado'),1400);
  }

  // ---- Lista da hora ----
  function strip(m){
    const box=el('section','','mov-faixa'),plot=el('div','','mov-linha'+(m.load&&m.disch?' mov-dois':''));
    const at=t=>Math.max(0,Math.min(100,(t-m.time)/hour*100));
    box.setAttribute('role','img');
    box.setAttribute('aria-label','Linha do tempo da hora: '+plural(m.moves.length,'contêiner','contêineres')+(m.top.length?'. Maior tempo sem baixa: '+m.top[0].length+' minutos, '+span(m.top[0]):'')+'.');
    m.top.forEach((g,i)=>{
      const x=at(g.a),w=at(g.b)-x,band=linked(el('div','','mov-vao mov-'+(gapState(g)[0]||'neutro')),i);
      band.style.left=x+'%';band.style.width=w+'%';band.title=span(g)+' · '+g.length+' min sem baixa';
      if(w>=7)band.append(el('b',g.length+' min'));
      band.onclick=()=>inspect(g);
      plot.append(band);
    });
    m.moves.forEach((e,i)=>{
      const tick=el('i','','mov-traco mov-'+(e.code==='LOAD'?'carga':'descarga'));tick.style.left=at(e.t)+'%';
      tick.title=[clock(e.t),e.unit,kinds[e.code],e.place||e.bay&&'bay '+e.bay,e.yard&&'pátio '+e.yard].filter(Boolean).join(' · ');
      tick.onclick=()=>reveal(scroll.querySelector('tr[data-mov="'+i+'"]'));
      plot.append(tick);
    });
    if(m.swap){
      const mark=el('div','','mov-troca');mark.style.left=m.swap.minute/60*100+'%';
      mark.append(el('span','TROCA · '+equipment(m.swap.eq)));
      if(m.swap.minute>40)mark.classList.add('mov-virada');
      plot.append(mark);
    }
    const axis=el('div','','mov-eixo');
    for(let n=0;n<=60;n+=15)axis.append(el('span',clock(m.time+n*minute)));
    box.append(plot,axis);
    return box;
  }
  function gapList(m){
    const box=el('section','','mov-tempos');
    const line=el('div','','mov-tempos-topo');line.append(el('h3','Maiores tempos sem baixa'),...shipLink(m));
    box.append(line);
    const least=P.gapMinutes(m.ship.id,m.gang);
    if(!m.top.length)box.append(el('p',m.moves.length?'Nenhum intervalo de '+shortest+' min ou mais nesta hora.':'Nenhum intervalo medido nesta hora.','mov-nota'));
    else if(!m.top.some(g=>g.long))box.append(el('p','Nenhuma pausa de '+least+' min ou mais nesta hora.','mov-nota'));
    // O tempo até o 1º contêiner do terno não é pausa: é o FIRST CNTR que marca o começo.
    if(m.first>m.time&&m.first<m.end&&m.first-m.time>=shortest*minute&&!m.records.some(r=>r.gang===m.gang&&r.time<m.time&&r.moves))
      box.append(el('p',clock(m.time)+' → '+clock(m.first)+' · antes da primeira baixa do terno. Não conta como pausa.','mov-nota'));
    m.top.forEach((g,i)=>{
      const [state,text]=gapState(g,m.pace),row=linked(btn('',()=>inspect(g),'mov-tempo'+(state?' mov-'+state:'')),i);
      const middle=el('span','','mov-quando'),size=el('span','','mov-tamanho');
      size.append(el('b',String(g.length)),el('small','min'));
      const notes=[g.route];
      if(m.cranes.length>1)notes.unshift(equipment(g.eq));
      if(g.a<m.time)notes.push('vem da hora anterior');
      if(g.b>=m.end)notes.push('segue na próxima hora');
      middle.append(el('b',span(g)),el('small',notes.join(' · ')));
      if(text)middle.append(el('em',(state==='ok'?'✓ ':'')+text));
      if(noClue(m,g))middle.append(el('span','Sem pista no N4','mov-sempista'));
      row.append(size,middle,el('span','Revisar','mov-acao'));
      row.title='Ver o que houve antes e depois e registrar o motivo aqui mesmo';
      box.append(row);
    });
    const few=m.small.filter(g=>g.gang===m.gang&&Int.home(g)===m.time);
    if(few.length)box.append(el('p',smallText(few)+' nesta hora','mov-nota mov-curtas'));
    box.append(...postedNow(m),btn('Registrar intervalo',()=>turn('parada'),'mov-registrar'));
    return box;
  }
  function postedNow(m){
    if(!m.posted.length)return [];
    const done=el('p','','mov-lancado');done.append(el('span','Já lançado nesta hora'));
    for(const [code,n] of m.posted){const chip=el('b',code+' '+n+' min');chip.title=Val.descriptions[code]||'';done.append(chip);}
    return [done];
  }
  const extraOf=list=>list.reduce((n,g)=>n+g.extra,0);
  const smallText=list=>plural(list.length,'pausa pequena','pausas pequenas')+' · '+extraOf(list)+' min além do ritmo';
  const shipLink=m=>m.measured?[btn((m.left.length?plural(m.left.length,'pendente','pendentes')+' no navio':'Ver o navio todo')+' →',()=>turn('navio'),'mov-link')]:[];
  function turn(to){page=to;current='';tell('');draw();scroll.scrollTop=0;scroll.focus({preventScroll:true});}

  // Pendente em que nada mudou de um contêiner para o outro: a resposta não está no N4.
  const noClue=(m,g)=>g.long&&g.view.state==='falta'&&!g.view.used&&Int.quiet(m.ship,g,m.records);

  // Pausas pequenas do terno, somadas por hora. Tocar na hora leva até ela.
  function smallList(list){
    const box=el('details','','mov-pequenas'),hours=new Map(),rows=el('div','','mov-horas-curtas'),rhythms=new Map(list.map(g=>[g.eq,g.rhythm]));
    box.append(el('summary',smallText(list)));
    box.append(el('small','Ritmo: '+[...rhythms].map(([eq,n])=>equipment(eq)+', 1 contêiner a cada '+n+' min').join(' · ')));
    for(const g of list){const t=Int.home(g);if(!hours.has(t))hours.set(t,[]);hours.get(t).push(g);}
    for(const [t,own] of [...hours].sort((x,y)=>x[0]-y[0])){
      const b=btn('',()=>{R.open(P.ship(),Per.period(P.ship().id,own[0].gang,t));turn('hora');});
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
        row.append(size,middle,el('span','Revisar','mov-acao'));rows.append(row);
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
        P.refresh();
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
  function moveList(m){
    const box=el('section','','mov-lista'),table=el('table'),top=table.createTHead().insertRow(),body=table.createTBody();
    // Pátio e posição completa existem nos MoveEvent importados depois de 30/12/2026. Sem eles, fica só a bay.
    const two=m.cranes.length>1,full=m.moves.some(e=>e.place||e.yard);
    const names=['Hora','Contêiner',...full?['Pátio','Navio']:['Bay'],'Movimento',...two?['Guindaste']:[]];
    for(const name of names){const th=el('th',name);th.scope='col';top.append(th);}
    const waiting=m.top.map((g,i)=>({g,i})).sort((x,y)=>x.g.a-y.g.a);
    const pause=({g,i})=>{
      const tr=linked(body.insertRow(),i),td=tr.insertCell();tr.className='mov-pausa mov-'+(gapState(g)[0]||'neutro');td.colSpan=names.length;
      td.append(el('span',g.length+' min sem baixa'+(two?' · '+equipment(g.eq):'')));tr.onclick=()=>inspect(g);
    };
    const until=t=>{while(waiting.length&&waiting[0].g.a<t)pause(waiting.shift());};
    // Com um guindaste só, a bay e o porão ou deck viram título a cada mudança.
    let where='';
    const heading=e=>{
      const text=e.bay?'Bay '+e.bay+(e.zone?' '+e.zone:''):'';
      if(!full||two||!text||text===where)return;
      where=text;const tr=body.insertRow(),td=tr.insertCell();tr.className='mov-local';td.colSpan=names.length;td.append(el('span',text));
    };
    m.moves.forEach((e,i)=>{
      until(floor(e.t));heading(e);
      const tr=body.insertRow();tr.dataset.mov=i;
      const when=tr.insertCell(),twins=m.moves.filter(x=>floor(x.t)===floor(e.t)&&x.eq===e.eq&&x.code===e.code);
      when.textContent=clock(e.t);tr.insertCell().textContent=e.unit;
      if(twins.length>1&&twins[0]===e){const mark=el('small','×'+twins.length,'mov-twin');mark.title=twins.length+' baixas no mesmo minuto. Possível twin.';when.append(' ',mark);}
      if(full)tr.insertCell().textContent=e.yard||'—';
      const bay=tr.insertCell();bay.textContent=full&&e.place||e.bay||'—';
      if(full&&two&&e.zone)bay.append(el('small',' '+e.zone));
      if(e.raw&&e.raw!==e.bay)bay.title='No N4: bay '+e.raw;
      tr.insertCell().append(el('span',kinds[e.code],'mov-tipo mov-'+(e.code==='LOAD'?'carga':'descarga')));
      if(two)tr.insertCell().textContent=equipment(e.eq);
    });
    until(Infinity);
    box.append(table);
    if(m.moves.length&&!full)box.append(el('p','Para ver o pátio e a posição a bordo, importe o MoveEvent de novo.','mov-nota'));
    return box;
  }
  function summary(m){
    const box=el('div','','mov-resumo');
    for(const [n,one,many,cls] of [[m.load,'carga','cargas','carga'],[m.disch,'descarga','descargas','descarga']])
      if(n){const s=el('span','','mov-total mov-'+cls);s.append(el('b',String(n)),n===1?one:many);box.append(s);}
    if(m.bays.length)box.append(el('span',(m.bays.length===1?'Bay ':'Bays ')+m.bays.join(', ')));
    if(m.typed!==m.moves.length)box.append(el('span','Na tabela: '+m.typed,'mov-difere'));
    return box;
  }

  // ---- Revisão de um intervalo ----
  function inspect(g){
    current=g.id;tell('');
    const now=Per.stamp(slotNow());
    if(g.gang!==slotNow().gang)R.open(P.ship(),Per.period(P.ship().id,g.gang,Int.home(g)));
    else if(!(now+hour>g.a&&now<g.b))go(Int.home(g));
    draw();scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }
  function leave(){if(goal||seed)return dialog.close();turn(current?page:'hora');}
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
      if(asked)box.append(el('p',asked.fim==null?'Retorno pedido às '+window.vosNotasRegras.hora(asked.inicio)+'. O Bloco vai cobrar.':'Retorno recebido às '+window.vosNotasRegras.hora(asked.fim)+(asked.texto?' · '+asked.texto:''),'mov-nota'));
      else if(g.view.state==='falta'){
        const ask=btn('Pedir retorno',()=>{
          const now=Date.now();
          try{window.vosNotas.guardar({id:crypto.randomUUID(),texto:'O que houve das '+clock(g.a)+' às '+clock(g.b)+(g.next.bay?' na bay '+g.next.bay:''),inicio:now,fim:null,navio:m.ship.id,navioNome:m.ship.name,terno:g.gang,guindaste:g.eq,retorno:true,lembrar:now+15*minute,avisado:false,fixado:false,prints:[],vao:g.id});}
          catch{return tell('Não foi possível guardar o lembrete. Tente de novo.',true);}
          window.vosBloco?.conferir();draw(draft&&{option:draft.option,form:draft.form});tell('Guardado no Bloco. O VOS cobra em 15 minutos. Nada foi lançado.');
        },'mov-registrar');
        ask.title='Guarda um lembrete no Bloco da operação. Não lança nada na planilha';box.append(ask);
      }
      if(box.children.length>1)out.push(box);
    }
    return out;
  }
  const notas=(list,g)=>list.filter(n=>n.vao!==g.id);
  // Mesma bay ou mesmo caminho do intervalo: provavelmente é daqui, mas quem diz é a pessoa.
  function fits(item,g,resolve){
    if(item.code==='CMO')return item.r.routes.some(m=>m.from===g.prev.bay&&m.to===g.next.bay);
    if(item.code!=='HCT')return false;
    return item.lines.flatMap(l=>window.vosOcorrencias.parseHatchMovements(l)).some(h=>h.bay&&resolve(h.bay)===(h.action==='opened'?g.next.bay:g.prev.bay));
  }
  function writePauses(change){
    const id=P.ship().id;window.vosUndo?.flush();
    if(!Fro.save(id,{...Fro.prefs(id),pausas:change(saved(id))}))return tell('Não foi possível salvar. Tente de novo.',true);
    window.vosUndo?.flush();edits++;
    window.dispatchEvent(new Event('vos-analysis-settings'));P.refresh();return true;
  }
  function undo(){
    if(!edits)return;
    edits--;window.vosUndo.undo();draw();tell('Desfeito.');(revert.hidden?scroll:revert).focus({preventScroll:true});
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
          tell(item.linked?item.code+' não conta mais neste intervalo.':item.code+' confirmado neste intervalo.');draw(draft);
          [...scroll.querySelectorAll('.mov-aqui')].find(n=>n.dataset.item===item.id)?.focus({preventScroll:true});
        },'mov-aqui');
        b.dataset.item=item.id;b.setAttribute('aria-pressed',String(item.linked));row.append(b);
      }
      box.append(row);
    }
    return box;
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
  // Um passo por linha, cada um com a sua marca. Lê tudo de uma vez.
  function chain({steps,ship,gap,key,keys,bays}){
    const node=el('div','','mov-passos'),form={node,read,changed(){}},change=()=>form.changed(),parts=[];let target=key;
    if(keys.length>1){
      const box=el('fieldset','','mov-opcoes mov-hora');box.append(el('legend','Lançar em'));
      for(const k of keys){const l=el('label'),i=el('input');i.type='radio';i.name='mov-seq';i.checked=k===key;i.onchange=()=>{target=k;for(const p of parts)p.form?.move(k);change();};l.append(i,el('span',hourOf(k)));box.append(l);}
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
    form.id='mov-form';
    const bar=el('div','','mov-sub'),[state,label]=gapState(g),what=el('div','','mov-intervalo');
    what.append(el('small','Revisar intervalo · '+equipment(g.eq)),el('b',clock(g.a)+' – '+clock(g.b)));
    bar.append(btn(goal?'‹ Voltar às metas':page==='navio'?'‹ Voltar aos pendentes':'‹ Voltar às movimentações',leave,'mov-link'),what,el('span',g.length+' min sem baixa'+(state==='ok'?' · '+label.toLowerCase():''),'mov-selo mov-'+(state||'neutro')));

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
      draft=null;fields.replaceChildren();why.textContent=option?.why||'';why.hidden=!option?.why;
      for(const [b,o] of controls)b.setAttribute('aria-pressed',String(o===option));
      if(option){
        const bays=[...new Set([g.next.bay,g.prev.bay,...m.gaps.flatMap(x=>[x.prev.bay,x.next.bay])].filter(Boolean))];
        const form=ready||(option===whole?chain({steps,ship,gap:g,key:home,keys,bays}):null)||Form.create({ship,gap:g,code:option.code,v:option.v,key:option.key||home,keys,bays,free:freeStretch(g,v.covered)});form.changed=show;
        draft={option,form};fields.append(form.node);
      }
      const extra=others.includes(option)?option:null,inside=rest.contains(document.activeElement);nameMore(extra);if(inside)more.focus({preventScroll:true});
      show();
    }
    function show(){
      const plan=draft&&prepare(m,g,draft.form.read());
      if(draft)draft.plan=plan;
      drawPreview(preview,plan);drawShare(share,g,plan);
      const save=buttons.querySelector('.mov-confirmar');
      buttons.classList.toggle('mov-seguir',!draft);
      if(save){save.hidden=!draft;save.disabled=!plan||!!plan.error||!!plan.blocked;save.textContent=draft?'Confirmar '+(draft.option===whole?'sequência':draft.option.code)+' e continuar →':'Confirmar e continuar →';}
    }
    scroll.replaceChildren(form);actions(m,g);
    // Nada vem marcado: quem diz o que houve é a pessoa. As sugestões só ficam na frente.
    const same=kept&&options.find(o=>o.code===kept.option.code&&describe(o)===describe(kept.option));
    pick(same||null,same&&kept.form);
  }
  // ---- Parada com início e fim, em um ou mais ternos. Não precisa de N4 ----
  function stoppage(m){
    const {ship}=m,none={bay:'',code:'',zone:''},form=el('form','','mov-revisao'),left=el('div','','mov-preencher'),right=el('div','','mov-contexto');
    const g={manual:true,id:'',gang:m.gang,a:m.time,b:m.end,length:60,prev:none,next:none,view:{covered:new Set(),rest:60,items:[]}};gapNow=g;
    form.noValidate=true;form.id='mov-form';form.onsubmit=e=>{e.preventDefault();confirm();};
    const bar=el('div','','mov-sub'),what=el('div','','mov-intervalo');what.append(el('b','Registrar intervalo'));
    bar.append(btn(seed?'‹ Voltar às Observações':'‹ Voltar às movimentações',leave,'mov-link'),what,el('span','','mov-lado'));
    const choose=el('section','','mov-motivos'),tiles=el('div','','mov-siglas mov-paradas'),fields=el('div'),preview=el('section','','mov-previa');
    choose.append(el('h3','O que parou?'),tiles,fields);
    for(const code of P.stops){
      const b=btn('',()=>pick(code),'mov-sigla');b.append(el('b',code),el('span',Form.titles[code]));b.dataset.sigla=code;b.setAttribute('aria-pressed','false');tiles.append(b);
    }
    left.append(choose);right.append(preview);form.append(bar,left,right);scroll.replaceChildren(form);
    const save=el('button','Confirmar','mov-confirmar');save.type='submit';save.setAttribute('form','mov-form');buttons.classList.remove('mov-seguir');buttons.replaceChildren(save);
    function pick(code,first=null){
      // Trocar a sigla não apaga horário nem ternos já escolhidos.
      const before=first||draft?.form.read();
      for(const b of tiles.children)b.setAttribute('aria-pressed',String(b.dataset.sigla===code));
      const f=Form.create({ship,gap:g,code,key:Per.keyOf({...slotNow(),id:ship.id}),keys:[],bays:[],free:{a:m.time},kept:before});
      f.changed=show;draft={option:{code},form:f};fields.replaceChildren(f.node);show();
    }
    function show(){
      const plan=draft&&prepare(m,g,draft.form.read());if(draft)draft.plan=plan;
      drawPreview(preview,plan);save.disabled=!plan||!!plan.error||!!plan.blocked;save.textContent=draft?'Confirmar '+draft.option.code:'Confirmar';
    }
    if(seed)pick(seed.code,seed);else show();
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
      if(plan.cells.length>1||key!==Per.keyOf({...slotNow(),id:P.ship().id}))card.append(el('small',hourOf(key)));
      const list=el('dl');
      for(const [f,value,changed] of row){const cell=el('div','',changed?'mov-novo':'');cell.append(el('dt',f),el('dd',value));cell.title=Val.descriptions[f]||'';list.append(cell);}
      card.append(list);
    }
    if(!gapNow?.manual)gross(plan.rows);
    function gross(rows){for(const p of window.vosMetas.compare(P.ship().id,rows)){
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
    const save=el('button','','mov-confirmar');save.type='submit';save.setAttribute('form','mov-form');
    buttons.replaceChildren(seen);
    if(g.view.state==='falta'){
      const unknown=btn('Não sei',()=>{
        goal?.skipped.add(g.id);
        const after=following(m,g);
        if(after)inspect(after);else leave();
        tell('Nada foi lançado. O intervalo '+span(g)+' continua na lista.');
      },'mov-naosei');
      unknown.title='Não lança nada. O intervalo continua na lista e abre o próximo';buttons.append(unknown);
    }else if(next)buttons.append(btn('Próxima pendência',()=>inspect(next),'mov-proxima'));
    buttons.append(save);
  }
  function confirm(){
    const ship=P.ship(),occ=draft?.plan,g=draft&&gapNow;
    if(!occ||occ.error||occ.blocked)return;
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
      window.vosUndo?.flush();edits++;
    }catch(e){return tell(e.message,true);}
    if(seed){Est.notify('✓ '+occ.code+' lançado de '+clock(occ.start)+' a '+clock(occ.end)+' · Ctrl+Z desfaz');return dialog.close();}
    if(page==='parada')page='hora';
    draw();tell(occ.seq?'✓ Sequência lançada em '+hourOf(occ.key)+'.':'✓ '+occ.code+' lançado'+(occ.timed?' de '+clock(occ.start)+' a '+clock(occ.end):' em '+hourOf(occ.key))+'.');
    scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }

  let gapNow=null;
  function draw(kept=null){
    const ship=P.ship();if(!ship)return dialog.close();
    const s=slotNow(),m=model(ship,s),held=document.activeElement,[first,last]=reach(ship.id,s.gang);
    draft=null;gapNow=null;
    title.textContent=page==='navio'&&!current?'Pendentes':Per.label(m.time);
    const names=m.cranes.length?m.cranes:[m.r?.equipment].filter(Boolean),crew=el('span',Est.gangLabel(s.gang),'mov-terno');
    crew.style.setProperty('--cor','var(--terno-'+s.gang+')');
    const whole=page==='navio'&&!current,still=page==='parada'&&!current;
    where.replaceChildren(el('strong',ship.name),...whole?[]:[crew]);
    if(names.length&&!whole&&!still)where.append(el('b',names.map(x=>equipment(x)).join(' → ')));
    if(!whole)where.append(el('span',Per.dateLabel(m.time),'mov-data'));
    back.hidden=forward.hidden=whole||still;
    back.disabled=whole||still||!(first<m.time);forward.disabled=whole||still||!(last>m.time);
    if((held===back||held===forward)&&/** @type {HTMLButtonElement} */(held).disabled)shut.focus();
    const found=current&&m.gaps.find(g=>g.id===current);
    if(current&&!found)current='';
    dialog.classList.toggle('mov-revendo',!!found);
    revert.hidden=!edits;
    if(found){gapNow={...found,view:Int.review(found,m.records,m.notes)};review(m,gapNow,kept);foot.hidden=false;return;}
    if(page==='parada'){stoppage(m);foot.hidden=false;return;}
    buttons.replaceChildren();foot.hidden=!edits;
    if(page==='navio'){scroll.replaceChildren(shipList(m),limits(m));return;}
    if(m.moves.length){
      const columns=el('div','','mov-colunas');columns.append(gapList(m),moveList(m));
      scroll.replaceChildren(summary(m),strip(m),columns);
      return;
    }
    const empty=el('div','','mov-vazio');
    empty.append(el('b',m.typed?'Hora digitada à mão':'Nenhum contêiner do N4 nesta hora'),
      el('p',m.typed?'A lista de contêineres só aparece nas horas importadas do N4.':'Depois de importar o N4, os contêineres desta hora aparecem aqui.'));
    if(!m.top.length){const links=el('div','','mov-atalhos');links.append(btn('Registrar intervalo',()=>turn('parada'),'mov-registrar'),...shipLink(m));empty.append(...postedNow(m),links);}
    scroll.replaceChildren(empty);
    if(m.top.length)scroll.append(gapList(m));
  }
  function open(){
    if(dialog.open||document.querySelector('dialog[open]')||document.body.dataset.view!=='phrases'||!Est.context()||!P.ship())return;
    current='';page='hora';edits=0;goal=null;tell('');draw();dialog.showModal();scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }
  // Já abre no intervalo. Com back, veio das Metas: segue só aquele período e devolve a pessoa ao quadro.
  function openGap(g,back){
    const ship=P.ship();
    goal=null;R.open(ship,Per.period(ship.id,g.gang,Int.home(g)));
    goal=back?{period:periodOf(ship.id,g),skipped:new Set(),back}:null;edits=0;page='hora';
    current=g.id;tell('');draw();dialog.showModal();scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }

  function stop(from,back){
    if(dialog.open||document.querySelector('dialog[open]')||!Est.context()||!P.ship())return false;
    current='';page='parada';edits=0;goal=null;seed={...from,back};tell('');draw();dialog.showModal();scroll.scrollTop=0;
    buttons.querySelector('.mov-confirmar')?.focus({preventScroll:true});return true;
  }
  // Ctrl+S com a janela aberta: fecha para salvar, menos com algo pela metade.
  function release(){
    if(draft){tell('Confirme ou cancele esta ocorrência antes de salvar no Excel.',true);return false;}
    goal=null;dialog.close();return true;
  }

  dialog.addEventListener('close',()=>{
    draft=null;
    if(seed){const {back}=seed,done=edits>0;seed=null;page='hora';back(done);if(!done)return;}
    if(goal){const {back}=goal;goal=null;return back();}
    if(document.activeElement&&document.activeElement!==document.body)return;
    /** @type {HTMLElement|null} */(document.querySelector('#phrase-hours [aria-pressed=true]'))?.focus({preventScroll:true});
  });
  // Na revisão, Esc volta para a lista; clicar fora não descarta o que está sendo preenchido.
  dialog.addEventListener('cancel',e=>{if(current||page!=='hora'){e.preventDefault();leave();}});
  let outside=false;
  dialog.addEventListener('pointerdown',e=>{outside=e.target===dialog;});
  dialog.addEventListener('click',e=>{if(outside&&e.target===dialog&&!draft)dialog.close();});
  dialog.addEventListener('keydown',e=>{
    // Ctrl+Z aqui desfaz só o que foi salvo nesta janela.
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&edits&&!/** @type {Element} */(e.target).matches('input,textarea')){e.preventDefault();return undo();}
    const step={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(!step||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||/** @type {Element} */(e.target).matches('input,textarea'))return;
    e.preventDefault();e.stopPropagation();move(step);
  });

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
