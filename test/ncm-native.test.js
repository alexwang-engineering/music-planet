// The iPhone app's in-app NetEase client (mobile/ncm), with a fake network.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { eapiReqDecrypt } = require('NeteaseCloudMusicApi/util/crypto.js')
const { buildRequest, splitSetCookie, setIdentity } = require('../mobile/ncm/request.js')
const client = require('../mobile/ncm/client.js')

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }
}

// Answers like NetEase: records every request, replies by URL.
function fakeNetEase(routes) {
  const seen = []
  const transport = async (req) => {
    seen.push(req)
    for (const [needle, reply] of Object.entries(routes)) {
      if (req.url.includes(needle)) {
        const r = typeof reply === 'function' ? reply(req) : reply
        return { status: r.status || 200, headers: r.headers || {}, data: JSON.stringify(r.body) }
      }
    }
    return { status: 404, headers: {}, data: '{"code":404}' }
  }
  return { transport, seen }
}

const KNOWN_ID = JSON.stringify({ anonymousToken: 'ANON', deviceId: 'DEV' })

test('weapi requests go to music.163.com with encrypted params and a browser referer', () => {
  setIdentity({ anonymousToken: 'ANON', deviceId: 'DEV' })
  const r = buildRequest('/api/v3/song/detail', { c: '[{"id":1}]' }, { crypto: 'weapi', cookie: {} })
  assert.equal(r.url, 'https://music.163.com/weapi/v3/song/detail')
  assert.equal(r.headers.Referer, 'https://music.163.com')
  assert.match(r.headers.Cookie, /MUSIC_A=ANON/)
  const form = new URLSearchParams(r.data)
  assert.ok(form.get('params').length > 20)
  assert.match(form.get('encSecKey'), /^[0-9a-f]{256}$/)
  assert.equal(r.headers['Content-Type'], 'application/x-www-form-urlencoded')
})

test('eapi requests carry the iPhone client header and decrypt back to the data', () => {
  setIdentity({ anonymousToken: 'ANON', deviceId: 'DEV' })
  const r = buildRequest('/api/song/lyric', { id: 42 }, { crypto: '', cookie: { MUSIC_U: 'LOGGED' } })
  assert.equal(r.url, 'https://interfacepc.music.163.com/eapi/song/lyric')
  assert.match(r.headers['User-Agent'], /iPhone/)
  assert.match(r.headers.Cookie, /MUSIC_U=LOGGED/)
  assert.doesNotMatch(r.headers.Cookie, /MUSIC_A=/)
  const dec = eapiReqDecrypt(new URLSearchParams(r.data).get('params'))
  assert.equal(dec.url, '/api/song/lyric')
  assert.equal(dec.data.id, 42)
  assert.equal(dec.data.header.os, 'pc')
})

test('cookies folded into one Set-Cookie header split back without breaking dates', () => {
  const folded = 'MUSIC_U=abc; Expires=Thu, 01 Jan 2030 00:00:00 GMT; Path=/, __csrf=def; Path=/; HttpOnly, NMTID=x'
  assert.deepEqual(splitSetCookie(folded), [
    'MUSIC_U=abc; Expires=Thu, 01 Jan 2030 00:00:00 GMT; Path=/',
    '__csrf=def; Path=/; HttpOnly',
    'NMTID=x',
  ])
  assert.deepEqual(splitSetCookie(undefined), [])
})

test('first launch registers an anonymous visitor once and remembers it', async () => {
  const net = fakeNetEase({
    '/weapi/register/anonimous': {
      body: { code: 200 },
      headers: { 'set-cookie': 'MUSIC_A=TOKEN123; Path=/; Domain=.music.163.com' },
    },
    '/eapi/cloudsearch/pc': { body: { code: 200, result: { songs: [] } } },
  })
  const storage = memoryStorage()
  await client.init({ transport: net.transport, storage, ip: '116.25.1.2' })
  const saved = JSON.parse(storage.map.get('nebula_ncm_identity'))
  assert.equal(saved.anonymousToken, 'TOKEN123')
  assert.match(saved.deviceId, /^[0-9A-F]{52}$/)

  await client.call('/cloudsearch?keywords=x&limit=30&type=1')
  const search = net.seen.find((r) => r.url.includes('cloudsearch'))
  assert.match(search.headers.Cookie, /MUSIC_A=TOKEN123/)
  assert.equal(search.headers['X-Real-IP'], '116.25.1.2')

  const net2 = fakeNetEase({ '/eapi/cloudsearch/pc': { body: { code: 200 } } })
  await client.init({ transport: net2.transport, storage })
  await client.call('/cloudsearch?keywords=y')
  assert.equal(net2.seen.filter((r) => r.url.includes('anonimous')).length, 0)
})

