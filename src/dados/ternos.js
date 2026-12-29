// VOS · Dados do terno: FIRST/LAST CNTR, operador de cada hora e minutos fora da operação.
(() => {
  'use strict';
  const A=window.vosPeriodo,Val=window.vosValores,{mphData}=Val;
  const group=r=>JSON.stringify([r.id,r.gang]);
  const storage=r=>'vos-gang-hours-v1:'+group(r);
  const read=r=>window.vosComum.read(storage(r));
  // FIRST pode vir do MoveEvent. O último movimento é só uma sugestão para LAST.
  let n4Cache={raw:null,map:new Map()};
  function n4Times(r){
    const raw=localStorage.getItem('vos-n4-moves-v1')||'{}';
    if(raw!==n4Cache.raw){
      const map=new Map();let events={};
      try{events=JSON.parse(raw)||{};}catch{}
      for(const [k,list] of Object.entries(events)){
        const other=A.decode(k);if(!other||!Array.isArray(list))continue;
        for(const e of list){
          if(!Number.isFinite(e?.t))continue;
          const g=group(other),cur=map.get(g)||{first:Infinity,last:-Infinity};
          cur.first=Math.min(cur.first,e.t);cur.last=Math.max(cur.last,e.t);map.set(g,cur);
        }
      }
      n4Cache={raw,map};
    }
    return n4Cache.map.get(group(r))||null;
  }
  function times(r,fallback={}){
    const data=read(r),n4=n4Times(r);
    return {
      first:Object.hasOwn(data,'first')?data.first:n4?.first??fallback.first,
      last:Object.hasOwn(data,'last')?data.last:fallback.last,
      fromN4:Boolean(n4)
    };
  }
  // Guindastes de um terno numa hora com registro: o da coluna CRANE e o 2º da TROCA.
  function cranesAt(id,gang,time){
    const k=A.keyOf(A.period(id,gang,time)),base=mphData(k);
    const filled=base?.change||window.vosEstado?.texts?.()[k]?.trim()||Object.keys(Val.overrides[k]||{}).length;
    if(!filled)return [];
    const ship=window.vosFrota.fleet().find(s=>s.id===id);
    return [Val.equipmentFor({equipment:ship?.equipment?.[gang-1]||''},k),base?.second];
  }
  // O guindaste trabalhou na hora vizinha (dt = -1 ou 1), em qualquer terno, ou na mesma hora (0) em outro?
  // Colunas BF, BH e BG da planilha.
  function occupied(r,equipment,dt){
    if(!equipment)return false;
    for(let gang=1;gang<=5;gang++)
      if((dt||gang!==r.gang)&&cranesAt(r.id,gang,A.stamp(r)+dt*3600000).includes(equipment))return true;
    return false;
  }
  // Há contêiner lançado neste terno antes (dt = -1) ou depois (1) desta hora? Colunas AQ e AR:
  // FIRST CNTR só vale na primeira hora com contêiner, e LAST CNTR na última.
  function containers(r,dt){
    const time=A.stamp(r),prefix=JSON.stringify([r.id,r.gang]).slice(0,-1)+',';
    return Object.entries(Val.overrides).some(([k,v])=>k.startsWith(prefix)&&(Number(v.LOAD)>0||Number(v.DISCH)>0)&&(A.stamp(A.decode(k))-time)*dt>0);
  }
  // Minutos da hora em que o guindaste ficou fora do terno: as contas das colunas AN, AO, BQ e AM.
  // Sempre calculados. O que veio gravado no arquivo pode estar velho (planilha salva sem abrir no Excel).
  function adjust(key){
    const base=mphData(key)||{},r=A.decode(key);
    if(!r)return base;
    const time=A.stamp(r);
    // O mesmo FIRST e LAST da tela e do Excel: o digitado, o do N4 (só FIRST) ou o da planilha.
    const {first,last}=times(r,base);
    const change=Number.isFinite(base.changeMinute)?base.change:'',when=base.changeMinute;
    if(!change&&(base.manualTime||first==null&&last==null))return base;
    let lead=first>=time&&first<time+3600000?Math.round((first-time)/60000)%60:0;
    let tail=last>time&&last<time+3600000?60-Math.round((last-time)/60000):0;
    if(lead&&containers(r,-1))lead=0;
    if(tail&&containers(r,1))tail=0;
    if(change==='ENTROU')lead=when%60;
    if(change==='SAIU')tail=60-when;
    // Coluna BQ: depois do LAST CNTR o 2º guindaste da TROCA só conta como fora se não foi para outra hora ou terno.
    if(change==='TROCA'){
      const v=Val.overrides[key]||{};
      if(!base.second||!(Number(v.LOAD)>0||Number(v.DISCH)>0)||60-tail<=when||occupied(r,base.second,0)||occupied(r,base.second,1))tail=0;
    }
    // FIRST e LAST CNTR não descontam se o guindaste vinha de outro terno ou foi para outro.
    const fromFirst=lead&&change!=='ENTROU',toLast=tail&&change!=='SAIU'&&change!=='TROCA';
    if(fromFirst||toLast){
      const eq=cranesAt(r.id,r.gang,time)[0]||base.equipment;
      if(!occupied(r,eq,0)){
        if(fromFirst&&occupied(r,eq,-1))lead=0;
        if(toLast&&occupied(r,eq,1))tail=0;
      }
    }
    // Conta igual à guardada: devolve como estava, para não reabrir alerta já conferido.
    if(!change&&lead+tail===(base.outside||0))return base.gut==null?base:{...base,lead};
    const next={...base,outside:lead+tail,lead};
    if(change)next.share=change==='TROCA'?Math.max(0,when-lead)/Math.max(1,60-lead-tail):1;
    return next;
  }
  function driverAt(r){
    const data=read(r);
    if(Object.hasOwn(data.cells||{},A.keyOf(r)))return data.cells[A.keyOf(r)];
    let name='',manual=false;
    for(let hour=0;hour<=r.hour;hour++){
      const k=A.keyOf({...r,hour});
      if(data.drivers?.[k]!=null){manual=true;name=data.drivers[k];}
      else if(!manual)name=mphData(k)?.driver??name;
    }
    return name;
  }
  window.vosTernos={group,storage,read,n4Times,times,adjust,occupied,driverAt};
})();
