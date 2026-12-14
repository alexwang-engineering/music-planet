import test from 'node:test';
import assert from 'node:assert/strict';
import { EQ_BANDS, EQ_PRESETS, presetById, preampDb, responseDb, curvePath } from '../app/equalizer.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a.toFixed(2)} vs ${b}`);

test('every preset has one gain per band, within ±6 dB', () => {
  const ids = new Set();
  for (const p of EQ_PRESETS) {
    assert.equal(p.gains.length, EQ_BANDS.length, p.id);
    assert.ok(p.gains.every(g => Math.abs(g) <= 6), p.id);
    assert.ok(!ids.has(p.id)); ids.add(p.id);
  }
  assert.equal(presetById('nope').id, 'flat');
  assert.equal(presetById('rock').label, '摇滚');
});

test('flat is flat everywhere', () => {
  for (const f of [20, 100, 1000, 5000, 18000]) near(responseDb([0, 0, 0, 0, 0], f), 0, 1e-9, `${f} Hz`);
});

test('each band lands where it should (matches the Web Audio biquads)', () => {
  near(responseDb([6, 0, 0, 0, 0], 25), 6, 0.3, 'low shelf well below 80 Hz');
  near(responseDb([6, 0, 0, 0, 0], 80), 3, 0.3, 'low shelf at its corner is half');
  near(responseDb([6, 0, 0, 0, 0], 5000), 0, 0.1, 'low shelf leaves the treble alone');
  near(responseDb([0, 0, 4, 0, 0], 1000), 4, 0.05, 'peak at its centre');
  near(responseDb([0, 0, -4, 0, 0], 1000), -4, 0.05, 'cut at its centre');
  near(responseDb([0, 0, 0, 0, -4], 18000), -4, 0.4, 'high shelf');
  near(responseDb([0, 0, 0, 0, -4], 200), 0, 0.1, 'high shelf leaves the bass alone');
});

test('preamp leaves headroom for boosts only', () => {
  assert.equal(preampDb([0, 0, 0, 0, 0]), 0);
  assert.equal(preampDb([6, 3, 0, 0, 0]), -3);
  assert.equal(preampDb([-1, 0, 0, -2, -4]), 0);
});

test('curvePath spans the box and stays inside it', () => {
  const d = curvePath(presetById('rock').gains, 240, 60);
  const pts = d.slice(1).split(' L').map(p => p.split(',').map(Number));
  assert.equal(pts.length, 61);
  assert.equal(pts[0][0], 0); assert.equal(pts.at(-1)[0], 240);
  assert.ok(pts.every(([, y]) => y >= 0 && y <= 60));
  const flat = curvePath([0, 0, 0, 0, 0], 240, 60).slice(1).split(' L').map(p => Number(p.split(',')[1]));
  assert.ok(flat.every(y => y === 30));
});
