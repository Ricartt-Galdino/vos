// VOS · Movimentações da hora: contêineres do N4, tempos sem baixa e o registro do que houve em cada um.
// Abre com dois cliques na coluna HORA, com outro toque na hora já aberta (celular) ou com Enter.
// Clicar em um intervalo troca o conteúdo desta mesma janela pela revisão. Nada é gravado sem confirmar.
(()=>{
  'use strict';
  const Est=window.vosEstado,Per=window.vosPeriodo,Fro=window.vosFrota,Val=window.vosValores;
  const Int=window.vosIntervalos,Lan=window.vosLancamento,Form=window.vosFormulario;
  const A=window.vosAnalysis,P=window.vosAssistant,R=window.vosRecords;
  if(!A||!P||!R)return;
  const {el,btn,clock,equipment,plural,read,byId}=window.vosComum;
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
    const moves=r?.n4?Int.eventsOf(r).sort((a,b)=>a.t-b.t).map(e=>({t:e.t,eq:e.eq,code:e.code,unit:JSON.parse(e.id)[0],bay:resolve(e.bay)||'',raw:e.bay})):[];
    const notes=saved(ship.id),gaps=Int.list(ship,records,g=>P.gapMinutes(ship.id,g)).filter(g=>g.gang===gang);
    const here=gaps.filter(g=>g.a<end&&g.b>time).sort((x,y)=>y.length-x.length||x.a-y.a);
    const top=here.filter((g,i)=>g.long||i<3&&g.length>=shortest).map(g=>({...g,view:Int.review(g,records,notes)}));
    const count=code=>moves.filter(m=>m.code===code).length;
    const typed=r?r.moves+(r.mph.load2||0)+(r.mph.disch2||0):0;
    const swap=r?.mph.change==='TROCA'&&Number.isFinite(r.mph.changeMinute)?{minute:r.mph.changeMinute,eq:r.mph.second}:null;
    return {ship,r,time,end,gang,records,gaps,notes,moves,top,typed,swap,load:count('LOAD'),disch:count('DISCH'),
      bays:[...new Set(moves.map(m=>m.bay).filter(Boolean))],cranes:[...new Set(moves.map(m=>m.eq))],
      posted:r?Object.entries(r.row.minutes).filter(([,n])=>n>0):[]};
  }
  // Intervalos longos deste terno ainda por conferir, em todo o navio.
  const waiting=m=>m.gaps.filter(g=>g.long&&Int.review(g,m.records,m.notes).state==='falta');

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
  let current='',edits=0,draft=null;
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
  function gapState(g){
    const v=g.view;
    if(v.done)return ['ok','Conferido'];
    if(v.used&&!v.rest)return ['ok','Justificado'];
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
      tick.title=clock(e.t)+' · '+e.unit+(e.bay?' · bay '+e.bay:'')+' · '+kinds[e.code];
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
    const line=el('div','','mov-tempos-topo'),left=waiting(m);line.append(el('h3','Maiores tempos sem baixa'));
    if(left.length)line.append(btn('Conferir '+plural(left.length,'pendente','pendentes')+' →',()=>inspect(left.find(g=>g.b>m.time)||left[0]),'mov-link'));
    box.append(line);
    if(!m.top.length)box.append(el('p',m.moves.length?'Nenhum intervalo de '+shortest+' min ou mais nesta hora.':'Nenhum intervalo medido nesta hora.','mov-nota'));
    m.top.forEach((g,i)=>{
      const [state,text]=gapState(g),row=linked(btn('',()=>inspect(g),'mov-tempo'+(state?' mov-'+state:'')),i);
      const middle=el('span','','mov-quando'),size=el('span','','mov-tamanho');
      size.append(el('b',String(g.length)),el('small','min'));
      const notes=[g.route];
      if(m.cranes.length>1)notes.unshift(equipment(g.eq));
      if(g.a<m.time)notes.push('vem da hora anterior');
      if(g.b>=m.end)notes.push('segue na próxima hora');
      middle.append(el('b',span(g)),el('small',notes.join(' · ')));
      if(text)middle.append(el('em',(state==='ok'?'✓ ':'')+text));
      row.append(size,middle,el('span','Revisar','mov-acao'));
      row.title='Ver o que houve antes e depois e registrar o motivo aqui mesmo';
      box.append(row);
    });
    if(m.posted.length){
      const done=el('p','','mov-lancado');done.append(el('span','Já lançado nesta hora'));
      for(const [code,n] of m.posted){const chip=el('b',code+' '+n+' min');chip.title=Val.descriptions[code]||'';done.append(chip);}
      box.append(done);
    }
    return box;
  }
  function moveList(m){
    const box=el('section','','mov-lista'),table=el('table'),top=table.createTHead().insertRow(),body=table.createTBody();
    const two=m.cranes.length>1;
    for(const name of ['Hora','Contêiner','Bay','Movimento',...two?['Guindaste']:[]]){const th=el('th',name);th.scope='col';top.append(th);}
    const waiting=m.top.map((g,i)=>({g,i})).sort((x,y)=>x.g.a-y.g.a);
    const pause=({g,i})=>{
      const tr=linked(body.insertRow(),i),td=tr.insertCell();tr.className='mov-pausa mov-'+(gapState(g)[0]||'neutro');td.colSpan=two?5:4;
      td.append(el('span',g.length+' min sem baixa'+(two?' · '+equipment(g.eq):'')));tr.onclick=()=>inspect(g);
    };
    const until=t=>{while(waiting.length&&waiting[0].g.a<t)pause(waiting.shift());};
    m.moves.forEach((e,i)=>{
      until(floor(e.t));
      const tr=body.insertRow();tr.dataset.mov=i;
      tr.insertCell().textContent=clock(e.t);tr.insertCell().textContent=e.unit;
      const bay=tr.insertCell();bay.textContent=e.bay||'—';if(e.raw&&e.raw!==e.bay)bay.title='No N4: bay '+e.raw;
      tr.insertCell().append(el('span',kinds[e.code],'mov-tipo mov-'+(e.code==='LOAD'?'carga':'descarga')));
      if(two)tr.insertCell().textContent=equipment(e.eq);
    });
    until(Infinity);
    box.append(table);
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
    if(!(now+hour>g.a&&now<g.b))go(Int.home(g));
    draw();scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }
  function leave(){current='';tell('');draw();scroll.scrollTop=0;scroll.focus({preventScroll:true});}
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
    for(const item of v.items){
      const row=el('div','','mov-item'+(item.here?' mov-ok':'')),text=el('div');
      const size=item.missing?'sem tempo':Val.timeFields.has(item.code)?item.minutes+' min':'';
      text.append(el('b',[item.code,size,many?hourOf(item.key):''].filter(Boolean).join(' · ')),el('span',item.text||'Sem frase'));
      if(!item.timed&&!item.linked&&item.free&&fits(item,g,resolve))text.append(el('small','Combina com este intervalo'));
      if(item.elsewhere.length)text.append(el('small','Já contado em '+item.elsewhere.map(x=>clock(x.a)+'–'+clock(x.b)).join(', ')));
      row.append(text);
      if(item.timed)row.append(el('span','✓ '+item.here+' min aqui, pelo horário','mov-selo'));
      else if(item.linked||item.free){
        const b=btn((item.linked?'✓ ':'')+'Ocorreu aqui',()=>{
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
  // kept: o que a pessoa já estava preenchendo continua na tela quando só o contexto muda.
  function review(m,g,kept){
    const {ship}=m,hints=Int.suggest(ship,g,m.records),v=g.view,keys=spanKeys(ship,g),home=Per.keyOf(Per.period(ship.id,g.gang,Int.home(g)));
    const page=el('form','','mov-revisao'),left=el('div','','mov-preencher'),right=el('div','','mov-contexto');
    page.noValidate=true;page.onsubmit=e=>{e.preventDefault();confirm();};
    page.id='mov-form';
    const bar=el('div','','mov-sub'),[state,label]=gapState(g),what=el('div','','mov-intervalo');
    what.append(el('small','Revisar intervalo · '+equipment(g.eq)),el('b',clock(g.a)+' – '+clock(g.b)));
    bar.append(btn('‹ Voltar às movimentações',leave,'mov-link'),what,el('span',g.length+' min sem baixa'+(state==='ok'?' · '+label.toLowerCase():''),'mov-selo mov-'+(state||'neutro')));

    // Esquerda: o que já existe e o que falta contar.
    const choose=el('section','','mov-motivos'),tiles=el('div','','mov-siglas'),rest=el('div','','mov-outras'),why=el('p','','mov-porque'),fields=el('div');
    choose.append(el('h3',v.items.some(i=>i.here)?'Adicionar outra ocorrência':'Adicionar ocorrência'),tiles,rest,why,fields);
    const options=[...hints.list],used=new Set(options.map(o=>o.code));
    for(const code of Form.order)if(!used.has(code))options.push({code});
    const first=options.slice(0,Math.max(3,hints.list.length)),others=options.slice(first.length),controls=[];
    const tile=(o,small)=>{
      const b=btn('',()=>pick(draft?.option===o?null:o),small?'mov-outra':'mov-sigla'+(o.why?' mov-sugerida':''));
      b.append(el('b',o.code),el('span',describe(o)));b.dataset.sigla=o.code;b.setAttribute('aria-pressed','false');controls.push([b,o]);return b;
    };
    const more=btn('',()=>{rest.hidden=!rest.hidden;more.setAttribute('aria-expanded',String(!rest.hidden));},'mov-sigla');
    // Escolhido um dos outros motivos, a lista se recolhe e ele fica no lugar de "Mais".
    const nameMore=o=>{more.replaceChildren(el('b',o?o.code:'Mais'),el('span',o?describe(o):'Outros motivos'));more.classList.toggle('mov-escolhida',!!o);rest.hidden=true;more.setAttribute('aria-expanded','false');};
    tiles.append(...first.map(o=>tile(o)),more);rest.append(...others.map(o=>tile(o,true)));

    // Direita: antes e depois, prévia e distribuição do tempo.
    const around=el('section','','mov-antes');around.append(el('h3','Antes e depois da pausa'));
    for(const [word,e] of [['Última',g.prev],['Primeira',g.next]]){
      const line=el('div','','mov-ponto mov-'+(e.code==='DISCH'?'descarga':'carga')),zone=e.zone?(e.zone==='deck'?' no deck':' no porão'):'';
      const text=el('div');text.append(el('b',word+' '+kinds[e.code].toLowerCase()+zone),el('small',(e.bay?'Bay '+e.bay:'Bay não informada')+(e.unit?' · '+e.unit:'')));
      line.append(el('strong',clock(e.t)),text);around.append(line);
    }
    if(hints.notes.length){const list=el('ul','','mov-notas');for(const n of hints.notes)list.append(el('li',n));around.append(list);}
    const preview=el('section','','mov-previa'),share=el('section','','mov-divisao');
    left.append(posted(m,g),choose);right.append(around,preview,share);
    page.append(bar,left,right);

    function pick(option,ready){
      draft=null;fields.replaceChildren();why.textContent=option?.why||'';why.hidden=!option?.why;
      for(const [b,o] of controls)b.setAttribute('aria-pressed',String(o===option));
      if(option){
        const bays=[...new Set([g.next.bay,g.prev.bay,...m.gaps.flatMap(x=>[x.prev.bay,x.next.bay])].filter(Boolean))];
        const form=ready||Form.create({ship,gap:g,code:option.code,v:option.v,key:option.key||home,keys,bays,free:freeStretch(g,v.covered)});form.changed=show;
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
      if(save){save.hidden=!draft;save.disabled=!plan||!!plan.error;save.textContent=draft?'Confirmar '+draft.option.code+' e continuar →':'Confirmar e continuar →';}
    }
    scroll.replaceChildren(page);actions(m,g);
    // A primeira sugestão já vem aberta e preenchida, mas só entra no VOS com a confirmação.
    const same=kept&&options.find(o=>o.code===kept.option.code&&describe(o)===describe(kept.option));
    pick(same||(v.state!=='ok'&&v.rest?hints.list[0]||null:null),same&&kept.form);
  }
  // Como a hora ficaria, com os mesmos cálculos da tabela. Trabalha em uma cópia.
  function prepare(m,g,occ){
    const {ship}=m,equipmentNow=ship.equipment?.[g.gang-1]||'',base={...occ,cells:[],alerts:[]};
    if(occ.error)return base;
    try{
      let data,keys;
      if(occ.timed){
        data=P.intervalPlan(ship,occ.gangs,occ.code,occ.phrase,occ.start,occ.end,false).plan.data;
        keys=[];for(let t=Math.floor(occ.start/hour)*hour;t<occ.end;t+=hour)keys.push(Per.keyOf(Per.period(ship.id,g.gang,t)));
        if(!occ.gangs.includes(g.gang))keys=[];
        for(let t=occ.start;t<occ.end;t+=minute)if(t>=g.a&&t<g.b&&!g.view.covered.has(t))base.inside=(base.inside||0)+1;
        base.inside=occ.gangs.includes(g.gang)?base.inside||0:0;
        if(!base.inside)base.alerts.push('Este horário fica fora do intervalo revisado.');
      }else{
        const one=map=>map[occ.key]===undefined?{}:{[occ.key]:JSON.parse(JSON.stringify(map[occ.key]))};
        data={texts:one(Est.texts()),values:one(Val.overrides),bases:one(Val.bases)};
        Lan.add(data,occ.key,occ,{equipment:equipmentNow,group:R.groupSameCodes});
        keys=[occ.key];base.inside=occ.counted?occ.minutes:0;
        base.alerts.push(...Int.doubts(ship,g,m.records,occ.code,occ.values,occ.key));
      }
      for(const key of keys){
        const row=Lan.row(data,key,equipmentNow),before=Lan.row({texts:Est.texts(),values:Val.overrides,bases:Val.bases},key,equipmentNow);
        const out=m.records.find(r=>r.key===key)?.mph.gut||0,total=row.totalMinutes+out;
        base.cells.push({key,row:Val.fields.filter(f=>row.shown[f]&&!['LOAD','DISCH'].includes(f)&&(row.minutes[f]||row.values[f])).map(f=>[f,row.shown[f],row.shown[f]!==before.shown[f]])});
        if(total>60)base.alerts.push(hourOf(key)+' passa de 60 min: '+total+' min com esta ocorrência'+(out?' e o GUT':'')+'.');
      }
    }catch(e){return {...base,error:e.message.replace(/^\d+º terno · [^·]+ · ([^·]+) · /,'$1: '),wrong:true};}
    return base;
  }
  function drawPreview(box,plan){
    box.hidden=!plan;box.replaceChildren();if(!plan)return;
    box.append(el('h3','Como ficaria no VOS'));
    const card=el('div','','mov-cartao');box.append(card);
    if(plan.error){card.append(el('p',plan.error,plan.wrong?'mov-erro':'mov-nota'));return;}
    const line=el('p','','mov-frase');line.append(el('b',plan.code),' '+plan.line.replace(/^[^:]+:\s*/,''));card.append(line);
    for(const {key,row} of plan.cells){
      if(plan.cells.length>1||key!==Per.keyOf({...slotNow(),id:P.ship().id}))card.append(el('small',hourOf(key)));
      const list=el('dl');
      for(const [f,value,changed] of row){const cell=el('div','',changed?'mov-novo':'');cell.append(el('dt',f),el('dd',value));cell.title=Val.descriptions[f]||'';list.append(cell);}
      card.append(list);
    }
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
    part(extra,'novo',(plan?.code||'')+', ao confirmar');part(rest,v.done?'visto':'resta',v.done?'conferidos por você':'a conferir');
    if(over){const mark=el('u');mark.style.left=g.length/scale*100+'%';strip.append(mark);}
    strip.setAttribute('role','img');strip.setAttribute('aria-label',g.length+' minutos: '+[...legend.children].map(n=>n.textContent).join(', '));
    box.replaceChildren(el('h3','Distribuição dos '+g.length+' min'),strip,legend);
    if(over)box.append(el('p','Passa '+over+' min do intervalo. Confira os tempos ou se tudo ocorreu aqui.','mov-alerta'));
    else box.append(el('p','Você pode revisar o restante depois. Só registre uma parada se ela realmente aconteceu.','mov-nota'));
  }
  // Próximo intervalo a conferir depois deste; no fim, volta aos que ficaram para trás.
  function following(m,g){const left=waiting(m).filter(x=>x.id!==g.id);return left.find(x=>x.a>=g.a)||left[0];}
  function actions(m,g){
    const next=following(m,g),done=g.view.done;
    const seen=btn(done?'Reabrir':'Já conferi',()=>{
      if(!writePauses(p=>Int.mark(p,g,!done)))return;
      tell(done?'Intervalo reaberto.':'Conferido. Este intervalo não aparece mais como pendente.');draw();
      /** @type {HTMLElement} */(buttons.querySelector('.mov-proxima')||buttons.querySelector('.mov-visto')).focus({preventScroll:true});
    },'mov-visto');
    seen.title=done?'Voltar a mostrar como pendente':'Marcar como revisado, sem lançar nada';
    const save=el('button','','mov-confirmar');save.type='submit';save.setAttribute('form','mov-form');
    buttons.replaceChildren(seen);
    if(next)buttons.append(btn('Próxima pendência',()=>inspect(next),'mov-proxima'));
    buttons.append(save);
  }
  function confirm(){
    const ship=P.ship(),occ=draft?.plan,g=draft&&gapNow;
    if(!occ||occ.error)return;
    try{
      window.vosUndo?.flush();
      if(occ.timed)P.commit(P.intervalPlan(ship,occ.gangs,occ.code,occ.phrase,occ.start,occ.end,false).plan);
      else{
        const plan=P.snapshot(),after=Lan.add(plan.data,occ.key,occ,{equipment:ship.equipment?.[g.gang-1]||'',group:R.groupSameCodes});
        if(occ.counted){
          const settings=plan.data.analysis[ship.id]??={};
          settings.pausas=Int.join(settings.pausas||{},g,{key:occ.key,code:occ.code,line:window.vosOcorrencias.canonicalLine(occ.line).trim(),min:occ.minutes,of:after.minutes[occ.code]});
        }
        P.commit(plan);
      }
      window.vosUndo?.flush();edits++;
    }catch(e){return tell(e.message,true);}
    draw();tell('✓ '+occ.code+' lançado'+(occ.timed?' de '+clock(occ.start)+' a '+clock(occ.end):' em '+hourOf(occ.key))+'.');
    scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }

  let gapNow=null;
  function draw(kept=null){
    const ship=P.ship();if(!ship)return dialog.close();
    const s=slotNow(),m=model(ship,s),held=document.activeElement,[first,last]=reach(ship.id,s.gang);
    draft=null;gapNow=null;
    title.textContent=Per.label(m.time);
    const names=m.cranes.length?m.cranes:[m.r?.equipment].filter(Boolean),crew=el('span',Est.gangLabel(s.gang),'mov-terno');
    crew.style.setProperty('--cor','var(--terno-'+s.gang+')');
    where.replaceChildren(el('strong',ship.name),crew);
    if(names.length)where.append(el('b',names.map(x=>equipment(x)).join(' → ')));
    where.append(el('span',Per.dateLabel(m.time),'mov-data'));
    back.disabled=!(first<m.time);forward.disabled=!(last>m.time);
    if((held===back||held===forward)&&/** @type {HTMLButtonElement} */(held).disabled)shut.focus();
    const found=current&&m.gaps.find(g=>g.id===current);
    if(current&&!found)current='';
    dialog.classList.toggle('mov-revendo',!!found);
    revert.hidden=!edits;
    if(found){gapNow={...found,view:Int.review(found,m.records,m.notes)};review(m,gapNow,kept);foot.hidden=false;return;}
    buttons.replaceChildren();foot.hidden=!edits;
    if(m.moves.length){
      const columns=el('div','','mov-colunas');columns.append(gapList(m),moveList(m));
      scroll.replaceChildren(summary(m),strip(m),columns);
      return;
    }
    const empty=el('div','','mov-vazio');
    empty.append(el('b',m.typed?'Hora digitada à mão':'Nenhum contêiner do N4 nesta hora'),
      el('p',m.typed?'A lista de contêineres só aparece nas horas importadas do N4.':'Depois de importar o N4, os contêineres desta hora aparecem aqui.'));
    scroll.replaceChildren(empty);
    if(m.top.length)scroll.append(gapList(m));
  }
  function open(){
    if(dialog.open||document.querySelector('dialog[open]')||document.body.dataset.view!=='phrases'||!Est.context()||!P.ship())return;
    current='';edits=0;tell('');draw();dialog.showModal();scroll.scrollTop=0;scroll.focus({preventScroll:true});
  }

  dialog.addEventListener('close',()=>{
    if(document.activeElement&&document.activeElement!==document.body)return;
    /** @type {HTMLElement|null} */(document.querySelector('#phrase-hours [aria-pressed=true]'))?.focus({preventScroll:true});
  });
  // Na revisão, Esc volta para a lista; clicar fora não descarta o que está sendo preenchido.
  dialog.addEventListener('cancel',e=>{if(current){e.preventDefault();leave();}});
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
  window.vosMovimentos={open,model};
})();
