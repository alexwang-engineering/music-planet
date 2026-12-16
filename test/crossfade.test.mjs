import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fadeCurve, leadSeconds, autoAdvanceNow, GAPLESS_LEAD } from '../app/crossfade.js';

test('fade curves are equal-power: in² + out² = 1 all the way through', () => {
  const up = fadeCurve(0, 1), down = fadeCurve(1, 0);
  assert.equal(up[0], 0); assert.ok(Math.abs(up.at(-1) - 1) < 1e-6);
  assert.equal(down[0], 1); assert.ok(Math.abs(down.at(-1)) < 1e-6);
  for (let i = 0; i < up.length; i++) assert.ok(Math.abs(up[i] ** 2 + down[i] ** 2 - 1) < 1e-5, `i=${i}`);
});

test('fade curve starts from a partial level without a jump', () => {
  const c = fadeCurve(0.4, 0);
  assert.ok(Math.abs(c[0] - 0.4) < 1e-6);
  for (let i = 1; i < c.length; i++) assert.ok(c[i] <= c[i - 1] + 1e-6);
});

test('lead time: the setting, capped at a quarter of the song; tiny lead when 0', () => {
  assert.equal(leadSeconds(5, 200), 5);
  assert.equal(leadSeconds(8, 20), 5);          // 30 s trial clip style cap
  assert.equal(leadSeconds(0, 200), GAPLESS_LEAD);
  assert.equal(leadSeconds(5, 200, 2), 5);      // real seconds at 2x speed
  assert.equal(leadSeconds(5, 0), 0);
});

test('auto-advance fires once inside the lead window and only when sensible', () => {
  const base = { paused: false, duration: 200, currentTime: 190, rate: 1, overlap: 5, repeatOne: false, hasNext: true, alreadyFor: false };
  assert.equal(autoAdvanceNow(base), 0);                                   // 10 s left
  assert.ok(Math.abs(autoAdvanceNow({ ...base, currentTime: 196 }) - 4) < 1e-9);
  assert.equal(autoAdvanceNow({ ...base, currentTime: 196, paused: true }), 0);
  assert.equal(autoAdvanceNow({ ...base, currentTime: 196, repeatOne: true }), 0);
  assert.equal(autoAdvanceNow({ ...base, currentTime: 196, hasNext: false }), 0);
  assert.equal(autoAdvanceNow({ ...base, currentTime: 196, alreadyFor: true }), 0);
  assert.equal(autoAdvanceNow({ ...base, duration: NaN }), 0);
  // at 1.25x, 5 real seconds = 6.25 song seconds
  assert.ok(autoAdvanceNow({ ...base, rate: 1.25, currentTime: 194 }) > 0);
  // gapless: only in the last fraction of a second
  assert.equal(autoAdvanceNow({ ...base, overlap: 0, currentTime: 199 }), 0);
  assert.ok(autoAdvanceNow({ ...base, overlap: 0, currentTime: 199.9 }) > 0);
});

test('continuesAlbum: next track of the same album and disc only', async () => {
  const { continuesAlbum } = await import('../app/crossfade.js');
  const t = (id, no, al = 7, cd = '01') => ({ id, no, cd, al: { id: al } });
  assert.equal(continuesAlbum(t(1, 3), t(2, 4)), true);
  assert.equal(continuesAlbum(t(1, 3), t(2, 5)), false);          // skipped a track
  assert.equal(continuesAlbum(t(1, 4), t(2, 3)), false);          // backwards
  assert.equal(continuesAlbum(t(1, 3), t(2, 4, 8)), false);       // another album
  assert.equal(continuesAlbum(t(1, 3, 7, '01'), t(2, 4, 7, '02')), false);   // another disc
  assert.equal(continuesAlbum({ id: 1, no: 3, album: { id: 7 } }, { id: 2, no: 4, album: { id: 7 } }), true);
  assert.equal(continuesAlbum({ id: 1, al: { id: 7 } }, { id: 2, al: { id: 7 } }), false);   // no track numbers
  assert.equal(continuesAlbum(t(1, 3, null), t(2, 4, null)), false);
  assert.equal(continuesAlbum(null, t(2, 4)), false);
});

test('upNextDue: a few seconds before the blend, only on full songs', async () => {
  const { upNextDue } = await import('../app/crossfade.js');
  assert.equal(upNextDue({ duration: 200, currentTime: 185, overlap: 5 }), false);   // 15 s left
  assert.equal(upNextDue({ duration: 200, currentTime: 191, overlap: 5 }), true);    // 9 s left
  assert.equal(upNextDue({ duration: 200, currentTime: 187, overlap: 12 }), true);   // 13 s left, 12 s blend
  assert.equal(upNextDue({ duration: 200, currentTime: 199.9, overlap: 5 }), false); // ending now
  assert.equal(upNextDue({ duration: 200, currentTime: 195, overlap: 5, paused: true }), false);
  assert.equal(upNextDue({ duration: 20, currentTime: 15 }), false);                 // a jingle
  assert.equal(upNextDue({ duration: Infinity, currentTime: 15 }), false);
  assert.equal(upNextDue({ duration: 200, currentTime: 180, overlap: 5, rate: 2 }), true);   // 20 s at 2× = 10 s
});
