const { app, BrowserWindow, shell, nativeTheme, net, ipcMain, screen, Menu, nativeImage } = require('electron')
const fs = require('fs')
const { spawn } = require('child_process')
const path = require('path')
const { pathToFileURL } = require('url')
const { apiRestartDelay, sanitizeApiLog, isSafeExternalUrl, isSamePage, waitForApi, parseVersion, isNewerVersion, pickApiPort, restoreLyricsBounds, sanitizeLyricsUpdate, PLAYER_COMMANDS, sanitizePlayerUpdate, dockMenuItems, thumbarButtons } = require('./lib/main-helpers')

let mainWindow = null
let apiProcess = null
let quitting = false
const pageCrashes = []   // when the page stopped unexpectedly (the same back-off)
const apiStops = []   // when the music service stopped unexpectedly (for the restart back-off)
// 3000 unless another program already uses it (then a free port; the page is told which).
let API_PORT = 3000

// ── Start the NetEase API server ─────────────────────────────────────
function startApiServer() {
  // Dev: node_modules next to main.js.
  // Packaged: a standalone production install (predist stages api-staging/node_modules,
  // extraResources ships it as Resources/api-runtime/node_modules). The package must sit
  // inside a real node_modules dir so its own deps (axios, express…) resolve by walk-up.
  const apiEntry = app.isPackaged
    ? path.join(process.resourcesPath, 'api-runtime', 'node_modules', 'NeteaseCloudMusicApi', 'app.js')
    : path.join(__dirname, 'node_modules', 'NeteaseCloudMusicApi', 'app.js')

  apiProcess = spawn(process.execPath, [apiEntry], {
    env: {
      ...process.env,
      PORT: String(API_PORT),
      HOST: '127.0.0.1',
      ELECTRON_RUN_AS_NODE: '1',
    },
    stdio: 'pipe',
  })

  apiProcess.stdout?.on('data', d => {
    const msg = sanitizeApiLog(d).trim()
    if (msg) console.log('[API]', msg)
  })
  apiProcess.stderr?.on('data', d => {
    const msg = sanitizeApiLog(d).trim()
    if (msg) console.error('[API ERR]', msg)
  })
  apiProcess.on('error', err => console.error('[API spawn error]', err))
  // If the music service stops on its own (a crash, killed by the system), start it again
  // on the same port, so playback and search come back without restarting Nebula.
  const child = apiProcess
  child.on('exit', (code, signal) => {
    if (quitting || child !== apiProcess) return
    apiProcess = null
    const now = Date.now()
    const delay = apiRestartDelay(apiStops, now)
    apiStops.push(now)
    if (delay == null) { console.error(`[API] stopped again (${signal || code}); not restarting`); return }
    console.warn(`[API] stopped (${signal || code}); restarting in ${delay} ms`)
    setTimeout(() => { if (!quitting && !apiProcess) startApiServer() }, delay)
  })
}

// ── Create the main window (fixed proportions — per user request, do not
// switch to work-area-percentage sizing or persisted bounds) ─────────────
function createWindow() {
  nativeTheme.themeSource = 'dark'

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#050510',
    // macOS: traffic lights inside the window, native blur behind it.
    // Windows/Linux: the normal window frame, with the menu bar hidden.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset', vibrancy: 'under-window', visualEffectState: 'active' }
      : { autoHideMenuBar: true }),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      preload: path.join(__dirname, 'lib', 'preload.js'),
    },
  })

  mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'), { query: { api: String(API_PORT) } })

  // Open external web links in the system browser, not in Electron.
  // Non-web schemes are dropped rather than handed to the OS.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  // The window only ever shows the player. A link dragged onto it (or anything else
  // that tries to load another page in it) is stopped; a reload of the player is not.
  const playerPage = pathToFileURL(path.join(__dirname, 'app', 'index.html')).href
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!isSamePage(url, playerPage)) e.preventDefault()
  })

  mainWindow.on('closed', () => { mainWindow = null; closeLyricsWindow({ remember: false }); refreshPlayerControls() })
  mainWindow.webContents.once('did-finish-load', () => {
    checkForUpdate()
    if (lyricsPrefs().open) openLyricsWindow()
  })
  // A reloaded page starts with the button off: tell it whether 桌面歌词 is open.
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow?.webContents.send('desktop-lyrics:open', !!lyricsWindow)
  })
  // The page itself died (out of memory, a graphics fault): load it again rather than leave
  // an empty window. It opens where the music was. Not for ever, if it keeps dying.
  mainWindow.webContents.on('render-process-gone', (_e, { reason }) => {
    if (quitting || reason === 'clean-exit') return
    const now = Date.now(), delay = apiRestartDelay(pageCrashes, now)
    pageCrashes.push(now)
    console.error(`[App] the page stopped (${reason})${delay == null ? '; not loading it again' : ''}`)
    if (delay != null) setTimeout(() => { if (!quitting) mainWindow?.webContents.reload() }, delay)
  })
  refreshPlayerControls()
  // Windows drops the thumbnail buttons when the window is hidden and shown again.
  mainWindow.on('show', refreshPlayerControls)
}