test('routes, the ?cookie= login and https song links match the desktop service', async () => {
  const net = fakeNetEase({
    '/eapi/song/enhance/player/url/v1': {
      body: { code: 200, data: [{ id: 7, url: 'http://m701.music.126.net/a/b.mp3', freeTrialInfo: null }] },
    },
  })
  await client.init({ transport: net.transport, storage: memoryStorage({ nebula_ncm_identity: KNOWN_ID }) })
  const body = await client.call('/song/url/v1?id=7&level=exhigh&cookie=' + encodeURIComponent('MUSIC_U=SECRET; __csrf=tok'))
  assert.equal(body.data[0].url, 'https://m701.music.126.net/a/b.mp3')
  const dec = eapiReqDecrypt(new URLSearchParams(net.seen[0].data).get('params'))
  assert.equal(dec.data.level, 'exhigh')
  assert.match(net.seen[0].headers.Cookie, /MUSIC_U=SECRET/)
  assert.match(net.seen[0].headers.Cookie, /__csrf=tok/)
  assert.equal(client.upgradeToHttps('http://example.com/x'), 'http://example.com/x')
})

test('QR login check hands the login cookies back in the body', async () => {
  const net = fakeNetEase({
    '/eapi/login/qrcode/client/login': {
      body: { code: 803, message: '授权登陆成功' },
      headers: { 'Set-Cookie': 'MUSIC_U=NEW; Path=/, __csrf=c; Path=/' },
    },
  })
  await client.init({ transport: net.transport, storage: memoryStorage({ nebula_ncm_identity: KNOWN_ID }) })
  const body = await client.call('/login/qr/check?key=k&timestamp=1')
  assert.equal(body.code, 803)
  assert.match(body.cookie, /MUSIC_U=NEW/)
  assert.match(body.cookie, /__csrf=c/)
})

test('QR code image is made in the app', async () => {
  await client.init({ transport: fakeNetEase({}).transport, storage: memoryStorage({ nebula_ncm_identity: KNOWN_ID }) })
  const body = await client.call('/login/qr/create?key=abc&qrimg=true')
  assert.equal(body.data.qrurl, 'https://music.163.com/login?codekey=abc')
  assert.match(body.data.qrimg, /^data:image\/png;base64,/)
})

test('NetEase refusals and unknown routes reject with status and reason', async () => {
  const net = fakeNetEase({ '/weapi/w/nuser/account/get': { body: { code: 301, msg: '需要登录' } } })
  await client.init({ transport: net.transport, storage: memoryStorage({ nebula_ncm_identity: KNOWN_ID }) })
  await assert.rejects(client.call('/login/status?timestamp=1'), (e) => e.message === 'HTTP 301' && e.body.msg === '需要登录')
  await assert.rejects(client.call('/user/delete/everything'), /HTTP 404/)
  const down = async () => { throw new Error('offline') }
  await client.init({ transport: down, storage: memoryStorage({ nebula_ncm_identity: KNOWN_ID }) })
  await assert.rejects(client.call('/top/song?type=0'), (e) => e.message === 'HTTP 502' && e.body.msg === 'offline')
})

test('every NetEase route the player calls is served in the iPhone app', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const appDir = path.join(__dirname, '..', 'app')
  const files = fs.readdirSync(appDir).filter((f) => /\.(html|js)$/.test(f)).map((f) => path.join(appDir, f))
  const used = new Set()
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/(?:\bapi\(\s*|\bpath:\s*)[`'"]\/([a-z0-9_/]+)/gi)) used.add(m[1].replace(/\/+$/, ''))
  }
  assert.ok(used.size >= 10, `found only ${used.size} routes`)
  const missing = [...used].filter((r) => !client.MODULES[r])
  assert.deepEqual(missing, [], 'add these to MODULES in mobile/ncm/client.js')
})
