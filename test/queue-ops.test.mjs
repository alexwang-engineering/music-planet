import test from 'node:test';
import assert from 'node:assert/strict';
import { removeAt, moveItem, clearExceptCurrent } from '../app/queue-ops.js';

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
