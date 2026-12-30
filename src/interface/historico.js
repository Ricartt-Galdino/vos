// VOS · Histórico de alterações: o que mudou desde que a página foi aberta, com volta até qualquer ponto.
// Usa os mesmos passos do Ctrl+Z (undo.js). Não guarda nada a mais.
(()=>{
  'use strict';
  const U=window.vosUndo,Per=window.vosPeriodo,Val=window.vosValores,Est=window.vosEstado;
  if(!U||!window.vosDeck)return;
  const {el,btn,plural}=window.vosComum,K=U.keys,hourKeys=new Set([K.texts,K.values,K.bases,K.events]);
  const parse=raw=>{try{const v=JSON.parse(raw||'{}');return v&&typeof v==='object'?v:{};}catch{return {};}};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const count=(list,code)=>(list||[]).filter(e=>e.code===code).length;
  // O que mudou em uma hora, do jeito que a pessoa vê na tabela.
  function hour(k,a,b){
    if(k===K.texts)return ['Observações'];
    if(k===K.values)return [...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].filter(f=>(a?.[f]??'')!==(b?.[f]??'')).map(f=>f+' '+(a?.[f]||'vazio')+' → '+(b?.[f]||'vazio'));
    if(k===K.events){
      const out=['LOAD','DISCH'].map(c=>[c,count(b,c)-count(a,c)]).filter(([,n])=>n).map(([c,n])=>(n>0?'+':'')+n+' '+c);
      return [out.length?'N4 '+out.join(' e '):'Baixas do N4 ajustadas'];
    }
    const out=[],was=a?.mph?.change||'',now=b?.mph?.change||'';
    if(a&&(a.equipment||'')!==(b?.equipment||''))out.push('Guindaste '+(a.equipment||'vazio')+' → '+(b?.equipment||'vazio'));
    if(was!==now)out.push(now?now+' do guindaste':was+' retirado');
    return out;
  }
  function describe(step,after){
    if(step.side)return {lines:['Período mudou de data'],ship:''};
    const places=new Map(),general=[];
    const put=(slot,texts)=>{
      if(!slot||!texts.length)return;
      const id=JSON.stringify([slot.id,slot.gang,Per.stamp(slot)]);
      if(!places.has(id))places.set(id,{slot,texts:new Set()});
      for(const t of texts)places.get(id).texts.add(t);
    };
    for(const [k,raw] of step){
      const a=parse(raw),b=parse(after(k));
      if(hourKeys.has(k)){for(const h of new Set([...Object.keys(a),...Object.keys(b)]))if(!same(a[h],b[h]))put(Per.decode(h),hour(k,a[h],b[h]));}
      else if(k.startsWith('vos-gang-hours-v1:')){
        const [id,gang]=JSON.parse(k.slice('vos-gang-hours-v1:'.length)),terno=gang+'º terno · ';
        for(const [f,name] of [['first','FIRST CNTR'],['last','LAST CNTR']])if((a[f]??null)!==(b[f]??null))general.push({id,text:terno+name+(b[f]?' '+window.vosComum.clock(b[f]):' apagado')});
        for(const f of ['cells','drivers'])for(const h of new Set([...Object.keys(a[f]||{}),...Object.keys(b[f]||{})]))
          if((a[f]?.[h]||'')!==(b[f]?.[h]||''))put(Per.decode(h),['Operador '+(b[f]?.[h]||'retirado')]);
      }else if(k===K.analysis){for(const id of new Set([...Object.keys(a),...Object.keys(b)]))if(!same(a[id],b[id]))general.push({id,text:'Conferência do navio'});}
      else if(k===K.timeline)for(const g of new Set([...Object.keys(a),...Object.keys(b)]))if(!same(a[g],b[g])){const [id,gang]=JSON.parse(g);general.push({id,text:gang+'º terno · guindaste das próximas horas'});}
    }
    const list=[...places.values()].sort((x,y)=>Per.stamp(x.slot)-Per.stamp(y.slot)||x.slot.gang-y.slot.gang);
    const lines=list.map(({slot,texts})=>slot.gang+'º terno · '+Per.dateLabel(Per.stamp(slot)).slice(0,5)+' · '+Per.label(Per.stamp(slot))+' · '+[...texts].join(', '));
    // Marca de conferência e continuação do guindaste acompanham o lançamento: só aparecem quando foram a única mudança.
    const extra=general.filter(g=>!/Conferência|próximas horas/.test(g.text)||!list.length);
    const ids=new Set([...list.map(p=>p.slot.id),...extra.map(g=>g.id)]);
    return {lines:[...lines,...new Set(extra.map(g=>g.text))],ship:ids.size===1?window.vosFrota.fleet().find(s=>s.id===[...ids][0])?.name||'':''};
  }
  const dialog=el('dialog','','historico');dialog.setAttribute('aria-labelledby','historico-titulo');document.body.append(dialog);
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  function draw(){
    const steps=U.steps(),later=new Map(),list=el('ol'),head=el('div','','historico-topo'),title=el('h2','Histórico de alterações');
    title.id='historico-titulo';head.append(title,btn('Fechar',()=>dialog.close()));
    const after=k=>later.has(k)?later.get(k):localStorage.getItem(k);
    for(let i=steps.length-1;i>=0;i--){
      const step=steps[i],{lines,ship}=describe(step,after),n=steps.length-i,item=el('li'),box=el('div');
      for(const [k,v] of step)later.set(k,v);
      item.append(el('time',window.vosNotasRegras.hora(step.at)));
      if(ship)box.append(el('small',ship));
      for(const text of lines.slice(0,4))box.append(el('span',text));
      if(lines.length>4)box.append(el('small','e mais '+(lines.length-4)));
      if(!lines.length)box.append(el('span','Ajuste interno'));
      const back=btn(n===1?'Desfazer':'Voltar até aqui',()=>{
        let done=0;while(done<n&&U.undo())done++;
        Est.notify(plural(done,'alteração desfeita','alterações desfeitas')+' · Ctrl+Y refaz');draw();
      });
      back.title=n===1?'Desfaz só esta alteração':'Desfaz esta e as '+(n-1)+' que vieram depois';
      item.append(box,back);list.append(item);
    }
    dialog.replaceChildren(head,el('p',steps.length?'Desde que esta página foi aberta, até 60 alterações. A mais nova fica em cima.':'Nada mudou desde que esta página foi aberta.'),...(steps.length?[list]:[]));
  }
  function open(){if(document.querySelector('dialog[open]'))return;draw();dialog.showModal();}
  window.vosDeck.menu.append(btn('Histórico de alterações',open));
  window.vosHistorico={open,describe};
})();
