const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('player', {
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  retry: () => ipcRenderer.send('dl:retry'),
  onPause: (cb) => ipcRenderer.on('pause', () => cb()),
  onInfo: (cb) => ipcRenderer.on('info', (_e, s) => cb(s)),
  wantInfo: (on) => ipcRenderer.send('player:want-info', !!on),
  open: (id, background) => ipcRenderer.send('open-video', 'https://www.youtube.com/watch?v=' + id, !!background),
});
