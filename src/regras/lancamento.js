// VOS · Acrescenta uma ocorrência a um plano de gravação e mostra como a hora ficaria.
// Mexe só na cópia recebida (o "plano"); quem grava é vosAssistant.commit.
// Usa os mesmos cálculos da tela: soma ao que já existe e preserva o que foi digitado ou veio do Excel.
(()=>{
  'use strict';
  const Per=window.vosPeriodo,Val=window.vosValores,Oco=window.vosOcorrencias;
  const countOf={HCT:'HCM',HLT:'HLL',GBM:'GBM'};
  // A linha da hora com o que está no plano, ainda sem gravar.
  function row(data,key,equipment=''){
    const {id,gang}=Per.decode(key),text=data.texts[key]||'',total=Oco.summarizeOccurrences(text);
    const context={id,gang,equipment:Val.equipmentFor({id,gang,equipment},key)},saved=data.bases[key];
    const automatic=Val.calculateValues(context,text,total,key,true,saved),values={};
    for(const field of [...Val.counts,...Val.timeFields]){
      const planned=data.values[key]?.[field],live=Val.overrides[key]?.[field];
      const value=planned===live?Val.rowValue(field,key,automatic):planned??automatic[field];
      if(value!=null&&value!=='')values[field]=String(value);
    }
    const basis=saved||{equipment:context.equipment,rates:Val.rates};
    return {...Val.snapshot(context,key,text,total,true,{values,basis:{...basis,equipment:context.equipment}}),shown:values,text,total};
  }
  // Tempo que a frase teria sozinha, pela configuração guardada na hora.
  function minutesFor(data,key,line,code,equipment=''){
    const {id,gang}=Per.decode(key),context={id,gang,equipment:Val.equipmentFor({id,gang,equipment},key)};
    const auto=Val.calculateValues(context,line,Oco.summarizeOccurrences(line),key,true,data.bases[key]);
    return Val.timeFields.has(code)&&auto[code]?Val.timeMinutes(auto[code]):null;
  }
  // described: a frase nova explica o que o Excel já trazia; não é movimento a mais.
  function describe(data,key,before,after,fields){
    const base=data.bases[key];if(!base?.importStart)return;
    const old=Val.units(before.text,before.total),now=Val.units(after.text,after.total),described={...base.described};
    for(const field of fields){
      const extra=(now[field]||0)-Math.max((Val.startUnits(base.importStart)[field]||0)+(base.described?.[field]||0),old[field]||0);
      if(Val.isSource(key,field)&&extra>0)described[field]=(described[field]||0)+extra;
    }
    if(described.CMO>0)described.casaria=Math.max(0,after.total.casaria-(Val.startUnits(base.importStart).casaria||0));
    if(Object.keys(described).length)data.bases[key]={...base,described};
  }
  // occ: {code, line, minutes, same}. same = o tempo já estava na hora e só faltava a frase.
  function add(data,key,occ,{equipment='',group=t=>t}={}){
    const {code,line,same}=occ,before=row(data,key,equipment),count=countOf[code];
    if(before.invalid.includes(code))throw Error('Corrija antes o tempo de '+code+' na tabela.');
    data.bases[key]??={equipment:before.equipment,rates:{...Val.rates}};
    data.texts[key]=group([before.text.trimEnd(),line].filter(Boolean).join('\n'));
    const cells=data.values[key]={...data.values[key]},put=(field,value,text)=>{
      if((row(data,key,equipment).shown[field]??'')!==value)cells[field]=text??value;
    };
    if(same)describe(data,key,before,row(data,key,equipment),[code,count].filter(Boolean));
    if(count){
      const units=Val.units(line,Oco.summarizeOccurrences(line))[count]||0,old=Number(before.shown[count])||0;
      if(!same||old)put(count,String(same?old:old+units));
    }
    if(Val.timeFields.has(code)){
      const old=before.minutes[code]||0,target=same?old:old+(occ.minutes??0);
      if(!same&&occ.minutes==null)throw Error('Informe o tempo de '+code+'.');
      if(target>60)throw Error(code+' passaria de 60 min nesta hora ('+Val.format(old)+' já lançado). Confira o tempo.');
      put(code,Val.format(target));
    }
    if(!Object.keys(cells).length)delete data.values[key];
    return row(data,key,equipment);
  }
  window.vosLancamento={row,minutesFor,add,countOf};
})();
