import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listenThreshold, heardStep, scrobbleQuery, ListenClock } from '../app/scrobble.js';

test('listenThreshold: half the song, 30 s floor, 4 min cap', () => {
  assert.equal(listenThreshold(200), 100);
  assert.equal(listenThreshold(42), 30);
  assert.equal(listenThreshold(20), 16);          // short song: most of it
  assert.equal(listenThreshold(600), 240);
  assert.equal(listenThreshold(NaN), 30);
  assert.equal(listenThreshold(0), 30);
});

test('heardStep counts forward play only', () => {
  assert.equal(heardStep(10, 10.25), 0.25);
  assert.equal(heardStep(10, 40), 0);              // seek ahead
  assert.equal(heardStep(40, 10), 0);              // seek back
  assert.equal(heardStep(10, 10), 0);
});

test('scrobbleQuery reports real plays with the album as source', () => {
  const song = { id: 186001, al: { id: 18915 } };
  assert.equal(scrobbleQuery({ song, listened: 120.4, duration: 200 }), '/scrobble?id=186001&sourceid=18915&time=120');
  assert.equal(scrobbleQuery({ song, listened: 99, duration: 200 }), null);
  assert.equal(scrobbleQuery({ song: { id: 5 }, listened: 40, duration: 42 }), '/scrobble?id=5&sourceid=5&time=40');
  assert.equal(scrobbleQuery({ song: { id: 5, local: true }, listened: 40, duration: 42 }), null);
  assert.equal(scrobbleQuery({ song: null, listened: 400, duration: 42 }), null);
});

test('ListenClock: seeking past the middle does not count as listening', () => {
  const c = new ListenClock();
  c.start({ id: 7, al: { id: 70 } });
  for (let t = 0; t <= 10; t += 0.25) c.tick(t, 42);
  c.tick(38, 42);                                  // jump near the end
  for (let t = 38; t <= 42; t += 0.25) c.tick(t, 42);
  assert.equal(c.take(), null);                    // ~14 s heard
  for (let t = 0; t <= 35; t += 0.25) c.tick(t, 42);
  assert.equal(c.take(), '/scrobble?id=7&sourceid=70&time=35');
  assert.equal(c.take(), null);                    // taken once
});

test('ListenClock: a pause gap is not heard time', () => {
  const c = new ListenClock();
  c.start({ id: 8 });
  c.tick(0, 42); c.tick(1, 42); c.gap(); c.tick(1.2, 42);
  assert.ok(Math.abs(c.listened - 1) < 1e-9);
});
