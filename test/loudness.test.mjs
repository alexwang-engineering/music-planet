import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loudnessOf, matchGain, LOUDNESS_REF_DB, MAX_CUT_DB } from '../app/loudness.js';

test('reads gain and peak from a song-url item', () => {
  assert.deepEqual(loudnessOf({ gain: -9.8765, peak: 0.9843 }), { gain: -9.8765, peak: 0.9843 });
  assert.deepEqual(loudnessOf({ gain: -3, peak: null }), { gain: -3, peak: null });
});

test('an unmeasured song (gain 0, no peak, or no gain) gives null', () => {
  assert.equal(loudnessOf({ gain: 0, peak: null }), null);
  assert.equal(loudnessOf({ gain: 0 }), null);
  assert.equal(loudnessOf({ url: 'x' }), null);
  assert.equal(loudnessOf(null), null);
  assert.equal(loudnessOf({ gain: 'abc' }), null);
  assert.deepEqual(loudnessOf({ gain: 0, peak: 0.7 }), { gain: 0, peak: 0.7 });   // measured, just at reference-ish
});

test('loud songs are turned down to the reference', () => {
  const g = matchGain({ gain: LOUDNESS_REF_DB - 4 });
  assert.ok(Math.abs(20 * Math.log10(g) + 4) < 1e-9);
});

test('quiet songs are never boosted', () => {
  assert.equal(matchGain({ gain: -2 }), 1);
  assert.equal(matchGain({ gain: LOUDNESS_REF_DB }), 1);
});

test('the cut is capped', () => {
  const g = matchGain({ gain: -60 });
  assert.ok(Math.abs(20 * Math.log10(g) + MAX_CUT_DB) < 1e-9);
});

test('off, or no measurement: unchanged', () => {
  assert.equal(matchGain({ gain: -14 }, { on: false }), 1);
  assert.equal(matchGain(null), 1);
});
