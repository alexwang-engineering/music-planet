import test from 'node:test';
import assert from 'node:assert/strict';
import { removeAt, moveItem, clearExceptCurrent, resumeWindow } from '../app/queue-ops.js';

const q = ['a', 'b', 'c', 'd', 'e'];
const playing = r => r.list[r.current];

test('removeAt drops a song and keeps pointing at the playing one', () => {
  assert.deepEqual(removeAt(q, 2, 0), { list: ['b', 'c', 'd', 'e'], current: 1 });
  assert.deepEqual(removeAt(q, 2, 4), { list: ['a', 'b', 'c', 'd'], current: 2 });
  assert.deepEqual(removeAt(q, 2, 2), { list: q, current: 2 });   // not the playing song
  assert.deepEqual(removeAt(q, 2, 9), { list: q, current: 2 });
  assert.deepEqual(removeAt(q, -1, 1), { list: ['a', 'c', 'd', 'e'], current: -1 });
});

test('moveItem reorders and the playing song stays the playing song', () => {
  for (let cur = 0; cur < q.length; cur++) {
    for (let from = 0; from < q.length; from++) {
      for (let to = 0; to < q.length; to++) {
        const r = moveItem(q, cur, from, to);
        assert.equal(playing(r), q[cur], `cur ${cur} from ${from} to ${to}`);
        assert.equal(r.list[to], q[from]);
        assert.deepEqual([...r.list].sort(), [...q].sort());
      }
    }
  }
  assert.deepEqual(moveItem(q, 0, 1, 99).list, ['a', 'c', 'd', 'e', 'b']);
  assert.deepEqual(moveItem(q, 0, 9, 0), { list: q, current: 0 });
});

test('clearExceptCurrent keeps only the playing song', () => {
  assert.deepEqual(clearExceptCurrent(q, 3), { list: ['d'], current: 0 });
  assert.deepEqual(clearExceptCurrent(q, -1), { list: [], current: -1 });
});

test('resumeWindow keeps a short queue whole', () => {
  assert.deepEqual(resumeWindow(30, 12, 500), { start: 0, end: 30, current: 12 });
});

test('resumeWindow keeps the playing song when it is past the cap', () => {
  // Song 800 of a 2350-song playlist: the old code saved songs 0-499 and
  // reopened on song 499.
  const w = resumeWindow(2350, 800, 500);
  assert.equal(w.end - w.start, 500);
  assert.equal(w.start + w.current, 800);
  assert.equal(w.current, 100);   // a fifth of the room is history
});

test('resumeWindow near either end of a long queue', () => {
  assert.deepEqual(resumeWindow(2350, 20, 500), { start: 0, end: 500, current: 20 });
  const tail = resumeWindow(2350, 2349, 500);
  assert.deepEqual(tail, { start: 1850, end: 2350, current: 499 });
});

test('resumeWindow with nothing to save', () => {
  assert.equal(resumeWindow(0, 0, 500).current, -1);
});
