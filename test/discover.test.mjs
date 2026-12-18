import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliseSong, freshFmSongs, fmNeedsMore, dailySongs, formatPlayCount, dayStamp, calendarTile, mergeLikes, newSongs } from '../app/discover.js';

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

test('recordSongs reads the week or all-time ranking in order', async () => {
  const { recordSongs } = await import('../app/discover.js');
  const song = (id) => ({ id, name: 'S' + id, ar: [{ id: 1, name: 'A' }], al: { id: 2, name: 'Al', picUrl: 'p' }, dt: 1000 });
  const data = {
    weekData: [{ playCount: 0, score: 100, song: song(3) }, { playCount: 0, score: 80, song: song(1) }],
    allData: [{ playCount: 23, score: 100, song: song(1) }, { playCount: 5, song: song(2) }, { playCount: 5, song: song(2) }, { song: null }],
  };
  const week = recordSongs(data, true);
  assert.deepEqual(week.map(s => s.id), [3, 1]);
  assert.equal(week[0].reason, undefined, 'no count for the week');
  const all = recordSongs(data, false);
  assert.deepEqual(all.map(s => s.id), [1, 2], 'duplicates and empty items dropped');
  assert.equal(all[0].reason, '听了 23 次');
  assert.deepEqual(recordSongs({ code: -2 }, true), []);
});

test('shapeToplists keeps the official charts with a song preview', async () => {
  const { shapeToplists } = await import('../app/discover.js');
  const data = { list: [
    { id: 19723756, name: '飙升榜', coverImgUrl: 'a.jpg', updateFrequency: '每天更新', tracks: [{ first: '晴天', second: '周杰伦' }, { first: '夜曲', second: '周杰伦' }, { first: '稻香', second: '周杰伦' }, { first: 'x', second: 'y' }] },
    { id: 1, name: '无预览的榜', tracks: [] },
    { id: 3779629, name: '新歌榜', tracks: [{ first: '起风了' }, null] },
    null,
  ] };
  assert.deepEqual(shapeToplists(data), [
    { id: 19723756, name: '飙升榜', cover: 'a.jpg', update: '每天更新', top: [{ name: '晴天', artist: '周杰伦' }, { name: '夜曲', artist: '周杰伦' }, { name: '稻香', artist: '周杰伦' }] },
    { id: 3779629, name: '新歌榜', cover: '', update: '', top: [{ name: '起风了', artist: '' }] },
  ]);
  assert.deepEqual(shapeToplists({}), []);
  assert.equal(shapeToplists({ list: Array(9).fill({ id: 1, name: 'a', tracks: [{ first: 'b' }] }) }).length, 4);
});

test('moreToplists: the charts without a row, each once, as playlist tiles', async () => {
  const { shapeToplists, moreToplists } = await import('../app/discover.js');
  const data = { list: [
    { id: 19723756, name: '飙升榜', coverImgUrl: 'a.jpg', tracks: [{ first: '晴天' }] },
    { id: 991319590, name: ' 云音乐说唱榜 ', coverImgUrl: 'r.jpg', updateFrequency: '每周五更新', playCount: 1234567, description: '说唱', tracks: [] },
    { id: 991319590, name: '云音乐说唱榜' },
    null, { name: '没有 id' }, { id: 7, name: '  ' },
    { id: 71385702, name: 'ACG 榜' },
  ] };
  const rows = shapeToplists(data);
  assert.deepEqual(moreToplists(data, rows), [
    { id: 991319590, name: '云音乐说唱榜', picUrl: 'r.jpg', playcount: 1234567, copywriter: '云音乐说唱榜 · 每周五更新', chart: true, raw: { description: '说唱', playCount: 1234567 } },
    { id: 71385702, name: 'ACG 榜', picUrl: '', playcount: 0, copywriter: '', chart: true, raw: { description: '', playCount: 0 } },
  ]);
  assert.equal(moreToplists(data).length, 3);          // nothing shown as rows: the first chart is a tile too
  assert.deepEqual(moreToplists(null, null), []);
  assert.equal(moreToplists({ list: Array.from({ length: 90 }, (_, i) => ({ id: i, name: 'c' + i })) }).length, 90);   // NetEase has sixty-odd: none are dropped
  assert.equal(moreToplists({ list: Array.from({ length: 140 }, (_, i) => ({ id: i, name: 'c' + i })) }).length, 100);
});

test('applyPendingLikes keeps offline hearts over the account list until they are sent', async () => {
  const { applyPendingLikes, mergeLikes } = await import('../app/discover.js');
  const fav = { 1: { id: 1, name: 'a', remote: true }, 2: { id: 2, remote: true } };
  // Song 3 liked offline, song 2 unliked offline; the account still lists 1 and 2.
  const merged = applyPendingLikes(mergeLikes(fav, [1, 2]), { 3: true, 2: false });
  assert.deepEqual(Object.keys(merged).sort(), ['1', '3']);
  assert.equal(merged[3].remote, false);
  assert.equal(merged[1].name, 'a');
  // An offline like of a song that already had a local entry keeps its details.
  assert.equal(applyPendingLikes({ 5: { id: 5, name: 'x', remote: true } }, { 5: true })[5].name, 'x');
  assert.deepEqual(applyPendingLikes(null, null), {});
});

