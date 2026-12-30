// VOS · Texto com as paradas de um período: as 6 horas em ordem, com guindaste, tempo e observação. Só lê.
(()=>{
  'use strict';
  const Per=window.vosPeriodo,Val=window.vosValores,Oco=window.vosOcorrencias,Est=window.vosEstado;
  const {clock,equipment,read}=window.vosComum,minute=60000;
  // Planilhas trazem várias frases na mesma linha, e a tampa às vezes escrita como HCM (a quantidade).
  const names=[...Val.timeFields,'HCM','HLL'],timeOf={HCM:'HCT',HLL:'HLT'};
  const next=new RegExp('\\s+(?=(?:'+names.join('|')+')\\s*:)','i');
  // Uma hora: as frases na ordem em que estão, e no fim as siglas que só têm tempo.
  function hourLines(row,text,intervals,time){
    const seen=new Set(),out=[];
    const spans=code=>intervals.filter(i=>i.code===code).map(i=>clock(time+i.start*minute)+' às '+clock(time+i.end*minute)).join(' e ');
    const head=code=>{
      if(seen.has(code))return code;
      seen.add(code);
      return code+' ('+[row.minutes[code]>0?Val.format(row.minutes[code]):'sem tempo',spans(code)].filter(Boolean).join(', ')+')';
    };
    for(const raw of text.split('\n').flatMap(l=>l.split(next))){
      const line=raw.trim(),m=/^([a-z]{2,4})\s*:\s*(.*)$/i.exec(line),name=m?.[1].toUpperCase(),code=timeOf[name]||name;
      if(line)out.push(m&&Val.timeFields.has(code)?head(code)+': '+(m[2]||'sem observação'):line);
    }
    for(const [code,n] of Object.entries(row.minutes))if(n>0&&!seen.has(code)&&Val.timeFields.has(code))out.push(head(code)+': sem observação');
    return out;
  }
  function text(ctx,{date,shift}){
    const texts=Est.texts(),extra=read('vos-analysis-v1')[ctx.id]?.extra||{},parts=[];
    for(let hour=0;hour<6;hour++){
      const slot={id:ctx.id,gang:ctx.gang,date,shift,hour},key=Per.keyOf(slot),time=Per.stamp(slot),own=texts[key]||'';
      const row=Val.snapshot(ctx,key,own,Oco.summarizeOccurrences(own),true);
      const lines=hourLines(row,own,extra[key]?.intervals||[],time);
      if(!lines.length)continue;
      const {change,changeMinute:at,second}=Val.mphData(key)||{},crane=equipment(row.equipment);
      const swap=change?change+(Number.isFinite(at)?' às '+clock(time+at*minute):''):'';
      parts.push([Per.label(time),crane+(change==='TROCA'&&second?' → '+equipment(second):''),swap].filter(Boolean).join(' · ')+'\n'+lines.join('\n'));
    }
    if(!parts.length)return '';
    const start=Per.stamp({date,shift,hour:0});
    return [ctx.gang+'º TERNO · '+date.split('-').reverse().join('/')+' · '+clock(start)+' às '+clock(start+6*60*minute),...parts].join('\n\n');
  }
  window.vosParadas={text};
})();
