// Runs axe on the demo page (app/index.html?demo, built-in sample tracks, no
// NetEase service) in Chromium at the desktop app's narrowest window (1100 px,
// main.js minWidth) and at 1280 px, with each
// panel people open: visual modes, speed and sound, the tempo tuner and the
// queue; then keyboard journeys at 1280 px (Space on a focused button,
// mute, the progress slider, playing from the queue). Fails on any WCAG 2.x
// A/AA finding and on Label in Name
// (WCAG 2.5.3), which axe leaves off by default.
//
//   npm ci --prefix tools/a11y && (cd tools/a11y && npx playwright install chromium)
//   node tools/a11y/check.mjs
//
// CHROME_PATH=/path/to/chrome uses an installed browser instead.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, join, normalize, resolve } from 'node:path'

const require = createRequire(new URL('./package.json', import.meta.url))
const { chromium } = require('playwright')
const AXE = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')

const APP = resolve(new URL('../../app', import.meta.url).pathname)
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' }

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path === '/') path = '/index.html'
  const file = join(APP, path)
  if (!file.startsWith(APP)) { res.writeHead(403).end(); return }
  try {
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

async function audit(page, state) {
  await page.addScriptTag({ content: AXE })
  return page.evaluate(async state => {
    const result = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'] },
      rules: { 'label-content-name-mismatch': { enabled: true } },
    })
    return result.violations.map(v => `${state}: ${v.id} (${v.impact}): ${v.help}\n      ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join('\n      ')}`)
  }, state)
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const found = []
// Phone widths are left out until PR #80 (the iPhone layout) lands: on main the
// queue panel is 2 px wide at 390 px and the dock pushes speed and tuner off
// screen, both of which #80 fixes.
for (const width of [1100, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  await context.route(url => !url.href.startsWith(base), route => route.abort())
  const page = await context.newPage()
  page.on('pageerror', e => found.push(`${width} px: page error: ${e.message}`))
  await page.goto(base + 'index.html?demo', { waitUntil: 'load' })
  await page.waitForTimeout(800)
  // Each panel opens from its button and closes again with the same button.
  const panels = [['visual modes', '#btn-visual'], ['speed and sound', '#btn-speed'], ['tempo tuner', '#btn-tuner'], ['queue', '#btn-queue']]
  const states = [['player', null], ...panels]
  for (const [state, button] of states) {
    if (button) await page.click(button)
    await page.waitForTimeout(400)
    const v = await audit(page, `${state} at ${width} px`)
    console.log(v.length ? `✗ ${state} at ${width} px` : `✓ ${state} at ${width} px`)
    found.push(...v)
    if (button) { await page.click(button); await page.waitForTimeout(200) }
  }
  await context.close()
}

// Keyboard journeys (the demo player at 1280 px): things axe can't see.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.route(url => !url.href.startsWith(base), route => route.abort())
  // Count play() calls instead of playing sound.
  await context.addInitScript(() => { window.__plays = 0; HTMLMediaElement.prototype.play = function () { window.__plays++; return Promise.resolve() } })
  const page = await context.newPage()
  await page.goto(base + 'index.html?demo', { waitUntil: 'load' })
  await page.waitForTimeout(800)
  const expect = (ok, what) => { console.log(`${ok ? '✓' : '✗'} keyboard: ${what}`); if (!ok) found.push(`keyboard: ${what}`) }
  const open = id => page.evaluate(id => !document.getElementById(id).classList.contains('hidden'), id)
  // Each journey reports a failure instead of stopping the rest.
  const step = async (what, fn) => { try { await fn() } catch (e) { expect(false, `${what} (${e.message.split('\n')[0]})`) } }
  page.setDefaultTimeout(5000)
  const pageLog = []
  page.on('console', m => pageLog.push(`${m.type()}: ${m.text().slice(0, 120)}`))

  await step('Space on a focused button', async () => {
  await page.focus('#btn-visual')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  expect(await open('visual-panel') && await page.evaluate(() => window.__plays) === 0, 'Space presses the focused 视觉模式 button (and does not start the music)')
  // Close it again, whether or not Escape closes this popover in this version.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  if (await open('visual-panel')) {
    await page.focus('#btn-visual')
    await page.keyboard.press('Space')
    await page.waitForTimeout(200)
  }
  })

  await step('mute button', async () => {
  await page.focus('#btn-mute')
  await page.keyboard.press('Enter')
  expect(await page.getAttribute('#btn-mute', 'aria-pressed') === 'true', 'Enter on 静音 mutes')
  await page.keyboard.press('Enter')
  })

  await step('full screen from the keyboard', async () => {
  await page.focus('#btn-mute')
  await page.keyboard.press('f')
  await page.waitForTimeout(700)
  await page.keyboard.press('Tab')
  // The bar fades in over 0.6 s; on a busy machine a fixed wait caught it part-way.
  await page.waitForFunction(() => getComputedStyle(document.getElementById('bottom-bar')).opacity > 0.9, null, { timeout: 5000 }).catch(() => {})
  const s = await page.evaluate(() => ({
    inLibrary: document.getElementById('left-panel').contains(document.activeElement),
    barShown: getComputedStyle(document.getElementById('bottom-bar')).opacity > 0.9,
  }))
  expect(!s.inLibrary && s.barShown, 'in full screen, Tab skips the hidden library and shows the controls')
  await page.keyboard.press('Shift+/')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => document.body.classList.contains('immersive')), 'Escape on the shortcut sheet closes only the sheet')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => !document.body.classList.contains('immersive') && !document.getElementById('left-panel').inert), 'the next Escape leaves full screen')
  })

  expect(await page.getAttribute('#progress-bar-wrap', 'role') === 'slider' && await page.getAttribute('#progress-bar-wrap', 'tabindex') === '0', 'the progress bar is a focusable slider')

  await step('queue from the keyboard', async () => {
  await page.click('#btn-play-pause')
  // Start from a song that is really playing, so its loading cannot land in the middle of the journey.
  await page.waitForFunction(() => [...document.querySelectorAll('audio')].some(a => !a.paused && a.currentTime > 0), null, { timeout: 8000 }).catch(() => {})
  await page.focus('#btn-queue')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  const second = page.locator('#queue-list .queue-item').nth(1)
  const before = await page.textContent('#bar-title')
  await second.focus()
  const pressedRow = await page.evaluate(() => `${document.activeElement?.dataset?.idx}: ${document.activeElement?.textContent?.replace(/\s+/g, ' ').trim()}`)
  await page.keyboard.press('Enter')
  // The title changes once the song has loaded, which is slower on a CI runner.
  const changed = await page.waitForFunction(b => document.getElementById('bar-title').textContent !== b, before, { timeout: 4000 })
    .then(() => true, () => false)
  const ok = await second.evaluate(e => e.tagName) === 'BUTTON' && changed
  if (!ok) {
    console.log('    queue journey:', before, '→', await page.textContent('#bar-title'), '| focus on', await page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className}`))
    console.log('    pressed row:', pressedRow, '| audio:', await page.evaluate(() => [...document.querySelectorAll('audio')].map(a => `${a.paused ? 'paused' : 'playing'}@${a.currentTime.toFixed(1)} err=${a.error?.code ?? '-'} src=${(a.currentSrc || '').split('/').pop()}`).join(' ; ')))
    console.log('    console:', pageLog.slice(-8).join(' | '))
  }
  expect(ok, 'Tab to a queue item and Enter plays it')
  })

  // A panel opened from the keyboard takes the focus, and Escape gives it back to its button.
  const focusIn = id => page.waitForFunction(id => document.getElementById(id).contains(document.activeElement), id, { timeout: 3000 }).then(() => true, () => false)
  const focusOn = id => page.waitForFunction(id => document.activeElement?.id === id, id, { timeout: 3000 }).then(() => true, () => false)
  await step('dock popover from the keyboard', async () => {
  await page.keyboard.press('Escape')   // the queue from the journey above
  await page.waitForTimeout(200)
  for (const [panel, button, name] of [['visual-panel', 'btn-visual', '视觉模式'], ['speed-panel', 'btn-speed', '速度与音效'], ['tuner-panel', 'btn-tuner', '节奏调节器']]) {
    await page.focus('#' + button)
    await page.keyboard.press('Enter')
    const inside = await focusIn(panel)
    await page.keyboard.press('Escape')
    const back = await focusOn(button)
    expect(inside && back && !(await open(panel)), `Enter on ${name} moves the focus into its popover, Escape returns it`)
  }
  })

  await step('comments from the keyboard', async () => {
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('c')
  const inside = await focusIn('comments-panel')
  const wasOpen = await open('comments-panel')
  await page.keyboard.press('Escape')
  const back = await focusOn('btn-comments')
  expect(wasOpen && inside && back && !(await open('comments-panel')), 'C opens 热评 with the focus in it, Escape returns to its button')
  })
  await context.close()
}
await browser.close()
server.close()
if (found.length) {
  console.log('\n' + found.join('\n'))
  process.exit(1)
}
