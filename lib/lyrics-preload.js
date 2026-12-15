// Preload for the 桌面歌词 window: receive lines, and ask to lock, unlock,
// resize the text or close. The page never gets Node or Electron itself.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('nebulaLyrics', {
  onUpdate: cb => ipcRenderer.on('desktop-lyrics:update', (_e, u) => cb(u)),
  onState: cb => ipcRenderer.on('desktop-lyrics:state', (_e, s) => cb(s)),
  setLocked: locked => ipcRenderer.send('desktop-lyrics:lock', locked === true),
  // While locked, clicks pass through to the desktop, except over the lock button.
  setHoverControls: over => ipcRenderer.send('desktop-lyrics:hover-controls', over === true),
  setScale: scale => ipcRenderer.send('desktop-lyrics:scale', Number(scale)),
  close: () => ipcRenderer.send('desktop-lyrics:set-open', false),
})
