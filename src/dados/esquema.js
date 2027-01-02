// VOS · Formato dos dados gravados: versão, migrações e conferência de cada registro.
// Só funções puras: recebe e devolve cópias, nunca grava. Quem grava é o safety.js.
(()=>{
  'use strict';
  const VERSION=1;
  // Migrações: a de número N leva os dados da versão N para a N+1. Recebe {chave: texto} e
  // devolve outro objeto. Ao mudar o formato: some 1 em VERSION e escreva a função aqui.
  /** @type {Record<number,(data:Record<string,string>)=>Record<string,string>>} */
  const steps={};
  const isMap=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const mapOf=ok=>v=>isMap(v)&&Object.values(v).every(ok);
  const fleetOk=v=>isMap(v)&&Array.isArray(v.ships)&&v.ships.every(isMap)&&(v.archive===undefined||Array.isArray(v.archive));
  // Só o que quebraria a leitura. Campo desconhecido passa: pode ser de outra versão.
  const shapes={
    'vos-auto-ships-v1':fleetOk,
    'vos-valores-excel-v1':mapOf(isMap),
    'vos-hourly-phrases-v1':mapOf(v=>typeof v==='string'),
    'vos-calculation-basis-v1':isMap,
    'vos-equipment-timeline-v1':isMap,
    'vos-n4-moves-v1':isMap,
    'vos-analysis-v1':isMap,
    'vos-notas-v1':isMap,
    'vos-tampas-v1':isMap,
    'vos-tampas-navios-v1':isMap
  };
  // null = registro bom; texto = o que há de errado.
  function problem(key,text){
    const t=String(text).trim(),shape=Object.hasOwn(shapes,key)&&shapes[key];
    if(!shape&&!/^[[{]/.test(t))return null;
    let value;
    try{value=JSON.parse(t);}catch{return 'conteúdo ilegível';}
    return !shape||shape(value)?null:'formato inesperado';
  }
  const damaged=data=>Object.entries(data).filter(([k,v])=>problem(k,v)).map(([k])=>k);
  // Navios abertos com o mesmo código dividiriam os lançamentos.
  function duplicates(data){
    try{
      const f=JSON.parse(data['vos-auto-ships-v1']),seen=new Set(),twice=new Set();
      for(const s of [...f.ships.slice(0,f.count),...(f.archive||[])])if(s.id){if(seen.has(s.id))twice.add(s.name||s.id);seen.add(s.id);}
      return [...twice];
    }catch{return [];}
  }
  function migrate(data,from=1,to=VERSION,list=steps){
    if(!Number.isInteger(from)||from<1)throw Error('Versão dos dados não reconhecida.');
    if(from>to)throw Error('Estes dados são de uma versão mais nova do VOS. Atualize a página antes de abrir.');
    let next={...data};
    for(let v=from;v<to;v++){
      if(!list[v])throw Error('Falta a migração da versão '+v+'.');
      next=list[v]({...next});
    }
    return next;
  }
  window.vosEsquema={VERSION,problem,damaged,duplicates,migrate};
})();
