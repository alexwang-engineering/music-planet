// Pure helpers used by main.js, kept free of Electron imports so they can be
// unit-tested with plain Node (see test/main-helpers.test.js).
const http = require('http')
const net = require('net')

// Redacts the NetEase login cookie from API server log lines before they are
// printed, so session tokens never reach the terminal or crash logs.
function sanitizeApiLog(chunk) {
  return chunk
    .toString()
    .split(/\r?\n/)
    .map(line => line.replace(/([?&]cookie=).*/i, '$1[redacted]'))
    .filter(Boolean)
    .join('\n')
}

// Only web links may leave the app. Anything else (file:, javascript:,
// custom schemes) could launch local programs through shell.openExternal.
function isSafeExternalUrl(url) {
  try {
    const { protocol } = new URL(url)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

// Is `url` the player's own page (a reload, whatever its ?query or #hash)? The main
// window never shows anything else: a link dragged onto it would otherwise load
// that page in place of the player, with the preload bridge still attached.
function isSamePage(url, pageUrl) {
  try {
    const a = new URL(url), b = new URL(pageUrl)
    return a.protocol === b.protocol && a.host === b.host && a.pathname === b.pathname
  } catch {
    return false
  }
}

// Polls the local API until it answers any HTTP response, or gives up.
function waitForApi({ port, retries = 40, delay = 400 }) {
  return new Promise((resolve, reject) => {
    const attempt = () => {
      http.get(`http://127.0.0.1:${port}/search?keywords=test&limit=1`, res => {
        res.resume()
        resolve()
      }).on('error', () => {
        if (retries-- <= 0) return reject(new Error('API did not start'))
        setTimeout(attempt, delay)
      })
    }
    attempt()
  })
}

// Release tag ("v1.2.0" or "1.2.0") → [1, 2, 0], or null if it is not a plain version.
function parseVersion(tag) {
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(tag || '').trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

// True only when `latest` is a well-formed version strictly newer than `current`.
function isNewerVersion(latest, current) {
  const a = parseVersion(latest), b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i] }
  return false
}

// True when something already accepts connections on 127.0.0.1:port.
function isPortTaken(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const sock = net.connect({ port, host })
    const done = taken => { sock.destroy(); resolve(taken) }
    sock.setTimeout(800, () => done(false))
    sock.once('connect', () => done(true))
    sock.once('error', () => done(false))
  })
}

// A free local port: `preferred` when nothing is on it, otherwise one the OS hands out.
// Another program on port 3000 (a web dev server, say) must not be mistaken for
// Nebula's music service: it would never answer, and it would receive the login cookie.
async function pickApiPort(preferred = 3000, host = '127.0.0.1') {
  if (!(await isPortTaken(preferred, host))) return preferred
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, host, () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}


// ── 桌面歌词 window ──────────────────────────────────────────────────
// Default place: centred near the bottom of the screen the app is on.
function defaultLyricsBounds(workArea, width = 860, height = 150) {
  const w = Math.min(width, workArea.width - 40)
  return {
    x: Math.round(workArea.x + (workArea.width - w) / 2),
    y: Math.round(workArea.y + workArea.height - height - 60),
    width: w,
    height,
  }
}

// A saved place is used only if most of the window would still be on one of
// the screens (a display may have been unplugged since); otherwise the default.
function restoreLyricsBounds(saved, workAreas, fallbackArea) {
  const ok = saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isFinite) &&
    saved.width >= 320 && saved.height >= 80 && saved.width <= 4000 && saved.height <= 600
  if (ok) {
    for (const a of workAreas) {
      const ix = Math.max(0, Math.min(saved.x + saved.width, a.x + a.width) - Math.max(saved.x, a.x))
      const iy = Math.max(0, Math.min(saved.y + saved.height, a.y + a.height) - Math.max(saved.y, a.y))
      if (ix * iy >= 0.6 * saved.width * saved.height) {
        return { x: Math.round(saved.x), y: Math.round(saved.y), width: Math.round(saved.width), height: Math.round(saved.height) }
      }
    }
  }
  return defaultLyricsBounds(fallbackArea)
}

