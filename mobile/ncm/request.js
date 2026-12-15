// In-app version of NeteaseCloudMusicApi's util/request.js for the iPhone build.
//
// The desktop app runs NeteaseCloudMusicApi as a local Node service. iOS cannot run
// that service, so the phone app runs the same API modules inside the web view and
// sends their requests through a "transport" (on iOS: Capacitor's native HTTP, which
// may set Cookie / Referer / User-Agent and is not subject to CORS).
//
// The request building below mirrors NeteaseCloudMusicApi's util/request.js at the
// version in package-lock.json (4.34.1): weapi / eapi / api crypto, cookie handling,
// the server-issued NMTID, the client headers. Proxies, PAC files and the
// encrypted-response (e_r) path are left out: the player never uses them.
'use strict'

const encrypt = require('NeteaseCloudMusicApi/util/crypto.js')
const CryptoJS = require('crypto-js')
const { cookieToJson, cookieObjToString, toBoolean, hasCookie, getCookieHeader } = require('NeteaseCloudMusicApi/util/index.js')
const { APP_CONF } = require('NeteaseCloudMusicApi/util/config.json')

const DOMAIN = APP_CONF.domain
const API_DOMAIN = APP_CONF.apiDomain
const EAPI_DOMAIN = APP_CONF.eapiDomain
const OSX_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const SPECIAL_STATUS_CODES = new Set([201, 302, 400, 502, 800, 801, 802, 803])

