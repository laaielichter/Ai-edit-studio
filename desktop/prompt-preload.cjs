const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ask', {
  question: () => ipcRenderer.invoke('prompt-question'),
  answer: value => ipcRenderer.send('prompt-answer', value === null ? null : String(value)),
});
