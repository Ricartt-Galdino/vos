// VOS · Registros de um navio: cada hora com lançamento, já calculada, em ordem.
(() => {
  'use strict';
  const {read}=window.vosComum,{stamp,decode}=window.vosPeriodo,{snapshot,mphData}=window.vosValores;
  const {summarizeOccurrences}=window.vosOcorrencias;
  function records(ship){
    const texts=window.vosEstado.texts(),manual=read('vos-valores-excel-v1'),rows=[];
    const bases=read('vos-calculation-basis-v1');
    for(const key of new Set([...Object.keys(texts),...Object.keys(manual),...Object.keys(bases).filter(k=>bases[k]?.mph?.change)])){
      const slot=decode(key);
      if(!slot||slot.id!==ship.id)continue;
      const text=texts[key]||'',ctx={id:slot.id,gang:slot.gang,equipment:ship.equipment?.[slot.gang-1]||''};
      const row=snapshot(ctx,key,text,summarizeOccurrences(text),true);
      if(!row.hasData)continue;
      rows.push({...slot,key,text,row,time:stamp(slot),driver:window.vosTernos.driverAt(slot),mph:mphData(key)||{}});
    }
    return rows.sort((a,b)=>a.time-b.time||a.gang-b.gang);
  }
  // Guindastes em uso no navio: o que cada terno leva da última hora lançada. Quem saiu (SAIU) ou já
  // encerrou (LAST CNTR) não conta. Na TROCA, vale o que assumiu. Leitura leve: roda a cada lançamento.
  function inUse(ship){
    const {overrides,equipmentFor,nextHourKey}=window.vosValores,last=new Map();
    const note=key=>{const r=decode(key);if(r?.id===ship.id){const time=stamp(r);if(!(last.get(r.gang)?.time>=time))last.set(r.gang,{...r,key,time});}};
    for(const [key,text] of Object.entries(window.vosEstado.texts?.()||{}))if(String(text).trim())note(key);
    for(const [key,row] of Object.entries(overrides))if(Object.values(row).some(v=>v!==''&&v!=null))note(key);
    const cranes=new Map();
    for(const r of [...last.values()].sort((a,b)=>b.time-a.time||a.gang-b.gang)){
      const mph=mphData(r.key)||{},context={id:ship.id,gang:r.gang,equipment:ship.equipment?.[r.gang-1]||''},next=nextHourKey(r.key);
      if(mph.change==='SAIU'||window.vosTernos.times(r,mph).last)continue;
      const eq=mph.change==='TROCA'&&mph.second||equipmentFor(context,next||r.key)||equipmentFor(context,r.key);
      if(eq&&!cranes.has(eq))cranes.set(eq,{equipment:eq,gang:r.gang});
    }
    return {started:last.size>0,list:[...cranes.values()].sort((a,b)=>a.gang-b.gang)};
  }
  window.vosRegistros={records,inUse};
})();