test('newSongs: old-format /top/song entries, each once, at most 100', () => {
  const raw = { code: 200, data: [
    { id: 1, name: '新歌', duration: 200000, artists: [{ id: 9, name: '歌手' }], album: { id: 5, name: '专辑', picUrl: 'http://p/5.jpg' } },
    { id: 1, name: '新歌' }, null, { name: 'no id' }, { id: 2, name: 'b', ar: [], al: {} },
  ] };
  const out = newSongs(raw);
  assert.deepEqual(out.map(s => s.id), [1, 2]);
  assert.deepEqual(out[0], { id: 1, name: '新歌', dt: 200000, fee: 0, ar: [{ id: 9, name: '歌手' }], al: { id: 5, name: '专辑', picUrl: 'http://p/5.jpg' } });
  assert.equal(newSongs({ data: Array.from({ length: 130 }, (_, i) => ({ id: i + 1 })) }).length, 100);
  assert.deepEqual(newSongs({}), []);
});

test('dailyDislikeResult reads the replacement song or the refusal', async () => {
  const { dailyDislikeResult } = await import('../app/discover.js');
  const ok = dailyDislikeResult({ code: 200, data: { id: 9, name: '新歌', artists: [{ id: 1, name: 'A' }], album: { id: 2, name: 'B', picUrl: 'p' }, duration: 1000 } });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.song, { id: 9, name: '新歌', dt: 1000, fee: 0, ar: [{ id: 1, name: 'A' }], al: { id: 2, name: 'B', picUrl: 'p' } });
  assert.deepEqual(dailyDislikeResult({ code: 200, data: null }), { ok: true, song: null });
  assert.deepEqual(dailyDislikeResult({ body: { code: 301, msg: '需要登录' } }), { ok: false, message: '没能换掉这首：需要登录' });
  assert.equal(dailyDislikeResult(undefined).ok, false);
});

test('FM modes map to the right NetEase radio request', async () => {
  const { fmPath, fmMode, FM_MODES } = await import('../app/discover.js');
  assert.equal(fmPath('default', 5), '/personal_fm?timestamp=5');
  assert.equal(fmPath('nope', 5), '/personal_fm?timestamp=5', 'unknown falls back to 推荐');
  assert.equal(fmPath('explore', 5), '/personal/fm/mode?mode=EXPLORE&limit=3&timestamp=5');
  assert.equal(fmPath('night', 5), '/personal/fm/mode?mode=SCENE_RCMD&submode=NIGHT_EMO&limit=3&timestamp=5');
  assert.equal(fmMode(undefined).id, 'default');
  assert.equal(new Set(FM_MODES.map(m => m.id)).size, FM_MODES.length);
});

test('歌单广场: categories, paths and pages', async () => {
  const { squareCats, squarePath, addSquarePage } = await import('../app/discover.js');
  assert.deepEqual(squareCats({ tags: [{ name: '华语' }, { name: '流行' }, { name: '华语' }, { name: '全部' }, {}] }), ['全部', '华语', '流行']);
  assert.deepEqual(squareCats(null), ['全部']);
  assert.equal(squareCats({ tags: Array.from({ length: 20 }, (_, i) => ({ name: `t${i}` })) }, 3).length, 4);
  assert.equal(squarePath('R&B/Soul', 6), '/top/playlist?cat=R%26B%2FSoul&order=hot&limit=6&offset=6');
  assert.equal(squarePath(undefined), '/top/playlist?cat=%E5%85%A8%E9%83%A8&order=hot&limit=6&offset=0');
  const l = { items: [], more: false };
  const pl = (id, extra = {}) => ({ id, name: `歌单${id}`, coverImgUrl: 'c', trackCount: 9, playCount: 100, creator: { nickname: 'n', userId: 1 }, ...extra });
  assert.equal(addSquarePage(l, { playlists: [pl(1), pl(2)], more: true }), 2);
  assert.equal(l.more, true);
  assert.deepEqual(l.items[0].raw.creator, { nickname: 'n', userId: 1 });
  assert.equal(l.items[0].by, 'n');
  assert.equal(addSquarePage(l, { playlists: [pl(2), pl(3), { id: 4 }], more: true }), 1, 'overlap and nameless skipped');
  assert.equal(addSquarePage(l, { playlists: [pl(3)], more: true }), 0);
  assert.equal(l.more, false, 'a page with nothing new ends it');
});
