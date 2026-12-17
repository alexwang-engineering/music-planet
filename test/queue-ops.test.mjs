import test from 'node:test';
import assert from 'node:assert/strict';
import { removeAt, moveItem, clearExceptCurrent, resumeWindow, dedupeQueue, duplicateCount } from '../app/queue-ops.js';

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

test('undoQueue puts a cleared or trimmed queue back, following the playing song', async () => {
  const { undoQueue, clearExceptCurrent, removeAt } = await import('../app/queue-ops.js');
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const list = [a, b, c, d];
  // 清空队列 while b plays, then 撤销.
  const cleared = clearExceptCurrent(list, 1);
  assert.deepEqual(undoQueue({ list, current: 1 }, cleared.list, cleared.list, cleared.current), { list, current: 1 });
  // Remove c while a plays; the song moved on to b before 撤销.
  const trimmed = removeAt(list, 0, 2);
  assert.deepEqual(undoQueue({ list, current: 0 }, trimmed.list, trimmed.list, 1), { list, current: 1 });
  // The queue changed since (a song was added): no undo.
  assert.equal(undoQueue({ list, current: 0 }, trimmed.list, [...trimmed.list, { id: 'e' }], 0), null);
  // Another song entirely is playing: no undo.
  const x = { id: 'x' };
  assert.equal(undoQueue({ list, current: 0 }, [x], [x], 0), null);
  // A song that appears twice: the one nearest the old position.
  const twice = [a, b, a, c];
  assert.deepEqual(undoQueue({ list: twice, current: 2 }, [a], [a], 0), { list: twice, current: 2 });
  // Nothing was playing (an empty queue stays empty after 清空).
  assert.deepEqual(undoQueue({ list: [], current: -1 }, [], [], -1), { list: [], current: -1 });
});

test('dedupeQueue keeps each song once and the playing entry where it is', () => {
  const s = id => ({ id });
  const q = [s(1), s(2), s(1), s(3), s(2), s('local:1'), s('local:1'), { name: 'no id' }, { name: 'no id' }];
  const r = dedupeQueue(q, 3);
  assert.deepEqual(r.list.map(x => x.id ?? x.name), [1, 2, 3, 'local:1', 'no id', 'no id']);
  assert.equal(r.list[r.current], q[3]);
  assert.equal(r.removed, 3);
});

test('dedupeQueue: copies of the playing song go, even earlier ones', () => {
  const a = { id: 7 }, b = { id: 8 }, playing = { id: 7 };
  const r = dedupeQueue([a, b, playing, { id: 7 }], 2);
  assert.deepEqual(r.list, [b, playing]);
  assert.equal(r.current, 1);
});

test('dedupeQueue with nothing playing, and duplicateCount', () => {
  const r = dedupeQueue([{ id: 1 }, { id: '1' }, { id: 2 }], -1);
  assert.deepEqual(r.list.map(x => x.id), [1, 2]);
  assert.equal(r.current, -1);
  assert.equal(duplicateCount([{ id: 1 }, { id: 2 }], 0), 0);
  assert.equal(duplicateCount([], -1), 0);
});

import { insertSongs } from '../app/queue-ops.js';

test('insertSongs puts songs right after the playing one, or at the end, in order', () => {
  assert.deepEqual(insertSongs(['a', 'b', 'c'], 0, ['x', 'y'], { next: true }), { list: ['a', 'x', 'y', 'b', 'c'], current: 0 });
  assert.deepEqual(insertSongs(['a', 'b', 'c'], 2, ['x', 'y'], { next: true }), { list: ['a', 'b', 'c', 'x', 'y'], current: 2 });
  assert.deepEqual(insertSongs(['a', 'b', 'c'], 1, ['x']), { list: ['a', 'b', 'c', 'x'], current: 1 });
  assert.deepEqual(insertSongs([], -1, ['x'], { next: true }), { list: ['x'], current: -1 });
});
