// VOS · Quadro das metas: cada terno e período abaixo da meta, com o gross, os minutos que faltam
// sem explicação e onde preencher: o intervalo do N4 ou, sem N4, a hora. Só lê.
(()=>{
  'use strict';
  const Per=window.vosPeriodo,Ter=window.vosTernos;
  const {toGoal,justification,gross}=window.vosProdutividade;
  const {el,btn,clock,equipment}=window.vosComum;
  const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
  const pad=h=>String(h%24).padStart(2,'0');
  const periodOf=r=>JSON.stringify([r.date,r.shift,r.gang]);
  const speed=p=>p&&p.minutes>0?p.moves*60/p.minutes:null;
  let kept={id:'',rows:[]};
  // As mesmas horas que entram no gross do navio, guardadas a cada conta (mph.js).
  const keep=(id,rows)=>{kept={id,rows};};

  // Gross de cada período tocado, antes e depois de trocar algumas horas. changed: [{key,row}].
  function compare(id,changed){
    if(kept.id!==id)return [];
    const swap=new Map(changed.map(c=>[c.key,c.row])),out=[];
    for(const period of new Set(changed.map(c=>periodOf(Per.decode(c.key))))){
      const rows=kept.rows.filter(r=>periodOf(r)===period),here=changed.filter(c=>periodOf(Per.decode(c.key))===period);
      const next=rows.map(r=>swap.has(r.key)?{...r,row:swap.get(r.key)}:r);
      for(const c of here)if(!rows.some(r=>r.key===c.key))next.push({...Per.decode(c.key),key:c.key,row:c.row,adjust:Ter.adjust(c.key)});
      const a=gross(rows).periods.get(period),b=gross(next).periods.get(period),after=speed(b);
      if(after==null)continue;
      const [,shift]=JSON.parse(period);
      out.push({name:pad(shift)+'×'+pad(shift+6),before:speed(a),after,target:b.target});
    }
    return out;
  }

  // Horas do período com minutos sem explicação, da que mais falta para a que menos falta.
  function hoursOf(period){
    return kept.rows.filter(r=>periodOf(r)===period).map(r=>{
      const p=gross([r]).periods.get(period),j=p&&justification(p);
      return {r:{...Per.decode(r.key),key:r.key},p,lack:j?.missingMinutes||0};
    }).filter(h=>h.lack>0).sort((a,b)=>b.lack-a.lack||a.r.hour-b.r.hour);
  }
  const title=key=>{
    const [date,shift,gang]=JSON.parse(key),name=el('span','','meta-nome');
    const cranes=[...new Set(kept.rows.filter(r=>periodOf(r)===key).map(r=>equipment(r.row.equipment)))];
    name.append(el('b',gang+'º terno · '+pad(shift)+'×'+pad(shift+6)),el('small',date.slice(5).split('-').reverse().join('/')+' · '+cranes.join(', ')));
    return name;
  };
  const rateOf=p=>{const n=el('span','','meta-gross');n.append(el('b',fmt.format(speed(p))),el('small','meta '+fmt.format(p.target)));return n;};
  function spot(strong,when,small,go){
    const b=btn('',go,'meta-vao'),mid=el('span','','meta-quando');
    mid.append(el('b',when),el('small',small));b.append(el('strong',strong),mid);b.title='Preencher';
    return b;
  }

  // openGap: intervalo do N4. openHour: hora da tabela, quando não há intervalo medido.
  function board(ship,periods,{openGap,openHour,opened=''}){
    const low=[...periods].filter(([,p])=>p.minutes>0&&toGoal(p)>0).map(([key,p])=>({key,p,lack:toGoal(p),j:justification(p)}));
    const open=low.filter(x=>x.j.missingMinutes>0).sort((a,b)=>b.j.missingMinutes-a.j.missingMinutes||a.key.localeCompare(b.key));
    const done=low.filter(x=>!x.j.missingMinutes).sort((a,b)=>a.key.localeCompare(b.key));
    const box=el('section','','meta-quadro'),waiting=window.vosMovimentos?.pending(ship)||[];
    box.append(el('b',open.length?'O que falta preencher':low.length?'Nada para preencher':'Todos os períodos na meta','meta-titulo'));
    if(!open.some(x=>x.key===opened))opened=open[0]?.key||'';
    for(const {key,p,lack,j} of open){
      const gang=JSON.parse(key)[2],row=el('details','','meta-periodo'),line=el('summary');
      row.dataset.periodo=key;row.open=key===opened;row.style.setProperty('--crew','var(--terno-'+gang+')');
      line.append(title(key),rateOf(p),el('span','Faltam '+j.missingMinutes+' min','meta-conta'));
      const bar=el('div','','meta-barra'),fill=el('i');fill.style.width=Math.min(100,j.stopped/lack*100)+'%';bar.append(fill);bar.setAttribute('aria-hidden','true');
      const stops=Object.entries(p.stops).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).map(([k,n])=>k+' '+n).join(', ');
      row.append(line,bar,...(stops?[el('p','Já lançado: '+stops)]:[]));
      const gaps=waiting.filter(g=>g.period===key).sort((a,b)=>b.view.rest-a.view.rest||a.a-b.a);
      for(const g of gaps)row.append(spot(g.view.rest+' min',clock(g.a)+' → '+clock(g.b),g.route,()=>openGap(g,key)));
      if(!gaps.length)for(const h of hoursOf(key))
        row.append(spot(h.lack+' min',Per.label(Per.stamp(h.r)),fmt.format(h.p.moves)+' mov.'+(Math.round(h.p.minutes)<60?' em '+Math.round(h.p.minutes)+' min':''),()=>openHour(h.r)));
      const sum=gaps.reduce((n,g)=>n+g.view.rest,0);
      if(gaps.length&&sum<j.missingMinutes)row.append(el('p',(j.missingMinutes-sum)+' min sem parada no N4'));
      box.append(row);
    }
    if(done.length){
      const more=el('details','','meta-prontos');more.append(el('summary','Já justificados · '+done.length));
      for(const {key,p} of done){const line=el('div','','meta-pronto');line.style.setProperty('--crew','var(--terno-'+JSON.parse(key)[2]+')');line.append(title(key),rateOf(p));more.append(line);}
      box.append(more);
    }
    return box;
  }
  window.vosMetas={keep,compare,board,periodOf};
})();
