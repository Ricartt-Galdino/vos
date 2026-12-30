(()=>{
  'use strict';
  const Fro=window.vosFrota,Est=window.vosEstado;
  const Oco=window.vosOcorrencias,Per=window.vosPeriodo,Val=window.vosValores;
  const P=window.vosAssistant,N=window.vosMoves,E=window.vosExcel,R=window.vosRecords,S=window.vosSaidas;
  const {el,btn}=window.vosComum,{label}=P,hour=3600000;
  const page=document.getElementById('automatic-view');
  const {clock}=window.vosComum;
  const equipment=s=>s.replace(/(\d+)$/,' $1');
  // Older drafts use date:shift:hour and cannot be attributed to a ship.
  const stampKey=key=>{
    const r=Per.decode(key);
    return r&&{...r,key,time:Per.stamp(r)};
  };
  const sorted=list=>list.slice().sort((a,b)=>a.t-b.t);
  const count=(events,code)=>events.filter(e=>e.code===code).length;
  const current=(ship,r)=>Val.equipmentFor({id:ship.id,gang:r.gang,equipment:ship.equipment?.[r.gang-1]||''},Per.keyOf(r));
  const fields=['time','code','equipment','unit','from','to','visit','eventId','eventType','exclude'];
  async function readFiles(files){
    const records=[],cranes=new Map(),visits=new Set(),positions=new Set();
    let epoch,signature,map;
    for(const file of files){
      let found=false;
      for(const table of await window.vosWorkbook.moves(file)){
        const i=table.rows.slice(0,20).findIndex(row=>Object.values(row).some(x=>/^crane che$/i.test(String(x).trim())));
        if(i<0)continue;
        const columns={};
        for(const [name,,pattern] of N.fields){
          const col=Object.entries(table.rows[i]).find(([,text])=>pattern.test(String(text).trim().toUpperCase()));
          if(col)columns[name]=col[0];
        }
        if(!fields.slice(0,6).every(k=>columns[k]))continue;
        const layout=fields.filter(k=>columns[k]).join(',');
        if(signature&&(layout!==signature||epoch!==table.epoch))throw Error('Há formatos diferentes. Importe um arquivo por vez.');
        signature=layout;epoch=table.epoch;
        map=Object.fromEntries(fields.filter(k=>columns[k]).map(k=>[k,k]));
        for(const row of table.rows.slice(i+1)){
          const item=Object.fromEntries(Object.keys(map).map(k=>[k,row[columns[k]]]));
          records.push(item);
          if(map.exclude&&!/^(no|n|false|não|nao|0)$/i.test(String(item.exclude).trim()))continue;
          const id=N.craneCode(item.equipment),time=N.parseDate(item.time,epoch);
          if(item.visit)visits.add(String(item.visit).trim().toUpperCase());
          for(const slot of [item.from,item.to]){
            const match=/^V-(.+)-\d{6,7}$/i.exec(String(slot).trim());
            if(match)positions.add(match[1].toUpperCase());
          }
          if(!id||!Number.isFinite(time))continue;
          if(!cranes.has(id))cranes.set(id,{id,eq:N.suggestion(id),times:new Set(),first:time,last:time,moves:[]});
          const c=cranes.get(id);
          c.first=Math.min(c.first,time);c.last=Math.max(c.last,time);c.times.add(Math.floor(time/hour)*hour);
          const place=[item.from,item.to].map(slot=>/^V-.+-(\d{2,3})\d{4}$/i.exec(String(slot).trim())).find(Boolean);
          c.moves.push({t:time,bay:place?String(+place[1]):''});
        }
        found=true;
      }
      if(!found)throw Error(file.name+' · Selecione o MoveEvent com Crane CHE, From Position e To Position. Para outros formatos, use Lançamentos → Mais → Outros formatos N4.');
    }
    if(!visits.size)for(const pos of positions)visits.add(pos);
    if(visits.size>1)throw Error('Há viagens diferentes. Escolha arquivos de uma única viagem.');
    if(!cranes.size||cranes.size>30)throw Error('Confira as colunas de horário, equipamento e exclusão.');
    return {records,cranes,epoch,map,visit:[...visits][0]};
  }
  function matches(ship,c){
    const gangs=new Set();
    for(const t of c.times){
      const ids=[];
      for(let g=1;g<=5;g++)if(current(ship,Per.period(ship.id,g,t))===c.eq)ids.push(g);
      // Dois ternos na mesma hora só com SAIU, ENTROU ou TROCA lançado.
      if(!c.eq||!ids.length||ids.length>1&&!ids.some(g=>Val.mphData(Per.keyOf(Per.period(ship.id,g,t)))?.change))return '';
      for(const g of ids)gangs.add(g);
    }
    return gangs.size===1?[...gangs][0]:'auto';
  }
  // Terno dos guindastes de uma troca: o do que estava antes; senão, o das horas em que um deles já aparece.
  function jointGang(ship,cranes){
    const own=matches(ship,cranes[0]);
    if(Number(own))return own;
    const gangs=new Set();
    for(const c of cranes)for(const t of c.times)for(let g=1;g<=5;g++)
      if(cranes.some(x=>x.eq===current(ship,Per.period(ship.id,g,t))))gangs.add(g);
    return gangs.size===1?[...gangs][0]:'';
  }
  // Reuse an observed link only when the target hours are still unassigned.
  function recentGang(ship,c,events){
    if(!c.eq)return '';
    const first=Math.floor(c.first/hour)*hour;
    let last=0,gang=0;
    for(const [key,list] of Object.entries(events)){
      const r=Per.decode(key);
      if(r?.id!==ship.id||r.gang>5||!list.some(e=>e.eq===c.eq))continue;
      const t=Per.stamp(r);
      if(t>first||first-t>6*hour||t<last)continue;
      gang=t===last&&gang!==r.gang?0:r.gang;last=t;
    }
    if(!gang)return '';
    for(const t of c.times)for(let n=1;n<=5;n++){
      const eq=current(ship,Per.period(ship.id,n,t));
      if(eq&&(n===gang?eq!==c.eq:eq===c.eq))return '';
    }
    return gang;
  }
  // ---- Troca de guindaste ----
  // Um guindaste para e outro segue. Sozinho, o VOS só desconfia quando a bay é a mesma e nenhum dos
  // dois aparece do outro lado da troca; se a pessoa pôs os dois no mesmo terno, basta a ordem.
  function swaps(ship,input){
    const list=[],cranes=[...input.cranes.values()].filter(c=>c.eq&&c.gang!=='skip'),resolve=Fro.bayFor(ship.id);
    const at=(c,h)=>c.moves.filter(m=>m.t>=h&&m.t<h+hour).sort((a,b)=>a.t-b.t);
    for(const b of cranes)for(const h of [...b.times].sort((x,y)=>x-y))for(const a of cranes){
      if(a===b||a.eq===b.eq)continue;
      const inside=at(a,h),own=at(b,h),before=inside.length?inside:at(a,h-hour);
      if(!before.length||before.at(-1).t>own[0].t)continue;
      const linked=Number(a.gang)>0&&a.gang===b.gang,alone=!at(b,h-hour).length&&(!inside.length||!at(a,h+hour).length);
      const same=own[0].bay&&resolve(own[0].bay)===resolve(before.at(-1).bay);
      if(inside.length?!(linked||alone&&same):!(alone&&same))continue;
      const minute=inside.length?Math.max(1,Math.floor((own[0].t-h)/60000)):0;
      list.push({id:a.eq+'>'+b.eq+'@'+h,first:a.eq,second:b.eq,time:h,minute,bay:same?resolve(own[0].bay):'',stop:before.at(-1).t,start:own[0].t,linked});
    }
    // Quem já trabalhava em outro lugar pode ter vindo de outro terno: isso é pergunta de saidas.js.
    const came=s=>[...input.cranes.values()].find(c=>c.eq===s.second).moves.some(m=>m.t<s.start);
    return list.filter(s=>s.linked||!came(s)||list.some(o=>o.first===s.second&&o.start<s.start));
  }
  // Troca já lançada no VOS não é perguntada de novo. Dois ternos já importados também respondem.
  function known(ship,s){
    const events=JSON.parse(localStorage.getItem('vos-n4-moves-v1')||'{}');
    const gangOf=(eq,t)=>[1,2,3,4,5].find(gang=>events[Per.keyOf(Per.period(ship.id,gang,t))]?.some(e=>e.eq===eq));
    for(let gang=1;gang<=5;gang++){
      const r=Per.period(ship.id,gang,s.time),mph=Val.mphData(Per.keyOf(r));
      if(s.minute&&mph?.change==='TROCA'&&mph.second===s.second&&current(ship,r)===s.first){s.minute=mph.changeMinute;return true;}
      if(!s.minute&&gangOf(s.second,s.time)===gang&&gangOf(s.first,s.time-hour)===gang)return true;
    }
    const a=gangOf(s.first,s.minute?s.time:s.time-hour),b=gangOf(s.second,s.time);
    return a&&b&&a!==b?false:undefined;
  }
  // Trocas por hora deste navio: as já lançadas e as confirmadas agora.
  function swapHours(ship,input,data){
    const map=new Map();
    for(const [k,basis] of Object.entries(data.bases)){
      if(basis?.mph?.change!=='TROCA'||!basis.mph.second)continue;
      const r=stampKey(k);if(r?.id!==ship.id)continue;
      map.set(k,{first:current(ship,r),second:basis.mph.second,minute:basis.mph.changeMinute});
    }
    for(const s of input.swaps||[]){
      const gang=S.gangAt(input,s.second,s.start);
      if(s.yes&&s.minute&&gang)map.set(Per.keyOf(Per.period(ship.id,gang,s.time)),{first:s.first,second:s.second,minute:s.minute});
    }
    return map;
  }
  function preview(ship,input){
    const aliases=new Map(),assignments=new Map(),used=new Set();
    for(const c of input.cranes.values()){
      if(c.gang==='skip'){aliases.set(c.id,'');continue;}
      if(!c.eq||!c.gang)throw Error('Escolha o equipamento e o terno de '+(c.eq?equipment(c.eq):c.id)+'.');
      if(used.has(c.eq))throw Error('Equipamento repetido. Confira os vínculos do N4.');
      used.add(c.eq);aliases.set(c.id,c.eq);
      if(c.gang!=='auto')assignments.set(c.id,t=>S.gangAt(input,c.eq,t));
    }
    for(const s of input.changes||[])if(s.yes&&s.kind==='T'&&used.has(s.eq)&&!S.target(input,s))throw Error('Escolha para qual terno o '+equipment(s.eq)+' foi às '+clock(s.start)+'.');
    if(!used.size)throw Error('Vincule pelo menos um equipamento.');
    const saved=P.snapshot().data,hours=swapHours(ship,input,saved),{cuts,swaps:arrivals,leaves}=S.plan(ship,input);
    for(const [k,swap] of arrivals)hours.set(k,swap);
    for(const k of hours.keys())cuts.delete(k);
    const known=new Map(cuts);
    for(const [k,basis] of Object.entries(saved.bases))if(/^(SAIU|ENTROU)$/.test(basis?.mph?.change||'')&&stampKey(k)?.id===ship.id&&!known.has(k)&&!hours.has(k))
      known.set(k,{eq:current(ship,stampKey(k)),change:basis.mph.change,minute:basis.mph.changeMinute});
    const result=N.prepare(ship,input.records,input.map,input.epoch,'',aliases,assignments,hours,known,input.every||input.records);
    const seen=new Set(refused(ship));result.changes=result.changes.filter(c=>!seen.has(c.id));
    result.leaves=leaves;
    const {data}=result.plan,groups=result.groups;
    // Hora importada antes também recebe o SAIU, o ENTROU ou a TROCA confirmados agora.
    for(const k of [...cuts.keys(),...arrivals.keys()])if(data.events[k]?.length)result.touched.add(k);
    const keys=new Set(groups.map(g=>g.r.key));
    // A previously imported hour may still need phrases, never add its counts twice.
    for(const k of result.touched){
      if(keys.has(k))continue;
      const r=stampKey(k),events=data.events[k],swap=hours.get(k),eq=swap?.first||events[0].eq;
      if(!r||r.gang>5||!used.has(eq)&&!used.has(swap?.second))continue;
      groups.push(N.tally({r,eq,swap,events,values:data.values[k]||{},added:0}));
    }
    groups.sort((a,b)=>a.r.time-b.r.time||a.r.gang-b.r.gang);
    for(const g of groups){
      const k=g.r.key,was=current(ship,g.r),basis=data.bases[k];
      g.events=sorted(g.events);g.before=data.texts[k]||'';g.actions=[];g.notes=[];
      g.rates=basis?.rates||E.configuredRates();
      const pair=g.swap?[g.swap.first,g.swap.second]:[g.eq],old=basis?.mph||{};
      // Depois de uma troca confirmada, o guindaste antigo só estava na coluna por continuidade.
      g.follows=(input.swaps||[]).some(s=>s.yes&&s.second===g.eq&&s.first===was&&s.time<=g.r.time)||
        (input.changes||[]).some(s=>s.yes&&s.kind==='T'&&s.eq===g.eq&&s.in.time<=g.r.time&&S.gangAt(input,g.eq,g.r.time+hour-1)===g.r.gang&&!g.before&&!Object.keys(g.values).length);
      const cut=cuts.get(k);
      g.cut=cut?.eq===g.eq?cut:null;
      g.moved=!!g.cut&&(old.change!==g.cut.change||old.changeMinute!==g.cut.minute);
      if(g.moved&&old.change&&old.change!==g.cut.change){g.conflict=true;g.notes.push('Substitui '+old.change+' já lançado nesta hora');}
      g.swapped=!!g.swap&&(old.change!=='TROCA'||old.second!==g.swap.second||old.changeMinute!==g.swap.minute||was!==g.eq);
      if(g.events.some(e=>!pair.includes(e.eq))||basis?.equipment&&!pair.includes(basis.equipment)&&
        (g.before||Object.keys(g.values).length)||!g.added&&!pair.includes(was)){
        g.blocked='Confira o equipamento já registrado em Lançamentos.';
      }
      if(g.swap&&old.change&&old.change!=='TROCA'){g.conflict=true;g.notes.push('Substitui '+old.change+' já lançado nesta hora');}
      if(was&&!pair.includes(was)&&!g.follows){g.conflict=true;g.notes.push('Trocar '+equipment(was)+' nesta hora');}
      if(g.conflict&&g.added)g.notes.push('Substitui LOAD '+(g.values.LOAD??'—')+' e DISCH '+(g.values.DISCH??'—'));
      // Hora já importada, sem baixa nova: fica guardada, e as sugestões dela só entram se a pessoa marcar.
      g.old=!g.added&&!g.swapped&&!g.moved;
      g.selected=!g.blocked&&!g.conflict&&!g.old;
    }
    const savedHours=new Map();
    for(const [key,list] of Object.entries(data.events)){
      const r=stampKey(key);
      if(!r||r.id!==ship.id)continue;
      for(const e of list)savedHours.set(e.eq+'@'+r.time,r.gang);
    }
    for(const g of groups){
      const prior=data.events[g.r.key]||[];
      const previousGang=savedHours.get(g.eq+'@'+g.r.time);
      if(previousGang&&previousGang!==g.r.gang&&g.added&&!g.swap&&!known.has(g.r.key)){
        g.selected=false;
        g.blocked=equipment(g.eq)+' já tem movimentos no '+previousGang+'º terno nesta hora. Confira o vínculo antes de atualizar.';
      }
      // Na hora com troca, compara só com o guindaste que está na coluna CRANE.
      const mine=g.swap?prior.filter(e=>e.eq===current(ship,g.r)):prior;
      const differences=['LOAD','DISCH'].filter(k=>Number(g.values[k]??0)!==count(mine,k));
      if(prior.length&&differences.length){
        g.conflict=true;g.selected=false;
        g.notes.push('VOS diferente do N4 anterior · '+differences.map(k=>k+' '+(g.values[k]??'—')+' no VOS / '+count(mine,k)+' no N4').join(' · '));
      }
      if(prior.length&&g.added)g.notes.push('Atualização · '+prior.length+(prior.length===1?' anterior + ':' anteriores + ')+g.added+(g.added===1?' novo':' novos'));
    }
    infer(ship,result);
    // O caminho até o outro terno acontece antes do ENTROU: não entra sozinho como translado dele.
    for(const s of input.changes||[])if(s.yes&&s.kind==='T')for(const g of groups)for(const a of g.actions)
      if(a.code==='CMO'&&a.t===s.start&&g.events.some(e=>e.eq===s.eq&&e.t===a.t))a.on=false;
    const resolve=Fro.bayFor(ship.id);
    for(const g of groups){
      const places=[];
      for(const e of g.events){
        if(!e.bay)continue;
        const bay=resolve(e.bay);
        if(!bay)continue;
        const zone=e.tier>=80?'deck':e.tier>=2?'porão':'';
        const action=e.code==='LOAD'?'Carga':'Descarga';
        const name=action+' na bay '+bay;
        if(places.at(-1)?.name!==name)places.push({name,zones:[]});
        const zones=places.at(-1).zones;
        if(zone&&zones.at(-1)!==zone)zones.push(zone);
      }
      const uncertain=g.notes.some(n=>n.startsWith('Bays simultâneas'));
      g.route=places.length&&!uncertain?places.map(({name,zones})=>
        name+(zones.length?' ('+zones.join(' → ')+')':'')).join(' → ')+'.':'';
    }
    return {...result,ship};
  }
  function infer(ship,result){
    const {groups,plan:{data}}=result,resolve=Fro.bayFor(ship.id),prefs=Fro.prefs(ship.id);
    const stream=[],prior=new Map(),holds=new Map(),seenHatches=new Set(),manual=new Map();
    const keys=new Set(groups.map(g=>g.r.key));
    for(const [key,list] of Object.entries(data.events)){
      if(keys.has(key)||Per.decode(key)?.id!==ship.id)continue;
      for(const e of list)stream.push({...e});
    }
    for(const g of groups)for(const e of g.events)stream.push({...e,g});
    for(const [raw,qty] of Object.entries(prefs.initial||{})){
      const bay=resolve(raw);holds.set(bay,(holds.get(bay)||0)+Number(qty));
    }
    for(const [key,text] of Object.entries(data.texts)){
      const r=stampKey(key);
      if(r?.id!==ship.id||typeof text!=='string'||!text)continue;
      for(const line of text.split('\n')){
        if(!/^\s*HCT\s*:/i.test(line))continue;
        for(const h of Oco.parseHatchMovements(line)){
          if(!h.bay)continue;
          const bay=resolve(h.bay),k=r.time+'@'+bay;
          manual.set(k,(manual.get(k)||0)+(h.action==='opened'?1:-1)*h.quantity);
        }
      }
    }
    const balances=Array.from(manual,([k,delta])=>{const [t,bay]=k.split('@');return {t:+t,bay,delta};}).sort((a,b)=>a.t-b.t);
    const ambiguous=new Map();
    for(const e of stream){
      if(!e.bay)continue;
      const key=e.eq+'@'+e.t;
      if(!ambiguous.has(key))ambiguous.set(key,new Set());
      ambiguous.get(key).add(resolve(e.bay));
    }
    let cursor=0;
    const lastZone=new Map();
    for(const e of sorted(stream)){
      const {g,eq,t,tier}=e,bay=resolve(e.bay);
      if(!bay)continue;
      while(balances[cursor]?.t<=t){
        const m=balances[cursor++];holds.set(m.bay,Math.max(0,(holds.get(m.bay)||0)+m.delta));
      }
      const last=prior.get(eq),uncertain=ambiguous.get(eq+'@'+t).size>1;
      prior.set(eq,{bay,t,uncertain,gang:g?.r.gang});
      const zone=tier>=80?'deck':tier>=2?'porão':'';
      const old=lastZone.get(bay);
      if(zone)lastZone.set(bay,zone);
      if(!g||g.blocked)continue;
      if(!last&&!prefs.positions?.[eq]&&eq===g.eq)g.start=bay;
      if(uncertain){if(!g.notes.includes('Bays simultâneas · confira a sequência'))g.notes.push('Bays simultâneas · confira a sequência');continue;}
      const from=last?.bay||resolve(prefs.positions?.[eq]);
      if(from&&from!==bay&&!last?.uncertain){
        const done=[...g.before.matchAll(/^\s*CMO\s*:.*?bay\s*(\d+)\s+(?:para|p\/)\s*(?:a\s+)?(?:bay\s*)?(\d+)/gim)]
          .some(m=>resolve(m[1])===from&&resolve(m[2])===bay);
        if(!done){
          const manualCMO=g.values.CMO!=null||/^\s*CMO\s*:/im.test(g.before);
          g.actions.push({code:'CMO',from,bay,t,on:!manualCMO&&!!last&&t-last.t<=hour&&(last.gang==null||last.gang===g.r.gang),casaria:false});
        }
      }
      const key=g.r.time+'@'+bay;
      if(!zone||manual.has(key)||seenHatches.has(key+'@'+zone))continue;
      const open=holds.get(bay)||0;
      const opening=zone==='porão'&&old!=='porão'&&!open;
      const closing=zone==='deck'&&old==='porão';
      if(opening||closing){
        seenHatches.add(key+'@'+zone);
        g.actions.push({code:'HCT',bay,t,opening,qty:'',open});
      }
    }
  }
  function phrases(g){
    return g.actions.flatMap(a=>{
      if(a.code==='CMO')return a.on?['CMO: Translado da bay '+a.from+' para a bay '+a.bay+(a.casaria?', com passagem de casaria':'')+'.']:[];
      if(!a.qty)return [];
      if(!/^[1-9]\d?$/.test(a.qty))throw Error(P.name(g.r)+' · confira a quantidade de tampas.');
      return ['HCT: '+(a.opening?'Abertura':'Fechamento')+' de '+a.qty+(a.qty==='1'?' tampa':' tampas')+' bay '+a.bay+'.'];
    });
  }
  // Tempo digitado na prévia (CMO, HCT) vira ajuste manual da hora.
  // Aceita minutos ("5") ou hh:mm ("00:05"), até 60 min.
  function toTime(value){
    const text=String(value??'').trim();let minutes;
    if(/^\d{1,2}$/.test(text))minutes=Number(text);
    else{const m=/^(\d{1,2}):([0-5]\d)$/.exec(text);if(!m)return null;minutes=Number(m[1])*60+Number(m[2]);}
    return minutes>60?null:String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  }
  function times(g){
    const codes=new Set(phrases(g).map(line=>line.split(':')[0])),out={};
    for(const [code,value] of Object.entries(g.times||{})){
      if(!codes.has(code))continue;
      const time=toTime(value);
      if(time===null)throw Error(P.name(g.r)+' · confira o tempo de '+code+' (minutos ou hh:mm, até 60 min).');
      out[code]=time;
    }
    return out;
  }
  // Restrict equipment substitutions to the chosen hours, keeping later assignments.
  function linkHours(ship,d,chosen,leaves=[]){
    const slots=new Map();
    for(const g of chosen){
      const id=JSON.stringify([ship.id,g.r.gang]);
      if(!slots.has(id))slots.set(id,new Map());
      slots.get(id).set(g.r.time,g);
    }
    // Quem mudou de terno na virada do turno deixa o terno antigo sem guindaste, mesmo sem SAIU.
    const gone=leaves.filter(x=>chosen.some(g=>g.r.time===x.time&&g.r.gang!==x.gang&&[g.eq,g.swap?.second].includes(x.eq)));
    for(const x of gone){const id=JSON.stringify([ship.id,x.gang]);if(!slots.has(id))slots.set(id,new Map());}
    for(const [id,items] of slots){
      const gang=JSON.parse(id)[1];
      const timeline=d.timeline[id]||{initial:ship.equipment?.[gang-1]||'',changes:[]};
      const changes=new Map(timeline.changes.map(x=>[x.time,x.equipment]));
      for(const [time,g] of items){
        const next=Per.period(ship.id,gang,time+hour),was=current(ship,g.r);
        if(was!==g.eq){
          changes.set(time,g.eq);
          if(!changes.has(next.time))changes.set(next.time,current(ship,next));
        }
        // Quem entrou na troca segue no terno, a não ser que a hora seguinte já tenha lançamento.
        const stays=g.swap?.second||(g.follows||g.cut?.change==='ENTROU'?g.eq:'');
        const old=g.swap?.first||was,filled=r=>d.texts[Per.keyOf(r)]?.trim()||Object.keys(d.values[Per.keyOf(r)]||{}).length;
        let r=next;
        for(let n=0;stays&&n<12&&(items.has(r.time)||filled(r)&&current(ship,r)===stays);n++)r=Per.period(ship.id,gang,r.time+hour);
        if(stays&&!items.has(r.time)&&!filled(r)&&current(ship,r)===old)changes.set(r.time,stays);
      }
      // Depois do SAIU o terno fica sem guindaste, até a próxima hora lançada.
      const resolved=time=>{const last=Math.max(...[...changes.keys()].filter(t=>t<=time));return Number.isFinite(last)?changes.get(last):current(ship,Per.period(ship.id,gang,time));};
      for(const [time,g] of [...items].sort((a,b)=>a[0]-b[0])){
        if(resolved(time)!==g.eq)changes.set(time,g.eq);
        if(g.cut?.change!=='SAIU')continue;
        const next=Per.period(ship.id,gang,time+hour),k=Per.keyOf(next);
        if(!items.has(next.time)&&resolved(next.time)===g.eq&&!d.texts[k]?.trim()&&!Object.keys(d.values[k]||{}).length)changes.set(next.time,'');
      }
      for(const x of gone){
        const k=Per.keyOf(Per.period(ship.id,gang,x.time));
        if(x.gang===gang&&!items.has(x.time)&&resolved(x.time)===x.eq&&!d.texts[k]?.trim()&&!Object.keys(d.values[k]||{}).length)changes.set(x.time,'');
      }
      if(changes.size)d.timeline[id]={...timeline,changes:[...changes].sort((a,b)=>a[0]-b[0]).map(([time,equipment])=>({time,equipment}))};
    }
    for(const g of chosen){
      for(let gang=1;gang<=5;gang++){
        if(gang===g.r.gang)continue;
        const other=slots.get(JSON.stringify([ship.id,gang]))?.get(g.r.time);
        const line=d.timeline[JSON.stringify([ship.id,gang])],k=Per.keyOf({...g.r,gang});
        const planned=line?.changes?.filter(x=>x.time<=g.r.time).sort((a,b)=>b.time-a.time)[0];
        // SAIU em um terno e ENTROU no outro: a planilha aceita os dois.
        if(g.cut||other?.cut||/^(SAIU|ENTROU)$/.test(d.bases[k]?.mph?.change||''))continue;
        const there=other?.eq??(planned?planned.equipment:current(ship,{...g.r,gang})),twin=[g.eq,g.swap?.second].find(eq=>eq&&eq===there);
        if(twin)
          throw Error(P.name(g.r)+' · '+equipment(twin)+' já está no '+gang+'º terno. Ajuste os vínculos.');
      }
    }
  }
  const changed=g=>g.selected&&!g.blocked&&(g.added||g.swapped||g.moved||phrases(g).length||g.setStart);
  function remarks(g,lines){
    const existing=g.before?g.before.split('\n'):[];
    return R.groupSameCodes([existing.join('\n'),...lines].filter(Boolean).join('\n'));
  }
  function apply(result){
    const {ship,groups}=result,chosen=groups.filter(changed),adopted=(result.changes||[]).filter(c=>c.on);
    if(!chosen.length&&!result.filled&&!adopted.length)throw Error('Nenhuma alteração selecionada.');
    const plan=JSON.parse(JSON.stringify(result.plan)),d=plan.data;
    linkHours(ship,d,chosen,result.leaves);
    for(const g of chosen){
      const k=g.r.key,lines=phrases(g);
      if(g.added||g.swapped){
        d.events[k]=g.events;
        const row=d.values[k]={...g.values};
        for(const [code,n] of [['LOAD',g.load],['DISCH',g.disch]])if(n)row[code]=String(n);else delete row[code];
      }
      d.bases[k]={...d.bases[k],rates:g.rates,equipment:g.eq};
      // Mesmas colunas da planilha: TROCA, horário, 2º guindaste e os contêineres dele.
      if(g.swap)d.bases[k].mph={...d.bases[k].mph,change:'TROCA',changeMinute:g.swap.minute,second:g.swap.second,share:g.swap.minute/60,
        load2:g.load2,disch2:g.disch2,manualTime:false,outside:0,gut:undefined};
      if(g.cut)d.bases[k].mph={...d.bases[k].mph,change:g.cut.change,changeMinute:g.cut.minute,second:'',share:1,
        load2:0,disch2:0,manualTime:false,outside:0,gut:undefined};
      if(lines.length)d.texts[k]=remarks(g,lines);
      const fixed=times(g);
      if(Object.keys(fixed).length)d.values[k]={...d.values[k],...fixed};
      if(g.setStart&&g.start){
        const prefs=d.analysis[ship.id]??={};
        (prefs.positions??={})[g.eq]??=g.start;
      }
    }
    N.adopt(d,adopted);
    P.commit(plan);
    window.dispatchEvent(new Event('vos-equipment-updated'));
    return chosen;
  }
  // "Não" fica guardado: importar o mesmo navio de hora em hora não repete a pergunta.
  const refusedKey='vos-n4-respostas-v1',refused=ship=>window.vosComum.read(refusedKey)[ship.id]||[];
  function remember(ship,id,no){
    const all=window.vosComum.read(refusedKey),list=(all[ship.id]||[]).filter(x=>x!==id);
    if(no)list.push(id);
    try{localStorage.setItem(refusedKey,JSON.stringify({...all,[ship.id]:list.slice(-200)}));}catch{}
  }
  window.vosAutomatic={readFiles,swaps,matches,preview,phrases,apply};
  function select(options,value,caption){
    const node=el('select');
    for(const [key,text] of options)node.add(new Option(text,key));
    node.value=value;node.setAttribute('aria-label',caption);return node;
  }
  function check(on,title,change){
    const node=el('input');node.type='checkbox';node.checked=on;
    node.setAttribute('aria-label',title);node.onchange=()=>change(node.checked);return node;
  }
  function toggle(node,text){
    const wrap=el('label','','af-inline');wrap.append(node,document.createTextNode(text));return wrap;
  }
  const dateTime=t=>Per.dateLabel(t)+' · '+clock(t);
  const color=['','var(--terno-1)','var(--terno-2)','var(--terno-3)','var(--terno-4)','var(--terno-5)'];
  let version=0,requestedShip='';
  window.vosAutomatic.open=(id,pick=false)=>{
    requestedShip=id;
    window.vosEstado.showView('automatic');window.scrollTo({top:0});
    if(pick)page.querySelector('.af-file input')?.click();
  };
  // Reuse the MoveEvent preview in place. Keep the current ship, gang
  // and schedule mounted behind it, including unsaved choices in the sheet.
  const drawer=el('dialog','','deck-import'),anchor=document.createComment('N4');
  drawer.setAttribute('aria-label','Atualizar movimentos N4');
  page.before(anchor);document.body.append(drawer);
  const back=btn('← Voltar ao preenchimento',()=>drawer.close());
  drawer.append(back);
  function restore(){
    if(page.parentNode!==drawer)return;
    version++;anchor.after(page);page.hidden=true;
    window.dispatchEvent(new CustomEvent('vos-analysis-ship',{detail:''}));
    P.refresh();
  }
  drawer.addEventListener('close',restore);
  window.vosAutomatic.inline=(id,files)=>{
    requestedShip=id;drawer.append(page);page.hidden=false;
    start(files);drawer.showModal();page.querySelector('.af-file button')?.focus();drawer.scrollTop=0;
  };
  function knownShips(fleet,visit){
    if(!visit)return [];
    const ids=new Set();
    for(const [key,list] of Object.entries(JSON.parse(localStorage.getItem('vos-n4-moves-v1')||'{}'))){
      if(list.some(event=>event.route===visit))ids.add(Per.decode(key)?.id);
    }
    return fleet.filter(s=>ids.has(s.id));
  }
  function start(dropped){

    const generation=++version;
    const fleet=Fro.fleet();
    const head=el('div','','af-head'),title=el('div');
    title.append(el('h1','Importar N4'));
    head.append(title);page.replaceChildren(head);
    if(!fleet.length){
      const empty=el('div','','af-box');
      empty.append(el('strong','Cadastre um navio antes de importar.'),btn('Ir para Navios',()=>window.vosEstado.showView('ships'),'af-primary'));
      page.append(empty);return;
    }
    const active=requestedShip||P.ship()?.id||document.getElementById('global-ship-select').value;
    requestedShip='';
    const picker=select(fleet.map(s=>[s.id,s.name]),fleet.find(s=>s.id===active)?.id||fleet[0].id,'Navio');
    picker.disabled=page.parentNode===drawer&&!dropped;
    // Aberta de dentro de um navio, a tela só diz qual é: não há o que escolher.
    const chooser=label('Navio',picker);chooser.hidden=picker.disabled;
    if(picker.disabled)title.append(el('span',picker.selectedOptions[0].text,'af-ship'));
    head.append(chooser);
    const source=el('div','','af-box af-file'),intro=el('div'),file=el('input'),status=el('div','','af-error');
    file.type='file';file.multiple=true;file.accept='.xlsx,.xlsm';file.hidden=true;
    status.setAttribute('role','alert');
    const open=btn('Selecionar MoveEvent',()=>file.click(),'af-primary');
    const desc=el('span','Arraste para cá os arquivos .xlsx ou .xlsm da mesma viagem. Nada muda no VOS antes de você conferir e aplicar.');
    intro.append(el('strong','Movimentos realizados · N4'),desc);
    source.append(intro,file,open);
    const content=el('div');
    page.append(source,status,content);
    let input,loadId=0,activeId;
    const applied=new Set(),drafts=new Map();
    // O que a pessoa preencheu acompanha o guindaste e a hora, não o terno: trocar o terno ou responder
    // a uma pergunta de troca não pode zerar tampas, translados nem tempos.
    const hourDraft=g=>[g.r.time,g.eq,g.cut?.change||''].join('@'),actionDraft=a=>[a.code,a.t,a.bay,a.opening??'',a.from??''].join('@');
    function render(keepLinks=false){

      const ship=fleet.find(s=>s.id===picker.value);
      window.dispatchEvent(new CustomEvent('vos-analysis-ship',{detail:ship.id}));
      if(!input)return;
      if(input.matches.length&&!input.matches.includes(ship.id)){
        content.replaceChildren(el('p','Viagem vinculada a '+fleet.filter(s=>input.matches.includes(s.id)).map(s=>s.name).join(' / ')+'. Confira o navio.','af-error'));
        return;
      }
      const cranes=[...input.cranes.values()];
      if(!keepLinks){
        applied.clear();drafts.clear();activeId='';
        for(const c of cranes)c.gang=matches(ship,c)||'';
        input.swaps=swaps(ship,input).map(s=>({...s,yes:known(ship,s)??(refused(ship).includes(s.id)?false:undefined)}));
        input.changes=[];
      }
      input.changes=S.find(ship,input);
      for(const s of input.changes)if(s.yes===undefined&&refused(ship).includes(s.id))s.yes=false;
      const swapBox=swapQuestions(ship);
      if([...input.swaps,...input.changes].some(s=>s.yes===undefined)){content.replaceChildren(swapBox);return;}
      // Guindastes ligados por uma troca viram uma conferência só, no mesmo terno.
      // Quem veio de outro terno entra na mesma conferência, mas cada terno (set) tem a sua escolha.
      const units=cranes.map(c=>({sets:[[c]]}));
      const unitOf=eq=>units.find(u=>u.sets.some(set=>set.some(c=>c.eq===eq))),setOf=eq=>unitOf(eq)?.sets.find(set=>set.some(c=>c.eq===eq));
      const join=(a,b)=>{if(a&&b&&a!==b){a.sets.push(...b.sets);units.splice(units.indexOf(b),1);}};
      for(const s of input.swaps.filter(s=>s.yes)){
        join(unitOf(s.first),unitOf(s.second));
        const u=unitOf(s.first),a=setOf(s.first),b=setOf(s.second);
        if(a!==b){a.push(...b);u.sets.splice(u.sets.indexOf(b),1);}
      }
      for(const s of input.changes.filter(s=>s.yes&&s.kind==='T'&&s.follow))join(unitOf(s.eq),unitOf(s.follow));
      for(const u of units){
        for(const set of u.sets)set.sort((a,b)=>a.first-b.first);
        u.sets.sort((a,b)=>a[0].first-b[0].first);u.cranes=u.sets.flat();u.id=u.cranes[0].id;
        u.name=()=>u.sets.map(set=>set.map(c=>c.eq?equipment(c.eq):c.id).join(' → ')).join(' + ');
      }
      if(!units.some(u=>u.id===activeId))activeId=units[0].id;
      const panel=el('section','','af-box'),grid=el('div','','af-cranes'),review=el('div');
      const tabs=el('div','','af-picker');
      panel.classList.add('af-choose');panel.append(tabs,grid);content.replaceChildren(...(swapBox?[swapBox]:[]),panel,review);
      const choices=[['','Escolher terno'],...Array.from({length:5},(_,i)=>[i+1,(i+1)+'° TERNO']),['auto','Seguir horários do VOS'],['skip','Ignorar equipamento']];
      const unitNow=()=>units.find(u=>u.id===activeId);
      let unit=unitNow(),active=unit.cranes[0];
      function switchTo(id){
        activeId=id;render(true);if(drawer.open)drawer.scrollTop=0;else window.scrollTo({top:0});
      }
      // O que cada equipamento traz de novo. Sem novidade, ele não entra na fila de conferência.
      const news=new Map(),look=u=>{
        if(u.cranes.every(c=>c.gang==='skip'))return {added:0,extra:0};
        if(u.sets.some(set=>!set[0].gang))return null;
        try{
          const r=readUnit(u);
          return {added:r.groups.reduce((n,g)=>n+g.added,0),extra:r.changes.length+r.groups.filter(g=>g.conflict||g.blocked||g.swapped||g.moved).length,changes:r.changes.length};
        }catch{return null;}
      };
      const readUnit=u=>preview(ship,{...input,every:input.records,records:input.records.filter(row=>u.cranes.some(c=>c.id===N.craneCode(row.equipment))),cranes:new Map(u.cranes.map(c=>[c.id,c]))});
      const quiet=u=>{const n=news.get(u.id);return !!n&&!n.added&&!n.extra;};
      let previous={};
      try{previous=JSON.parse(localStorage.getItem('vos-n4-moves-v1')||'{}');}catch{}
      const fill=u=>{
        const share=()=>{
          for(const set of u.sets)for(const other of set)other.gang=set[0].gang;
          // Quem entrou por uma troca fica no terno em que o outro estava naquele momento.
          for(const s of input.swaps.filter(s=>s.yes).sort((a,b)=>a.start-b.start)){
            const next=u.cranes.find(x=>x.eq===s.second);
            if(next&&next.first>=s.start&&Number(next.gang))next.gang=S.gangAt(input,s.first,s.start)||next.gang;
          }
        };
        for(const set of u.sets){
          const c=set[0],joined=set.length>1,shifts=input.changes.some(s=>s.yes&&s.kind==='T'&&set.some(x=>x.eq===s.eq));
          if(!keepLinks||!c.gang||Number(c.gang)>5||(joined||shifts)&&!Number(c.gang)&&c.gang!=='skip')
            c.gang=shifts&&S.origin(ship,input,c.eq)||(joined?jointGang(ship,set):matches(ship,c))||recentGang(ship,c,previous);
          if(shifts&&c.gang==='auto')c.gang='';
        }
        share();news.set(u.id,look(u));return share;
      };
      const shares=new Map(units.map(u=>[u.id,fill(u)]));
      if(!keepLinks&&quiet(unit)){
        activeId=(units.find(u=>!quiet(u))||unit).id;unit=unitNow();active=unit.cranes[0];
      }
      overview();
      for(const u of units){
        const c=u.cranes[0],share=shares.get(u.id);
        const tab=btn('',()=>{if(c!==active)switchTo(c.id);});
        tab.setAttribute('aria-pressed',String(c===active));
        tab.dataset.crane=c.id;
        tabs.append(tab);
        const rename=()=>{
          const n=news.get(u.id);tab.textContent=(applied.has(c.id)?'✓ ':'')+u.name();tab.classList.toggle('af-quieto',quiet(u)&&!applied.has(c.id));
          if(!applied.has(c.id)&&n)tab.append(el('small',n.added?'+'+n.added:n.extra?n.extra+' a conferir':'sem novidade'));
        };
        rename();
        if(c!==active)continue;
        const refreshes=[];
        grid.classList.toggle('af-pair',u.sets.length>1);
        for(const set of u.sets){
        const c=set[0],joined=set.length>1,shifts=input.changes.some(s=>s.yes&&s.kind==='T'&&set.some(x=>x.eq===s.eq));
        const box=el('div','','af-link'),meta=el('div');
        const known=N.suggestion(c.id),shown=joined?set.map(x=>equipment(x.eq)).join(' → '):known?equipment(known):c.id;
        if(!known&&!joined||u.sets.length>1)meta.append(el('strong',shown));
        meta.append(el('span',clock(c.first)+' – '+clock(Math.max(...set.map(x=>x.last)))+(shifts?' · terno em que começou':'')));
        const eq=select(Val.equipmentOptions.map(id=>[id,id?equipment(id):'Equipamento']),c.eq,'Equipamento '+c.id);
        // Código conhecido já diz qual é o equipamento: só falta o terno.
        eq.hidden=joined||!!known;box.classList.toggle('af-known',eq.hidden);
        const gang=select(joined||shifts?choices.filter(([k])=>k!=='auto'):choices,c.gang,'Terno de '+shown);
        const refresh=()=>{box.style.setProperty('--gang',color[c.gang]||'var(--line-3)');rename();};
        eq.onchange=()=>{c.eq=eq.value;c.gang=matches(ship,c);share();if(askAgain())return;news.set(u.id,look(u));overview();gang.value=c.gang;refresh();run();};
        gang.onchange=()=>{c.gang=gang.value;share();if(askAgain())return;news.set(u.id,look(u));overview();for(const f of refreshes)f();run();};
        refreshes.push(refresh);refresh();box.append(meta,eq,gang);
        // O VOS não percebeu, mas o guindaste mudou de terno: a pessoa aponta em qual mudança de bay foi.
        const spots=joined||!c.eq||c.gang==='skip'?[]:S.places(ship,input,c.eq);
        if(spots.length){
          const pick=select([['','Mudou de terno?'],...spots.map((s,i)=>[String(i),clock(s.start)+' · bay '+s.from+' → '+s.bay])],'','Mudou de terno · '+shown);
          pick.className='af-shift';
          pick.onchange=()=>{const s=spots[pick.value];if(!s)return;input.changes=input.changes.filter(x=>x.id!==s.id);input.changes.push(s);render(true);};
          box.append(pick);
        }
        grid.append(box);
        }
      }

      // Uma linha com o que o arquivo traz, somando todos os equipamentos.
      function overview(){
        const list=[...news.values()].filter(Boolean),sum=k=>list.reduce((n,x)=>n+(x[k]||0),0),still=units.filter(quiet).length;
        const added=sum('added'),changed=sum('changes');
        const text=added||sum('extra')?[added?(added===1?'1 baixa nova':added+' baixas novas'):'Nenhuma baixa nova',changed&&(changed===1?'1 mudou no N4':changed+' mudaram no N4'),still&&(still===1?'1 equipamento sem novidade':still+' equipamentos sem novidade')].filter(Boolean).join(' · ')
          :list.length===units.length?'Nada novo neste arquivo. Tudo o que ele traz já está no VOS.':'';
        news.line??=el('p','','af-novidades');news.line.textContent=text;news.line.hidden=!text||units.length<2&&!!(added||sum('extra'));
        if(!news.line.isConnected)tabs.before(news.line);
      }
      // Os dois guindastes no mesmo terno e na mesma hora: pode ser troca que a bay não mostrou.
      function askAgain(){
        const fresh=swaps(ship,{cranes:new Map(cranes.map(c=>[c.id,{...c,gang:Number(c.gang)||c.gang}]))}).filter(s=>!input.swaps.some(o=>o.id===s.id));
        input.swaps.push(...fresh.map(s=>({...s,yes:known(ship,s)})));
        const asks=S.find(ship,input).some(s=>s.yes===undefined&&!input.changes.some(o=>o.id===s.id)&&!refused(ship).includes(s.id));
        // Com o terno de destino vindo do outro guindaste, o quadro das respostas também muda.
        const again=fresh.length>0||asks||input.changes.some(s=>s.yes);
        if(again)render(true);
        return again;
      }
      const following=()=>units.map(u=>({id:u.id,name:u.name(),gang:u.sets.every(set=>set[0].gang==='skip')?'skip':''})).find(u=>u.id!==unit.id&&!applied.has(u.id)&&u.gang!=='skip'&&!quiet(units.find(x=>x.id===u.id)));
      function run(){
        review.replaceChildren();status.textContent='';
        const roots=unit.sets.map(set=>set[0]),ignored=roots.every(c=>c.gang==='skip');
        if(ignored||roots.some(c=>!c.gang)){
          review.append(el('div',ignored?'Equipamento ignorado. Selecione outro acima.':'Escolha o terno de '+unit.name()+' para conferir os horários.','af-prompt'));return;
        }
        try{
          const result=readUnit(unit);
          // Rebuild against the latest stored balances, carrying only unsaved choices.
          for(const g of result.groups){
            const prior=drafts.get(hourDraft(g));
            // A marca da hora só vale se a situação é a mesma: o conflito de um terno não desmarca o outro.
            if(prior&&!g.blocked&&!prior.blocked&&!!g.conflict===!!prior.conflict)g.selected=prior.selected;
            if(prior&&g.start)g.setStart=prior.setStart;
            if(prior?.times)g.times={...prior.times};
            for(const a of g.actions){
              const old=drafts.get(actionDraft(a));
              a.auto=a.on;
              if(!old)continue;
              if(a.code==='HCT')a.qty=old.qty;
              else{a.casaria=old.casaria;if(old.auto===a.auto)a.on=old.on;}
            }
          }
          for(const g of result.groups){
            drafts.set(hourDraft(g),g);
            for(const a of g.actions)drafts.set(actionDraft(a),a);
          }
          renderReview(review,result,unit.name(),()=>{
            for(const g of result.groups){drafts.delete(hourDraft(g));for(const a of g.actions)drafts.delete(actionDraft(a));}
            applied.add(active.id);
            const next=following();
            if(!next){tabs.querySelector('[aria-pressed=true]').textContent='✓ '+unit.name();return;}
            Est.notify(unit.name()+' aplicado. Agora '+next.name+'.');switchTo(next.id);
          },following);
        }catch(e){status.textContent=e.message;}
      }
      run();
    }
    function swapQuestions(ship){
      if(!input.swaps.length&&!input.changes.length)return null;
      const box=el('section','','af-box af-swaps');
      for(const s of input.swaps){
        const row=el('div','','af-swap'),text=el('div'),answers=el('div','','af-swap-answers');
        const a=equipment(s.first),b=equipment(s.second),answer=yes=>{
          s.yes=yes;remember(ship,s.id,!yes);
          // Desfeita a ligação, cada guindaste volta a procurar o próprio terno.
          if(!yes)for(const c of input.cranes.values())if([s.first,s.second].includes(c.eq))c.gang=matches(ship,c)||'';
          render(true);
        };
        const facts=[Per.label(s.time),s.bay&&'bay '+s.bay,a+' parou às '+clock(s.stop)+' e '+b+' começou às '+clock(s.start)].filter(Boolean).join(' · ');
        if(s.yes===undefined){
          text.append(el('strong','Houve troca de guindaste? '+a+' → '+b),el('span',facts));
          answers.append(btn('Sim, houve troca',()=>answer(true),'af-primary'),btn('Não',()=>answer(false)));
        }else if(s.yes){
          text.append(el('strong','Troca de guindaste · '+a+' → '+b),el('span',facts));
          if(s.minute){
            const time=el('input');time.type='time';time.value=clock(s.time+s.minute*60000);time.title='O tempo parado antes dela fica com o '+a+'.';
            time.onchange=()=>{
              const [h,m]=time.value.split(':').map(Number),n=(h*60+m-s.time/60000%1440+1440)%1440;
              if(!(n>0&&n<60)){time.value=clock(s.time+s.minute*60000);status.textContent='A troca precisa ser dentro de '+Per.label(s.time)+'.';return;}
              s.minute=n;render(true);
            };
            answers.append(label('Hora da troca',time));
          }
          answers.append(btn('Não houve troca',()=>answer(false),'af-reset'));
        }else{
          text.append(el('span','Sem troca entre '+a+' e '+b+' em '+Per.label(s.time)+'.'));
          answers.append(btn('Houve troca',()=>answer(true),'af-reset'));
        }
        row.append(text,answers);box.append(row);
      }
      for(const s of input.changes)box.append(changeQuestion(ship,s));
      return box;
    }
    // SAIU e ENTROU: o guindaste foi para outro terno (T) ou saiu e voltou (P).
    function changeQuestion(ship,s){
      const row=el('div','','af-swap'),text=el('div'),answers=el('div','','af-swap-answers'),name=equipment(s.eq),other=s.follow?equipment(s.follow):'';
      const answer=yes=>{
        s.yes=yes;
        if(s.manual&&!yes)input.changes=input.changes.filter(x=>x!==s);else remember(ship,s.id,!yes);
        const c=[...input.cranes.values()].find(c=>c.eq===s.eq);
        if(s.kind==='T'&&!Number(c.gang)&&c.gang!=='skip')c.gang='';
        render(true);
      };
      const day=Per.dateLabel(s.stop)===Per.dateLabel(s.start)?'':Per.dateLabel(s.start)+' ';
      const facts=s.kind==='T'
        ?[s.from&&'bay '+s.from+' até '+clock(s.stop),'bay '+s.bay+' às '+day+clock(s.start),other&&'onde estava o '+other].filter(Boolean).join(' · ')
        :'Parou às '+clock(s.stop)+' e voltou às '+day+clock(s.start)+' · os outros guindastes seguiram trabalhando';
      const time=(caption,at,both)=>{
        const input=el('input');input.type='time';input.value=clock(at.time+at.minute*60000);
        input.onchange=()=>{
          const [h,m]=input.value.split(':').map(Number),n=(h*60+m-at.time/60000%1440+1440)%1440;
          if(!(n>0&&n<60)){input.value=clock(at.time+at.minute*60000);status.textContent='O horário precisa ser dentro de '+Per.label(at.time)+'.';return;}
          for(const x of both)x.minute=n;
          render(true);
        };
        return label(caption,input);
      };
      if(s.yes===undefined){
        text.append(el('strong',s.kind==='T'?'O '+name+' passou para o terno do '+other+'?':'O '+name+' saiu do terno e depois voltou?'),el('span',facts));
        answers.append(btn(s.kind==='T'?'Sim, mudou de terno':'Sim, saiu e voltou',()=>answer(true),'af-primary'),btn(s.kind==='T'?'Não':'Não, ficou parado',()=>answer(false)));
      }else if(s.yes){
        text.append(el('strong',s.kind==='T'?name+' mudou de terno':name+' saiu e voltou'),el('span',facts));
        if(s.kind==='T'){
          const to=select([['','Escolher terno'],...Array.from({length:5},(_,i)=>[String(i+1),(i+1)+'° TERNO'])],String(S.target(input,s)||''),'Terno para onde foi o '+name);
          to.onchange=()=>{s.gang=Number(to.value);render(true);};
          answers.append(label('Foi para',to));
        }
        if(S.crosses(s))text.append(el('span','Foi na virada do turno: vai sem SAIU e ENTROU. Lance a passagem de serviço na 1ª hora do turno novo.'));
        else if(s.same)answers.append(time('Horário',s.out,[s.out,s.in]));
        else answers.append(time('SAIU',s.out,[s.out]),time('ENTROU',s.in,[s.in]));
        answers.append(btn(s.kind==='T'?'Não mudou':'Ficou parado',()=>answer(false),'af-reset'));
      }else{
        text.append(el('span',s.kind==='T'?name+' continuou no mesmo terno às '+clock(s.start)+'.':name+' ficou parado de '+clock(s.stop)+' a '+clock(s.start)+', sem sair do terno.'));
        answers.append(btn(s.kind==='T'?'Mudou de terno':'Saiu e voltou',()=>answer(true),'af-reset'));
      }
      row.append(text,answers);return row;
    }
    async function load(files){
      if(!files.length)return;
      const token=++loadId;
      status.textContent='';input=null;content.replaceChildren();
      open.disabled=true;desc.textContent='Lendo movimentos…';
      try{
        const parsed=await readFiles(files);
        if(generation!==version||token!==loadId)return;
        input=parsed;
        const matches=knownShips(fleet,input.visit);
        input.matches=matches.map(s=>s.id);
        if(matches.length===1&&!picker.disabled)picker.value=matches[0].id;
        const all=[...input.cranes.values()],first=Math.min(...all.map(c=>c.first)),last=Math.max(...all.map(c=>c.last));
        desc.textContent=(input.visit?'Viagem '+input.visit+' · ':'')+dateTime(first)+' até '+(Per.dateLabel(first)===Per.dateLabel(last)?clock(last):dateTime(last));
        open.textContent='Trocar arquivo';open.className='';source.classList.add('af-loaded');
        if(dropped&&matches.length!==1&&fleet.length>1){
          const choose=el('div','','af-box');
          choose.append(el('strong','Confirme o navio desta viagem'));
          for(const s of matches.length?matches:fleet)choose.append(btn(s.name,()=>{picker.value=s.id;render();},'af-primary'));
          content.replaceChildren(choose);
        }else render();
      }catch(e){
        desc.textContent='Confira o arquivo do N4.';status.textContent=e.message;
        const vos=files.length===1&&await window.vosWorkbook.kind(files[0])==='vos';
        // Escolheu a planilha VOS aqui: abre o navio direto.
        if(vos&&token===loadId){if(drawer.open)drawer.close();window.vosImport.openFile(files[0],null,picker.value);}
      }
      finally{if(token===loadId)open.disabled=false;}
    }
    picker.onchange=()=>render();
    file.onchange=()=>{const files=Array.from(file.files);file.value='';return load(files);};
    source.ondragover=e=>{e.preventDefault();source.classList.add('over');};
    source.ondragleave=()=>source.classList.remove('over');
    source.ondrop=e=>{e.preventDefault();source.classList.remove('over');load(Array.from(e.dataTransfer.files));};
    render();
    if(dropped)load(dropped);
  }
  // Baixas que o conferente mudou depois da última importação. Nada muda no VOS sem marcar.
  function changedBox(changes){
    const box=el('section','','af-mudancas');
    box.append(el('strong',changes.length===1?'1 baixa mudou no N4 depois da última importação':changes.length+' baixas mudaram no N4 depois da última importação'),el('span','O VOS continua com o que já tinha até você escolher.'));
    for(const c of changes.slice(0,60)){
      const row=el('div','','af-mudanca'),info=el('div');row.style.setProperty('--gang',color[c.gang]);
      info.append(el('b',c.gang+'º terno · '+Per.label(c.time)+' · '+c.unit),el('span',c.kind==='sumiu'?'Baixa das '+clock(c.old.t)+' não aparece mais no arquivo':c.kind==='excluida'?'Baixa das '+clock(c.old.t)+' foi excluída no N4':c.what.join(' · ')));
      row.append(info);
      if(c.can)row.append(toggle(check(c.on,'Usar a baixa do N4 · '+c.unit,on=>{c.on=on;box.dispatchEvent(new Event('mudou'));}),'Usar a do N4'));
      else row.append(btn('Abrir hora',()=>{const r=Per.decode(c.key);if(drawer.open)drawer.close();R.open(Fro.fleet().find(s=>s.id===r.id),r);}));
      row.append(btn('Manter como está',()=>{
        remember({id:Per.decode(c.key).id},c.id,true);changes.splice(changes.indexOf(c),1);row.remove();
        if(!changes.length)box.remove();else box.firstChild.textContent=changes.length===1?'1 baixa mudou no N4 depois da última importação':changes.length+' baixas mudaram no N4 depois da última importação';
        box.dispatchEvent(new Event('mudou'));
      },'af-reset'));
      box.append(row);
    }
    if(changes.length>60)box.append(el('span','e mais '+(changes.length-60)));
    return box;
  }
  function renderReview(root,result,active,onApplied,following=()=>null){
    const {groups,ship,duplicates,skipped,changes}=result;
    const box=el('section','','af-box'),top=el('div','','af-head'),summary=el('span');
    top.append(summary);box.append(top);root.append(box);
    if(skipped.length){
      const details=el('details','','af-warn');
      details.append(el('summary',skipped.length+' registros ignorados · ver motivos'),...skipped.slice(0,50).map(t=>el('div',t)));
      box.append(details);
    }
    const addedEvents=groups.flatMap(g=>g.added?g.events.filter(e=>!result.plan.data.events[g.r.key]?.includes(e)):[]);
    const days=new Set(groups.map(g=>Per.dateLabel(g.r.time))),oneGang=new Set(groups.map(g=>g.r.gang)).size===1;
    summary.textContent=['Carga '+count(addedEvents,'LOAD'),'Descarga '+count(addedEvents,'DISCH'),duplicates?duplicates+' repetidos':''].filter(Boolean).join(' · ');
    if(changes.length)box.append(changedBox(changes));
    if(!groups.length&&!changes.length){box.append(el('div','Nenhum movimento para os ternos e guindastes escolhidos.','af-prompt'));return;}
    const conflicts=groups.filter(g=>g.conflict||g.blocked);
    const repeated=groups.filter(g=>!g.added&&!g.conflict&&!g.blocked).length;
    const delta=el('div','','deck-delta');
    delta.append(el('b',addedEvents.length?'+'+addedEvents.length+(addedEvents.length===1?' novo':' novos'):'Nenhum movimento novo'));
    if(repeated)delta.append(el('span',repeated+(repeated===1?' horário já importado':' horários já importados')));
    if(conflicts.length)delta.append(el('strong',conflicts.length+' para conferir'),el('span','O que está diferente fica desmarcado. Marque só o que quiser trocar.'));
    top.prepend(delta);
    const footer=el('div','','af-bottom'),total=el('div'),error=el('div','','af-error');
    error.setAttribute('role','alert');
    const submit=btn('Aplicar no VOS',()=>{
      try{
        const rows=apply(result);
        const done=el('section','','af-box af-done');
        const adopted=changes.filter(c=>c.on).length;
        if(!rows.length&&adopted){
          done.append(el('h2',ship.name+' · '+(adopted===1?'1 baixa atualizada':adopted+' baixas atualizadas')+' como está no N4'),el('span','Nada mais mudou.'));
          root.replaceChildren(done);onApplied(done);return;
        }
        if(!rows.length){
          done.append(el('h2',ship.name+' · pátio e posição a bordo completados'),el('span',result.filled+(result.filled===1?' contêiner':' contêineres')+'. Nada mais mudou.'));
          root.replaceChildren(done);onApplied(done);return;
        }
        done.append(el('h2',ship.name+' · '+rows.length+(rows.length===1?' linha atualizada':' linhas atualizadas')),
          el('span','Dados salvos neste navegador. Abra um horário para continuar o preenchimento.'));
        const links=el('div','','af-shortcuts');
        const first=rows.at(-1);
        done.append(btn('Continuar · '+P.name(first.r)+' →',()=>R.open(ship,first.r),'af-primary'));
        for(const g of rows){
          const link=btn(P.name(g.r)+' · '+equipment(g.eq)+' →',()=>R.open(ship,g.r));
          link.style.setProperty('--gang',color[g.r.gang]);links.append(link);
        }
        done.append(links,btn('Nova importação',()=>page.querySelector('.af-file input')?.click()));
        root.replaceChildren(done);onApplied(done);if(drawer.open)drawer.scrollTop=0;else window.scrollTo({top:0});
      }catch(e){error.textContent=e.message;}
    },'af-primary');
    const hatches=[];
    function refresh(){
      error.textContent='';
      try{
        const extra=new Map();
        for(const {g,a,fill} of hatches){
          const open=Math.max(0,a.open+(extra.get(a.bay)||0));
          if(fill){
            fill.hidden=!open||!!a.qty||!g.selected;
            fill.textContent='Usar saldo · '+open;
            fill.dataset.qty=open;
          }
          if(g.selected&&/^[1-9]\d?$/.test(a.qty))
            extra.set(a.bay,(extra.get(a.bay)||0)+(a.opening?1:-1)*Number(a.qty));
        }
        const selected=groups.filter(changed);
        const added=selected.reduce((n,g)=>n+g.added,0);
        const lines=selected.flatMap(phrases);
        selected.forEach(times);
        const blank=hatches.filter(({g,a})=>g.selected&&!a.qty).length;
        total.textContent=active+' · '+added+(added===1?' movimento novo · ':' movimentos novos · ')+lines.length+(lines.length===1?' frase':' frases')+(blank?' · '+blank+(blank===1?' campo de tampas vazio':' campos de tampas vazios'):'');
        const adopted=changes.filter(c=>c.on).length,parts=[selected.length&&selected.length+(selected.length===1?' hora':' horas'),adopted&&adopted+(adopted===1?' baixa alterada':' baixas alteradas')].filter(Boolean).join(' e ');
        submit.disabled=!parts&&!result.filled;const next=following();
        submit.textContent=parts?'Aplicar '+parts+(next?' e ir para '+next.name:''):result.filled?'Completar pátio e posição a bordo':'Sem alterações';
      }catch(e){submit.disabled=true;error.textContent=e.message;}
    }
    footer.append(total,submit);
    // Coluna sem nenhum contêiner não aparece.
    const empty=!groups.some(g=>g.disch+g.disch2)?' af-so-carga':!groups.some(g=>g.load+g.load2)?' af-so-descarga':'';
    const grid=el('div','','af-grid'+(oneGang?' af-one-gang':'')+empty);
    const prior=new Set(groups.filter(g=>g.old&&!g.blocked&&!g.conflict)),hints=[...prior].filter(g=>g.actions.length).length;
    if(prior.size){
      const showAll=check(false,'Mostrar horas sem novos movimentos',on=>{
        for(const node of grid.querySelectorAll('.af-previous'))node.hidden=!on;
        for(const day of grid.querySelectorAll('.af-day')){
          let n=day.nextElementSibling;
          while(n?.classList.contains('af-row')&&n.hidden)n=n.nextElementSibling;
          day.hidden=!n?.classList.contains('af-row');
        }
      });
      box.append(toggle(showAll,'Mostrar horários sem novidade ('+prior.size+')'+(hints?' · '+hints+' com sugestão de tampa ou translado':'')));
      grid.classList.add('af-filter');
      grid.refreshFilter=showAll.onchange;
    }
    const header=el('div','','af-row af-labels');
    for(const t of ['Horário','Terno / equipamento','Carga','Descarga','Bays e ocorrências'])header.append(el('span',t));
    grid.append(header);
    let day='';
    for(const g of groups){
      if(day!==Per.dateLabel(g.r.time)){day=Per.dateLabel(g.r.time);if(days.size>1)grid.append(el('div',day,'af-day'));}
      const row=el('div','','af-row'),info=el('div'),actions=el('div','','af-actions');
      if(prior.has(g))row.classList.add('af-previous');
      row.style.setProperty('--gang',color[g.r.gang]);
      const main=check(g.selected,P.name(g.r),on=>{g.selected=on;update();});
      main.disabled=!!g.blocked;
      info.append(el('strong',g.r.gang+'° TERNO'),el('span',equipment(g.eq)));
      const cell=(n,title)=>{const v=el('div',String(n),'af-count'+(n?'':' af-zero'));v.prepend(el('span',title));return v;};
      row.append(toggle(main,Per.label(g.r.time)),info,cell(g.load+g.load2,'Carga'),cell(g.disch+g.disch2,'Descarga'),actions);
      // À vista, só as bays. Percurso, horários e bay inicial ficam em um clique.
      const resolve=Fro.bayFor(ship.id),bays=[];
      for(const e of g.events){const b=e.bay&&resolve(e.bay);if(b&&bays.at(-1)!==b)bays.push(b);}
      const more=el('details','','af-more');
      more.append(el('summary',g.route&&bays.length<=6?(bays.length===1?'Bay ':'Bays ')+bays.join(' → '):'Ver percurso'),el('span',clock(g.events[0].t)+' – '+clock(g.events.at(-1).t),'af-route'));
      const route=el('div','','af-percurso');route.append(more);actions.append(route);
      const threshold=P.gapMinutes(ship.id,g.r.gang)*60000;
      for(let i=1;i<g.events.length;i++){
        const prev=g.events[i-1],next=g.events[i];
        if(next.t-prev.t>=threshold)route.append(el('span','Sem movimento de '+clock(prev.t)+' a '+clock(next.t),'af-gap'));
      }
      if(g.swap){
        const parts=(load,disch)=>[load&&load+' carga',disch&&disch+' descarga'].filter(Boolean).join(' e ')||'0';
        actions.append(el('div','TROCA às '+clock(g.r.time+g.swap.minute*60000)+' · '+equipment(g.eq)+': '+parts(g.load,g.disch)+' · '+equipment(g.swap.second)+': '+parts(g.load2,g.disch2),'af-swap-note'));
      }
      if(g.cut)actions.append(el('div',g.cut.change+' às '+clock(g.r.time+g.cut.minute*60000)+' · '+equipment(g.eq),'af-swap-note'));
      if(g.blocked)actions.append(el('div',g.blocked,'af-warn'));
      if(!g.added&&!g.swapped&&!g.moved)actions.append(el('span','Produção já importada','af-route'));
      for(const text of g.notes)actions.append(el('div',text,'af-warn'));
      const fields=el('fieldset');
      if(g.route)more.append(el('span',g.route,'af-route'));
      else fields.append(el('span','Não deu para montar o percurso sozinho. Confira as bays.','af-warn'));
      if(g.start)more.append(toggle(check(!!g.setStart,'Bay inicial',on=>{g.setStart=on;update();}),'Usar bay '+g.start+' como posição inicial'));
      // Uma ocorrência por linha, com o tempo dela na ponta. O tempo é por sigla: fica na primeira linha da sigla.
      const slots={};
      for(const a of g.actions){
        const line=el('div','','af-action'),slot=el('div','','af-slot');slots[a.code]??=slot;
        if(a.code==='CMO'){
          const text='Translado '+a.from+' → '+a.bay;
          const c=check(a.on,text,on=>{a.on=on;cas.disabled=!on;update();});
          const cas=check(a.casaria,'Casaria',on=>{a.casaria=on;update();});cas.disabled=!a.on;
          line.append(toggle(c,text));
          if(g.eq.startsWith('STS'))line.append(toggle(cas,'Casaria'));
        }else{
          const text=(a.opening?'Abrir':'Fechar')+' · bay '+a.bay;
          const q=el('input');q.type='text';q.inputMode='numeric';q.maxLength=2;q.placeholder='Qtd.';q.setAttribute('aria-label',text+' · quantidade de tampas');
          q.value=a.qty;q.oninput=()=>{a.qty=q.value.trim();update();};
          const qty=el('div','','af-qtd');qty.append(q,el('span','tampas'));line.append(el('strong',text),qty);
          const fill=a.opening?null:btn('',()=>{q.value=fill.dataset.qty;q.oninput();});
          if(fill)qty.append(fill);
          hatches.push({g,a,fill});
        }
        line.append(slot);fields.append(line);
      }
      const output=el('div','','af-output');actions.append(fields,output);
      function update(initial=false){
        row.classList.toggle('af-off',!g.selected);fields.disabled=!g.selected;
        output.replaceChildren();
        for(const slot of Object.values(slots))slot.replaceChildren();
        if(g.selected){
          try{
            const lines=phrases(g);
            output.title=lines.join('\n');
            if(lines.length){
              const text=remarks(g,lines),all=Oco.summarizeOccurrences(text);
              const row=E.previewOperations({id:ship.id,gang:g.r.gang,equipment:g.eq},g.r.key,text,all);
              if(all.moves)slots.CMO?.append(timeField('CMO',row.CMO));
              if(all.opened+all.closed)slots.HCT?.append(timeField('HCT',row.HCT));
              if(['HCT','CMO','HCM'].some(key=>g.values[key]!=null&&!g.times?.[key]))output.append(el('div','Ajustes já lançados serão mantidos.','af-warn'));
            }
          }catch(e){output.textContent=e.message;}
        }
        if(!initial)refresh();
      }
      // Campo de tempo editável. Vazio ou igual ao calculado volta ao automático.
      function timeField(code,calculated){
        const auto=toTime(calculated)||'';
        const box=el('div','','af-time'),input=el('input');
        input.type='text';input.inputMode='numeric';input.maxLength=5;input.placeholder=auto||'hh:mm';
        input.setAttribute('aria-label','Tempo de '+code+' · '+P.name(g.r));
        input.title='Minutos ou hh:mm. Apague para voltar ao calculado.';
        const edited=()=>Object.hasOwn(g.times||{},code);
        input.value=edited()?(toTime(g.times[code])||g.times[code]):auto;
        const reset=btn(auto?'Voltar a '+auto:'Limpar',()=>{delete g.times[code];input.value=auto;sync();refresh();},'af-reset');
        reset.title='Voltar ao tempo calculado';
        function sync(){
          const text=input.value.trim();
          box.classList.toggle('af-edited',edited());
          box.classList.toggle('af-invalid',!!text&&toTime(text)===null);
          reset.hidden=!edited();
        }
        input.oninput=()=>{
          const text=input.value.trim();g.times??={};
          if(!text||toTime(text)===auto)delete g.times[code];else g.times[code]=text;
          sync();
          if(!text||toTime(text)!==null)refresh();
        };
        input.onchange=()=>{refresh();};
        input.onblur=()=>{const time=toTime(input.value);if(time){input.value=time;if(edited())g.times[code]=time;}else if(!input.value.trim())input.value=auto;sync();};
        input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
        box.append(el('span',code),input,reset);sync();
        return box;
      }
      grid.append(row);update(true);
    }
    grid.refreshFilter?.();
    if(groups.length)box.append(grid);
    box.querySelector('.af-mudancas')?.addEventListener('mudou',refresh);
    root.append(error,footer);refresh();
  }
  window.addEventListener('vos-view',e=>{if(drawer.open){drawer.close();restore();}if(e.detail==='automatic'){page.hidden=false;start();}else{version++;}});
  window.addEventListener('vos-fleet-updated',()=>{if(!page.hidden)start();});
  const dropHint=el('div','','n4-drop-hint');
  const destination=el('strong');
  dropHint.append(destination,el('small','Solte aqui o MoveEvent do N4, a planilha VOS ou o backup')); 
  dropHint.hidden=true;document.body.append(dropHint);
  const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  let hideHint;
  document.addEventListener('dragover',e=>{
    if(e.defaultPrevented||!fileDrag(e))return;
    e.preventDefault();
    if(document.querySelector('dialog[open]'))return;
    if(dropHint.hidden){
      const ship=document.body.dataset.view==='automatic'?null:P.ship();
      destination.textContent=ship?.name?'Navio selecionado · '+ship.name:'Confira o navio após soltar o arquivo';
    }
    dropHint.hidden=false;clearTimeout(hideHint);hideHint=setTimeout(()=>dropHint.hidden=true,500);
  });
  document.addEventListener('drop',async e=>{
    dropHint.hidden=true;
    if(e.defaultPrevented||!fileDrag(e))return;
    e.preventDefault();
    if(document.querySelector('dialog[open]'))return;
    const files=Array.from(e.dataTransfer.files);
    if(!files.length)return;
    // Pedir já o acesso ao arquivo: depois do primeiro await o navegador não entrega mais.
    const item=Array.from(e.dataTransfer.items||[]).find(i=>i.kind==='file');
    const access=files.length===1&&item?.getAsFileSystemHandle?item.getAsFileSystemHandle().catch(()=>null):null;
    // Cada arquivo vai para o lugar certo: backup, planilha VOS ou MoveEvent.
    const kinds=await Promise.all(files.map(f=>window.vosWorkbook.kind(f)));
    if(kinds.length===1&&['vos','backup'].includes(kinds[0])){
      const handle=await access;
      return window.vosImport.openFile(files[0],handle?.kind==='file'?handle:null);
    }
    if(!Fro.fleet().length)return Est.notify('Cadastre um navio antes de importar o MoveEvent.');
    if(kinds.some(k=>k!=='sheet'))return Est.notify('Solte um MoveEvent (.xlsx), uma planilha VOS (.xlsm) ou um backup (.json).');
    if(document.body.dataset.view==='automatic')start(files);
    else window.vosAutomatic.inline(P.ship()?.id,files);
  });
})();
