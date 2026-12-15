import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seekTarget, positionState, SYSTEM_SEEK_STEP } from '../app/media-session.js';

test('seekTarget clamps to the song and waits for a known length', () => {
  assert.equal(seekTarget(30, 200, SYSTEM_SEEK_STEP), 40);
  assert.equal(seekTarget(4, 200, -SYSTEM_SEEK_STEP), 0);
  assert.equal(seekTarget(195, 200, 10), 199.5, 'never lands on the very end');
  assert.equal(seekTarget(30, NaN, 10), null);
  assert.equal(seekTarget(30, Infinity, 10), null);
  assert.equal(seekTarget(NaN, 200, 10), 10);
});

test('positionState only reports values the browser accepts', () => {
  assert.deepEqual(positionState(200, 50, 1.25), { duration: 200, playbackRate: 1.25, position: 50 });
  assert.deepEqual(positionState(200, 250, 1), { duration: 200, playbackRate: 1, position: 200 });
  assert.deepEqual(positionState(200, -1, 0), { duration: 200, playbackRate: 1, position: 0 });
  assert.equal(positionState(NaN, 10, 1), null);
  assert.equal(positionState(0, 0, 1), null);
});
