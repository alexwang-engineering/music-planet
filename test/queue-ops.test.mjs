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

test('queueLeft: rest of this song plus everything after it', async () => {
  const { queueLeft } = await import('../app/queue-ops.js');
  const q = [{ dt: 200000 }, { dt: 180000 }, { dt: 0 }, { dt: 240000 }];
  assert.equal(queueLeft(q, 0, 50), 50 + 180 + 240);
  assert.equal(queueLeft(q, 1, 10, 2), (10 + 240) / 2);
  assert.equal(queueLeft(q, 3, 30), null);          // last song: nothing after it
  assert.equal(queueLeft(q, -1, 0), 200 + 180 + 240);
  assert.equal(queueLeft([{}, {}], 0, 5), null);
});

test('queueLeftLabel: minutes, hours, end time, next day', async () => {
  const { queueLeftLabel } = await import('../app/queue-ops.js');
  const now = new Date(2026, 11, 15, 21, 10, 0);
  assert.equal(queueLeftLabel(25 * 60, now), '还剩 25 分钟 · 约 21:35 播完');
  assert.equal(queueLeftLabel(72 * 60, now), '还剩 1 小时 12 分 · 约 22:22 播完');
  assert.equal(queueLeftLabel(120 * 60, now), '还剩 2 小时 · 约 23:10 播完');
  assert.equal(queueLeftLabel(20, now), '还剩不到 1 分钟 · 约 21:10 播完');
  assert.equal(queueLeftLabel(4 * 3600, now), '还剩 4 小时 · 约 明天 01:10 播完');
  assert.equal(queueLeftLabel(null, now), '');
});
