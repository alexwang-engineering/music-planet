// Preload for the player window. Exposes only what 桌面歌词 needs: open or
// close the lyrics window, send it the line being sung, and hear when the
// listener closed it from its own ✕. No Node or Electron objects reach the page.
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
})
