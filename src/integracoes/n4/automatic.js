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
    const records=[],sheets=[],cranes=new Map(),visits=new Set(),positions=new Set();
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
          const code=N.codeOf(window.vosComum.semAcento(String(item.code??'').trim().toUpperCase())),unit=String(item.unit??'').replace(/\s/g,'').toUpperCase();
          c.moves.push({t:time,bay:place?String(+place[1]):'',code,id:unit&&JSON.stringify([unit,code,time]),gkey:String(item.eventId??'').trim()});
        }
        // O N4 escreve no alto quantos itens exportou e quando: serve para conferir o arquivo.
        const top=table.rows.slice(0,i).flatMap(row=>Object.values(row)).join(' '),made=/(\d{4})-(\d\d)-(\d\d)/.exec(top);
        sheets.push({name:file.name,rows:table.rows.length-i-1,listed:+(/(\d+)\s+item/i.exec(top)?.[1]??NaN),made:made?Date.UTC(+made[1],made[2]-1,+made[3]):0});
        found=true;
      }
      if(!found)throw Error(file.name+' · Selecione o MoveEvent com Crane CHE, From Position e To Position. Para outros formatos, use Lançamentos → Mais → Outros formatos N4.');
    }
    if(!visits.size)for(const pos of positions)visits.add(pos);
    if(visits.size>1)throw Error('Há viagens diferentes. Escolha arquivos de uma única viagem.');
    if(!cranes.size||cranes.size>30)throw Error('Confira as colunas de horário, equipamento e exclusão.');
    return {records,cranes,epoch,map,visit:[...visits][0],files:sheets};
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
      if(g.conflict&&g.added&&(g.values.LOAD!=null||g.values.DISCH!=null))g.notes.push('Substitui LOAD '+(g.values.LOAD??'—')+' e DISCH '+(g.values.DISCH??'—'));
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
          g.actions.push({code:'CMO',eq,from,bay,t,on:!manualCMO&&!!last&&t-last.t<=hour&&(last.gang==null||last.gang===g.r.gang),casaria:false});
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
    // Uma baixa só em outra bay, entre duas da mesma bay, costuma ser erro de quem baixou: o translado fica por conta da pessoa.
    const paths=new Map();
    for(const e of sorted(stream)){if(!e.bay)continue;if(!paths.has(e.eq))paths.set(e.eq,[]);paths.get(e.eq).push({t:e.t,bay:resolve(e.bay)});}
    for(const g of groups)for(const a of g.actions){
      if(a.code!=='CMO')continue;
      const path=paths.get(a.eq),i=path.findIndex(x=>x.t===a.t&&x.bay===a.bay),alone=n=>n>0&&path[n+1]&&path[n-1].bay===path[n+1].bay&&path[n].bay!==path[n-1].bay;
      const n=alone(i)?i:alone(i-1)?i-1:-1;
      if(n>0){a.lone=path[n].bay;a.on=false;}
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
  const changedHour=g=>g.selected&&!g.blocked&&(g.added||g.swapped||g.moved||phrases(g).length||g.setStart);
  function remarks(g,lines){
    const existing=g.before?g.before.split('\n'):[];
    return R.groupSameCodes([existing.join('\n'),...lines].filter(Boolean).join('\n'));
  }
  function apply(result){
    const {ship,groups}=result,chosen=groups.filter(changedHour),adopted=(result.changes||[]).filter(c=>c.on);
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
  const draws={file:'M13 2H5v20h14V8zM13 2v6h6M8 12h8M8 16h8',arrow:'M4 12h16m-6-6 6 6-6 6',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v6M12 7v.1',swap:'M3 8h18l-5-5m5 13H3l5 5',go:'M9 5l7 7-7 7',ok:'M4 12l5 5L20 6',time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',links:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',eye:'M2 12Q12 -3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'};
  function icon(name){
    const box=el('span','','rv-icone');box.setAttribute('aria-hidden','true');
    box.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+draws[name]+'"/></svg>';return box;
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
  const J=window.vosJanelas;
  let renovar=()=>{},mexeu=false;
  function restore(){
    if(page.parentNode!==drawer)return;
    version++;anchor.after(page);page.hidden=true;
    renovar=()=>{};mexeu=false;
    P.refresh();
  }
  drawer.addEventListener('close',()=>{if(!drawer.open)restore();});
  let requestedShipOpen='';
  // Um lançamento feito em outro lugar muda a base da prévia: ela é refeita, com as escolhas da pessoa.
  let refazer=0;
  function dadosMudaram(){
    if(!drawer.open)return;
    clearTimeout(refazer);refazer=+setTimeout(()=>{
      if(!drawer.open)return;
      if(/** @type {Element|null} */(document.activeElement)?.matches('.deck-import :is(input,select,textarea)'))return dadosMudaram();
      const y=drawer.scrollTop;renovar();drawer.scrollTop=y;
    },160);
  }
  for(const nome of ['vos-context','vos-records-synced','vos-equipment-updated','vos-rates-updated','vos-analysis-settings'])window.addEventListener(nome,dadosMudaram);
  window.vosAutomatic.inline=(id,files)=>{
    // Uma importação por vez: a que está aberta não é trocada por engano.
    if(drawer.open&&!files){J.de(drawer)?.mostrar();if(requestedShipOpen===id)return;if(J.de(drawer)?.o.podeFechar())return Est.notify('Conclua ou descarte a importação aberta antes de começar outra.');}
    else if(drawer.open&&J.de(drawer)?.o.podeFechar()){J.de(drawer).mostrar();return Est.notify('Conclua ou descarte a importação aberta antes de começar outra.');}
    requestedShip=id;requestedShipOpen=id;mexeu=false;drawer.append(page);page.hidden=false;
    start(files);
    const nome=Fro.fleet().find(s=>s.id===id)?.name,texto={titulo:'Importar MoveEvent'+(nome?' · '+nome:''),curto:'Importar N4'};
    J.abrir(drawer,{tipo:'importar',chave:'importar',unica:true,larg:1160,alt:800,...texto,podeFechar:()=>mexeu?'A importação ainda não foi concluída.':'',aoVoltar:()=>renovar()}).rotular(texto);
    page.querySelector('.af-file button')?.focus();drawer.scrollTop=0;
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
    // O que a pessoa já fez nesta conferência: aba, hora aberta e quadros abertos.
    let chosen=false,linksOpen=false,previewOpen=false,movesOpen=false,appliedRows=[],steps=[],totals=null,totalsShip='';
    const hours=new Map(),oldOpen=new Set();
    renovar=()=>{
      const agora=Fro.fleet(),id=picker.value;
      if(!agora.some(s=>s.id===id))return void J.de(drawer)?.fechar(true);
      fleet.splice(0,fleet.length,...agora);if(input&&content.querySelector('.rv-rodape'))render(true);
    };
    content.addEventListener('change',()=>{mexeu=true;});content.addEventListener('input',()=>{mexeu=true;});
    content.addEventListener('click',e=>{if(/** @type {Element} */(e.target).closest('button:not(.rv-abre,.rv-terno,.rv-link)')&&content.querySelector('.rv-rodape'))mexeu=true;});
    function render(keepLinks=false){

      const ship=fleet.find(s=>s.id===picker.value);
      // Em janela, a importação não muda o navio que está em Lançamentos.
      if(page.parentNode!==drawer)window.dispatchEvent(new CustomEvent('vos-analysis-ship',{detail:ship.id}));
      if(!input)return;
      if(input.matches.length&&!input.matches.includes(ship.id)){
        content.replaceChildren(el('p','Viagem vinculada a '+fleet.filter(s=>input.matches.includes(s.id)).map(s=>s.name).join(' / ')+'. Confira o navio.','af-error'));
        return;
      }
      const focused=content.contains(document.activeElement)&&document.activeElement.getAttribute('aria-label');
      status.textContent='';
      const cranes=[...input.cranes.values()];
      if(!keepLinks||totalsShip!==ship.id){totals=arrivals(ship,cranes);totalsShip=ship.id;}
      if(!keepLinks){
        applied.clear();drafts.clear();hours.clear();oldOpen.clear();activeId='';appliedRows=[];steps=[];chosen=linksOpen=previewOpen=movesOpen=false;
        for(const c of cranes)c.gang=matches(ship,c)||'';
        input.swaps=[];input.changes=[];
      }
      // Os dois guindastes no mesmo terno e na mesma hora também podem ser troca que a bay não mostrou.
      for(const s of swaps(ship,{cranes:new Map(cranes.map(c=>[c.id,{...c,gang:Number(c.gang)||c.gang}]))})){
        if(input.swaps.some(o=>o.id===s.id))continue;
        const yes=known(ship,s)??(refused(ship).includes(s.id)?false:undefined);
        // Sem resposta, a hora já aparece como troca; importar só depois do sim.
        input.swaps.push({...s,yes:yes??true,ask:yes===undefined});
      }
      input.changes=S.find(ship,input);
      for(const s of input.changes)if(s.yes===undefined&&refused(ship).includes(s.id))s.yes=false;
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
        const has=eq=>u.cranes.some(c=>c.eq===eq);
        u.swaps=input.swaps.filter(s=>has(s.second)||s.yes&&has(s.first));
        u.moves=input.changes.filter(s=>has(s.eq)||s.yes===undefined&&has(s.follow));
        u.asks=()=>[...u.swaps.filter(s=>s.ask),...u.moves.filter(s=>s.yes===undefined)];
      }
      const choices=[['','Escolher terno'],...Array.from({length:5},(_,i)=>[i+1,(i+1)+'° TERNO']),['auto','Seguir horários do VOS'],['skip','Ignorar equipamento']];
      const readUnit=u=>preview(ship,{...input,every:input.records,records:input.records.filter(row=>u.cranes.some(c=>c.id===N.craneCode(row.equipment))),cranes:new Map(u.cranes.map(c=>[c.id,c]))});
      let previous={};
      try{previous=JSON.parse(localStorage.getItem('vos-n4-moves-v1')||'{}');}catch{}
      const shifted=set=>input.changes.some(s=>s.yes&&s.kind==='T'&&set.some(x=>x.eq===s.eq));
      const share=u=>{
        for(const set of u.sets)for(const other of set)other.gang=set[0].gang;
        // Quem entrou por uma troca fica no terno em que o outro estava naquele momento.
        for(const s of input.swaps.filter(s=>s.yes).sort((a,b)=>a.start-b.start)){
          const next=u.cranes.find(x=>x.eq===s.second);
          if(next&&next.first>=s.start&&Number(next.gang))next.gang=S.gangAt(input,s.first,s.start)||next.gang;
        }
      };
      for(const u of units){
        for(const set of u.sets){
          const c=set[0],joined=set.length>1,shifts=shifted(set);
          if(!keepLinks||!c.gang||Number(c.gang)>5||(joined||shifts)&&!Number(c.gang)&&c.gang!=='skip')
            c.gang=shifts&&S.origin(ship,input,c.eq)||(joined?jointGang(ship,set):matches(ship,c))||recentGang(ship,c,previous);
          if(shifts&&c.gang==='auto')c.gang='';
        }
        share(u);
        // O que o equipamento traz de novo. Sem novidade, ele não entra na fila de conferência.
        u.skip=u.sets.every(set=>set[0].gang==='skip');u.open=u.sets.some(set=>!set[0].gang);
        u.news=u.skip?{added:0,extra:0,gangs:[]}:null;
        if(!u.skip&&!u.open)try{
          const r=readUnit(u);
          u.news={added:r.groups.reduce((n,g)=>n+g.added,0),extra:r.changes.length+r.groups.filter(g=>g.conflict||g.blocked||g.swapped||g.moved).length,changes:r.changes.length,gangs:[...new Set(r.groups.map(g=>g.r.gang))]};
        }catch{}
        u.quiet=!!u.news&&!u.news.added&&!u.news.extra&&!u.asks().length;
        const own=[...new Set(u.sets.map(set=>Number(set[0].gang)).filter(Boolean))];
        u.gangs=own.length?own:(u.news?.gangs||[]);
        u.label=u.gangs.length?u.gangs.map(g=>g+'º').join(' + ')+(u.gangs.length>1?' ternos':' terno'):'';
      }
      units.sort((a,b)=>(a.gangs[0]||9)-(b.gangs[0]||9)||a.cranes[0].first-b.cranes[0].first);
      if(!chosen||!units.some(u=>u.cranes.some(c=>c.id===activeId)))activeId=(units.find(u=>!u.quiet&&!applied.has(u.id))||units[0]).id;
      const unit=units.find(u=>u.cranes.some(c=>c.id===activeId));activeId=unit.id;
      const following=()=>units.find(u=>u!==unit&&!applied.has(u.id)&&!u.skip&&!u.quiet);

      const card=el('section','','rv'),review=el('div');
      card.style.setProperty('--gang',color[unit.gangs[0]]||'var(--blue)');
      card.append(header(ship,cranes));
      const tabs=el('div','','rv-ternos');
      for(const u of units){
        const tab=btn('',()=>{if(u!==unit||applied.has(u.id))switchTo(u.id);},'rv-terno'),done=applied.has(u.id);
        tab.dataset.crane=u.id;tab.setAttribute('aria-pressed',String(u===unit));
        tab.style.setProperty('--gang',color[u.gangs[0]]||'var(--blue)');
        tab.append(el('b',u.label||(u.skip?'Ignorado':'Sem terno')),el('span',u.name()));
        const n=u.news;
        if(done){const ok=el('em','✓');ok.title='Já importado';tab.append(ok);}
        else if(n)tab.append(el('em',n.added?String(n.added):n.extra?n.extra+' a conferir':'sem novidade'));
        if(!done&&(u.asks().length||u.open)){const dot=el('i');dot.title=u.open?'Falta escolher o terno':'Pergunta sem resposta';tab.append(dot);}
        tabs.append(tab);
      }
      const need=units.some(u=>u.open),links=el('div','','rv-vinculos'),show=need||linksOpen;
      const toggleLinks=btn('Vínculos',()=>{linksOpen=!show;render(true);},'rv-link rv-abre-vinculos');
      toggleLinks.prepend(icon('links'));toggleLinks.disabled=need;toggleLinks.setAttribute('aria-expanded',String(show));tabs.append(toggleLinks);
      card.append(tabs);
      if(show){
        links.append(el('p',need?'O N4 informa só o guindaste. Diga em que terno cada um trabalhou.':'Em que terno cada guindaste trabalhou.'));
        for(const u of units)for(const set of u.sets)links.append(linkBox(u,set));
        card.append(links);
      }
      overview();
      card.append(review);
      content.replaceChildren(card,fileLine());
      run();
      if(focused)content.querySelector('[aria-label="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});

      function switchTo(id){
        activeId=id;chosen=true;previewOpen=movesOpen=false;render(true);if(drawer.open)drawer.scrollTop=0;else window.scrollTo({top:0});
      }
      function linkBox(u,set){
        const c=set[0],joined=set.length>1,shifts=shifted(set);
        const box=el('div','','rv-vinculo'),meta=el('div');box.style.setProperty('--gang',color[c.gang]||'var(--line-3)');
        const known=N.suggestion(c.id),shown=joined?set.map(x=>equipment(x.eq)).join(' → '):known?equipment(known):c.id;
        meta.append(el('strong',shown),el('span',clock(c.first)+' – '+clock(Math.max(...set.map(x=>x.last)))+(shifts?' · terno em que começou':'')));
        const again=()=>{linksOpen=true;share(u);render(true);};
        const eq=select(Val.equipmentOptions.map(id=>[id,id?equipment(id):'Equipamento']),c.eq,'Equipamento '+c.id);
        // Código conhecido já diz qual é o equipamento: só falta o terno.
        eq.hidden=joined||!!known;
        eq.onchange=()=>{c.eq=eq.value;c.gang=matches(ship,c);again();};
        const gang=select(joined||shifts?choices.filter(([k])=>k!=='auto'):choices,c.gang,'Terno de '+shown);
        gang.onchange=()=>{c.gang=gang.value;again();};
        box.append(meta,eq,gang);
        // O VOS não percebeu, mas o guindaste mudou de terno: a pessoa aponta em qual mudança de bay foi.
        const spots=joined||!c.eq||c.gang==='skip'?[]:S.places(ship,input,c.eq);
        if(spots.length){
          const pick=select([['','Mudou de terno?'],...spots.map((s,i)=>[String(i),clock(s.start)+' · bay '+s.from+' → '+s.bay])],'','Mudou de terno · '+shown);
          pick.onchange=()=>{const s=spots[pick.value];if(!s)return;input.changes=input.changes.filter(x=>x.id!==s.id);input.changes.push(s);render(true);};
          box.append(pick);
        }
        return box;
      }
      // Só aparece quando há algo além de baixas novas: nada novo, ou baixas que mudaram no N4.
      function overview(){
        const list=units.map(u=>u.news).filter(Boolean),sum=k=>list.reduce((n,x)=>n+(x[k]||0),0),still=units.filter(u=>u.quiet).length;
        const added=sum('added'),changed=sum('changes');
        const text=changed?[added?(added===1?'1 baixa nova':added+' baixas novas'):'Nenhuma baixa nova',changed===1?'1 mudou no N4':changed+' mudaram no N4',still&&(still===1?'1 equipamento sem novidade':still+' equipamentos sem novidade')].filter(Boolean).join(' · ')
          :!added&&!sum('extra')&&!applied.size&&list.length===units.length?'Nada novo neste arquivo. Tudo o que ele traz já está no VOS.':'';
        if(text)card.append(el('p',text,'af-novidades'));
      }
      function run(){
        const cards=()=>[...unit.swaps.map(s=>swapCard(ship,s)),...unit.moves.map(s=>changeCard(ship,s))];
        const plain=text=>{
          const box=el('div','','rv-vazio');box.append(el('p',text));
          const list=cards();if(list.length){const ask=el('div','','rv-perguntas');ask.append(...list);box.append(ask);}
          review.append(box);
        };
        if(unit.skip)return plain('Equipamento ignorado nesta importação.');
        if(unit.open)return plain('Escolha o terno de '+unit.name()+' para conferir os horários.');
        let result;
        try{result=readUnit(unit);}catch(e){status.textContent=e.message;return plain('Resolva o aviso acima para conferir as horas de '+unit.name()+'.');}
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
            if(a.code==='HCT'){a.qty=old.qty;a.none=old.none;}
            else{a.casaria=old.casaria;if(old.auto===a.auto)a.on=old.on;}
          }
        }
        for(const g of result.groups){
          drafts.set(hourDraft(g),g);
          for(const a of g.actions)drafts.set(actionDraft(a),a);
        }
        renderReview(review,result,{unit,following,
          title:[unit.label,unit.name()].filter(Boolean).join(' · '),
          cards:g=>[...unit.swaps.filter(s=>home(result.groups,s)===g).map(s=>swapCard(ship,s)),...unit.moves.filter(s=>home(result.groups,s)===g).map(s=>changeCard(ship,s))],
          asked:g=>unit.asks().find(s=>home(result.groups,s)===g),
          hour:{get:()=>hours.get(unit.id),set:k=>hours.set(unit.id,k)},
          old:{get:()=>oldOpen.has(unit.id),set:on=>on?oldOpen.add(unit.id):oldOpen.delete(unit.id)},
          preview:{get:()=>previewOpen,set:on=>{previewOpen=on;}},moves:{get:()=>movesOpen,set:on=>{movesOpen=on;}},
          links:()=>{linksOpen=true;render(true);},
          done:(rows,text)=>{
            for(const g of result.groups){drafts.delete(hourDraft(g));for(const a of g.actions)drafts.delete(actionDraft(a));}
            window.vosUndo?.flush();const step=window.vosUndo?.steps().at(-1);if(step&&!steps.includes(step))steps.push(step);
            linksOpen=false;applied.add(unit.id);appliedRows.push(...rows);
            const next=following();
            if(next){Est.notify((unit.label||unit.name())+' importado. Agora '+(next.label||next.name())+'.');switchTo(next.id);return;}
            content.replaceChildren(finished(ship,text));setTimeout(()=>{mexeu=false;});
            if(drawer.open)drawer.scrollTop=0;else window.scrollTo({top:0});
          }});
      }
    }
    // Hora em que a pergunta aparece: a da troca, a da volta ou, se ela não está no arquivo, a seguinte.
    function home(groups,s){
      const time=s.time??Math.floor(s.start/hour)*hour,eq=s.second||s.eq,of=g=>g.eq===eq||g.swap?.second===eq;
      return groups.find(g=>g.r.time===time&&of(g))||groups.find(g=>g.r.time===time)||groups.find(g=>g.r.time>time)||groups.at(-1);
    }
    // Quantas baixas o arquivo traz e quantas o VOS já tinha quando ele foi aberto.
    function arrivals(ship,cranes){
      const ids=new Set(),gkeys=new Set(),seen=new Set(),n={all:0,old:0,load:0,disch:0};
      for(const [k,list] of Object.entries(window.vosComum.read('vos-n4-moves-v1')))if(Per.decode(k)?.id===ship.id)for(const e of list){ids.add(e.id);if(e.gkey)gkeys.add(e.gkey);}
      for(const c of cranes)for(const m of c.moves){
        if(!m.code||!m.id||seen.has(m.id))continue;
        seen.add(m.id);n.all++;n[m.code==='LOAD'?'load':'disch']++;
        if(ids.has(m.id)||m.gkey&&gkeys.has(m.gkey))n.old++;
      }
      return n;
    }
    function header(ship,cranes){
      const top=el('header','','rv-topo'),mark=el('span','','rv-marca'),info=el('div'),sums=el('div','','rv-totais');
      const first=Math.min(...cranes.map(c=>c.first)),last=Math.max(...cranes.map(c=>c.last)),same=Per.dateLabel(first)===Per.dateLabel(last);
      mark.append(icon('file'));
      info.append(el('h1','Revisar MoveEvent'),el('small',[ship.name,input.visit,same?Per.dateLabel(first)+' · '+clock(first)+' – '+clock(last):dateTime(first)+' – '+dateTime(last)].filter(Boolean).join(' · ')));
      const sum=(n,text)=>{const s=el('span');s.append(el('b',String(n)),document.createTextNode(' '+text));sums.append(s);},one=(n,a,b)=>n===1?a:b,t=totals;
      if(t.old){sum(t.all-t.old,one(t.all-t.old,'nova baixa','novas baixas'));sum(t.old,'já no VOS');}
      else{sum(t.all,one(t.all,'baixa','baixas'));sum(t.load,one(t.load,'carga','cargas'));sum(t.disch,one(t.disch,'descarga','descargas'));}
      top.append(mark,info,sums);return top;
    }
    // Viagem, data e contagem do arquivo. Diferença não trava: fica à vista, em uma linha.
    function fileLine(){
      const line=el('details','','rv-arquivo'),diff=[],text=[],all=[...input.cranes.values()];
      const last=Math.max(...all.map(c=>c.last)),day=t=>Math.floor(t/86400000);
      for(const f of input.files||[]){
        text.push(f.name+' · '+f.rows+(f.rows===1?' linha':' linhas')+' de movimento.');
        if(Number.isFinite(f.listed)&&f.listed!==f.rows){diff.push('contagem');text.push('O cabeçalho do arquivo cita '+f.listed+(f.listed===1?' item':' itens')+' e ele traz '+f.rows+'.');}
        if(f.made&&day(f.made)<day(last)){diff.push('data');text.push('A exportação está com a data '+Per.dateLabel(f.made)+', e a última baixa é de '+Per.dateLabel(last)+'. Confira a data antes de importar.');}
      }
      if(!input.visit)text.push('O arquivo não informa a viagem.');
      const names=[...new Set(diff)].sort().reverse();
      line.append(el('summary',names.length?'Conferir arquivo · '+names.join(' e ')+(names.length>1?' divergentes':' divergente'):'Detalhes do arquivo'),...text.map(t=>el('p',t)));
      const box=el('div','','rv-pe');box.append(line,btn('Trocar arquivo',()=>file.click(),'rv-link'));
      return box;
    }
    function finished(ship,text){
      const done=el('section','','af-box af-done');
      if(!appliedRows.length)done.append(el('h2',ship.name+' · '+text[0]),el('span',text[1]));
      else{
        const rows=appliedRows.slice().sort((a,b)=>a.r.time-b.r.time||a.r.gang-b.r.gang),links=el('div','','af-shortcuts'),last=rows.at(-1);
        done.append(el('h2',ship.name+' · '+rows.length+(rows.length===1?' hora importada':' horas importadas')),
          el('span','Dados salvos neste navegador. Abra um horário para continuar o preenchimento.'),
          btn('Continuar · '+P.name(last.r)+' →',()=>R.open(ship,last.r),'af-primary'));
        for(const g of rows){
          const link=btn(P.name(g.r)+' · '+equipment(g.eq)+' →',()=>R.open(ship,g.r));
          link.style.setProperty('--gang',color[g.r.gang]);links.append(link);
        }
        done.append(links);
      }
      const foot=el('div','','af-shortcuts');foot.style.setProperty('--gang','var(--line-2)');foot.append(btn('Nova importação',()=>file.click()));
      // Só enquanto a importação ainda é a última coisa feita; depois disso, vale o Ctrl+Z.
      if(steps.length)foot.append(btn('Desfazer importação',()=>{
        if(window.vosUndo.steps().at(-1)!==steps.at(-1)){Est.notify('Houve outra mudança depois. Use Ctrl+Z para voltar aos poucos.');return;}
        while(steps.length&&window.vosUndo.steps().at(-1)===steps.at(-1)){steps.pop();window.vosUndo.undo();}
        applied.clear();appliedRows=[];steps=[];chosen=false;render(true);Est.notify('Importação desfeita.');
      }));
      done.append(foot);return done;
    }
    // Troca de guindaste, perguntada na hora em que ela aconteceu.
    function swapCard(ship,s){
      const a=equipment(s.first),b=equipment(s.second),box=el('div','','rv-pergunta');
      const answer=yes=>{
        s.yes=yes;s.ask=false;remember(ship,s.id,!yes);
        // Desfeita a ligação, cada guindaste volta a procurar o próprio terno.
        if(!yes)for(const c of input.cranes.values())if([s.first,s.second].includes(c.eq))c.gang=matches(ship,c)||'';
        render(true);
      };
      if(!s.yes){
        const p=el('p','Sem troca entre '+a+' e '+b+' em '+Per.label(s.time)+'. ');p.append(btn('Houve troca',()=>answer(true),'rv-texto'));box.append(p);return box;
      }
      box.append(el('h3',s.ask?'O '+b+' assumiu o lugar do '+a+'?':'Troca de guindaste · '+a+' → '+b),
        el('p',(s.bay?'Bay '+s.bay+'. ':'')+'A última baixa do '+a+' foi às '+clock(s.stop)+' e a primeira do '+b+', às '+clock(s.start)+'.'+(s.minute&&s.ask?' Confira o horário real da troca.':'')),
        choice(['Sim, houve troca','Não houve troca'],s.ask?undefined:0,i=>answer(!i)));
      if(s.minute)box.append(timeInput(s.ask?'Horário sugerido':'Hora da troca',s.time,s.minute,n=>{s.minute=n;render(true);},'O tempo parado antes dela fica com o '+a+'.'));
      return box;
    }
    function choice(names,on,run){
      const box=el('div','','rv-opcoes');
      names.forEach((name,i)=>{const b=btn(name,()=>run(i),'rv-opcao');b.setAttribute('aria-pressed',String(on===i));b.setAttribute('aria-label',name);box.append(b);});
      return box;
    }
    function timeInput(caption,time,minute,save,title=''){
      const node=el('input');node.type='time';node.value=clock(time+minute*60000);node.title=title;
      node.onchange=()=>{
        const [h,m]=node.value.split(':').map(Number),n=(h*60+m-time/60000%1440+1440)%1440;
        if(!(n>0&&n<60)){node.value=clock(time+minute*60000);status.textContent='O horário precisa ser dentro de '+Per.label(time)+'.';return;}
        save(n);
      };
      const line=el('label','','rv-horario');line.append(el('span',caption),node);return line;
    }
    // SAIU e ENTROU: o guindaste foi para outro terno (T) ou saiu e voltou (P).
    function changeCard(ship,s){
      const box=el('div','','rv-pergunta'),name=equipment(s.eq),other=s.follow?equipment(s.follow):'';
      const answer=yes=>{
        s.yes=yes;
        if(s.manual&&!yes)input.changes=input.changes.filter(x=>x!==s);else remember(ship,s.id,!yes);
        const c=[...input.cranes.values()].find(c=>c.eq===s.eq);
        if(s.kind==='T'&&!Number(c.gang)&&c.gang!=='skip')c.gang='';
        render(true);
      };
      if(s.yes===false){
        const p=el('p',(s.kind==='T'?name+' continuou no mesmo terno às '+clock(s.start)+'.':name+' ficou parado de '+clock(s.stop)+' a '+clock(s.start)+', sem sair do terno.')+' ');
        p.append(btn(s.kind==='T'?'Mudou de terno':'Saiu e voltou',()=>answer(true),'rv-texto'));box.append(p);return box;
      }
      const day=Per.dateLabel(s.stop)===Per.dateLabel(s.start)?'':Per.dateLabel(s.start)+' ',asking=s.yes===undefined;
      const facts=s.kind==='T'
        ?[s.from&&'Bay '+s.from+' até '+clock(s.stop),'bay '+s.bay+' às '+day+clock(s.start),other&&'onde estava o '+other].filter(Boolean).join(' · ')+'.'
        :'Parou às '+clock(s.stop)+' e voltou às '+day+clock(s.start)+'. Os outros guindastes seguiram trabalhando.';
      const title=s.kind==='T'?asking?other?'O '+name+' passou para o terno do '+other+'?':'O '+name+' mudou de terno?':name+' mudou de terno':asking?'O '+name+' saiu do terno e depois voltou?':name+' saiu e voltou';
      box.append(el('h3',title),el('p',facts),choice(s.kind==='T'?['Sim, mudou de terno','Não mudou']:['Sim, saiu e voltou','Não, ficou parado'],asking?undefined:0,i=>answer(!i)));
      if(asking)return box;
      if(s.kind==='T'){
        const to=select([['','Escolher terno'],...Array.from({length:5},(_,i)=>[String(i+1),(i+1)+'° TERNO'])],String(S.target(input,s)||''),'Terno para onde foi o '+name);
        to.onchange=()=>{s.gang=Number(to.value);render(true);};
        const line=el('label','','rv-horario');line.append(el('span','Foi para'),to);box.append(line);
      }
      const time=(caption,at,both)=>timeInput(caption,at.time,at.minute,n=>{for(const x of both)x.minute=n;render(true);});
      if(S.crosses(s))box.append(el('p','Foi na virada do turno: vai sem SAIU e ENTROU. Lance a passagem de serviço na 1ª hora do turno novo.'));
      else if(s.same)box.append(time('Horário',s.out,[s.out,s.in]));
      else box.append(time('SAIU',s.out,[s.out]),time('ENTROU',s.in,[s.in]));
      return box;
    }
    async function load(files){
      if(!files.length)return;
      const token=++loadId;
      status.textContent='';input=null;content.replaceChildren();source.hidden=head.hidden=false;
      open.disabled=true;desc.textContent='Lendo movimentos…';
      try{
        const parsed=await readFiles(files);
        if(generation!==version||token!==loadId)return;
        input=parsed;
        const matches=knownShips(fleet,input.visit);
        input.matches=matches.map(s=>s.id);
        if(matches.length===1&&!picker.disabled)picker.value=matches[0].id;
        source.hidden=true;head.hidden=picker.disabled||fleet.length<2;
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
    page.ondragover=e=>{e.preventDefault();source.classList.add('over');};
    page.ondragleave=()=>source.classList.remove('over');
    page.ondrop=e=>{e.preventDefault();source.classList.remove('over');load(Array.from(e.dataTransfer.files));};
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
  // Uma tela por terno: a tabela das horas de um lado, a conferência da hora do outro.
  function renderReview(root,result,view){
    const {groups,ship,skipped,changes}=result,resolve=Fro.bayFor(ship.id),{unit}=view;
    const names={LOAD:'Carga',DISCH:'Descarga'},zoneOf=e=>e.tier>=80?'Deck':e.tier>=2?'Porão':'';
    const minutes=(a,b)=>Math.round((b.t-a.t)/60000),plural=(n,a,b)=>n+' '+(n===1?a:b);
    const every=sorted(groups.flatMap(g=>g.events));
    const lists=el('div','','rv-lista'),side=el('aside','','rv-lado'),panels=el('div','','rv-paineis');
    const footer=el('footer','','rv-rodape'),error=el('div','','af-error');error.setAttribute('role','alert');
    if(!groups.length&&!changes.length){
      const box=el('div','','rv-vazio');box.append(el('p','Nenhum movimento para os ternos e guindastes escolhidos.'));root.append(box);return;
    }
    // Intervalos dentro da hora, do tamanho que a pessoa escolheu acompanhar (padrão 8 min).
    const limit=g=>P.gapMinutes(ship.id,g.r.gang);
    const gapsOf=g=>g.events.slice(1).map((e,i)=>({a:g.events[i],b:e})).filter(x=>x.b.t-x.a.t>=limit(g)*60000);
    const hatch=a=>a.code==='HCT',open=a=>hatch(a)&&!a.qty&&!a.none;
    const pending=g=>!!view.asked(g)||g.selected&&g.actions.some(open);
    const hidden=g=>g.old&&!g.blocked&&!g.conflict&&!view.asked(g);
    const visible=()=>groups.filter(g=>view.old.get()||!hidden(g));
    let here=groups.find(g=>g.r.key===view.hour.get()&&(view.old.get()||!hidden(g)));
    const pick=()=>visible().find(g=>view.asked(g))||visible().find(pending)||visible()[0];
    here??=pick();
    // Saldo de tampas da bay, contando o que foi respondido nas horas anteriores desta conferência.
    function balance(target){
      let extra=0;
      for(const g of groups)for(const a of g.actions){
        if(a===target)return Math.max(0,a.open+extra);
        if(hatch(a)&&a.bay===target.bay&&g.selected&&/^[1-9]\d?$/.test(a.qty))extra+=(a.opening?1:-1)*Number(a.qty);
      }
      return 0;
    }
    function state(g){
      const ask=view.asked(g);
      if(g.blocked)return ['Rever vínculo','alerta'];
      if(ask)return [ask.second?'Confirmar troca':ask.kind==='T'?'Mudou de terno?':'Saiu e voltou?','alerta','swap'];
      if(g.old&&!g.selected&&!g.conflict)return ['Já no VOS','limpo','ok'];
      if(g.conflict&&!g.selected)return ['Diferente do VOS','alerta'];
      if(!g.selected)return ['Fora da seleção',''];
      const wait=g.actions.find(open);
      if(wait)return [wait.opening?'Abriu tampas?':'Fechou tampas?','alerta'];
      if(g.conflict)return ['Vai substituir','alerta'];
      if(g.swap)return ['Troca · '+clock(g.r.time+g.swap.minute*60000),'certo','ok'];
      if(g.cut)return [g.cut.change+' · '+clock(g.r.time+g.cut.minute*60000),'certo','ok'];
      const lids=g.actions.filter(hatch).reduce((n,a)=>n+Number(a.qty||0),0);
      if(lids)return [plural(lids,'tampa','tampas'),'certo','ok'];
      const gap=Math.max(0,...gapsOf(g).map(x=>minutes(x.a,x.b)));
      return gap?[gap+' min sem baixa','tempo','time']:['Sem pendência','limpo','ok'];
    }
    const tag=([text,kind,name])=>{const n=el('span',text,'rv-selo'+(kind?' rv-'+kind:''));if(name)n.prepend(icon(name));return n;};
    function route(g){
      const box=el('div','','rv-bays'),stops=[];
      for(const e of g.events){
        const bay=e.bay&&resolve(e.bay);if(!bay)continue;
        if(stops.at(-1)?.bay!==bay)stops.push({bay,zones:[]});
        const zone=zoneOf(e),list=stops.at(-1).zones;if(zone&&list.at(-1)!==zone)list.push(zone);
      }
      const words=s=>s.bay+(s.zones.length?' '+s.zones.join(' → '):'');
      box.title='Bays '+stops.map(words).join(' → ');
      const cut=stops.length>3?[stops[0],null,stops.at(-1)]:stops;
      cut.forEach((s,i)=>{
        if(i)box.append(icon('arrow'));
        if(!s){box.append(el('small','+'+(stops.length-2)+' bays'));return;}
        const bay=el('span');bay.append(el('b',s.bay));
        s.zones.slice(0,3).forEach((z,j)=>{if(j)bay.append(icon('arrow'));bay.append(el('small',z));});
        box.append(bay);
      });
      if(!stops.length)box.append(el('small','Sem bay no arquivo'));
      return box;
    }
    const cargo=g=>g.load+g.load2,disch=g=>g.disch+g.disch2,ready=()=>groups.filter(g=>g.selected&&!g.blocked);
    function go(g,scroll=true){
      here=g;view.hour.set(g.r.key);view.moves.set(false);drawList();drawSide();
      if(scroll&&window.matchMedia?.('(max-width:930px)').matches)side.scrollIntoView({block:'nearest'});
    }
    // Refaz a tabela sem perder o foco de quem está no teclado.
    function drawList(){
      const focus=lists.contains(document.activeElement)&&document.activeElement.getAttribute('aria-label');
      lists.replaceChildren();
      const old=groups.filter(hidden),shown=visible(),fresh=shown.filter(g=>!g.blocked),days=new Set(groups.map(g=>Per.dateLabel(g.r.time))),many=new Set(groups.map(g=>g.r.gang)).size>1;
      const update=!!old.length||groups.some(g=>g.events.length>g.added),wait=groups.filter(pending);
      const head=el('div','','rv-cabeca');
      head.append(el('h2',!update?'Horas do '+(unit.label||unit.name()):groups.some(g=>g.added)?'Atualização da hora':'Horas já importadas'));
      if(wait.length){
        const b=btn(plural(wait.length,'decisão','decisões')+' · Revisar',()=>{const i=wait.indexOf(here);go(wait[(i+1)%wait.length]);},'rv-link');b.append(icon('arrow'));head.append(b);
      }else head.append(tag(['Sem perguntas','certo']));
      lists.append(head);
      if(skipped.length){
        const details=el('details','','af-warn');
        details.append(el('summary',plural(skipped.length,'registro ignorado','registros ignorados')+' · ver motivos'),...skipped.slice(0,50).map(t=>el('div',t)));
        lists.append(details);
      }
      if(changes.length)lists.append(changed());
      if(old.length){
        const line=el('div','','rv-anteriores'),hints=old.filter(g=>g.actions.length).length,last=old.at(-1),n=old.reduce((n,g)=>n+g.events.length,0);
        line.append(el('span',plural(n,'baixa','baixas')+' até '+clock(last.r.time+hour-60000)+' já no VOS'+(hints?' · '+hints+(hints===1?' hora':' horas')+' com sugestão':'')),
          btn(view.old.get()?'Ocultar anteriores':'Ver anteriores',()=>{view.old.set(!view.old.get());if(!visible().includes(here))here=pick();drawList();drawSide();},'rv-link'));
        lists.append(line);
      }
      if(shown.length){
        const table=el('div','','rv-tabela'),labels=el('div','','rv-linha rv-titulos');
        const all=check(fresh.length>0&&fresh.every(g=>g.selected),'Incluir todas as horas',on=>{for(const g of fresh)g.selected=on;refresh();});
        all.indeterminate=!all.checked&&fresh.some(g=>g.selected);all.disabled=!fresh.length;
        const wrap=el('label');wrap.append(all);labels.append(wrap,...['Hora','Carga','Desc.','Bays trabalhadas','Conferência',''].map(t=>el('span',t)));
        table.append(labels);
        let day='';
        for(const g of shown){
          if(day!==Per.dateLabel(g.r.time)){day=Per.dateLabel(g.r.time);if(days.size>1)table.append(el('div',day,'rv-dia'));}
          const row=el('div','','rv-linha rv-hora'+(g===here?' rv-aqui':'')+(!g.selected?' rv-fora':''));row.dataset.hour=g.r.key;
          const box=el('label'),main=check(g.selected,P.name(g.r),on=>{g.selected=on;refresh();});main.disabled=!!g.blocked;box.append(main);
          const time=btn(Per.label(g.r.time),()=>go(g),'rv-abre');time.setAttribute('aria-label','Conferir '+P.name(g.r));if(g===here)time.setAttribute('aria-current','true');
          if(many){const s=el('small',g.r.gang+'º terno');s.style.color=color[g.r.gang];time.append(s);}
          const num=n=>el('span',String(n),n?'rv-num':'rv-num rv-zero'),status=el('div','','rv-estado');status.append(tag(state(g)));
          row.append(box,time,num(cargo(g)),num(disch(g)),route(g),status,icon('go'),el('small',cargo(g)&&disch(g)?cargo(g)+' C · '+disch(g)+' D':cargo(g)?plural(cargo(g),'carga','cargas'):plural(disch(g),'descarga','descargas'),'rv-cel'));
          table.append(row);
        }
        const on=ready().filter(g=>shown.includes(g)),sum=f=>on.reduce((n,g)=>n+f(g),0),total=el('div','','rv-linha rv-soma');
        total.append(el('b','Selecionado'),el('span',String(sum(cargo)),'rv-num'),el('span',String(sum(disch)),'rv-num'),el('span',plural(sum(g=>g.added),update?'baixa nova':'baixa',update?'baixas novas':'baixas')+' · '+plural(on.length,'hora','horas')));
        table.append(total);lists.append(table);
      }
      const on=ready(),cmo=on.reduce((n,g)=>n+g.actions.filter(a=>a.code==='CMO'&&a.on).length,0),hct=on.reduce((n,g)=>n+g.actions.filter(a=>hatch(a)&&a.qty).length,0);
      const line=el('div','','rv-cabeca rv-sugestoes'),eye=btn(view.preview.get()?'Fechar prévia':'Ver prévia do VOS',()=>{view.preview.set(!view.preview.get());drawList();},'rv-link');
      eye.prepend(icon('eye'));eye.setAttribute('aria-expanded',String(view.preview.get()));
      line.append(el('h3',(cmo?plural(cmo,'translado sugerido','translados sugeridos'):'Sem translados')+(hct?' · '+hct+' HCT':'')),eye);lists.append(line);
      if(view.preview.get())lists.append(drawPreview(on));
      const gaps=on.flatMap(g=>gapsOf(g).map(x=>({...x,g}))),note=el('div','','rv-nota'),text=el('div');
      if(gaps.length){
        note.append(icon('time'));const first=el('div');first.append(el('b',plural(gaps.length,'intervalo','intervalos')+' para revisar'));
        for(const x of gaps.slice(0,8))first.append(btn(clock(x.a.t)+'–'+clock(x.b.t),()=>go(x.g),'rv-texto'));
        if(gaps.length>8)first.append(el('span','e mais '+(gaps.length-8)));
        text.append(first,el('p','Os minutos sem baixa ficam para análise. Nenhuma parada é lançada sozinha.'));note.append(text);lists.append(note);
      }else if(on.length){note.append(icon('info'),el('p','Nenhum intervalo de '+limit(on[0])+' minutos ou mais nas horas selecionadas.'));lists.append(note);}
      if(focus)lists.querySelector('[aria-label="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
    }
    // Exatamente o que será gravado em cada hora.
    function drawPreview(list){
      const box=el('div','','rv-previa');
      for(const g of list.filter(g=>changedHour(g)||g.actions.some(open))){
        const item=el('div'),add=(t,c)=>item.append(el('p',t,c));
        item.append(el('b',Per.label(g.r.time)+' · '+[plural(cargo(g),'carga','cargas'),plural(disch(g),'descarga','descargas')].join(' · ')));
        if(g.swap)add('TROCA · '+clock(g.r.time+g.swap.minute*60000)+' · '+equipment(g.eq)+' ('+(g.load+g.disch)+') → '+equipment(g.swap.second)+' ('+(g.load2+g.disch2)+')'+(view.asked(g)?' · a confirmar':''));
        if(g.cut)add(g.cut.change+' · '+clock(g.r.time+g.cut.minute*60000)+' · '+equipment(g.eq));
        try{
          const lines=phrases(g);
          if(lines.length)for(const t of remarks(g,lines).split('\n'))add(t);
          const {CMO,HCT}=calculated(g,lines);
          for(const [code,v] of [['CMO',CMO],['HCT',HCT]]){const t=g.times?.[code]?toTime(g.times[code]):toTime(v);if(t&&t!=='00:00')add('Tempo de '+code+' · '+t,'rv-leve');}
        }catch(e){add(e.message,'rv-leve');}
        for(const a of g.actions.filter(open))add('Bay '+a.bay+' · tampas sem resposta, vai sem frase.','rv-leve');
        box.append(item);
      }
      if(!box.childElementCount)box.append(el('p','Nenhuma hora selecionada.'));
      return box;
    }
    // Tempos que o VOS calcula para as frases desta hora.
    function calculated(g,lines=phrases(g)){
      if(!lines.length)return {};
      const text=remarks(g,lines),all=Oco.summarizeOccurrences(text),row=E.previewOperations({id:ship.id,gang:g.r.gang,equipment:g.eq},g.r.key,text,all);
      return {CMO:all.moves?row.CMO:undefined,HCT:all.opened+all.closed?row.HCT:undefined};
    }
    function changed(){
      const box=changedBox(changes);box.addEventListener('mudou',()=>drawFoot());return box;
    }
    // As duas baixas que explicam a pergunta: as da tampa, as do translado ou o maior intervalo.
    function pair(g){
      const of=eq=>every.filter(e=>e.eq===eq);
      if(g.swap){const a=g.events.filter(e=>e.eq===g.swap.first).at(-1),b=g.events.find(e=>e.eq===g.swap.second);if(a&&b)return {a,b,swap:true};}
      for(const x of [...g.actions.filter(open),...g.actions.filter(a=>a.code==='CMO'),...g.actions.filter(hatch)]){
        const b=g.events.find(e=>e.t===x.t&&e.bay&&resolve(e.bay)===x.bay);if(!b)continue;
        const list=of(b.eq),a=list[list.indexOf(b)-1];if(a)return {a,b};
      }
      const gap=gapsOf(g).sort((x,y)=>(y.b.t-y.a.t)-(x.b.t-x.a.t))[0];
      return gap||{a:g.events[0],b:g.events.at(-1),whole:true};
    }
    function evidence(g){
      const {a,b,swap,whole}=pair(g),card=el('div','','rv-prova'),flow=el('div','','rv-fluxo'),n=minutes(a,b);
      const end=(e,cls)=>{
        const box=el('div','',cls),spot=[e.bay&&'Bay '+resolve(e.bay),zoneOf(e)].filter(Boolean).join(' · ');
        const sum=swap?(e===a?g.load+g.disch:g.load2+g.disch2):0;
        box.append(el('strong',clock(e.t)),el('small',swap?equipment(e.eq)+' · '+plural(sum,'baixa','baixas'):spot||names[e.code]));return box;
      };
      const mid=el('div','','rv-meio');mid.append(el('small',swap?(b.bay?'Bay '+resolve(b.bay):n+' min'):whole?plural(g.events.length,'baixa','baixas'):n+' min'),icon('arrow'));
      flow.append(end(a),mid,end(b,'rv-fim'));card.append(flow);
      if(swap){
        const bar=el('div','','rv-barra');for(const x of [g.load+g.disch,g.load2+g.disch2]){const i=el('i');i.style.flex=String(x||.2);bar.append(i);}card.append(bar);
      }else if(!whole&&b.t-a.t>=limit(g)*60000)card.append(el('p','Intervalo entre baixas · motivo a conferir'));
      const rest=gapsOf(g).filter(x=>x.a!==a||x.b!==b);
      if(rest.length)card.append(el('p',(rest.length===1?'Outro intervalo: ':'Outros intervalos: ')+rest.map(x=>clock(x.a.t)+'–'+clock(x.b.t)+' ('+minutes(x.a,x.b)+' min)').join(' · ')));
      return card;
    }
    function drawSide(){
      side.replaceChildren();const g=here;if(!g){side.hidden=true;panels.classList.add('rv-so');return;}
      side.hidden=false;panels.classList.remove('rv-so');
      const kick=el('div','','rv-cabeca'),more=btn(view.moves.get()?'Fechar baixas':'Ver baixas',()=>{view.moves.set(!view.moves.get());drawSide();},'rv-link');
      more.setAttribute('aria-expanded',String(view.moves.get()));more.append(icon('go'));
      kick.append(el('span',g.old&&!g.selected?'Já no VOS':g.swap&&view.asked(g)?'Conferir troca':!g.selected&&!g.blocked?'Hora desmarcada':'Conferir hora','rv-kicker'),more);
      const title=el('div','','rv-titulo');title.append(el('h2',Per.label(g.r.time)),el('b',equipment(g.eq)+(g.swap?' → '+equipment(g.swap.second):'')));
      side.append(kick,title);
      if(view.moves.get()){
        const list=el('div','','rv-baixas');
        for(const e of g.events){const r=el('div');r.append(el('b',clock(e.t)),el('span',equipment(e.eq)),el('span',names[e.code]),el('span',[e.bay&&'Bay '+e.bay,e.row,e.tier?String(e.tier).padStart(2,'0'):''].filter(Boolean).join('-')));list.append(r);}
        side.append(list);
      }else side.append(evidence(g));
      if(g.blocked){const p=el('div','','rv-nota rv-atencao');p.append(icon('info'),el('p',g.blocked),btn('Vínculos',view.links,'rv-texto'));side.append(p);}
      const cards=view.cards(g);side.append(...cards);
      for(const text of g.notes)side.append(el('p',text,'rv-aviso'));
      if(!g.route&&g.events.some(e=>e.bay))side.append(el('p','Não deu para montar o percurso sozinho. Confira as bays.','rv-aviso'));
      if(!g.blocked&&!g.selected)side.append(noteBox(g.old?'Esta hora já foi importada e está preservada. Marque a hora só se quiser lançar as sugestões.':'Marque a hora para incluí-la na importação.'));
      const fields=el('fieldset');fields.disabled=!g.selected;const slots={},syncs=[];
      for(const a of g.actions){
        const slot=el('div','','rv-tempo');slots[a.code]??=slot;
        if(a.code==='CMO'){
          const box=el('div','','rv-ocorrencia'),line=el('div','','rv-acao'),text='Translado '+a.from+' → '+a.bay;
          const main=check(a.on,text,on=>{a.on=on;cas.disabled=!on;touch();}),cas=check(a.casaria,'Casaria',on=>{a.casaria=on;touch();});cas.disabled=!a.on;
          line.append(toggle(main,text),slot);box.append(line);
          if(g.eq.startsWith('STS')){const l=toggle(cas,'Com passagem de casaria');l.classList.add('rv-casaria');box.append(l);}
          if(a.lone)box.append(el('p','Só 1 baixa na bay '+a.lone+'. Pode ser guindaste ou posição errada no N4. Confira antes de lançar.','rv-aviso'));
          fields.append(box);
        }else{
          const box=el('div','','rv-ocorrencia rv-tampas'),text=(a.opening?'Abrir':'Fechar')+' · bay '+a.bay,verb=a.opening?'abertura':'fechamento';
          const b=g.events.find(e=>e.t===a.t&&e.bay&&resolve(e.bay)===a.bay),list=b?every.filter(e=>e.eq===b.eq):[],prev=list[list.indexOf(b)-1];
          const same=!a.opening&&prev?.bay&&resolve(prev.bay)===a.bay&&zoneOf(prev)==='Porão';
          box.append(el('h3',(a.opening?'Abriu':'Fechou')+' tampas na bay '+a.bay+'?'),
            el('p',(a.opening?'Primeira baixa no porão dessa bay às '+clock(a.t)+'.':same?'O '+equipment(b.eq)+' passou do porão para o deck na mesma bay.':'A bay teve baixa no porão e, às '+clock(a.t)+', no deck.')+' Se houve '+verb+', informe quantas.'));
          const row=el('div','','rv-respostas'),picks=[1,2,3].map(n=>{const p=btn(String(n),()=>set(String(n)),'rv-opcao');p.setAttribute('aria-label',text+' · '+plural(n,'tampa','tampas'));row.append(p);return [p,()=>a.qty===String(n)];});
          const q=el('input');q.type='text';q.inputMode='numeric';q.maxLength=2;q.placeholder='Outra';q.setAttribute('aria-label',text+' · quantidade de tampas');
          q.value=a.qty;q.oninput=()=>{a.qty=q.value.trim();a.none=false;touch();};
          const no=btn(a.opening?'Não abriu':'Não fechou',()=>{a.none=true;a.qty='';q.value='';touch();},'rv-opcao');row.append(q,no);picks.push([no,()=>!!a.none]);
          function set(v){a.qty=v;a.none=false;q.value=v;touch();}
          const fill=a.opening?null:btn('',()=>set(fill.dataset.qty),'rv-texto rv-saldo'),foot=el('div','','rv-depois'),wait=el('span','Em branco, fica pendente para depois.'),back=btn('Desfazer resposta',()=>set(''),'rv-texto');
          foot.append(wait,back,slot);box.append(row);if(fill)box.append(fill);box.append(foot);fields.append(box);
          syncs.push(()=>{
            for(const [p,on] of picks)p.setAttribute('aria-pressed',String(on()));
            wait.hidden=!open(a);back.hidden=open(a);
            if(fill){const n=balance(a);fill.hidden=!n||a.qty===String(n);fill.textContent='Usar saldo · '+n;fill.dataset.qty=String(n);}
          });
        }
      }
      if(g.start){const l=toggle(check(!!g.setStart,'Bay inicial',on=>{g.setStart=on;touch();}),'Usar bay '+g.start+' como posição inicial');l.classList.add('rv-inicio');fields.append(l);}
      const warn=el('p','','rv-aviso');fields.append(warn);
      if(fields.children.length>1)side.append(fields);
      if(g.selected&&!g.actions.length&&!cards.length&&!g.notes.length)side.append(noteBox('Sem sugestão de tampa ou translado nesta hora.'));
      const times=()=>{
        for(const s of Object.values(slots))s.replaceChildren();
        warn.textContent='';
        try{
          const row=calculated(g);
          for(const code of ['CMO','HCT'])if(row[code]!==undefined)slots[code]?.append(timeField(g,code,row[code]));
          if(phrases(g).length&&['HCT','CMO','HCM'].some(key=>g.values[key]!=null&&!g.times?.[key]))warn.textContent='Ajustes já lançados serão mantidos.';
        }catch(e){warn.textContent=e.message;}
        warn.hidden=!warn.textContent;
      };
      function touch(){for(const f of syncs)f();times();drawList();drawFoot();}
      for(const f of syncs)f();times();
    }
    const noteBox=text=>{const n=el('div','','rv-nota');n.append(icon('info'),el('p',text));return n;};
    // Campo de tempo editável. Vazio ou igual ao calculado volta ao automático.
    function timeField(g,code,value){
      const auto=toTime(value)||'';
      const box=el('div','','af-time'),input=el('input');
      input.type='text';input.inputMode='numeric';input.maxLength=5;input.placeholder=auto||'hh:mm';
      input.setAttribute('aria-label','Tempo de '+code+' · '+P.name(g.r));
      input.title='Minutos ou hh:mm. Apague para voltar ao calculado.';
      const edited=()=>Object.hasOwn(g.times||{},code);
      input.value=edited()?(toTime(g.times[code])||g.times[code]):auto;
      const reset=btn(auto?'Voltar a '+auto:'Limpar',()=>{delete g.times[code];input.value=auto;sync();drawFoot();},'af-reset');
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
        if(!text||toTime(text)!==null)drawFoot();
      };
      input.onchange=()=>drawFoot();
      input.onblur=()=>{const time=toTime(input.value);if(time){input.value=time;if(edited())g.times[code]=time;}else if(!input.value.trim())input.value=auto;sync();};
      input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
      box.append(el('span',code),input,reset);sync();
      return box;
    }
    const total=el('div'),submit=btn('',()=>{
      try{
        const adopted=changes.filter(c=>c.on).length,rows=apply(result);
        view.done(rows,adopted?[(adopted===1?'1 baixa atualizada':adopted+' baixas atualizadas')+' como está no N4','Nada mais mudou.']
          :['pátio e posição a bordo completados',plural(result.filled,'contêiner','contêineres')+'. Nada mais mudou.']);
      }catch(e){error.textContent=e.message;}
    },'af-primary rv-aplicar');
    footer.append(total,submit);
    function drawFoot(){
      error.textContent='';total.replaceChildren(el('b',view.title));
      const say=text=>total.append(el('small',text));
      try{
        const on=groups.filter(changedHour);on.forEach(times);
        const adopted=changes.filter(c=>c.on).length,asks=unit.asks(),next=view.following(),blank=on.filter(g=>g.actions.some(open)).length;
        const parts=[on.length&&plural(on.length,'hora','horas'),adopted&&plural(adopted,'baixa alterada','baixas alteradas')].filter(Boolean).join(' e ');
        const what=on.flatMap(phrases).length;
        submit.disabled=!!asks.length||!parts&&!result.filled;
        say(asks.length?asks.some(s=>s.second)?'Confirme a troca antes de seguir.':'Responda a pergunta do guindaste antes de seguir.'
          :!parts?result.filled?'Completa o pátio e a posição a bordo de '+plural(result.filled,'contêiner','contêineres')+'.':'Nada selecionado para importar.'
          :[parts,what&&plural(what,'frase','frases'),blank?'falta conferir tampas em '+plural(blank,'hora','horas'):'sem perguntas em aberto'].filter(Boolean).join(' · ')+'.');
        submit.textContent=!parts&&!result.filled?'Sem alterações':next?'Importar e ir '+(next.label?'ao '+next.label:'para '+next.name()):'Concluir importação';
        if(!submit.disabled)submit.append(icon('arrow'));
      }catch(e){submit.disabled=true;submit.textContent='Concluir importação';error.textContent=e.message;}
    }
    function refresh(){drawList();drawSide();drawFoot();}
    panels.append(lists,side);root.append(panels,error,footer);refresh();
  }
  window.addEventListener('vos-view',e=>{if(e.detail==='automatic'){if(drawer.open){J.de(drawer)?.fechar(true);restore();}page.hidden=false;start();}else if(!drawer.open){version++;}});
  window.addEventListener('vos-fleet-updated',()=>{if(drawer.open)dadosMudaram();else if(!page.hidden)start();});
  const dropHint=el('div','','n4-drop-hint');
  const destination=el('strong');
  dropHint.append(destination,el('small','Solte aqui o MoveEvent do N4, a planilha VOS ou o backup')); 
  dropHint.hidden=true;document.body.append(dropHint);
  const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  let hideHint;
  document.addEventListener('dragover',e=>{
    if(e.defaultPrevented||!fileDrag(e))return;
    e.preventDefault();
    if(document.querySelector('dialog[open]:not(.nao-prende)'))return;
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
    if(document.querySelector('dialog[open]:not(.nao-prende)'))return;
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
