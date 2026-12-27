// VOS · Datas, escalas e chaves dos registros. Funções puras, sem tela e sem gravação.
// Todo horário do VOS é guardado como se fosse UTC: 19×20 do dia 21 é 21T19:00Z.
(() => {
  'use strict';
  const hourMs=3600000;
  const stamp=({date,shift,hour=0})=>Date.parse(date+'T00:00:00Z')+(shift+hour)*hourMs;
  const pad=n=>String(n).padStart(2,'0');
  const label=t=>pad(new Date(t).getUTCHours())+'×'+pad(new Date(t+hourMs).getUTCHours());
  const dateLabel=t=>new Date(t).toISOString().slice(0,10).split('-').reverse().join('/');
  const shiftKey=({date,shift})=>date+'@'+shift;
  const keyOf=r=>JSON.stringify([r.id,r.gang,r.date,r.shift,r.hour]);
  function decode(key){
    let parts;try{parts=JSON.parse(key);}catch{return;}
    if(!Array.isArray(parts)||parts.length!==5)return;
    const [id,gang,date,shift,hour]=parts;
    if(!Number.isInteger(gang)||gang<1||gang>5||!/^\d{4}-\d\d-\d\d$/.test(date)||![1,7,13,19].includes(shift)||!Number.isInteger(hour)||hour<0||hour>5)return;
    const r={id,gang,date,shift,hour};
    if(Number.isFinite(stamp(r)))return r;
  }
  const sum=(rows,fn)=>rows.reduce((a,r)=>a+fn(r),0);
  const groupBy=(rows,fn)=>{
    const groups=new Map();
    for(const r of rows){const k=fn(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
    return groups;
  };
  // Registro de um terno a partir do horário: devolve a escala e a hora dentro dela.
  function period(id,gang,time){
    const index=(new Date(time).getUTCHours()+23)%6,start=new Date(time-index*hourMs);
    return {id,gang,date:start.toISOString().slice(0,10),shift:start.getUTCHours(),hour:index,time};
  }
  // Escala e hora de agora no fuso de Brasília.
  function brasilia(now=new Date()) {
    const parts=new Intl.DateTimeFormat('en-CA',{
      timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',hourCycle:'h23'
    }).formatToParts(now);
    const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
    const hour=Number(values.hour);
    const shift=hour>=19||hour<1?19:hour>=13?13:hour>=7?7:1;
    const date=new Date(Date.UTC(Number(values.year),Number(values.month)-1,Number(values.day)));
    if(hour<1)date.setUTCDate(date.getUTCDate()-1);
    return {date:date.toISOString().slice(0,10),shift,hour:(hour-shift+24)%24};
  }
  window.vosPeriodo={brasilia,period,hourMs,stamp,label,dateLabel,shiftKey,keyOf,decode,sum,groupBy};
})();
