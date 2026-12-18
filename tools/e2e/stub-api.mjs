// A logged-in NetEase stand-in for the journey checks (tools/e2e/journeys.mjs).
// It answers the routes the player calls on start, when a playlist is opened and a
// song played, for search, comments, 每日推荐, 推荐歌单 and 私人 FM, with made-up data; the audio and
// covers are the demo files in app/demo. Anything else answers 404, which the
// player already treats as "NetEase did not answer".
//
//   node tools/e2e/stub-api.mjs            → app on a free port, API on another
//   import { startStub } from './stub-api.mjs'  → { appUrl, apiOrigin, close() }
import { createServer } from 'node:http'
import { open, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = resolve(fileURLToPath(new URL('../../app', import.meta.url)))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' }

// Static files with Range support: the audio element seeks and the crossfade decks
// read ahead, which a plain file server breaks.
async function serveFile(req, res) {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path.endsWith('/')) path += 'index.html'
  const file = join(APP, path)
  if (!file.startsWith(APP)) { res.writeHead(403).end(); return }
  let fh
  try {
    const { size } = await stat(file)
    fh = await open(file)
    const type = TYPES[extname(file)] ?? 'application/octet-stream'
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '')
    const from = range?.[1] ? Number(range[1]) : 0
    const to = range?.[2] ? Number(range[2]) : size - 1
    const body = Buffer.alloc(to - from + 1)
    await fh.read(body, 0, body.length, from)
    res.writeHead(range ? 206 : 200, {
      'content-type': type, 'accept-ranges': 'bytes', 'content-length': body.length,
      ...(range ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}),
    }).end(body)
  } catch {
    res.writeHead(404).end()
  } finally {
    await fh?.close()
  }
}

// ── Made-up library ──────────────────────────────────────────────────────────
const FILES = ['soft-pink', 'night-drive', 'marmalade']
const NAMES = ['晴天', '夜曲', '稻香', '七里香', '告白气球', 'Levitating', 'Blinding Lights', '富士山下', '红豆', '后来',
  '光年之外', '起风了', '平凡之路', '小幸运', '演员', '晚风', '如愿', '海阔天空', '十二', '漠河舞厅']
const ARTISTS = [[1, '周杰伦'], [2, 'Dua Lipa'], [3, '陈奕迅'], [4, '王菲'], [5, '邓紫棋']]

function makeSongs(appBase) {
  return Array.from({ length: 60 }, (_, i) => {
    const [arId, arName] = ARTISTS[i % ARTISTS.length]
    const file = FILES[i % FILES.length]
    return {
      id: 1000 + i,
      name: NAMES[i % NAMES.length] + (i >= NAMES.length ? ` (${Math.floor(i / NAMES.length) + 1})` : ''),
      dt: 42000, fee: 0,
      ar: [{ id: arId, name: arName }],
      al: { id: 500 + (i % 6), name: `专辑 ${i % 6}`, picUrl: `${appBase}demo/${file}.jpg` },
    }
  })
}

const LYRIC = ['窗外的麻雀 在电线杆上多嘴', '你说这一句 很有夏天的感觉', '手中的铅笔 在纸上来来回回', '我用几行字形容你是我的谁']
const lrcFor = song => [song.name, ...LYRIC].map((line, i) => `[00:${String(2 + i * 4).padStart(2, '0')}.00]${line}`).join('\n')

