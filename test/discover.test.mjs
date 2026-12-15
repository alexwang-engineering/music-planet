import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliseSong, freshFmSongs, fmNeedsMore, dailySongs, formatPlayCount, dayStamp, calendarTile, mergeLikes } from '../app/discover.js';

test('normaliseSong reads the old FM format and the current one alike', () => {
  const fm = normaliseSong({ id: 1, name: 'a', artists: [{ id: 9, name: 'X' }], album: { name: 'Al', picUrl: 'p' }, duration: 1000 });
  assert.deepEqual(fm, { id: 1, name: 'a', dt: 1000, fee: 0, ar: [{ id: 9, name: 'X' }], al: { id: undefined, name: 'Al', picUrl: 'p' } });
  const cur = normaliseSong({ id: 2, name: 'b', ar: [{ name: 'Y' }], al: { picUrl: 'q' }, dt: 5, fee: 8 });
  assert.equal(cur.dt, 5); assert.equal(cur.fee, 8); assert.equal(cur.ar[0].name, 'Y'); assert.equal(cur.al.picUrl, 'q');
  assert.equal(normaliseSong(null), null);
  assert.equal(normaliseSong({ name: 'no id' }), null);
});

test('freshFmSongs drops songs already queued and repeats within one batch', () => {
  const q = [{ id: 1 }, { id: 2 }];
  const got = freshFmSongs(q, [{ id: 2, name: 'dup' }, { id: 3, name: 'c' }, { id: 3, name: 'c' }, { id: '4', name: 'd' }]);
  assert.deepEqual(got.map(s => s.id), [3, '4']);
  assert.deepEqual(freshFmSongs(q, undefined), []);
});

test('fmNeedsMore keeps two songs ahead', () => {
  assert.equal(fmNeedsMore(3, 0), false);
  assert.equal(fmNeedsMore(3, 1), true);
  assert.equal(fmNeedsMore(0, -1), true);
  assert.equal(fmNeedsMore(10, 9), true);
});

test('dailySongs attaches the reason from either place NetEase puts it', () => {
  const list = dailySongs({ data: {
    dailySongs: [{ id: 1, name: 'a', reason: '超多人收藏' }, { id: 2, name: 'b' }, { id: 3, name: 'c' }, null],
    recommendReasons: [{ songId: 2, reason: '根据你喜欢的单曲推荐' }],
  } });
  assert.deepEqual(list.map(s => s.reason), ['超多人收藏', '根据你喜欢的单曲推荐', undefined]);
  assert.deepEqual(dailySongs({}), []);
});

test('formatPlayCount writes counts the way NetEase does', () => {
  assert.equal(formatPlayCount(8214), '8214');
  assert.equal(formatPlayCount(123456), '12.3万');
  assert.equal(formatPlayCount(1234567), '123万');
  assert.equal(formatPlayCount(120000000), '1.2亿');
  assert.equal(formatPlayCount(undefined), '0');
});

test('dayStamp and calendarTile follow the local date', () => {
  const d = new Date(2026, 11, 14, 9, 30);
  assert.equal(dayStamp(d), '2026-12-14');
  assert.deepEqual(calendarTile(d), { day: '14', week: '周一' });
});

test('mergeLikes adds hearts from the account and removes ones taken back there', () => {
  const local = {
    1: { id: 1, name: 'liked here, synced', remote: true },
    2: { id: 2, name: 'unliked on the phone', remote: true },
    3: { id: 3, name: 'liked while logged out' },
  };
  const out = mergeLikes(local, [1, 4]);
  assert.deepEqual(Object.keys(out).sort(), ['1', '3', '4']);
  assert.equal(out[1].name, 'liked here, synced');
  assert.deepEqual(out[4], { id: 4, remote: true });
  assert.equal(out[3].remote, undefined);
  assert.deepEqual(mergeLikes(null, null), {});
});

test('heartbeatQueue starts at the seed, keeps order and marks new finds', async () => {
  const { heartbeatQueue } = await import('../app/discover.js');
  const song = (id) => ({ id, name: 'S' + id, ar: [{ id: 1, name: 'A' }], al: { id: 2, name: 'Al', picUrl: 'p' }, dt: 1000 });
  const { songs, missing } = heartbeatQueue({ code: 200, data: [
    { id: 5, songInfo: song(5), recommended: false },
    { id: 9, songInfo: song(9), recommended: true },
    { id: 1, songInfo: song(1) },             // the seed again
    { id: 9, songInfo: song(9) },             // repeat
    { id: 12 },                               // no details
    null,
  ] }, song(1));
  assert.deepEqual(songs.map(s => s.id), [1, 5, 9]);
  assert.equal(songs[2].reason, '心动推荐');
  assert.equal(songs[1].reason, undefined);
  assert.deepEqual(missing, [12]);
  assert.deepEqual(heartbeatQueue(null, null), { songs: [], missing: [] });
});
