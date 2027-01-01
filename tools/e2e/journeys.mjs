// Everyday journeys through the player, logged in against a NetEase stand-in
// (tools/e2e/stub-api.mjs): the library, opening a playlist and playing from it,
// lyrics, the song menu, search, comments, the shortcut sheet, the queue, 每日推荐
// and 私人 FM. Fails on a step that does not happen, on any page error, and on a
// console error.
//
// Unit tests cannot see the page, and axe only reads it: these catch the code that
// is there but no longer runs (a handler that lost its place, a shortcut row that
// ended up in the dock).
//
//   npm ci --prefix tools/a11y && (cd tools/a11y && npx playwright install chromium)
//   node tools/e2e/journeys.mjs
//
// `journeys.mjs everyday` or `journeys.mjs playback [part of a name]` runs one part.
// CHROME_PATH=/path/to/chrome uses an installed browser instead.
import { createRequire } from 'node:module'
import { playbackSteps } from './playback.mjs'
import { startStub } from './stub-api.mjs'

const require = createRequire(new URL('../a11y/package.json', import.meta.url))
const { chromium } = require('playwright')

const stub = await startStub()
const launch = () => chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
})
const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.setDefaultTimeout(15000)
const problems = []
page.on('pageerror', e => problems.push(`page error: ${e.message}`))
page.on('console', m => {
  if (m.type() !== 'error') return
  // WebGL performance notes from the software renderer are not the app's, and a NetEase
  // route the stand-in does not answer is the player's "no answer" path, not a fault.
  if (/GL Driver|GPU stall|WebGL/.test(m.text()) || m.location().url?.startsWith(stub.apiOrigin)) return
  problems.push(`console error: ${m.text()} ${m.location().url || ''}`.trim())
})
await page.addInitScript(() => {
  if (location.protocol === 'about:') return   // the blank page before the playback steps has no storage
  localStorage.setItem('netease_cookie', 'MUSIC_U=stub')
  localStorage.setItem('mp_hint_v1', '1')
})

let failed = 0
async function step(name, fn) {
  try { await fn(); console.log(`✓ ${name}`) }
  catch (e) {
    failed++
    // What the player showed when the step gave up, to tell a slow runner from a real fault.
    const seen = await page.evaluate(() => ({
      title: document.getElementById('bar-title')?.textContent.trim(),
      playing: document.body.classList.contains('body-playing'),
      rows: document.querySelectorAll('#pl-rows .song-item').length,
      toast: document.querySelector('#toast')?.textContent.trim() || '',
    })).catch(() => ({}))
    console.log(`✗ ${name}\n    ${String(e.message).split('\n')[0]}\n    player: ${JSON.stringify(seen)}`)
  }
}
// textContent, not innerText: a list that is still fading in (visibility: hidden for a
// frame or two) has no innerText yet, and a slow runner read '' for a song's name.
const text = async sel => (await page.locator(sel).first().textContent()) ?? ''
const until = (fn, arg) => page.waitForFunction(fn, arg)
// A click from the page itself: Playwright's own click waits while a notice covers the dock.
const press = sel => page.locator(sel).first().evaluate(el => el.click())
const queueNames = () => page.evaluate(() => {
  const btn = document.getElementById('btn-queue')
  btn.click()
  const names = [...document.querySelectorAll('#queue-list .queue-item')].map(r => r.querySelector('.q-name')?.textContent.trim())
  btn.click()
  return names
})

// A slow network: each song takes 0.7 s to arrive. (A fresh address per song, so
// the browser has nothing of it cached.)
async function slowSongs() {
  await page.route(/\/song\/url/, async r => {
    const res = await r.fetch()
    const body = await res.json()
    for (const d of body.data || []) if (d.url) d.url += `?slow=${Date.now()}`
    await r.fulfill({ response: res, json: body })
  })
  await page.route(/\.mp3\?slow=/, async r => { await new Promise(res => setTimeout(res, 700)); await r.continue() })
}

if (process.argv[2] === 'playback') {
  await playbackSteps({ launch, stub, problems }, step, process.argv[3])
  if (problems.length) console.log(problems.slice(0, 5).join('\n'))
  await browser.close()
  stub.close()
  process.exit(failed || problems.length ? 1 : 0)
}

