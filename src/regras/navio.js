// VOS · Regras do navio inteiro: períodos requisitados e o que falta.
(() => {
  'use strict';
  const A=window.vosPeriodo,H=window.vosTernos,{clock}=window.vosComum;
  const hour=A.hourMs,block=6*hour,noName='NAVIO SEM NOME';
  const key=r=>r.gang+'/'+r.date+'/'+r.shift;
  const start=r=>A.stamp({...r,hour:0});
  function requested(r,filled,ship){
    return ship?.vos?.requests?.[key(r)]??filled;
  }
  function shifts(ship,entries,gang){
    const all=new Set(entries.filter(p=>!gang||p.gang===gang).map(key));
    for(const [k,v] of Object.entries(ship?.vos?.requests||{})){
      if(v&&(!gang||k.startsWith(gang+'/')))all.add(k);
    }
    return all.size;
  }
  function slots(ship,gang){
    const list=[];
    for(const k of Object.keys(ship?.vos?.requests||{})){
      const [g,date,s]=k.split('/');
      if(+g===gang)list.push(start({date,shift:+s}));
    }
    return list.filter(Number.isFinite);
  }
  // Last Move que o VOS copiou do N4, sem ninguém digitar.
  const copied=vos=>!!vos?.C15&&vos.auto?.C15?.source==='N4'&&vos.auto.C15.value===vos.C15;
  // O Last Move que vale: a cópia do N4 só entra depois que o navio encerra.
  const lastMove=(ship,records)=>copied(ship.vos)&&!ended(ship,records)?'':ship.vos?.C15||'';
  // Navio encerrado: LAST CNTR em todos os ternos que trabalharam, desatracação, envio para conferência
  // ou Last Move informado. O Last Move que o VOS copia do N4 é só o último movimento até agora: não encerra.
  function ended(ship,records){
    const vos=ship.vos||{};
    if(vos.C17||ship.review)return true;
    const gangs=new Map();
    for(const p of records)if(p.row.values.LOAD||p.row.values.DISCH||p.mph.load2||p.mph.disch2){
      if(!gangs.has(p.gang))gangs.set(p.gang,[]);gangs.get(p.gang).push(p);
    }
    if(gangs.size&&[...gangs.values()].every(list=>H.times(list[0],{last:list.at(-1).mph.last}).last))return true;
    if(!vos.C15||copied(vos))return false;
    const latest=Math.max(...[1,2,3,4,5].map(gang=>H.n4Times({id:ship.id,gang})?.last??-Infinity));
    return !Number.isFinite(latest)||String(vos.C15).slice(0,16)!==new Date(latest).toISOString().slice(0,16);
  }
  const boxes=r=>['LOAD','DISCH'].some(k=>r.row.values[k]>0)||r.mph?.load2>0||r.mph?.disch2>0;
  // Antes do 1º contêiner do terno a planilha só aceita REMARKS. A hora digitada aqui só com frase vai sem guindaste.
  function onlyRemarks(r,rows){
    if(window.vosValores.importStartOf(r.key)||r.row.totalMinutes||Object.values(r.row.values).some(n=>n>0)||r.mph?.change||boxes(r))return false;
    const first=rows.find(x=>x.gang===r.gang&&boxes(x));
    return !!first&&r.time<first.time;
  }
  // Pendências que se resolvem no resumo do navio, não na linha da hora.
  const summaryRules=['ship-times','ship-data','ship-total','ship-moves'];
  // O que as regras por hora (analysis.js) não enxergam. Alimenta a lista única de Conferir VOS.
  // own: [registro, regra, nível, mensagem]; vessel: dados do navio que faltam ou não batem.
  function review(ship,records,origin=ship.vos?.start??(records.length?start(records[0]):0)){
    const own=[],vessel=[],vos=ship.vos||{},groups=new Map();
    const entries=records.filter(p=>requested(p,true,ship)).map(p=>({...p,adjust:H.adjust(p.key)}));
    const fields={name:'Vessel Name',line:'Line Operator',voyage:'Voyage',service:'Service',berth:'Pier',side:'Berthing Side',loa:'LOA'};
    const gaps=Object.entries(fields).filter(([k])=>!(ship[k]||vos[k])).map(([,v])=>v);
    // Com o navio ainda operando, saída em branco e previsto maior que o feito são o normal.
    const over=ended(ship,records);
    // Depois do encerramento a planilha marca estes como erro: saem das observações e entram na lista.
    const owed=(rule,text)=>{if(over&&records.length)own.push([records.at(-1),rule,'error',text]);else vessel.push(text);};
    if(gaps.length)owed('ship-data','Dados do navio em branco · '+gaps.join(', '));
    const times=['Pilot (pier)','Berthed','First Move','Last Move','Pilot (bar)','Unberthed'].filter((_,i)=>!vos['C'+(12+i)]&&(over||i<3));
    if(times.length)vessel.push('Horários do navio em branco · '+times.join(', '));
    const order=[vos.C13,vos.C14,vos.C15,vos.C17].filter(Boolean);
    if(records.length&&order.some((t,i)=>i&&order[i-1]>t))
      own.push([records.at(-1),'ship-times','error','Confira a ordem de Berthed, First Move, Last Move e Unberthed.']);
    if(records.length&&ship.name===noName)own.push([records[0],'ship-name','error','A planilha veio sem o nome do navio.']);
    if(records.length&&vos.guess&&vos.guess.start===vos.start)
      own.push([records[0],'start-guess','error','A planilha veio sem data. O 1º período ficou em '+A.dateLabel(vos.start)+' · '+A.label(vos.start).slice(0,2)+'h.']);
    const volume=window.vosProdutividade.gross(entries).volume;
    for(const k of ['LOAD','DISCH','HCM']){
      const expected=ship.predicted?.[k];
      if(expected!=null&&(over?expected!==volume[k]:volume[k]>expected))owed('ship-total',k+' · '+volume[k]+' registrados · '+expected+' previstos');
    }
    for(const p of records){
      if(requested(p,true,ship)){
        if(!groups.has(key(p)))groups.set(key(p),new Set());
        groups.get(key(p)).add(p.hour);
      }
      if(p.mph.change&&(!Number.isFinite(p.mph.changeMinute)||p.mph.change==='TROCA'&&(!p.mph.second||p.mph.second===p.row.equipment)))
        own.push([p,'change','error','Troca de guindaste sem horário ou sem o 2º guindaste.']);
      // 2º guindaste da TROCA que outro terno usa na mesma hora, sem a saída dele lançada.
      const twin=p.mph.second&&records.find(q=>q.time===p.time&&q.gang!==p.gang&&q.row.equipment===p.mph.second&&!q.mph.change);
      if(twin)own.push([p,'crane-share','warn',p.mph.second+' aparece em '+p.gang+'° terno e '+twin.gang+'° terno na mesma hora. Confira a troca.']);
      if(p.time<origin||p.time>=origin+16*block)
        own.push([p,'outside-vos','error','Hora fora dos 16 períodos do Excel. Ela não vai para a planilha.']);
    }
    for(const [k,v] of Object.entries(vos.requests||{}))if(v&&!groups.has(k))groups.set(k,new Set());
    // Terno que saiu, ou que acabou enquanto o navio seguiu com outro, não deve mais horas.
    const done=(gang,time,end)=>{
      const mine=records.filter(p=>p.gang===gang),before=mine.filter(p=>p.time<time),next=mine.find(p=>p.time>time);
      if(!before.length)return false;
      if(next?.mph.change==='ENTROU'||before.at(-1).mph.change==='SAIU'&&!(next?.time<end))return true;
      return !next&&records.some(p=>p.gang!==gang&&p.time>time);
    };
    for(const [k,hours] of groups){
      const [g,date,shift]=k.split('/'),slot={gang:+g,date,shift:+shift,hour:0};
      const missing=Array.from({length:6},(_,i)=>i).filter(i=>!hours.has(i)&&!(hours.size&&done(+g,start(slot)+i*hour,start(slot)+6*hour)));
      if(missing.length)own.push([{...slot,hour:missing[0],time:start(slot)+missing[0]*hour},'blank','warn',
        'Período REQUESTED com hora em branco · '+missing.map(i=>A.label(start(slot)+i*hour)).join(', ')]);
    }
    const firsts=[],lasts=[];
    for(const gang of new Set([...groups.keys()].map(k=>+k.split('/')[0]))){
      const list=entries.filter(p=>p.gang===gang),containers=list.filter(p=>p.row.values.LOAD||p.row.values.DISCH);
      const a=containers[0],b=containers.at(-1);
      if(!a)continue;
      const at=t=>clock(t)+(new Date(t).toISOString().slice(0,10)===a.date?'':' de '+A.dateLabel(t).slice(0,5));
      const {first,last}=H.times(list[0],{first:list[0].mph.first,last:list.at(-1).mph.last});
      if(!first)own.push([a,'cntr','warn','Falta o FIRST CNTR do '+gang+'º terno.']);
      else if(first<a.time||first>=a.time+hour)own.push([a,'cntr','error','FIRST CNTR do '+gang+'º terno está às '+at(first)+', mas o primeiro contêiner foi lançado em '+A.label(a.time)+'.']);
      firsts.push(first);lasts.push(last);
      // LAST CNTR é opcional até o navio encerrar.
      if(!last&&over)own.push([b,'cntr','error','Falta o LAST CNTR do '+gang+'º terno.']);
      if(last&&(last<=b.time||last>b.time+hour))own.push([b,'cntr','error','LAST CNTR do '+gang+'º terno está às '+at(last)+', mas o último contêiner foi lançado em '+A.label(b.time)+'.']);
    }
    // First Move é o FIRST CNTR mais cedo dos ternos; Last Move, o LAST CNTR mais tarde. Terno sem horário já é cobrado acima.
    const apart=(label,value,list,pick)=>{
      const typed=Date.parse(String(value||'').slice(0,16)+'Z');
      if(!Number.isFinite(typed)||!list.length||!list.every(Number.isFinite))return;
      const t=pick(...list),when=x=>A.dateLabel(x).slice(0,5)+' '+clock(x);
      if(Math.abs(t-typed)>60000)own.push([records.at(-1),'ship-moves','warn',label+' está em '+when(typed)+', mas nos ternos é '+when(t)+'.']);
    };
    apart('First Move',vos.C14,firsts,Math.min);
    if(over)apart('Last Move',lastMove(ship,records),lasts,Math.max);
    return {own,vessel};
  }
  window.vosNavio={noName,key,start,requested,shifts,slots,ended,lastMove,review,onlyRemarks,summaryRules};
})();