const osMap = {
  pc: { os: 'pc', appver: '3.1.17.204416', osver: 'Microsoft-Windows-10-Professional-build-19045-64bit', channel: 'netease' },
  linux: { os: 'linux', appver: '1.2.1.0428', osver: 'Deepin 20.9', channel: 'netease' },
  android: { os: 'android', appver: '8.20.20.231215173437', osver: '14', channel: 'xiaomi' },
  iphone: { os: 'iPhone OS', appver: '9.0.90', osver: '16.2', channel: 'distribution' },
  osx: { os: 'osx', appver: '3.1.10.5100', osver: '15.5', channel: 'netease' },
}
const userAgentMap = {
  weapi: { pc: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0' },
  linuxapi: { linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36' },
  api: {
    pc: 'Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Chrome/91.0.4472.164 NeteaseMusicDesktop/3.1.29.205117',
    android: 'NeteaseMusic/9.5.61.260802021928(9005061);Dalvik/2.1.0 (Linux; U; Android 12; HBN-AL00 Build/cd737a2.0)',
    iphone: 'NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)',
  },
}
const chooseUserAgent = (crypto, uaType = 'pc') => (userAgentMap[crypto] && userAgentMap[crypto][uaType]) || ''

const WNMCID = (() => {
  const chars = 'abcdefghijklmnopqrstuvwxyz'
  let s = ''
  for (let i = 0; i < 6; i++) s += chars.charAt(Math.floor(Math.random() * chars.length))
  return `${s}.${Date.now()}.01.0`
})()

// NetEase issues NMTID on the first eapi request sent without one; reuse it after.
let NMTID = ''
let NMTID_RETRIES_LEFT = 3

// Identity of this install: set by the client once the anonymous registration ran.
const identity = { anonymousToken: '', deviceId: '' }
function setIdentity(next) { Object.assign(identity, next) }

let transport = null
function setTransport(fn) { transport = fn }

function processCookieObject(cookie, crypto) {
  const nuid = CryptoJS.lib.WordArray.random(32).toString()
  const os = osMap[cookie.os] || osMap.pc
  const out = {
    ...cookie,
    __remember_me: 'true',
    ntes_kaola_ad: '1',
    _ntes_nuid: cookie._ntes_nuid || nuid,
    _ntes_nnid: cookie._ntes_nnid || `${nuid},${Date.now()}`,
    WNMCID: cookie.WNMCID || WNMCID,
    WEVNSM: cookie.WEVNSM || '1.0.0',
    osver: cookie.osver || os.osver,
    deviceId: cookie.deviceId || identity.deviceId,
    os: cookie.os || os.os,
    channel: cookie.channel || os.channel,
    appver: cookie.appver || os.appver,
  }
  if (cookie.NMTID) out.NMTID = cookie.NMTID
  else if (NMTID) out.NMTID = NMTID
  else if (NMTID_RETRIES_LEFT <= 0 || crypto !== 'eapi') out.NMTID = '00O' + CryptoJS.lib.WordArray.random(19).toString()
  if (!out.MUSIC_U) out.MUSIC_A = out.MUSIC_A || identity.anonymousToken
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out
}

const createHeaderCookie = (header) => Object.keys(header)
  .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(header[k] ?? ''))
  .join('; ')

const generateRequestId = () => `${Date.now()}_${Math.floor(Math.random() * 1000).toString().padStart(4, '0')}`

// iOS folds every Set-Cookie of a response into one comma-separated header. Split it
// back into cookies without breaking "Expires=Thu, 01 Jan 2030 …" dates.
function splitSetCookie(value) {
  if (!value) return []
  if (Array.isArray(value)) return value.flatMap(splitSetCookie)
  return String(value).split(/,\s*(?=[^;=,\s]+=)/).map((s) => s.trim()).filter(Boolean)
}

function headerValue(headers, name) {
  if (!headers) return undefined
  const want = name.toLowerCase()
  for (const k of Object.keys(headers)) if (k.toLowerCase() === want) return headers[k]
  return undefined
}

// Build the request exactly like NeteaseCloudMusicApi does. Exported for tests.
function buildRequest(uri, data, options) {
  const headers = options.headers ? { ...options.headers } : {}
  const ip = options.realIP || options.ip || ''
  if (ip) {
    headers['X-Real-IP'] = ip
    headers['X-Forwarded-For'] = ip
  }
  let crypto = options.crypto
  if (!crypto) crypto = APP_CONF.encrypt ? 'eapi' : 'api'
  let cookie = hasCookie(options.cookie) ? options.cookie : getCookieHeader(options.headers)
  if (!hasCookie(cookie)) cookie = {}
  if (typeof cookie === 'string') cookie = cookieToJson(cookie)
  cookie = processCookieObject(cookie, crypto)
  for (const name of Object.keys(headers)) if (name.toLowerCase() === 'cookie') delete headers[name]
  headers.Cookie = cookieObjToString(cookie)
  const csrfToken = cookie.__csrf || ''
  const body = { ...data }
  body.e_r = false
  let url = ''
  let form = {}

  if (crypto === 'weapi') {
    headers.Referer = options.domain || DOMAIN
    headers['User-Agent'] = options.ua || chooseUserAgent('weapi')
    body.csrf_token = csrfToken
    form = encrypt.weapi(body)
    url = (options.domain || DOMAIN) + '/weapi/' + uri.substr(5)
  } else if (crypto === 'linuxapi') {
    headers['User-Agent'] = options.ua || chooseUserAgent('linuxapi', 'linux')
    form = encrypt.linuxapi({ method: 'POST', url: (options.domain || DOMAIN) + uri, params: body })
    url = (options.domain || DOMAIN) + '/api/linux/forward'
  } else if (crypto === 'eapi' || crypto === 'api') {
    const header = {
      osver: cookie.osver,
      deviceId: cookie.deviceId,
      os: cookie.os,
      appver: cookie.appver,
      versioncode: cookie.versioncode || '140',
      mobilename: cookie.mobilename || '',
      buildver: cookie.buildver || Date.now().toString().substr(0, 10),
      resolution: cookie.resolution || '1920x1080',
      __csrf: csrfToken,
      channel: cookie.channel,
      requestId: generateRequestId(),
      ...(options.checkToken ? { 'X-antiCheatToken': APP_CONF.checkToken } : {}),
    }
    if (cookie.MUSIC_U) header.MUSIC_U = cookie.MUSIC_U
    if (cookie.MUSIC_A) header.MUSIC_A = cookie.MUSIC_A
    if (crypto === 'eapi' && cookie.NMTID) header.NMTID = cookie.NMTID
    headers.Cookie = createHeaderCookie(header)
    headers['User-Agent'] = options.ua || (cookie.os === 'osx' ? OSX_UA : chooseUserAgent('api', 'iphone'))
    if (crypto === 'eapi') {
      body.header = header
      form = encrypt.eapi(uri, body)
      url = (options.domain || EAPI_DOMAIN) + '/eapi/' + uri.substr(5)
    } else {
      url = (options.domain || API_DOMAIN) + uri
      form = body
    }
  } else {
    throw new Error('Unknown crypto: ' + crypto)
  }
  headers['Content-Type'] = 'application/x-www-form-urlencoded'
  return { method: 'POST', url, headers, data: new URLSearchParams(form).toString(), crypto, sentNMTID: !!cookie.NMTID }
}

// Same contract as NeteaseCloudMusicApi's createRequest: resolves
// { status, body, cookie[] } on status 200, rejects with that shape otherwise.
async function createRequest(uri, data, options) {
  const answer = { status: 500, body: {}, cookie: [] }
  if (!transport) {
    answer.status = 502
    answer.body = { code: 502, msg: 'No network transport' }
    throw answer
  }
  const { crypto, sentNMTID, ...req } = buildRequest(uri, data, options)
  let res
  try {
    res = await transport(req)
  } catch (err) {
    answer.status = 502
    answer.body = { code: 502, msg: (err && err.message) || String(err) }
    throw answer
  }
  answer.cookie = splitSetCookie(headerValue(res.headers, 'set-cookie'))
    .map((x) => x.replace(/\s*Domain=[^(;|$)]+;*/, ''))
  if (crypto === 'eapi' && !NMTID && NMTID_RETRIES_LEFT > 0 && !sentNMTID) {
    NMTID_RETRIES_LEFT--
    for (const x of answer.cookie) {
      const m = x.match(/(?:^|;\s*)NMTID=([^;]+)/)
      if (m) NMTID = m[1]
    }
  }
  try {
    answer.body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
    if (answer.body.code) answer.body.code = Number(answer.body.code)
    answer.status = Number(answer.body.code || res.status)
    if (SPECIAL_STATUS_CODES.has(answer.body.code)) answer.status = 200
  } catch (_) {
    answer.body = res.data
    answer.status = res.status
  }
  answer.status = answer.status > 100 && answer.status < 600 ? answer.status : 400
  if (answer.status === 200) return answer
  throw answer
}

module.exports = { createRequest, buildRequest, setTransport, setIdentity, splitSetCookie, toBoolean }
