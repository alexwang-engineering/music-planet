// The NetEase "API service" of the iPhone app: answers the same paths the player
// asks the desktop's local NeteaseCloudMusicApi for (/search?…, /song/url/v1?…),
// by running that package's own modules in the web view.
'use strict'

const { createRequest, setTransport, setIdentity } = require('./request.js')
const { cookieToJson } = require('NeteaseCloudMusicApi/util/index.js')

// Only the routes the player uses. Adding one = one line here.
const MODULES = {
  'cloudsearch': require('NeteaseCloudMusicApi/module/cloudsearch.js'),
  'search': require('NeteaseCloudMusicApi/module/search.js'),
  'song/url': require('NeteaseCloudMusicApi/module/song_url.js'),
  'song/url/v1': require('NeteaseCloudMusicApi/module/song_url_v1.js'),
  'song/detail': require('NeteaseCloudMusicApi/module/song_detail.js'),
  'lyric': require('NeteaseCloudMusicApi/module/lyric.js'),
  'lyric/new': require('NeteaseCloudMusicApi/module/lyric_new.js'),
  'like': require('NeteaseCloudMusicApi/module/like.js'),
  'top/song': require('NeteaseCloudMusicApi/module/top_song.js'),
  'login/status': require('NeteaseCloudMusicApi/module/login_status.js'),
  'login/refresh': require('NeteaseCloudMusicApi/module/login_refresh.js'),
  'login/qr/key': require('NeteaseCloudMusicApi/module/login_qr_key.js'),
  'login/qr/create': require('NeteaseCloudMusicApi/module/login_qr_create.js'),
  'login/qr/check': require('NeteaseCloudMusicApi/module/login_qr_check.js'),
  'login/cellphone': require('NeteaseCloudMusicApi/module/login_cellphone.js'),
  'logout': require('NeteaseCloudMusicApi/module/logout.js'),
  'user/playlist': require('NeteaseCloudMusicApi/module/user_playlist.js'),
  'playlist/track/all': require('NeteaseCloudMusicApi/module/playlist_track_all.js'),
  // 为你推荐
  'personal_fm': require('NeteaseCloudMusicApi/module/personal_fm.js'),
  'fm_trash': require('NeteaseCloudMusicApi/module/fm_trash.js'),
  'recommend/songs': require('NeteaseCloudMusicApi/module/recommend_songs.js'),
  'recommend/resource': require('NeteaseCloudMusicApi/module/recommend_resource.js'),
  'likelist': require('NeteaseCloudMusicApi/module/likelist.js'),
  // 热评
  'comment/music': require('NeteaseCloudMusicApi/module/comment_music.js'),
  // search shows the matching artist
  'artist/top/song': require('NeteaseCloudMusicApi/module/artist_top_song.js'),
}
const registerAnonymous = require('NeteaseCloudMusicApi/module/register_anonimous.js')

const STORE_KEY = 'nebula_ncm_identity'

// The desktop service forwards the caller's address as X-Real-IP, which for the
// desktop app is 127.0.0.1, i.e. nothing useful. Send none unless one is given.
let realIP = ''

let storage = null
let ready = null

function errorFor(status, body) {
  const err = new Error(`HTTP ${status}`)
  err.status = status
  err.body = body
  return err
}

function loadIdentity() {
  try { return JSON.parse(storage?.getItem(STORE_KEY) || 'null') || {} } catch (_) { return {} }
}

// NeteaseCloudMusicApi registers an anonymous visitor once at start-up and sends
// its MUSIC_A token with every logged-out request. Keep it across launches.
async function ensureIdentity() {
  const saved = loadIdentity()
  if (saved.anonymousToken && saved.deviceId) {
    setIdentity(saved)
    return
  }
  try {
    const res = await registerAnonymous({ cookie: {}, realIP: realIP || undefined }, createRequest)
    const token = cookieToJson(res.body.cookie || '').MUSIC_A
    const deviceId = globalThis.deviceId || ''
    if (token) {
      const id = { anonymousToken: token, deviceId }
      setIdentity(id)
      storage?.setItem(STORE_KEY, JSON.stringify(id))
    }
  } catch (_) {
    // Logged-out requests still work for most routes without the token; try again next launch.
  }
}

// transport({ method, url, headers, data }) -> { status, headers, data }
function init({ transport, storage: store = globalThis.localStorage, ip } = {}) {
  setTransport(transport)
  storage = store || null
  realIP = ip || ''
  ready = ensureIdentity()
  return ready
}

// path: "/song/url/v1?id=1&level=exhigh&cookie=MUSIC_U%3D…" (what the player builds).
// Resolves the JSON body the desktop service would send; rejects like a non-2xx answer.
async function call(path) {
  if (!ready) throw errorFor(502, { code: 502, msg: 'NetEase client not started' })
  await ready
  const u = new URL(path, 'http://nebula.invalid')
  const route = u.pathname.replace(/^\/+|\/+$/g, '')
  const mod = MODULES[route]
  if (!mod) throw errorFor(404, { code: 404, msg: `Unknown route /${route}` })
  const query = Object.fromEntries(u.searchParams)
  query.cookie = typeof query.cookie === 'string' ? cookieToJson(query.cookie) : {}
  if (realIP) query.realIP = realIP
  delete query.domain   // never let a path redirect requests that carry the login cookie
  let res
  try {
    res = await mod(query, createRequest)
  } catch (e) {
    if (e && typeof e === 'object' && 'status' in e && 'body' in e) throw errorFor(e.status, e.body)
    throw errorFor(502, { code: 502, msg: (e && e.message) || String(e) })
  }
  const status = Number(res?.status) || 200
  if (status < 200 || status >= 300) throw errorFor(status, res?.body)
  return upgradeToHttps(res.body)
}

// NetEase still hands out some http:// song and cover links; iOS only loads https in
// the app, and NetEase's CDNs serve the same files over https.
const NETEASE_HOST = /^http:\/\/([a-z0-9-]+\.)*(126\.net|127\.net|163\.com)(?=[/:?#]|$)/i
function upgradeToHttps(value) {
  if (typeof value === 'string') return NETEASE_HOST.test(value) ? 'https://' + value.slice(7) : value
  if (Array.isArray(value)) return value.map(upgradeToHttps)
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) value[k] = upgradeToHttps(value[k])
  }
  return value
}

module.exports = { init, call, MODULES, upgradeToHttps }
