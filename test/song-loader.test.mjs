import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestOf, UrlCache, trialStartOf } from '../app/song-loader.js';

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

test('bestOf: when no level could reach NetEase it rejects as unreachable, not "no URL"', async () => {
  const net = () => { throw new TypeError('Failed to fetch'); };
  const http502 = () => { throw new Error('HTTP 502'); };
  await assert.rejects(bestOf([{ quality: 'a', run: net }, { quality: 'b', run: http502 }]), e => e.unreachable === true);
  // One level answered "no URL" (a real refusal): that is a miss, not a network problem.
  assert.equal(await bestOf([{ quality: 'a', run: net }, { quality: 'b', run: async () => null }]), null);
  // A refusal NetEase sent (HTTP 400 with -460, 404 no copyright) is a miss too.
  assert.equal(await bestOf([{ quality: 'a', run: () => { throw new Error('HTTP 400'); } }, { quality: 'b', run: net }]), null);
});

test('isUnreachable tells network failures from NetEase refusals', async () => {
  const { isUnreachable } = await import('../app/song-loader.js');
  assert.equal(isUnreachable(new TypeError('Failed to fetch')), true);
  assert.equal(isUnreachable(Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })), true);
  assert.equal(isUnreachable(new Error('HTTP 502')), true);
  assert.equal(isUnreachable(new Error('HTTP 500')), true);
  assert.equal(isUnreachable(new Error('HTTP 400')), false);
  assert.equal(isUnreachable(new Error('HTTP 5000')), false);
  assert.equal(isUnreachable(new TypeError('x is not a function')), false);
  assert.equal(isUnreachable(null), false);
});

test('UrlCache passes "unreachable" on (and does not cache it); other failures become null', async () => {
  const cache = new UrlCache();
  const down = Object.assign(new Error('down'), { unreachable: true });
  await assert.rejects(cache.get(1, async () => { throw down; }), e => e === down);
  assert.equal((await cache.get(1, async () => ({ url: 'u' }))).url, 'u', 'retried after the failure');
  assert.equal(await cache.get(2, async () => { throw new Error('other'); }), null);
});

test('trialStartOf: a 试听 clip cut from the middle shifts the lyric clock, a full file never does', () => {
  assert.equal(trialStartOf({ start: 62, end: 92 }, 30.04), 62);
  assert.equal(trialStartOf({ start: 62, end: 92 }, 27), 62, 'a few seconds off is still the clip');
  assert.equal(trialStartOf({ start: 0, end: 30 }, 30), 0, 'clip from the beginning');
  assert.equal(trialStartOf({ start: 62, end: 92 }, 245), 0, 'full-length file');
  assert.equal(trialStartOf({ start: 62, end: 92 }, NaN), 0, 'length not known yet');
  assert.equal(trialStartOf({ start: 92, end: 62 }, 30), 0);
  assert.equal(trialStartOf(null, 30), 0);
  assert.equal(trialStartOf({ start: '62', end: '92' }, 30), 62);
});
