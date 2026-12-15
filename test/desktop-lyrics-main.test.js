const { test } = require('node:test')
const assert = require('node:assert/strict')
const { defaultLyricsBounds, restoreLyricsBounds, sanitizeLyricsUpdate } = require('../lib/main-helpers')

const screen = { x: 0, y: 0, width: 1440, height: 875 }
const second = { x: 1440, y: 0, width: 1920, height: 1055 }

test('the lyrics window starts centred near the bottom of the screen', () => {
  assert.deepEqual(defaultLyricsBounds(screen), { x: 290, y: 665, width: 860, height: 150 })
  // A narrow screen keeps a 20 px margin each side.
  assert.equal(defaultLyricsBounds({ x: 0, y: 0, width: 800, height: 600 }).width, 760)
})

test('a saved place is kept while it is on a screen, otherwise the default is used', () => {
  const saved = { x: 1600, y: 900, width: 900, height: 140 }
  assert.deepEqual(restoreLyricsBounds(saved, [screen, second], screen), saved)
  // The second display was unplugged.
  assert.deepEqual(restoreLyricsBounds(saved, [screen], screen), defaultLyricsBounds(screen))
  // Mostly off the edge.
  assert.deepEqual(restoreLyricsBounds({ x: 1300, y: 700, width: 900, height: 140 }, [screen], screen), defaultLyricsBounds(screen))
  // Junk in the settings file.
  for (const bad of [null, {}, { x: 'a', y: 0, width: 900, height: 140 }, { x: 0, y: 0, width: 10, height: 140 }, { x: 0, y: 0, width: 900, height: 9000 }]) {
    assert.deepEqual(restoreLyricsBounds(bad, [screen], screen), defaultLyricsBounds(screen))
  }
})

test('sanitizeLyricsUpdate keeps only plain, bounded data', () => {
  const u = sanitizeLyricsUpdate({
    text: '晴天', sub: 'Sunny day', t: 12.5, rate: 1.25, playing: true,
    words: [{ time: 12, end: 12.4, text: '晴' }, { time: 12.4, end: 13, text: '天', extra: 1 }],
    colours: ['#ff66aa', 'red', '#123456', '#000000'],
    html: '<img onerror=alert(1)>',
  })
  assert.deepEqual(u, {
    text: '晴天', sub: 'Sunny day', t: 12.5, rate: 1.25, playing: true, hint: '',
    words: [{ time: 12, end: 12.4, text: '晴' }, { time: 12.4, end: 13, text: '天' }],
    colours: ['#ff66aa', '#ffffff', '#123456'],
  })
  assert.equal(sanitizeLyricsUpdate(null), null)
  assert.equal(sanitizeLyricsUpdate('x'), null)
  const big = sanitizeLyricsUpdate({ text: 'x'.repeat(5000), words: Array(500).fill({ time: NaN, end: Infinity, text: 1 }), rate: 99 })
  assert.equal(big.text.length, 400)
  assert.equal(big.words.length, 200)
  assert.deepEqual(big.words[0], { time: 0, end: 0, text: '' })
  assert.equal(big.rate, 4)
  assert.equal(big.playing, false)
})
