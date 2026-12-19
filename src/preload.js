// The only bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');
const call = ch => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  ready: () => ipcRenderer.send('app:ready'),
  load: call('plan:load'),
  save: call('plan:save'),
  plaidStatus: call('plaid:status'),
  plaidSaveKeys: call('plaid:saveKeys'),
  plaidLinkToken: call('plaid:linkToken'),
  plaidExchange: call('plaid:exchange'),
  plaidSync: call('plaid:sync'),
  plaidCommit: call('plaid:commit'),
  plaidRemove: call('plaid:remove'),
});
