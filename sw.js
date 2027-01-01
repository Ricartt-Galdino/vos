// VOS · Abre sem internet. Guarda no navegador uma cópia dos arquivos do site, nunca os lançamentos.
// Com internet, vale sempre o site publicado: a cópia só entra quando a rede falha ou demora demais.
// Depois de cada abertura a cópia é refeita inteira, de uma vez, para nunca misturar duas versões.
'use strict';
const COPIA='vos-site',ESPERA=5000;
// Arquivos que a página só pede mais tarde e que não aparecem em index.html.
const DEPOIS=['navio.png','src/integracoes/excel/vos-base.js','manifest.webmanifest','src/icones/vos-192.png','src/icones/vos-512.png','src/icones/vos-cheio-512.png'];
const raiz=self.registration.scope,pagina=new URL('index.html',raiz).href;
// Abas abertas pela cópia: o resto dos arquivos delas também sai da cópia, sem esperar a rede.
const daCopia=new Set();
let guardando=null;

async function buscar(url){
  const r=await fetch(url,{cache:'no-cache'});
  if(!r.ok)throw Error(r.status+' em '+url);
  return r;
}
async function refazer(){
  const html=await buscar(pagina),texto=await html.clone().text();
  const lista=new Set([...texto.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^":]+)"/g)].map(m=>m[1]).concat(DEPOIS).map(u=>new URL(u,raiz).href));
  const prontos=await Promise.all([...lista].map(async url=>[url,await buscar(url)]));
  // Só grava depois de ter tudo na mão. Se um arquivo falhou, a cópia anterior continua valendo.
  const cache=await caches.open(COPIA);
  await Promise.all([[pagina,html],...prontos].map(([url,r])=>cache.put(url,r)));
  const valem=new Set([pagina,...lista]);
  for(const pedido of await cache.keys())if(!valem.has(pedido.url))await cache.delete(pedido);
}
const guardar=()=>guardando??=refazer().finally(()=>{guardando=null;});
const copia=async url=>(await caches.open(COPIA)).match(url);

self.addEventListener('install',e=>{e.waitUntil(guardar().then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim());});
// A página avisa quando terminou de abrir.
self.addEventListener('message',e=>{if(e.data==='guardar')e.waitUntil(guardar().catch(()=>{}));});

// no-cache: pergunta ao site se mudou, em vez de reaproveitar por 10 minutos o que o navegador já tinha.
// Assim a versão publicada aparece na próxima abertura, sem Ctrl+F5.
const daRede=e=>fetch(e.request,{cache:'no-cache'});
async function abrir(e){
  const rede=daRede(e),guardada=await copia(pagina);
  if(!guardada)return rede;
  let relogio;
  const demora=new Promise((_,nao)=>{relogio=setTimeout(()=>nao(Error('demorou')),ESPERA);});
  try{
    const r=await Promise.race([rede,demora]);
    if(r.status>=500)throw Error('fora do ar');
    return r;
  }catch{
    rede.catch(()=>{});daCopia.add(e.resultingClientId);return guardada;
  }finally{clearTimeout(relogio);}
}
async function arquivo(e){
  if(daCopia.has(e.clientId)){const c=await copia(e.request.url);if(c)return c;}
  try{return await daRede(e);}
  catch(erro){const c=await copia(e.request.url);if(c)return c;throw erro;}
}
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  // Praticagem, IA e qualquer envio passam direto.
  if(e.request.method!=='GET'||!url.href.startsWith(raiz))return;
  if(e.request.mode==='navigate'){if(url.pathname===new URL(raiz).pathname||url.pathname===new URL(pagina).pathname)e.respondWith(abrir(e));return;}
  e.respondWith(arquivo(e));
});
