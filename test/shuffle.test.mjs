import test from 'node:test';
import assert from 'node:assert/strict';
import { ShuffleOrder } from '../app/shuffle.js';

const songs = n => Array.from({ length: n }, (_, i) => ({ id: 100 + i }));
// A seeded generator so the order is the same on every run.
const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('every song plays once per round, never the same one twice in a row', () => {
  const list = songs(12), s = new ShuffleOrder(seeded());
  let cur = 3;
  const heard = [list[cur].id];
  for (let k = 0; k < 11; k++) { const n = s.next(list, cur); assert.notEqual(n, cur); cur = n; heard.push(list[cur].id); }
  assert.equal(new Set(heard).size, 12);
  const n = s.next(list, cur);   // a new round
  assert.notEqual(n, cur);
});

test('prev goes back through the songs heard, and next replays them forwards', () => {
  const list = songs(20), s = new ShuffleOrder(seeded());
  const path = [5];
  for (let k = 0; k < 4; k++) path.push(s.next(list, path[path.length - 1]));
  let cur = path[4];
  assert.equal(cur = s.prev(list, cur), path[3]);
  assert.equal(cur = s.prev(list, cur), path[2]);
  assert.equal(cur = s.next(list, cur), path[3]);
  assert.equal(cur = s.next(list, cur), path[4]);
  const fresh = s.next(list, cur);
  assert.ok(!path.includes(fresh));
});

test('prev at the start of the history returns -1', () => {
  const s = new ShuffleOrder(seeded());
  assert.equal(s.prev(songs(5), 2), -1);
});

test('peek says what next will play', () => {
  const list = songs(30), s = new ShuffleOrder(seeded());
  const want = s.peek(list, 0);
  assert.equal(s.peek(list, 0), want);
  assert.equal(s.next(list, 0), want);
});

test('follows songs by id when the queue is edited', () => {
  const list = songs(10), s = new ShuffleOrder(seeded());
  const a = s.next(list, 0);
  const b = s.next(list, a);
  const id = list[a].id;
  // remove the first song: every index shifts down by one
  const edited = list.slice(1);
  const curNow = edited.findIndex(x => x.id === list[b].id);
  assert.equal(edited[s.prev(edited, curNow)].id, id);
});

test('a song removed from the queue is skipped when going back', () => {
  const list = songs(10), s = new ShuffleOrder(seeded());
  const a = s.next(list, 0), b = s.next(list, a);
  const edited = list.filter((_, i) => i !== a);
  const cur = edited.findIndex(x => x.id === list[b].id);
  assert.equal(edited[s.prev(edited, cur)].id, list[0].id);
});

test('tiny lists', () => {
  const s = new ShuffleOrder(seeded());
  assert.equal(s.next([], -1), -1);
  assert.equal(s.next(songs(1), 0), 0);
  const two = songs(2);
  assert.equal(s.next(two, 0), 1);
  assert.equal(s.next(two, 1), 0);
});

test('下一首播放 comes next while shuffling', () => {
  const list = songs(40), s = new ShuffleOrder(seeded());
  const cur = s.next(list, 0);
  s.peek(list, cur);                  // a random pick was already made for buffering
  const inserted = { id: 999 };
  list.splice(cur + 1, 0, inserted);
  s.playNext(999);
  assert.equal(s.peek(list, cur), cur + 1);
  assert.equal(s.next(list, cur), cur + 1);
});
