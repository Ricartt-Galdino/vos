// VOS · Navios abertos e os critérios de conferência de cada um (bays, saldos iniciais, limites).
(() => {
  'use strict';
  const {read}=window.vosComum;
  const fleet=()=>{const f=read('vos-auto-ships-v1');return (f.ships||[]).slice(0,f.count).filter(s=>s.name.trim());};
  const settingsKey='vos-analysis-v1';
  let settings=read(settingsKey);
  window.addEventListener('storage',event=>{
    if(event.key!==settingsKey)return;
    settings=read(settingsKey);
    window.dispatchEvent(new Event('vos-analysis-settings'));
    window.dispatchEvent(new Event('vos-records-synced'));
  });
  function prefs(id){
    const saved=settings[id]||{},initial=saved.gear;
    // Critérios antigos tinham dois saldos. Converta na leitura, sem regravar o histórico.
    if(initial&&typeof initial==='object')return {...saved,gear:(Number(initial[20])||0)+(Number(initial[40])||0)};
    return saved;
  }
  const save=(id,next)=>{
    const latest=read(settingsKey);
    if(JSON.stringify(latest[id])!==JSON.stringify(settings[id])){settings=latest;return false;}
    const data={...latest,[id]:next};
    try{localStorage.setItem(settingsKey,JSON.stringify(data));}catch{return false;}
    settings=data;
    return true;
  };
  // Posições de 20 pés ladeiam a referência de 40 pés. A regra pode variar
  // por navio. Convertemos na leitura, sem alterar os registros.
  const bayFor=(id,config=prefs(id).bayGroups)=>value=>{
    if(!/^\d{1,3}$/.test(value))return value;
    const n=Number(value);
    if(config?.overrides?.[n]!=null)return String(config.overrides[n]);
    if(config?.separate||n%2===0)return String(n);
    return String(n%4===1?n+1:n-1);
  };
  window.vosFrota={fleet,prefs,save,bayFor,initialHatches:id=>prefs(id).initial||{},reload:()=>{settings=read(settingsKey);}};
})();
