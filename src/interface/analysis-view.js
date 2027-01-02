(() => {
  'use strict';
  const Fro=window.vosFrota,Est=window.vosEstado;
  const Nav=window.vosNavio,Oco=window.vosOcorrencias,Per=window.vosPeriodo,Val=window.vosValores,Reg=window.vosRegistros;
  const engine=window.vosAnalysis, records=window.vosRecords, excel=window.vosExcel;
  const {byId:$,tag,plural,clock,equipment,semAcento,closeOnEscape}=window.vosComum,page=$('analysis-view'),badge=$('analysis-count');
  const picker=$('global-ship-select'),schedule=window.vosEstado.schedule;
  const button=(text,cls,click)=>{
    const el=tag('button',cls,text);el.type='button';el.onclick=click;return el;
  };
  const select=(entries,value)=>{
    const el=tag('select');
    for(const [key,name] of entries)el.add(new Option(name,String(key)));
    el.value=String(value);return el;
  };
  const input=(value='',placeholder='',type='text')=>{
    const el=tag('input');el.type=type;el.value=value;el.placeholder=placeholder;
    if(type==='number'){el.min=0;el.step=1;el.max=9999;}
    return el;
  };
  const field=(title,el)=>{
    const label=tag('label','av-field');label.append(tag('span','',title),el);return label;
  };
  const heading=(title,note='')=>{
    const block=tag('div','av-heading');block.append(tag('h3','',title));
    if(note)block.append(tag('small','',note));
    return block;
  };
  const split=(...items)=>{const row=tag('div','av-split');row.append(...items);return row;};
  const desc=code=>code+' · '+Val.descriptions[code];
  const gang=window.vosEstado.gangLabel;
  const eq=value=>equipment(value,'Sem equipamento');
  const keyName=r=>gang(r.gang)+' · '+Per.dateLabel(r.time)+' · '+Per.label(r.time);
  const timeCodes='HCT HLT CMO HSC CBR WCH WCY WCB SFT WTH JDL UNS WR OTH'.split(' ');
  const hourLabels=()=>Array.from({length:6},(_,hour)=>[hour,Per.label(Per.stamp({...schedule(),hour}))]);
  const icons={
    audit:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 13l2 2 4-4"/>',
    error:'<path d="M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2zM12 8v5M12 16.2v.1"/>',
    warn:'<path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.2v.1"/>',
    ok:'<circle cx="12" cy="12" r="9"/><path d="m8.2 12.2 2.6 2.6 5-5.2"/>',
    list:'<path d="M9 6h11M9 12h11M9 18h11M4.5 6v.1M4.5 12v.1M4.5 18v.1"/>',
    trace:'<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5V14a4 4 0 0 0 4 4h5.5"/>'
  };
  const icon=name=>{
    const el=tag('span','av-icon');el.setAttribute('aria-hidden','true');
    el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
    return el;
  };
  // O guindaste já aparece na linha do lugar: a mensagem não repete.
  const plain=i=>{
    const own=i.r.equipment+' · ',text=i.r.equipment&&i.message.startsWith(own)?i.message.slice(own.length):i.message;
    return text.charAt(0).toUpperCase()+text.slice(1);
  };
  // Só apresentação: a regra, o nível e a mensagem continuam vindo da análise.
  // [título, orientação]; sem orientação, a própria mensagem explica o que fazer.
  const guides={
    'missing-time':i=>[i.code+' sem tempo preenchido','Informe o tempo correspondente à paralisação.'],
    'missing-phrase':i=>[i.code+' sem frase'],'invalid':i=>[i.code+' com valor inválido','Corrija o valor lançado na hora.'],
    'duration':i=>[i.code+' acima de 60 minutos'],'zero':i=>[i.code+' com tempo zerado'],'manual':i=>[i.code+' muito acima do normal'],
    'quantity':i=>['Quantidade divergente em '+i.field],'interval':i=>['Intervalos de '+i.code+' não fecham'],'detail':i=>[i.code+' sem detalhe do motivo'],
    'unfinished':i=>['Frase incompleta em '+i.code],'duplicate':i=>['Frase repetida em '+i.code],
    'not-requested':['Lançamento em período não requisitado'],'driver':['Quem operou?'],'cntr':['FIRST / LAST CNTR'],'cntr-berth':['FIRST / LAST CNTR fora da atracação'],'outside-vos':['Fora da planilha'],'unread':['Campo ilegível na planilha'],'ship-name':['Qual é o navio?'],'start-guess':['Confira a data do 1º período'],'change':['Troca de guindaste incompleta'],'blank':['Hora em branco'],'ship-times':['Horários do navio fora de ordem'],
    'saved':['Cálculo salvo com outro equipamento'],'equipment':['Lançamento sem guindaste'],'sum':['Paralisações passam de 60 minutos'],
    'idle-crane':['Guindaste sem movimento'],'stopped':['Movimentos em hora parada'],'future':['Lançamento em horário futuro'],
    'outside':['Fora do período do terno'],'casaria':['Passagem de casaria com MHC'],'code':['Sigla não cadastrada'],
    'hatch-info':['Tampa sem ação, quantidade ou bay'],'route':['Translado sem origem ou destino'],'same-bay':['Translado para a mesma bay'],
    'heavy':['Excesso incompleto'],'heavy-total':['Excesso maior que os movimentos'],
    'gear':['Gearbox sem ação ou quantidade'],
    'gear-bay':['Gearbox sem bay','Informe a bay de onde a gearbox desceu.'],'gear-missing':['Gearbox incompleta'],'gear-stock':i=>{const n=i.stock.moved-i.stock.available;return [(n===1?'Falta 1 gearbox':'Faltam '+n+' gearboxes')+' em terra','para este embarque'];},'gear-end':['Gearbox ainda em terra'],
    'dds':['Passagem de serviço sem DDS','Inclua o DDS na frase de passagem de serviço.'],'unlash':['Despeação sem bay','Informe a bay da despeação.'],
    'yard':['WCH incompleto'],'yard-load':['Carga menor que o previsto no WCH'],'overlap':['Intervalos sobrepostos'],
    'n4-crane':['Equipamento diferente do N4'],'n4-count':['Quantidade diferente do N4'],'n4-hold':['Porão sem abertura registrada'],'n4-wrong-crane':['N4 no guindaste errado'],
    'bay-map':['Bay fora da lista do navio'],'bay-share':['Bay com mais de um guindaste'],'productivity':['Produção acima da referência'],
    'shortage':({stock:s})=>{const n=s.moved-s.available;return ['Bay '+s.bay+': fechou '+s.moved+', '+(!s.available?'nenhuma aberta':s.opened===s.available?'abriu '+s.available:'só havia '+s.available+(s.available===1?' aberta':' abertas'))+'.',n===1?'Falta 1 abertura':'Faltam '+n+' aberturas'];},'open-end':({stock:s,close:c})=>['Bay '+s.bay+': '+plural(s.open,'tampa','tampas')+' sem fechar',c?'Provável: '+Per.label(c.hours[0].time):'Falta lançar o fechamento'],
    'crane-share':['Equipamento duplicado'],'continuity':['Sequência de translados inconsistente'],'missing-move':i=>['Faltou o translado?',plain(i).replace(/ (?:Possível translado sem CMO|Faltou lançar o translado\?)\.?$/,'').replace(/\.$/,'')],
    'weather':['Clima em parte dos ternos'],'shared-line':['Ocorrência repetida entre ternos'],'before-first':['Registro antes do primeiro contêiner'],
    'missing-hsc':['Sem passagem de serviço'],'repeat-hsc':['Passagem de serviço repetida'],'hsc-position':['Passagem de serviço na hora errada'],'hsc-no-move':['Passagem de serviço sem movimento'],
    'too-many':i=>[i.code+' acima de 70 na hora'],'cbr-out':['Guindaste quebrou e não voltou'],
    'ship-data':i=>['Dados do navio em branco','Falta preencher '+i.message.split(' · ')[1]+'.'],'ship-total':['Total diferente do previsto'],'ship-moves':['First / Last Move diferente dos ternos'],
    'shift-cut':['SAIU ou ENTROU na virada do turno'],'late-move':['Lançamento que vai no terno novo'],
    'work-empty':['Hora ativa sem registro'],'gap':['Hora vazia entre registros'],'repeat':['Hora idêntica à anterior'],'drop':['Queda de produção sem ocorrência'],
    'stop-moves':i=>[i.code+' com contêiner no meio'],'driver-pace':['Ritmo menor depois da troca de operador']
  };
  function guide(issue){
    const g=guides[issue.rule],[title,text]=typeof g==='function'?g(issue):g||[issue.message];
    return {title,text:text||(title===issue.message?'':plain(issue))};
  }
  let selectedId='',debounce,returning=null;
  const shipById=id=>Fro.fleet().find(s=>s.id===id);
  const dialog=tag('dialog','av-dialog');dialog.id='av-dialog';dialog.setAttribute('aria-labelledby','av-dialog-title');document.body.append(dialog);
  function openForm(title,context,submitText,build){
    const form=tag('form'),head=tag('div','av-form-head'),body=tag('div','av-form-body');
    const heading=tag('h2','',title);heading.id='av-dialog-title';
    const close=button('×','av-close',()=>dialog.close());close.setAttribute('aria-label','Fechar');
    head.append(split(heading,close),tag('small','',context));
    const error=tag('span','av-error');error.setAttribute('role','alert');
    const submit=tag('button','av-primary',submitText);submit.type='submit';
    const actions=tag('div','av-actions');actions.append(error,button('Cancelar','',()=>dialog.close()),submit);
    form.append(head,body,actions);dialog.replaceChildren(form);
    const apply=build(body);
    form.onsubmit=event=>{
      event.preventDefault();
      try{
        const {id,next}=apply();
        if(!Fro.save(id,next))throw Error('Não foi possível salvar neste navegador.');
        dialog.close();
        window.dispatchEvent(new Event('vos-analysis-settings'));
        refresh();
      }catch(e){error.textContent=e.message;}
    };
    dialog.showModal();body.scrollTop=0;
  }
  function listBays(raw){
    if(!raw.trim())return [];
    const list=raw.trim().split(/[,\s;]+/);
    if(list.some(n=>!/^\d{1,3}$/.test(n)))throw Error('Use bays de até 3 dígitos, separadas por vírgula.');
    return [...new Set(list.map(n=>String(Number(n))))];
  }
  function positionInputs(grid,p,active){
    const fields={};
    for(const name of Val.equipmentOptions.filter(Boolean)){
      const el=input(p.positions?.[name]??'','Bay');
      el.inputMode='numeric';el.maxLength=3;el.dataset.initialBay=name;
      const label=field(eq(name),el);
      if(name===active)label.classList.add('av-current-crane');
      fields[name]=el;grid.append(label);
    }
    return ()=>{
      const positions={};
      for(const [name,el] of Object.entries(fields)){
        const value=el.value.trim();
        if(!value)continue;
        if(!/^\d{1,3}$/.test(value)){
          el.focus();throw Error('Confira a bay de '+eq(name)+'.');
        }
        positions[name]=String(+value);
      }
      return positions;
    };
  }
  engine.openInitialBays=(ship,active)=>{
    const p=Fro.prefs(ship.id);
    openForm('Bay inicial por equipamento',ship.name,'Salvar posições',body=>{
      body.append(tag('div','av-start-info','Informe onde cada guindaste começou neste navio, antes do primeiro movimento. Deixe em branco se não souber.'));
      const grid=tag('div','av-form-grid');grid.style.setProperty('--columns',5);
      const readPositions=positionInputs(grid,p,active);
      body.append(grid,tag('small','','A posição inicial vale para todos os ternos e períodos deste navio. Não gera translado, tempo nem lançamento no Excel.'));
      return ()=>{
        const latest=Fro.prefs(ship.id);
        if(JSON.stringify(latest.positions)!==JSON.stringify(p.positions))throw Error('As posições foram alteradas em outra aba. Feche e abra novamente.');
        return {id:ship.id,next:{...latest,positions:readPositions()}};
      };
    });
    (dialog.querySelector('.av-current-crane input')||dialog.querySelector('[data-initial-bay]')).select();
  };
  function settings(ship){
    const p=Fro.prefs(ship.id),period=Per.shiftKey(schedule()),hours=hourLabels();
    openForm('Critérios da análise',ship.name+' · '+Per.dateLabel(Per.stamp({...schedule(),hour:0}))+' · '+hours[0][1]+' a '+hours[5][1],'Salvar critérios',body=>{
      const grid=(n=2)=>{const box=tag('div','av-form-grid');box.style.setProperty('--columns',n);body.append(box);return box;};
      body.append(heading('Período de trabalho','Somente neste período. Deixe em automático para conferir apenas lacunas entre registros.'));
      const windows=[];
      for(const g of new Set(engine.analyze(ship,schedule()).current.map(r=>r.gang))){
        const saved=p.windows?.[period]?.[g],choices=[['','Automático'],...hours];
        const start=select(choices,saved?.start??''),end=select(choices,saved?.end??'');
        grid().append(field(gang(g)+' · Primeira hora',start),field('Última hora · '+gang(g),end));
        windows.push({g,start,end});
      }
      body.append(heading('Saldo inicial do navio','Antes do primeiro registro de todos os ternos, inclusive nos períodos anteriores.'));
      const initial=input(Object.entries(p.initial||{}).map(([bay,n])=>bay+'='+n).join(', '),'18=2, 24=1');
      const allowed=input(p.allowed?.join(', '),'12, 14, 18, 24');
      grid().append(field('Tampas abertas · bay=quantidade',initial),field('Bays válidas do navio (opcional)',allowed));
      const initialGear=input(p.gear||'','0','number');
      grid().append(field('Gearboxes em terra',initialGear));
      const flags={};
      function check(key,text,checked){
        const el=input('','','checkbox');el.checked=!!checked;const line=tag('label','av-check');line.append(el,tag('span','',text));body.append(line);flags[key]=el;
      }
      check('historyComplete','Saldo inicial e histórico de tampas completos',p.historyComplete);
      body.append(heading('Bay inicial por equipamento','Deixe em branco se a posição inicial for desconhecida.'));
      const readPositions=positionInputs(grid(5),p);
      body.append(heading('Produtividade e ocorrências','Critérios para este navio. Limites em branco desativam o alerta de alta produção.'));
      const maxSTS=input(p.max?.STS||'','Opcional','number'),maxMHC=input(p.max?.MHC||'','Opcional','number');
      grid().append(field('STS · movimentos por hora',maxSTS),field('MHC · movimentos por hora',maxMHC));
      check('requireHsc','Conferir passagem de serviço no início de cada terno',p.requireHsc);
      check('details','Avisar quando uma parada só tiver a frase padrão',p.details);
      check('commonWeather','Conferir parada climática comum a todos os ternos',p.commonWeather);
      body.append(heading('Descontos para produtividade líquida','Selecione os tempos a descontar. Sem seleção, mostramos apenas a produtividade bruta.'));
      const discounts=grid(2),discount={};
      for(const code of timeCodes){
        const el=input('','','checkbox');el.checked=p.discount?.includes(code)||false;
        const lab=tag('label','av-check');lab.append(el,tag('span','',desc(code)));discounts.append(lab);discount[code]=el;
      }
      return ()=>{
        const next={...p,windows:{...p.windows},initial:{},positions:{},gear:+initialGear.value,
          max:{STS:+maxSTS.value,MHC:+maxMHC.value},allowed:listBays(allowed.value),discount:timeCodes.filter(k=>discount[k].checked)};
        for(const [key,el] of Object.entries(flags))next[key]=el.checked;
        next.windows[period]={};
        for(const {g,start,end} of windows){
          if(!start.value&&!end.value)continue;
          if(!start.value||!end.value||+start.value>+end.value)throw Error('Confira os horários do '+gang(g)+'.');
          next.windows[period][g]={start:+start.value,end:+end.value};
        }
        for(const item of initial.value.split(/[,;]/).filter(s=>s.trim())){
          const m=/^\s*(\d{1,3})\s*=\s*(\d{1,3})\s*$/.exec(item);
          if(!m||Object.hasOwn(next.initial,+m[1]))throw Error('Informe cada bay uma vez. Exemplo 18=2, 24=1.');
          next.initial[+m[1]]=+m[2];
        }
        next.positions=readPositions();
        return {id:ship.id,next};
      };
    });
  }
  const back=button('← Voltar a Conferir VOS','av-quiet',()=>{
    if(returning&&Per.shiftKey(returning)!==Per.shiftKey(schedule()))
      records.switchHour(returning.date,returning.shift,returning.hour);
    window.vosEstado.showView('analysis');window.scrollTo({top:0});
  });
  back.hidden=true;
  $('hourly-save').before(back);back.id='av-back';
  function openRow(ship,r,issue){returning=schedule();goTo(ship,r,issue);}
  function goTo(ship,r,issue){
    records.open(ship,r,issue?.field,issue?.code);
    // FIRST e LAST CNTR ficam acima da grade, não na linha da hora.
    if(['cntr','cntr-berth'].includes(issue?.rule)){if(/^(Falta o )?LAST/.test(issue.message))window.gangHours.showLast();else window.gangHours.bar.querySelector('input[type=datetime-local]')?.focus();}
  }
  // Conferir VOS: o que falta em cima, Baixar VOS, e o resto recolhido.
  const opened=new Set();
  document.addEventListener('click',e=>{const menu=page.querySelector('.av-mais[open]');if(menu&&!menu.contains(e.target))menu.open=false;});
  function fold(key,cls,title,...items){
    const box=tag('details','av-card av-fold '+cls);box.open=opened.has(key);
    box.addEventListener('toggle',()=>{box.open?opened.add(key):opened.delete(key);});
    box.append(tag('summary','',title),...items);return box;
  }
  // Critérios do navio com estes itens conferidos, ou de volta à lista se já estavam.
  function marked(options,items){
    const checked={...options.checked};
    for(const item of items){if(items[0].checked)delete checked[item.id];else checked[item.id]=true;}
    return {...options,checked};
  }
  // Grava na planilha do navio. Sem planilha, gera uma.
  async function deliver(ship){
    if(window.vosEstado.context()?.id!==ship.id){window.vosEstado.resumeShip(ship);picker.value=ship.id;window.vosEstado.showView('analysis');}
    await window.vosLink.save(ship.id);
    if(!page.hidden)refresh();
  }
  function render(ship,all){
    // Horas com operador neste navio: lidas uma vez por desenho, não uma vez por pergunta.
    let operatedRows;
    const edited=new Set();
    const operated=()=>operatedRows??=Reg.records(ship).filter(r=>r.driver);
    const {todo,notes,checked,options}=all,lists=engine.sort(all),gaps=gapsOf(ship),missing=lists.excel.length+lists.look.length+gaps.length,kept=lists.kept.length;
    // Montado antes de limpar a tela: medir com a página vazia faria a rolagem voltar ao topo.
    const story=window.vosHistoria?.card(ship,{last:all.last,todo,open:(r,issue)=>openRow(ship,r,issue)});
    page.replaceChildren();
    const message=tag('div','av-message');message.setAttribute('role','status');
    const saveReview=next=>{
      if(!Fro.save(ship.id,next)){message.textContent='Não foi possível salvar a conferência.';return;}
      refresh();
    };
    const hero=tag('div','av-hero'),title=tag('div','av-title'),file=tag('small','av-file');
    // O nome do navio e o berço já estão na linha de cima.
    title.append(tag('h1','','Conferir VOS'),
      tag('small','',[all.hours?plural(all.hours,'hora lançada','horas lançadas')+' até '+Per.dateLabel(all.until).slice(0,5)+' · '+Per.label(all.until):''].filter(Boolean).join(' · ')),file);
    const get=button('Baixar VOS','av-primary av-export',()=>deliver(ship));get.title='Ctrl+S';get.disabled=!all.hours;
    const show=link=>{
      get.textContent=link?.direct?'Salvar no Excel':'Baixar VOS';
      file.textContent=link?link.name+' · '+link.status:'';file.hidden=!link;
    };
    show(window.vosLink?.peek(ship.id));
    window.vosLink?.describe(ship.id).then(link=>{if(get.isConnected)show(link);}).catch(()=>{});
    const more=tag('details','pa-more av-mais'),menu=tag('div');
    more.append(tag('summary','','Mais'),menu);
    menu.append(button('Trocar planilha','',()=>window.vosLink.manage(ship.id)),
      button('Baixar uma cópia','',()=>window.vosLink.copy(ship.id)),
      button('Critérios','av-criteria',()=>settings(ship)));
    menu.addEventListener('click',()=>{more.open=false;});
    closeOnEscape(more);
    const actions=tag('div','av-actions');
    // Uma varredura para o navio inteiro, em todos os períodos.
    if(todo.length&&window.vosIa)actions.append(window.vosIa.varredura(ship));
    actions.append(get,more);
    const tone=!all.hours?'empty':lists.excel.length?'error':missing||kept?'warn':'ok';
    const state=tag('div','av-state');state.dataset.tone=tone;
    state.append(icon(tone==='empty'?'list':tone),tag('span','',!all.hours?'Ainda sem lançamentos':
      missing?(missing===1?'Falta 1 coisa':'Faltam '+missing+' coisas'):kept?'A planilha ainda marca '+plural(kept,'erro','erros')+'. Dá para baixar assim mesmo.':all.over?'Tudo certo. Pode baixar o VOS.':'Nada pendente até agora.'));
    // Uma conta só: o total daqui é a soma dos dois grupos de O que falta, e é o mesmo número do menu.
    if(missing)state.querySelector(':scope>span:last-of-type').append(tag('small','',' '+[lists.excel.length&&plural(lists.excel.length,'erro','erros')+' do Excel',missing-lists.excel.length&&(missing-lists.excel.length)+' para investigar'].filter(Boolean).join(' · ')));
    hero.append(icon('audit'),title,actions,state);
    page.append(hero,message);
    if(all.hours)page.append(ready(engine.verdict(all),lists.look.length>0));

    const cards=(groups,where)=>{for(const items of groups)where.append(card(items));return where;},lines=(list,where)=>cards(engine.groups(list),where);
    const columns=tag('div','av-colunas');
    if(missing||kept){
      const panel=tag('section','av-card av-pending');
      panel.append(heading('O que falta','Todos os ternos e períodos'));
      const section=(kind,title,note,...nodes)=>{const box=tag('section','av-grupo');box.dataset.grupo=kind;box.append(heading(title,note),...nodes);panel.append(box);};
      if(lists.excel.length||kept){
        const list=cards(lists.excel,tag('div','av-list'));
        section('excel','Erros do Excel · '+lists.excel.length,'Precisam de correção para aprovar o arquivo.',list,
          ...(kept?[tag('p','av-mantido',(kept===1?'1 item marcado':kept+' itens marcados')+' como certo aqui, mas a planilha ainda aponta. Está em Já conferidos.')]:[]));
      }
      if(lists.look.length||gaps.length)section('investigar','Investigar · '+(lists.look.length+gaps.length),'Precisam de confirmação. Podem estar certos.',cards(lists.look,tag('div','av-list')),...(gaps.length?[gapList(gaps)]:[]));
      columns.append(panel);
    }else if(all.hours)columns.append(tag('section','av-card av-pending av-limpo',all.over?'Nenhum erro do Excel e nada para investigar.':'Nada para revisar no que já foi lançado.'));
    if(all.hours){columns.append(sidebar(ship));page.append(columns);}
    // Correções de guindaste feitas no N4: mostra a última e permite desfazer.
    const n4Fixes=window.vosN4Fix?.fixes(ship.id)||[];
    if(n4Fixes.length){
      const last=n4Fixes.at(-1),note=tag('div','av-n4fix');
      note.append(tag('span','','N4 corrigido · '+last.ids.length+(last.ids.length>1?' movimentos':' movimento')+(last.bay?' da bay '+last.bay:'')+' passaram para '+equipment(last.toEq)+(n4Fixes.length>1?' · '+n4Fixes.length+' correções neste navio':'')),
        button('Desfazer','av-dismiss',()=>{try{window.vosN4Fix.undo(ship.id);refresh();}catch(e){alert(e.message);}}));
      page.append(note);
    }
    if(story){
      page.append(story);
      if(missing)state.append(button('Ver o que rolou ↓','av-jump',()=>story.scrollIntoView({behavior:'smooth',block:'start'})));
    }
    if(notes.length||all.vessel.length){
      const list=lines(notes,tag('div','av-list'));
      for(const text of all.vessel){
        const line=tag('div','av-inherited-row av-vessel');
        line.append(tag('small','','Navio'),tag('span','',text),button('Abrir resumo →','av-open',()=>openSummary(ship)));list.append(line);
      }
      page.append(fold('notes','av-notes','Informações · '+(lists.info.length+all.vessel.length),tag('small','','Ajudam na análise, sem obrigação. Não deixam o VOS errado.'),list));
    }
    function priorEditor(r,place){
      const field=tag('textarea','av-prior-edit');
      field.value=r.text;
      field.rows=Math.min(5,r.text.trim().split('\n').length);
      field.required=true;field.dataset.slot=r.key;
      field.setAttribute('aria-label','Lançamento de '+place.textContent);
      field.title='Enter salva e avança · Shift+Enter quebra a linha · Esc cancela';
      field.onkeydown=e=>{
        if(e.isComposing)return;
        if(e.key==='Escape'){
          e.stopPropagation();e.preventDefault();
          field.value=r.text;field.blur();return;
        }
        if(e.key!=='Enter'||e.shiftKey)return;
        e.stopPropagation();e.preventDefault();
        const fields=[...page.querySelectorAll('.av-prior-edit')],index=fields.indexOf(field);
        const nextKeys=fields.slice(index+1).map(n=>n.dataset.slot);
        const value=field.value.trim();
        if(!value){Est.notify('Para excluir o lançamento, abra a hora na grade.');return;}
        if(field.value!==r.text){
          try{
            const plan=window.vosAssistant.snapshot(),data=plan.data;
            if(Oco.separateOccurrences(data.texts[r.key]||'')!==r.text)throw Error('O lançamento mudou. Reabra a conferência antes de editar.');
            data.bases[r.key]??={equipment:r.row.equipment,rates:excel.configuredRates()};
            data.texts[r.key]=records.groupSameCodes(value);
            window.vosAssistant.commit(plan);
          }catch(err){Est.notify(err.message);return;}
          refresh();
        }
        const available=[...page.querySelectorAll('.av-prior-edit')];
        const next=nextKeys.map(k=>available.find(n=>n.dataset.slot===k)).find(Boolean);
        const target=next||page.querySelector('.av-pending .av-open')||picker;
        target.focus({preventScroll:true});
        target.scrollIntoView?.({block:'nearest'});
        if(next)next.setSelectionRange(0,0);
        Est.notify(field.value===r.text?'Hora conferida':'Lançamento salvo · Conferência atualizada');
      };
      return field;
    }
    if(checked.length)page.append(fold('checked','av-checked','Já conferidos · '+engine.groups(checked).length,lines(checked,tag('div','av-list'))));
    // Com a planilha vinculada quem grava é o Baixar VOS: colar bloco a bloco não se aplica.
    if(all.last&&!window.vosLink?.peek(ship.id))page.append(fold('final','av-manual','Colagem manual no Excel',manual(ship,all,saveReview)));

    function card(items){
      const issue=items[0],many=items.length>1,r=issue.r,{title,text}=guide(issue),tone=issue.checked?'ok':issue.level,ofShip=window.vosNavio.summaryRules.includes(issue.rule);
      const line=tag('article','av-item av-'+tone+(many?' av-group':''));line.dataset.rule=issue.rule;
      const copy=tag('div','av-copy'),info=tag('div','av-location'),crews=new Set(items.map(i=>i.r.gang));
      const place=ofShip?'Navio':many?(crews.size===1?gang(r.gang)+' · ':'')+plural(items.length,'hora','horas'):
        gang(r.gang)+' · '+Per.dateLabel(r.time).slice(0,5)+' · '+Per.label(r.time)+(r.equipment?' · '+eq(r.equipment):'');
      info.append(icon(tone),tag('span','',place));if(!ofShip&&items.every(i=>i.before))info.append(tag('small','av-origem','veio da planilha'));copy.append(info,tag('h5','',title));
      const ask={'ship-name':askName,'start-guess':askStart}[issue.rule];
      if(ask){copy.append(tag('p','',text),ask());line.append(copy);return line;}
      if(issue.rule==='driver'&&!issue.checked){copy.append(askDriver(items));line.append(copy);return line;}
      if(text)copy.append(tag('p','',text));
      // Frase que veio da planilha: dá para corrigir aqui mesmo, uma vez por hora.
      if(issue.before&&!issue.checked&&!many&&!ofShip&&r.text?.trim()&&!edited.has(r.key)){edited.add(r.key);copy.append(priorEditor(r,info));}
      if(many){
        const hours=tag('div','av-hours');
        for(const item of items){
          const chip=button(item.r.gang+'° · '+Per.dateLabel(item.r.time).slice(0,5)+' '+Per.label(item.r.time),'av-hour',()=>openRow(ship,item.r,item));
          chip.title=keyName(item.r)+' · '+eq(item.r.equipment);hours.append(chip);
        }
        copy.append(hours);
      }else if(issue.clues?.length||issue.hint){
        // Onde procurar a abertura que falta: cada pista abre a hora indicada.
        const trace=tag('details','av-trace'),summary=tag('summary');
        summary.append(icon('trace'),tag('span','','Onde procurar'));trace.append(summary);
        const steps=tag('ol','av-clues');
        for(const clue of issue.clues||[]){
          const step=tag('li'),chip=button('','av-clue',()=>openRow(ship,clue.r,issue));
          chip.append(tag('b','',gang(clue.r.gang)+' · '+Per.dateLabel(clue.r.time).slice(0,5)+' · '+Per.label(clue.r.time)),tag('span','',clue.text));
          chip.title=keyName(clue.r)+' · '+eq(clue.r.equipment);step.append(chip);steps.append(step);
        }
        if(steps.children.length)trace.append(steps);
        if(issue.hint){
          const hint=tag('div','av-hint');
          hint.append(tag('small','av-clue-hint',issue.hint),button('Informar saldo inicial','av-dismiss',()=>{settings(ship);dialog.querySelector('input[placeholder="18=2, 24=1"]')?.focus();}));
          trace.append(hint);
        }
        copy.append(trace);
      }
      const buttons=tag('div','av-actions');
      if(issue.level==='warn')buttons.append(button(issue.checked?'Voltar para a lista':'Está certo assim','av-dismiss',()=>saveReview(marked(options,items))));
      if(!many&&issue.fix&&window.vosN4Fix)buttons.append(button('Passar para '+issue.fix.label,'av-fix',()=>{
        try{window.vosN4Fix.move(issue.fix);refresh();}catch(e){alert(e.message);}
      }));
      buttons.append(button(ofShip?'Abrir resumo →':'Abrir →','av-open',()=>ofShip?openSummary(ship):openRow(ship,r,issue)));
      const side=tag('div','av-side');side.append(buttons);line.append(copy,side);return line;
    }
    // Planilha que veio sem nome ou sem data: responde aqui mesmo.
    function askName(){
      const form=tag('form','av-ask'),name=input('','Nome do navio'),save=tag('button','av-primary','Salvar');
      name.required=true;name.maxLength=100;name.setAttribute('list','ship-suggestions');name.setAttribute('aria-label','Nome do navio');save.type='submit';
      form.append(name,save);
      form.onsubmit=e=>{e.preventDefault();if(name.value.trim()&&window.vosEstado.updateShip(ship.id,{name:name.value.trim().toUpperCase()}))refresh();};
      return form;
    }
    function askStart(){
      const {guess,start}=ship.vos,form=tag('form','av-ask'),date=input(new Date(start).toISOString().slice(0,10),'','date'),save=tag('button','av-primary','Mudar data');
      const shift=select([[7,'07–13'],[13,'13–19'],[19,'19–01'],[1,'01–07']],String(new Date(start).getUTCHours()));
      date.required=true;date.setAttribute('aria-label','Data do 1º período');shift.setAttribute('aria-label','Horário do 1º período');shift.hidden=guess.shift;save.type='submit';
      form.append(date,shift,save,button('Está certa','av-dismiss',()=>{window.vosEstado.updateShip(ship.id,{vos:{...ship.vos,guess:undefined}});refresh();}));
      form.onsubmit=e=>{
        e.preventDefault();
        const to=Per.stamp({date:date.value,shift:+shift.value,hour:0});
        if(to===start)return window.vosEstado.updateShip(ship.id,{vos:{...ship.vos,guess:undefined}})&&refresh();
        try{window.vosPeriodMove.shift(ship.id,to);window.vosLink?.redate(ship.id,to);refresh();}catch(error){message.textContent=error.message;}
      };
      return form;
    }
    // Operador: uma pergunta por terno e escala, respondida aqui mesmo.
    function askDriver(items){
      const form=tag('form','av-ask'),name=input('','Nome do operador'),save=tag('button','av-primary','Preencher');
      const first=items[0].r,hours=items.map(i=>Per.label(i.r.time)),chosen=new Set(items);
      name.required=true;name.maxLength=64;name.autocomplete='off';name.spellcheck=false;save.type='submit';
      name.setAttribute('aria-label','Operador do '+gang(items[0].r.gang)+' · '+hours.join(', '));
      // Mais de um operador: desmarca as horas do outro, que continuam na pergunta.
      const strip=tag('div','av-hours');strip.append(tag('small','',Per.dateLabel(first.time).slice(0,5)));
      const count=()=>{save.disabled=!chosen.size;save.textContent=items.length>1?'Preencher '+chosen.size+(chosen.size===1?' hora':' horas'):'Preencher';};
      items.forEach((item,i)=>{
        if(items.length===1)return strip.append(tag('span','',hours[i]));
        const chip=button(hours[i],'av-hour',()=>{chosen.has(item)?chosen.delete(item):chosen.add(item);chip.setAttribute('aria-pressed',String(chosen.has(item)));count();});
        chip.setAttribute('aria-pressed','true');strip.append(chip);
      });
      if(items.length>1)strip.append(tag('small','','Foi mais de um? Desmarque as horas do outro.'));
      count();form.append(strip);
      // Quem já operou neste navio, começando pelo mesmo terno e pela hora mais próxima.
      const near=[...operated()].sort((a,b)=>(a.gang!==first.gang)-(b.gang!==first.gang)||Math.abs(a.time-first.time)-Math.abs(b.time-first.time));
      const plain=v=>semAcento(v).toLowerCase(),known=[...new Set(near.map(r=>r.driver))];
      const people=[...new Map([...known,...window.gangHours.drivers].map(n=>[plain(n),n])).values()];
      const quick=tag('div','av-names');form.append(quick);
      const offer=list=>{
        quick.hidden=!list.length;
        quick.replaceChildren(...list.map(n=>{const b=button(n,'av-name',()=>{name.value=n;fill();});b.title='Preencher com '+n;return b;}));
      };
      offer(known.slice(0,3));
      // Ao digitar, completa com o cadastro (com ou sem acento) e mostra os nomes parecidos.
      name.oninput=e=>{
        const typed=name.value,text=plain(typed.trimStart());
        if(!text)return offer(known.slice(0,3));
        const starts=people.filter(n=>plain(n).startsWith(text)),others=people.filter(n=>!starts.includes(n)&&plain(n).includes(' '+text));
        offer([...starts,...others].slice(0,5));
        if(!starts.length||e.isComposing||/^delete/.test(e.inputType||'')||name.selectionStart!==typed.length)return;
        name.value=starts[0];name.setSelectionRange(text.length,starts[0].length);
      };
      form.append(name,save,button('Abrir →','av-open av-quiet-open',()=>openRow(ship,first,items[0])));
      form.onsubmit=e=>{e.preventDefault();fill();};
      function fill(){
        if(!name.value.trim()||!chosen.size)return;
        window.vosUndo?.flush();
        for(const {r} of chosen)window.gangHours.setDriver({id:r.id,gang:r.gang,date:r.date,shift:r.shift,hour:r.hour},name.value);
        refresh();
      }
      return form;
    }
  }
  // Pronto para o servidor? O mesmo critério da aba VERIFICAÇÃO, só para leitura: não impede de baixar.
  function ready({state,kept},look){
    const [title,text]={
      open:['Em operação','A resposta sai quando o navio encerrar, com LAST CNTR em todos os ternos.'],
      error:['Reprovado','A planilha bloqueia o PDF e o arquivamento enquanto houver erro. Dá para baixar e corrigir aos poucos.'],
      warn:['Aprovado com avisos','Nenhum erro. Antes de enviar, olhe '+(look?'Investigar e ':'')+'Informações.'],
      ok:['Aprovado','Nada a corrigir.']
    }[state];
    const box=tag('section','av-card av-ready'),copy=tag('div','av-ready-copy');
    box.dataset.state=state;box.setAttribute('aria-label','Pronto para o servidor?');
    copy.append(tag('small','','Pronto para o servidor?'),tag('strong','',title),
      tag('span','',text+(kept?' '+(kept===1?'1 erro':kept+' erros')+' você marcou como certo, mas o Excel ainda aponta.':'')));
    box.append(icon({open:'list'}[state]||state),copy);return box;
  }
  // Intervalos longos do N4 ainda sem explicação: uma linha por terno e período, para não virar uma lista sem fim.
  function gapsOf(ship){
    const map=new Map();
    for(const g of window.vosMovimentos?.pending(ship)||[]){const k=g.period;if(!map.has(k))map.set(k,[]);map.get(k).push(g);}
    return [...map.values()];
  }
  const gapHour=g=>clock(g.a)+' – '+clock(g.b)+' · '+g.view.rest+' min';
  function gapPlace(items){
    const [date,shift,crew]=JSON.parse(items[0].period);
    return gang(crew)+' · '+date.split('-').reverse().slice(0,2).join('/')+' · período das '+String(shift).padStart(2,'0')+'h';
  }
  function gapList(groups){
    const list=tag('div','av-list');
    for(const items of groups){
      const line=tag('article','av-item av-warn');line.dataset.rule='n4-gap';
      const copy=tag('div','av-copy'),info=tag('div','av-location'),hours=tag('div','av-hours');
      info.append(icon('warn'),tag('span','',gapPlace(items)));
      for(const g of items){const chip=button(gapHour(g),'av-hour',()=>window.vosMovimentos.review(g,()=>refresh()));chip.title=g.route+' · Revisar na janela da hora';hours.append(chip);}
      copy.append(info,tag('h5','',items.length===1?'Tempo sem baixa no N4':items.length+' intervalos sem baixa no N4'),tag('p','','O N4 mostra a pausa, não o motivo. Vincule a ocorrência ou marque que conferiu.'),hours);
      line.append(copy);list.append(line);
    }
    return list;
  }
  // Coluna da direita: o navio por terno, os dois ternos parados juntos e a passagem de turno.
  function sidebar(ship){
    const side=tag('aside','av-lado'),card=tag('section','av-card av-analise'),crews=new Map();
    side.setAttribute('aria-label','Análise do navio');card.append(tag('h2','','Análise do navio'));
    for(const r of Reg.records(ship)){
      if(!Nav.requested(r,true,ship))continue;
      const c=crews.get(r.gang)||{load:0,disch:0,last:r};crews.set(r.gang,c);c.last=r;
      c.load+=(r.row.values.LOAD||0)+(r.mph.load2||0);c.disch+=(r.row.values.DISCH||0)+(r.mph.disch2||0);
    }
    const row=(title,text,name,run,hint)=>{
      const line=tag('div','av-analise-linha'),copy=tag('div'),b=button(name,'av-quiet',run);
      copy.append(tag('strong','',title),tag('span','',text));if(hint)b.title=hint;line.append(copy,b);card.append(line);return line;
    };
    for(const [crew,c] of [...crews].sort((a,b)=>a[0]-b[0])){
      const crane=c.last.mph.second||c.last.row.equipment;
      row(gang(crew)+(crane?' · '+equipment(crane):''),[plural(c.load+c.disch,'contêiner','contêineres'),plural(c.load,'carga','cargas'),plural(c.disch,'descarga','descargas')].join(' · '),'Abrir hora',()=>openRow(ship,c.last),'Abrir '+Per.label(c.last.time)+' de '+Per.dateLabel(c.last.time))
        .style.setProperty('--cor','var(--terno-'+crew+')');
    }
    for(const t of (window.vosMovimentos?.together(ship)||[]).slice(0,3))
      row('Mesmo horário, dois ternos',clock(t.a)+' – '+clock(t.b)+' · '+t.gangs.map(n=>n+'º').join(' e ')+' terno sem baixa por '+t.both+' min','Comparar',()=>window.vosMovimentos.review(t.g,()=>refresh()),'Ver o que cada terno fez nesse horário').classList.add('av-juntos');
    if(crews.size)side.append(card);
    const pass=tag('section','av-card av-passagem');
    pass.append(tag('h2','','Passagem de turno'),tag('small','','Reúne números, pendências e anotações do rádio deste navio.'),button('Preparar passagem','av-quiet',()=>window.vosBloco.passagem(ship.id)));
    if(window.vosBloco)side.append(pass);
    return side;
  }
  // O número do menu, o título do painel e o botão Revisar falam a mesma coisa.
  const summary=(errors,look)=>[errors&&plural(errors,'erro','erros')+' do Excel',look&&look+' para investigar'].filter(Boolean).join(' · ');
  function openSummary(ship){returning=schedule();window.vosEstado.resumeShip(ship);window.vosStatement.openMain();}
  function manual(ship,all,saveReview){
    const {options}=all,mine=rows=>rows.filter(r=>!all.handover||r.time>=all.handover);
    const read=()=>engine.analyze(ship,{date:all.last.date,shift:all.last.shift,hour:0},true),model=read();
    const check=window.vosLaunch.checklist(mine(model.records)),done=options.finished===model.finalId&&!check.blocked;
    const bar=tag('div','av-final'),finish=button(done?'Reabrir conferência':'Concluir conferência','av-quiet',()=>{
      const latest=read();
      if(latest.finalId!==model.finalId||(!done&&window.vosLaunch.checklist(mine(latest.records)).blocked))return refresh();
      saveReview({...options,finished:done?null:model.finalId});
    });
    const blocked=all.todo.length?'Resolva o que falta antes de concluir.':check.storageError?'Não foi possível consultar os lançamentos.':check.blocked?'Confirme os lançamentos no Excel antes de concluir.':'As alterações nos registros reabrem a conferência.';
    finish.disabled=!done&&(check.blocked||!!all.todo.length);
    bar.append(split(heading(done?'Conferência concluída':'Colagem manual no Excel',blocked),finish));
    const progress=tag('div','av-excel-progress');
    for(const {title,part,total,pending:items} of check.groups){
      const item=tag('div','av-excel-item');
      item.append(tag('strong','',title),tag('small','',total?(total-items.length)+' de '+total+' no Excel':'Sem lançamentos'));
      if(items.length){
        const {r,label}=items[0];
        const next=button(label+' · '+gang(r.gang)+' · '+Per.dateLabel(r.time)+' · '+Per.label(r.time)+' →','av-open',()=>{
          openRow(ship,r);
          const target=document.querySelector('.xl-tracking button[data-part="'+part+'"]')||
            (part==='phrases'?$('phrase-copy'):document.querySelector('[data-copy-block="'+part+'"]'));
          target?.scrollIntoView?.({block:'center'});target?.focus({preventScroll:true});
        });
        next.dataset.pending=part;item.append(next);
      }
      progress.append(item);
    }
    bar.append(progress);return bar;
  }
  function refresh(){
    clearTimeout(debounce);
    const ctx=window.vosEstado.context(),ships=Fro.fleet();
    const ship=shipById(page.hidden?ctx?.id:selectedId)||shipById(picker.value)||ships[0];
    if(!ship){
      badge.hidden=true;
      if(!page.hidden)page.replaceChildren(heading('Conferir VOS','Cadastre um navio para conferir a operação.'),button('Ir para Navios','av-primary',()=>$('nav-ships').click()));
      return;
    }
    // O número do menu é o mesmo da tela: o que falta no navio inteiro.
    const all=engine.whole(ship),lists=engine.sort(all),gaps=gapsOf(ship),look=lists.look.length+gaps.length,total=lists.excel.length+look;
    badge.textContent=total;badge.hidden=!total;
    badge.title=ship.name+' · '+summary(lists.excel.length,look);badge.classList.toggle('tem-erro',lists.excel.length>0);
    window.dispatchEvent(new CustomEvent('vos-falta',{detail:{ship,all,lists,gaps,total}}));
    if(!page.hidden){
      picker.value=selectedId=ship.id;
      window.dispatchEvent(new CustomEvent('vos-analysis-ship',{detail:ship.id}));
      render(ship,all);
    }
  }
  window.addEventListener('vos-launch-updated',()=>{if(!page.hidden)refresh();});
  const queue=()=>{
    clearTimeout(debounce);
    debounce=setTimeout(()=>{
      if(!document.activeElement?.matches('.av-prior-edit'))refresh();
    },180);
  };
  for(const name of ['vos-progress-updated','vos-equipment-updated','vos-fleet-updated','vos-records-synced'])window.addEventListener(name,queue);
  window.addEventListener('vos-context',()=>{if(!page.hidden)refresh();});
  window.addEventListener('vos-view',event=>{
    const view=event.detail;
    back.hidden=view!=='phrases'||!returning;
    if(view==='analysis'){
      selectedId=picker.value||window.vosEstado.context()?.id;
      returning=null;
      refresh();
    }else{
      if(view==='ships')returning=null;
      if(view==='ships')picker.value=window.vosEstado.context()?.id||picker.value;
      queue();
    }
  });
  picker.addEventListener('change',()=>{
    if(page.hidden)return;
    selectedId=picker.value;refresh();
  });
  $('phrase-date').addEventListener('change',()=>{if(!page.hidden)refresh();});
  $('phrase-shifts').addEventListener('click',()=>{if(!page.hidden)refresh();});
  // A primeira análise roda antes de gang-hours.js carregar; refaz com os operadores.
  window.addEventListener('load',()=>{engine.invalidate();refresh();});
  // A mesma lista, para o painel da tela de lançamento (pendencias.js).
  window.vosFechar={guide,icon,goTo,marked,refresh,summary,gapPlace,gapHour};
  refresh();
})();