// What the player may send to the lyrics window. Everything else is dropped,
// strings are capped, and numbers must be finite, so a bad message cannot grow
// the window's memory or reach it as anything but plain data.
const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
function sanitizeLyricsUpdate(u) {
  if (!u || typeof u !== 'object') return null
  const words = Array.isArray(u.words)
    ? u.words.slice(0, 200).map(w => ({ time: num(w?.time), end: num(w?.end), text: str(w?.text, 80) }))
    : []
  const colours = Array.isArray(u.colours) ? u.colours.slice(0, 3).map(c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff')) : []
  return {
    text: str(u.text), sub: str(u.sub), words, colours,
    t: num(u.t), rate: Math.min(Math.max(num(u.rate) || 1, 0.25), 4), playing: u.playing === true,
    hint: str(u.hint, 80),
  }
}

// ── Dock menu (macOS) and taskbar thumbnail buttons (Windows) ───────────
// The player tells the main process what is playing; these turn that into
// menu items and buttons. Each item carries a command the page understands.
const PLAYER_COMMANDS = ['play-pause', 'next', 'prev', 'lyrics']

function sanitizePlayerUpdate(u) {
  if (!u || typeof u !== 'object') return null
  return { title: str(u.title, 120).replace(/\s+/g, ' ').trim(), artist: str(u.artist, 120).replace(/\s+/g, ' ').trim(), playing: u.playing === true, hasSong: u.hasSong === true }
}

/** Dock menu items: what is playing (greyed), then play/pause, next, previous, and 桌面歌词. */
function dockMenuItems(player, lyricsOpen) {
  const p = player || { title: '', artist: '', playing: false, hasSong: false }
  const items = []
  if (p.hasSong && p.title) items.push({ label: p.artist ? `${p.title} — ${p.artist}` : p.title, enabled: false }, { type: 'separator' })
  items.push(
    { label: p.playing ? '暂停' : '播放', cmd: 'play-pause', enabled: p.hasSong },
    { label: '下一首', cmd: 'next', enabled: p.hasSong },
    { label: '上一首', cmd: 'prev', enabled: p.hasSong },
    { type: 'separator' },
    { label: lyricsOpen ? '关闭桌面歌词' : '打开桌面歌词', cmd: 'lyrics' },
  )
  return items
}

/** Taskbar thumbnail buttons, left to right. icon names a file in app/icons (thumb-<icon>.png). */
function thumbarButtons(player) {
  const p = player || {}
  const flags = p.hasSong ? [] : ['disabled']
  return [
    { icon: 'prev', tooltip: '上一首', cmd: 'prev', flags },
    { icon: p.playing ? 'pause' : 'play', tooltip: p.playing ? '暂停' : '播放', cmd: 'play-pause', flags },
    { icon: 'next', tooltip: '下一首', cmd: 'next', flags },
  ]
}

// The music service (a child process) restarts when it stops unexpectedly: soon at first,
// then waiting longer, and not at all after `max` stops within `windowMs` (something is
// wrong that a restart will not fix). `stops` are the times of earlier stops; returns the
// delay in ms before the next start, or null to give up.
function apiRestartDelay(stops, now, { max = 5, windowMs = 5 * 60 * 1000, base = 500, cap = 15000 } = {}) {
  const recent = (stops || []).filter(t => now - t < windowMs)
  if (recent.length >= max) return null
  return Math.min(cap, base * 2 ** recent.length)
}

module.exports = { apiRestartDelay, sanitizeApiLog, isSafeExternalUrl, isSamePage, waitForApi, parseVersion, isNewerVersion, isPortTaken, pickApiPort, defaultLyricsBounds, restoreLyricsBounds, sanitizeLyricsUpdate, PLAYER_COMMANDS, sanitizePlayerUpdate, dockMenuItems, thumbarButtons }
