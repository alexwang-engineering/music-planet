// Live check of the iPhone app's NetEase client against the real NetEase servers,
// using the same request code the app runs, with Node's fetch as the transport.
// Run in CI (the build sandbox can't reach music.163.com):  node mobile/ci/live-check.mjs
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const client = require('../ncm/client.js')

const store = new Map()
const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }

async function nodeTransport({ method, url, headers, data }) {
  const res = await fetch(url, { method, headers, body: data, signal: AbortSignal.timeout(20000) })
  return {
    status: res.status,
    // iOS hands every Set-Cookie over as one comma-joined header; do the same here.
    headers: { 'set-cookie': res.headers.getSetCookie().join(', ') },
    data: await res.text(),
  }
}

const results = []
async function step(name, required, fn) {
  const t0 = Date.now()
  try {
    const note = await fn()
    results.push({ name, ok: true, required, ms: Date.now() - t0, note })
  } catch (e) {
    results.push({ name, ok: false, required, ms: Date.now() - t0, note: e.body ? JSON.stringify(e.body).slice(0, 160) : String(e.message || e) })
  }
}

await client.init({ transport: nodeTransport, storage })
const id = JSON.parse(store.get('nebula_ncm_identity') || '{}')
{
  const { createRequest } = require('../ncm/request.js')
  const reg = require('NeteaseCloudMusicApi/module/register_anonimous.js')
  try {
    const r = await reg({ cookie: {} }, createRequest)
    results.push({ name: 'register_anonimous (in-app, raw)', ok: true, required: false, ms: 0, note: JSON.stringify({ code: r.body?.code, status: r.status, cookie: String(r.body?.cookie || r.cookie || '').slice(0, 80) }) })
  } catch (e) {
    results.push({ name: 'register_anonimous (in-app, raw)', ok: false, required: false, ms: 0, note: JSON.stringify(e?.body || String(e)).slice(0, 160) })
  }
}
results.push({ name: 'anonymous visitor registered', ok: !!id.anonymousToken, required: false, ms: 0, note: id.anonymousToken ? 'MUSIC_A received' : 'no token' })

