import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TailSilence, silenceThreshold, rmsDb, inTail, SILENCE_DB, SILENT_FOR } from '../app/tail-silence.js';

test('rmsDb: full-scale square wave is 0 dB, half is about -6, zeros are silent', () => {
  assert.equal(rmsDb(new Float32Array([1, -1, 1, -1])), 0);
  assert.ok(Math.abs(rmsDb(new Float32Array([0.5, -0.5])) + 6.02) < 0.01);
  assert.equal(rmsDb(new Float32Array(8)), -Infinity);
  assert.equal(rmsDb(null), -Infinity);
});

test('the silence bar drops with the volume and never goes past -95 dB', () => {
  assert.equal(silenceThreshold(1), SILENCE_DB);
  assert.ok(Math.abs(silenceThreshold(0.1) - (SILENCE_DB - 20)) < 1e-9);
  assert.equal(silenceThreshold(0), -95);
  assert.equal(silenceThreshold(2), SILENCE_DB);
});

test('only the last 40 seconds of songs a minute or longer count', () => {
  assert.equal(inTail({ currentTime: 200, duration: 230 }), true);
  assert.equal(inTail({ currentTime: 100, duration: 230 }), false);
  assert.equal(inTail({ currentTime: 229.5, duration: 230 }), false);   // the normal ending
  assert.equal(inTail({ currentTime: 30, duration: 45 }), false);       // a short interlude
  assert.equal(inTail({ currentTime: 0, duration: Infinity }), false);  // a stream
  assert.equal(inTail({ currentTime: 150, duration: 230, rate: 2 }), true);   // 40 s at 2× = 20 real s
});

const run = (ts, opts = {}) => {
  const t = new TailSilence();
  return ts.map(([now, db, extra]) => t.update({ key: 'a', now, currentTime: 200 + now, duration: 240, db, threshold: -65, ...opts, ...extra }));
};

test('three seconds of silence in the tail fire once', () => {
  const out = run([[0, -80], [1, -80], [2.9, -80], [3, -80], [4, -80]]);
  assert.deepEqual(out, [false, false, false, true, false]);
  assert.equal(SILENT_FOR, 3);
});

test('any sound, a pause or another song starts the count over', () => {
  assert.deepEqual(run([[0, -80], [2, -40], [3, -80], [5.9, -80], [6, -80]]), [false, false, false, false, true]);
  assert.deepEqual(run([[0, -80], [2, -80, { playing: false }], [3, -80], [5, -80], [6, -80]]), [false, false, false, false, true]);
  const t = new TailSilence();
  const u = (key, now) => t.update({ key, now, currentTime: 210, duration: 240, db: -90, threshold: -65 });
  assert.deepEqual([u('a', 0), u('a', 2), u('b', 2.5), u('b', 5), u('b', 5.5)], [false, false, false, false, true]);
});

test('quiet but not silent music never fires', () => {
  assert.ok(run(Array.from({ length: 20 }, (_, i) => [i, -55])).every(v => v === false));
});
