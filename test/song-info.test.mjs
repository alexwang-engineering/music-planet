import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, megabytes, kbps, qualitiesOf, feeLabel, releaseDate, songFacts } from '../app/song-info.js';

test('clock, megabytes and kbps read like the app elsewhere', () => {
  assert.equal(clock(187000), '3:07');
  assert.equal(clock(3725000), '1:02:05');
  assert.equal(clock(0), '');
  assert.equal(megabytes(4404019), '4.2 MB');
  assert.equal(megabytes(150 * 1048576), '150 MB');
  assert.equal(megabytes(null), '');
  assert.equal(kbps(320000), '320 kbps');
  assert.equal(kbps(1411000), '1411 kbps');
  assert.equal(kbps(undefined), '');
});

test('qualities are listed best first, only the ones NetEase has', () => {
  assert.deepEqual(qualitiesOf({ sq: { br: 1411000 }, h: { br: 320000 }, l: { br: 128000 }, hr: null }), ['无损', '极高', '标准']);
  assert.deepEqual(qualitiesOf(null), []);
});

test('fee and date say nothing when unknown', () => {
  assert.equal(feeLabel(1), 'VIP 会员');
  assert.equal(feeLabel(8), '免费');
  assert.equal(feeLabel(99), '');
  assert.equal(releaseDate(0), '');
  assert.match(releaseDate(Date.UTC(2003, 6, 30, 16)), /^2003-07-3[01]$/);
});

test('songFacts: rows in order, empty ones left out', () => {
  const song = { id: 186016, name: '晴天', dt: 269000, fee: 8, ar: [{ name: '周杰伦' }], al: { name: '叶惠美' } };
  const detail = { publishTime: Date.UTC(2003, 6, 31), alia: [], tns: ['Sunny Day'], pop: 100, sq: { br: 999000 }, h: { br: 320000 } };
  const rows = songFacts(song, detail, { label: '极高', br: 320000, size: 10773442, type: 'mp3' });
  assert.deepEqual(rows.map(r => r.label), ['歌名', '歌手', '专辑', '时长', '发行', '正在播放', '网易云音质', '版权', '热度', '歌曲 ID']);
  assert.equal(rows[0].value, '晴天（Sunny Day）');
  assert.equal(rows[5].value, '极高 · 320 kbps · MP3 · 10.3 MB');
  assert.equal(rows[6].value, '无损 · 极高');
  assert.equal(rows[9].value, '186016');
});

test('songFacts: a song from the list alone, and a local file', () => {
  assert.deepEqual(songFacts({ id: 1, name: 'A', ar: [], al: {}, dt: 0, fee: 0 }).map(r => r.label), ['歌名', '版权', '歌曲 ID']);
  const local = songFacts({ id: 'local:3', local: true, name: '录音', ar: [{ name: '我' }], al: { name: '' }, dt: 61000 }, null, { label: '本地' });
  assert.deepEqual(local.map(r => [r.label, r.value]), [['歌名', '录音'], ['歌手', '我'], ['时长', '1:01'], ['正在播放', '本地'], ['来源', '电脑上的文件']]);
});
