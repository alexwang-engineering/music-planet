// Preload for the player window. Exposes only what 桌面歌词 needs (open or
// close the lyrics window, send it the line being sung, hear when the listener
// closed it from its own ✕) and the Dock / taskbar controls. No Node or
// Electron objects reach the page.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('nebulaDesktop', {
  lyrics: {
    setOpen: open => ipcRenderer.send('desktop-lyrics:set-open', open === true),
    update: payload => ipcRenderer.send('desktop-lyrics:update', payload),
    onOpenChange: cb => {
      const listener = (_e, open) => cb(open === true)
      ipcRenderer.on('desktop-lyrics:open', listener)
      return () => ipcRenderer.removeListener('desktop-lyrics:open', listener)
    },
  },
  // The Dock menu (macOS) and taskbar thumbnail buttons (Windows): the page says
  // what is playing, and hears play-pause / next / prev when one is clicked.
  player: {
    update: state => ipcRenderer.send('player:update', state),
    onCommand: cb => {
      const listener = (_e, cmd) => { if (typeof cmd === 'string') cb(cmd) }
      ipcRenderer.on('player:command', listener)
      return () => ipcRenderer.removeListener('player:command', listener)
    },
  },
})