await page.goto(stub.appUrl)

await step('我的歌单 lists the account\'s playlists', async () => {
  await press('#tab-mylist')
  await until(() => ['深夜开车', '收藏：华语经典'].every(n => [...document.querySelectorAll('#mylist-wrap .my-playlist-item')].some(r => r.textContent.includes(n))))
})

let picked = ''
await step('A playlist opens and a song plays from it', async () => {
  await page.evaluate(() => [...document.querySelectorAll('#mylist-wrap .my-playlist-item')].find(r => r.textContent.includes('深夜开车')).click())
  await until(() => document.querySelectorAll('#pl-rows .song-item').length === 20)
  picked = ((await page.locator('#pl-rows .song-item').nth(2).locator('.song-name').textContent()) ?? '').trim()
  if (!picked) throw new Error('the third row has no song name')
  await press('#pl-rows .song-item:nth-child(3)')
  await until(name => document.getElementById('bar-title')?.textContent.trim() === name, picked)
  const queue = await queueNames()
  if (queue.length !== 20) throw new Error(`queue holds ${queue.length} songs, expected 20`)
})

await step('Lyrics follow the song', async () => {
  await until(() => [...document.querySelectorAll('.lyric-line')].some(l => l.textContent.includes('窗外的麻雀')))
})

await step('下一首播放 from the song menu puts the song next', async () => {
  const row = page.locator('#pl-rows .song-item').nth(7)
  const name = ((await row.locator('.song-name').textContent()) ?? '').trim()
  await row.evaluate(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + 40, clientY: r.top + 10 })) })
  await until(() => !document.getElementById('ctx-menu').classList.contains('hidden'))
  await page.locator('#ctx-menu .ctx-item', { hasText: '下一首播放' }).first().evaluate(el => el.click())
  const queue = await queueNames()
  const at = queue.indexOf(picked)
  if (queue[at + 1] !== name) throw new Error(`after 「${picked}」 the queue has 「${queue[at + 1]}」, expected 「${name}」`)
})

await step('Search finds and plays a song', async () => {
  await page.fill('#search-input', '稻香')
  await page.keyboard.press('Enter')
  await until(() => [...document.querySelectorAll('#playlist-wrap .song-item .song-name')].some(n => n.textContent.includes('稻香')))
  await page.evaluate(() => [...document.querySelectorAll('#playlist-wrap .song-item')].find(r => r.textContent.includes('稻香')).click())
  await until(() => document.getElementById('bar-title')?.textContent.includes('稻香'))
})

await step('C opens the comments of the song playing', async () => {
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('c')
  await until(() => !document.getElementById('comments-panel').classList.contains('hidden') && document.querySelectorAll('#comments-list .cm-item').length >= 10)
  await page.keyboard.press('Escape')
  await until(() => document.getElementById('comments-panel').classList.contains('hidden'))
})

await step('? opens the shortcut sheet, and every shortcut row is in it', async () => {
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('?')
  await until(() => !document.getElementById('shortcut-help').classList.contains('hidden'))
  const stray = await page.evaluate(() => [...document.querySelectorAll('.row kbd')].map(k => k.closest('.row')).filter(r => !r.closest('#shortcut-help')).map(r => r.textContent.trim()))
  if (stray.length) throw new Error(`shortcut rows outside the sheet: ${stray.join(' | ')}`)
  await page.keyboard.press('Escape')
  await until(() => document.getElementById('shortcut-help').classList.contains('hidden'))
})

await step('Space pauses and plays', async () => {
  await page.evaluate(() => document.activeElement?.blur())
  await until(() => document.body.classList.contains('body-playing'))
  await page.keyboard.press('Space')
  await until(() => !document.body.classList.contains('body-playing'))
  await page.keyboard.press('Space')
  await until(() => document.body.classList.contains('body-playing'))
})

