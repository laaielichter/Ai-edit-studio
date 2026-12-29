// The only door between the editor page and the computer. Each call is one narrow question to main.mjs.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('studioDesktop', {
  platform: process.platform,
  /** Where a dropped or chosen file is on disk ('' when it has no path). The original is used; nothing is copied. */
  pathForFile: file => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  showInFolder: file => ipcRenderer.invoke('show-in-folder', String(file)),
  saveCopy: file => ipcRenderer.invoke('save-copy', String(file)),
  job: state => ipcRenderer.send('job', { busy: Boolean(state?.busy), progress: Number(state?.progress) || 0 }),
  notify: note => ipcRenderer.send('notify', { title: String(note?.title ?? ''), body: String(note?.body ?? ''), file: note?.file ? String(note.file) : '' }),
  /** window.prompt does not exist in Electron; this one waits for an answer like the browser's does. */
  prompt: (message, value) => ipcRenderer.sendSync('prompt', { message: String(message ?? ''), value: String(value ?? '') }),
  /** Menu choices and files opened from Explorer or Finder. */
  onCommand: handler => { ipcRenderer.on('command', (_event, command) => handler(command)); ipcRenderer.send('ready'); },
});
