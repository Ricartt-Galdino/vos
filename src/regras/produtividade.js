// VOS · Produtividade: MPH da hora, bruto do guindaste e do navio, e justificativa da baixa.
// As contas são as da planilha VOS - BASE 4.7. Não mudar sem conferir com ela (regra 8).
(() => {
  'use strict';
  /** @type {CodigoParalisacao[]} */
  const discount=['HLT','SFT','WTH','JDL'];
  // PRODUCTION CALCULATOR rows 18–27. The deductions above are already
  // removed from gross minutes and must never explain the deficit again.
  /** @type {CodigoParalisacao[]} */
  const nd=['HCT','CMO','HSC','CBR','WCH','WCY','WCB','UNS','WR','OTH'];
  const rate=eq=>/^STS0[12]$/.test(eq)?30:/^MHC0[356]$/.test(eq)?15:null;
  function justification({moves,minutes,target,stops}){
    if(!(minutes>0&&target>0))return null;
    const stopped=nd.reduce((s,k)=>s+(stops[k]||0),0);
    const deficit=Math.max(0,target*minutes/60-moves);
    const explained=target*stopped/60;
    const coverage=deficit>1e-9?Math.min(1,explained/deficit):null;
    const state=coverage===null?'met':coverage>=1-1e-9?'full':coverage>=.5-1e-9?'partial':'low';
    const label={met:'Meta atingida',full:'Justificada',partial:'Parcial',low:'Não justificada'}[state];
    const missingMinutes=Math.max(0,Math.ceil((deficit-explained)*60/target-1e-9));
    return {deficit,explained,coverage,state,label,stopped,missingMinutes,net:minutes>stopped?60*moves/(minutes-stopped):null};
  }
  // GANG: I178 / (K178 * 24). K178 comes from BB19, not BA19.
  function calculate(row,adjust={}){
    const {values:v,minutes:m,equipment:eq}=row;
    const target=rate(eq);
    const {outside=0,load2=0,disch2=0,error}=adjust;
    const moves=(v.LOAD||0)+(v.DISCH||0)+(v.GBM||0)+(v.HLL||0)+1.5*(v.HCM||0)+load2+disch2;
    const minutes=60-outside-discount.reduce((sum,k)=>sum+(m[k]||0),0);
    const invalid=row.invalid?.some(k=>[...discount,'LOAD','DISCH','GBM','HLL','HCM'].includes(k));
    const reason=error?'Erro no Excel':!row.hasData?'Sem registros':!target?'Defina o guindaste':
      invalid?'Confira os valores':minutes<=0?'Sem tempo útil':'';
    return {target,moves,minutes,reason,value:reason?null:moves*60/minutes};
  }
  function remaining(p,extra=0){
    return Math.max(0,Math.ceil((p.minutes+extra)*p.target/60-p.moves-1e-9));
  }
  // Minutos de parada dedutível que faltam para o bruto chegar à meta.
  function toGoal(p){
    return p.target>0?Math.max(0,Math.ceil(p.minutes-p.moves*60/p.target-1e-9)):0;
  }
  // PRODUCTION CALCULATOR C29/D29: sum AJ + AI and AL + AK by crane family.
  // The hourly GBM and HLL credits do not enter GROSS.
  function gross(entries){
    const cranes=new Map(),periods=new Map();
    const volume={LOAD:0,DISCH:0,HCM:0};
    const sums={STS:{target:30,moves:0,minutes:0},MHC:{target:15,moves:0,minutes:0},skipped:0,cranes,periods,volume};
    function add(map,key,moves,minutes,target,stops){
      if(!map.has(key))map.set(key,{moves:0,minutes:0,expected:0,stops:{}});
      const item=map.get(key);
      item.moves+=moves;item.minutes+=minutes;item.expected+=target*minutes/60;
      item.target=item.minutes?item.expected*60/item.minutes:target;
      if(stops)for(const k of nd)item.stops[k]=(item.stops[k]||0)+(stops[k]||0);
    }
    for(const {row,adjust,date,shift,gang} of entries){
      const first=sums[row.equipment?.slice(0,3)],second=sums[adjust.second?.slice(0,3)];
      const share=adjust.second?adjust.share:1;
      const {minutes}=calculate(row,adjust);
      const v=row.values,other=(adjust.load2||0)+(adjust.disch2||0);
      volume.LOAD+=(v.LOAD||0)+(adjust.load2||0);
      volume.DISCH+=(v.DISCH||0)+(adjust.disch2||0);
      volume.HCM+=v.HCM||0;
      if(!rate(row.equipment)||minutes<0||!Number.isFinite(share)||share<0||share>1||(adjust.second&&!rate(adjust.second))||
        row.invalid?.some(k=>[...discount,...nd,'LOAD','DISCH','HCM'].includes(k))){
        sums.skipped++;continue;
      }
      const primary=(v.LOAD||0)+(v.DISCH||0)+1.5*(v.HCM||0)+(second?0:other);
      const key=JSON.stringify([date,shift,gang]);
      // Excel assigns all ND minutes to H, while splitting hours and moves
      // across both machines. The period uses a time-weighted target.
      add(cranes,row.equipment,primary,minutes*share,first.target,row.minutes);
      add(periods,key,primary,minutes*share,first.target,row.minutes);
      first.moves+=primary;
      first.minutes+=minutes*share;
      if(second){
        add(cranes,adjust.second,other,minutes*(1-share),second.target);
        add(periods,key,other,minutes*(1-share),second.target);
        second.moves+=other;second.minutes+=minutes*(1-share);
      }
    }
    return sums;
  }
  window.vosProdutividade={discount,nd,rate,justification,calculate,remaining,toGoal,gross};
})();
