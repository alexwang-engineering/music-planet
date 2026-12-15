import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestOf, UrlCache } from '../app/song-loader.js';

const later = (ms, v) => new Promise(r => setTimeout(() => r(v), ms));

test('bestOf runs all levels at once and prefers the best that works', async () => {
  const t0 = Date.now();
  const r = await bestOf([
    { quality: 'hi', run: () => later(60, null) },
    { quality: 'mid', run: () => later(60, { url: 'm' }) },
    { quality: 'low', run: () => later(60, { url: 'l' }) },
  ]);
  assert.equal(r.url, 'm');
  assert.equal(r.quality, 'mid');
  assert.ok(Date.now() - t0 < 150, 'parallel, not 180 ms in sequence');
});

test('bestOf: errors count as misses; all missing gives null', async () => {
  assert.equal((await bestOf([{ quality: 'a', run: () => { throw new Error('x'); } }, { quality: 'b', run: async () => ({ url: 'u' }) }])).url, 'u');
  assert.equal(await bestOf([{ quality: 'a', run: async () => null }]), null);
});

test('UrlCache reuses fresh entries, reloads stale ones, forgets failures', async () => {
  let now = 0, calls = 0;
  const c = new UrlCache(1000, () => now);
  const load = async () => ({ url: 'u' + (++calls) });
  assert.equal((await c.get(1, load)).url, 'u1');
  assert.equal((await c.get(1, load)).url, 'u1');
  assert.ok(c.has(1));
  now = 2000;
  assert.ok(!c.has(1));
  assert.equal((await c.get(1, load)).url, 'u2');
  assert.equal(await c.get(2, async () => null), null);
  assert.ok(!c.has(2));
});

test('levelsFor starts at the chosen quality and falls back down', async () => {
  const { levelsFor } = await import('../app/song-loader.js');
  assert.deepEqual(levelsFor('exhigh'), ['exhigh', 'standard']);
  assert.deepEqual(levelsFor('lossless'), ['lossless', 'exhigh', 'standard']);
  assert.deepEqual(levelsFor('hires'), ['hires', 'lossless', 'exhigh', 'standard']);
  assert.deepEqual(levelsFor('nonsense'), ['exhigh', 'standard']);
  assert.deepEqual(levelsFor(undefined), ['exhigh', 'standard']);
});

test('qualityOf labels what NetEase sent, not what was asked', async () => {
  const { qualityOf } = await import('../app/song-loader.js');
  assert.equal(qualityOf({ level: 'exhigh', br: 320000 }, 'lossless').label, '极高', 'a non-VIP lossless request comes back as 320k');
  assert.equal(qualityOf({ level: 'lossless', br: 1411000 }, 'lossless').label, '无损');
  assert.equal(qualityOf({ br: 999000 }, 'hires').label, '无损');
  assert.equal(qualityOf({ br: 2304000 }, 'hires').label, 'Hi-Res');
  assert.equal(qualityOf({ br: 128000 }, 'standard').label, '标准');
  assert.equal(qualityOf({}, 'exhigh').label, '极高');
});
