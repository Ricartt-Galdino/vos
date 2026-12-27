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
  window.vosRegistros={records};
})();