await step('Pausing a song while it loads keeps it, paused', async () => {
  // A slow network: the song takes a moment to arrive, and 暂停 comes first.
  await slowSongs()
  await page.evaluate(() => document.querySelector('[aria-label="返回"], #pl-back')?.click())
  await page.evaluate(() => document.getElementById('tab-mylist').click())
  await page.evaluate(() => [...document.querySelectorAll('#mylist-wrap .my-playlist-item')].find(r => r.textContent.includes('深夜开车')).click())
  await until(() => document.querySelectorAll('#pl-rows .song-item').length === 20)
  const name = await page.evaluate(() => {
    const row = document.querySelectorAll('#pl-rows .song-item')[5]
    row.click()
    setTimeout(() => document.getElementById('btn-play-pause').click(), 200)
    return row.querySelector('.song-name').textContent.trim()
  })
  await until(n => document.getElementById('bar-title')?.textContent.trim() === n, name)
  await page.waitForTimeout(1500)
  const now = await page.evaluate(() => ({ title: document.getElementById('bar-title').textContent.trim(), playing: document.body.classList.contains('body-playing') }))
  if (now.title !== name || now.playing) throw new Error(`after 暂停 the player shows 「${now.title}」${now.playing ? ', playing' : ''}; expected 「${name}」, paused`)
  await page.unroute(/\.mp3$/)
})

await step('下一首 then 上一首 while the next song loads goes back', async () => {
  await page.evaluate(() => document.querySelectorAll('#pl-rows .song-item')[2].click())
  await until(() => document.body.classList.contains('body-playing') && !document.getElementById('audio').paused)
  const name = await page.evaluate(() => {
    const el = document.getElementById('audio')
    el.currentTime = 10   // well into the song, where 上一首 alone would restart it
    return document.getElementById('bar-title').textContent.trim()
  })
  await slowSongs()
  await page.evaluate(() => {
    document.getElementById('btn-next').click()
    setTimeout(() => document.getElementById('btn-prev').click(), 150)
  })
  await page.waitForTimeout(2000)
  const now = await page.evaluate(() => document.getElementById('bar-title').textContent.trim())
  await page.unrouteAll()
  if (now !== name) throw new Error(`the player shows 「${now}」, expected 「${name}」 again`)
})

await step('A song leaves the queue and 撤销 brings it back', async () => {
  await page.evaluate(() => { if (document.getElementById('queue-panel').classList.contains('hidden')) document.getElementById('btn-queue').click() })
  await until(() => document.querySelectorAll('#queue-list .queue-row').length > 2)
  const before = await page.evaluate(() => [...document.querySelectorAll('#queue-list .q-name')].map(n => n.textContent.trim()))
  await page.evaluate(() => [...document.querySelectorAll('#queue-list .queue-row')].at(-1).querySelector('.q-remove').click())
  await until(n => document.querySelectorAll('#queue-list .queue-row').length === n - 1, before.length)
  await press('#toast .toast-action')
  await until(n => document.querySelectorAll('#queue-list .queue-row').length === n, before.length)
  const after = await page.evaluate(() => [...document.querySelectorAll('#queue-list .q-name')].map(n => n.textContent.trim()))
  if (after.join() !== before.join()) throw new Error('the queue after 撤销 is not the queue before')
  await press('#btn-queue')
})

await step('为你推荐: 每日推荐 opens and plays', async () => {
  await press('#tab-discover')
  await until(() => document.querySelector('#discover-wrap .daily-row') && document.querySelectorAll('#discover-wrap .rec-tile:not(.skeleton)').length >= 2)
  await page.evaluate(() => document.querySelector('#discover-wrap .daily-row .row-open').click())
  await until(() => document.querySelectorAll('#discover-wrap #pl-rows .song-item').length === 30)
  const first = await page.evaluate(() => document.querySelector('#discover-wrap #pl-rows .song-item .song-name').textContent.trim())
  await press('#discover-wrap #pl-rows .song-item')
  await until(n => document.getElementById('bar-title')?.textContent.trim() === n, first)
  await press('#pl-back')
})

