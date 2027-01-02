(()=>{
  'use strict';
  const Est=window.vosEstado;
  const Per=window.vosPeriodo,Val=window.vosValores,Ter=window.vosTernos;
  const {el,btn,clock}=window.vosComum,{period}=window.vosAssistant,E=window.vosExcel;
  const {discount,nd,justification,calculate,remaining,gross}=window.vosProdutividade;
  const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
  // Cabeçalho: hora · leitura (MPH x meta · minutos úteis) · um único veredito.
  const panel=el('section','','mph-panel'),head=el('div','','mph-head'),status=el('strong','','mph-reading');
  const chart=el('div','','mph-chart'),adjust=btn('Ajustar hora',edit);
  const hourChip=el('span','','mph-hour'),legend=el('span','','mph-goal'),useful=el('span','','mph-minutes');
  const goals=btn('Desempenho',showGoals);goals.classList.add('mph-goals');goals.title='Desempenho e metas do navio · Ctrl+M';
  const note=el('span','','mph-verdict');
  head.append(el('b','MPH por hora'),hourChip,status,legend,useful,note); // 'Ajustar hora' removido do cabeçalho a pedido; o botão segue criado para o restante do código.
  panel.append(head,chart);
  const dialog=el('dialog','','mph-dialog'),form=el('form');
  // Indicadores e gráfico das horas, que antes ficavam sempre abertos acima da grade.
  const above=el('div','','desempenho'),strip=el('div','','period-strip');strip.append(panel);above.append(strip);
  dialog.append(above,form);
  // Ajustar a hora é uma pergunta curta: continua modal, em um quadro só dela.
  const ajuste=el('dialog','','mph-dialog mph-ajuste'),campos=el('form');ajuste.append(campos);document.body.append(dialog,ajuste);
  // Leitura curta da hora, no cartão da hora (escrever.js).
  const brief=btn('',showGoals,'hora-mph');brief.title='Ver o desempenho · Ctrl+M';
  const J=window.vosJanelas;
  let current,signature;
  let totals;
  function verdict(j){
    if(j.coverage===null)return j.label;
    const pct=Math.round(j.coverage*100);
    const shown=j.state==='partial'&&pct===100?'<100':j.state==='low'&&pct===50?'<50':pct;
    return j.label+' · '+shown+'%';
  }
  function explainRow(title,p){
    const j=justification(p),box=el('details','','mph-explanation'),line=el('summary');
    line.append(el('strong',title));
    if(!j){line.append(el('small','Sem tempo útil'));box.append(line);return box;}
    line.append(el('span',fmt.format(p.moves*60/p.minutes)+' / '+fmt.format(p.target)+' MPH'),
      el('b',verdict(j)+(j.missingMinutes?' · '+j.missingMinutes+' min a conferir':''),'mph-state '+j.state));
    const causes=nd.filter(k=>p.stops[k]>0).sort((a,b)=>p.stops[b]-p.stops[a]);
    box.append(line,el('p',j.stopped+' min de paradas não dedutíveis · MPH líquido '+(j.net==null?'—':fmt.format(j.net))));
    if(j.deficit>1e-9)box.append(el('p','Déficit de '+fmt.format(j.deficit)+' mov. · Paradas explicam '+fmt.format(Math.min(j.deficit,j.explained))+' mov. · Sem explicação '+fmt.format(Math.max(0,j.deficit-j.explained))+' mov.'));
    if(causes.length)box.append(el('small',causes.map(k=>k+' · '+Val.descriptions[k]+' ('+p.stops[k]+' min)').join('  /  ')));
    return box;
  }
  // A conta da hora aberta em quatro linhas. A diferença para a meta é matemática e o intervalo do N4 é
  // pista: só o que foi lançado aparece como paralisação.
  let conta=null;
  function account(ship){
    const p=current,box=el('section','','mph-conta'),list=el('dl'),j=justification({...p,stops:p.row.minutes}),missing=remaining(p);
    const line=(name,value,note,cls='')=>{const row=el('div','',cls),dd=el('dd');dd.append(el('b',value));if(note)dd.append(el('span',note));row.append(el('dt',name),dd);list.append(row);return dd;};
    box.append(el('h4','A conta de '+Per.label(p.time)+' · '+p.gang+'º terno · '+(window.vosComum.equipment(p.row.equipment)||'sem guindaste')),list);
    line('Realizada',fmt.format(p.value)+' MPH',fmt.format(p.moves)+' movimentos × 60 ÷ '+p.minutes+' min úteis');
    if(missing&&j)line('Diferença para a meta',(missing===1?'1 movimento':missing+' movimentos'),'Para '+p.target+' MPH. Equivale a '+(j.stopped+j.missingMinutes)+' min parados. É conta, não paralisação.');
    else line('Diferença para a meta','Meta atingida','Meta de '+p.target+' MPH');
    const slot={date:p.date,shift:p.shift,hour:p.hour,gang:p.gang},gaps=window.vosMovimentos.model(ship,slot).top.filter(g=>g.long);
    const seen=line('Intervalos no N4',gaps.length?gaps.map(g=>clock(g.a)+' – '+clock(g.b)+' ('+g.length+' min)').join(' · '):'Nenhum longo','Intervalo é pista, não paralisação.');
    const open=gaps.find(g=>g.view.state==='falta');
    if(open)seen.append(btn('Revisar',()=>openGap(open,window.vosMetas.periodOf(slot)),'mph-revisar'));
    const stops=Object.entries(p.row.minutes).filter(([k,n])=>n>0&&k!=='GUT').sort((a,b)=>b[1]-a[1]),{missingTimes,missingPhrases}=p.row;
    const left=[missingTimes.length&&'Falta tempo · '+missingTimes.join(', '),missingPhrases.length&&'Falta descrição · '+missingPhrases.join(', ')].filter(Boolean).join('. ');
    line('Paralisações lançadas',stops.length?stops.map(([k,n])=>k+' '+n+' min').join(' · '):'Nenhuma',left||(j&&missing?verdict(j):''),left?'falta':'');
    return box;
  }
  function gauges(ship){
    const grid=el('div','','mph-gauges');
    function dial(name,value,limits,hint){
      const progress=!limits,known=Number.isFinite(value),max=progress?100:limits[3];
      const ratio=known?Math.min(1,Math.max(0,value/max)):0;
      const card=el('div'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 200 100');
      svg.setAttribute('aria-hidden','true');
      function arc(color,start,end){
        const path=document.createElementNS(svg.namespaceURI,'path');
        for(const [k,v] of Object.entries({d:'M 15 96 A 85 85 0 0 1 185 96',pathLength:100,fill:'none',stroke:color,'stroke-width':25,'stroke-dasharray':'0 '+start+' '+(end-start)+' 101'}))path.setAttribute(k,v);
        svg.append(path);
      }
      if(progress){
        for(let i=0;i<100;i++)arc(i<Math.round(ratio*100)?'var(--green)':'var(--surface-4)',i,i+.74);
      }else{
        limits.forEach((v,i)=>arc(['var(--red)','var(--amber)','color-mix(in srgb,var(--green) 55%,var(--surface))','var(--green)'][i],(limits[i-1]||0)*100/max,v*100/max-.45));
        if(known){
          const needle=document.createElementNS(svg.namespaceURI,'path');
          needle.setAttribute('d','M 5 96 L 40 91 L 40 99 Z');
          needle.setAttribute('transform','rotate('+ratio*180+' 100 96)');
          needle.setAttribute('fill','var(--text)');svg.append(needle);
        }
      }
      const number=el('b',known?fmt.format(value)+(progress?'%':''):'—');
      card.append(svg,number,el('strong',name),el('small',hint));
      grid.append(card);
    }
    const {LOAD,DISCH}=ship.predicted||{},v=totals.volume;
    const planned=Number.isFinite(LOAD)&&Number.isFinite(DISCH)?LOAD+DISCH:0;
    dial('Vessel progress',planned>0?100*(v.LOAD+v.DISCH)/planned:null,null,planned>0?(v.LOAD+v.DISCH)+' de '+planned+' contêineres':'Sem previsão');
    dial('BMPH',totals.bmph,[40,60,75,85],totals.exactSpan?'MPH':'MPH estimado');
    for(const family of ['STS','MHC']){
      const p=totals[family];
      dial('GROSS '+family,p.minutes>0?p.moves*60/p.minutes:null,family==='STS'?[20,30,35,45]:[5,15,20,30],'Meta '+p.target+' MPH');
    }
    return grid;
  }
  // O intervalo abre por cima. Ao fechar, as metas continuam onde estavam.
  function openGap(g){
    window.vosMovimentos.review(g,{metas:true});
  }
  // Sem intervalo medido: leva à hora, com o cursor nas Observações. Ctrl+M volta ao mesmo período.
  function openHour(r){
    J.ceder(dialog);
    window.vosRecords.open(window.vosAssistant.ship(),r);
    document.getElementById('phrase-result').focus();
  }
  function showGoals(opened){
    const ship=window.vosAssistant.ship();if(!ship)return;
    pintarMetas(opened);
    J.abrir(dialog,{tipo:'desempenho',chave:'desempenho',unica:true,titulo:'Desempenho · '+ship.name,curto:'Desempenho',larg:980,alt:760,aoVoltar:voltar}).rotular({titulo:'Desempenho · '+ship.name,curto:'Desempenho'});
    dialog.scrollTop=0;dialog.tabIndex=-1;dialog.dataset.foco='';dialog.focus({preventScroll:true});
    if(typeof opened==='string')form.querySelector('.meta-quadro details[open]')?.scrollIntoView?.({block:'nearest'});
  }
  // Os dados mudaram com a janela aberta: refaz mantendo o que estava aberto e a rolagem.
  function refazer(){
    const ship=window.vosAssistant.ship();if(!ship||!totals)return;
    const antes=[...form.querySelectorAll('details')].map(d=>d.open);
    pintarMetas();[...form.querySelectorAll('details')].forEach((d,i)=>{if(antes[i]!=null)d.open=antes[i];});
    J.de(dialog)?.rotular({titulo:'Desempenho · '+ship.name,curto:'Desempenho'});
  }
  const voltar=J.acompanhar(dialog,['vos-context','vos-records-synced','vos-equipment-updated','vos-rates-updated','vos-progress-updated','vos-fleet-updated'],refazer);
  function pintarMetas(opened){
    const ship=window.vosAssistant.ship(),slot=Est.schedule();
    const back=typeof opened==='string';
    above.hidden=false;
    if(!back)opened=window.vosMetas.periodOf({...slot,gang:Number(Est.context().gang)});
    const header=el('div','','goal-header');
    // À vista os quatro gráficos e o que falta; o resto fica em Mais detalhes.
    const rest=el('details','','goal-more meta-mais'),inside=el('div');
    rest.append(el('summary','Mais detalhes'),inside);
    form.replaceChildren(gauges(ship));above.replaceChildren(header,strip);

    const volumes=el('details','','goal-more');
    if(totals.skipped)inside.append(el('strong','Parcial · '+totals.skipped+' hora(s) sem equipamento ou com dados inválidos.'));
    if(ship.predicted){
      const section=el('section','','mph-volume'),expected={...ship.predicted},done={...totals.volume};
      section.append(el('b','Registrado no site / previsto no Excel'));
      if(Number.isSafeInteger(expected.LOAD)&&Number.isSafeInteger(expected.DISCH)){
        expected.total=expected.LOAD+expected.DISCH;
        done.total=done.LOAD+done.DISCH;
      }
      for(const [key,label] of Object.entries({total:'Contêineres',LOAD:'Carga',DISCH:'Descarga',HCM:'Tampas (mov.)'})){
        if(!Number.isSafeInteger(expected[key]))continue;
        const delta=done[key]-expected[key],line=el('div');
        line.append(el('span',label),el('b',done[key]+' / '+expected[key]),
          el('span',delta>0?'Excede em '+delta:delta<0?'Restam '+(-delta):'Confere','mph-state '+(delta>0?'low':delta<0?'full':'met')));
        section.append(line);
      }
      volumes.append(el('summary','Volumes previstos'),section);
    }
    const board=window.vosMetas.board(ship,totals.periods,{openGap,openHour,opened});
    if(!current.reason)form.append(conta=account(ship));
    if(totals.periods.size)form.append(board);
    if(totals.cranes.size){
      const analysis=el('section','','mph-analysis');
      analysis.append(el('b','Paradas por guindaste'));
      for(const eq of [...totals.cranes.keys()].sort())analysis.append(explainRow(eq,totals.cranes.get(eq)));
      const shifts=el('details','','mph-shifts');
      shifts.append(el('summary','Conferir por período e terno'));
      for(const [k,p] of [...totals.periods].sort(([a],[b])=>{
        const [d,s,g]=JSON.parse(a),[e,t,h]=JSON.parse(b);
        return d.localeCompare(e)||s-t||g-h;
      })){
        const [date,shift,gang]=JSON.parse(k);
        const pad=h=>String(h%24).padStart(2,'0');
        shifts.append(explainRow(date.slice(5).split('-').reverse().join('/')+' · '+pad(shift)+'–'+pad(shift+6)+' · '+gang+'º terno',p));
      }
      analysis.append(shifts);
      inside.append(analysis);
    }

    if(volumes.childElementCount)inside.append(volumes);
    if(inside.childElementCount)form.append(rest);
    form.onsubmit=e=>e.preventDefault();form.oninput=null;
  }
  function edit(){
    const p=current;
    if(!p)return;
    const form=campos,dialog=ajuste;
    const title=el('h3',p.gang+'º terno · '+Per.label(p.time)+' · '+(p.row.equipment||'Sem guindaste'));
    title.id='mph-title';dialog.setAttribute('aria-labelledby',title.id);
    form.replaceChildren(title,el('p','Cada tampa vale 1,5 movimento. Somam-se carga, descarga, gearboxes, excessos e movimentos do segundo guindaste.'));
    const fields={};
    function field(k,name,max){
      const label=el('label',name),input=el('input');
      input.type='number';input.min=0;input.max=max;input.step=1;input.name=k;
      input.value=p.adjust[k]||'';input.placeholder='0';fields[k]=input;
      label.append(input);form.append(label);
    }
    field('outside','Minutos fora da operação (AM)',60);
    form.append(el('small','Exemplo: início às 01:23 → 23 min fora. Fim às 16:20 → 40 min fora. Na troca sem interrupção, não desconte a troca.'));
    // An N4 export may start mid-operation or end before the gang finishes.
    // Offer the timestamps as shortcuts only, never as automatic cutoffs.
    let events;
    try{events=JSON.parse(localStorage.getItem('vos-n4-moves-v1')||'{}')[p.key];}catch{}
    const times=(Array.isArray(events)?events:[]).filter(e=>e.eq===p.row.equipment&&e.t>=p.time&&e.t<p.time+3600000).map(e=>e.t).sort((a,b)=>a-b);
    if(times.length){
      const first=times[0],last=times.at(-1);
      const set=n=>{fields.outside.value=n;preview();};
      const choices=el('div','','mph-shortcuts');
      choices.append(btn('Início '+clock(first),()=>set(Math.round((first-p.time)/60000))),
        btn('Fim '+clock(last),()=>set(60-Math.round((last-p.time)/60000))));
      form.append(el('small','Use o horário do N4 apenas se confirmar o início ou fim real do terno.'),choices);
    }
    field('load2','Carga do 2º guindaste (AK)',999);
    field('disch2','Descarga do 2º guindaste (AL)',999);
    const out=el('output'),info=el('p'),actions=el('footer'),save=el('button','Salvar ajuste');
    const deductions=discount.map(k=>k+' '+(p.row.minutes[k]||0)).join(' · ');
    form.append(el('p','Descontos em minutos · '+deductions),out,info,actions);
    actions.append(btn('Cancelar',()=>dialog.close()),save);
    const data=()=>Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,Number(input.value)]));
    function preview(){
      const c=calculate(p.row,data());
      out.textContent=fmt.format(c.moves)+' mov. × 60 ÷ '+c.minutes+' min = '+(c.reason||fmt.format(c.value)+' MPH');
      info.textContent=p.adjust.error?'A fórmula original tem erro. Salvar recalcula esta hora com os dados do site.':'';
      save.disabled=c.minutes<0;
      if(c.minutes<0)info.textContent='Os descontos ultrapassam 60 minutos.';
    }
    form.oninput=preview;preview();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!E.saveMph(p.key,{...p.adjust,...data(),manualTime:true,error:false})){info.textContent='Não foi possível salvar. Confira a hora selecionada.';return;}
      dialog.close();
    };
    dialog.showModal();
  }
  function render(ctx,times,items,now,others=[]){
    const ship=window.vosAssistant.ship(),report=window.vosStatement;
    const selected=now+window.vosEstado.schedule().hour*3600000,points=[];
    for(const t of times)items.get(t).mph.forEach((row,i)=>{
      const time=t+i*3600000;
      if(time!==selected&&!row.hasData)return;
      const slot=period(ctx.id,ctx.gang,time),key=Per.keyOf(slot);
      const options=Ter.adjust(key);
      const p={...slot,key,row,adjust:options,...calculate(row,options)};
      if(time===selected)current=p;
      if(row.hasData&&report.requested(slot,true,ship))points.push(p);
    });
    const entries=[...others.filter(p=>report.requested({...p,id:ctx.id},true,ship)),...points];
    totals=gross(entries);window.vosMetas.keep(ctx.id,entries);
    if(entries.length&&!totals.skipped){
      const logged=entries.map(p=>({...p,time:Per.stamp(Per.decode(p.key)),mph:Val.mphData(p.key)||{}})).sort((a,b)=>a.time-b.time);
      const times=logged.map(p=>p.time),move=ship?window.vosNavio.moves(ship,logged):{},interval=(Date.parse(move.last+'Z')-Date.parse(move.first+'Z'))/3600000;
      totals.exactSpan=interval>0;
      const span=interval>0?interval:(Math.max(...times)-Math.min(...times))/3600000+1;
      const periods=report.shifts(ship,entries);
      const deducted=entries.reduce((sum,p)=>sum+discount.reduce((n,k)=>n+(p.row.minutes[k]||0),0),0);
      const hours=span-deducted*Math.ceil(span/6)/periods/60;
      if(hours>0){
        totals.worked=hours*60;
        totals.bmph=(totals.STS.moves+totals.MHC.moves)/hours;
      }
    }
    report.render(ctx,ship,points,entries,totals,gauges,times,items);
    // A hora mudou com a janela aberta: a conta acompanha.
    if(dialog.open&&conta?.isConnected&&!current.reason){const next=account(ship);conta.replaceWith(next);conta=next;}
    const sig=JSON.stringify([current.key,current.target,points.map(p=>[p.time,p.row.equipment,p.moves,p.minutes,p.reason,p.row.minutes])]);
    if(signature===sig)return;
    signature=sig;
    const sameHour=hourChip.textContent===Per.label(selected);
    hourChip.textContent=Per.label(selected);
    const shown=status.querySelector('.mph-value')?.textContent;
    status.replaceChildren();
    status.hidden=legend.hidden=useful.hidden=!!current.reason;
    if(!current.reason){
      status.append(el('span',fmt.format(current.value),'mph-value'),document.createTextNode(' MPH'));
      if(sameHour&&shown&&shown!==status.firstChild.textContent)window.vosUi?.pulse(status.firstChild);
      status.title=fmt.format(current.moves)+' movimentos em '+current.minutes+' min úteis';
      legend.textContent='meta '+current.target;
      legend.title='Linha tracejada no gráfico';
      useful.textContent=current.minutes+' min';
      useful.title='Tempo útil da hora: 60 min menos HLT, SFT, WTH, JDL e o tempo fora do período.';
    }
    const missing=current.reason?0:remaining(current);
    const j=!current.reason&&justification({...current,stops:current.row.minutes});
    const short=n=>n===1?'Falta 1 movimento':'Faltam '+n+' movimentos';
    let tone,text,title;
    if(current.reason){tone='idle';text=current.reason;title='';}
    else if(!missing||!j||j.state==='met'){tone='met';text='Meta atingida';title=fmt.format(current.moves)+' movimentos · meta de '+current.target+' MPH.';}
    else if(j.state==='full'){
      tone='full';text=short(missing)+' · justificado';
      title=j.stopped+' min de paradas registradas explicam a diferença.';
    }else{
      tone=j.state;text=short(missing)+' · justificar '+j.missingMinutes+' min';
      title='Para '+current.target+' MPH nesta hora: '+missing+(missing===1?' movimento':' movimentos')+' a mais, ou mais '+j.missingMinutes+' min de paradas registradas (CMO, HCT, WCH…). '+
        (j.stopped?'Já registrado: '+j.stopped+' min ('+Math.round(j.coverage*100)+'% da diferença).':'Nenhuma parada registrada nesta hora.');
    }
    note.className='mph-verdict '+tone;
    note.textContent=text;
    note.title=title;
    brief.className='hora-mph '+tone;brief.title=(title?title+' ':'')+'Ver o desempenho · Ctrl+M';
    brief.replaceChildren(...(current.reason?[]:[el('b',fmt.format(current.value)),el('span',' / '+current.target+' MPH')]),el('small',text));
    adjust.disabled=!current.row.hasData;
    chart.replaceChildren();
    if(!points.length){
      chart.append(el('span','O gráfico aparece ao registrar movimentos ou tempos.','mph-empty'));return;
    }
    const peak=Math.max(1,...points.flatMap(p=>[p.value,p.target]));
    const y=v=>Math.round(42-33*v/peak);
    function line(x1,y1,x2,y2,goal){
      const n=document.createElementNS('http://www.w3.org/2000/svg','line');
      for(const [key,value] of Object.entries({x1,y1,x2,y2,stroke:goal?'var(--text-4)':'var(--blue)','stroke-width':goal?1.3:2,'vector-effect':'non-scaling-stroke'}))n.setAttribute(key,value);
      if(goal)n.setAttribute('stroke-dasharray','4 3');
      return n;
    }
    points.forEach((p,i)=>{
      const prev=points[i-1],next=points[i+1];
      const point=btn('',()=>window.vosRecords.switchHour(p.date,p.shift,p.hour),'mph-point'+(p.value==null||!p.target?'':p.value+1e-9>=p.target?' is-above':' is-below'));
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 100 48');svg.setAttribute('preserveAspectRatio','none');
      if(p.target)svg.append(line(0,y(p.target),100,y(p.target),true));
      if(p.value!=null){
        for(const [neighbor,x] of [[prev,0],[next,100]]){
          if(neighbor?.value!=null&&Math.abs(neighbor.time-p.time)===3600000)
            svg.append(line(50,y(p.value),x,(y(p.value)+y(neighbor.value))/2,false));
        }
      }
      point.style.setProperty('--y',(p.value==null?28:y(p.value))+'px');
      const label=Per.label(p.time);
      const detail=p.reason||fmt.format(p.value)+' MPH · '+fmt.format(p.moves)+' mov. em '+p.minutes+' min';
      point.title=Per.dateLabel(p.time)+' · '+label+' · '+p.row.equipment+' · '+detail+(p.target?' · Meta '+p.target:'');
      point.setAttribute('aria-label',point.title);
      if(p.time===selected)point.setAttribute('aria-current','true');
      point.append(svg,el('span',p.value==null?'—':fmt.format(p.value)),el('small',label));
      if(p.value!=null)point.append(el('i'));
      chart.append(point);
    });
    const active=chart.querySelector('[aria-current]');
    if(active)active.prepend(el('em','','mph-mark'));
    // No mesmo quadro, depois do layout: a página não é medida duas vezes por clique.
    (window.requestAnimationFrame||(fn=>fn()))(()=>follow(active));
  }
  // A marca da hora desliza até o ponto novo. O gráfico mantém a rolagem e só anda, e
  // devagar, se a hora escolhida estiver fora da vista.
  let markAt=null,slide=null;
  function follow(active){
    const go=(left,behavior)=>chart.scrollTo?chart.scrollTo({left,behavior}):chart.scrollLeft=left;
    if(!active){markAt=null;go(chart.scrollWidth,'instant');return;}
    if(!active.isConnected)return;
    const width=active.offsetWidth,at=active.offsetLeft,edge=width*1.5;
    if(!width)return;
    const left=slide?.move?.effect?.getComputedTiming().progress;
    const from=markAt==null?0:markAt+(left==null?0:slide.from*(1-left))-at;
    if(markAt==null)go(at-(chart.clientWidth-width)/2,'instant');
    else if(at-edge<chart.scrollLeft)go(Math.max(0,at-edge),'smooth');
    else if(at+width+edge>chart.scrollLeft+chart.clientWidth)go(at+width+edge-chart.clientWidth,'smooth');
    markAt=at;slide=null;
    const mark=active.querySelector('.mph-mark');
    if(Math.abs(from)>=1&&mark?.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      slide={from,move:mark.animate([{transform:'translateX('+from+'px)'},{transform:'none'}],{duration:190,easing:'cubic-bezier(.3,.75,.25,1)'})};
  }
  window.vosMph={brief,volume:()=>totals?.volume,render,calculate,panel,gross,remaining,justification,edit,goals};
  // Ctrl+M abre (ou fecha) as metas do navio selecionado.
  document.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||e.isComposing||e.key.toLowerCase()!=='m')return;
    e.preventDefault();
    if(J.modal())return;
    const j=J.de(dialog);if(j?.ativa()){j.fechar();return;}if(j)return j.mostrar();
    if(!window.vosAssistant.ship()){Est.notify('Selecione um navio para ver o desempenho.');return;}
    showGoals();
  });
})();
