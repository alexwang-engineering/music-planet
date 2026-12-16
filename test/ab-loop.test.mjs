import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABLoop, AB_MIN, AB_SLACK } from '../app/ab-loop.js';

test('A, then B, then off', () => {
  const l = new ABLoop();
  assert.deepEqual(l.press(10), { kind: 'a', a: 10 });
  assert.equal(l.marking, true); assert.equal(l.on, false);
  assert.deepEqual(l.press(25), { kind: 'loop', a: 10, b: 25 });
  assert.equal(l.on, true); assert.equal(l.marking, false);
  assert.deepEqual(l.press(12), { kind: 'clear' });
  assert.equal(l.on, false); assert.equal(l.a, null);
});

test('marking backwards gives the same span', () => {
  const l = new ABLoop(); l.press(40);
  assert.deepEqual(l.press(30), { kind: 'loop', a: 30, b: 40 });
});

test('a span shorter than the minimum keeps waiting for B', () => {
  const l = new ABLoop(); l.press(10);
  assert.deepEqual(l.press(10 + AB_MIN / 2), { kind: 'short' });
  assert.equal(l.marking, true);
  assert.equal(l.press(12).kind, 'loop');
});

test('reaching B jumps back to A; inside the loop nothing happens', () => {
  const l = new ABLoop(); l.press(10); l.press(20);
  assert.equal(l.check(15), null);
  assert.equal(l.check(5), null);           // seeked before A: plays on into the loop
  assert.equal(l.check(20), 10);
  assert.equal(l.check(20 + AB_SLACK), 10);
  assert.equal(l.on, true);
});

test('seeking well past B ends the loop', () => {
  const l = new ABLoop(); l.press(10); l.press(20);
  assert.equal(l.check(20 + AB_SLACK + 3), 'left');
  assert.equal(l.on, false);
  assert.equal(l.check(30), null);
});

test('no loop: check does nothing', () => {
  const l = new ABLoop();
  assert.equal(l.check(100), null);
  l.press(3); assert.equal(l.check(100), null);
});
