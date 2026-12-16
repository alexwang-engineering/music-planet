import test from 'node:test';
import assert from 'node:assert/strict';
import { EQ_BANDS, EQ_PRESETS, presetById, preampDb, responseDb, curvePath, cleanGains, customPreset, eqPreset, curveRange, bandText, CUSTOM_ID } from '../app/equalizer.js';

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

test('custom gains are clamped to ±12 dB in half-dB steps, five of them', () => {
  assert.deepEqual(cleanGains([3.26, -20, 'x', null]), [3.5, -12, 0, 0, 0]);
  assert.deepEqual(cleanGains(undefined), [0, 0, 0, 0, 0]);
  assert.deepEqual(cleanGains([1, 2, 3, 4, 5, 6]), [1, 2, 3, 4, 5]);
});

test('the custom preset names the bands that moved, and eqPreset finds it', () => {
  const p = customPreset([3, 0, 0, -2.5, 0]);
  assert.equal(p.id, CUSTOM_ID); assert.equal(p.label, '自定义');
  assert.equal(p.hint, '80 +3 · 3.5k −2.5');
  assert.equal(customPreset([]).hint, '五段都在 0');
  assert.deepEqual(eqPreset(CUSTOM_ID, [1, 1, 1, 1, 1]).gains, [1, 1, 1, 1, 1]);
  assert.equal(eqPreset('bass').id, 'bass');
  assert.equal(eqPreset('nope').id, 'flat');
});

test('the curve widens past ±7 dB only when a band does', () => {
  assert.equal(curveRange([6, 0, 0, 0, 0]), 7);
  assert.equal(curveRange([0, -10, 0, 0, 0]), 11);
  assert.equal(curveRange([12, 0, 0, 0, 0]), 13);
});

test('band text reads like a spec', () => {
  assert.equal(bandText(0, 3), '80 Hz +3 dB');
  assert.equal(bandText(3, -2.5), '3.5 kHz −2.5 dB');
  assert.equal(bandText(4, 0), '10 kHz 0 dB');
});
