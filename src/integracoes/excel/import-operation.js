(() => {
  'use strict';
  const Fro=window.vosFrota;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Nav=window.vosNavio,Val=window.vosValores,Ter=window.vosTernos,Reg=window.vosRegistros;
  const excel=window.vosExcel,api=window.vosRecords;
  const keys={fleet:'vos-auto-ships-v1',texts:'vos-hourly-phrases-v1',values:'vos-valores-excel-v1',
    bases:'vos-calculation-basis-v1',timelines:'vos-equipment-timeline-v1'};
  const hour=3600000;
  const dateAt=t=>new Date(t).toISOString().slice(0,10);
  const when=t=>Per.dateLabel(t)+' · '+Per.label(t);
  const normalize=s=>s.trim().replace(/\s+/g,' ').toUpperCase();
  const {byId:$,el,btn,equipment}=window.vosComum,eq=s=>equipment(s,'—');
  const period=t=>{
    const h=new Date(t).getUTCHours(),i=(h+23)%6,start=t-i*hour;
    return {date:dateAt(start),shift:new Date(start).getUTCHours(),hour:i};
  };
  function snapshot(){
    const data={},original={};
    for(const [part,key] of Object.entries(keys)){
      original[key]=localStorage.getItem(key);
      data[part]=JSON.parse(original[key]??'{}');
      if(!data[part]||typeof data[part]!=='object'||Array.isArray(data[part]))throw Error('Há dados danificados neste navegador. Abra Dados e backup para restaurar uma cópia.');
    }
    if(!data.fleet.ships)throw Error('Não foi possível acessar os navios salvos no navegador.');
    return {data,original};
  }
  function commit(plan){
    const {data,original,ship}=plan;
    if(Object.keys(original).some(k=>localStorage.getItem(k)!==original[k]))throw Error('Os dados mudaram durante a prévia. Abra a planilha de novo.');
    window.vosSafety?.checkpoint('Antes de abrir a planilha');
    const changed=[];
    try{
      for(const [part,key] of Object.entries(keys)){
        localStorage.setItem(key,JSON.stringify(data[part]));changed.push(key);
      }
    }catch{
      for(const key of changed.reverse()){
        if(original[key]===null)localStorage.removeItem(key);else localStorage.setItem(key,original[key]);
      }
      throw Error('Sem espaço para salvar no navegador. Nada mudou.');
    }
    excel.applyImport(data.values,data.bases,data.timelines);
    api.applyImport(data.texts);
    window.vosLaunch?.imported(plan.rows);
    window.vosEstado.importFleet(data.fleet,ship.id);
  }
  // Hora já lançada: o que o Excel tem e está vazio no site. Conta como preenchido
  // também o que o site calcula pelas frases. Nada que já aparece na grade é trocado.
  function missingIn(row,site,text){
    if(site.equipment&&row.equipment&&site.equipment!==row.equipment){
      row.issues=['guindaste diferente no Excel ('+eq(row.equipment)+'), nada foi completado'];return null;
    }
    const values={};
    for(const [code,v] of Object.entries(row.values))
      if(!/^0+(:0+)?$/.test(v)&&!site.invalid.includes(code)&&site.values[code]==null&&site.minutes[code]==null)values[code]=v;
    const cells=Ter.read(row).cells||{};
    const driver=row.mph?.driver&&!Object.hasOwn(cells,row.key)&&!Ter.driverAt(row)?row.mph.driver:'';
    const phrases=text.trim()?'':row.text,change=changeOf(row,site);
    return Object.keys(values).length||driver||phrases||change?{values,driver,text:phrases,change}:null;
  }
  // TROCA, SAIU ou ENTROU que só está no Excel. Com contêineres diferentes dos dois lados não entra:
  // os do 2º guindaste já podem estar somados na hora do site.
  function changeOf(row,site){
    const mph=row.mph||{},own=Val.mphData(row.key)||{};
    if(!mph.change||own.change||!Number.isFinite(mph.changeMinute)||!row.equipment||mph.change==='TROCA'&&!mph.second)return null;
    if(['LOAD','DISCH'].some(c=>site.values[c]!=null&&site.values[c]!==Number(row.values[c]||0))){row.issues=[mph.change+' só no Excel, com contêineres diferentes. Confira a hora'];return null;}
    const {change,changeMinute,second='',share=1,load2=0,disch2=0}=mph;
    return {change,changeMinute,second,share,load2,disch2,manualTime:false,outside:0,gut:undefined};
  }
  // FIRST e LAST CNTR que só estão no Excel, quando as horas do terno já estavam no site.
  // LAST anterior a uma hora já lançada no site está velho e não entra.
  function limitsOf(list,kept,bases){
    const r=list[0],own=Ter.read(r),group=JSON.stringify([r.id,r.gang]).slice(0,-1)+',',out={};
    for(const which of ['first','last']){
      const time=list.map(x=>x.mph?.[which]).find(Number.isFinite);
      if(time==null||Object.hasOwn(own,which)||which==='first'&&Ter.n4Times(r)?.first!=null)continue;
      if(Object.entries(bases).some(([k,b])=>k.startsWith(group)&&Number.isFinite(b?.mph?.[which])))continue;
      if(which==='last'&&[...kept.keys()].some(t=>t>=time))continue;
      out[which]=time;
    }
    return Object.keys(out).length?out:null;
  }
  // Valores que o Excel tem diferentes dos que já estão no site. Fica o do site.
  function differs(row,site){
    return Object.entries(row.values).filter(([code,v])=>{
      const own=site.values[code]??site.minutes[code],there=/:/.test(v)?v.split(':').reduce((h,m)=>h*60+ +m,0):+v;
      return own!=null&&own!==there;
    }).map(([code,v])=>code+' '+v).join(' · ');
  }
  // Grava só os campos vazios em data (cópia) e devolve a hora como vai ficar.
  function complete(row,site,context,data){
    const {texts,values,bases}=data,{key,fill}=row,manual={...values[key],...fill.values};
    const text=fill.text||texts[key]||'',total=Oco.summarizeOccurrences(text);
    const basis={...(bases[key]||{...excel.importBasis(site.equipment),imported:undefined})};
    if(fill.driver)basis.mph={...basis.mph,driver:fill.driver};
    if(fill.change)basis.mph={...basis.mph,...fill.change};
    const shown={...fill.values};
    for(const [code,v] of Object.entries(site.values))shown[code]??=String(v);
    for(const [code,v] of Object.entries(site.minutes))shown[code]??=Val.format(v);
    const staged={basis,values:shown,text};
    const check=Val.snapshot(context,key,text,total,true,staged);
    if(fill.text){
      // As frases que chegam já estão contadas nos valores: não somam de novo.
      for(const [code,auto] of Object.entries(check.automatic))if(auto&&!Object.hasOwn(manual,code))manual[code]='';
      basis.imported=true;basis.importStart=Val.importStart(text,total,manual);
    }else if(basis.importStart)basis.importStart={...basis.importStart,values:{...basis.importStart.values,...fill.values}};
    if(fill.text)texts[key]=text;
    if(Object.keys(manual).length)values[key]=manual;
    bases[key]=basis;
    row.issues.push(...check.issues);
    return staged;
  }
  // Vaga livre: posição sem nome e sem lançamentos.
  function freeSlot({fleet,texts,values}){
    const used=(map,id,has)=>Object.keys(map).some(k=>k.startsWith('['+JSON.stringify(id)+',')&&has(map[k]));
    return fleet.ships.findIndex(s=>!s.name.trim()&&!used(texts,s.id,v=>v?.trim())&&!used(values,s.id,v=>Object.keys(v||{}).length));
  }
  function prepare(book,form,source){
    const data=JSON.parse(JSON.stringify(source.data)),{fleet,texts,values,bases,timelines}=data;
    const name=normalize(form.name);
    if(!name||name.length>100)throw Error('Confira o nome do navio.');
    const existing=form.target!=='new';
    let ship=fleet.ships.slice(0,fleet.count).find(s=>s.id===form.target);
    if(existing&&(!ship||normalize(ship.name)!==name))throw Error('O nome não é o do navio selecionado.');
    if(!existing){
      const slot=freeSlot(data);
      if(slot<0)throw Error('Já existem três navios. Finalize um para liberar a vaga.');
      ship={...book.ship,vos:{...book.ship.vos},name,berth:form.berth,imported:true,gangs:1,id:form.id,equipment:[]};
      fleet.ships[slot]=ship;fleet.count=Math.max(fleet.count,slot+1);
    }else{
      if(ship.vos?.voyage&&book.ship.vos?.voyage&&normalize(ship.vos.voyage)!==normalize(book.ship.vos.voyage))
        throw Error('Viagem diferente. Selecione outra operação ou crie uma nova.');
      if(ship.berth&&form.berth&&ship.berth!==form.berth)throw Error('O berço difere do cadastro. Confira a operação antes de juntar os horários.');
      ship.berth ||= form.berth;
      ship.side ||= book.ship.side;ship.loa ||= book.ship.loa;
      ship.vos={...book.ship.vos,...ship.vos};
      if(book.ship.predicted)ship.predicted={...ship.predicted,...book.ship.predicted};
      ship.equipment ||= [];
    }
    ship.vos ||= {};
    if(form.guess&&!existing&&book.groups.length)ship.vos.guess=form.guess;
    const rows=[],preview=new Map(),summary=[];
    const extra=Fro.prefs(ship.id).extra||{};
    const occupied=k=>texts[k]?.trim()||Object.keys(values[k]||{}).length||extra[k];
    const protectedHours=new Map();
    for(const key of new Set([...Object.keys(texts),...Object.keys(values),...Object.keys(extra)])){
      if(!occupied(key))continue;
      let parts;try{parts=JSON.parse(key);}catch{continue;}
      if(!Array.isArray(parts)||parts[0]!==ship.id)continue;
      const [,gang,date,shift,hour]=parts;
      const time=Per.stamp({date,shift,hour});
      if(!protectedHours.has(gang))protectedHours.set(gang,new Map());
      protectedHours.get(gang).set(time,Val.equipmentFor({equipment:ship.equipment[gang-1]},key));
    }
    for(const group of book.groups){
      const {gang}=group,choice=form.groups[gang];
      if(!choice.enabled)continue;
      const start=Per.stamp(choice);
      if(!choice.date||!choice.shift||!Number.isFinite(start)||dateAt(start)!==choice.date||+choice.date.slice(0,4)<1970||+choice.date.slice(0,4)>2200)
        throw Error('Informe a data e o primeiro período do '+gang+'° terno.');
      const groupKey=JSON.stringify([ship.id,gang]);
      const timeline=timelines[groupKey]||{initial:ship.equipment[gang-1]||'',changes:[]};
      const changes=new Map(timeline.changes.map(c=>[c.time,c.equipment]));
      const reserved=new Set(changes.keys());
      const kept=protectedHours.get(gang)||new Map();
      const equipmentAt=t=>{
        let best=-Infinity,value=timeline.initial;
        for(const [time,equipment] of changes)if(time<=t&&time>best){best=time;value=equipment;}
        return value;
      };
      const list=[];
      // Keep the original equipment at existing hours even when the import
      // fills gaps both before and after those hours.
      const boundaries=[...kept].sort((a,b)=>a[0]-b[0]);
      let boundary=0;
      function preserveUntil(limit){
        while(boundary<boundaries.length&&boundaries[boundary][0]<=limit){
          const [time,value]=boundaries[boundary++];
          if(equipmentAt(time)!==value)changes.set(time,value);
        }
      }
      for(const item of group.rows){
        if(choice.excluded.has(item.n))continue;
        const time=start+(item.block*6+item.hour)*hour;
        const row={...item,id:ship.id,time,...period(time),issues:[...item.issues]};
        row.key=Per.keyOf(row);row.skip=Boolean(occupied(row.key));
        list.push(row);rows.push(row);
        // Célula que não deu para ler: a hora entra sem ela e o aviso fica em Conferir VOS.
        if(item.bad?.length)(ship.vos.unread ||= {})[row.key]=item.bad;
        if(row.skip){
          const context={id:ship.id,gang,equipment:kept.get(time)||''},own=texts[row.key]||'';
          const site=Val.snapshot(context,row.key,own,Oco.summarizeOccurrences(own),true);
          row.issues=[];row.fill=missingIn(row,site,own);
          row.differs=differs(row,site);
          if(!row.fill)continue;
          row.skip=false;
          preview.set(row.key,complete(row,site,context,data));
          continue;
        }
        ship.vos.start ??= start;
        if(row.mph?.requested!=null){
          ship.vos.requests ||= {};
          ship.vos.requests[gang+'/'+row.date+'/'+row.shift] ??= row.mph.requested;
        }
        preserveUntil(time);
        const assigned=equipmentAt(time);
        if(reserved.has(time)&&row.equipment&&row.equipment!==assigned)row.issues.push('troca local preservada');
        const equipment=reserved.has(time)?assigned:row.equipment||assigned;
        if(equipment!==assigned)changes.set(time,equipment);
        if(item.after&&!reserved.has(time+hour)&&!kept.has(time+hour))changes.set(time+hour,item.after);
        const basis=excel.importBasis(equipment);
        if(row.mph)basis.mph=row.mph;
        const manual={...row.values},total=Oco.summarizeOccurrences(row.text);
        const staged={basis,values:manual,text:row.text};
        const check=Val.snapshot({id:ship.id,gang,equipment},row.key,row.text,total,true,staged);
        // An empty source time stays empty even if a phrase has a local default.
        for(const [code,auto] of Object.entries(check.automatic))if(auto&&!Object.hasOwn(manual,code))manual[code]='';
        basis.importStart=Val.importStart(row.text,total,manual);
        row.issues.push(...check.issues);
        if(row.text)texts[row.key]=row.text;
        if(Object.keys(manual).length)values[row.key]=manual;
        bases[row.key]=basis;
        preview.set(row.key,staged);
      }
      if(!list.length)continue;
      const limits=limitsOf(list,kept,bases);
      if(limits){
        const row=list[0];
        if(!preview.has(row.key)){
          const own=texts[row.key]||'',context={id:ship.id,gang,equipment:kept.get(row.time)||''};
          row.fill={values:{},driver:'',text:''};row.skip=false;
          preview.set(row.key,complete(row,Val.snapshot(context,row.key,own,Oco.summarizeOccurrences(own),true),context,data));
        }
        bases[row.key].mph={...bases[row.key].mph,...limits};
      }
      if(list.some(r=>!r.skip)){
        ship.gangs=Math.max(ship.gangs,gang);
        preserveUntil(Infinity);
        const before=new Map(timeline.changes.map(c=>[c.time,c]));
        timeline.changes=[...changes].sort((a,b)=>a[0]-b[0]).map(([time,equipment])=>before.get(time)?.equipment===equipment?before.get(time):{time,equipment});
        timelines[groupKey]=timeline;
      }
      const last=list.at(-1);
      let next=last.time+hour;
      while(kept.has(next))next+=hour;
      summary.push({gang,last,next,equipment:equipmentAt(next),added:list.filter(r=>!r.skip).length});
    }
    if(!rows.length&&book.groups.length)throw Error('Selecione pelo menos um terno e um horário.');
    if(!rows.length&&Number.isFinite(form.start))ship.vos.start ??= form.start;
    // Quem importa assume a partir da hora seguinte à última lançada pela equipe.
    const taken=Math.max(...rows.filter(r=>!r.skip&&!r.fill).map(r=>r.time));
    if(Number.isFinite(taken))ship.vos={...ship.vos,handover:Math.max(Number(ship.vos?.handover)||0,taken+hour)};
    return {ship,data,original:source.original,summary,rows,count:preview.size,filled:rows.filter(r=>r.fill).length,different:rows.filter(r=>r.differs||r.skip&&r.issues.length).length};
  }
  const launch=btn('Abrir VOS do Excel',()=>window.vosLink?.continueShip()??pick());launch.id='import-open';
  launch.title='Escolha a planilha ou arraste para qualquer lugar da tela';
  const picker=el('input');picker.type='file';picker.id='import-file';picker.hidden=true;picker.accept='.xlsm,.xlsx,.json';
  document.querySelector('#ships-view .ship-source').firstElementChild.replaceWith(launch,picker);
  let pickedFor;
  function pick(targetId){pickedFor=targetId;picker.value='';picker.click();}
  picker.onchange=()=>openFile(picker.files[0],null,pickedFor);

  // Início do 1º período do navio no site, ou null se ele ainda não tem lançamentos.
  function firstPeriod(data,id){
    const ship=data.fleet.ships.find(s=>s.id===id);
    if(!ship)return null;
    if(Number.isFinite(ship.vos?.start))return ship.vos.start;
    let first=Infinity;
    for(const part of [data.texts,data.values])for(const [key,value] of Object.entries(part)){
      if(!(typeof value==='string'?value.trim():Object.keys(value||{}).length))continue;
      let parts;try{parts=JSON.parse(key);}catch{continue;}
      if(!Array.isArray(parts)||parts[0]!==id)continue;
      const t=Per.stamp({date:parts[2],shift:parts[3],hour:0});
      if(Number.isFinite(t))first=Math.min(first,t);
    }
    return first<Infinity?first:null;
  }
  // Aviso no rodapé: o que abriu, onde o Ctrl+S grava e o que dá para fazer com isso.
  function say(message,lines=[],actions=[],bad=false){
    document.querySelector('.imp-toast')?.remove();
    const toast=el('div','','imp-toast');toast.setAttribute('role',bad?'alert':'status');
    toast.append(el('strong',message));document.body.append(toast);
    let timer;const last=ms=>{clearTimeout(timer);timer=setTimeout(()=>toast.remove(),ms);};
    toast.add=(list,buttons=[])=>{
      for(const text of list)if(text)toast.append(el('span',text));
      for(const [name,run] of buttons)toast.append(btn(name,()=>{toast.remove();run();}));
      last(toast.querySelector('button')?14000:5000);
    };
    // Não some enquanto o ponteiro ou o teclado estiver no aviso.
    for(const name of ['pointerenter','focusin'])toast.addEventListener(name,()=>clearTimeout(timer));
    for(const name of ['pointerleave','focusout'])toast.addEventListener(name,()=>last(5000));
    toast.add(lines,actions);
    return toast;
  }

  // ---------- Abrir direto: o que faltar na planilha vem do melhor palpite e fica
  // para conferir depois. Nada aqui impede o navio de abrir. ----------
  function nameFrom(file){
    const parts=file.name.replace(/\.xls[xm]$/i,'').replace(/\(\d+\)/g,' ').replace(/_/g,' ').replace(/^\s*VOS\b[\s-]*/i,'').split(/\s+-\s+/);
    return parts.map(s=>s.trim()).find(s=>/[a-z]{3}/i.test(s)&&!/^(VOS|BASE|C[OÓ]PIA|PREENCHID|CORRIGID|BACKUP|NOVO|FINAL|PASTA|PLANILHA|\d+[A-Z]{0,2}$)/i.test(s))||'';
  }
  // Quantos valores do arquivo batem com o que já está no site, se a linha 19 for "start".
  function agreement(book,data,id,start){
    let n=0;
    for(const g of book.groups)for(const r of g.rows){
      const own=data.values[Per.keyOf({id,gang:g.gang,...period(start+(r.block*6+r.hour)*hour)})];
      if(own)for(const code of ['LOAD','DISCH'])if(own[code]&&r.values[code]!=null)n+=+own[code]===+r.values[code]?1:-1;
    }
    return n;
  }
  function destination(book,file,data,targetId){
    const {fleet}=data,active=fleet.ships.slice(0,fleet.count).filter(s=>s.name.trim());
    const voyage=s=>normalize(s?.vos?.voyage||''),trip=voyage(book.ship),clash=s=>voyage(s)&&trip&&voyage(s)!==trip;
    const written=normalize(book.ship.name),chosen=active.find(s=>s.id===targetId);
    if(chosen&&!clash(chosen)&&(!written||normalize(chosen.name)===written))return {name:normalize(chosen.name),ship:chosen};
    const name=written||normalize(nameFrom(file))||Nav.noName;
    const same=active.filter(s=>normalize(s.name)===name&&!clash(s)&&(name!==Nav.noName||agreement(book,data,s.id,firstPeriod(data,s.id)??0)>0));
    return {name,ship:same.find(s=>voyage(s)===trip)||same[0]||null};
  }
  function common(list){
    const counts=new Map();for(const v of list)counts.set(v,(counts.get(v)||0)+1);
    return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  }
  // Data e escala da linha 19: FIRST CNTR, horários do navio, 1º período no site e, sem
  // nada disso, a hora em que o arquivo foi salvo. Uma data impossível perde para a próxima.
  function startOf(book,file,data,ship){
    const span=6*hour,groups=book.groups,vos=book.ship.vos||{},iso=v=>v?Date.parse(v+'Z'):NaN;
    const saved=file.lastModified?file.lastModified-new Date(file.lastModified).getTimezoneOffset()*60000:Infinity;
    const shift=common(groups.map(g=>g.shift).filter(Boolean)),slot=t=>{const h=Math.floor(t/hour)*hour;return h-period(h).hour*hour;};
    const range=list=>({block:Math.min(...list.map(g=>g.rows[0].block)),last:Math.max(...list.map(g=>g.rows.at(-1).block*6+g.rows.at(-1).hour))});
    const all=groups.length?range(groups):{block:0,last:0};
    const arrival=Math.min(...[iso(vos.C12),iso(vos.C13)].filter(Number.isFinite)),moved=[iso(vos.C14),iso(vos.C13)].find(Number.isFinite);
    const fits=(t,{block,last}=all)=>Number.isFinite(t)&&t+last*hour<=saved+2*hour&&!(t+(block+1)*span<=arrival);
    const typed=g=>g.fromGang&&g.date&&g.shift?Per.stamp({date:g.date,shift:g.shift,hour:0}):NaN;
    const first=common(groups.filter(g=>g.shift===shift).map(typed).filter(Number.isFinite))??NaN;
    const vessel=moved==null||!Number.isFinite(moved)?NaN:shift?Per.stamp({date:window.vosWorkbook.firstDate(moved,shift,all.block),shift,hour:0}):slot(moved)-all.block*span;
    let site=ship?firstPeriod(data,ship.id)??NaN:NaN;
    if(shift&&Number.isFinite(site)&&period(site).shift!==shift)site=NaN;
    const known=[first,vessel,site].filter(Number.isFinite);
    let start=known.find(t=>fits(t))??known[0];
    // Navio que já está no site: vale a data em que os valores dos dois lados batem.
    if(ship){
      const best=known.map(t=>[agreement(book,data,ship.id,t),t]).sort((a,b)=>b[0]-a[0])[0];
      if(best?.[0]>0)start=best[1];
    }
    const guessed=start==null;
    if(guessed){
      const end=(Number.isFinite(saved)?saved:Per.stamp(Per.brasilia()))-all.last*hour;
      start=slot(end);
      while(shift&&period(start).shift!==shift)start-=span;
    }
    const main=period(start),place={};
    for(const g of groups){
      let own=start;
      if(g.shift&&g.shift!==main.shift){own=Per.stamp({date:main.date,shift:g.shift,hour:0});if(own-start>12*hour)own-=24*hour;else if(start-own>12*hour)own+=24*hour;}
      // Aba que começa em outro dia, com o próprio FIRST CNTR, fica onde ela diz.
      if(start===first&&fits(typed(g),range([g])))own=typed(g);
      const p=period(own);place[g.gang]={date:p.date,shift:p.shift,enabled:true,excluded:new Set()};
    }
    return {start,guessed,shift:!!shift,groups:place,moved:Number.isFinite(first)&&first!==start?first:null};
  }
  const hasRoom=data=>freeSlot(data)>=0;
  async function openFile(file,handle,targetId){
    if(!file)return;
    const turn=++token;
    if(/\.json$/i.test(file.name))return window.vosSafety?.restoreFile(file);
    say('Abrindo '+file.name+'…');
    let book;
    try{book=await window.vosWorkbook.read(file,{blank:true});}
    catch(e){return turn===token?wrongFile(file,e,targetId):undefined;}
    if(turn===token)return enter(book,file,handle,targetId);
  }
  // Não é uma planilha VOS: um MoveEvent vai direto para a tela dele.
  async function wrongFile(file,e,targetId){
    const turn=token;
    if(await window.vosWorkbook.kind(file)==='sheet'){
      let moves=false;try{await window.vosAutomatic.readFiles([file]);moves=true;}catch{}
      if(turn!==token)return;
      if(moves){
        if(!Fro.fleet().length)return say('Este arquivo é um MoveEvent do N4',['Abra ou cadastre o navio antes.'],[],true);
        say('Este arquivo é um MoveEvent do N4',['Aberto em Importar N4.']);
        return window.vosAutomatic.inline(targetId||window.vosAssistant.ship()?.id,[file]);
      }
    }
    say('Não deu para abrir '+file.name,[e.name==='Error'?e.message:'Confira se o arquivo está salvo e sem senha.'],[['Escolher outro',()=>launch.click()]],true);
  }
  function enter(book,file,handle,targetId){
    let source,to;
    try{source=snapshot();to=destination(book,file,source.data,targetId);}catch(e){return say('Não deu para abrir',[e.message],[],true);}
    if(!book.groups.length&&!book.ship.name.trim())
      return say('Esta planilha está em branco',['Cadastre o navio em + Novo navio. Baixar VOS já gera a planilha dele.'],[],true);
    if(!to.ship&&!hasRoom(source.data))return makeRoom(to.name,source.data.fleet,()=>enter(book,file,handle,targetId));
    const slot=startOf(book,file,source.data,to.ship);
    return settle({book,file,handle,targetId,slot,form:{id:crypto.randomUUID?.()||'import-'+Date.now(),name:to.name,target:to.ship?.id||'new',
      berth:to.ship?.berth||window.vosBerth.code(book.ship.berth),groups:slot.groups,start:slot.start,guess:slot.guessed?{start:slot.start,shift:slot.shift}:null}},source);
  }
  // Grava, abre o navio na hora seguinte à última lançada e conta o que aconteceu.
  function settle(job,source=snapshot()){
    const {book,file,handle,form,slot}=job;
    let plan;
    job.left??=leaving;leaving=null;
    const before=Object.fromEntries([...Object.values(keys),'vos-lancamentos-v1'].map(k=>[k,localStorage.getItem(k)]));
    const old=source.data.fleet.ships.find(s=>s.id===form.target),existed=old&&JSON.parse(JSON.stringify(old));
    try{
      plan=prepare(book,form,source);
      if(plan.count||JSON.stringify(plan.data.fleet)!==before[keys.fleet])commit(plan);
    }catch(e){
      const back=job.left&&window.vosEstado.reopenShip(job.left);
      return say('Não deu para abrir '+(form.name||file.name),[e.message],[back?['Tentar de novo',()=>openFile(file,handle)]:['Ajustar',()=>showPreview(job)]],true);
    }
    const {ship,summary,rows,count,filled}=plan,fresh=summary.filter(s=>s.added);
    const target=[...(fresh.length?fresh:summary)].sort((a,b)=>b.last.time-a.last.time)[0];
    if(existed&&!count)window.vosEstado.resumeShip(ship);
    else api.open(ship,target?{...period(target.next),gang:target.gang}:{...period(ship.vos?.start??Per.stamp(Per.brasilia())),gang:1});
    const done={job,ship,existed,before,after:Object.fromEntries([keys.texts,keys.values].map(k=>[k,localStorage.getItem(k)]))};
    const {plural}=window.vosComum,added=count-filled;
    const lines=[[added&&plural(added,existed?'horário novo':'horário',existed?'horários novos':'horários')+(existed?'':' até '+(target?when(target.last.time):'')),filled&&plural(filled,'completado','completados')]
      .filter(Boolean).join(' · ')||(existed?'Nada novo na planilha.':'Planilha ainda sem lançamentos.')];
    const other=plan.different,unread=rows.reduce((n,r)=>n+(r.bad?.length||0),0);
    if(other)lines.push(plural(other,'hora tem','horas têm')+' valores diferentes no Excel. Ficou o do site.');
    if(slot?.guessed&&book.groups.length&&!existed)lines.push('A planilha não tem data. Usei '+Per.dateLabel(slot.start)+' no 1º período.');
    else if(slot?.moved!=null)lines.push('O FIRST CNTR não combina com o navio. Usei '+Per.dateLabel(slot.start)+' no 1º período.');
    if(unread)lines.push(plural(unread,'campo ilegível ficou','campos ilegíveis ficaram')+' em Conferir VOS.');
    if(book.warnings.length)lines.push(plural(book.warnings.length,'linha só tinha campo ilegível e não entrou','linhas só tinham campos ilegíveis e não entraram')+'.');
    const actions=[['Desfazer',()=>revert(done)],['Ajustar',async()=>{if(await revert(done,true))showPreview(job,()=>settle(job));}]];
    const toast=say(ship.name+' aberto',lines,actions);
    if(book.sixth)toast.add([plural(book.sixth,'hora do 6º terno ficou','horas do 6º terno ficaram')+' de fora. O site trabalha com cinco ternos.']);
    // O modelo antigo só é lido: gravar nele mexeria nas contas que ele tem no lugar de TROCA, SAIU e ENTROU.
    if(book.old){toast.add(['Planilha do modelo antigo. Ela não muda: Baixar VOS gera uma no modelo atual.']);return done;}
    if(!/\.xlsm$/i.test(file.name)||!window.vosLink)return done;
    const starts=Object.values(form.groups).filter(g=>g.enabled!==false).map(g=>({date:g.date,shift:g.shift}));
    if(!starts.length)starts.push(period(form.start??ship.vos?.start??Per.stamp(Per.brasilia())));
    done.link=window.vosLink.offer(ship,file,handle,starts).then(result=>{
      if(result&&toast.isConnected)toast.add([result.text],result.keep?[[result.keep.name,async()=>say(ship.name,[await result.keep.run()])]]:[]);
      return result;
    });
    return done;
  }
  // Desfaz a abertura inteira: horários, cadastro e planilha voltam ao que eram.
  async function revert({job,ship,existed,before,after,link},quiet=false){
    if(Object.entries(after).some(([k,v])=>localStorage.getItem(k)!==v)){
      say('Você já lançou depois de abrir',['Para voltar tudo, use Dados e backup e escolha a cópia "Antes de abrir a planilha".'],[],true);return false;
    }
    const undoLink=(await link)?.undo;
    const get=k=>JSON.parse(before[k]||'{}');
    for(const [k,raw] of Object.entries(before))if(k!==keys.fleet)raw==null?localStorage.removeItem(k):localStorage.setItem(k,raw);
    excel.applyImport(get(keys.values),get(keys.bases),get(keys.timelines));api.applyImport(get(keys.texts));
    if(existed){
      const blank=Object.fromEntries(Object.keys(Fro.fleet().find(s=>s.id===ship.id)||{}).map(k=>[k,undefined]));
      window.vosEstado.updateShip(ship.id,{...blank,...existed});
      await undoLink?.();window.vosEstado.resumeShip(existed);
    }else{window.vosEstado.removeShip(ship.id,false);window.vosEstado.showView('ships');}
    window.dispatchEvent(new StorageEvent('storage',{key:'vos-lancamentos-v1'}));
    const returned=!quiet&&!existed&&job.left&&window.vosEstado.reopenShip(job.left)&&Fro.fleet().find(s=>s.id===job.left)?.name;
    if(!quiet)say('Desfeito',[existed?existed.name+' voltou ao que era.':ship.name+' saiu da lista'+(returned?' e '+returned+' voltou':'')+'.']);
    return true;
  }

  // ---------- Janela única: vaga para o quarto navio e ajustes da abertura ----------
  const dialog=el('dialog','','av-dialog');dialog.id='import-dialog';dialog.setAttribute('aria-labelledby','import-title');
  dialog.innerHTML='<form><div class="av-form-head"><div class="av-split"><h2 id="import-title"></h2><button type="button" class="av-close" aria-label="Fechar">×</button></div><small id="import-source"></small></div><div class="av-form-body" id="import-body"></div><div class="av-actions"><span role="alert" id="import-error" class="av-error"></span><button type="button" id="import-cancel">Cancelar</button><button type="submit" class="av-primary" id="import-confirm">Abrir navio</button></div></form>';
  document.body.append(dialog);
  const body=$('import-body'),error=$('import-error'),confirm=$('import-confirm');
  let token=0,cancelled=null;
  dialog.querySelector('.av-close').onclick=$('import-cancel').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{const back=cancelled;cancelled=null;body.replaceChildren();error.textContent='';dialog.querySelector('form').onsubmit=null;back?.();});
  const field=(title,node)=>{
    const wrap=el('label','','av-field');wrap.append(el('span',title),node);return wrap;
  };
  const input=(id,value,type='text')=>{
    const node=el('input');node.type=type;node.id=id;node.value=value;return node;
  };
  const select=(id,choices)=>{
    const node=el('select');node.id=id;
    for(const [key,name] of choices)node.add(new Option(name,key));
    return node;
  };
  // Navio que saiu para dar lugar: volta se a abertura for desfeita.
  let leaving=null;
  function makeRoom(name,fleet,next){
    document.querySelector('.imp-toast')?.remove();
    $('import-title').textContent='Qual navio sai para '+name+' entrar?';
    $('import-source').textContent='Cabem três por vez. O que sair vai para Finalizados, com tudo salvo, e pode voltar.';
    confirm.hidden=true;error.textContent='';
    const list=el('div','','imp-room');
    for(const s of fleet.ships.slice(0,fleet.count)){
      const last=Reg.records(s).at(-1),b=btn('',()=>{
        dialog.close();
        if(window.vosEstado.removeShip(s.id,true)){leaving=s.id;next();}
      });
      b.append(el('strong',s.name),el('small',last?'Último lançamento em '+when(last.time):'Sem lançamentos'));list.append(b);
    }
    body.replaceChildren(list);dialog.showModal();
  }
  function showPreview(job,cancel){
    const {book,file,form}=job,source=snapshot(),fleet=source.data.fleet;
    document.querySelector('.imp-toast')?.remove();cancelled=cancel||null;
    $('import-title').textContent='Ajustar a abertura';$('import-source').textContent=file.name;confirm.hidden=false;
    body.replaceChildren();
    const name=input('import-name',form.name===Nav.noName?'':form.name),berth=window.vosBerth.input(form.berth);berth.id='import-berth';
    name.required=true;name.maxLength=100;name.placeholder='Nome do navio';name.setAttribute('list','ship-suggestions');
    const target=select('import-target',[]);
    const header=el('div','','imp-fields');
    header.append(field('Navio',name),field('Berço',berth),field('Destino',target));
    function targets(){
      const matches=fleet.ships.slice(0,fleet.count).filter(s=>s.name.trim()&&normalize(s.name)===normalize(name.value));
      target.replaceChildren();
      const voyage=s=>normalize(s?.vos?.voyage||''),other=s=>voyage(s)&&voyage(book.ship)&&voyage(s)!==voyage(book.ship);
      for(const ship of matches.filter(s=>!other(s)))target.add(new Option('Completar '+ship.name+' · '+(ship.berth?'berço '+window.vosBerth.label(ship.berth):'sem berço'),ship.id));
      target.add(new Option('Criar nova operação','new'));
    }
    targets();
    if([...target.options].some(o=>o.value===form.target))target.value=form.target;
    const choose=el('div','','imp-groups'),result=el('div','','imp-result'),controls={};
    let berthTyped=false;
    body.append(header,el('h3','Primeiro período de cada aba'),el('small','É a data do bloco que começa na linha 19, mesmo que os primeiros horários estejam vazios.'),choose,result);
    for(const group of book.groups){
      const g=group.gang,row=el('div','','imp-group'),now=form.groups[g]||{};
      const enabled=input('import-use-'+g,'','checkbox');enabled.checked=now.enabled!==false;
      const lab=el('label','','av-check');lab.append(enabled,el('strong',window.vosEstado.gangLabel(g)));
      const date=input('import-date-'+g,now.date||group.date,'date');
      const shift=select('import-shift-'+g,[['','Selecione'],[7,'07–13'],[13,'13–19'],[19,'19–01'],[1,'01–07']]);shift.value=now.shift||group.shift||'';
      date.setAttribute('aria-label','Data do primeiro período do '+g+'° terno');shift.setAttribute('aria-label','Primeiro período do '+g+'° terno');
      const count=el('small',group.rows.length+(group.rows.length===1?' horário':' horários'));
      const align=el('div','','imp-align');align.hidden=true;
      controls[g]={enabled,date,shift,align,excluded:new Set(now.excluded||[]),fileShift:group.shift||''};
      row.append(lab,count,date,shift);choose.append(row);
      if(book.groups.length>1)
        row.append(btn('Aplicar aos demais',()=>{for(const c of Object.values(controls)){c.date.value=date.value;c.shift.value=shift.value;}update();}));
      const details=el('details','','imp-lines');details.append(el('summary','Conferir e selecionar horários'));
      for(const item of group.rows){
        const line=el('label'),box=input('import-row-'+g+'-'+item.n,'','checkbox');box.checked=!controls[g].excluded.has(item.n);
        const label=el('span'),info=el('span'),numbers=Object.entries(item.values).map(([k,v])=>k+' '+v).join(' · ');
        info.append(label,el('small',numbers),el('small',item.text));
        line.append(box,info);details.append(line);
        box.onchange=()=>{if(box.checked)controls[g].excluded.delete(item.n);else controls[g].excluded.add(item.n);update();};
        item.label=label;
      }
      choose.append(align,details);
      enabled.onchange=()=>{date.disabled=shift.disabled=details.hidden=!enabled.checked;update();};
      date.onchange=shift.onchange=update;
    }
    // A data escolhida não é a do 1º período do navio: os horários entrariam em outro período.
    function checkStart(c){
      const first=firstPeriod(source.data,target.value),chosen=Per.stamp({date:c.date.value,shift:+c.shift.value,hour:0});
      c.align.replaceChildren();
      c.align.hidden=first==null||!c.enabled.checked||!c.date.value||!c.shift.value||!Number.isFinite(chosen)||chosen===first;
      if(c.align.hidden)return;
      const slot=period(first),name=Per.dateLabel(first)+' · '+c.shift.querySelector('option[value="'+slot.shift+'"]').textContent;
      c.align.append(el('span','No site, o 1º período deste navio é '+name+'. Com a data escolhida, os horários entram em outro período.'));
      if(!c.fileShift||c.fileShift===slot.shift)
        c.align.append(btn('Usar '+name,()=>{c.date.value=slot.date;c.shift.value=slot.shift;update();}));
    }
    let next,delay;
    dialog.addEventListener('close',()=>clearTimeout(delay),{once:true});
    function update(){
      clearTimeout(delay);result.replaceChildren();error.textContent='';confirm.disabled=true;next=null;
      const joining=fleet.ships.find(s=>s.id===target.value),groups={};
      for(const group of book.groups){
        const g=group.gang,ctrl=controls[g];
        checkStart(ctrl);
        const choice=groups[g]={date:ctrl.date.value,shift:+ctrl.shift.value,enabled:ctrl.enabled.checked,excluded:ctrl.excluded};
        for(const item of group.rows){
          const time=Per.stamp(choice)+(item.block*6+item.hour)*hour;
          item.label.textContent='Linha '+item.n+' · '+(choice.shift&&Number.isFinite(time)?when(time)+' · ':'')+eq(item.equipment);
          item.label.parentElement.querySelectorAll('.imp-note').forEach(n=>n.remove());
        }
      }
      const start=Object.values(groups).filter(g=>g.enabled&&g.date&&g.shift).map(g=>Per.stamp({...g,hour:0}))[0]??form.start;
      const draft={...form,name:name.value,berth:!berthTyped&&joining?.berth||window.vosBerth.code(berth.value),target:target.value,groups,start,guess:null};
      let plan;
      try{plan=prepare(book,draft,source);}catch(e){error.textContent=e.message;return;}
      const {summary,rows,count,filled}=plan,kept=rows.length-count;
      const title=el('div','','av-split');title.append(el('h3','O que vai entrar'),el('strong',[(count-filled||!filled)&&(count-filled)+' para importar',filled&&filled+' para completar',(kept||!filled)&&kept+' já salvos'].filter(Boolean).join(' · ')));
      result.append(title);
      if(kept||filled)result.append(el('small','O que já está preenchido no site não muda.'+(filled?' Nessas horas entram só os campos vazios.':'')));
      for(const row of rows){
        const other=row.differs,keep=other?' Mantém o do site; no Excel está '+other+'.':'';
        const issues=row.issues.join(' · ');
        const note=row.skip?'Já salvo no site. Será mantido.'+keep+(issues?' '+issues[0].toUpperCase()+issues.slice(1)+'.':''):issues;
        if(row.fill){
          const parts=[...Object.entries(row.fill.values).map(([k,v])=>k+' '+v),row.fill.driver&&'DRIVER '+row.fill.driver,row.fill.text&&'observações'].filter(Boolean);
          row.label.parentElement.append(el('small','Completa '+parts.join(' · ')+'.'+keep,'imp-note imp-fill'));
        }
        if(note)row.label.parentElement.append(el('small',note,'imp-note'));
      }
      const grid=el('div','','imp-table');
      for(const text of ['Terno','Equipamento','Último no arquivo','Novos'])grid.append(el('small',text));
      for(const s of summary)grid.append(el('b',s.gang+'°'),el('span',eq(s.last.equipment)),el('span',when(s.last.time)),el('span',s.added));
      if(summary.length)result.append(grid);
      next=draft;confirm.disabled=false;
    }
    name.oninput=()=>{targets();confirm.disabled=true;clearTimeout(delay);delay=setTimeout(update,180);};
    berth.addEventListener('input',()=>{berthTyped=true;});berth.oninput=target.onchange=update;
    dialog.querySelector('form').onsubmit=event=>{
      event.preventDefault();if(!next||confirm.disabled)return;
      const form=next;cancelled=null;dialog.close();
      settle({...job,form,slot:null});
    };
    update();dialog.showModal();
  }
  window.vosImport={openFile,pick};
})();