// ── 桌面歌词: a floating lyric line over other apps ─────────────────────
// A frameless, transparent, always-on-top window. The player sends it the
// sung line; it draws the karaoke fill itself. Unlocked it can be dragged
// anywhere; locked, clicks go through it to whatever is underneath. Its place,
// lock, text size and whether it was open are remembered between starts.
let lyricsWindow = null
const LYRICS_PREFS = () => path.join(app.getPath('userData'), 'desktop-lyrics.json')
let _lyricsPrefs = null
function lyricsPrefs() {
  if (!_lyricsPrefs) {
    try { _lyricsPrefs = JSON.parse(fs.readFileSync(LYRICS_PREFS(), 'utf8')) || {} } catch { _lyricsPrefs = {} }
  }
  return _lyricsPrefs
}
function saveLyricsPrefs(patch) {
  _lyricsPrefs = { ...lyricsPrefs(), ...patch }
  try { fs.writeFileSync(LYRICS_PREFS(), JSON.stringify(_lyricsPrefs)) } catch { /* read-only profile: not remembered */ }
}
function sendLyricsState() {
  const p = lyricsPrefs()
  lyricsWindow?.webContents.send('desktop-lyrics:state', { locked: p.locked === true, scale: p.scale || 1 })
}
function applyLyricsLock() {
  if (!lyricsWindow) return
  const locked = lyricsPrefs().locked === true
  lyricsWindow.setIgnoreMouseEvents(locked, { forward: true })
  sendLyricsState()
}
function openLyricsWindow() {
  if (lyricsWindow) { lyricsWindow.showInactive(); return }
  const near = mainWindow ? screen.getDisplayMatching(mainWindow.getBounds()) : screen.getPrimaryDisplay()
  const bounds = restoreLyricsBounds(lyricsPrefs().bounds, screen.getAllDisplays().map(d => d.workArea), near.workArea)
  lyricsWindow = new BrowserWindow({
    ...bounds,
    minWidth: 320, minHeight: 80, maxHeight: 600,
    frame: false, transparent: true, hasShadow: false, resizable: true,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, minimizable: false, maximizable: false,
    show: false, backgroundColor: '#00000000', title: '桌面歌词',
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      preload: path.join(__dirname, 'lib', 'lyrics-preload.js'),
    },
  })
  // Above full-screen apps and on every desktop, like a subtitle.
  lyricsWindow.setAlwaysOnTop(true, 'screen-saver')
  lyricsWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  lyricsWindow.loadFile(path.join(__dirname, 'app', 'desktop-lyrics.html'))
  lyricsWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  lyricsWindow.webContents.on('will-navigate', e => e.preventDefault())
  lyricsWindow.once('ready-to-show', () => { applyLyricsLock(); lyricsWindow?.showInactive() })
  // 'move'/'resize' fire on every platform ('moved' is macOS and Windows only);
  // write once the window has settled, and once more as it closes.
  let settle = null
  const remember = () => { if (lyricsWindow && !lyricsWindow.isDestroyed()) saveLyricsPrefs({ bounds: lyricsWindow.getBounds() }) }
  const rememberSoon = () => { clearTimeout(settle); settle = setTimeout(remember, 300) }
  lyricsWindow.on('move', rememberSoon)
  lyricsWindow.on('resize', rememberSoon)
  lyricsWindow.on('close', () => { clearTimeout(settle); remember() })
  lyricsWindow.on('closed', () => {
    lyricsWindow = null
    mainWindow?.webContents.send('desktop-lyrics:open', false)
    refreshPlayerControls()
  })
  saveLyricsPrefs({ open: true })
  mainWindow?.webContents.send('desktop-lyrics:open', true)
  refreshPlayerControls()
}
function closeLyricsWindow({ remember = true } = {}) {
  if (remember) saveLyricsPrefs({ open: false })
  if (lyricsWindow && !lyricsWindow.isDestroyed()) lyricsWindow.close()
}
const fromMain = e => mainWindow && e.sender === mainWindow.webContents
const fromLyrics = e => lyricsWindow && e.sender === lyricsWindow.webContents
ipcMain.on('desktop-lyrics:set-open', (e, open) => {
  if (!fromMain(e) && !fromLyrics(e)) return
  if (open === true) openLyricsWindow()
  else closeLyricsWindow()
})
ipcMain.on('desktop-lyrics:update', (e, payload) => {
  if (!fromMain(e) || !lyricsWindow) return
  const clean = sanitizeLyricsUpdate(payload)
  if (clean) lyricsWindow.webContents.send('desktop-lyrics:update', clean)
})
ipcMain.on('desktop-lyrics:lock', (e, locked) => {
  if (!fromLyrics(e)) return
  saveLyricsPrefs({ locked: locked === true })
  applyLyricsLock()
})
ipcMain.on('desktop-lyrics:hover-controls', (e, over) => {
  if (!fromLyrics(e) || lyricsPrefs().locked !== true) return
  lyricsWindow.setIgnoreMouseEvents(over !== true, { forward: true })
})
ipcMain.on('desktop-lyrics:scale', (e, scale) => {
  if (!fromLyrics(e) || !Number.isFinite(scale)) return
  saveLyricsPrefs({ scale: Math.min(Math.max(Math.round(scale * 10) / 10, 0.6), 2) })
  sendLyricsState()
})

