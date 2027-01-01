// VOS · Liga a cópia que abre sem internet (sw.js) e deixa o navegador instalar o site como aplicativo.
// Só no site publicado. Aberto pelo arquivo ou pelo atalho da Praticagem, o VOS já está no computador.
(()=>{
  'use strict';
  if(location.protocol!=='https:')return;
  const link=document.createElement('link');link.rel='manifest';link.href='manifest.webmanifest';document.head.append(link);
  const sw=navigator.serviceWorker;if(!sw)return;
  addEventListener('load',()=>{
    sw.register('sw.js',{updateViaCache:'none'}).then(()=>sw.ready).then(r=>{setTimeout(()=>r.active?.postMessage('guardar'),4000);}).catch(()=>{});
  });
})();
