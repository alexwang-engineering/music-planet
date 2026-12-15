// Runs axe on the demo page (app/index.html?demo, built-in sample tracks, no
// NetEase service) in Chromium at the desktop app's narrowest window (1100 px,
// main.js minWidth) and at 1280 px, with each
// panel people open: visual modes, speed and sound, the tempo tuner and the
// queue. Fails on any WCAG 2.x A/AA finding and on Label in Name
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
await browser.close()
server.close()
if (found.length) {
  console.log('\n' + found.join('\n'))
  process.exit(1)
}