// ── Player controls outside the window ───────────────────────────────
// macOS: right-click Nebula in the Dock for play/pause, next, previous and
// 桌面歌词. Windows: the same three buttons under the taskbar thumbnail.
// The page reports what is playing; a click sends the page a command.
let player = { title: '', artist: '', playing: false, hasSong: false }
const thumbIcons = {}
function thumbIcon(name) {
  if (!thumbIcons[name]) thumbIcons[name] = nativeImage.createFromPath(path.join(__dirname, 'app', 'icons', `thumb-${name}.png`))
  return thumbIcons[name]
}
function sendPlayerCommand(cmd) {
  if (!PLAYER_COMMANDS.includes(cmd)) return
  if (cmd === 'lyrics') { if (lyricsWindow) closeLyricsWindow(); else openLyricsWindow(); return }
  mainWindow?.webContents.send('player:command', cmd)
}
function refreshPlayerControls() {
  if (app.dock) {
    const template = dockMenuItems(player, !!lyricsWindow).map(i =>
      i.type === 'separator' ? i : { label: i.label, enabled: i.enabled !== false && (!!mainWindow || !i.cmd), click: i.cmd ? () => sendPlayerCommand(i.cmd) : undefined })
    app.dock.setMenu(Menu.buildFromTemplate(template))
  }
  if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setThumbarButtons === 'function') {
    try {
      mainWindow.setThumbarButtons(thumbarButtons(player).map(b => ({ icon: thumbIcon(b.icon), tooltip: b.tooltip, flags: b.flags, click: () => sendPlayerCommand(b.cmd) })))
    } catch { /* not supported on this system */ }
  }
}
ipcMain.on('player:update', (e, update) => {
  if (!fromMain(e)) return
  const next = sanitizePlayerUpdate(update)
  if (!next || JSON.stringify(next) === JSON.stringify(player)) return
  player = next
  refreshPlayerControls()
})

// ── "A newer version is available" notice ────────────────────────────
// Packaged builds ask GitHub once per start for the latest release tag and,
// if it is newer, show a small notice that links to the download page.
// Nothing is downloaded or installed; any failure is silent.
const RELEASES_API = 'https://api.github.com/repos/alexwang-engineering/music-planet/releases/latest'
const RELEASES_PAGE = 'https://github.com/alexwang-engineering/music-planet/releases/latest'
async function checkForUpdate() {
  if (!app.isPackaged && !process.env.NEBULA_UPDATE_CHECK) return
  try {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 6000)
    const res = await net.fetch(RELEASES_API, { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } })
    clearTimeout(timer)
    if (!res.ok) return
    const tag = (await res.json()).tag_name
    const v = parseVersion(tag)                      // digits only, so safe to pass to the page
    if (!v || !isNewerVersion(tag, app.getVersion())) return
    const info = JSON.stringify({ version: v.join('.'), url: RELEASES_PAGE })
    mainWindow?.webContents.executeJavaScript(`window.__nebulaUpdate && window.__nebulaUpdate(${info})`).catch(() => {})
  } catch { /* offline, rate-limited, blocked: say nothing */ }
}

// ── App lifecycle ────────────────────────────────────────────────────
// One Nebula at a time. Opening it again (a second click on Windows or Linux, a
// shortcut, `open -n`) brings this window forward instead of starting a second
// player with its own music service on another port.
const firstInstance = app.requestSingleInstanceLock()
if (!firstInstance) app.quit()
app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
})

app.whenReady().then(async () => {
  if (!firstInstance) return
  try { API_PORT = await pickApiPort(3000) } catch { /* keep 3000 */ }
  if (API_PORT !== 3000) console.warn(`[App] port 3000 is in use by another program; the music service uses ${API_PORT}`)
  startApiServer()

  try {
    await waitForApi({ port: API_PORT })
    console.log(`[App] API ready on :${API_PORT}`)
  } catch (e) {
    // Not fatal — app shows "start API" message itself
    console.warn('[App] API did not respond in time; opening anyway')
  }

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Nebula has one window and nothing to do without it (no tray, no background playback), so
// closing the window quits the app on every platform — including macOS, where apps usually stay
// in the Dock. Otherwise the app and its local API server keep running after the red button.
app.on('window-all-closed', () => {
  app.quit()
})

app.on('will-quit', () => {
  quitting = true
  if (apiProcess) {
    apiProcess.kill('SIGTERM')
    apiProcess = null
  }
})
