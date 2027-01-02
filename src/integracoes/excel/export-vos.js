(()=>{
  'use strict';
  const Per=window.vosPeriodo,Nav=window.vosNavio,Val=window.vosValores;
  const W=window.vosWorkbook;
  const hour=3600000,day=24*hour;
  const names=['1ST','2ND','3RD','4TH','5TH','6TH'].map(s=>s+' GANG');
  const starts=[1,7,13,19],pad=n=>String(n%24).padStart(2,'0');
  const label=n=>pad(n)+'00 x '+pad(n+6)+'00';
  const {clock,compact:norm}=window.vosComum;
  const messages=condition=>{if(!condition)throw Error('Estrutura incompatível. Use uma cópia do VOS em .xlsm.');};
  const firstLine=b=>19+b*9;
  const fields=['H','I',...W.cols,'AH','AI','AJ','AK','AL','AO'];
  const {records}=window.vosRegistros;
  async function inspect(file){
    messages(/\.xlsm$/i.test(file.name));
    const zip=await W.archive(file);
    if([...zip.files.keys()].some(k=>k.startsWith('_xmlsignatures/')))throw Error('Esta pasta de trabalho tem assinatura digital. Selecione uma cópia sem assinatura.');
    const wb=await zip.xml('xl/workbook.xml',true),rels=await zip.xml('xl/_rels/workbook.xml.rels');
    const epoch=Date.parse(/^(1|true)$/i.test(W.nodes(wb.doc,'workbookPr')[0]?.getAttribute('date1904'))?'1904-01-01T00:00Z':'1899-12-30T00:00Z');
    const strings=zip.files.has('xl/sharedStrings.xml')?W.nodes(await zip.xml('xl/sharedStrings.xml'),'si').map(W.rich):[];
    const sheets=new Map(),tabs=[],paths=new Map(W.nodes(rels,'Relationship').map(n=>[n.getAttribute('Id'),n.getAttribute('Target')]));
    for(const sheet of W.nodes(wb.doc,'sheet')){
      const name=norm(sheet.getAttribute('name'));
      tabs.push({name:sheet.getAttribute('name'),target:paths.get([...sheet.attributes].find(a=>a.localName==='id')?.value)||''});
      if(![...names,'OPERATIONAL BREAKDOWN'].includes(name))continue;
      const target=paths.get([...sheet.attributes].find(a=>a.localName==='id')?.value)||'';
      const path=target.startsWith('/')?target.slice(1):'xl/'+target;
      messages(/^xl\/worksheets\/[\w.-]+\.xml$/.test(path));
      const {doc,raw}=await zip.xml(path,true);
      const cells=new Map(),occupied=new Set(),formula=new Set();
      for(const c of doc.querySelectorAll('sheetData > row > c')){
        const ref=c.getAttribute('r');
        if(!ref||+ref.match(/\d+$/)?.[0]>159)continue;
        cells.set(ref,c.getAttribute('s'));
        for(const child of c.children){
          if(child.localName==='f')formula.add(ref);
          if(['f','v','is'].includes(child.localName))occupied.add(ref);
        }
      }
      const values=W.cells(doc,strings).result;
      sheets.set(name,{name,path,raw,values,cells,occupied,formula});
    }
    const main=sheets.get('OPERATIONAL BREAKDOWN'),gangs=names.map(n=>sheets.get(n));
    messages(main&&gangs[0]);
    if(W.isOld(gangs[0].values))throw Error('Esta planilha é do modelo antigo do VOS. Baixar VOS gera uma no modelo atual.');
    const anchors=[],dates=[];
    // Desde a BASE 4.6 o período inicial dos outros ternos é uma fórmula que copia o da 1ST GANG.
    for(const g of gangs.slice(1).filter(Boolean))g.follows=/<c\s[^>]*?\br="D19"[^>]*><f>(?:'|&apos;)1ST GANG(?:'|&apos;)!\$?D\$?19<\/f>/.test(g.raw);
    for(const g of gangs.filter(Boolean)){
      const v=g.values;
      messages(norm(v.H14)==='CRANE'&&W.codes.every((code,i)=>norm(v[W.cols[i]+'14'])===code));
      g.shift=starts.find(n=>label(n)===norm((g.follows?gangs[0]:g).values.D19).replace('×','X').toLowerCase());
      g.busy=new Set();
      let first;
      for(let b=0;b<16;b++){
        const n=firstLine(b);
        for(let j=n;j<n+6;j++){
          if(fields.some(k=>g.occupied.has(k+j)))g.busy.add(b);
          if(first==null&&(+v['K'+j]>0||+v['L'+j]>0))first=b;
        }
      }
      g.used=g.busy.size>0||g.occupied.has('G7')||g.occupied.has('G8')||
        Array.from({length:16},(_,b)=>norm(v['G'+firstLine(b)])).includes('REQUESTED');
      if(g.used){
        messages(g.shift);anchors.push(g.shift);
        const t=W.timestamp(v.G7,epoch);
        if(t!=null&&first!=null)dates.push(W.firstDate(t,g.shift,first));
      }
    }
    // Base vazia (sem navio e sem lançamentos): o REQUESTED que vem marcado no
    // modelo e o D19 de exemplo não travam a escala. O 1º período é escolhido.
    const fresh=!norm(main.values.C4)&&gangs.every(g=>!g||!g.busy.size&&!g.occupied.has('G7')&&!g.occupied.has('G8'));
    if(fresh){for(const g of gangs)if(g)g.used=false;anchors.length=0;dates.length=0;}
    if(new Set(anchors).size>1)throw Error('Os ternos preenchidos começam em períodos diferentes. Confira D19 no Excel.');
    // Na BASE 4.7 o First e o Last Move são fórmulas que copiam os ternos.
    const calculated=main.formula.has('C14')&&main.formula.has('C15');
    const shift=anchors[0],date=fresh?undefined:dates[0]||W.firstDate(W.timestamp(main.values.C14,epoch),shift);
    return {zip,wb,tabs,strings,main,gangs,epoch,shift,date,fresh,calculated,ambiguous:new Set(dates).size>1};
  }
  function plan(book,ship,rows,date,shift,activate){
    const {main,gangs,epoch}=book;
    const start=Per.stamp({date,shift,hour:0});
    if(!Number.isFinite(start)||!starts.includes(shift)||book.shift&&shift!==book.shift)throw Error('Confira o primeiro período do arquivo.');
    if(norm(main.values.C4)&&norm(main.values.C4)!==norm(ship.name))throw Error('O arquivo pertence a '+main.values.C4+'. Selecione o navio correspondente.');
    const changes=new Map(),notes=new Set(),preserved=[],log=[],settings=[],held=new Set(),omitted=new Map();
    // Valor do site que não cabe na planilha: a célula fica como está, sem ser apagada.
    const hold=(sheet,...refs)=>{for(const ref of refs)held.add(sheet.name+'!'+ref);};
    // O que ficou de fora e onde estaria: se o Excel já tem isso, não há o que avisar.
    const omit=(note,sheet,cells)=>{notes.add(note);omitted.set(note,[...omitted.get(note)||[],...cells.filter(([,v])=>v!=null&&v!=='').map(([ref,v])=>[sheet.name+'!'+ref,v])]);};
    const cellsOf=(r,n)=>[...W.codes.map((code,i)=>[W.cols[i]+n,r.row.values[code]??(r.row.minutes[code]!=null?r.row.minutes[code]/1440:null)]),['AO'+n,r.text]];
    function put(sheet,ref,value,setting=false,display=value){
      if(value==null||value==='')return;
      const id=sheet.name+'!'+ref;
      if(sheet.formula.has(ref)||sheet.occupied.has(ref)&&!setting){
        preserved.push(id);
        const old=sheet.values[ref];
        if(!sheet.formula.has(ref)&&(typeof value==='number'?!(typeof old==='number'&&Math.abs(value-old)<1e-8):String(old)!==value))
          notes.add(id+' já preenchida com outro valor. Mantida.');
        return;
      }
      if(!sheet.cells.has(ref))throw Error('Célula ausente na base: '+id);
      if(typeof value==='number')messages(Number.isFinite(value));
      else if(value.length>32767||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))throw Error('Texto inválido ou longo demais em '+id);
      if(!changes.has(sheet))changes.set(sheet,new Map());
      changes.get(sheet).set(ref,value);
      if(setting)settings.push(id+' → '+value);
      log.push(id+' · '+String(display).slice(0,100));
    }
    const pier=/^(?:JBS\s*)?0*([1-4])$/i.exec(ship.berth||'');
    if(ship.name!==Nav.noName)put(main,'C4',ship.name.trim());
    put(main,'C8',pier?'JBS '+pier[1]:ship.berth);
    put(main,'C9',ship.side);
    for(const [i,k] of ['line','voyage','service'].entries())put(main,'C'+(5+i),ship.vos?.[k]);
    // Só chega na planilha 4.6: na 4.7 são fórmulas, e put não escreve por cima de fórmula.
    const move=Nav.moves(ship,rows);
    for(let n=12;n<=17;n++){
      const ref='C'+n,value=n===14?move.first:n===15?move.last:ship.vos?.[ref];
      if(value)put(main,ref,(Date.parse(value+'Z')-epoch)/day,false,value.replace('T',' '));
    }
    if(ship.loa)put(main,'C10',Number(String(ship.loa).replace(',','.'))||String(ship.loa));
    for(const [key,ref] of [['LOAD','F5'],['DISCH','F4'],['HCM','F6']])put(main,ref,ship.predicted?.[key]);
    let hours=0;
    for(let gang=1;gang<=5;gang++){
      const group=rows.filter(r=>r.gang===gang&&Nav.requested(r,true,ship));
      for(const r of rows){
        if(r.gang!==gang||group.includes(r))continue;
        const at=(r.time-start)/hour,b=Math.floor(at/6);
        omit(gang+'º terno · lançamentos em período NOT REQUESTED.',{name:names[gang-1]},b>=0&&b<16?cellsOf(r,firstLine(b)+at%6):[['AO0','fora']]);
      }
      const empty=Nav.slots(ship,gang).filter(t=>{
        const r=Per.period(ship.id,gang,t);
        return Nav.requested(r,false,ship)&&!group.some(x=>x.time>=t&&x.time<t+6*hour);
      });
      // FIRST e LAST CNTR como estão na tela, mesmo que o terno ainda não tenha hora lançada.
      const chosen=Nav.cntr(ship,gang,group);
      const timed=Number.isFinite(chosen.first)||Number.isFinite(chosen.last);
      if(!group.length&&!empty.length&&!timed&&gang!==1)continue;
      const g=gangs[gang-1];messages(g);
      const blocks=new Set(),enabled=[];
      for(const t of empty){
        const b=(t-start)/(6*hour),ref='G'+firstLine(b);
        if(Number.isInteger(b)&&b>=0&&b<16&&activate&&!g.busy.has(b)&&!g.formula.has(ref)&&['','NOT REQUESTED'].includes(norm(g.values[ref]))){
          put(g,ref,'REQUESTED',true);blocks.add(b);
        }
      }
      for(const r of group){
        const diff=(r.time-start)/hour,b=Math.floor(diff/6);
        const tag=gang+'º terno · '+Per.dateLabel(r.time)+' · '+Per.label(r.time);
        if(b<0||b>=16){notes.add(tag+' fora dos 16 períodos. Ignorado.');continue;}
        const n=firstLine(b),req='G'+n;
        if(norm(g.values[req])!=='REQUESTED'){
          if(!activate||g.busy.has(b)||g.formula.has(req)||!['','NOT REQUESTED'].includes(norm(g.values[req]))){
            notes.add(g.name+' · '+(b+1)+'º período não requisitado. Ignorado.');continue;
          }
        }
        if(!blocks.has(b)&&norm(g.values[req])!=='REQUESTED')put(g,req,'REQUESTED',true);
        const j=n+diff%6,v=r.row;
        if(v.invalid.length){notes.add(tag+' · Valores inválidos ignorados: '+v.invalid.join(', '));hold(g,...v.invalid.filter(c=>W.codes.includes(c)).map(c=>W.cols[W.codes.indexOf(c)]+j));}
        const bare=Nav.onlyRemarks(r,group);
        if(!bare&&(!v.equipment||!r.driver))notes.add(tag+' · Confira guindaste e operador.');
        if(g.occupied.has('H'+j)&&v.equipment&&norm(g.values['H'+j]).replace(/ /g,'')!==v.equipment){
          notes.add(tag+' · Guindaste diferente no Excel. Não mexi nessa linha.');continue;
        }
        blocks.add(b);enabled.push(r);hours++;
        if(!bare){put(g,'H'+j,v.equipment);put(g,'I'+j,r.driver);}
        for(const [i,code] of W.codes.entries()){
          const value=v.values[code]??(v.minutes[code]!=null?v.minutes[code]/1440:null);
          put(g,W.cols[i]+j,value,false,v.minutes[code]!=null?Val.format(v.minutes[code]):value);
        }
        put(g,'AO'+j,r.text);
        if(r.mph.change&&Number.isFinite(r.mph.changeMinute)){
          const swap=r.mph.change==='TROCA';
          const changed=['AH','AI','AJ','AK','AL'].some(c=>g.occupied.has(c+j));
          if(changed)notes.add(tag+' · Alteração de guindaste existente preservada.');
          else if(!v.equipment||swap&&(!r.mph.second||r.mph.second===v.equipment)){notes.add(tag+' · Confira os guindastes. Alteração ignorada.');hold(g,...['AH','AI','AJ','AK','AL'].map(c=>c+j));}
          else{
            put(g,'AH'+j,r.mph.change);
            const time=(r.time/60000+r.mph.changeMinute)%1440;
            put(g,'AI'+j,time/1440,false,Val.format(time));
            if(swap){
              put(g,'AJ'+j,r.mph.second);
              put(g,'AK'+j,r.mph.load2||null);put(g,'AL'+j,r.mph.disch2||null);
            }
          }
        }else if(r.mph.load2||r.mph.disch2){
          if(norm(g.values['AH'+j])==='TROCA'&&g.values['AJ'+j]&&(!r.mph.second||r.mph.second===g.values['AJ'+j])){
            put(g,'AK'+j,r.mph.load2||null);put(g,'AL'+j,r.mph.disch2||null);
          }else{notes.add(tag+' · Confira TROCA e os movimentos do segundo guindaste no Excel.');hold(g,...['AH','AI','AJ','AK','AL'].map(c=>c+j));}
        }
      }
      if((enabled.length||blocks.size||timed||gang===1)&&g.shift!==shift&&!g.follows){
        if(g.used||g.formula.has('D19')||!activate||(!g.shift&&g.occupied.has('D19')))throw Error('O período inicial de '+g.name+' não coincide. Confira o período e a opção para preparar períodos vazios.');
        put(g,'D19',label(shift),true);
      }
      if(!enabled.length&&!timed)continue;
      for(const [key,ref] of [['first','G7'],['last','G8']]){
        const t=chosen[key];
        if(Number.isFinite(t)&&t>=start&&t<=start+96*hour)
          put(g,ref,(t-epoch)/day,false,Per.dateLabel(t)+' '+clock(t));
        else if(Number.isFinite(t)){omit(gang+'º terno · '+(key==='first'?'FIRST':'LAST')+' CNTR fora dos 16 períodos.',g,[[ref,(t-epoch)/day]]);hold(g,ref);}
      }
    }
    return {changes,notes:[...notes],preserved,log,settings,hours,held,omitted};
  }
  // Same addresses, types, REQUESTED and date mapping as the one-off export.
  // A blank destination produces the site's desired values, before merging.
  function projection(ship,date,shift,epoch){
    const sheet=name=>({name,values:{},cells:{has:()=>true},occupied:new Set(),formula:new Set(),busy:new Set()});
    const rows=records(ship),book={main:sheet('OPERATIONAL BREAKDOWN'),gangs:names.map(sheet),epoch};
    const result=plan(book,ship,rows,date,shift,true);
    const values={};
    for(const [tab,writes] of result.changes)for(const [ref,value] of writes)values[tab.name+'!'+ref]=value;
    const paused=new Set();
    const start=Per.stamp({date,shift});
    for(let i=0;i<5;i++)for(const t of Nav.slots(ship,i+1)){
      const r=Per.period(ship.id,i+1,t),block=(t-start)/(6*hour);
      if(!Number.isInteger(block)||block<0||block>=16||Nav.requested(r,false,ship))continue;
      const prefix=names[i]+'!';
      values[prefix+'G'+firstLine(block)]='NOT REQUESTED';
      paused.add(prefix+block);
    }
    return {rows,values,paused,notes:result.notes,held:result.held,omitted:result.omitted};
  }
  function patch(sheet,writes){
    const pending=new Map(writes);
    const source=sheet.raw.replace(/<c\s+([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g,(original,attrs)=>{
      const ref=/(?:^|\s)r="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if(!pending.has(ref))return original;
      const value=pending.get(ref);
      pending.delete(ref);
      const open='<c '+attrs.replace(/\s+t="[^"]*"/,'');
      if(value===null)return open+'/>';
      if(typeof value==='number')return open+'><v>'+value+'</v></c>';
      const safe=value.replace(/_x[0-9a-f]{4}_/gi,s=>'_x005F_'+s.slice(1)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      return open+' t="inlineStr"><is><t xml:space="preserve">'+safe+'</t></is></c>';
    });
    messages(!pending.size);
    return source;
  }
  // Resultado das fórmulas e dos gráficos já gravado, para aparecer mesmo no Modo de Exibição Protegido.
  // Se algo não puder ser calculado, o arquivo sai como antes e o Excel calcula ao abrir.
  async function results(book,parts){
    try{
      const known=new Map([book.main,...book.gangs].filter(Boolean).map(s=>[s.path,s.raw])),raws=new Map(),paths=new Map(),charts=new Map(),names=new Map();
      for(const {name,target} of book.tabs){
        const path=target.startsWith('/')?target.slice(1):'xl/'+target;
        if(!path.startsWith('xl/worksheets/'))continue;
        paths.set(name,path);raws.set(name,parts.get(path)??known.get(path)??(await book.zip.xml(path,true)).raw);
      }
      for(const n of W.nodes(book.wb.doc,'definedName')){
        const local=n.getAttribute('localSheetId');
        names.set((local===null?'':book.tabs[+local]?.name+'!')+n.getAttribute('name'),n.textContent);
      }
      for(const path of book.zip.files.keys())if(/^xl\/charts\/chart\d+\.xml$/.test(path))charts.set(path,(await book.zip.xml(path,true)).raw);
      const done=window.vosCalculo.atualiza(raws,book.strings,names,charts);
      for(const [name,raw] of done.sheets)if(raw!==raws.get(name))parts.set(paths.get(name),raw);
      for(const [path,raw] of done.graficos)if(raw!==charts.get(path))parts.set(path,raw);
    }catch(e){console.warn('VOS · totais não gravados no arquivo; o Excel calcula ao abrir.',e);}
  }
  async function build(book,preview){
    const parts=new Map();
    for(const [sheet,writes] of preview.changes)parts.set(sheet.path,patch(sheet,writes));
    const workbook=book.wb.raw.replace(/<calcPr\b([^>]*?)\/>/,(_,attrs)=>
      '<calcPr'+attrs.replace(/\s+(?:fullCalcOnLoad|forceFullCalc|calcMode)="[^"]*"/g,'')+' calcMode="auto" fullCalcOnLoad="1"/>');
    await results(book,parts);
    parts.set('xl/workbook.xml',workbook);
    return book.zip.rewrite(parts);
  }
  window.vosExport={inspect,plan,build,records,projection};
})();