await step('排行榜: a chart shows each song\'s place, and 更多榜单 opens the rest', async () => {
  await until(() => document.querySelectorAll('#discover-wrap .chart-row:not(.skeleton)').length === 4 && !document.querySelector('#discover-wrap .chart-more').hidden)
  await press('#discover-wrap .chart-row')
  await until(() => document.querySelectorAll('#discover-wrap #pl-rows .song-item').length === 20)
  const ranks = await page.evaluate(() => [...document.querySelectorAll('#pl-rows .song-item')].map(r => r.querySelector('.song-rank')?.textContent + (r.querySelector('.song-rank.top') ? '*' : '')))
  if (ranks.slice(0, 4).join(' ') !== '1* 2* 3* 4' || ranks[19] !== '20') throw new Error(`chart rows start ${ranks.slice(0, 4).join(' ')} and end ${ranks[19]}`)
  await press('#pl-back')
  await until(() => document.querySelector('#discover-wrap .chart-more'))
  const label = await page.evaluate(() => document.querySelector('#discover-wrap .chart-more').textContent)
  if (!label.includes('3')) throw new Error(`更多榜单 says 「${label}」, expected 3 more charts`)
  await press('#discover-wrap .chart-more')
  await until(() => document.querySelectorAll('#discover-wrap .chart-more-grid .rec-tile').length === 3)
  // On a cover the arrow keys move between covers and leave the volume alone.
  const volume = await page.evaluate(() => document.getElementById('volume-slider').value)
  await page.locator('#discover-wrap .chart-more-grid .rec-tile').first().focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  const at = await page.evaluate(() => ({ i: [...document.querySelectorAll('#discover-wrap .chart-more-grid .rec-tile')].indexOf(document.activeElement), volume: document.getElementById('volume-slider').value }))
  if (at.i !== 2 || at.volume !== volume) throw new Error(`after → ↓ focus is on cover ${at.i + 1} (expected 3) and the volume went from ${volume} to ${at.volume}`)
  await page.evaluate(() => document.activeElement.blur())
})

await step('An album opens from the song menu with numbered tracks', async () => {
  await page.evaluate(() => document.querySelector('#discover-wrap .daily-row .row-open').click())
  await until(() => document.querySelectorAll('#discover-wrap #pl-rows .song-item').length === 30)
  await page.locator('#pl-rows .song-item').nth(3).evaluate(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + 40, clientY: r.top + 10 })) })
  await until(() => !document.getElementById('ctx-menu').classList.contains('hidden'))
  await page.locator('#ctx-menu .ctx-item', { hasText: '专辑：' }).first().evaluate(el => el.click())
  await until(() => document.querySelector('.pl-title')?.textContent.includes('专辑') && document.querySelectorAll('#pl-rows .song-item .song-no').length > 0)
  const rows = await page.evaluate(() => [...document.querySelectorAll('#pl-rows .song-item')].map(r => ({ no: r.querySelector('.song-no')?.textContent, cover: !!r.querySelector('.song-thumb') })))
  if (rows.some((r, i) => r.no !== String(i + 1) || r.cover)) throw new Error(`album rows: ${JSON.stringify(rows.slice(0, 4))}`)
  await press('#pl-back')   // to 每日推荐, where the album was opened, and from there to 为你推荐
  await until(() => document.querySelectorAll('#discover-wrap #pl-rows .song-item').length === 30)
  await press('#pl-back')
  await until(() => document.querySelector('#discover-wrap .fm-card, #discover-wrap .daily-row'))
})

await step('私人 FM plays on, and 下一首 tops it up', async () => {
  await until(() => document.querySelector('#discover-wrap .fm-card .fm-play'))
  await press('#discover-wrap .fm-card .fm-play')
  await until(() => document.body.classList.contains('body-playing') && document.querySelector('.fm-card .fm-title')?.textContent.trim() === document.getElementById('bar-title').textContent.trim())
  const seen = new Set([await text('#bar-title')])
  // Three songs come at a time: the fourth 下一首 needs more from NetEase.
  for (let i = 0; i < 4; i++) {
    const was = await text('#bar-title')
    await press('#btn-next')
    await until(w => { const t = document.getElementById('bar-title').textContent.trim(); return t && t !== w }, was)
    seen.add(await text('#bar-title'))
  }
  if (seen.size < 5) throw new Error(`FM played ${[...seen].join(' / ')}: expected 5 different songs`)
})

await page.goto('about:blank')   // its music and 3D would slow the pages that follow
if (process.argv[2] !== 'everyday') await playbackSteps({ launch, stub, problems }, step)

await step('No page or console errors', async () => {
  if (problems.length) throw new Error(problems.slice(0, 5).join(' / '))
})

await browser.close()
stub.close()
if (failed) { console.log(`\n${failed} journey step(s) failed`); process.exit(1) }
console.log('\nAll journeys passed')
