const { test } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const { sanitizeApiLog, isSafeExternalUrl, isSamePage, waitForApi } = require('../lib/main-helpers')

test('sanitizeApiLog redacts cookie query values and drops blank lines', () => {
  const input = Buffer.from('GET /login?phone=1&cookie=MUSIC_U=abc123;os=pc\r\n\r\nGET /search?keywords=x\n')
  assert.equal(sanitizeApiLog(input), 'GET /login?phone=1&cookie=[redacted]\nGET /search?keywords=x')
})

test('sanitizeApiLog matches the cookie parameter case-insensitively', () => {
  assert.equal(sanitizeApiLog('/song/url?Cookie=secret'), '/song/url?Cookie=[redacted]')
})

test('sanitizeApiLog leaves lines without a cookie untouched', () => {
  assert.equal(sanitizeApiLog('server running @ http://127.0.0.1:3000'), 'server running @ http://127.0.0.1:3000')
})

test('isSafeExternalUrl allows only http and https', () => {
  assert.equal(isSafeExternalUrl('https://music.163.com/'), true)
  assert.equal(isSafeExternalUrl('http://example.com/a?b=c'), true)
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'smb://host/share', 'not a url', '']) {
    assert.equal(isSafeExternalUrl(bad), false, bad)
  }
})

test('isSamePage: only the player page itself, whatever its query or hash', () => {
  const page = 'file:///Applications/Nebula.app/Contents/Resources/app/app/index.html'
  assert.equal(isSamePage(page + '?api=3000', page), true)
  assert.equal(isSamePage(page + '?api=3001#x', page + '?api=3000'), true)
  for (const other of ['https://example.com/', 'file:///Users/me/Desktop/page.html', 'file:///Applications/Nebula.app/Contents/Resources/app/app/desktop-lyrics.html', 'javascript:alert(1)', 'not a url', '']) {
    assert.equal(isSamePage(other, page), false, other)
  }
})

test('waitForApi resolves once the server answers', async () => {
  const server = http.createServer((req, res) => res.end('ok'))
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  try {
    await waitForApi({ port: server.address().port, retries: 2, delay: 10 })
  } finally {
    server.close()
  }
})

test('waitForApi rejects after the retry budget when nothing listens', async () => {
  const server = http.createServer()
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const { port } = server.address()
  await new Promise(r => server.close(r))
  await assert.rejects(waitForApi({ port, retries: 2, delay: 10 }), /API did not start/)
})

test('isNewerVersion: only a well-formed, strictly newer tag counts', () => {
  const { isNewerVersion, parseVersion } = require('../lib/main-helpers')
  assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3])
  assert.equal(parseVersion('1.2'), null)
  assert.equal(parseVersion('v1.2.3"); alert(1)//'), null)
  assert.equal(isNewerVersion('v1.0.1', '1.0.0'), true)
  assert.equal(isNewerVersion('v1.10.0', '1.9.9'), true)
  assert.equal(isNewerVersion('v1.0.0', '1.0.0'), false)
  assert.equal(isNewerVersion('v0.9.9', '1.0.0'), false)
  assert.equal(isNewerVersion('latest', '1.0.0'), false)
})

const { isPortTaken, pickApiPort } = require('../lib/main-helpers')

test('pickApiPort keeps the preferred port when it is free', async () => {
  // Find a port that is free right now, then ask for it.
  const probe = http.createServer()
  await new Promise(r => probe.listen(0, '127.0.0.1', r))
  const free = probe.address().port
  await new Promise(r => probe.close(r))
  assert.equal(await isPortTaken(free), false)
  assert.equal(await pickApiPort(free), free)
})

test('pickApiPort moves to another free port when another program holds the preferred one', async () => {
  const other = http.createServer((req, res) => res.end('not nebula'))
  await new Promise(r => other.listen(0, '127.0.0.1', r))
  const taken = other.address().port
  try {
    assert.equal(await isPortTaken(taken), true)
    const port = await pickApiPort(taken)
    assert.notEqual(port, taken)
    assert.ok(port > 0 && port < 65536)
  } finally {
    await new Promise(r => other.close(r))
  }
})


test('apiRestartDelay backs off and gives up after five stops in five minutes', () => {
  const { apiRestartDelay } = require('../lib/main-helpers')
  const now = 10 * 60 * 1000
  assert.equal(apiRestartDelay([], now), 500)
  assert.equal(apiRestartDelay([now - 1000], now), 1000)
  assert.equal(apiRestartDelay([now - 3000, now - 2000, now - 1000], now), 4000)
  assert.equal(apiRestartDelay([1, 2, 3, 4, 5].map(k => now - k * 1000), now), null)
  // Stops long ago do not count.
  assert.equal(apiRestartDelay([1, 2, 3, 4, 5].map(k => now - 6 * 60 * 1000 - k), now), 500)
  assert.equal(apiRestartDelay(Array(4).fill(now), now, { cap: 3000 }), 3000)
})
