(()=>{
  'use strict';
  const Fro=window.vosFrota,Est=window.vosEstado;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Val=window.vosValores,Ter=window.vosTernos,Reg=window.vosRegistros;
  const {el,btn}=window.vosComum,{period,ship:currentShip}=window.vosAssistant;
  const E=window.vosExcel,H=window.gangHours;
  const hour=3600000,block=6*hour;
  const ctx=()=>({...window.vosEstado.context(),...window.vosEstado.schedule()});
  const {key,start,shifts,slots}=window.vosNavio;
  const requested=(r,filled,ship=currentShip())=>window.vosNavio.requested(r,filled,ship);
  const review=(ship,records=Reg.records(ship),origin)=>window.vosNavio.review(ship,records,origin);
  const {clock}=window.vosComum,range=t=>clock(t)+' – '+clock(t+block);
  const iso=t=>new Date(t).toISOString().slice(0,16);
  const duration=m=>Number.isFinite(m)&&m>=0?Val.format(Math.round(m)):'—';
  const fmt=v=>Number.isFinite(v)?v.toLocaleString('pt-BR',{maximumFractionDigits:2,minimumFractionDigits:2}):'—';
  const rate=(moves,min)=>min>0?fmt(60*moves/min):'—';
  const names=['1ST','2ND','3RD','4TH','5TH'];
  const announce=()=>window.dispatchEvent(new Event('vos-rates-updated'));
  const panel=document.querySelector('.phrase-panel'),schedule=panel.querySelector('.phrase-schedule');
  const tabs=document.getElementById('terno-selector'),nav=el('div','','book-nav');
  const main=el('section','','book-main'),summary=el('div','','book-summary'),warning=el('div','','book-warning');
  const home=btn('Resumo',openMain);
  home.setAttribute('aria-pressed','false');
  schedule.before(nav,main);nav.append(home,tabs);
  const addGang=btn('+',()=>tabs.querySelector('button[data-gang][hidden]')?.click(),'book-add');
  addGang.hidden=true;
  const showPeriods=btn('16 períodos',periods,'book-periods');
  nav.append(addGang,H.bar);
  const dialog=el('dialog','','book-dialog');
  document.body.append(dialog);
  // Os 16 períodos ficam abertos ao lado do preenchimento. As outras perguntas daqui são modais.
  const quadro=el('dialog','','book-dialog period-view'),J=window.vosJanelas;document.body.append(quadro);
  let data;
  function popup(title){
    const head=el('div','','book-head'),close=btn('×',()=>dialog.close());
    close.setAttribute('aria-label','Fechar');
    head.append(el('strong',title),close);dialog.replaceChildren(head);
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  function save(patch){
    const ship=currentShip();
    if(!window.vosEstado.updateShip(ship.id,patch)){
      popup('Não foi possível salvar');dialog.append(el('p','Confira o armazenamento e se outra aba alterou o navio.'));return false;
    }
    announce();return true;
  }
  function confirmRequest(select,value,r=ctx(),done=()=>{}){
    const item=data?.items.get(start(r));
    panel.querySelector('.req-confirm')?.remove();
    quadro.querySelector('.req-confirm')?.remove();
    const apply=()=>{if(request(value,r))done();};
    if(value||!item?.hours){apply();return;}
    select.value=select.classList.contains('req-select')?'REQUESTED':'1';
    const notice=el('div','','req-confirm');
    const cancel=btn('Cancelar',()=>{notice.remove();select.focus();});
    const confirm=btn('Marcar NOT REQUESTED',()=>{
      notice.remove();select.value=select.classList.contains('req-select')?'NOT REQUESTED':'0';apply();
    });
    notice.append(el('span',r.gang+'º terno · '+Per.dateLabel(start(r))+' · '+range(start(r))+' — Tirar este período dos totais e do Excel? Os lançamentos continuam guardados.'),cancel,confirm);
    if(select.closest('.book-period'))select.closest('.book-period').after(notice);
    else nav.after(notice);
    cancel.focus();
  }
  function request(value,r=ctx()){
    const ship=currentShip(),vos={...ship.vos};
    vos.requests={...vos.requests,[key(r)]:value};
    if(!vos.start)vos.start=Math.min(start(r),data?.origin??start(r));
    return save({vos});
  }
  // Coluna R: dos minutos fora do terno, os que o guindaste também não passou em outro terno.
  function gut(r,row,adj){
    if(!row.equipment||!row.hasData||!adj.outside)return 0;
    if(adj.gut!=null&&adj.lead==null&&!adj.manualTime)return adj.gut;
    const busy=dt=>Ter.occupied(r,row.equipment,dt);
    // Coluna BQ: na TROCA, o que sobra é o tempo do 2º guindaste depois do LAST CNTR, e é sempre GUT.
    const swap=adj.second?adj.outside-(adj.lead||0):0;
    if(busy(0))return swap;
    const time=Per.stamp(r),first=Ter.times(r,adj).first;
    const lead=adj.lead??(first>=time&&first<time+hour?Math.round((first-time)/60000):0);
    const before=Math.min(adj.outside,lead);
    return (before&&!busy(-1)?before:0)+(adj.second?swap:adj.outside>before&&!busy(1)?adj.outside-before:0);
  }
  // Resumo do navio com alterações não salvas: ao sair pelo botão, pergunta; ao
  // trocar de navio/terno, salva sozinho (ou avisa se algo impede).
  let pendingBook=null;
  window.vosEstado.pendingEdits.push(()=>!!pendingBook?.dirty());
  // Ctrl+S no Resumo: grava os dados do navio antes de ir para a planilha.
  function saveOpen(){
    if(!pendingBook?.dirty())return true;
    if(pendingBook.save())return true;
    Est.notify('Dados do navio não salvos: confira o nome e First/Last Move.');return false;
  }
  function leave(){
    if(pendingBook?.dirty()){
      if(!confirm('Os dados do navio têm alterações não salvas.\n\nOK: salvar e voltar ao terno\nCancelar: continuar editando'))return;
      if(!pendingBook.save())return;
    }
    close();
  }
  function close(){
    if(pendingBook?.dirty()){
      const ok=pendingBook.save();
      Est.notify(ok?'Dados do navio salvos automaticamente.':'Dados do navio não salvos: confira o nome e First/Last Move.');
    }
    pendingBook=null;
    panel.querySelector('.req-confirm')?.remove();
    panel.classList.remove('book-open');home.setAttribute('aria-pressed','false');
  }
  window.addEventListener('vos-context',close);
  const nomePeriodos=()=>({titulo:'16 períodos · '+(currentShip()?.name||'')+' · '+ctx().gang+'º terno',curto:'Períodos · '+ctx().gang+'º T',cor:'var(--terno-'+ctx().gang+')'});
  function periods(){
    if(J.modal())return;
    pintarPeriodos();
    J.abrir(quadro,{tipo:'periodos',chave:'periodos',unica:true,larg:1500,alt:800,aoVoltar:voltarPeriodos,...nomePeriodos()}).rotular(nomePeriodos());
    quadro.scrollTop=0;
  }
  // Segue o terno de Lançamentos. Uma confirmação aberta só some se o terno mudou.
  let ternoVisto='';
  const voltarPeriodos=J.acompanhar(quadro,['vos-context','vos-records-synced','vos-equipment-updated','vos-rates-updated','vos-fleet-updated'],()=>{
    if(!ctx()||!currentShip())return J.de(quadro)?.fechar(true);
    const agora=ctx().id+'/'+ctx().gang,mesmo=agora===ternoVisto;
    if(mesmo&&(quadro.querySelector('.req-confirm')||quadro.querySelector('.start-picker')?.contains(document.activeElement)))return;
    const abertos=mesmo&&[...quadro.querySelectorAll('.book-period>button:last-child')].map(b=>b.getAttribute('aria-expanded'));
    pintarPeriodos();if(abertos)[...quadro.querySelectorAll('.book-period>button:last-child')].forEach((b,i)=>{if(b.getAttribute('aria-expanded')!==abertos[i])b.click();});
    J.de(quadro)?.rotular(nomePeriodos());
  });
  function pintarPeriodos(){
    quadro.replaceChildren();ternoVisto=ctx().id+'/'+ctx().gang;
    const r=ctx(),ship=currentShip(),base=data.origin;
    const form=el('form','','start-picker'),date=el('input'),shift=el('select');
    date.type='date';date.required=true;date.value=iso(base).slice(0,10);date.setAttribute('aria-label','Data inicial');
    for(const n of [7,13,19,1])shift.append(new Option(range(n*hour),n));
    shift.value=new Date(base).getUTCHours();shift.setAttribute('aria-label','Período inicial');
    form.append(el('b','1º período'),date,shift,el('button','Aplicar'));
    const info=el('p','O período inicial vale para todos os ternos. Os registros mantêm a data e a hora originais.');
    form.onsubmit=e=>{
      e.preventDefault();const t=start({date:date.value,shift:+shift.value});
      if(!Number.isFinite(t)||data.entries.some(p=>start(p)<t||start(p)>=t+16*block)){
        info.textContent='Há registros fora desse intervalo de 16 períodos. Confira a data inicial.';return;
      }
      if(save({vos:{...ship.vos,start:t}})){
        const p=period(r.id,r.gang,t);window.vosRecords.switchHour(p.date,p.shift,0);pintarPeriodos();
      }
    };
    quadro.append(form,info);
    const grid=el('div','','scale-table');
    const codes=[...E.copyFields.moves,'GUT',...E.copyFields.stops,'TOTAL'];
    const head=el('div','','scale-row scale-label');
    for(const name of ['HORA','CRANE','DRIVER',...codes,'TROCA'])head.append(el('b',name));
    grid.append(head);quadro.append(grid);
    for(let i=0;i<16;i++){
      const t=base+i*block,p=period(r.id,r.gang,t),stats=data.items.get(t);
      const line=el('div','','book-period'),go=btn((i+1)+'º  ·  '+Per.dateLabel(t)+'   '+range(t),()=>{
        close();J.ceder(quadro);window.vosRecords.switchHour(p.date,p.shift,0);
      });
      if(start(r)===t)line.classList.add('current');
      const req=el('select');req.setAttribute('aria-label','REQ do '+(i+1)+'º período');
      req.append(new Option('NOT REQUESTED','0'),new Option('REQUESTED','1'));
      req.value=requested(p,!!stats?.hours,ship)?'1':'0';
      const group=el('section','','scale-group'),body=el('div'),toggle=el('button');
      function expand(open){
        body.hidden=!open;
        toggle.textContent=open?'Recolher':'Ver horas';
        toggle.setAttribute('aria-expanded',String(open));
      }
      toggle.onclick=()=>expand(body.hidden);
      req.onchange=()=>confirmRequest(req,req.value==='1',p,()=>{group.classList.toggle('scale-on',req.value==='1');expand(req.value==='1');});
      line.append(go,req,el('span',(stats?.hours||0)+'/6 h'),toggle);
      group.classList.toggle('scale-on',req.value==='1');
      const totals={};
      for(let j=0;j<6;j++){
        const slot={...p,hour:j},adj=Ter.adjust(Per.keyOf(slot)),row=stats?.mph[j];
        const time=t+j*hour;
        const cells=btn('',()=>{
          close();J.ceder(quadro);window.vosRecords.switchHour(slot.date,slot.shift,j);
          panel.querySelector('.sheet-scroll').scrollIntoView?.({block:'nearest'});
        },'scale-row');
        cells.title='Preencher '+Per.label(time);
        const nums={...row?.values,...row?.minutes};
        if(row?.hasData){
          nums.TOTAL=E.copyFields.stops.reduce((s,c)=>s+(nums[c]||0),0);
          nums.GUT=gut(slot,row,adj)||undefined;
        }
        for(const [k,n] of [['LOAD',adj.load2],['DISCH',adj.disch2]])if(n)totals[k]=(totals[k]||0)+n;
        const display=(c,n)=>n==null?'':['LOAD','DISCH','GBM','HCM','HLL'].includes(c)?n:duration(n);
        cells.append(el('b',Per.label(time)),el('span',row?.hasData?row.equipment:''),el('span',Ter.driverAt(slot)));
        for(const c of codes){
          if(nums[c]!=null)totals[c]=(totals[c]||0)+nums[c];
          cells.append(el('span',display(c,nums[c])));
        }
        cells.append(el('span',adj.change||''));body.append(cells);
        if(j===5){
          const sum=el('div','','scale-row scale-total');
          sum.append(el('b','TOTAL'),el('span'),el('span'));
          for(const c of codes)sum.append(el('b',display(c,totals[c])));
          body.append(sum);
        }
      }
      expand(req.value==='1');
      group.append(line,body);grid.append(group);
    }
  }
  function field(name,input){
    const label=el('label',name);label.append(input);return label;
  }
  // TROCA / SAIU / ENTROU segue as colunas AH:AL do VOS:
  // ENTROU 00–59 min (antes fica fora do terno), SAIU e TROCA 01–60 min.
  // Na TROCA, LOAD/DISCH da grade são só do 1º guindaste; o 2º vai em AK/AL.
  const {equipment:pretty}=window.vosComum;
  const gangName=g=>g+'º terno';
  const kinds={
    TROCA:'TROCA · trocou de guindaste dentro da hora',
    SAIU:'SAIU · o guindaste saiu deste terno',
    ENTROU:'ENTROU · o guindaste entrou neste terno'
  };
  function change(){
    const r=ctx(),k=Per.keyOf(r),t=Per.stamp(r),old=Val.mphData(k)||{},row=data.items.get(start(r)).mph[r.hour];
    const eq=row.equipment,ship=currentShip(),label=Per.label(t);
    popup('Alteração de guindaste · '+gangName(r.gang)+' · '+label);
    const form=el('form','','change-form'),type=el('select'),clock=el('input'),second=el('select'),load=el('input'),disch=el('input');
    type.append(new Option('Sem alteração',''));
    for(const [a,text] of Object.entries(kinds))type.append(new Option(text,a));
    type.value=old.change||'';clock.type='time';
    if(Number.isFinite(old.changeMinute))clock.value=iso(t+old.changeMinute*60000).slice(11);
    for(const item of Val.equipmentOptions)if(item!==eq||!item)second.append(new Option(pretty(item)||'Selecione',item));
    second.value=old.second||'';
    for(const input of [load,disch]){input.type='number';input.min=0;input.max=999;input.placeholder='0';}
    load.value=old.load2||'';disch.value=old.disch2||'';
    const head=el('p','','change-crane'),msg=el('div','','change-preview'),submit=el('button','Salvar alteração');
    head.append('Guindaste desta hora: ',el('b',pretty(eq)||'nenhum · escolha na coluna CRANE'));
    const swapFields=[field('2º guindaste',second),field('LOAD do 2º',load),field('DISCH do 2º',disch)];
    form.append(head,field('O que houve?',type),field('Horário',clock),...swapFields,msg,submit);
    const clockAt=min=>iso(t+min*60000).slice(11);
    const minute=()=>{
      if(!clock.value)return NaN;
      const [h,m]=clock.value.split(':').map(Number);
      return (h*60+m-t/60000%1440+1440)%1440;
    };
    const valid=(a,min)=>Number.isFinite(min)&&min<=(a==='ENTROU'?59:60)&&(min>0||a==='ENTROU');
    function preview(){
      const a=type.value,min=minute(),swap=a==='TROCA';
      clock.disabled=!a;clock.required=!!a;
      for(const n of [second,load,disch])n.disabled=!swap;
      for(const f of swapFields)f.hidden=!swap;
      second.required=swap;
      msg.replaceChildren();msg.className='change-preview';
      if(!a)return;
      if(!eq){msg.classList.add('bad');msg.append(el('span','Escolha o guindaste desta hora na coluna CRANE antes de registrar.'));return;}
      if(!clock.value){msg.append(el('span',a==='ENTROU'?'Informe a hora em que o guindaste entrou.':a==='SAIU'?'Informe a hora em que o guindaste saiu.':'Informe a hora da troca.'));return;}
      if(!valid(a,min)){msg.classList.add('bad');msg.append(el('span','O horário deve estar dentro de '+label+(a==='ENTROU'?' (de '+clockAt(0)+' a '+clockAt(59)+').':' (de '+clockAt(1)+' a '+clockAt(60)+').')));return;}
      const line=(text,strong)=>{const p=el('span');p.append(el('b',strong),' '+text);return p;};
      if(a==='SAIU'){
        msg.append(line('trabalhou de '+clockAt(0)+' até '+clockAt(min)+' ('+min+' min). Os outros '+(60-min)+' min ficam fora do terno.',pretty(eq)),
          el('small','Se ele foi para outro terno, registre ENTROU lá às '+clockAt(min)+'. Depois de salvar, o VOS sugere isso.'));
      }else if(a==='ENTROU'){
        msg.append(line('entrou às '+clockAt(min)+' e trabalhou até '+clockAt(60)+' ('+(60-min)+' min). Os '+min+' min anteriores ficam fora do terno.',pretty(eq)),
          el('small','Se ele veio de outro terno, registre SAIU lá às '+clockAt(min)+'. Depois de salvar, o VOS sugere isso.'));
      }else{
        const other=pretty(second.value)||'2º guindaste';
        msg.append(line('de '+clockAt(0)+' a '+clockAt(min)+' → ',pretty(eq)),line('de '+clockAt(min)+' a '+clockAt(60)+'.',other),
          el('small','Na grade, LOAD e DISCH são só do '+pretty(eq)+'. Informe aqui os movimentos do '+other+'.'));
      }
    }
    for(const n of [type,clock,second])for(const ev of ['input','change'])n.addEventListener(ev,preview);
    type.onchange=preview;preview();
    form.onsubmit=e=>{
      e.preventDefault();
      const min=minute(),a=type.value,swap=a==='TROCA';
      if(a&&!eq){preview();return;}
      if(a&&!valid(a,min)){preview();return;}
      const mph={...old,change:a,changeMinute:a?min:undefined,second:swap?second.value:'',share:swap?min/60:1,
        load2:swap?+load.value:0,disch2:swap?+disch.value:0,manualTime:false,outside:0,gut:undefined};
      if(!E.saveMph(k,mph)){msg.className='change-preview bad';msg.textContent='Não foi possível salvar a alteração.';return;}
      const steps=a?followUps(r,eq,a,min,second.value,ship):[];
      if(!steps.length){dialog.close();return;}
      showFollowUps(a,min,steps,clockAt);
    };
    dialog.append(form);
  }
  // Próximos passos depois de salvar: o par SAIU/ENTROU no outro terno
  // e o guindaste das horas seguintes deste terno.
  function followUps(r,eq,a,min,secondEq,ship){
    const steps=[],gangs=Math.max(1,Math.min(5,Number(ship?.gangs)||1));
    const slotOf=g=>({...r,gang:g}),keyFor=g=>Per.keyOf(slotOf(g));
    const context=g=>({id:r.id,gang:g,equipment:ship?.equipment?.[g-1]||''});
    const craneAt=(g,key)=>Val.equipmentFor(context(g),key);
    const clockAt=m=>iso(Per.stamp(r)+m*60000).slice(11);
    const nextKey=Val.nextHourKey(keyFor(r.gang));
    const pair=(want,crane)=>{
      let found=false;
      for(let g=1;g<=gangs;g++){
        if(g===r.gang||craneAt(g,keyFor(g))!==crane)continue;
        found=true;
        const k=keyFor(g),other=Val.mphData(k)||{};
        if(other.change===want&&other.changeMinute===min){steps.push({done:true,text:want+' do '+pretty(crane)+' no '+gangName(g)+' já está às '+clockAt(min)+'.'});continue;}
        if(other.change&&other.change!==want){steps.push({note:true,text:'O '+gangName(g)+' tem '+other.change+' nesta hora. Confira se o '+pretty(crane)+' passou por lá.'});continue;}
        steps.push({text:'Registrar '+want+' do '+pretty(crane)+' no '+gangName(g)+' às '+clockAt(min),run:()=>E.saveMphFor(context(g),k,
          {...other,change:want,changeMinute:min,second:'',share:1,load2:0,disch2:0,manualTime:false,outside:0,gut:undefined})});
        // O terno do par também precisa da sequência certa nas horas seguintes.
        const after=Val.nextHourKey(k),then=after&&craneAt(g,after);
        if(want==='ENTROU'&&after&&then!==crane)steps.push({text:'Seguir com '+pretty(crane)+' nas próximas horas do '+gangName(g),run:()=>E.setEquipment(context(g),after,crane)});
        if(want==='SAIU'&&after&&then===crane)steps.push({text:'Tirar o '+pretty(crane)+' das próximas horas do '+gangName(g),run:()=>E.setEquipment(context(g),after,'')});
      }
      return found;
    };
    if(a==='SAIU'){
      if(!pair('ENTROU',eq))steps.push({note:true,text:'Se o '+pretty(eq)+' foi para outro terno, escolha '+pretty(eq)+' na coluna CRANE desse terno em '+Per.label(Per.stamp(r))+' e registre ENTROU às '+clockAt(min)+'.'});
      if(nextKey&&craneAt(r.gang,nextKey)===eq)steps.push({text:'Tirar o '+pretty(eq)+' das próximas horas do '+gangName(r.gang),run:()=>E.setEquipment(context(r.gang),nextKey,'')});
    }else if(a==='ENTROU'){
      if(!pair('SAIU',eq))steps.push({note:true,text:'Se o '+pretty(eq)+' veio de outro terno, registre SAIU lá às '+clockAt(min)+' (com '+pretty(eq)+' na coluna CRANE nessa hora).'});
      if(nextKey&&craneAt(r.gang,nextKey)!==eq)steps.push({text:'Seguir com '+pretty(eq)+' nas próximas horas do '+gangName(r.gang),run:()=>E.setEquipment(context(r.gang),nextKey,eq)});
    }else if(a==='TROCA'&&secondEq){
      pair('SAIU',secondEq);
      if(nextKey&&craneAt(r.gang,nextKey)!==secondEq)steps.push({text:'Seguir com '+pretty(secondEq)+' nas próximas horas do '+gangName(r.gang),run:()=>E.setEquipment(context(r.gang),nextKey,secondEq)});
    }
    return steps;
  }
  function showFollowUps(a,min,steps,clockAt){
    const box=el('div','','change-next');
    box.append(el('p','Salvo · '+a+' às '+clockAt(min)+'. Próximos passos:','change-saved'));
    const list=el('div','','change-steps');
    for(const s of steps){
      const item=el('div','',s.done?'done':s.note?'note':'todo');
      if(s.run){
        const go=btn(s.text,()=>{
          if(!s.run()){item.append(el('small','Não foi possível aplicar. Faça pela grade.'));return;}
          announce();window.dispatchEvent(new Event('vos-equipment-updated'));
          item.className='done';item.replaceChildren(el('span','✓ '+s.text));
        });
        item.append(go);
      }else item.append(el('span',s.text));
      list.append(item);
    }
    box.append(list,btn('Concluir',()=>dialog.close(),'change-finish'));
    dialog.querySelector('.change-form')?.replaceWith(box);
  }
  function card(name,items){
    const box=el('section','','book-card');
    box.append(el('h4',name));
    for(const [key,value] of items){
      const row=el('div');
      row.append(el('span',key),el('b',value));box.append(row);
    }
    return box;
  }
  // Preenche sozinho o que tem fonte confiável, só em campo vazio. Um campo que
  // ainda tem o último valor automático continua atualizando (ex.: o berço da
  // Praticagem); se você editar, o seu valor fica.
  const shipKeys=['berth','side','loa'];
  function autoValues(ship){
    const out={},jbs=window.vosJbs?.lookup?.(ship.name);
    if(jbs){
      if(jbs.berth)out.berth=[jbs.berth,'Praticagem'];
      if(jbs.side)out.side=[jbs.side,'Praticagem'];
      if(jbs.loa)out.loa=[jbs.loa,'Praticagem'];
      if(jbs.rank===0&&Number.isFinite(jbs.berthed))out.C13=[iso(jbs.berthed),'Praticagem'];
    }
    return out;
  }
  function autoFill(ship){
    const owned={...ship.vos?.auto},patch={vos:{...ship.vos}};let changed=false;
    for(const [k,[value,source]] of Object.entries(autoValues(ship))){
      const now=String((shipKeys.includes(k)?ship[k]:ship.vos?.[k])??'').trim();
      if(k==='berth'){if(!window.vosBerth.fromPilots(ship))continue;}
      else if(now&&owned[k]?.value!==now||now===value)continue;
      if(shipKeys.includes(k))patch[k]=value;else patch.vos[k]=value;
      owned[k]={value,source};changed=true;
    }
    // First e Last Move saem dos ternos. A cópia do N4 que ficou guardada de antes não é mais usada.
    for(const ref of ['C14','C15'])if(window.vosNavio.copied(ship.vos,ref)){patch.vos[ref]='';delete owned[ref];changed=true;}
    if(!changed)return ship;
    patch.vos.auto=owned;
    return window.vosEstado.updateShip(ship.id,patch)?currentShip():ship;
  }
  function openMain(){
    if(!data)return;
    let ship=currentShip();
    if(!ship)return;
    ship=autoFill(ship);
    panel.classList.add('book-open');home.setAttribute('aria-pressed','true');
    const title=el('div','','book-title');
    title.append(el('h2','Vessel Operational Statement'),btn('Voltar ao terno',leave));
    const form=el('form','','book-form'),saved=el('span'),move=window.vosNavio.moves(ship,Reg.records(ship));
    // First e Last Move são calculados pelos ternos, como na BASE 4.7. Só dá para editar o que foi digitado antes.
    const fromGangs=k=>['C14','C15'].includes(k)&&!window.vosNavio.typedMove(ship.vos,k);
    function editable(name,fields){
      const box=el('section','','book-card');box.append(el('h4',name));
      for(const [k,text,type='text'] of fields){
        const input=k==='berth'?window.vosBerth.input(ship.berth):el('input');input.type=type;input.name=k;
        if(k!=='berth')input.value=ship.predicted?.[k]??ship.vos?.[k]??ship[k]??'';
        if(type==='number'){input.step=1;input.min=0;input.max=9999999;}
        else if(k!=='berth')input.maxLength=100;
        if(k==='name')input.required=true;
        if(fromGangs(k)){
          input.value=k==='C14'?move.first:move.last;input.readOnly=true;
          input.title=k==='C14'?'Calculado: é o FIRST CNTR mais cedo dos ternos.':'Calculado: é o LAST CNTR mais tarde dos ternos. Aparece quando todos encerram.';
        }
        const label=field(text,input),own=ship.vos?.auto?.[k];
        if(own&&input.value&&own.value===(k==='berth'?window.vosBerth.code(input.value):input.value)){
          const tag=el('small',own.source==='N4'?'N4':'PRATICAGEM','book-auto'+(type==='datetime-local'?' on-date':''));
          input.title='Preenchido automaticamente ('+own.source+'). Edite para fixar o seu valor.';
          input.addEventListener('input',()=>tag.remove(),{once:true});
          label.append(tag);
        }
        if(input.readOnly)label.append(el('small','TERNOS','book-auto on-date'));
        box.append(label);
      }
      form.append(box);
    }
    editable('Vessel information',[['name','Vessel Name'],['line','Line Operator'],['voyage','Voyage'],['service','Service'],['berth','Pier'],['side','Berthing Side'],['loa','LOA']]);
    editable('Predicted volume',[['DISCH','Total Discharge','number'],['LOAD','Total Loading','number'],['HCM','Hatch Cover Moves','number']]);
    editable('Berthing information',['Pilot on Board (at pier)','Berthed at Pier','First Move','Last Move','Pilot on Board (at bar)','Unberthed from Pier'].map((s,i)=>['C'+(12+i),s,'datetime-local']));
    saved.setAttribute('role','status');
    const charts=el('section','','book-results'),action=el('div','','book-save');
    action.append(saved,el('button','Salvar dados do navio'));
    const draw=()=>{
      const s=currentShip(),tot=data.totals,v=tot.volume,forecast=s.predicted||{};
      const count=k=>v[k]+(forecast[k]?'  /  '+Math.round(v[k]*100/forecast[k])+'%':'');
      const moves=tot.STS.moves+tot.MHC.moves,minutes=tot.STS.minutes+tot.MHC.minutes;
      const group=el('div','','book-metrics');
      group.append(card('Operational resume',[['Total moves completed',v.LOAD+v.DISCH],['Total hatch covers moved',v.HCM],['Loaded units',count('LOAD')],['Discharged units',count('DISCH')],['Hatch cover status',count('HCM')]]),
        card('Operational time',[[tot.exactSpan?'Worked hours':'Worked hours (est.)',duration(tot.worked)],['STS hours',duration(tot.STS.minutes)],['MHC hours',duration(tot.MHC.minutes)]]),
        card('Moves by crane · CNTR + HC',Val.equipmentOptions.filter(Boolean).map(eq=>[eq,tot.cranes.get(eq)?.moves??0])),
        card('Gross productivity',[['STS MPH',rate(tot.STS.moves,tot.STS.minutes)],['MHC MPH',rate(tot.MHC.moves,tot.MHC.minutes)],['GMPH',rate(moves,minutes)],[tot.exactSpan?'BMPH':'BMPH (est.)',fmt(tot.bmph)]]));
      const rows=Reg.records(s).filter(r=>requested(r,true,s));
      const balance=Oco.hatchBalances(rows,Fro.initialHatches(s.id),Fro.bayFor(s.id));
      const open=balance.bays.filter(b=>b.open);
      const hatches=el('p', 'Tampas em aberto · '+(open.map(b=>'Bay '+b.bay+' ('+b.open+')').join('  ·  ')||'Nenhuma')+
        (balance.unknown||balance.bays.some(b=>b.unmatched)?' · Confira o histórico de tampas':''),'port-hatches');
      charts.replaceChildren(hatches,group,data.gauges(s));
      if(tot.skipped)charts.append(el('small',tot.skipped+' hora(s) sem equipamento ou com dados inválidos.'));
    };
    const inputs=Object.fromEntries([...form.querySelectorAll('input,select')].filter(n=>!n.readOnly).map(n=>[n.name,n]));
    form.append(action);
    let dirty=false;
    form.oninput=()=>{dirty=true;saved.textContent='Alterações ainda não salvas';};
    function patchFor(current){
      const patch={vos:{...current.vos},predicted:{}};
      for(const [k,n] of Object.entries(inputs)){
        const v=n.value.trim();
        if(n.type==='number'){if(v)patch.predicted[k]=+v;}
        else if(k==='berth'){patch.berth=window.vosBerth.code(v);if(patch.berth!==window.vosBerth.code(current.berth))patch.vos=window.vosBerth.typed(patch.vos,patch.berth);}
        else if(['name','loa','side'].includes(k))patch[k]=v;
        else patch.vos[k]=v;
      }
      if(!patch.name||patch.vos.C14&&patch.vos.C15&&patch.vos.C15<patch.vos.C14)return null;
      if(!Object.keys(patch.predicted).length)patch.predicted=undefined;
      return patch;
    }
    pendingBook={dirty:()=>dirty,save(){
      const current=Fro.fleet().find(s=>s.id===ship.id),patch=current&&patchFor(current);
      if(!patch||!window.vosEstado.updateShip(ship.id,patch))return false;
      dirty=false;draw();saved.textContent='Salvo neste navegador';return true;
    }};
    form.onsubmit=e=>{
      e.preventDefault();
      const current=currentShip();
      if(current.id!==ship.id)return;
      const patch={vos:{...current.vos},predicted:{}};
      for(const [k,n] of Object.entries(inputs)){
        const v=n.value.trim();
        if(n.type==='number'){if(v)patch.predicted[k]=+v;}
        else if(k==='berth'){patch.berth=window.vosBerth.code(v);if(patch.berth!==window.vosBerth.code(current.berth))patch.vos=window.vosBerth.typed(patch.vos,patch.berth);}
        else if(['name','loa','side'].includes(k))patch[k]=v;
        else patch.vos[k]=v;
      }
      if(!patch.name||patch.vos.C14&&patch.vos.C15&&patch.vos.C15<patch.vos.C14){
        saved.textContent='Confira o nome e a ordem de First e Last Move.';return;
      }
      if(!Object.keys(patch.predicted).length)patch.predicted=undefined;
      if(save(patch)){
        dirty=false;
        if(patch.name!==ship.name){
          window.vosEstado.setContext({...window.vosEstado.context(),name:patch.name});openMain();return;
        }
        // Apagou o First ou o Last Move digitado: o campo passa a mostrar o dos ternos.
        if(['C14','C15'].some(k=>inputs[k]&&!patch.vos[k])){openMain();return;}
        draw();saved.textContent='Salvo neste navegador';
      }
    };
    main.replaceChildren(title,form,charts);draw();
  }
  const fill=btn('Repetir DRIVER ↓',()=>{
    const r=ctx(),name=Ter.driverAt(r);
    if(!name)return;
    H.setDriver(r,name,true);
  });
  function render(context,ship,points,entries,totals,gauges,times,items){
    if(!ship)return;
    const r=ctx(),now=start(r);
    const origin=ship.vos?.start??Math.min(...times,...entries.map(start));
    data={id:r.id,origin,entries,totals,gauges,items,keys:new Set(entries.map(p=>p.key))};
    if(!summary.isConnected){
      window.vosMph.panel.before(summary);nav.after(warning);
    }
    // Terno que veio na planilha aparece, mesmo com o período NOT REQUESTED.
    let lastGang=Math.max(Number(r.gang)||1,ship.imported?Number(ship.gangs)||1:1);
    for(const p of entries)lastGang=Math.max(lastGang,p.gang);
    (ship.equipment||[]).forEach((eq,i)=>{if(eq)lastGang=Math.max(lastGang,i+1);});
    addGang.hidden=lastGang>=5;
    addGang.title='Adicionar '+(lastGang+1)+'º terno';addGang.setAttribute('aria-label',addGang.title);
    for(const tab of tabs.querySelectorAll('button[data-gang]')){
      const gang=Number(tab.dataset.gang);
      tab.hidden=gang>lastGang;
      const eq=Val.equipmentFor({equipment:ship.equipment?.[gang-1]||''},Per.keyOf({...r,gang}));
      const small=tab.querySelector('small');
      if(small)small.textContent=eq?eq.replace(/(\d+)$/,' $1'):'—';
      tab.classList.toggle('port-unused',!entries.some(p=>p.gang===gang)&&!requested({...r,gang},false,ship));
    }
    const req=requested(r,!!items.get(now)?.hours,ship);
    warning.hidden=true;
    if(!req&&items.get(now)?.hours){
      warning.hidden=false;warning.replaceChildren(el('span','NOT REQUESTED · Lançamentos preservados, fora dos totais e do Excel.'),btn('Marcar REQUESTED',()=>request(true)));
    }else if(now<origin||now>=origin+16*block){
      warning.hidden=false;warning.replaceChildren(el('span','Fora dos 16 períodos do Excel.'),btn('Ajustar início',periods));
    }
    const name=Ter.driverAt(r);
    fill.disabled=!name; // botão fora da tela; mantido para não quebrar referências
    fill.title=name?'Repetir '+name+' de '+Per.label(Per.stamp(r))+' até o fim do período ou a próxima troca':'Escolha o operador da hora';
    const moves={cntrs:0,total:0,weighted:0,work:0,gross:0,net:0};
    for(const p of points){
      const v=p.row.values,m=p.row.minutes,a=p.adjust,n=(v.LOAD||0)+(v.DISCH||0)+(a.load2||0)+(a.disch2||0);
      moves.cntrs+=n;moves.total+=n+(v.HCM||0)+(v.GBM||0)+(v.HLL||0);
      moves.weighted+=n+1.5*(v.HCM||0);
      if(!p.row.equipment)continue;
      moves.work+=60-(a.outside||0);moves.gross+=p.minutes;
      moves.net+=60-(a.outside||0)-Object.values(m).reduce((x,y)=>x+y,0);
    }
    const speed=t=>moves.cntrs?rate(moves.weighted,t):'—';
    summary.replaceChildren(card(names[r.gang-1]+' GANG · Times',[['Worked H.',duration(moves.work)],['Gross hours',duration(moves.gross)],['Net H.',duration(moves.net)]]),
      card('Gang productivity',[['Work (MPH)',speed(moves.work)],['Gross (MPH)',speed(moves.gross)],['Net (MPH)',speed(moves.net)]]),
      card('General',[['Shifts',shifts(ship,entries,r.gang)],['Moves',moves.total],['CNTRs',moves.cntrs]]));
    // GANG L7:M9 uses fixed bands, independent of the hourly crane target.
    if(moves.cntrs){
      for(const cell of summary.children[1].querySelectorAll('b')){
        const value=Number(cell.textContent.replaceAll('.','').replace(',','.'));
        if(Number.isFinite(value)){
          cell.className=value>34?'at-goal':value>=28?'near-goal':'under-goal';
          cell.title='Faixas do Excel · abaixo de 28, de 28 a 34 e acima de 34 MPH';
        }
      }
    }
  }
  window.vosStatement={periodsButton:showPeriods,review,openMain,saveOpen,confirmRequest,render,close,periods,requested,request,shifts,slots,change,gut};
})();
