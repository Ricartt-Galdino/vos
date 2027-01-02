// Incremental VOS saves. Excel stays authoritative for anything we didn't write.
(()=>{
  'use strict';
  const Per=window.vosPeriodo,Nav=window.vosNavio,Val=window.vosValores;
  const X=window.vosExport,W=window.vosWorkbook;
  const {compact:norm}=window.vosComum;
  const tabs=b=>[b.main,...b.gangs.slice(0,5).filter(Boolean)];
  const same=(a,b)=>a===b||typeof a==='number'&&typeof b==='number'&&Math.abs(a-b)<1e-8||
    typeof a==='string'&&typeof b==='string'&&a.replace(/\r\n?/g,'\n')===b.replace(/\r\n?/g,'\n');
  const key=(tab,ref)=>tab.name+'!'+ref;
  const col=ref=>ref.replace(/\d+$/,'');
  // "JB2", "02" e "JBS 2" são o mesmo berço.
  const pier=v=>window.vosBerth.code(String(v??''));
  const samePier=(ref,a,b)=>ref==='C8'&&!!a&&!!b&&pier(a)===pier(b);
  // First e Last Move: na BASE 4.7 a planilha calcula pelos ternos.
  const moveCell=/^OPERATIONAL BREAKDOWN!C1[45]$/;
  const block=ref=>Math.floor((parseInt(ref.match(/\d+$/)[0])-19)/9);
  const headings={H:'CRANE',I:'DRIVER',AO:'Observações',G:'REQ',AH:'Alteração',AI:'Hora da troca',AJ:'2º guindaste',AK:'Carga 2º',AL:'Descarga 2º'};
  W.cols.forEach((c,i)=>headings[c]=W.codes[i]);
  function index(book){
    const cells={};
    for(const tab of tabs(book))for(const ref of tab.occupied){
      if(tab.formula.has(ref))continue;
      if(tab===book.main?!/^(C([4-9]|1[02-7])|F[456])$/.test(ref):
        !['G7','G8','D19'].includes(ref)&&!Object.hasOwn(headings,col(ref)))continue;
      cells[key(tab,ref)]=tab.values[ref]??'';
    }
    return cells;
  }
  function validate(ship,book,link){
    const {C4:name,C6:voyage}=book.main.values;
    // Nome ou viagem corrigidos no site: o arquivo é o mesmo se ele não mudou desde a última vez.
    const known=(ref,v)=>link&&norm(link.prior[key(book.main,ref)])===norm(v);
    if(!ship?.name?.trim()||name&&norm(name)!==norm(ship.name)&&!known('C4',name))throw Error('Confira o navio. A planilha é de '+(name||'outra operação')+'.');
    if(voyage&&ship.vos?.voyage&&norm(voyage)!==norm(ship.vos.voyage)&&!known('C6',voyage))throw Error('Viagem diferente no Excel ('+voyage+'). Confira o arquivo.');
    if(link){
      if(ship.id!==link.id||link.epoch!==book.epoch)throw Error('Esta planilha é de outra operação. Abra a planilha deste navio.');
      // Cartão reaproveitado para outro navio: não grava por cima da planilha do anterior.
      if(link.ship!==norm(Nav.noName)&&norm(ship.name)!==link.ship||link.voyage&&ship.vos?.voyage&&norm(ship.vos.voyage)!==link.voyage)
        throw Object.assign(Error('O nome ou a viagem mudou: a planilha é de '+[link.ship,link.voyage].filter(Boolean).join(' · ')+'.'),{renamed:true});
      if(book.shift&&book.shift!==link.shift)throw Error('O período inicial do Excel mudou. Confira a planilha e refaça o vínculo.');
      for(const c of ['C4','C6'])if(link.prior[key(book.main,c)]&&!book.main.values[c])throw Error('A identificação do arquivo mudou. Vincule a planilha novamente.');
    }
  }
  function begin(ship,book,date,shift){
    validate(ship,book);
    if(!date||!Number.isFinite(Per.stamp({date,shift}))||![1,7,13,19].includes(shift)||book.shift&&book.shift!==shift)
      throw Error('Confira a data e o horário do 1º período da planilha.');
    const link={id:ship.id,ship:norm(ship.name),voyage:norm(ship.vos?.voyage||book.main.values.C6),
      date,shift,epoch:book.epoch,prior:index(book),owned:{},kept:{},calculated:book.calculated};
    // O que o site tinha ao vincular: mostra depois quem mudou cada campo.
    link.site=snapshot(ship,link).values;
    return link;
  }
  function snapshot(ship,link){
    const model=X.projection(ship,link.date,link.shift,link.epoch);
    model.signature=JSON.stringify([Object.entries(model.values).sort(([a],[b])=>a.localeCompare(b)),model.notes]);
    return model;
  }
  // Quantos campos do site ainda não estão na planilha. Só para exibir: quem decide
  // o que é gravado continua sendo merge().
  function pending(model,link){
    if(link.signature===model.signature)return 0;
    const saved=link.signature?Object.fromEntries(JSON.parse(link.signature)[0]):null,known=saved||link.prior;
    const plain=v=>norm(v).replaceAll(' ','');
    return [...new Set([...Object.keys(model.values),...Object.keys(saved||{}),...(link.localKeys||[])])].filter(id=>{
      const want=model.values[id]??null,old=known[id]??null,ref=id.split('!')[1];
      if(link.calculated&&moveCell.test(id))return false;
      if(want===null&&(ref==='D19'||col(ref)==='G'&&block(ref)>=0))return false;
      return !same(old,want)&&!samePier(ref,old,want)&&!(typeof old==='string'&&typeof want==='string'&&
        (same(old.trim(),want.trim())||(col(ref)==='H'||/^C[46]$/.test(ref))&&plain(old)===plain(want)));
    }).length;
  }
  function describe(link,tab,ref){
    if(tab.name==='OPERATIONAL BREAKDOWN')return 'Resumo · '+ref;
    const gang=tab.name[0]+'º terno';
    if(ref==='G7'||ref==='G8'||ref==='D19')return gang+' · '+({G7:'FIRST CNTR',G8:'LAST CNTR',D19:'Período'})[ref];
    const n=Number(ref.match(/\d+$/)[0])-19;
    const t=Per.stamp({date:link.date,shift:link.shift})+(Math.floor(n/9)*6+n%9)*3600000;
    return gang+' · '+Per.dateLabel(t)+' · '+Per.label(t)+' · '+headings[col(ref)];
  }
  function display(link,tab,ref,v){
    if(v==null||v==='')return 'Vazio';
    if(typeof v!=='number')return String(v);
    if(['G7','G8'].includes(ref)||tab.name==='OPERATIONAL BREAKDOWN'&&/^C1[2-7]$/.test(ref)){
      const t=link.epoch+Math.round(v*86400000);
      if(Number.isFinite(t))return Per.dateLabel(t)+' '+new Date(t).toISOString().slice(11,19);
    }
    if(['O','Q','AI',...W.cols.slice(7)].includes(col(ref)))return Val.format(Math.round(v*1440));
    return String(v);
  }
  function merge(ship,book,link,model){
    validate(ship,book,link);
    const {values,paused,notes,held=new Set(),omitted=new Map()}=model;
    // O que não dá para gravar fica de fora e é avisado. O resto vai para a planilha.
    const now=index(book),there=(id,v)=>typeof v==='number'?Math.abs(now[id]-v)<1/1440:norm(now[id])===norm(v);
    const left=notes.filter(n=>!n.includes('Confira guindaste e operador')&&!omitted.get(n)?.every(([id,v])=>there(id,v)));
    const seen=link.signature?Object.fromEntries(JSON.parse(link.signature)[0]):link.site;
    const changes=new Map(),conflicts=[],kept={},owned={...link.owned};
    const byName=new Map(tabs(book).map(tab=>[tab.name,tab]));
    const touched=new Set([...Object.keys(values),...Object.keys(owned),...(link.localKeys||[])]);
    const write=(tab,ref,value)=>{
      const id=key(tab,ref);
      if(!changes.has(tab))changes.set(tab,new Map());
      changes.get(tab).set(ref,value);
      if(value==null)delete owned[id];else owned[id]=value;
    };
    for(const id of touched){
      const [name,ref]=id.split('!'),tab=byName.get(name);
      if(!tab?.cells.has(ref))throw Error('Campo ausente no Excel · '+id);
      const want=values[id]??null,old=now[id]??null,prior=link.prior[id]??null;
      if(want===null&&(ref==='D19'||col(ref)==='G'&&block(ref)>=0))continue;
      if(want===null&&(held.has(id)||paused.has(name+'!'+block(ref))))continue;
      if(ref==='D19'&&tab.follows)continue;
      if(tab.formula.has(ref)){
        if(book.calculated&&moveCell.test(id)){delete owned[id];continue;}
        if(!same(tab.values[ref],want))left.push(describe(link,tab,ref)+' tem uma fórmula no Excel. Não foi trocado.');
        delete owned[id];continue;
      }
      if(same(old,want)||col(ref)==='H'&&norm(old).replaceAll(' ','')===norm(want).replaceAll(' ',''))continue;
      if(tab===book.main&&(['C4','C6'].includes(ref)&&norm(old)===norm(want)||samePier(ref,old,want)))continue;
      // The importer trims text. Preserve Excel's original whitespace on a round trip.
      if(!Object.hasOwn(owned,id)&&typeof old==='string'&&typeof want==='string'&&same(old.trim(),want.trim()))continue;
      if(ref==='D19'&&tab.used)throw Error('Período diferente em '+name+'. Confira o primeiro período.');
      const previous=link.kept[id];
      if(previous&&same(previous.excel,old)&&same(previous.site,want)){
        kept[id]=previous;continue;
      }
      const mine=Object.hasOwn(owned,id)&&same(old,owned[id]);
      const setting=ref==='D19'&&!tab.used||col(ref)==='G'&&block(ref)>=0&&!tab.busy.has(block(ref))&&norm(old)==='NOT REQUESTED';
      if(want!==null&&same(prior,old)&&(mine||old===null||setting)&&!(want==='NOT REQUESTED'&&tab.busy.has(block(ref)))){
        write(tab,ref,want);continue;
      }
      const item={id,field:describe(link,tab,ref),excel:display(link,tab,ref,old),site:display(link,tab,ref,want),
        reason:want===null?'Removido no site':!same(prior,old)?'Alterado no Excel':'Já preenchido no Excel'};
      // Never combine one crane's moves with a different crane or an inactive block.
      item.required=ref==='D19'||col(ref)==='H'&&want!==null||col(ref)==='G'&&want==='REQUESTED';
      // Só um dos lados mudou desde a última gravação: vale o que mudou, sem perguntar.
      const here=seen&&!same(seen[id]??null,want),excel=!same(prior,old);
      item.choice=here&&!excel?'site':seen&&!here&&excel&&!item.required?'excel':undefined;
      item.resolve=choice=>{
        if(choice==='site')write(tab,ref,want);
        else if(choice==='excel'&&!item.required){kept[id]={excel:old,site:want};delete owned[id];}
        else throw Error('Confira '+item.field+'.');
      };
      conflicts.push(item);
    }
    return {changes,conflicts,owned,kept,left};
  }
  // Verify the package and every edited cell before opening a writable stream.
  async function prepare(file,ship,link){
    if(file.size>40*1024*1024)throw Error('O arquivo excede o limite de 40 MB.');
    const input=new Uint8Array(await file.arrayBuffer());
    const book=await X.inspect(new File([input],file.name));
    const model=snapshot(ship,link);
    const diff=merge(ship,book,link,model);
    return {input,book,model,diff};
  }
  async function build(state,link,choices){
    const {input,book,diff,model}=state;
    for(const c of diff.conflicts)c.resolve(choices[c.id]||c.choice);
    let output=input,check=book;
    if(diff.changes.size){
      output=new Uint8Array(await (await X.build(book,diff)).arrayBuffer());
      check=await X.inspect(new File([output],'VOS.xlsm'));
      const after=new Map(tabs(check).map(t=>[t.name,t]));
      for(const [tab,writes] of diff.changes){
        const dest=after.get(tab.name);
        for(const [r,value] of writes)if(!same(dest.values[r]??null,value))throw Error('Falha ao validar '+key(tab,r)+'. Nada gravado.');
        for(const ref of tab.formula)if(!dest.formula.has(ref))throw Error('Falha ao validar fórmulas em '+tab.name+'.');
      }
      if(book.zip.files.size!==check.zip.files.size||[...book.zip.files.keys()].some(k=>!check.zip.files.has(k)))throw Error('Falha ao validar os componentes da planilha.');
    }
    return {output,next:{...link,owned:diff.owned,kept:diff.kept,prior:index(check),calculated:check.calculated,signature:model.signature,
      localKeys:Object.keys(model.values),voyage:norm(check.main.values.C6)||link.voyage}};
  }
  async function compare(handle,expected){
    const file=await handle.getFile();
    if(file.size!==expected.length)return false;
    const bytes=new Uint8Array(await file.arrayBuffer());
    return bytes.length===expected.length&&bytes.every((x,i)=>expected[i]===x);
  }
  async function write(handle,expected,output,validateCurrent){
    const stream=await handle.createWritable({mode:'exclusive'});
    try{
      await stream.write(output);
      if(!await compare(handle,expected))throw Error('O Excel mudou durante a gravação. Confira e tente novamente.');
      validateCurrent();
      await stream.close();
    }catch(e){
      try{await stream.abort();}catch{}
      throw e;
    }
    if(!await compare(handle,output))throw Error('Gravação não confirmada. Verifique o arquivo e a cópia de segurança.');
  }
  window.vosSync={begin,snapshot,pending,prepare,build,write,merge};
})();
