import test from 'node:test';
import assert from 'node:assert/strict';
import { FramePacer } from '../app/frame-pacer.js';

// Simulates a display refreshing at `hz` for `secs`; returns how many frames were drawn.
function drawn(pacer, hz, secs, ctx, start = 0) {
  let n = 0;
  for (let i = 0; i < hz * secs; i++) if (pacer.shouldRender(start + i * 1000 / hz, ctx)) n++;
  return n;
}

test('playing: every display frame is drawn', () => {
  assert.equal(drawn(new FramePacer(), 120, 1, { playing: true }), 120);
  assert.equal(drawn(new FramePacer(), 60, 1, { playing: true }), 60);
});

test('paused and untouched: 30 fps, 15 fps when the window is in the background', () => {
  assert.equal(drawn(new FramePacer(), 120, 1, { playing: false, focused: true }), 30);
  assert.equal(drawn(new FramePacer(), 60, 1, { playing: false, focused: true }), 30);
  assert.equal(drawn(new FramePacer(), 60, 1, { playing: false, focused: false }), 15);
});

test('a touch wakes it to full rate for a few seconds', () => {
  const p = new FramePacer({ wakeMs: 3000 });
  p.poke(0);
  assert.equal(drawn(p, 60, 2, { playing: false }), 120);
  assert.equal(p.throttled, false);
  assert.equal(drawn(p, 60, 1, { playing: false }, 4000), 30);
  assert.equal(p.throttled, true);
});

test('busy (a mode changing) keeps full rate', () => {
  assert.equal(drawn(new FramePacer(), 60, 1, { playing: false, busy: true }), 60);
});