let songId = 186016  // 晴天 - 周杰伦, used if search finds nothing
await step('cloudsearch', true, async () => {
  const b = await client.call('/cloudsearch?keywords=' + encodeURIComponent('晴天 周杰伦') + '&limit=5&type=1')
  const s = b.result?.songs || []
  if (!s.length) throw new Error('no songs')
  songId = s[0].id
  return `${s.length} songs, first: ${s[0].name} (${s[0].id}), cover ${s[0].al?.picUrl?.slice(0, 40)}`
})
await step('search (fallback route)', false, async () => {
  const b = await client.call('/search?keywords=' + encodeURIComponent('晴天') + '&limit=5&type=1')
  return `${b.result?.songs?.length || 0} songs`
})
await step('song/detail', true, async () => {
  const b = await client.call(`/song/detail?ids=${songId}`)
  if (!b.songs?.length) throw new Error('no detail')
  return `${b.songs[0].name}, ${b.songs[0].dt} ms`
})
await step('lyric/new', true, async () => {
  const b = await client.call(`/lyric/new?id=${songId}`)
  const n = (b.lrc?.lyric || '').split('\n').filter(Boolean).length
  if (!n) throw new Error('empty lyric')
  return `${n} lyric lines, yrc ${b.yrc?.lyric ? 'yes' : 'no'}`
})
for (const level of ['exhigh', 'standard']) {
  await step(`song/url/v1 ${level}`, false, async () => {
    const it = (await client.call(`/song/url/v1?id=${songId}&level=${level}`)).data?.[0]
    return it?.url ? `url ${it.url.slice(0, 48)}… br ${it.br} trial ${!!it.freeTrialInfo}` : `no url (code ${it?.code}; usually copyright/VIP or region)`
  })
}
// Does a mainland X-Real-IP change NetEase's -460 "risky network" answer? (What the
// API's randomCNIP option does; the desktop app doesn't use it.)
await step('song/url/v1 exhigh with a mainland X-Real-IP', false, async () => {
  const { createRequest } = require('../ncm/request.js')
  const mod = require('NeteaseCloudMusicApi/module/song_url_v1.js')
  const { generateRandomChineseIP } = require('NeteaseCloudMusicApi/util/index.js')
  const r = await mod({ id: songId, level: 'exhigh', cookie: {}, realIP: generateRandomChineseIP() }, createRequest)
  const it = r.body.data?.[0]
  return it?.url ? `url ${it.url.slice(0, 48)}… br ${it.br}` : `no url (code ${it?.code})`
})
await step('song/url 128k', false, async () => {
  const it = (await client.call(`/song/url?id=${songId}&br=128000`)).data?.[0]
  return it?.url ? `url ${it.url.slice(0, 48)}…` : `no url (code ${it?.code})`
})
await step('top/song', true, async () => {
  const b = await client.call('/top/song?type=0')
  if (!b.data?.length) throw new Error('empty')
  return `${b.data.length} new songs`
})
let qrKey = ''
await step('login/qr/key', true, async () => {
  const b = await client.call('/login/qr/key')
  qrKey = b.data?.unikey
  if (!qrKey) throw new Error('no key')
  return 'key ok'
})
await step('login/qr/create', true, async () => {
  const b = await client.call(`/login/qr/create?key=${qrKey}&qrimg=true`)
  if (!b.data?.qrimg?.startsWith('data:image/png')) throw new Error('no image')
  return 'QR image made'
})
await step('login/qr/check (expect 801 waiting)', true, async () => {
  const b = await client.call(`/login/qr/check?key=${qrKey}&timestamp=${Date.now()}`)
  if (b.code !== 801) throw new Error('code ' + b.code)
  return `code ${b.code} ${b.message || ''}`
})
await step('login/status (logged out)', false, async () => {
  const b = await client.call(`/login/status?timestamp=${Date.now()}`)
  return `account ${b.data?.account ? 'present' : 'none'}`
})

// Reference: the same calls through NeteaseCloudMusicApi's own Node code (what the
// desktop app runs). If these fail the same way, the cause is the network, not the port.
const ncm = require('NeteaseCloudMusicApi')
async function ref(name, fn) {
  const t0 = Date.now()
  try {
    const r = await fn()
    results.push({ name: 'reference: ' + name, ok: true, required: false, ms: Date.now() - t0, note: JSON.stringify(r).slice(0, 160) })
  } catch (e) {
    results.push({ name: 'reference: ' + name, ok: false, required: false, ms: Date.now() - t0, note: JSON.stringify(e?.body || String(e)).slice(0, 160) })
  }
}
await ref('register_anonimous', async () => { const r = await ncm.register_anonimous({}); return { code: r.body.code, cookie: (r.body.cookie || '').slice(0, 60) } })
await ref('song_url_v1 exhigh', async () => { const r = await ncm.song_url_v1({ id: songId, level: 'exhigh' }); const it = r.body.data?.[0]; return { code: r.body.code, url: it?.url?.slice(0, 40) || null, itemCode: it?.code } })
await ref('song_url 128k', async () => { const r = await ncm.song_url({ id: songId, br: 128000 }); const it = r.body.data?.[0]; return { url: it?.url?.slice(0, 40) || null, itemCode: it?.code } })

console.log('\nNetEase live check (in-app client, real servers)\n')
for (const r of results) console.log(`${r.ok ? 'PASS' : r.required ? 'FAIL' : 'WARN'}  ${r.name.padEnd(36)} ${String(r.ms).padStart(5)} ms  ${r.note || ''}`)
const failed = results.filter((r) => !r.ok && r.required)
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs')
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### NetEase live check\n\n| | Route | ms | Note |\n|---|---|---|---|\n' +
    results.map((r) => `| ${r.ok ? '✅' : r.required ? '❌' : '⚠️'} | ${r.name} | ${r.ms} | ${String(r.note || '').replace(/\|/g, '/')} |`).join('\n') + '\n')
}
process.exit(failed.length ? 1 : 0)
