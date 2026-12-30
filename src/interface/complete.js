// Digitação rápida nas Observações. A linha curta vira a frase do VOS:
//   hct a2 18 · abre 2 18 → tampas     cmo 26 → translado saindo da bay atual
//   chuva 20 · wth 14:10 14:25 → frase e tempo na tabela
// ↑↓ escolhem, Enter ou Tab usam, Esc esconde. Nada entra sem a pessoa escolher.
(()=>{
  'use strict';
  const Est=window.vosEstado,Val=window.vosValores;
  const R=window.vosRecords,E=window.vosExcel,L=window.vosLaunch,ta=document.getElementById('phrase-result');
  if(!R||!E||!ta)return;
  const {tag:el,semAcento}=window.vosComum,plain=s=>semAcento(s).toLowerCase();
  const pad=n=>String(n).padStart(2,'0');
  const TIMED=new Set(['WTH','JDL','SFT','OTH','CBR','UNS','WR','WCY','WCB']);
  const GREEN=new Set(['HLT','SFT','WTH','JDL']);
  // Palavra do dia a dia → sigla. Com "todo", a linha inteira é lida como atalho (abre 2 18).
  const WORDS=[['chuva','WTH'],['vento','WTH'],['raios','WTH'],['clima','WTH'],['tampas','HCT'],['translado','CMO'],['casaria','CMO'],
    ['passagem','HSC'],['despeacao','HSC'],['quebra','CBR'],['quebra','WCB'],['guindaste','CBR'],['remocao','WCH'],['praca','WCH'],['congestionamento','WCY'],['fila','WCY'],
    ['patio','WCB'],['seguranca','SFT'],['acidente','SFT'],['navio','JDL'],['tripulacao','JDL'],['sapata','JDL'],['tpas','UNS'],['reefer','WR'],['unplug','WR'],
    ['excesso','HLT'],['gearbox','GBM'],['outros','OTH'],
    ['abre','HCT',1],['abriu','HCT',1],['fecha','HCT',1],['fechou','HCT',1],['desceu','GBM',1],['embarcou','GBM',1]];
  const TIPS={HCT:'hct a2 18 = abriu 2 na bay 18 · f = fechou · sem a bay, usa a atual',CMO:'cmo 26 = da bay atual para a 26 · cmo 18 26 = da 18 para a 26',
    GBM:'gbm d1 18 = desceu 1 da bay 18 · e1 = embarcou 1 · falta 2 = incompleta',HLT:'hlt d2 18 = descarga de 2 na bay 18 · c = carga',
    WCH:'wch B12 3 5 = praça B12, 3 remoções para pegar 5',HSC:'hsc 18 = com despeação na bay 18'};
  const menu=el('div','phrase-complete');menu.hidden=true;menu.id='phrase-complete';menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Frases sugeridas');
  (ta.closest('.phrase-editor')||ta.parentElement).append(menu);
  ta.setAttribute('aria-controls',menu.id);ta.setAttribute('aria-autocomplete','list');
  let match=null,at=0,chosen=false,dismissed='',last=null;

  const position=()=>L?.position?.()||{open:[]};
  // Frases que a equipe já usou nesta sigla. As que têm número são de um caso só.
  function used(code){
    const count=new Map();
    for(const text of Object.values(Est.texts()))for(const raw of String(text).split('\n')){
      const m=/^\s*([a-z]{2,3})\s*:\s*(.+)$/i.exec(raw);
      if(m?.[1].toUpperCase()!==code||/\d/.test(m[2])||m[2].length>90)continue;
      const line=code+': '+m[2].trim(),id=plain(line).replace(/[\s.]+$/,''),old=count.get(id);
      count.set(id,{line,n:(old?.n||0)+1});
    }
    return [...count.values()].sort((a,b)=>b.n-a.n).map(x=>x.line);
  }
  // "20", "20 min" ou "14:10 14:25" no fim da linha.
  function duration(rest){
    let m=/^(.*?)\s*(\d{1,2}):?(\d{2})\s*(?:-|às|as|até|ate|a|\s)\s*(\d{1,2}):?(\d{2})$/i.exec(rest);
    if(m){
      const s=window.vosEstado.schedule(),hour=(s.shift+s.hour)%24,no=tip=>({text:m[1],minutes:0,tip});
      if(+m[2]>23||+m[4]>24||+m[3]>59||+m[5]>59)return no('Confira os horários.');
      // Minutos contados do começo desta hora, no dia mais perto dela.
      let a=(+m[2]-hour)*60+ +m[3];a+=a>720?-1440:a<=-720?1440:0;
      const size=((+m[4]-+m[2])*60+ +m[5]-+m[3]+1440)%1440,b=a+size;
      if(!size||size>720)return no('O fim precisa ser depois do início.');
      if(b<=0||a>=60)return no('Esse horário não passa por '+pad(hour)+'×'+pad((hour+1)%24)+'. Clique na hora em que parou.');
      if(a>=0&&b<=60)return {text:m[1],minutes:size,tip:''};
      const parts=[];
      for(let h=Math.floor(a/60);h*60<b;h++)parts.push(pad((hour+h+24)%24)+'×'+pad((hour+h+25)%24)+' '+Val.format(Math.min(b,(h+1)*60)-Math.max(a,h*60)));
      return {text:m[1],minutes:0,tip:'',span:{from:pad(+m[2])+':'+m[3],to:pad(+m[4]%24)+':'+m[5],parts}};
    }
    m=/^()(\d{1,2})$/.exec(rest)||/^(.*?)\s*\b(\d{1,2})\s*(?:min|minutos|')$/i.exec(rest);
    if(!m)return {text:rest,minutes:0,tip:''};
    return {text:m[1],minutes:+m[2]<=60?+m[2]:0,tip:+m[2]>60?'Uma hora tem no máximo 60 min.':''};
  }
  function timed(code,rest,others){
    const {text,minutes,tip,span}=duration(rest),q=plain(text.trim()),standard=R.phraseFor(code),list=[];
    const add=line=>{if(line&&!list.some(x=>plain(x)===plain(line)))list.push(line);};
    const fits=line=>plain(line.replace(/^[^:]+:\s*/,'')).includes(q);
    if(!q)add(standard);
    for(const line of used(code).filter(fits).slice(0,3))add(line);
    if(q&&standard&&fits(standard))add(standard);
    if(q&&(minutes||span)){const own=text.trim();add(code+': '+own[0].toUpperCase()+own.slice(1).replace(/\.$/,'')+'.');}
    // Passa de uma hora: cada hora recebe a sua parte, depois de conferir na janela.
    if(span){
      const time=span.parts.length>3?span.parts.length+' horas':span.parts.join(' + ');
      return {items:(list.length?list:[code+': Escrever o motivo']).map(line=>({code,line,time,span:{...span,code,text:list.length?line.replace(/^[^:]+:\s*/,''):''}})),tip:'Mostra como fica em cada hora antes de lançar.'};
    }
    // Já há outra ocorrência da sigla nesta hora: soma. Senão, o tempo é este.
    let total=minutes,time='',over='';
    if(minutes){
      const before=new RegExp('^\\s*'+code+'\\s*:','im').test(others)&&Val.timeMinutes(E.currentRow()[code]||'')||0;
      total+=before;
      if(total>60){over='Com o que já existe, '+code+' passaria de 60 min nesta hora. Confira o tempo na tabela.';total=0;}
      else time=before?Val.format(before)+' + '+Val.format(minutes)+' = '+Val.format(total):Val.format(total);
    }
    return {items:list.map(line=>({code,line,minutes:total,time})),tip:over||tip||(minutes?'':code.toLowerCase()+' 20 = já lança 20 min · '+code.toLowerCase()+' 14:10 14:25 = calcula o tempo, e divide se passar da hora')};
  }
  function hatches(rest){
    const now=position(),items=[],open=bay=>now.open.find(b=>+b.bay===+bay)?.open||0;
    const add=(line,note='')=>{if(line)items.push({code:'HCT',line,note});};
    const close=(b,note)=>add(R.guided('HCT',{action:'Fechamento',count:b.open,bay:b.bay}),note||'todas as abertas');
    if(!rest){
      for(const b of [...now.open].sort((a,b)=>(+b.bay===+now.bay)-(+a.bay===+now.bay)).slice(0,3))close(b);
      add(R.phraseFor('HCT'));return items;
    }
    const step=/\s*\b(abre|abriu|a|fecha|fechou|f)\s*(\d{1,2})?(?!\d)(?:\s*(?:bay|b)\s*(\d{1,3})|\s+(\d{1,3}))?(?=\s|$)/iy;
    const lines=[];let note='';
    for(step.lastIndex=0;step.lastIndex<rest.length;){
      const m=step.exec(rest);if(!m)return items;
      const shut=/^f/i.test(m[1]),bay=m[3]||m[4]||now.bay;
      const count=m[2]||shut&&open(bay);
      if(!bay||!count)return items;
      lines.push(R.guided('HCT',{action:shut?'Fechamento':'Abertura',count:+count,bay}));
      if(!m[3]&&!m[4])note='bay atual '+now.bay;
    }
    if(lines.every(Boolean))add(lines.join('\n'),note);
    return items;
  }
  function guided(code,rest){
    const items=[],add=(line,note='')=>{if(line)items.push({code,line,note});};
    let m;
    if(code==='HCT')return hatches(rest);
    if(!rest){add(R.phraseFor(code));return items;}
    if(code==='CMO'&&(m=/^(?:(\d{1,3})\s*(?:-|>|→|p|para|\s)\s*)?(\d{1,3})(\s*(?:c|casaria|com casaria))?$/i.exec(rest))){
      const now=position(),from=m[1]||now.bay;if(!from)return items;
      const note=m[1]?'':'saindo da bay atual '+from,line=house=>R.guided('CMO',{from,to:m[2],casaria:house?'Sim':'Não'});
      if(!now.sts)add(line(false),note);
      else if(m[3])add(line(true),note);
      else{const house=!!now.house?.(from,m[2]);add(line(house),note);add(line(!house),note);}
    }
    if(code==='HSC'&&(m=/^(\d{1,3})$/.exec(rest)))add(R.guided('HSC',{dds:'Sim',unlash:'Sim',bay:m[1]}));
    if(code==='WCH'&&(m=/^(\S+)\s+(\d{1,3})\s+(\d{1,3})$/.exec(rest)))add(R.guided('WCH',{yard:m[1].toUpperCase(),removed:m[2],loaded:m[3]}));
    if(code==='HLT'&&(m=/^(d|descarga|c|carga)\s*(\d{1,2})(?:\s+(\d{1,3}))?$/i.exec(rest))){
      const bay=m[3]||position().bay;
      add(R.guided('HLT',{excess:/^d/i.test(m[1])?'Descarga':'Carga',hltQty:m[2],hltBay:bay||''}),m[3]?'':'bay atual '+bay);
    }
    if(code==='GBM'&&(m=/^(d|desceu|e|embarcou)\s*(\d{1,2})(?:\s+(\d{1,3}))?(?:\s*falta\s*(\d{1,2}))?$/i.exec(rest))){
      const down=/^d/i.test(m[1]),bay=m[3]||down&&position().bay||'';
      add(R.guided('GBM',{gbmAction:down?'Desceu':'Embarcou',gbmQuantity:m[2],gbmBay:bay,gbmComplete:m[4]?'Não':'Sim',gbmMissing:m[4]||''}),down&&!m[3]&&bay?'bay atual '+bay:'');
    }
    return items;
  }
  const read=(code,rest,others)=>TIMED.has(code)?timed(code,rest,others):{items:guided(code,rest),tip:TIPS[code]||''};
  function find(){
    const pos=ta.selectionStart,v=ta.value;
    if(pos!==ta.selectionEnd||document.activeElement!==ta)return null;
    const start=v.lastIndexOf('\n',pos-1)+1,nl=v.indexOf('\n',pos),end=nl<0?v.length:nl;
    if(v.slice(pos,end).trim())return null;
    const typed=v.slice(start,pos),line=typed.trim(),others=v.slice(0,start)+v.slice(end+1);
    const m=/^([\p{L}]{2,})\s*(:?)\s*(.*)$/u.exec(line);
    if(!m)return null;
    const codes=R.codes(),up=m[1].toUpperCase(),exact=({HCM:'HCT',HLL:'HLT'})[up]||up,rest=m[3].trim();
    let found={items:[],tip:''};
    if(codes.includes(exact))found=read(exact,rest,others);
    else if(!m[2]){
      const word=plain(m[1]),hits=new Map();
      if(!rest&&up.length<4)for(const c of codes)if(c.startsWith(up))hits.set(c,'');
      if(word.length>2)for(const [w,c,whole] of WORDS)if(codes.includes(c)&&!hits.has(c)&&(w.startsWith(word)||word===w.replace(/s$/,'')))hits.set(c,whole&&w===word?line:rest);
      for(const [c,r] of hits){
        const one=read(c,r,others);
        found.items.push(...(hits.size>1?one.items.slice(0,1):one.items));
        found.tip=hits.size>1?'':one.tip;
      }
    }
    const items=found.items.filter(i=>i.line&&i.line!==line).slice(0,6);
    if(!items.length&&!(found.tip&&codes.includes(exact)&&!m[2]))return null;
    // Com dois-pontos a pessoa está escrevendo a frase: Enter continua pulando linha.
    return {start,end,typed,items,tip:found.tip,writing:!!m[2]};
  }
  const hide=()=>{menu.hidden=true;match=null;ta.removeAttribute('aria-activedescendant');};
  function mark(){
    [...menu.querySelectorAll('[role=option]')].forEach((n,i)=>n.setAttribute('aria-selected',String(i===at)));
    if(match?.items.length)ta.setAttribute('aria-activedescendant','phrase-option-'+at);
  }
  function update(){
    match=find();at=0;chosen=false;
    if(!match||match.start+':'+match.typed===dismissed)return hide();
    menu.replaceChildren(...match.items.map((item,i)=>{
      const row=el('div','pc-item'),code=el('b',GREEN.has(item.code)?'pc-green':item.code==='GBM'?'':'pc-red',item.code);
      row.id='phrase-option-'+i;row.setAttribute('role','option');
      row.append(code,el('span','',item.line.split('\n').map(l=>l.replace(/^[^:]+:\s*/,'')).join(' + ')));
      if(item.time||item.note)row.append(el('small',item.time?'pc-time':'',item.time||item.note));
      row.append(el('kbd','',match.writing?'Tab':'Enter'));
      row.addEventListener('pointerdown',e=>e.preventDefault());
      row.addEventListener('pointermove',()=>{if(at!==i){at=i;mark();}});
      row.addEventListener('click',()=>accept(i));
      return row;
    }));
    if(match.tip)menu.append(el('div','pc-tip',match.tip));
    menu.hidden=false;mark();
    const box=ta.getBoundingClientRect();
    menu.classList.toggle('pc-up',box.bottom+menu.offsetHeight+8>innerHeight&&box.top>menu.offsetHeight+120);
  }
  function accept(i=at){
    const item=match?.items[i];if(!item)return;
    const {start,end}=match,before=ta.value;
    if(item.span)return spread(item.span,start,end);
    hide();ta.focus({preventScroll:true});ta.setSelectionRange(start,end);
    // insertText mantém o Ctrl+Z do navegador e dispara o salvamento normal.
    if(!document.execCommand?.('insertText',false,item.line)){
      ta.setRangeText(item.line,start,end,'end');ta.dispatchEvent(new Event('input',{bubbles:true}));
    }
    hide();
    last=item.minutes?{before,undo:R.setTime(item.code,Val.format(item.minutes))}:null;
    E.flashFields(item.code);
  }
  // A linha curta sai do texto antes da prévia. Quem desiste recebe a linha de volta.
  function spread(span,start,end){
    const typed=ta.value,put=text=>{ta.value=text;ta.dispatchEvent(new Event('input',{bubbles:true}));hide();};
    put((typed.slice(0,start).replace(/\n$/,'')+typed.slice(end)).replace(/^\n/,''));
    const opened=window.vosMovimentos.stop(span,done=>{
      if(done)return;
      put(typed);dismissed=start+':'+typed.slice(start,end);ta.focus({preventScroll:true});ta.setSelectionRange(end,end);
    });
    if(!opened)put(typed);
  }
  ta.addEventListener('keydown',e=>{
    if(menu.hidden||!match||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    const n=match.items.length;
    if(e.key==='Escape'){dismissed=match.start+':'+match.typed;hide();e.preventDefault();e.stopPropagation();}
    else if(!n)return;
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      if(n<2)return;
      e.preventDefault();at=(at+(e.key==='ArrowDown'?1:n-1))%n;chosen=true;mark();
    }else if(e.key==='Tab'||e.key==='Enter'&&(!match.writing||chosen)){e.preventDefault();accept();}
  });
  // Só aparece ao digitar: clicar no texto pronto não abre nada.
  ta.addEventListener('input',e=>{
    if(e.inputType==='historyUndo'&&last&&ta.value===last.before){last.undo?.();last=null;}
    if(/^history/.test(e.inputType||''))return hide();
    dismissed='';update();
  });
  ta.addEventListener('keyup',e=>{if(/^(ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/.test(e.key))hide();});
  ta.addEventListener('pointerdown',hide);
  ta.addEventListener('blur',hide);
})();
