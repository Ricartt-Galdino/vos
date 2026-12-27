// VOS · Ajudantes usados por vários módulos. Só funções puras ou de montagem de tela:
// aqui não entra regra da operação nem estado. Carregado antes dos demais módulos.
(()=>{
  'use strict';
  const HOUR=3600000;
  const byId=id=>document.getElementById(id);
  // Dois jeitos de criar elementos: tag(tipo, classe, texto) e el(tipo, texto, classe).
  const tag=(type,cls='',text='')=>{
    const node=document.createElement(type);
    if(cls)node.className=cls;
    if(text!=='')node.textContent=text;
    return node;
  };
  const el=(type,text='',cls='')=>tag(type,cls,text);
  const button=(cls,text,run)=>{const b=tag('button',cls,text);b.type='button';b.onclick=run;return b;};
  const btn=(text,run,cls='')=>button(cls,text,run);
  // 14:05, sempre pelo horário gravado (as horas do VOS são guardadas como UTC).
  const clock=t=>new Date(t).toISOString().slice(11,16);
  // Escala a que um horário de início pertence.
  const slot=t=>({date:new Date(t).toISOString().slice(0,10),shift:new Date(t).getUTCHours()});
  // STS01 vira STS 01. "vazio" é o que mostrar quando não há equipamento.
  const equipment=(eq,vazio='')=>eq?String(eq).replace(/^([A-Z]+)(\d+)$/i,'$1 $2'):vazio;
  const plural=(n,um,varios)=>n+' '+(n===1?um:varios);
  const semAcento=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const compact=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' ');
  // Leitura tolerante: registro ausente ou corrompido vira objeto vazio.
  // Quem vai gravar por cima precisa saber do erro e usa JSON.parse direto.
  const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{return {};}};
  // Menu "Mais": Esc fecha e devolve o foco ao botão.
  const closeOnEscape=menu=>{
    menu.onkeydown=e=>{if(e.key==='Escape'&&menu.open){menu.open=false;menu.firstChild.focus();e.stopPropagation();}};
  };
  window.vosComum={HOUR,byId,tag,el,button,btn,clock,slot,equipment,plural,semAcento,compact,read,closeOnEscape};
})();
