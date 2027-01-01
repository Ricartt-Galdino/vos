// VOS · Bloco da operação: gravação. Textos no localStorage (entram no backup), prints em IndexedDB próprio.
(()=>{
  'use strict';
  const CHAVE='vos-notas-v1',BANCO='vos-prints',LOJA='prints';
  const mapa=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  // Só o que dá para mostrar. Um registro ruim não derruba os outros.
  const boa=n=>mapa(n)&&typeof n.id==='string'&&typeof n.texto==='string'&&Number.isFinite(n.inicio)&&(n.fim==null||Number.isFinite(n.fim));
  function abrir(texto){try{const v=JSON.parse(texto||'{}');return mapa(v)?v:{};}catch{return {};}}
  const cru=()=>abrir(localStorage.getItem(CHAVE));
  const todas=()=>Object.values(cru()).filter(boa).map(n=>({...n,prints:Array.isArray(n.prints)?n.prints.filter(p=>typeof p==='string'):[]}));
  // Lê de novo antes de gravar: a outra aba pode ter mudado outra anotação. Erro de espaço sobe para a tela.
  function mudar(id,fn){
    const dados=cru(),nova=fn(dados[id]);
    if(nova===undefined)return dados[id];
    if(nova===null)delete dados[id];else dados[id]=nova;
    localStorage.setItem(CHAVE,JSON.stringify(dados));
    window.dispatchEvent(new Event('vos-notas'));
    return nova;
  }
  const guardar=n=>mudar(n.id,()=>n);
  const alterar=(id,parte)=>mudar(id,n=>n?{...n,...parte}:undefined);
  const apagar=id=>mudar(id,()=>null);
  // Restaurar cópia nunca apaga anotação: junta as duas, e a versão de agora vale.
  function juntar(copia,agora){
    if(!agora)return copia;
    const atuais=abrir(agora);
    return Object.keys(atuais).length?JSON.stringify({...abrir(copia),...atuais}):copia??agora;
  }

  let banco=null;
  function db(){
    if(!window.indexedDB)return Promise.reject(Error('Este navegador não guarda imagens.'));
    banco??=new Promise((ok,erro)=>{
      const r=indexedDB.open(BANCO,1);
      r.onupgradeneeded=()=>r.result.createObjectStore(LOJA,{keyPath:'id'});
      r.onsuccess=()=>ok(r.result);r.onerror=()=>erro(r.error);
    }).catch(e=>{banco=null;throw e;});
    return banco;
  }
  const usar=(modo,fn)=>db().then(d=>new Promise((ok,erro)=>{
    const t=d.transaction(LOJA,modo),r=fn(t.objectStore(LOJA));
    t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>erro(t.error||Error('Não foi possível guardar o print.'));
  }));
  const prints={
    guardar:(id,blob,quando=Date.now())=>usar('readwrite',s=>s.put({id,blob,quando})),
    ler:id=>usar('readonly',s=>s.get(id)),
    listar:()=>usar('readonly',s=>s.getAll()),
    apagar:ids=>usar('readwrite',s=>{for(const id of ids)s.delete(id);})
  };
  // Prints que podem sair: de anotação resolvida há mais de 30 dias ou que nenhuma anotação usa mais.
  // Os do último dia ficam, porque podem estar em rascunho ou em "Desfazer".
  async function antigos(agora=Date.now()){
    const dia=864e5,uso=new Map(),lista=(await prints.listar()).filter(p=>agora-p.quando>dia);
    for(const n of todas())for(const p of n.prints)uso.set(p,n);
    return lista.filter(p=>{const n=uso.get(p.id);return !n||n.fim!=null&&agora-n.fim>30*dia;}).map(p=>({id:p.id,tamanho:p.blob.size}));
  }
  const texto=blob=>new Promise((ok,erro)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>erro(r.error);r.readAsDataURL(blob);});
  async function exportar(){
    const l=[];for(const p of await prints.listar())l.push({id:p.id,quando:p.quando,dados:await texto(p.blob)});
    return l;
  }
  async function importar(lista){
    for(const p of lista){
      const m=/^data:(image\/(?:png|webp|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(p?.dados||'');
      if(!m||typeof p.id!=='string')continue;
      const b=atob(m[2]),bytes=new Uint8Array(b.length);for(let i=0;i<b.length;i++)bytes[i]=b.charCodeAt(i);
      await prints.guardar(p.id,new Blob([bytes],{type:m[1]}),Number(p.quando)||Date.now());
    }
  }
  window.vosNotas={CHAVE,todas,guardar,alterar,apagar,juntar,prints,antigos,exportar,importar};
})();
