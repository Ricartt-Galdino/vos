// VOS · Estado aberto na tela: navio, terno, data, escala e hora. Um lugar só para perguntar
// e para mudar. Cada função é preenchida pelo módulo dono dela, na carga:
//   phrases.js     schedule, selectHour, texts, codes, context, setContext, setHourEquipment, hourStates, gangLabel, brasilia
//   navigation.js  openPhrases, showView, resumeShip
//   assistant.js   notify
//   auto-vos.js    updateShip, removeShip, reopenShip, importFleet
// pendingEdits: cada tela com edição ainda não gravada registra aqui uma pergunta "tem algo pendente?".
(() => {
  'use strict';
  window.vosEstado={pendingEdits:[]};
})();
