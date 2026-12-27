// VOS · Leitura e escrita das frases de ocorrência (HCT, CMO, GBM, WCH…) e saldo de tampas.
// Só texto entra e sai: nada aqui lê a tela nem o que está salvo.
(() => {
  'use strict';
  function parseHatchMovements(line){
    line=canonicalLine(line);
    if(!/^\s*HCT\s*:/i.test(line))return [];
    const events=[];
    for(const match of line.matchAll(/\b(abertura|abriu|abriram|abrir|abre|fechamento|fechou|fecharam|fechar|fecha)\s+(?:de\s+)?(\d+)\s+tampas?\b(?:\s+(?:[dn]a\s+)?(?:bay\s+)?(\d{1,3}(?:\s*[,/\-]\s*\d{1,3})*)(?!\d|\s*(?:min|h\b|:\d)))?/gi)){
      const quantity=Number(match[2]);if(!Number.isSafeInteger(quantity)||quantity<=0)continue;
      const bay=/^\d{1,3}$/.test(match[3]||'')?String(Number(match[3])):null;
      events.push({action:/^ab/i.test(match[1])?'opened':'closed',quantity,bay});
    }
    return events;
  }
  function separateOccurrences(text){
    // Only split VOS codes, keeping timestamps and free-form notes intact.
    return text.replace(/(\S)(?:[ \t\u00a0]+|(?<=[.!?;]))(?=(?:CMO|HCT|HCM|HLL|HSC|WCH|GBM|HLT|CBR|WCY|WCB|SFT|WTH|JDL|UNS|WR|OTH)[ \t]*:)/gi,'$1\n');
  }
  // Formas usuais nas planilhas: "HCM:" para tampas (HCT), "HLL:" para excesso (HLT)
  // e "BAY14" sem espaço. A leitura entende as duas formas sem alterar o texto salvo.
  function canonicalLine(line){
    return String(line).replace(/^(\s*)([a-z]+)(\s*:)/i,(all,space,code,colon)=>space+(({HCM:'HCT',HLL:'HLT'})[code.toUpperCase()]||code)+colon)
      .replace(/\bbays?(?=\d)/gi,match=>match+' ');
  }
  const gearVerbs='desceu|desceram|baixou|baixaram|descarregou|desembarcou|embarcou|embarcaram|subiu|subiram|carregou';
  function summarizeOccurrences(text){
    const totals={opened:0,closed:0,moves:0,casaria:0,removed:0,picked:0,gbm:0,unknown:0,openBays:[],closedBays:[],codes:{}};
    for(const raw of separateOccurrences(text).split('\n')){
      const line=canonicalLine(raw);
      const match=/^\s*([a-z0-9]+)\s*:\s*(.+)$/i.exec(line);if(!match)continue;
      const code=match[1].toUpperCase(),body=match[2].trim();if(!body)continue;
      totals.codes[code]=(totals.codes[code]||0)+1;
      if(code==='HCT'){
        const events=parseHatchMovements(line);
        for(const event of events){totals[event.action]+=event.quantity;if(event.bay)(event.action==='opened'?totals.openBays:totals.closedBays).push(event.bay);}
        if(!events.length||events.some(event=>!event.bay))totals.unknown++;
      }
      if(code==='CMO'){totals.moves++;if(/(?:com\s+)?passagem de casaria/i.test(body)&&!/(sem|não houve)\s+passagem de casaria/i.test(body))totals.casaria++;}
      if(code==='GBM'){
        const moved=new RegExp('^(?:'+gearVerbs+'|movimentação\\s+de)\\s+(\\d+)\\b','i').exec(body);
        const quantity=Number(moved?.[1]);
        if(Number.isSafeInteger(quantity)&&quantity>0)totals.gbm+=quantity;
      }
      if(code==='WCH'){
        const removed=/removid[oa]s?\s+(\d+)/i.exec(body)||/\b(\d+)\s+remo(?:ção|ções)\b/i.exec(body)||/remoção na praça de\s+(\d+)/i.exec(body);
        const picked=/para pegar\s+(\d+)/i.exec(body)||/pegar\s+(\d+)\s+(?:und|unid|contêiner)/i.exec(body);
        if(removed)totals.removed+=Number(removed[1]);if(picked)totals.picked+=Number(picked[1]);
        if(!removed||!picked)totals.unknown++;
      }
    }
    return totals;
  }
  function hatchBalances(records,initial={},operational=bay=>bay){
    const bays=new Map(),hours=new Map(),events=[],shortages=[];let unknown=0;
    for(const [raw,open] of Object.entries(initial)){
      if(!Number.isSafeInteger(open)||open<=0)continue;
      const bay=operational(raw),amount=(bays.get(bay)?.open||0)+open;
      bays.set(bay,{bay,open:amount,initial:amount,opened:0,closed:0,unmatched:0});
    }
    for(const record of records){
      for(const raw of separateOccurrences(record.text).split('\n')){
        const line=canonicalLine(raw);
        if(!/^\s*HCT\s*:/i.test(line))continue;
        const parsed=parseHatchMovements(line);
        if(!parsed.length||parsed.some(event=>!event.bay))unknown++;
        for(const movement of parsed){
          const {quantity,action}=movement,bay=operational(movement.bay);
          events.push({...movement,bay,time:record.time,gang:record.gang,label:record.label,date:record.date,sequence:events.length});
          if(!bay)continue;
          const hour=hours.get(record.time)||new Map();hours.set(record.time,hour);
          const event=hour.get(bay)||{opened:0,closed:0};
          event[action]+=quantity;hour.set(bay,event);
        }
      }
    }
    for(const [time,hour] of [...hours].sort((a,b)=>a[0]-b[0]))for(const [bay,event] of hour){
      const state=bays.get(bay)||{bay,open:0,opened:0,closed:0,unmatched:0};
      // A tampa pertence ao navio, não ao terno. Os registros só informam a
      // hora: some as ações da bay antes de calcular o saldo, sem inventar
      // uma sequência pela ordem das frases ou pela numeração dos ternos.
      const available=state.open+event.opened;
      if(event.closed>available)shortages.push({time,bay,available,closed:event.closed});
      if(!state.open&&event.opened)state.since=time;
      state.unmatched+=Math.max(0,event.closed-available);
      state.open=Math.max(0,available-event.closed);
      state.opened+=event.opened;state.closed+=event.closed;
      bays.set(bay,state);
    }
    return {bays:[...bays.values()].sort((a,b)=>Number(b.open>0)-Number(a.open>0)||Number(a.bay)-Number(b.bay)),unknown,shortages,events:events.sort((a,b)=>a.time-b.time||a.sequence-b.sequence)};
  }
  // Frase guiada: os campos do formulário viram o texto do VOS. Vazio quando falta algo.
  const hatchLine=(action,count,bay)=>action&&Number.isSafeInteger(count)&&count>0&&/^[0-9]{1,3}$/.test(bay)?`HCT: ${action} de ${count} ${count===1?'tampa':'tampas'} bay ${bay}.`:'';
  function buildOperationPhrase(code,v,resolve=bay=>bay){
    if(code==='CMO'){
      v={...v,from:resolve(v.from),to:resolve(v.to)};
      if(+v.from===+v.to)return '';
    }
    const bay=x=>/^[0-9]{1,3}$/.test(x);const qty=x=>/^[0-9]+$/.test(x)&&Number.isSafeInteger(Number(x))&&Number(x)>0;
    if(code==='CMO'&&bay(v.from)&&bay(v.to)&&v.casaria)return `CMO: Translado da bay ${v.from} para a bay ${v.to}${v.casaria==='Sim'?', com passagem de casaria':''}.`;
    if(code==='HSC'&&v.dds&&v.unlash&&(v.unlash==='Não'||bay(v.bay)))return 'HSC: Passagem de serviço'+(v.dds==='Sim'?', DDS':'')+(v.unlash==='Sim'?` e despeação de carga na bay ${v.bay}`:'')+'.';
    if(code==='WCH'&&v.yard?.trim()&&qty(v.removed)&&qty(v.loaded))return `WCH: Praça ${v.yard.trim()} — ${v.removed} ${Number(v.removed)===1?'remoção':'remoções'} para pegar ${v.loaded} und. do navio.`;
    if(code==='HLT'&&v.excess&&bay(v.hltBay)&&qty(v.hltQty))return v.excess==='Descarga'?`HLT: Descarga excesso de ${v.hltQty} ${Number(v.hltQty)===1?'contêiner':'contêineres'} da bay ${v.hltBay}.`:`HLT: Carregamento de ${v.hltQty} ${Number(v.hltQty)===1?'contêiner':'contêineres'} de excesso na bay ${v.hltBay}.`;
    if(code==='GBM'){
      if(!['Desceu','Embarcou'].includes(v.gbmAction)||!qty(v.gbmQuantity))return '';
      if(!['Sim','Não'].includes(v.gbmComplete))return '';
      const unloaded=v.gbmAction==='Desceu';
      const complete=v.gbmComplete==='Sim';
      if((unloaded&&!bay(v.gbmBay))||(!complete&&!qty(v.gbmMissing)))return '';

      const quantity=Number(v.gbmQuantity);
      const action=quantity===1?v.gbmAction:(unloaded?'Desceram':'Embarcaram');
      const gearboxes=quantity===1?'gearbox':'gearboxes';
      const location=unloaded?` da bay ${v.gbmBay}`:'';
      const missing=Number(v.gbmMissing);
      const condition=complete?'Gearbox completa.':`Gearbox incompleta, ${missing===1?'falta 1 box':`faltam ${missing} boxes`}.`;
      return `GBM: ${action} ${quantity} ${gearboxes}${location}. ${condition}`;
    }
    return '';
  }
  // Textos de fábrica dos botões. A frase igual a eles ainda não conta o que houve.
  const defaults = {HCT:'Parada para movimentação de tampas.',CMO:'Parada para passagem de casaria.',HSC:'Parada para passagem de serviço.',WCH:'Aguardando carga devido a remoções em pátio.',WCY:'Aguardando carga devido a congestionamento no terminal.',WCB:'Aguardando carga devido à quebra de equipamento de pátio.'};
  const addedPhrases = {
    SFT: 'Parada por questões de segurança do navio ou dos trabalhadores.',
    WTH: 'Parada devido a condições climáticas desfavoráveis.',
    JDL: 'Parada devido a problema do navio ou da tripulação.',
    UNS: 'Parada devido a erro ou falha dos TPAs.',
    WR: 'Aguardando reparo ou unplug de unidades reefer.',
    OTH: 'Parada por outros motivos operacionais.',
    HLT: 'Excesso de carga ou descarga.',
    GBM: 'Movimentação de gear box.'
  };
  const generic=(code,body)=>body.trim().toLowerCase()===String(defaults[code]||addedPhrases[code]||(code==='CBR'?'Parada por quebra do guindaste.':'')).toLowerCase();
  window.vosOcorrencias={defaults,addedPhrases,generic,parseHatchMovements,separateOccurrences,canonicalLine,gearVerbs,summarizeOccurrences,hatchBalances,hatchLine,buildOperationPhrase};
})();
