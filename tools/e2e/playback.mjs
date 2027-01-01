// Playback in the awkward moments: a locked song in the way, a timer that runs out while a
// song loads, the volume after a restart. Each step opens its own page, so none depends on
// another. Run by journeys.mjs; `node tools/e2e/journeys.mjs playback` runs only these.
const NAMES = ['晴天', '夜曲', '稻香', '七里香', '告白气球']
const QUEUE = NAMES.map((name, i) => ({ id: 1000 + i, name, ar: [{ name: '歌手' }], al: { picUrl: '' }, dt: 42000, fee: 0 }))

const CORS = { 'access-control-allow-origin': '*' }

const title = page => page.evaluate(() => document.getElementById('bar-title').textContent.trim())
const press = (page, sel) => page.locator(sel).first().evaluate(el => el.click())
const showsSong = (page, name) => page.waitForFunction(n => document.getElementById('bar-title').textContent.trim() === n, name)
const loaded = page => page.waitForFunction(() => { const a = document.getElementById('audio'); return a.duration > 0 && !document.getElementById('progress-bar-wrap').hasAttribute('aria-busy') })
const sounding = page => page.waitForFunction(() => !document.getElementById('audio').paused && document.getElementById('audio').currentTime > 0)
const expect = (what, got, want) => { if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`) }

/** A page that reopens with QUEUE at song `idx`. locked: ids NetEase gives no address for. */
async function reopen({ launch, stub, problems }, { idx = 0, time = 0, paused = true, prefs = {}, locked = [], offline = false, delay = 0, history = false, songsIn = 0, store = {}, queue = QUEUE } = {}) {
  const browser = await launch()   // its own: one browser gets slower with every 3D page it has drawn
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => problems.push(`page error: ${e.message}`))
  await page.addInitScript(({ resume, prefs, history, store }) => {
    for (const [k, v] of Object.entries(store)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v)
    localStorage.setItem('netease_cookie', 'MUSIC_U=stub')
    localStorage.setItem('mp_hint_v1', '1')
    if (!localStorage.getItem('mp_prefs')) localStorage.setItem('mp_prefs', JSON.stringify(prefs))
    localStorage.setItem('mp_resume', JSON.stringify(resume))
    if (history) localStorage.setItem('mp_history', JSON.stringify(resume.queue.slice(0, 3).map((s, i) => ({ ...s, artists: s.ar, at: Date.now() - i * 60000 }))))
    // The clock can be moved on, and the system's media keys pressed, from the test.
    const now = Date.now; window.__skip = 0; Date.now = () => now() + window.__skip
    window.__keys = {}
    const every = window.setInterval; window.__minutely = []
    window.setInterval = (fn, ms, ...a) => { if (ms === 60000) window.__minutely.push(fn); return every(fn, ms, ...a) }
    // These steps do not look at the picture: draw nothing, a few times a second.
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear', 'readPixels']) WebGL2RenderingContext.prototype[k] = () => {}
    window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 250)
    window.cancelAnimationFrame = clearTimeout
    const set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession)
    navigator.mediaSession.setActionHandler = (k, fn) => { window.__keys[k] = fn; set(k, fn) }
  }, { resume: { queue, idx, time, paused: paused || undefined }, prefs, history, store })
  page.addressDelay = delay   // ms NetEase takes to give a song's address
  page.offline = offline      // true: it cannot be reached
  await page.route(/\/song\/url/, async r => { await new Promise(ok => setTimeout(ok, page.addressDelay)); if (page.offline) return r.abort(); return locked.includes(Number(new URL(r.request().url()).searchParams.get('id')))
    ? r.fulfill({ json: { code: 200, data: [{ url: null }] }, headers: CORS }) : r.continue().catch(() => {}) })
  if (songsIn) await page.route(/\/user\/playlist/, async r => {   // every playlist says it holds this many
    const body = await (await r.fetch()).json()
    await r.fulfill({ json: { ...body, playlist: body.playlist.map(p => ({ ...p, trackCount: songsIn })) }, headers: CORS })
  })
  await page.goto(stub.appUrl, { waitUntil: 'domcontentloaded' }).catch(async e => { await browser.close(); throw e })
  return page
}
// From here on every song takes `ms` to arrive.
const slow = (page, ms = 900) => page.route(/\.mp3/, async r => { await new Promise(ok => setTimeout(ok, ms)); await r.continue().catch(() => {}) })

// 上一首 from the first song: to the last one, whose address was not asked for ahead of time.
const toLast = page => page.evaluate(() => { document.getElementById('audio').currentTime = 0; document.getElementById('btn-prev').click() })

async function openPlaylist(page, name, rows = 20) {
  await press(page, '#tab-mylist')
  await page.waitForFunction(n => [...document.querySelectorAll('.my-playlist-item')].some(r => r.textContent.includes(n)), name)
  await page.evaluate(n => [...document.querySelectorAll('.my-playlist-item')].find(r => r.textContent.includes(n)).click(), name)
  if (rows) await page.waitForFunction(n => document.querySelectorAll('#pl-rows .song-item:not(.skeleton)').length === n, rows)
}

// NetEase's answers for the paths the stand-in does not know.
const answers = (page, byPath) => page.route(url => url.pathname in byPath, r => r.fulfill({ json: byPath[new URL(r.request().url()).pathname], headers: CORS }))
// Right-clicks the first match of `row` and picks the entry whose label has `label`.
async function songMenu(page, row, label) {
  await page.locator(row).first().evaluate(el => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 200, clientY: 300 })))
  await page.locator('#ctx-menu .ctx-item', { hasText: label }).first().evaluate(el => el.click())
}

// A .wav file of `seconds` of silence (8 kHz, 8 bit).
function silence(seconds) {
  const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40)
  return b
}

const steps = []
const test = (name, setup, run) => steps.push({ name, setup, run })

test('A locked last song goes round to the first in 列表循环', { idx: 3, prefs: { repeat: 1 }, locked: [1004] }, async page => {
  await showsSong(page, NAMES[3]); await loaded(page)
  await press(page, '#btn-next')
  await showsSong(page, NAMES[0])
  await sounding(page)
})
test('The song after a locked one starts at its beginning', { idx: 1, time: 30, paused: false, locked: [1001] }, async page => {
  await showsSong(page, NAMES[2]); await sounding(page)
  const at = await page.evaluate(() => document.getElementById('audio').currentTime)
  if (at > 10) throw new Error(`it starts at ${at.toFixed(1)} s`)
})
test('上一首 goes past a locked song, not back to where it was', { idx: 3, locked: [1002] }, async page => {
  await showsSong(page, NAMES[3]); await loaded(page)
  await press(page, '#btn-prev')
  await showsSong(page, NAMES[1])
})
test('撤销 takes several queued songs out again', {}, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  await press(page, '#tab-mylist')
  await page.waitForFunction(() => [...document.querySelectorAll('.my-playlist-item')].some(r => r.textContent.includes('深夜开车')))
  await page.evaluate(() => [...document.querySelectorAll('.my-playlist-item')].find(r => r.textContent.includes('深夜开车')).click())
  await page.waitForFunction(() => document.querySelectorAll('#pl-rows .song-item').length === 20)
  await page.evaluate(() => [...document.querySelectorAll('#pl-rows .song-item')].slice(0, 3).forEach(r => r.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }))))
  await press(page, '#pl-select [data-bulk="queue"]')
  await press(page, '#btn-queue')
  const count = () => page.evaluate(() => document.querySelectorAll('#queue-list .queue-row').length)
  expect('songs queued', await count(), 8)
  await press(page, '#toast .toast-action')
  expect('songs after 撤销', await count(), 5)
})
test('睡眠定时 stops a song that is still loading when time runs out', { paused: false }, async page => {
  await sounding(page)
  await press(page, '#btn-sleep')   // 15 minutes
  page.addressDelay = 1000
  await toLast(page)
  await page.waitForTimeout(100)
  await page.evaluate(() => { window.__skip = 16 * 60000 })
  await showsSong(page, NAMES[4])
  await page.waitForTimeout(2200)
  expect('sound after the timer', await page.evaluate(() => [...document.querySelectorAll('audio')].some(a => !a.paused)), false)
})
test('The system 停止 key stops a song that is still loading', { paused: false }, async page => {
  await sounding(page)
  page.addressDelay = 1000
  await toLast(page)
  await page.waitForTimeout(100)
  await page.evaluate(() => window.__keys.stop())
  await page.waitForTimeout(2200)
  expect('sound after 停止', await page.evaluate(() => [...document.querySelectorAll('audio')].some(a => !a.paused)), false)
  expect('song shown', await title(page), NAMES[4])
})
test('Seek keys leave the ending song alone while the next one loads', { paused: false }, async page => {
  await sounding(page)
  await slow(page, 1500)
  await press(page, '#btn-next')
  await page.waitForTimeout(100)
  await page.keyboard.press('5')
  await page.keyboard.press('Shift+ArrowRight')
  await page.evaluate(() => window.__keys.seekforward({}))
  const at = await page.evaluate(() => document.getElementById('audio').currentTime)
  if (at > 8) throw new Error(`the ending song jumped to ${at.toFixed(1)} s`)
})
test('Unmuting after a restart brings back the old volume', { prefs: { volume: 0.4 } }, async page => {
  await loaded(page)
  const volume = () => page.evaluate(() => document.getElementById('volume-slider').value)
  await press(page, '#btn-mute')
  expect('muted', await volume(), '0')
  await page.reload({ waitUntil: 'domcontentloaded' }); await loaded(page)
  expect('still muted', await volume(), '0')
  await press(page, '#btn-mute')
  expect('unmuted', await volume(), '40')
})
test('暂停 and 播放 change the button at once', { paused: false }, async page => {
  await sounding(page)
  await page.waitForTimeout(900)   // past the opening fade
  const shown = () => page.evaluate(() => { document.getElementById('btn-play-pause').click(); return document.body.classList.contains('body-playing') })
  expect('playing, right after 暂停', await shown(), false)
  expect('playing, right after 播放', await shown(), true)
})
test('A song collected to the playlist on show appears in it', {}, async page => {
  await page.route(/\/playlist\/tracks/, r => r.fulfill({ json: { body: { code: 200 } }, headers: { 'access-control-allow-origin': '*' } }))
  await showsSong(page, NAMES[0]); await loaded(page)
  await press(page, '#tab-mylist')
  await page.waitForFunction(() => [...document.querySelectorAll('.my-playlist-item')].some(r => r.textContent.includes('深夜开车')))
  await page.evaluate(() => [...document.querySelectorAll('.my-playlist-item')].find(r => r.textContent.includes('深夜开车')).click())
  await page.waitForFunction(() => document.querySelectorAll('#pl-rows .song-item').length === 20)
  await page.evaluate(() => document.querySelector('.bar-song-info').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 300, clientY: 700 })))
  await page.locator('#ctx-menu .ctx-item', { hasText: '收藏到歌单' }).evaluate(el => el.click())
  await page.locator('#ctx-menu .ctx-item', { hasText: '深夜开车' }).evaluate(el => el.click())
  await page.waitForFunction(() => document.querySelectorAll('#pl-rows .song-item').length === 21)
  expect('first song', await page.evaluate(() => document.querySelector('#pl-rows .song-name').textContent.trim()), NAMES[0])
})
test('Reopened without a network, the song waits paused at its place', { idx: 1, time: 20, offline: true }, async page => {
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('连不上网易云音乐'))
  page.offline = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await loaded(page)
  await page.waitForTimeout(400)
  const { paused, at } = await page.evaluate(() => { const a = document.getElementById('audio'); return { paused: a.paused, at: Math.round(a.currentTime) } })
  expect('paused', paused, true)
  expect('place', at, 20)
})
test('播放 pressed while the reopened song loads starts it', { idx: 1, delay: 2000 }, async page => {
  await showsSong(page, NAMES[1])
  await page.waitForFunction(() => document.getElementById('progress-bar-wrap').hasAttribute('aria-busy'))   // loading, and it shows
  await press(page, '#btn-play-pause')
  await sounding(page)
})
test('A new order is saved when the playlist is left at once', {}, async page => {
  const sent = []
  await page.route(/\/song\/order\/update/, r => { sent.push(new URL(r.request().url()).searchParams.get('ids')); return r.fulfill({ json: { code: 200 }, headers: CORS }) })
  await openPlaylist(page, '深夜开车')
  const first = await page.evaluate(() => { const r = document.querySelector('#pl-rows .song-item'); r.focus(); return r.dataset.songId })
  await page.keyboard.press('Alt+ArrowDown')
  await press(page, '#pl-back')
  await page.waitForResponse(/\/song\/order\/update/).catch(() => {})
  expect('orders sent', sent.length, 1)
  expect('second song', JSON.parse(sent[0])[1], Number(first))
})
test('Enter in the find box plays what was typed, not the list before it', {}, async page => {
  await openPlaylist(page, '深夜开车')
  const last = await page.evaluate(() => [...document.querySelectorAll('#pl-rows .song-item')].at(-1).querySelector('.song-name').textContent.trim())
  await page.evaluate(name => {
    const box = document.getElementById('pl-filter')
    box.value = name
    box.dispatchEvent(new Event('input', { bubbles: true }))
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  }, last)
  expect('song', await title(page), last)
})
test('A long playlist that stops loading part-way keeps the songs it has', { songsIn: 2350 }, async page => {
  await page.route(/\/playlist\/track\/all/, r => {
    if (Number(new URL(r.request().url()).searchParams.get('offset')) > 0) return r.abort()
    const songs = Array.from({ length: 1000 }, (_, i) => ({ id: 5000 + i, name: `歌 ${i}`, ar: [{ name: '歌手' }], al: {}, dt: 42000 }))
    return r.fulfill({ json: { code: 200, songs, privileges: [] }, headers: CORS })
  })
  await openPlaylist(page, '深夜开车', 0)
  await page.waitForFunction(() => document.querySelector('#pl-status .retry-btn'))
  const rows = await page.evaluate(() => document.querySelectorAll('#pl-rows .song-item:not(.skeleton)').length)
  if (rows < 60) throw new Error(`${rows} songs left on show`)
})
test('A local song shows no comments of the song before it', {}, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  let answer
  const asked = new Promise(ok => { answer = ok })
  await page.route(/\/comment\/music/, async r => { await asked; await r.continue().catch(() => {}) })
  await press(page, '#btn-comments')
  await page.setInputFiles('#local-input', new URL('../../app/demo/night-drive.mp3', import.meta.url).pathname)
  await page.waitForFunction(() => document.getElementById('comments-list').textContent.includes('本地歌曲'))
  answer()
  await page.waitForTimeout(700)
  expect('comments', await page.evaluate(() => document.querySelectorAll('#comments-list .cm-item').length), 0)
})
test('A comment goes to the song it was written for', {}, async page => {
  const sent = []
  await page.route(/\/comment\?/, r => { sent.push(new URL(r.request().url()).searchParams.get('id')); return r.fulfill({ json: { code: 200, comment: { commentId: 77, content: '好听' } }, headers: CORS }) })
  await showsSong(page, NAMES[0]); await loaded(page)
  await page.waitForFunction(() => document.getElementById('login-btn').classList.contains('logged-in'))
  await press(page, '#btn-comments')
  await page.waitForFunction(() => document.querySelector('#comments-list .cm-item'))
  await page.locator('#cm-input').fill('好听')
  await press(page, '#btn-next')
  await showsSong(page, NAMES[1])
  expect('note', await page.evaluate(() => document.querySelector('#cm-replying:not(.hidden) span')?.textContent), `写给「${NAMES[0]}」的评论`)
  await press(page, '#cm-send')
  await page.waitForFunction(() => !document.getElementById('cm-input').value)
  expect('posted to', sent.join(), '1000')
  expect('note after posting', await page.evaluate(() => document.getElementById('cm-replying').classList.contains('hidden')), true)
})
test('Enter in the login window goes on to the password, then logs in', {}, async page => {
  let tries = 0
  await page.route(/\/login\/cellphone/, r => { tries++; return r.fulfill({ json: { code: 502, message: '测试' }, headers: CORS }) })
  await page.evaluate(() => { document.getElementById('qr-modal').classList.remove('hidden'); document.getElementById('tab-phone').click() })
  await page.locator('#phone-input').fill('100')
  await page.locator('#phone-input').press('Enter')
  expect('focus', await page.evaluate(() => document.activeElement.id), 'password-input')
  await page.locator('#password-input').fill('test')
  await page.locator('#password-input').press('Enter')
  await page.waitForFunction(() => document.getElementById('phone-status').textContent === '测试')
  expect('logins sent', tries, 1)
})
test('Dragging the volume to silence, then unmuting, goes back to where it was', { prefs: { volume: 0.4 } }, async page => {
  await loaded(page)
  await page.evaluate(() => {
    const s = document.getElementById('volume-slider')
    for (const v of [30, 10, 2, 0]) { s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })) }
    s.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await press(page, '#btn-mute')
  expect('volume', await page.evaluate(() => document.getElementById('volume-slider').value), '40')
})
test('撤销 puts a song back in 最近播放', { history: true }, async page => {
  const names = () => page.evaluate(() => [...document.querySelectorAll('#playlist-wrap [data-hist-idx] .song-name')].map(e => e.textContent.trim()).join())
  await page.waitForFunction(() => document.querySelectorAll('#playlist-wrap [data-hist-idx]').length === 3)
  const before = await names()
  await page.evaluate(() => document.querySelectorAll('#playlist-wrap [data-hist-idx]')[1].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 200, clientY: 300 })))
  await page.locator('#ctx-menu .ctx-item', { hasText: '从最近播放中删除' }).evaluate(el => el.click())
  expect('songs left', (await names()).split(',').length, 2)
  await page.waitForSelector('#toast .toast-action', { state: 'attached', timeout: 1500 })
  await press(page, '#toast .toast-action')
  expect('list', await names(), before)
})
test('返回 from a similar artist goes back to the artist it came from', {}, async page => {
  await answers(page, {
    '/artist/top/song': { code: 200, songs: QUEUE }, '/artist/album': { code: 200, artist: {}, hotAlbums: [] },
    '/simi/artist': { code: 200, artists: [{ id: 77, name: '相似的人' }] },
  })
  await openPlaylist(page, '深夜开车')
  await songMenu(page, '#pl-rows .song-item', '歌手：')
  const heading = name => page.waitForFunction(n => document.querySelector('#pl-head .pl-title')?.textContent === n, name)
  await page.waitForSelector('#pl-seg-simi', { state: 'attached' })
  const first = await page.evaluate(() => document.querySelector('#pl-head .pl-title').textContent)
  await press(page, '#pl-seg-simi')
  await page.waitForSelector('.simi-artists .rec-tile:not(.skeleton)', { state: 'attached' })
  await press(page, '.simi-artists .rec-tile')
  await heading('相似的人')
  await press(page, '#pl-back')
  await heading(first)
  expect('tab', await page.evaluate(() => document.querySelector('.pl-seg [aria-selected=true]').dataset.seg), 'simi')
})
test('返回 from an album opened in a playlist goes back to that playlist', {}, async page => {
  await openPlaylist(page, '深夜开车')
  await songMenu(page, '#pl-rows .song-item', '专辑：')
  await page.waitForFunction(() => document.querySelector('#pl-head .pl-title')?.textContent.startsWith('专辑'))
  await press(page, '#pl-back')
  await page.waitForFunction(() => document.querySelector('#pl-head .pl-title')?.textContent === '深夜开车' && document.querySelectorAll('#pl-rows .song-item:not(.skeleton)').length === 20)
  expect('tab', await page.evaluate(() => document.getElementById('tab-mylist').classList.contains('active')), true)
})
test('撤销 for one song added to the queue', {}, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  await openPlaylist(page, '深夜开车')
  await press(page, '#btn-queue')
  const count = () => page.evaluate(() => document.querySelectorAll('#queue-list .queue-row').length)
  for (const act of ['下一首播放', '加入队列']) {
    await songMenu(page, '#pl-rows .song-item', act)
    expect(`songs after ${act}`, await count(), 6)
    await page.waitForSelector('#toast.has-action .toast-action', { state: 'attached', timeout: 1500 })
    await press(page, '#toast .toast-action')
    expect('songs after 撤销', await count(), 5)
  }
})
test('Delete in a searched queue keeps the focus next to the song removed', {}, async page => {
  await openPlaylist(page, '深夜开车')
  await press(page, '#pl-play')
  await page.waitForFunction(() => document.getElementById('audio').duration > 0 && !document.getElementById('progress-bar-wrap').hasAttribute('aria-busy'))
  await press(page, '#btn-queue')
  await page.locator('#queue-find').fill('陈奕迅')   // songs 3, 8, 13 and 18
  await page.waitForFunction(() => document.querySelectorAll('#queue-list .queue-item').length === 4)
  await page.evaluate(() => document.querySelectorAll('#queue-list .queue-item')[0].focus())
  await page.keyboard.press('Delete')
  expect('place of the focus', await page.evaluate(() => [...document.querySelectorAll('#queue-list .queue-item')].indexOf(document.activeElement)), 0)
})
test('撤销 brings back the recent searches after 清除', { store: { mp_search_recent: '["夜曲","稻香"]' } }, async page => {
  await page.locator('#search-input').focus()
  const recent = () => page.evaluate(() => [...document.querySelectorAll('.sg-item[data-recent]')].map(e => e.dataset.word).join())
  expect('before', await recent(), '夜曲,稻香')
  await press(page, '.sg-head button')
  expect('cleared', await recent(), '')
  await page.waitForSelector('#toast.has-action .toast-action', { state: 'attached', timeout: 1500 })
  await press(page, '#toast .toast-action')
  expect('kept', await page.evaluate(() => localStorage.getItem('mp_search_recent')), '["夜曲","稻香"]')
})
test('撤销 follows a playlist again after 取消收藏', {}, async page => {
  const asked = []
  await page.route(/\/playlist\/subscribe/, r => { asked.push(new URL(r.request().url()).searchParams.get('t')); return r.fulfill({ json: { code: 200 }, headers: CORS }) })
  await press(page, '#tab-mylist')
  const names = () => page.evaluate(() => [...document.querySelectorAll('.my-playlist-item .pl-name')].map(e => e.textContent.trim()).join())
  await page.waitForFunction(() => document.querySelectorAll('.my-playlist-item .pl-name').length >= 3)
  const before = await names()
  await songMenu(page, '.my-playlist-item:has-text("收藏：华语经典")', '取消收藏')
  await page.waitForSelector('#toast.has-action .toast-action', { state: 'attached', timeout: 1500 })
  await press(page, '#toast .toast-action')
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已收藏'))
  expect('asked', asked.join(), '2,1')
  expect('list', await names(), before)
})
test('A search with no results says so, even when the older search is down', {}, async page => {
  await page.route(/\/search\?/, r => /cloudsearch/.test(r.request().url()) ? r.continue() : r.fulfill({ status: 500, json: { code: 500 }, headers: CORS }))
  await page.locator('#search-input').fill('zzzz')
  await page.locator('#search-input').press('Enter')
  await page.waitForFunction(() => /没有找到「zzzz」/.test(document.getElementById('playlist-wrap').textContent))
})
test('The comment box follows logging out and in while the comments are open', {}, async page => {
  await page.route(/\/login\/cellphone/, r => r.fulfill({ json: { code: 200, profile: { userId: 42 } }, headers: CORS }))
  await showsSong(page, NAMES[0]); await loaded(page)
  await page.waitForFunction(() => document.getElementById('login-btn').classList.contains('logged-in'))
  await press(page, '#btn-comments')
  await page.waitForFunction(() => document.querySelector('#comments-list .cm-item'))
  const box = () => page.evaluate(() => !document.getElementById('cm-compose').classList.contains('hidden'))
  expect('logged in', await box(), true)
  await press(page, '#logout-btn')
  await page.waitForFunction(() => !document.getElementById('login-btn').classList.contains('logged-in'))
  expect('logged out', await box(), false)
  await page.evaluate(() => { document.getElementById('phone-input').value = '100'; document.getElementById('password-input').value = 'test'; document.getElementById('phone-submit').click() })
  await page.waitForFunction(() => document.getElementById('login-btn').classList.contains('logged-in'))
  expect('logged in again', await box(), true)
})
test('私人 FM says when 不喜欢 did not reach NetEase', {}, async page => {
  await page.route(/\/fm_trash/, r => r.abort())
  await press(page, '#tab-discover')
  await page.waitForSelector('.fm-card .fm-play', { state: 'attached' })
  await press(page, '.fm-card .fm-play')
  await sounding(page)
  await page.locator('.fm-card .fm-more').evaluateAll(b => b.find(x => /不喜欢|不再/.test(x.title + x.ariaLabel + x.textContent)).click())
  await page.waitForFunction(() => /没能告诉网易云/.test(document.getElementById('toast').textContent))
})
test('返回 to the search results keeps the place in them', {}, async page => {
  await page.locator('#search-input').fill('周杰伦')
  await page.locator('#search-input').press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('#playlist-wrap .song-item').length >= 10)
  const top = () => page.evaluate(() => document.getElementById('playlist-wrap').scrollTop)
  await page.evaluate(() => { document.getElementById('playlist-wrap').scrollTop = 300 })
  const before = await top()
  if (before < 50) throw new Error(`the list does not scroll (${before})`)
  await songMenu(page, '#playlist-wrap .song-item >> nth=8', '专辑：')
  await page.waitForFunction(() => document.querySelector('#pl-head .pl-title')?.textContent.startsWith('专辑'))
  await press(page, '#pl-back')
  await page.waitForTimeout(300)
  expect('place', Math.round(await top()), Math.round(before))
})
test('A song reopened with the app still leads to its album and artist', {}, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  await openPlaylist(page, '深夜开车')
  await press(page, '#pl-play')
  await sounding(page)
  await page.evaluate(() => document.getElementById('audio').pause())   // pausing saves the queue
  const first = await page.evaluate(() => JSON.parse(localStorage.getItem('mp_resume')).queue[0])
  if (!first.al?.id || !first.al.name || !first.ar?.[0]?.id) throw new Error(`saved as ${JSON.stringify(first)}`)
})
test('Unmuting after ↓ took the volume to nothing is not loud', { prefs: { volume: 0.1 } }, async page => {
  await showsSong(page, NAMES[0])
  await page.evaluate(() => document.activeElement?.blur())
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown')
  const volume = () => page.evaluate(() => Number(document.getElementById('volume-slider').value))
  expect('silent', await volume(), 0)
  await press(page, '#btn-mute')
  expect('unmuted', await volume(), 5)
})
test('Several local songs play one after another in 随机播放 too', { prefs: { shuffle: true } }, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  await page.locator('#local-input').setInputFiles(['一', '二', '三', '四', '五', '六'].map(n => ({ name: `本地${n}.wav`, mimeType: 'audio/wav', buffer: silence(20) })))
  for (const n of ['一', '二', '三', '四', '五', '六']) {
    await showsSong(page, `本地${n}`); await loaded(page)
    await press(page, '#btn-next')
  }
})
test('A new 音质 fetches the song that really comes next', { idx: 4, prefs: { repeat: 1 } }, async page => {
  await showsSong(page, NAMES[4]); await loaded(page)
  await page.waitForTimeout(300)
  const asked = []
  page.on('request', r => { if (/\/song\/url/.test(r.url())) asked.push(new URL(r.url()).searchParams.get('id')) })
  await page.evaluate(() => [...document.querySelectorAll('#quality-block .quality-options button')].find(b => b.getAttribute('aria-pressed') !== 'true').click())
  await page.waitForTimeout(400)
  expect('asked for', [...new Set(asked)].join(), '1000')   // (once for each level it tries)
})
test('A long podcast shows what has come, and keeps it when the rest fails', {}, async page => {
  const programs = from => Array.from({ length: 100 }, (_, i) => ({ id: from + i, name: `第 ${from + i} 期`, mainSong: { id: 500000 + from + i, name: '', duration: 60000 }, radio: { name: '夜谈' } }))
  let later
  const second = new Promise(ok => { later = ok })
  await answers(page, { '/dj/recommend': { code: 200, djRadios: [{ id: 7, name: '夜谈', programCount: 300, picUrl: '' }] } })
  await page.route(/\/dj\/program/, async r => {
    const offset = Number(new URL(r.request().url()).searchParams.get('offset'))
    if (offset) { await second; return r.abort() }
    return r.fulfill({ json: { code: 200, more: true, programs: programs(1) }, headers: CORS })
  })
  await press(page, '#tab-discover')
  await page.waitForSelector('#discover-wrap .search-dj-row .rec-tile', { state: 'attached' })
  await press(page, '#discover-wrap .search-dj-row .rec-tile')
  await page.waitForFunction(() => document.querySelectorAll('#pl-rows .song-item:not(.skeleton)').length === 100)
  later()
  await page.waitForFunction(() => /只载入了前 100 期/.test(document.getElementById('pl-status').textContent))
  expect('episodes', await page.evaluate(() => document.querySelectorAll('#pl-rows .song-item').length), 100)
})
test('上一首 with nothing queued starts from the list, as 下一首 does', { queue: [] }, async page => {
  await page.waitForFunction(() => document.querySelector('#left-panel .song-item:not(.skeleton)')?._song)
  await press(page, '#btn-prev')
  await sounding(page)
})
test('A playlist change without a network says it is the network', {}, async page => {
  await page.route(/\/playlist\/create/, r => r.abort())
  await openPlaylist(page, '深夜开车')
  await songMenu(page, '#pl-rows .song-item', '收藏到歌单')
  await page.locator('#ctx-menu .ctx-item', { hasText: '新建歌单' }).first().evaluate(el => el.click())
  await page.locator('#ctx-menu form input[type=text], #ctx-menu form input:not([type])').first().fill('新的')
  await press(page, '#ctx-menu form [type=submit]')
  await page.waitForFunction(() => /连不上网络/.test(document.getElementById('ctx-menu').textContent))
})
test('私人 FM goes on past a locked song at the end of what it has', { locked: [1102, 1105, 1108, 1111, 1114] }, async page => {
  let n = 0, wait = 0
  await page.route(/\/personal_fm/, async r => {
    const from = 1100 + 3 * n++
    await new Promise(ok => setTimeout(ok, wait))
    await r.fulfill({ json: { code: 200, data: [0, 1, 2].map(i => ({ id: from + i, name: `FM${from + i}`, artists: [{ name: '某人' }], album: { picUrl: '' }, duration: 42000 })) }, headers: CORS })
  })
  await showsSong(page, NAMES[0]); await loaded(page)
  await press(page, '#tab-discover')
  await page.waitForSelector('.fm-card .fm-play', { state: 'attached' })
  await page.waitForFunction(() => /先听/.test(document.querySelector('.fm-card .fm-sub').textContent))
  wait = 2500
  await press(page, '.fm-card .fm-play')
  await sounding(page)
  await page.waitForFunction(() => /^FM/.test(document.getElementById('bar-title').textContent)); await loaded(page)
  const first = Number((await title(page)).slice(2))
  await press(page, '#btn-next')
  await showsSong(page, `FM${first + 1}`); await loaded(page)
  await press(page, '#btn-next')   // locked, and the last one there is so far
  await page.waitForFunction(id => { const m = /^FM(\d+)/.exec(document.getElementById('bar-title').textContent); return m && Number(m[1]) > id }, first + 2)
  await sounding(page)
})
test('A playlist opens in the order it was last sorted by', {}, async page => {
  await openPlaylist(page, '深夜开车')
  const first = () => page.evaluate(() => document.querySelector('#pl-rows .song-item .song-name').textContent.trim())
  const before = await first()
  await press(page, '#pl-sort')
  await page.locator('#ctx-menu .ctx-item', { hasText: '倒序' }).evaluate(el => el.click())
  const sorted = await first()
  if (sorted === before) throw new Error('the order did not change')
  await press(page, '#pl-back')
  await openPlaylist(page, '深夜开车')
  expect('first song', await first(), sorted)
  expect('button', await page.evaluate(() => document.querySelector('#pl-sort span').textContent), '倒序')
})
test('A song picked right after opening is not swapped for the last one', { history: true }, async page => {
  await page.evaluate(async () => {
    let row
    while (!(row = document.querySelectorAll('#playlist-wrap .song-item[data-hist-idx]')[2])?._song) await new Promise(ok => setTimeout(ok, 5))
    row.click()
  })
  await showsSong(page, NAMES[2])
  await page.waitForTimeout(1200)
  expect('song', await title(page), NAMES[2])
})
test('Search shows the songs without waiting for a slow list of artists', {}, async page => {
  let go
  const slowly = new Promise(ok => { go = ok })
  await page.route(/\/cloudsearch.*type=(100|1000|10|1009)(&|$)/, async r => { await slowly; await r.fulfill({ json: { code: 200, result: /type=100(&|$)/.test(r.request().url()) ? { artists: [{ id: 5, name: '周杰伦', img1v1Url: '' }] } : {} }, headers: CORS }).catch(() => {}) })
  await page.locator('#search-input').fill('周杰伦')
  await page.locator('#search-input').press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('#playlist-wrap .results-for ~ .song-item, #playlist-wrap .song-item:not([data-hist-idx])').length >= 10 && !document.querySelector('.artist-hit'), null, { timeout: 4000 })
  const row = () => page.evaluate(() => Math.round(document.querySelectorAll('#playlist-wrap .song-item')[8].getBoundingClientRect().top))
  await page.evaluate(() => { document.getElementById('playlist-wrap').scrollTop = 200 })
  const before = await row()
  go()
  await page.waitForFunction(() => document.querySelector('#playlist-wrap .artist-hit'))
  if (Math.abs(await row() - before) > 2) throw new Error(`the row being read moved from ${before} to ${await row()}`)
})
test('The dock offers every artist of a song', { queue: [{ ...QUEUE[0], ar: [{ name: '周杰伦' }, { name: '费玉清' }] }] }, async page => {
  await showsSong(page, NAMES[0])
  await press(page, '#bar-artist')
  await page.locator('#ctx-menu:not(.hidden) .ctx-item', { hasText: '费玉清' }).evaluate(el => el.click())
  expect('searched', await page.evaluate(() => document.getElementById('search-input').value), '费玉清')
})
test('为你推荐 left open overnight moves on to the new day', {}, async page => {
  await press(page, '#tab-discover')
  const day = () => page.evaluate(() => document.querySelector('#discover-wrap .cal-day')?.textContent)
  await page.waitForFunction(() => document.querySelector('#discover-wrap .cal-day'))
  await page.evaluate(() => { document.querySelector('#discover-wrap .daily-row').dataset.old = '1'; window.__skip = 24 * 3600000; for (const f of window.__minutely || []) f() })
  await page.waitForFunction(() => { const r = document.querySelector('#discover-wrap .daily-row'); return r && !r.dataset.old })
  if (!await day()) throw new Error('no day shown')
})
test('每日推荐 opened at night is asked for again after 6:00', {}, async page => {
  let asked = 0
  page.on('request', r => { if (/\/recommend\/songs/.test(r.url())) asked++ })
  const at = hour => page.evaluate(h => { const d = new Date(Date.now() - window.__skip), t = new Date(d); t.setDate(d.getDate() + 1); t.setHours(h, 0, 0, 0); window.__skip = t - d }, hour)
  const open = async () => {
    await press(page, '#discover-wrap .daily-row .row-open')
    await page.waitForFunction(() => document.querySelectorAll('#pl-rows .song-item:not(.skeleton)').length === 30)
    await page.waitForTimeout(200)
    await press(page, '#pl-back')
  }
  await at(2)
  await press(page, '#tab-discover')
  await page.waitForSelector('#discover-wrap .daily-row .row-open', { state: 'attached' })
  await open(); await open()
  expect('asked at night', asked, 1)
  await at(7)
  await open()
  expect('asked in all', asked, 2)
})
test('An output that cannot be used is not left as the chosen one', { paused: false }, async page => {
  await sounding(page)
  await page.evaluate(() => {
    const d = (deviceId, label) => ({ deviceId, label, kind: 'audiooutput', groupId: deviceId })
    navigator.mediaDevices.enumerateDevices = async () => [d('default', 'Default - 扬声器'), d('a', '扬声器'), d('b', '蓝牙耳机')]
    AudioContext.prototype.setSinkId = async () => { throw new Error('gone') }
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  })
  await page.waitForSelector('#output-block button[data-out="b"]', { state: 'attached' })
  await press(page, '#output-block button[data-out="b"]')
  await page.waitForFunction(() => /没能切换到/.test(document.getElementById('toast').textContent))
  expect('chosen', await page.evaluate(() => document.querySelector('#output-block button[aria-pressed="true"]').dataset.out), '')
  expect('kept', await page.evaluate(() => localStorage.getItem('mp_output')), null)
})
test('A list NetEase refuses says why', {}, async page => {
  await page.route(/\/playlist\/track\/all/, r => r.fulfill({ status: 400, json: { code: 400, message: '歌单已被删除' }, headers: CORS }))
  await openPlaylist(page, '深夜开车', 0)
  await page.waitForFunction(() => /歌单已被删除/.test(document.getElementById('pl-status')?.textContent))
})
test('A dropped folder plays the songs in it, folders inside too, in order', {}, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  await page.evaluate(bytes => {
    const file = name => ({ isFile: true, name, file: ok => ok(new File([new Uint8Array(bytes)], name, { type: /wav$/.test(name) ? 'audio/wav' : 'image/jpeg' })) })
    const dir = (name, list) => ({ isDirectory: true, name, createReader: () => { let left = [list, []]; return { readEntries: ok => ok(left.shift() || []) } } })
    const folder = dir('专辑', [file('10 尾声.wav'), file('2 夜.wav'), file('cover.jpg'), dir('CD2', [file('1 晨.wav')])])
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [new File([], '专辑')], items: [{ kind: 'file', type: '', webkitGetAsEntry: () => folder }] } })
    window.dispatchEvent(drop)
  }, [...silence(1)])
  await page.waitForFunction(() => /夜/.test(document.getElementById('bar-title').textContent))
  await press(page, '#btn-queue')
  expect('queue', await page.evaluate(() => [...document.querySelectorAll('#queue-list .q-name')].slice(1, 4).map(e => e.textContent.trim().replace(/^\d+\s*/, '')).join()), '夜,尾声,晨')
})
test('最近播放 keeps fifty songs', { store: { mp_history: JSON.stringify(Array.from({ length: 45 }, (_, i) => ({ id: 7000 + i, name: `旧歌${i}`, artists: [{ name: '某人' }], at: 1700000000000 - i * 1000 }))) } }, async page => {
  await showsSong(page, NAMES[0]); await loaded(page)
  await press(page, '#btn-next')
  await sounding(page)
  await page.waitForFunction(n => JSON.parse(localStorage.getItem('mp_history'))[0].name === n, NAMES[1])
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('mp_history')).length)
  if (kept < 46) throw new Error(`${kept} songs kept`)
})
test('返回 to a playlist keeps what was typed in its find box', {}, async page => {
  await openPlaylist(page, '深夜开车')
  await page.locator('#pl-filter').fill('晴天')
  await page.waitForFunction(() => document.querySelectorAll('#pl-rows .song-item').length < 20)
  const found = await page.evaluate(() => document.querySelectorAll('#pl-rows .song-item').length)
  await songMenu(page, '#pl-rows .song-item', '专辑：')
  await page.waitForFunction(() => document.querySelector('#pl-head .pl-title')?.textContent.startsWith('专辑'))
  await press(page, '#pl-back')
  await page.waitForFunction(() => document.querySelector('#pl-head .pl-title')?.textContent === '深夜开车' && document.querySelector('#pl-rows .song-item:not(.skeleton)'))
  await page.waitForTimeout(300)
  expect('typed', await page.evaluate(() => document.getElementById('pl-filter').value), '晴天')
  expect('rows', await page.evaluate(() => document.querySelectorAll('#pl-rows .song-item').length), found)
})

/** Runs the steps three at a time; `only` (a pattern) keeps those whose name matches it. */
export async function playbackSteps(env, step, only = '') {
  const waiting = steps.filter(s => new RegExp(only).test(s.name))
  const worker = async () => {
    for (let s; (s = waiting.shift());) {
      let page
      await step(s.name, async () => { page = await reopen(env, s.setup); await s.run(page) })
      await page?.context().browser().close()
    }
  }
  await Promise.all([worker(), worker(), worker()])
}
