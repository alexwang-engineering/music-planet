import test from 'node:test';
import assert from 'node:assert/strict';
import { lineProgress, clockAt } from '../app/desktop-lyrics.js';

const words = [{ time: 10, end: 11, text: '晴' }, { time: 11, end: 12, text: '天' }, { time: 12, end: 14, text: '下雨' }];

test('lineProgress follows the timed words, weighted by characters', () => {
  assert.equal(lineProgress(words, 9), 0);
  assert.equal(lineProgress(words, 10.5), 0.125);
  assert.equal(lineProgress(words, 12), 0.5);
  assert.equal(lineProgress(words, 13), 0.75);
  assert.equal(lineProgress(words, 20), 1);
  assert.equal(lineProgress([], 5), 0);
  assert.equal(lineProgress(undefined, 5), 0);
  // A zero-length word counts as sung once reached.
  assert.equal(lineProgress([{ time: 3, end: 3, text: 'a' }], 3), 1);
});

test('clockAt runs on while playing, at the playback speed, and holds when paused', () => {
  assert.equal(clockAt({ t: 10, playing: true, rate: 1 }, 2), 12);
  assert.equal(clockAt({ t: 10, playing: true, rate: 1.5 }, 2), 13);
  assert.equal(clockAt({ t: 10, playing: false, rate: 1 }, 2), 10);
  assert.equal(clockAt(null, 2), 0);
});
