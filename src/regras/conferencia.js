// VOS · Conferência: as regras que olham os lançamentos e apontam o que falta ou não bate.
// Cada função trata de um assunto e recebe o mesmo contexto, montado em analysis.js:
// os registros do navio, os critérios e "flag", que anota o aviso. Nada aqui grava nem desenha.
// As regras ditas pelo usuário estão em REGRAS-DA-OPERACAO.md.
(() => {
  'use strict';
  const Oco=window.vosOcorrencias;
  const excel=window.vosValores;
  const {clock,equipment:eqName}=window.vosComum;
  const {hourMs,stamp,label,dateLabel,shiftKey,sum,groupBy}=window.vosPeriodo;
  const numberBay=s=>String(Number(s));
  const bayList=text=>[...text.matchAll(/\bbay\s*(\d{1,3})\b/gi)].map(m=>numberBay(m[1]));
  const normalized=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
  const hasContainers=r=>r.moves>0||r.mph.load2>0||r.mph.disch2>0;
  // Uma hora sozinha: siglas, tempos, quantidades, frases e o que o N4 diz dela.
  function hora(ctx,r){
    const {ship,final,options,operational,allowed,now,known,overview,flag}=ctx;
    const {row,total,lines,equipment,moves}=r;
    const {minutes,values,automatic}=row;
    let sourceLine='';
    const problem=(rule,msg,code,field)=>flag(r,'error',rule,msg,code,field,[],false,sourceLine);
    const warn=(rule,msg,code,field)=>flag(r,'warn',rule,msg,code,field,[],false,sourceLine);
    const mistakes=new Set();
    if(r.data&&!window.vosNavio.requested(r,true,ship))warn('not-requested','Lançamento em período NOT REQUESTED. Confira o REQ.');
    const bare=window.vosNavio.onlyRemarks(r,ctx.activeRecords);
    if(r.data&&equipment&&!bare&&!window.vosTernos.driverAt(r))warn('driver','Falta informar o operador (DRIVER).');
    for(const code of row.invalid)problem('invalid',code+' com valor inválido.',code,code);
    // Célula da planilha que a abertura não conseguiu ler. Some quando o campo é preenchido.
    for(const {code,text} of ship.vos?.unread?.[r.key]||[])
      if(!code||values[code]==null&&minutes[code]==null)warn('unread',(code||'Observação')+' não entrou · no Excel está '+(text==='erro de fórmula'?'com erro de fórmula':'"'+text+'"')+'.',code,code);
    for(const code of row.missingTimes)problem('missing-time',code+' sem tempo preenchido.',code,code);
    // A single missing description may explain both the time and its count.
    for(const code of row.missingPhrases){
      const field=({HCT:'HCM',HLT:'HLL'})[code];
      const quantity=values[field]?field+' '+values[field]+' · ':'';
      problem('missing-phrase',quantity+code+' '+excel.format(minutes[code])+' sem frase de '+excel.descriptions[code].toLowerCase()+'.',code,code);
    }
    for(const [code,min] of Object.entries(minutes)){
      if(min>60)problem('duration',code+' tem '+min+' minutos em uma hora.',code,code);
      if(!min&&total.codes[code])warn('zero',code+' com tempo zerado. Confira a duração.',code,code);
      // Tempo digitado vale. Só pergunta se passou muito do calculado: 3 vezes e 15 min a mais.
      const base=String(automatic[code]||'').split(':').reduce((h,m)=>h*60+Number(m),0);
      if(base&&min<=60&&min>=base*3&&min-base>=15&&!row.fromExcel?.includes(code)&&!r.extra.intervals?.some(i=>i.code===code))warn('manual',code+' com '+excel.format(min)+', mas o normal seria '+automatic[code]+'. Confira se está certo.',code,code);
    }
    for(const [field,code] of [['HCM','HCT'],['HLL','HLT'],['GBM','GBM']]){
      if(row.missingPhrases.includes(code)&&!total.codes[code])continue;
      // Frase de tampa que não deu para ler já vira uma pergunta; a quantidade seria a mesma de novo.
      if(field==='HCM'&&lines.some(l=>l.code==='HCT'&&!Oco.parseHatchMovements(l.line).length))continue;
      if(!row.invalid.includes(field)&&(values[field]||0)!==(automatic[field]||0))
        problem('quantity',field+' com '+(values[field]||0)+' na linha do Excel e '+(automatic[field]||0)+' nas frases reconhecidas.',code,field);
    }
    if(row.equipmentMismatch)warn('saved','O cálculo salvo usa '+row.savedEquipment+' e a hora indica '+equipment+'.','','equipment');
    const outside=r.mph.outside||0;
    const quantity=moves+(r.mph.load2||0)+(r.mph.disch2||0)+(values.HCM||0)+(values.HLL||0)+(values.GBM||0);
    if(!equipment&&(quantity||row.totalMinutes||total.moves||total.opened||total.closed||total.gbm||total.codes.CBR||total.codes.HLT))
      problem('equipment','Falta o guindaste nesta hora. Escolha em CRANE.','','equipment');
    if(row.totalMinutes+outside>60)
      problem('sum',row.totalMinutes+' min de paralisações'+(outside?' + '+outside+' min fora da operação':'')+' ultrapassam 60 min. Confira os tempos.');
    // Limite da planilha: 0 a 70 por hora.
    for(const [code,n] of [...['LOAD','DISCH','HCM','HLL','GBM'].map(c=>[c,values[c]]),['LOAD',r.mph.load2],['DISCH',r.mph.disch2]])
      if(n>70)problem('too-many',code+' com '+n+' em uma hora. A planilha aceita até 70.',code,code);
    if(r.data&&equipment&&!bare&&!quantity&&!row.totalMinutes&&outside<60&&!row.missingTimes.length&&!row.invalid.length)
      warn('idle-crane',equipment+' sem movimentos nem tempo de paralisação. Confira o lançamento.');
    if(moves&&Object.values(minutes).some(n=>n>=60))warn('stopped',moves+' movimentos com uma parada de pelo menos 60 min.');
    if(r.data&&r.time>now)warn('future','Há lançamentos em um horário futuro de Brasília.');
    if(r.work&&r.data&&(r.hour<r.work.start||r.hour>r.work.end))warn('outside','Registro fora do período informado para o terno.');
    if(total.casaria&&equipment.startsWith('MHC'))warn('casaria','Passagem de casaria registrada com '+equipment+'.','CMO');
    r.places=new Set([...r.places].map(operational));
    total.openBays=total.openBays.map(operational);
    total.closedBays=total.closedBays.map(operational);
    const heavy={LOAD:0,DISCH:0};
    for(const {code,body,line} of lines){
      if(!code)continue;
      sourceLine=line;
      if(!known.has(code)){warn('code','Sigla não cadastrada · '+code+'.');continue;}
      if(!body||/\.{3}|…/.test(body))warn('unfinished','Frase incompleta em '+code+'.',code);
      const norm=normalized(line);
      if(mistakes.has(norm))warn('duplicate','Frase repetida em '+code+'. Confira a quantidade.',code);
      mistakes.add(norm);
      const places=bayList(body).map(operational);
      if(code==='HCT'){
        const events=Oco.parseHatchMovements(line);
        if(!events.length||events.some(e=>!e.bay))problem('hatch-info','HCT incompleto: falta dizer se abriu ou fechou, quantas tampas ou a bay.','HCT');
        for(const e of events)if(e.bay)r.places.add(operational(e.bay));
      }
      if(code==='CMO'){
        const route=/\bbays?\s*(\d{1,3})\s*(?:para|p\/|até|-|–|>|→)\s*(?:a\s+)?(?:bay\s*)?(\d{1,3})\b/i.exec(body);
        if(!route)problem('route','CMO sem origem ou destino reconhecido.','CMO');
        else{
          const from=operational(route[1]),to=operational(route[2]);
          if(from===to)problem('same-bay','Translado com origem e destino na bay '+from+'.','CMO');
          else r.routes.push({from,to});
        }
      }
      if(code==='HLT'){
        // "Carregamento de 2", "Descarga excesso de 1" ou "Carregamento do excesso" (um volume).
        const match=/^(descarga|desembarque|carregamento|embarque)\s+(?:(?:de|do|da)\s+)?(?:excesso\s+(?:de\s+)?)?(\d+)?/i.exec(body);
        const amount=match?(match[2]?Number(match[2]):/^\S+\s+d[oa]\s+excesso\b/i.test(body)?1:0):0;
        if(!amount||!places.length)problem('heavy','HLT precisa de carga ou descarga, quantidade e bay.','HLT');
        if(amount)heavy[/^des/i.test(body)?'DISCH':'LOAD']+=amount;
        if(places.length)r.places.add(places[0]);
      }
      if(code==='GBM'){
        // Aceita gearbox, box ou caixa de sapata; ignore tamanhos em frases antigas.
        const m=new RegExp('^('+(Oco.gearVerbs||'desceu|desceram|embarcou|embarcaram')+')\\s+(\\d+)\\s+(?:gear\\s*box(?:es)?|box(?:es)?|caixas?\\s+de\\s+sapatas?)\\b','i').exec(body);
        if(!m||!Number(m[2]))problem('gear','GBM sem ação ou quantidade reconhecida. Ex.: "Desceu 1 gearbox da bay 14".','GBM');
        else{
          const down=/^(des|bai)/i.test(m[1]);
          if(down&&!places.length)problem('gear-bay','Descida de gearbox sem bay.','GBM');
          if(down&&places.length)r.places.add(places[0]);
          const missing=Number(/falta(?:m)?\s+(\d+)\s+box/i.exec(body)?.[1]||0);
          if(/incompleta/i.test(body)&&!missing)problem('gear-missing','Gearbox incompleta sem a quantidade de boxes faltantes.','GBM');
          r.boxes.push({qty:+m[2],down,missing,bay:places[0]});
        }
      }
      if(code==='HSC'){
        if(!/\bDDS\b/i.test(body))warn('dds','Passagem de serviço sem DDS.','HSC');
        if(/despea/i.test(body)&&!places.length&&!/sem despea/i.test(body))problem('unlash','Despeação sem bay.','HSC');
      }
      if(code==='WCH'){
        const yard=/praça\s+([\w-]+)/i.exec(body)?.[1]?.toUpperCase();
        const event=Oco.summarizeOccurrences(line);
        if(!yard||['DE','PARA','REMOVIDOS'].includes(yard)||!event.removed||!event.picked)
          problem('yard','WCH precisa de praça, remoções e unidades a pegar.','WCH');
        else if(r.current||final){
          const item=overview.yards.get(yard)||{removed:0,picked:0};
          item.removed+=event.removed;item.picked+=event.picked;overview.yards.set(yard,item);
        }
      }
      if(options.details&&['WCB','SFT','JDL','UNS','WR','OTH','CBR','WCY'].includes(code)&&Oco.generic(code,body))
        warn('detail','Detalhe o motivo de '+code+' além da frase padrão.',code);
    }
    sourceLine='';
    for(const field of ['LOAD','DISCH'])if(heavy[field]>(values[field]||0))
      warn('heavy-total',heavy[field]+' em excesso e '+(values[field]||0)+' em '+field+'. Confira o lançamento.','HLT',field);
    const intervals=r.extra.intervals||[],covered=new Set(),discounted=new Set();
    let overlap=false;
    for(const {code,start,end} of intervals)for(let i=start;i<end;i++){
      if(covered.has(i))overlap=true;
      covered.add(i);
      if(options.discount?.includes(code))discounted.add(i);
    }
    // Hora marcada na paralisação e contêiner baixado no meio dela: ou o horário está errado, ou não parou o tempo todo.
    for(const {code,start,end} of intervals){
      const inside=[...r.n4,...r.n4second].filter(e=>e.t>=r.time+(start+1)*60000&&e.t<r.time+(end-1)*60000);
      if(inside.length)warn('stop-moves',code+' das '+clock(r.time+start*60000)+' às '+clock(r.time+end*60000)+', mas o N4 tem '+inside.length+(inside.length===1?' baixa':' baixas')+' nesse meio ('+inside.slice(0,3).map(e=>clock(e.t)).join(', ')+(inside.length>3?'…':'')+').',code,code);
    }
    if(overlap)warn('overlap','Duas paradas no mesmo horário. Sem repetir, dá '+covered.size+' min.');
    for(const [code,items] of groupBy(intervals,i=>i.code)){
      const duration=sum(items,i=>i.end-i.start);
      if(duration!==minutes[code])warn('interval',code+' tem '+duration+' min nos intervalos e '+(minutes[code]??0)+' min no Excel.',code,code);
    }
    r.discount=discounted.size+sum((options.discount||[]).filter(c=>!intervals.some(i=>i.code===c)),c=>minutes[c]||0);
    const limit=options.max?.[equipment.slice(0,3)];
    if(r.n4.length){
      if(r.n4.some(e=>e.eq!==equipment))warn('n4-crane','Equipamento diferente do arquivo N4. Confira o terno.','','equipment');
      else for(const e of r.n4)if(e.bay)r.places.add(operational(e.bay));
      for(const field of ['LOAD','DISCH']){
        const count=r.n4.filter(e=>e.code===field).length;
        if(count!==(values[field]||0))warn('n4-count',field+' · '+(values[field]||0)+' na grade e '+count+' no N4. Confira se a importação está completa.','',field);
      }
    }
    if(r.n4second.length)for(const [field,own] of [['LOAD','load2'],['DISCH','disch2']]){
      const count=r.n4second.filter(e=>e.code===field).length;
      if(count!==(r.mph[own]||0))warn('n4-count',field+' do 2º guindaste · '+(r.mph[own]||0)+' na TROCA e '+count+' no N4. Confira a troca.','',field);
    }
    if(allowed.size){
      for(const bay of new Set([...r.places,...r.routes.flatMap(m=>[m.from,m.to])]))if(!allowed.has(bay))
        warn('bay-map','Bay '+bay+' fora da lista informada para o navio.');
    }
    if(limit&&moves>limit*(1-Math.min(60,r.discount)/60))warn('productivity',moves+' movimentos acima da referência de '+limit+' por hora para '+equipment+'.');
  }
  // Tampas por bay: porão sem abertura no N4 e fechamento sem saldo.
  function tampas(ctx){
    const {options,operational,records,activeRecords,hatch,flag}=ctx;
    const opened=new Map(hatch.bays.map(b=>[b.bay,b.initial||0]));
    for(const [,batch] of groupBy(activeRecords,r=>r.time)){
      const events=batch.flatMap(r=>r.lines.filter(l=>l.code==='HCT').flatMap(l=>Oco.parseHatchMovements(l.line))).map(e=>({...e,bay:operational(e.bay)}));
      for(const e of events)if(e.bay&&e.action==='opened')opened.set(e.bay,(opened.get(e.bay)||0)+e.quantity);
      for(const r of batch)for(const bay of new Set(r.n4.filter(e=>e.eq===r.equipment&&e.bay&&e.tier>=2&&e.tier<80).map(e=>operational(e.bay)))){
        if(!opened.get(bay))flag(r,'warn','n4-hold','N4 · movimento no porão da bay '+bay+', mas ninguém lançou a abertura da tampa. Veja também as bays vizinhas.','HCT');
      }
      for(const e of events)if(e.bay&&e.action==='closed')opened.set(e.bay,Math.max(0,(opened.get(e.bay)||0)-e.quantity));
    }
    // Pistas de onde a abertura pode ter ficado sem registro, da mais forte para a mais fraca.
    function shortageClues(bay,time){
      const clues=[],used=new Set();
      const add=(r,text)=>{if(!r||used.has(r.key)||clues.length>=6)return;used.add(r.key);clues.push({r,text});};
      const before=records.filter(r=>r.time<=time).sort((a,b)=>b.time-a.time);
      for(const r of before){
        const hold=r.n4?.some(e=>e.eq===r.equipment&&e.bay&&operational(e.bay)===bay&&e.tier>=2&&e.tier<80);
        if(hold&&!r.total?.openBays?.includes(bay))add(r,'N4 mostra porão na bay '+bay+' sem abertura lançada');
      }
      for(const r of before.filter(r=>r.data&&r.time<time))
        if(r.places.has(bay)&&!r.total.openBays.includes(bay))add(r,'Trabalhou na bay '+bay+' sem abertura lançada');
      // Bays que ficaram abertas sem fechamento até essa hora: a abertura pode ter sido lançada com a bay errada.
      const balance=new Map(Object.entries(options.initial||{}).map(([b,n])=>[operational(b),n]));
      const lastOpen=new Map();
      for(const e of hatch.events.filter(e=>e.bay&&e.time<=time)){
        const n=balance.get(e.bay)||0;
        if(e.action==='opened'){balance.set(e.bay,n+e.quantity);lastOpen.set(e.bay,e);}
        else balance.set(e.bay,Math.max(0,n-e.quantity));
      }
      const near=[...balance].filter(([b,n])=>n>0&&b!==bay&&Math.abs(Number(b)-Number(bay))<=8)
        .sort((a,b)=>Math.abs(Number(a[0])-Number(bay))-Math.abs(Number(b[0])-Number(bay)));
      for(const [other,n] of near){
        const e=lastOpen.get(other),r=e&&activeRecords.find(x=>x.time===e.time&&x.gang===e.gang);
        add(r,'Bay '+other+' ficou com '+n+' aberta'+(n>1?'s':'')+' sem fechamento · confira se era a bay '+bay);
      }
      return clues;
    }
    for(const {bay,closed,available,time} of hatch.shortages){
      const involved=activeRecords.filter(r=>r.time===time&&r.total.closedBays.includes(bay));
      const history=activeRecords.filter(r=>r.time<time&&r.places.has(bay)&&r.total.codes.HCT);
      const clues=shortageClues(bay,time);
      const opened=hatch.events.some(e=>e.bay===bay&&e.action==='opened'&&e.time<=time);
      const issue=flag(involved[0],options.historyComplete&&!hatch.unknown?'error':'warn','shortage',
        'Bay '+bay+' · '+closed+' fechadas para '+available+' abertas até essa hora. Confira o saldo inicial e as aberturas.','HCT','',[...involved,...history],true);
      if(issue){
        issue.clues=clues;
        // Aberturas e fechamentos da bay até aqui, para mostrar onde cada um foi lançado.
        issue.trail=hatch.events.filter(e=>e.bay===bay&&e.time<=time).map(e=>({r:activeRecords.find(r=>r.time===e.time&&r.gang===e.gang),action:e.action,quantity:e.quantity})).filter(e=>e.r);
        const total=sum(issue.trail.filter(e=>e.action==='opened'),e=>e.quantity);
        issue.stock={kind:'hatch',bay,moved:closed,available,opened:total};
        if(!opened&&!options.initial?.[bay])issue.hint='Nenhuma abertura da bay '+bay+' antes. Se a tampa já estava aberta ao assumir o navio, informe o saldo inicial em Critérios.';
      }
    }
  }
  // N4: movimentos que parecem do guindaste vizinho. Devolve as baixas que não servem de prova da bay.
  function baixaErrada(ctx){
    const {operational,records,flag}=ctx;
    // Baixas que o conferente pode ter dado no guindaste errado: não servem de prova da bay.
    const suspects=new Set();
    // N4 · movimentos baixados no guindaste errado: poucos movimentos numa bay longe de
    // onde o terno trabalhava, numa bay que outro guindaste do navio trabalhava na mesma hora.
    {
      const byGang=new Map(records.map(r=>[r.gang+'@'+r.time,r]));
      const profile=(gang,time,skip)=>{
        const m=new Map();
        for(const t of [time-hourMs,time,time+hourMs])for(const e of byGang.get(gang+'@'+t)?.n4||[]){
          if(!e.bay||skip?.has(e.id))continue;
          const b=Number(operational(e.bay));m.set(b,(m.get(b)||0)+1);
        }
        return m;
      };
      for(const r of records){
        if(!r.equipment||!r.n4?.length||r.n4.some(e=>e.eq!==r.equipment))continue;
        const total=[...profile(r.gang,r.time).values()].reduce((a,b)=>a+b,0);
        if(total<6)continue;
        const own=new Map();
        for(const e of r.n4){if(!e.bay)continue;const b=Number(operational(e.bay));if(!own.has(b))own.set(b,[]);own.get(b).push(e);}
        for(const [bay,list] of own){
          if(list.length>Math.max(8,total*0.35))continue;
          const rest=profile(r.gang,r.time,new Set(list.map(e=>e.id)));
          if([...rest.keys()].some(b=>Math.abs(b-bay)<=4))continue;
          const other=records.filter(s=>s.time===r.time&&s.gang!==r.gang&&s.equipment&&s.equipment!==r.equipment)
            .map(s=>{let n=0;for(const [b,c] of profile(s.gang,s.time))if(Math.abs(b-bay)<=2)n+=c;return {s,n};})
            .filter(c=>c.n>=3).sort((a,b)=>b.n-a.n)[0];
          if(!other)continue;
          const s=other.s,times=list.map(e=>e.t).sort((a,b)=>a-b);
          const span=times.length>1?clock(times[0])+'–'+clock(times.at(-1)):clock(times[0]);
          const issue=flag(r,'warn','n4-wrong-crane','N4 · '+list.length+(list.length>1?' movimentos':' movimento')+' do '+eqName(r.equipment)+' na bay '+bay+' ('+span+') '+(list.length>1?'parecem':'parece')+' do '+eqName(s.equipment)+' ('+s.gang+'º terno), que trabalhava essa bay. Confira a baixa no equipamento.','','equipment',[s]);
          if(issue&&!issue.checked)for(const e of list)suspects.add(e.id);
          if(issue)issue.fix={ship:r.id,from:r.key,to:s.key,ids:list.map(e=>e.id),toEq:s.equipment,toGang:s.gang,bay,label:eqName(s.equipment)};
        }
      }
    }
    return suspects;
  }
  // Em que hora a tampa deve ter fechado: depois do último contêiner no porão e antes do que veio em seguida.
  // É estimativa, só para sugerir; sem N4, vale o translado lançado que tira o guindaste da bay.
  function fechamento({records,operational,suspects},bay,since){
    const usable=r=>r&&r.time>=since&&r.equipment&&r.mph?.change!=='TROCA';
    const moves=records.flatMap(r=>[...(r.n4||[]),...(r.n4second||[])].filter(e=>e.bay&&!suspects?.has(e.id))
      .map(e=>({t:e.t,eq:e.eq,gang:r.gang,bay:operational(e.bay),hold:e.tier>=2&&e.tier<80,deck:e.tier>=80}))).sort((a,b)=>a.t-b.t);
    const last=moves.filter(e=>e.bay===bay&&e.hold&&e.t>=since).at(-1);
    if(last){
      const next=moves.find(e=>e.t>last.t&&(e.eq===last.eq||e.bay===bay&&e.deck)),end=next?next.t:last.t+1;
      const hours=records.filter(r=>r.gang===last.gang&&usable(r)&&r.time+hourMs>last.t&&r.time<end)
        .map(r=>({r,share:Math.min(end,r.time+hourMs)-Math.max(last.t,r.time)})).sort((a,b)=>b.share-a.share||a.r.time-b.r.time).slice(0,3).map(h=>h.r);
      if(!hours.length)return null;
      return {hours,why:'N4: último contêiner no porão às '+clock(last.t)+(!next?', e o guindaste não moveu mais.':
        next.bay===bay?'; às '+clock(next.t)+' já era no convés.':'; às '+clock(next.t)+' já estava na bay '+next.bay+'.')};
    }
    const away=records.filter(r=>usable(r)&&r.routes.some(m=>m.from===bay)).sort((a,b)=>a.time-b.time).at(-1);
    return away?{hours:[away],why:'Nesta hora o guindaste saiu da bay '+bay+' para a '+away.routes.find(m=>m.from===bay).to+'.'}:null;
  }
  // Bays divididas entre ternos e tampas que ficaram abertas no encerramento.
  function tampasAbertas(ctx){
    const {final,current,activeRecords,overview,hatch,flag}=ctx;
    for(const bay of hatch.bays){
      const involved=activeRecords.filter(r=>r.total.openBays.includes(bay.bay)||r.total.closedBays.includes(bay.bay));
      if(new Set(involved.map(r=>r.gang)).size>1)overview.shared.push(bay.bay);
      if(final&&bay.open){
        const target=involved.at(-1)||current[0];
        const left=flag(target,'warn','open-end','Bay '+bay.bay+' · saldo de '+bay.open+' em aberto no encerramento.','HCT','',involved);
        const openings=involved.filter(r=>r.total.openBays.includes(bay.bay));
        if(left){left.stock={kind:'open',bay:bay.bay,open:bay.open};left.close=fechamento(ctx,bay.bay,openings.length?Math.max(...openings.map(r=>r.time)):-Infinity);}
      }
    }
  }
  // Saldo de gearbox do navio.
  function gearbox(ctx){
    const {final,options,current,activeRecords,overview,flag}=ctx;
    {
      const gear={balance:Number(options.gear)||0,down:0,up:0,unmatched:0};
      const entries=activeRecords.filter(r=>r.boxes.length);
      for(const [,rows] of groupBy(entries,r=>r.time)){
        const boxes=rows.flatMap(r=>r.boxes);
        const down=sum(boxes.filter(b=>b.down),b=>b.qty),up=sum(boxes.filter(b=>!b.down),b=>b.qty);
        overview.missingBoxes+=sum(boxes,b=>b.missing);
        gear.down+=down;gear.up+=up;gear.balance+=down-up;
        if(gear.balance<0){
          gear.unmatched-=gear.balance;
          const short=flag(rows.find(r=>r.boxes.some(b=>!b.down)),'warn','gear-stock',
            'Embarcou '+(-gear.balance)+(gear.balance===-1?' gearbox':' gearboxes')+' a mais do que havia em terra. Confira o saldo inicial.','GBM','',entries.filter(e=>e.time<=rows[0].time),true);
          if(short)short.stock={kind:'gear',moved:up,available:up+gear.balance};
          gear.balance=0;
        }
      }
      overview.gear=gear;
      if(final&&gear.balance)flag(entries.at(-1)||current[0],'warn','gear-end',gear.balance+(gear.balance===1?' gearbox ainda em terra.':' gearboxes ainda em terra.'),'GBM','',entries);
    }
  }
  // Caminho de cada guindaste entre bays, hora a hora.
  function posicoes(ctx){
    const {ship,schedule,options,operational,all,records,overview,flag,suspects}=ctx;
    // Process positions by crane, not gang. A bay used during a shift may be
    // either endpoint of a recorded move. Phrase grouping is not a clock.
    /** @type {Map<string,{bay:any,record?:any}>} */
    const positions=new Map(Object.entries(options.positions||{}).map(([eq,bay])=>[eq,{bay:operational(bay)}]));
    // Caminho real do guindaste na hora, pelo Move Event. Um movimento isolado no meio
    // de outra bay não conta como translado.
    const n4Path=(r,eq)=>{
      if(!r.n4?.length||r.n4.some(e=>e.eq!==eq))return [];
      const runs=[];
      const add=(bay,t,n)=>{const p=runs.at(-1);if(p?.bay===bay){p.end=t;p.n+=n;}else runs.push({bay,start:t,end:t,n});};
      const trusted=r.n4.filter(e=>e.bay&&!suspects.has(e.id)).sort((a,b)=>a.t-b.t);
      for(const e of trusted)add(operational(e.bay),e.t,1);
      // Foi e voltou em poucos minutos: o guindaste não anda tão rápido.
      const quick=(p,i)=>{
        const a=runs[i-1],b=runs[i+1];
        return a&&b&&a.bay===b.bay&&p.n<=3&&(p.n===1||p.start-a.end<5*60000&&b.start-p.end<5*60000);
      };
      const kept=runs.filter((p,i)=>!quick(p,i));
      for(const p of runs)if(!kept.includes(p)&&Math.abs(Number(p.bay)-Number(kept[0]?.bay))>4){
        const near=runs[runs.indexOf(p)-1].bay;
        flag(r,'warn','n4-wrong-crane','N4 · '+p.n+(p.n>1?' movimentos':' movimento')+' do '+eq+' na bay '+p.bay+' às '+clock(p.start)+', no meio da bay '+near+'. Não daria tempo de ir e voltar. A baixa foi no equipamento certo?','','equipment');
      }
      runs.length=0;
      for(const p of kept){const q=runs.at(-1);if(q?.bay===p.bay){q.end=p.end;q.n+=p.n;}else runs.push({...p});}
      return runs;
    };
    const lastKnown=new Map(positions),uncertain=new Set(),started=new Set(),lastRow=new Map();
    overview.uncertain=uncertain;
    for(const [time,rows] of groupBy(all.filter(r=>r.data),r=>r.time)){
      const ours=rows.filter(r=>r.id===ship.id);
      for(const [eq,list] of groupBy(rows.filter(r=>r.equipment),r=>r.equipment)){
        const local=list.filter(r=>r.id===ship.id);
        // Trabalho anterior em outro navio não invalida a posição de partida neste navio.
        if(!local.length){
          if(started.has(eq)){positions.delete(eq);lastKnown.delete(eq);uncertain.delete(eq);}
          continue;
        }
        started.add(eq);
        if(list.length>1){
          // Saiu de um terno e entrou no outro, com os dois horários lançados: está certo.
          const moved=list.length===2&&['SAIU','ENTROU'].every(c=>list.some(r=>r.mph?.change===c));
          if(!moved)flag(local[0],'warn','crane-share',eq+' aparece em '+list.map(r=>(r.id===ship.id?'':r.owner+' · ')+r.gang+'° terno').join(' e ')+' na mesma hora. Confira a troca.','','equipment',list);
          positions.delete(eq);lastKnown.delete(eq);uncertain.add(eq);continue;
        }
        // O equipamento pode trocar de terno ou parar no meio da operação. Nos dois casos
        // a bay anterior não prova onde ele recomeça: a sequência parte do zero.
        const r=local[0],before=lastRow.get(eq);
        lastRow.set(eq,r);
        if(before&&(before.gang!==r.gang||time-before.time>hourMs)){positions.delete(eq);lastKnown.delete(eq);uncertain.delete(eq);}
        const last=positions.get(eq),links=last?.record?[last.record]:[];
        const used=new Set(r.places),path=n4Path(r,eq);
        if(path.length){
          // Com N4 não há dedução: só falta conferir se cada mudança de bay foi lançada,
          // nesta hora ou na anterior.
          const roads=[...r.routes,...(last?.record?.routes||[])],missing=[],routes=[];
          const linked=(from,to)=>{
            const seenBays=new Set([from]);
            for(const bay of seenBays)for(const m of roads)if(m.from===bay)seenBays.add(m.to);
            return seenBays.has(to);
          };
          const walk=[...(last?[{bay:last.bay}]:[]),...path];
          walk.slice(1).forEach((p,i)=>{
            if(p.bay===walk[i].bay||linked(walk[i].bay,p.bay))return;
            missing.push(walk[i].bay+' → '+p.bay+' às '+clock(p.start));routes.push([walk[i].bay,p.bay]);
          });
          if(missing.length){
            const lost=flag(r,'warn','missing-move',eq+' · o N4 mostra bay '+missing.join(', ')+'. Faltou lançar o translado?','CMO','',links);
            if(lost)lost.routes=routes;
          }
          const known=new Set([...walk.map(p=>p.bay),...r.n4.filter(e=>e.bay).map(e=>operational(e.bay)),...roads.flatMap(m=>[m.from,m.to])]),outside=[...used].filter(b=>!known.has(b));
          if(outside.length&&!missing.length)flag(r,'warn','missing-move',eq+' · bay '+path.map(p=>p.bay).join(' / ')+' → '+outside.join(' / ')+'. Possível translado sem CMO.','CMO','',links);
          const end=path.at(-1).bay,leaving=r.routes.find(m=>m.from===end&&!path.some(p=>p.bay===m.to));
          const place={bay:leaving?.to||end,record:r};
          positions.set(eq,place);lastKnown.set(eq,place);uncertain.delete(eq);
          continue;
        }
        const reachable=new Set(last?[last.bay]:[]);
        let at=last?.bay;
        if(r.routes.length){
          // An hourly batch may list a return trip after the next departure.
          // A continuous itinerary needs a connected graph and balanced endpoints.
          const balance=new Map(),adjacent=new Map();
          for(const {from,to} of r.routes){
            for(const [a,b,delta] of [[from,to,1],[to,from,-1]]){
              reachable.add(a);
              balance.set(a,(balance.get(a)||0)+delta);
              if(!adjacent.has(a))adjacent.set(a,new Set());
              adjacent.get(a).add(b);
            }
          }
          const starts=[...balance].filter(([,n])=>n>0),ends=[...balance].filter(([,n])=>n<0);
          const origin=at||starts[0]?.[0]||r.routes[0].from;
          const visited=new Set([origin]);
          for(const bay of visited)for(const next of adjacent.get(bay)||[])visited.add(next);
          const chain=starts.length===1&&starts[0][1]===1&&starts[0][0]===origin;
          const joined=new Set([starts[0]?.[0]]);
          for(const bay of joined)for(const next of adjacent.get(bay)||[])joined.add(next);
          // Os translados da hora fecham entre si; só falta a ligação com a bay anterior.
          if(last?.record&&starts.length===1&&starts[0][1]===1&&starts[0][0]!==at&&joined.size===adjacent.size){
            const start=starts[0][0];
            flag(r,'warn','continuity',eq+' · estava na bay '+at+' às '+label(last.record.time)+' e o translado sai da bay '+start+'. Faltou lançar '+at+' → '+start+'?','CMO','',links);
            reachable.delete(at);
            at=ends[0]?.[0];
          }else if(visited.size!==reachable.size||(!chain&&ends.length)){
            flag(r,'warn','continuity',eq+' · '+(at?'última posição na bay '+at+'. ':'')+'Confira os translados '+r.routes.map(m=>m.from+' → '+m.to).join(', ')+'. Não formam uma sequência contínua.','CMO','',links);
            at=undefined;
          }else at=ends[0]?.[0]||at;
        }
        if(!reachable.size&&used.size===1)at=[...used][0];
        const outside=[...used].filter(b=>!reachable.has(b));
        if((reachable.size&&outside.length)||(!reachable.size&&used.size>1)){
          const where=reachable.size?'bay '+[...reachable].join(' / ')+' → '+outside.join(' / '):'bays '+outside.join(' / ');
          const code=r.lines.find(l=>['HCT','HLT','GBM'].includes(l.code)&&bayList(l.body).some(b=>outside.includes(operational(b))))?.code;
          const lost=flag(r,'warn','missing-move',eq+' · '+where+'. Possível translado sem CMO.',code||'CMO','',links);
          if(lost)lost.move={from:last?.bay||null,used:[...used],outside};
          at=undefined;
        }
        if(at&&(used.size||r.routes.length))positions.set(eq,{bay:at,record:r});
        else if(used.size||r.routes.length||r.total.moves||(r.moves&&last?.record))positions.delete(eq);
        if(used.size||r.total.moves||r.total.codes.HCT||r.total.codes.HLT){
          if(positions.get(eq)?.record===r&&r.total.moves===r.routes.length){
            lastKnown.set(eq,positions.get(eq));uncertain.delete(eq);
          }else{
            positions.delete(eq);lastKnown.delete(eq);uncertain.add(eq);
          }
        }
      }
      const work=ours.flatMap(r=>[...r.places].map(bay=>({bay,r})));
      for(const [bay,list] of groupBy(work,item=>item.bay)){
        const linked=list.map(item=>item.r);
        if(new Set(linked.map(r=>r.equipment).filter(Boolean)).size<2)continue;
        const onlyHatches=linked.every(r=>r.total.codes.HCT&&!r.total.codes.HLT&&!r.total.gbm&&!r.extra.bays?.length);
        if(onlyHatches&&linked.some(r=>r.total.openBays.includes(bay))&&linked.some(r=>r.total.closedBays.includes(bay)))continue;
        flag(linked[0],'warn','bay-share','Bay '+bay+' com atividade de '+linked.map(r=>r.equipment).join(' e ')+'. Confira os horários.','','',linked);
      }
      if(options.commonWeather&&ours.some(r=>r.total.codes.WTH)&&ours.some(r=>r.moves&&!r.total.codes.WTH))
        flag(ours.find(r=>r.total.codes.WTH),'warn','weather','WTH lançado só em alguns ternos. Os outros também pararam?','WTH','',ours);
      for(const [line,list] of groupBy(ours.flatMap(r=>r.lines.filter(l=>['WCH','CMO','HLT','GBM'].includes(l.code)).map(l=>({...l,r}))),l=>normalized(l.line))){
        if(new Set(list.map(l=>l.r.gang)).size>1)flag(list[0].r,'warn','shared-line','Mesma ocorrência de '+list[0].code+' em mais de um terno. Confira se houve duplicação.',list[0].code,'',list.map(l=>l.r));
      }
    }
    // Na hora aberta, o equipamento pode já estar em outro terno.
    for(const r of records)if(r.id===ship.id&&r.equipment&&r.time===stamp(schedule)){
      const from=lastKnown.get(r.equipment)?.record||lastRow.get(r.equipment);
      if(from&&from.gang!==r.gang){positions.delete(r.equipment);lastKnown.delete(r.equipment);uncertain.delete(r.equipment);}
    }
    for(const [eq,pos] of positions)overview.places[eq]=pos;
    overview.lastKnown=lastKnown;
  }
  // Registro antes do primeiro contêiner do terno.
  function primeiroConteiner(ctx){
    const {activeRecords,flag}=ctx;
    for(const [,rows] of groupBy(activeRecords,r=>r.gang)){
      const first=rows.find(hasContainers);
      if(!first)continue;
      for(const r of rows){
        if(r===first)break;
        // Passagem de serviço em período com contêiner já é cobrada na hora certa.
        const hsc=r.row.minutes.HSC>0&&rows.some(x=>shiftKey(x)===shiftKey(r)&&hasContainers(x));
        if((r.equipment||r.row.totalMinutes)&&!hsc&&!window.vosNavio.onlyRemarks(r,rows))
          flag(r,'error','before-first','O 1º contêiner do terno foi em '+dateLabel(first.time)+' · '+label(first.time)+'. Antes disso a planilha só aceita a frase, sem guindaste, quantidade nem tempo.','','equipment',[first]);
      }
    }
  }
  // Cada escala de cada terno: passagem de serviço, horas vazias e carga a pegar.
  function escalas(ctx){
    const {ship,final,options,records,now,flag}=ctx;
    // No período em que o navio começa a operar não há passagem de serviço, para nenhum terno (regra 1).
    const start=Math.min(ship.vos?.start??Infinity,...records.filter(r=>r.data).slice(0,1).map(r=>stamp({...r,hour:0})));
    for(const [,rows] of groupBy(records,r=>shiftKey(r)+'/'+r.gang)){
      const filled=rows.filter(r=>r.data);
      if(!filled.length&&!rows[0].work)continue;
      const first=filled[0],last=filled.at(-1);
      const service=filled.filter(r=>r.total.codes.HSC||r.row.minutes.HSC>0);
      const firstMove=filled.find(hasContainers);
      if(options.requireHsc&&stamp({...rows[0],hour:0})>start&&!service.length&&firstMove&&firstMove.time<=now)
        flag(firstMove,'warn','missing-hsc','Sem passagem de serviço na primeira hora com carga ou descarga.','HSC','',rows);
      for(const r of service){
        if(r!==service[0]||r.total.codes.HSC>1)flag(r,'warn','repeat-hsc','Mais de uma passagem de serviço no período.','HSC','',service);
        if(firstMove&&r!==firstMove)
          flag(r,'error','hsc-position','O Excel espera HSC em '+label(firstMove.time)+', primeira hora com carga ou descarga do período. Confira a passagem de serviço.','HSC','HSC',[firstMove]);
        else if(!firstMove&&(final||rows.at(-1).time<now))
          flag(r,'warn','hsc-no-move','HSC em período sem carga ou descarga registrada. Confira os movimentos.','HSC','HSC',rows);
      }
      for(const r of rows){
        if(!r.data&&r.time<now){
          if(r.work&&r.hour>=r.work.start&&r.hour<=r.work.end)
            flag(r,'warn','work-empty','Hora ativa sem produção ou justificativa.');
          else if(!r.work&&r.hour>first?.hour&&r.hour<last?.hour)
            flag(r,'warn','gap','Hora vazia entre dois horários com registros.','','',[first,last]);
        }
        if(r.data&&r.total.removed&&(final||rows.at(-1).time<now||last.hour===5)){
          const later=filled.filter(s=>s.time>=r.time);
          if(sum(later,s=>s.row.values.LOAD||0)<r.total.picked)
            flag(r,'warn','yard-load','WCH indica '+r.total.picked+' unidades a pegar. Confira a carga deste terno até o fim do período.','WCH','LOAD',later);
        }
      }
    }
  }
  // Guindaste quebrou e outro seguiu no lugar, ou o terno parou ali: falta TROCA ou SAIU.
  // Na virada do turno não se cobra: lá a planilha não usa SAIU nem ENTROU.
  function quebra(ctx){
    const {ship,activeRecords,flag}=ctx;
    for(const r of activeRecords){
      if(!(r.row.minutes.CBR>0)||!r.equipment||r.hour===5||['TROCA','SAIU'].includes(r.mph.change))continue;
      const next=activeRecords.find(s=>s.gang===r.gang&&s.time>r.time);
      const swapped=next&&shiftKey(next)===shiftKey(r)&&next.equipment&&next.equipment!==r.equipment;
      const stopped=!next&&activeRecords.some(s=>s.time>r.time)&&!window.vosTernos.times(r,{last:r.mph.last}).last;
      if(swapped||stopped)flag(r,'warn','cbr-out','O '+eqName(r.equipment)+' quebrou e '+(swapped?'o '+eqName(next.equipment)+' seguiu no lugar. Lance TROCA, ou SAIU se ninguém assumiu na hora.':'não voltou. Lance SAIU no horário em que parou.'),'CBR','CBR',next?[next]:[]);
    }
  }
  // Virada de turno (colunas BK e BP da planilha): o guindaste que segue no navio não leva SAIU nem ENTROU,
  // e translado ou passagem de serviço de quem muda de terno vai na 1ª hora do terno novo.
  function virada(ctx){
    const {activeRecords,flag}=ctx,at=groupBy(activeRecords,r=>r.time);
    for(const r of activeRecords){
      if(!r.equipment)continue;
      const last=r.hour===5,change=r.mph.change;
      if(!last&&r.hour)continue;
      const near=(at.get(r.time+(last?hourMs:-hourMs))||[]).filter(s=>s.equipment===r.equipment||s.mph.second===r.equipment);
      if(!near.length)continue;
      if(change===(last?'SAIU':'ENTROU'))
        flag(r,'error','shift-cut',change+' na virada do turno, mas o '+eqName(r.equipment)+' trabalhou na hora '+(last?'seguinte':'anterior')+'. Tire o '+change+' e use a passagem de serviço na 1ª hora do turno novo.','','equipment',near);
      const code=['CMO','HSC'].find(c=>r.row.minutes[c]>0);
      if(last&&code&&near.some(s=>s.gang!==r.gang)&&!activeRecords.some(s=>s.gang===r.gang&&s.equipment===r.equipment&&s.time>r.time&&s.time<=r.time+6*hourMs))
        flag(r,'warn','late-move',code+' na última hora antes de o '+eqName(r.equipment)+' mudar de terno. A planilha espera no terno novo.',code,code,near);
    }
  }
  // Uma hora comparada com a anterior: troca de guindaste, texto repetido e queda.
  function sequencia(ctx){
    const {final,activeRecords,overview,flag}=ctx;
    for(const [,rows] of groupBy(activeRecords,r=>r.gang)){
      let prev;
      for(const r of rows){
        if(prev&&r.equipment&&prev.equipment&&prev.equipment!==r.equipment&&(r.current||final))
          overview.changes.push({r,from:prev.equipment,to:r.equipment});
        if(prev&&r.time===prev.time+hourMs){
          const continued=r.lines.length&&r.lines.every(({code})=>r.extra.intervals?.some(i=>i.code===code&&i.start===0)&&prev.extra.intervals?.some(i=>i.code===code&&i.end===60));
          if(!continued&&r.text.trim()&&normalized(prev.text)===normalized(r.text)&&JSON.stringify(prev.row.values)===JSON.stringify(r.row.values)&&JSON.stringify(prev.row.minutes)===JSON.stringify(r.row.minutes))
            flag(r,'warn','repeat','Texto e valores idênticos aos da hora anterior. Confira se a ocorrência continuou.','','',[prev]);
          // Minutos fora da operação (GUT) não contam como queda: compara o ritmo do tempo trabalhado.
          const idle=r.mph.lead==null?Math.max(r.mph.outside||0,r.mph.gut||0):r.mph.outside,worked=60-idle;
          // Voltar ao ritmo normal depois de uma hora muito boa não é queda.
          const usual=rows.filter(x=>x!==r&&x!==prev&&x.moves&&x.equipment===r.equipment&&Math.abs(x.time-r.time)<=6*hourMs).map(x=>x.moves).sort((a,b)=>a-b);
          const normal=usual.length>2&&r.moves*60/worked>=usual[Math.floor(usual.length/2)]*.7;
          if(!normal&&r.equipment===prev.equipment&&prev.moves>=10&&worked>0&&r.moves*60/worked<prev.moves/2&&!r.text.trim()&&!r.row.totalMinutes)
            flag(r,'warn','drop','Produção caiu de '+prev.moves+' para '+r.moves+' sem ocorrência registrada'+(idle?', mesmo descontando '+excel.format(idle)+' de GUT':'')+'.','','',[prev]);
        }
        prev=r;
      }
    }
  }
  // Ritmo do guindaste antes e depois da troca de operador, no mesmo turno. Só informa: a carga, a bay e a posição também mudam.
  function operadores(ctx){
    const {activeRecords,flag}=ctx,pace=l=>sum(l,r=>r.moves)*60/Math.max(1,sum(l,r=>60-Math.min(59,(r.row.totalMinutes||0)+(r.mph.gut||0))));
    const who=new Map(activeRecords.filter(r=>r.data&&r.moves).map(r=>[r,window.vosTernos.driverAt(r)]));
    for(const [,rows] of groupBy([...who.keys()].filter(r=>who.get(r)),r=>r.gang+'|'+r.equipment+'|'+shiftKey(r))){
      const i=rows.findIndex((r,n)=>n&&who.get(r)!==who.get(rows[n-1]));
      if(i<2)continue;
      const before=rows.slice(0,i),after=rows.slice(i).filter(r=>who.get(r)===who.get(rows[i]));
      if(after.length<2)continue;
      const a=pace(before),b=pace(after);
      if(a>=8&&b<a*.7)flag(rows[i],'warn','driver-pace','O ritmo passou de '+Math.round(a)+' para '+Math.round(b)+' movimentos por hora trabalhada depois da troca de operador, já sem as paradas lançadas. Pode ser a carga ou a bay. Confira se faltou alguma parada.','','',after.slice(1));
    }
  }
  // Resumo de movimentos por terno e guindaste.
  function produtividade(ctx){
    const {final,options,records,current,overview}=ctx;
    const scope=final?records:current;
    for(const [,list] of groupBy(scope.filter(r=>r.data),r=>r.gang+'/'+r.equipment)){
      const count=list.length,moves=sum(list,r=>r.moves),minutes=count*60-sum(list,r=>r.discount);
      overview.productivity.push({gang:list[0].gang,equipment:list[0].equipment,count,moves,
        load:sum(list,r=>r.row.values.LOAD||0),disch:sum(list,r=>r.row.values.DISCH||0),
        gross:moves/count,net:options.discount?.length&&minutes>0&&list.every(r=>r.discount<=60)?moves*60/minutes:null});
    }
  }
  window.vosConferencia={hora,tampas,baixaErrada,tampasAbertas,gearbox,posicoes,primeiroConteiner,escalas,quebra,virada,sequencia,operadores,produtividade};
})();
