import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePositions, rememberAt, resumePoint, LONG_MIN_S, KEEP } from '../app/long-resume.js';

test('only long tracks are remembered, and only part-way', () => {
  let s = {};
  s = rememberAt(s, 7, 120, 240, 1000);
  assert.deepEqual(s, {}, 'a 4-minute song starts from the top');
  s = rememberAt(s, 7, 754.6, 1800, 1000);
  assert.deepEqual(s, { 7: { t: 754, at: 1000 } });
  assert.equal(rememberAt(s, 7, 754, 1800, 1000)['7'].t, 754);
  assert.deepEqual(rememberAt(s, 7, 10, 1800), {}, 'back at the opening clears it');
  assert.deepEqual(rememberAt(s, 7, 1780, 1800), {}, 'nearly finished clears it');
  const same = {};
  assert.equal(rememberAt(same, 8, 5, 1800), same, 'nothing to clear: same object');
  assert.equal(rememberAt(s, 9, NaN, 1800), s);
  assert.equal(rememberAt(s, 9, 100, NaN), s);
  assert.equal(LONG_MIN_S, 600);
});

test('keeps the newest KEEP positions', () => {
  let s = {};
  for (let i = 0; i < KEEP + 5; i++) s = rememberAt(s, i, 100, 3600, i);
  assert.equal(Object.keys(s).length, KEEP);
  assert.equal(s['0'], undefined);
  assert.equal(s[String(KEEP + 4)].t, 100);
});

test('resumePoint: saved second, else 0; old entries are forgotten', () => {
  const s = { 5: { t: 300, at: 0 } };
  assert.equal(resumePoint(s, 5, 1000), 300);
  assert.equal(resumePoint(s, '5', 1000), 300);
  assert.equal(resumePoint(s, 6, 1000), 0);
  assert.equal(resumePoint(s, 5, 61 * 864e5), 0);
  assert.equal(resumePoint({ 5: { t: 3, at: 0 } }, 5, 1), 0);
  assert.equal(resumePoint(null, 5), 0);
});

test('parsePositions survives junk', () => {
  assert.deepEqual(parsePositions('{"1":{"t":40,"at":2}}'), { 1: { t: 40, at: 2 } });
  assert.deepEqual(parsePositions('nope'), {});
  assert.deepEqual(parsePositions('[1]'), {});
  assert.deepEqual(parsePositions(null), {});
});
