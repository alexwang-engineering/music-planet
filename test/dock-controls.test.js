const { test } = require('node:test')
const assert = require('node:assert/strict')
const { sanitizePlayerUpdate, dockMenuItems, thumbarButtons, PLAYER_COMMANDS } = require('../lib/main-helpers')

test('sanitizePlayerUpdate keeps short plain fields only', () => {
  assert.equal(sanitizePlayerUpdate(null), null)
  assert.equal(sanitizePlayerUpdate('x'), null)
  const u = sanitizePlayerUpdate({ title: '晴天\n\n(live)', artist: 7, playing: 'yes', hasSong: true, extra: { a: 1 } })
  assert.deepEqual(u, { title: '晴天 (live)', artist: '', playing: false, hasSong: true })
  assert.equal(sanitizePlayerUpdate({ title: 'x'.repeat(500) }).title.length, 120)
})

test('dock menu shows the song, then controls that match the state', () => {
  const playing = dockMenuItems({ title: '晴天', artist: '周杰伦', playing: true, hasSong: true }, false)
  assert.deepEqual(playing[0], { label: '晴天 — 周杰伦', enabled: false })
  assert.equal(playing.find(i => i.cmd === 'play-pause').label, '暂停')
  assert.equal(playing.find(i => i.cmd === 'lyrics').label, '打开桌面歌词')
  const idle = dockMenuItems(null, true)
  assert.equal(idle[0].cmd, 'play-pause', 'no song: no title row')
  assert.equal(idle[0].label, '播放')
  assert.equal(idle[0].enabled, false)
  assert.equal(idle.find(i => i.cmd === 'lyrics').label, '关闭桌面歌词')
  for (const i of [...playing, ...idle]) if (i.cmd) assert.ok(PLAYER_COMMANDS.includes(i.cmd))
})

test('thumbar buttons: prev, play/pause, next; disabled with no song', () => {
  const b = thumbarButtons({ playing: true, hasSong: true })
  assert.deepEqual(b.map(x => x.icon), ['prev', 'pause', 'next'])
  assert.deepEqual(b.map(x => x.flags), [[], [], []])
  const idle = thumbarButtons(null)
  assert.equal(idle[1].icon, 'play')
  assert.ok(idle.every(x => x.flags.includes('disabled')))
})
