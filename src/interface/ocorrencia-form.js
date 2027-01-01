// VOS · Campos para montar uma ocorrência dentro da janela de movimentações da hora.
// Devolve o que a pessoa informou; não grava nada. A frase sai do mesmo modelo dos botões do VOS.
(()=>{
  'use strict';
  const Per=window.vosPeriodo,Val=window.vosValores,Fro=window.vosFrota,Lan=window.vosLancamento,Nav=window.vosNavio,Reg=window.vosRegistros;
  const P=window.vosAssistant,R=window.vosRecords;
  if(!P||!R)return;
  const {el,btn,clock,equipment,plural}=window.vosComum;
  const minute=60000,day=1440*minute;
  let serial=0;
  const titles={HCT:'Tampas',CMO:'Translado',HSC:'Passagem de serviço',WCH:'Remoção',HLT:'Excesso',GBM:'Gearbox',CBR:'Quebra do guindaste',
    WCY:'Congestionamento',WCB:'Quebra no pátio',SFT:'Segurança',WTH:'Clima',JDL:'Navio / tripulação',UNS:'Falha dos TPAs',WR:'Reefer',OTH:'Outros'};
  const order=['HCT','CMO','WCH','HSC','HLT','GBM',...P.stops];

  function field(label,node,cls=''){
    const box=el('div','','mov-campo'+(cls?' '+cls:'')),name=el('label',label);
    const input=node.matches('input,textarea')?node:node.querySelector('input,textarea');
    input.id='mov-c'+(++serial);name.htmlFor=input.id;box.append(name,node);return box;
  }
  function choice(label,options,value,change){
    const box=el('fieldset','','mov-opcoes'),name='mov-o'+(++serial);box.append(el('legend',label));
    for(const [v,text] of options){
      const l=el('label'),i=el('input');i.type='radio';i.name=name;i.value=v;i.checked=v===value;i.onchange=change;l.append(i,el('span',text));box.append(l);
    }
    return {box,get value(){return box.querySelector('input:checked')?.value||'';}};
  }
  function digits(value='',max=3){
    const i=el('input');i.type='text';i.inputMode='numeric';i.autocomplete='off';i.maxLength=max;i.value=value;
    i.addEventListener('input',()=>{const clean=i.value.replace(/\D/g,'');if(clean!==i.value)i.value=clean;});
    i.addEventListener('focus',()=>i.select());
    return i;
  }
  function counter(value='',change){
    const box=el('div','','mov-contador'),i=digits(value,2);
    const step=(text,name,by)=>{const b=btn(text,()=>{i.value=String(Math.max(1,(Number(i.value)||0)+by));change();});b.setAttribute('aria-label',name);return b;};
    box.append(step('−','Diminuir',-1),i,step('+','Aumentar',1));
    return {box,input:i};
  }

  // code: sigla escolhida. v: valores sugeridos. free: primeiro trecho do intervalo ainda sem horário.
  // gap.manual: parada sem intervalo do N4. kept: horário e ternos já escolhidos ao trocar de sigla.
  // brief: passo de uma sequência. O movimento e a bay já estão no título; sobra o que só a pessoa sabe.
  function create({ship,gap,code,v={},key,keys,bays,free,kept,brief=false}){
    const form={node:null,read,move(k){target=k;},changed(){}},change=()=>form.changed();
    const node=el('div','','mov-form'),timed=P.stops.includes(code),values={};let target=key,own='',same=null;
    const row=(...items)=>{const box=el('div','','mov-campos');box.append(...items);node.append(box);return box;};
    const update=()=>{sync();change();};
    const ask=(name,label,options,value)=>{const c=choice(label,options,value,update);values[name]=()=>c.value;node.append(c.box);return c;};
    const list=el('datalist');list.id='mov-bays'+(++serial);for(const b of bays)list.append(new Option(b));
    const bay=(name,label,value='')=>{const i=digits(value);i.setAttribute('list',list.id);values[name]=()=>i.value;return field(label,i);};
    const count=(name,label,value='')=>{const c=counter(value,update);values[name]=()=>c.input.value;return field(label,c.box);};
    const slot=k=>Per.stamp(Per.decode(k)),crane=()=>Lan.row(live(target),target,shipCrane()).equipment;
    const shipCrane=()=>ship.equipment?.[gap.gang-1]||'';
    const live=k=>({texts:window.vosEstado.texts(),values:Val.overrides,bases:Val.bases,key:k});
    const time=digits('',3),note=el('small','','mov-conta');let timeBox,sync=()=>{};

    if(!timed&&!brief&&keys.length>1){
      const c=choice('Lançar em',keys.map(k=>[k,Per.label(slot(k))]),key,()=>{target=c.value;update();});c.box.classList.add('mov-hora');node.append(c.box);
    }
    if(code==='HCT'){
      if(brief){values.action=()=>v.action;values.bay=()=>v.bay;}
      else ask('action','Movimento',[['Abertura','Abertura'],['Fechamento','Fechamento']],v.action);
      const known=Lan.row(live(key),key,shipCrane());
      row(count('count','Tampas',v.count||(known.missingPhrases.includes('HCT')?known.shown.HCM:'')||''),...brief?[]:[bay('bay','Bay',v.bay??(gap.next.bay||''))],timeBox=field('Tempo (min)',time));
    }
    if(code==='CMO'){
      // A referência é a do navio desta ocorrência, não a do que está em Lançamentos.
      const known=Number(localStorage.getItem('vos-casaria-v1:'+ship.id)),pass=!!known&&v.from&&v.to&&(+v.from<=known)!==(+v.to<=known);
      if(brief){values.from=()=>v.from;values.to=()=>v.to;row(timeBox=field('Tempo (min)',time));}
      else row(bay('from','Da bay',v.from??gap.prev.bay),bay('to','Para a bay',v.to??(gap.next.bay!==gap.prev.bay?gap.next.bay:'')),timeBox=field('Tempo (min)',time));
      if(/^STS/.test(crane()))ask('casaria','Passou pela casaria?',[['Não','Não'],['Sim','Sim']],pass?'Sim':known?'Não':'');
      else values.casaria=()=>'Não';
    }
    if(code==='HSC'){
      values.dds=()=>'Sim';
      const c=ask('unlash','Teve despeação de carga?',[['Sim','Sim'],['Não','Não']],''),where=bay('bay','Bay da despeação',gap.next.bay||'');
      row(where,timeBox=field('Tempo (min)',time));sync=()=>{where.hidden=c.value!=='Sim';};
    }
    if(code==='WCH'){
      const yard=el('input');yard.type='text';yard.autocomplete='off';yard.maxLength=20;yard.placeholder='Ex.: PB18';values.yard=()=>yard.value.trim().toUpperCase();
      row(field('Praça',yard),timeBox=field('Tempo (min)',time));
      row(count('removed','Remoções'),count('loaded','Und. a pegar'));
    }
    if(code==='HLT'){
      ask('excess','Movimento',[['Carga','Carga'],['Descarga','Descarga']],gap.next.code==='DISCH'?'Descarga':'Carga');
      row(count('hltQty','Contêineres'),bay('hltBay','Bay',gap.next.bay||''),timeBox=field('Tempo (min)',time));
    }
    if(code==='GBM'){
      const way=ask('gbmAction','Movimento',[['Desceu','Desceu'],['Embarcou','Embarcou']],'');
      const full=ask('gbmComplete','A gearbox está completa?',[['Sim','Sim'],['Não','Não']],'');
      const where=bay('gbmBay','De qual bay',gap.next.bay||''),missing=count('gbmMissing','Faltam');
      row(count('gbmQuantity','Gearboxes'),where,missing);
      sync=()=>{where.hidden=way.value!=='Desceu';missing.hidden=full.value!=='Não';};
    }
    let begin,finish,phrase,gangs=[],swap=null;
    if(timed){
      begin=el('input');finish=el('input');begin.type=finish.type='time';begin.value=kept?.from||clock(free.a);finish.value=kept?.to||(free.b?clock(free.b):'');
      row(field('Início',begin),field('Fim',finish));
      phrase=el('textarea');phrase.rows=2;phrase.maxLength=1500;// JDL e SFT descontam das horas: o motivo é de quem viu, sem frase pronta.
      const own=code==='JDL'||code==='SFT';
      if(own)phrase.placeholder='Escreva o que aconteceu';else phrase.value=R.phraseFor(code).replace(/^[^:]+:\s*/,'');
      if(kept?.text)phrase.value=kept.text;
      node.append(field(own?'O que aconteceu? Vai para o VOS':'Frase para o VOS',phrase));
      const examples=el('div','','mov-frases');node.append(examples);
      if(!own)window.vosLearning?.(code).then(({phrases})=>{
        if(!node.isConnected||!phrases.length)return;
        examples.append(el('small','Usadas pela equipe'));
        for(const g of phrases.slice(0,3)){const text=g.line.replace(/^[^:]+:\s*/,'');examples.append(btn(text,()=>{phrase.value=text;change();}));}
      }).catch(()=>{});
      if(ship.gangs>1){
        const box=el('fieldset','','mov-opcoes mov-ternos');box.append(el('legend','Ternos parados'));
        for(let g=1;g<=ship.gangs;g++){const l=el('label'),i=el('input');i.type='checkbox';i.value=String(g);i.checked=kept?.chosen?kept.chosen.includes(g):g===gap.gang;i.onchange=change;gangs.push(i);l.append(i,el('span',g+'º'));box.append(l);}
        if(gap.manual)box.append(btn('Ternos em uso',()=>{for(const i of gangs)i.checked=inUse(+i.value);change();},'mov-link'));
        node.append(box);
      }
      if(gap.manual){
        const box=el('label','','mov-mesmo');swap=el('input');swap.type='checkbox';swap.onchange=change;box.hidden=true;
        box.append(swap,'Substituir o '+code+' que já está nessas horas');node.append(box);
      }
    }
    const already=el('label','','mov-mesmo');same=el('input');same.type='checkbox';same.checked=true;same.onchange=update;already.append(same,el('span'));already.hidden=true;
    if(!timed)node.append(already);
    if(timeBox)node.append(note);
    node.append(list);
    time.addEventListener('input',()=>{own=time.value;});
    node.addEventListener('input',update);

    // Um dia tem 24 h: o horário digitado vale para o dia em que ele cai mais perto do intervalo.
    function near(text){
      const base=Date.parse(new Date(gap.a).toISOString().slice(0,10)+'T'+text+'Z'),middle=(gap.a+gap.b)/2;
      return [base-day,base,base+day].sort((x,y)=>Math.abs(x-middle)-Math.abs(y-middle))[0];
    }
    // Terno requisitado ou com lançamento no período da hora aberta.
    function inUse(gang){
      const at=Per.decode(key),slot={...at,gang};
      return Nav.requested(slot,!!Val.equipmentFor({equipment:ship.equipment?.[gang-1]},Per.keyOf(slot)),ship)||
        Reg.records(ship).some(r=>r.gang===gang&&r.date===at.date&&r.shift===at.shift&&Nav.requested(r,true,ship));
    }
    // Horas com esta sigla sem horário: só nelas dá para trocar em vez de somar.
    function replaceable(a,b,chosen){
      const extra=Fro.prefs(ship.id).extra||{},pattern=new RegExp('^\\s*'+code+'\\s*:','im');
      return chosen.some(g=>P.split(a,b).some(({time})=>{
        const k=Per.keyOf(Per.period(ship.id,g,time)),row=Lan.row(live(k),k,ship.equipment?.[g-1]||'');
        return (row.minutes[code]>0||pattern.test(row.text||''))&&!extra[k]?.intervals?.some(i=>i.code===code);
      }));
    }
    function read(){
      if(!gap.manual)return collect();
      const got=collect(),can=!got.error&&replaceable(got.start,got.end,got.gangs);
      swap.parentElement.hidden=!can;
      return {...got,replace:can&&swap.checked,from:begin.value,to:finish.value,chosen:gangs.length?gangs.filter(i=>i.checked).map(i=>+i.value):null};
    }
    function collect(){
      if(timed){
        const text=phrase.value.trim();
        if(!begin.value||!finish.value)return {code,error:'Informe o início e o fim da parada.'};
        const a=near(begin.value);let b=near(finish.value);
        // Parada longa que vira a noite.
        if(gap.manual&&b<a)b+=day;
        if(b<=a)return {code,error:'O fim precisa ser depois do início.'};
        if(!text)return {code,error:'Escreva a frase da parada.'};
        if((code==='JDL'||code==='SFT')&&!/\p{L}{3}/u.test(text))return {code,error:'Escreva o motivo do '+code+'.'};
        const chosen=gangs.length?gangs.filter(i=>i.checked).map(i=>+i.value):[gap.gang];
        if(!chosen.length)return {code,error:'Escolha pelo menos um terno.'};
        return {code,timed,start:a,end:b,phrase:text,line:code+': '+text,gangs:chosen,minutes:(b-a)/minute};
      }
      const got=Object.fromEntries(Object.entries(values).map(([k,f])=>[k,f()])),data=live(target),now=Lan.row(data,target,shipCrane());
      const line=R.guided(code,code==='HCT'?{...got,count:+got.count}:got)||'';
      const auto=line?Lan.minutesFor(data,target,line,code,shipCrane()):null;
      if(timeBox){if(own==='')time.value=auto==null?'':String(auto);time.placeholder=auto==null?'—':String(auto);}
      // Tempo na tabela sem frase: quase sempre é esta mesma ocorrência. A pessoa decide.
      const waiting=!timed&&now.missingPhrases.includes(code);already.hidden=!waiting;
      already.lastChild.textContent='O tempo já está na tabela ('+(now.shown[code]||'')+'). Só falta a frase.';
      const reuse=waiting&&same.checked,minutes=!timeBox?0:reuse?now.minutes[code]:time.value===''?null:Number(time.value);
      if(timeBox){
        timeBox.hidden=reuse;
        const qty={HCT:got.count,WCH:got.removed,HLT:got.hltQty}[code],each=qty>0&&auto?auto/qty:0,unit={HCT:['tampa','tampas'],WCH:['remoção','remoções'],HLT:['contêiner','contêineres']}[code];
        note.textContent=reuse?'':(equipment(now.equipment)||'Sem guindaste')+' · '+(!line?'complete os campos para calcular o tempo':auto==null?'sem tempo configurado, informe os minutos':
          own!==''&&minutes!==auto?'pela configuração seriam '+auto+' min':each?plural(+qty,...unit)+' × '+each+' min, conforme a configuração':auto+' min, conforme a configuração');
      }
      const base={code,key:target,line,minutes,same:reuse,values:got,counted:!!timeBox};
      if(!line)return {...base,error:'Complete os campos para ver como fica no VOS.'};
      if(timeBox&&!(minutes>0))return {...base,error:'Informe o tempo em minutos.'};
      return base;
    }
    sync();form.node=node;
    return form;
  }
  window.vosFormulario={create,titles,order};
})();