function makeApi(appBase) {
  const songs = makeSongs(appBase)
  const byId = id => songs.find(s => String(s.id) === String(id)) || songs[0]
  const profile = { userId: 42, nickname: '测试用户', avatarUrl: `${appBase}demo/soft-pink.jpg`, vipType: 11 }
  const playlists = [
    { id: 1, name: '测试用户喜欢的音乐', coverImgUrl: `${appBase}demo/soft-pink.jpg`, trackCount: 20, trackUpdateTime: 1, specialType: 5, creator: { userId: 42 }, userId: 42 },
    { id: 2, name: '深夜开车', coverImgUrl: `${appBase}demo/night-drive.jpg`, trackCount: 20, trackUpdateTime: 1, creator: { userId: 42 }, userId: 42 },
    { id: 3, name: '收藏：华语经典', coverImgUrl: `${appBase}demo/marmalade.jpg`, trackCount: 20, trackUpdateTime: 1, creator: { userId: 7 }, userId: 7, subscribed: true },
  ]
  // 排行榜: four official charts with a top-three preview, then three without (更多榜单).
  const charts = ['飙升榜', '新歌榜', '热歌榜', '原创榜', '云音乐说唱榜', '云音乐电音榜', '云音乐ACG榜'].map((name, i) => ({ id: 9000 + i, name, coverImgUrl: `${appBase}demo/${FILES[i % FILES.length]}.jpg`, updateFrequency: i ? '每周四更新' : '每天更新' }))
  const tracks = { 1: songs.slice(0, 20), 2: songs.slice(20, 40), 3: songs.slice(40, 60), ...Object.fromEntries(charts.map((c, i) => [c.id, songs.slice(i * 3, i * 3 + 20)])) }
  const likes = new Set(tracks[1].map(s => s.id))
  let fm = 0   // 私人 FM hands out the next three songs each time
  const comment = (id, likedCount, i) => ({ commentId: id, content: `第 ${id} 条评论`, likedCount, time: Date.now() - i * 3600000, user: { nickname: `听众${id}`, avatarUrl: '' } })

  return (path, q) => {
    switch (path) {
      case '/login/status': return { data: { code: 200, profile, account: { id: 42 } } }
      case '/user/playlist': return { code: 200, more: false, playlist: playlists }
      case '/likelist': return { code: 200, ids: [...likes] }
      case '/album/sublist': case '/artist/sublist': return { code: 200, data: [], count: 0, hasMore: false }
      case '/record/recent/song': return { code: 200, data: { total: 0, list: [] } }
      case '/user/cloud': return { code: 200, data: [], count: 0, hasMore: false }
      case '/recommend/songs': return { code: 200, data: { dailySongs: songs.slice(10, 40).map(s => ({ ...s, reason: '根据你可能喜欢的单曲' })) } }
      case '/recommend/resource': return { code: 200, recommend: playlists.slice(1).map(p => ({ ...p, picUrl: p.coverImgUrl, playcount: 12345, copywriter: '为你推荐' })) }
      case '/personal_fm': fm += 3; return { code: 200, data: [0, 1, 2].map(i => songs[(fm + i) % songs.length]) }
      case '/fm_trash': return { code: 200 }
      case '/toplist/detail': return { code: 200, list: charts.map((c, i) => ({ ...c, tracks: i < 4 ? tracks[c.id].slice(0, 3).map(t => ({ first: t.name, second: t.ar[0].name })) : [] })) }
      case '/album': {
        const id = Number(q.get('id'))
        const list = songs.filter(t => t.al.id === id)
        return { code: 200, album: { id, name: list[0]?.al.name || '', picUrl: list[0]?.al.picUrl || '', publishTime: 1058544000000, company: '测试唱片', size: list.length, artist: list[0]?.ar[0], artists: list[0]?.ar || [] }, songs: list.map((t, i) => ({ ...t, no: i + 1, cd: '01' })) }
      }
      case '/top/song': return { code: 200, data: songs.slice(40, 50).map(s => ({ id: s.id, name: s.name, duration: s.dt, artists: s.ar, album: s.al })) }
      case '/playlist/track/all': {
        const all = tracks[q.get('id')] || []
        const offset = Number(q.get('offset')) || 0
        const page = all.slice(offset, offset + (Number(q.get('limit')) || 1000))
        return { code: 200, songs: page, privileges: page.map(s => ({ id: s.id, st: 0, pl: 320000, maxbr: 320000 })) }
      }
      case '/song/detail': return { code: 200, songs: String(q.get('ids')).split(',').map(byId) }
      case '/song/url/v1': case '/song/url': {
        const s = byId(q.get('id'))
        return { code: 200, data: [{ id: s.id, url: `${appBase}demo/${FILES[(s.id - 1000) % FILES.length]}.mp3`, br: 320000, level: 'exhigh', type: 'mp3', size: 1680000 }] }
      }
      case '/lyric/new': case '/lyric': return { code: 200, lrc: { lyric: lrcFor(byId(q.get('id'))) }, tlyric: { lyric: '' }, yrc: { lyric: '' } }
      case '/search/hot/detail': return { code: 200, data: ['晴天', '海阔天空', '起风了'].map((searchWord, i) => ({ searchWord, content: '', score: 1000 - i })) }
      case '/search/suggest': {
        const kw = (q.get('keywords') || '').toLowerCase()
        return { code: 200, result: { allMatch: songs.map(s => s.name).filter(n => n.toLowerCase().includes(kw)).slice(0, 5).map(keyword => ({ keyword })) } }
      }
      case '/cloudsearch': case '/search': {
        const kw = (q.get('keywords') || '').toLowerCase()
        const type = q.get('type') || '1'
        if (type !== '1') return { code: 200, result: {} }
        const hits = songs.filter(s => `${s.name} ${s.ar[0].name}`.toLowerCase().includes(kw))
        return { code: 200, result: { songs: hits.slice(Number(q.get('offset')) || 0, (Number(q.get('offset')) || 0) + (Number(q.get('limit')) || 30)), songCount: hits.length } }
      }
      case '/comment/music': return {
        code: 200, total: 30, more: false,
        hotComments: Array.from({ length: 10 }, (_, i) => comment(i + 1, 5000 - i * 100, i)),
        comments: Array.from({ length: 20 }, (_, i) => comment(100 + i, 0, i)),
      }
      case '/like': {
        const id = Number(q.get('id'))
        if (q.get('like') === 'false') likes.delete(id); else likes.add(id)
        return { code: 200 }
      }
      default: return null
    }
  }
}

const listen = server => new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server.address().port)))

/** Starts the app server and the stub API on free ports. */
export async function startStub() {
  const appServer = createServer(serveFile)
  const appPort = await listen(appServer)
  const appBase = `http://127.0.0.1:${appPort}/`
  const answer = makeApi(appBase)
  const apiServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    const body = answer(url.pathname, url.searchParams)
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
    res.end(body ? JSON.stringify(body) : '{"code":404}')
  })
  const apiPort = await listen(apiServer)
  return {
    appUrl: `${appBase}index.html?api=${apiPort}`,
    apiOrigin: `http://127.0.0.1:${apiPort}`,
    close: () => { appServer.close(); apiServer.close() },
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { appUrl } = await startStub()
  console.log(`${appUrl}  (set localStorage netease_cookie = 'MUSIC_U=stub' to be logged in)`)
}
