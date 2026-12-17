import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followTarget, sublistIds, fetchSublist, fetchSublistItems, shapeFollowed, followedCount, followLabels, followResult, followPath, sublistRoute, programSongs, episodeDate } from '../app/follows.js';

test('followTarget reads album and artist page ids only', () => {
  assert.deepEqual(followTarget('album-18915'), { kind: 'album', id: 18915 });
  assert.deepEqual(followTarget('artist-6452'), { kind: 'artist', id: 6452 });
  assert.equal(followTarget(12345), null);
  assert.equal(followTarget('daily'), null);
  assert.equal(followTarget('similar-1'), null);
  assert.equal(followTarget(null), null);
});

test('sublistIds and fetchSublist page until hasMore is false', async () => {
  assert.deepEqual([...sublistIds({ data: [{ id: 1 }, { id: '2' }, {}, null] })], [1, 2]);
  const all = Array.from({ length: 230 }, (_, i) => ({ id: i + 1 }));
  const calls = [];
  const ids = await fetchSublist(async (off, lim) => { calls.push(off); return { code: 200, data: all.slice(off, off + lim), hasMore: off + lim < all.length }; });
  assert.equal(ids.size, 230);
  assert.deepEqual(calls, [0, 100, 200]);
  await assert.rejects(fetchSublist(async () => ({ code: 301, message: '需要登录' })), /需要登录/);
  const partial = await fetchSublist(async (off) => { if (off) throw new Error('x'); return { code: 200, data: [{ id: 5 }], hasMore: true }; });
  assert.deepEqual([...partial], [5]);
});

test('followLabels and followResult speak the right verb', () => {
  assert.equal(followLabels('artist', false).text, '关注');
  assert.equal(followLabels('artist', true).label, '已关注，点按取消关注');
  assert.equal(followLabels('album', false).label, '收藏这个专辑');
  assert.deepEqual(followResult({ code: 200 }, { kind: 'artist', on: true, name: '周杰伦' }), { ok: true, message: '已关注「周杰伦」' });
  assert.deepEqual(followResult({ body: { code: 200 } }, { kind: 'album', on: false, name: '叶惠美' }), { ok: true, message: '已取消收藏「叶惠美」' });
  assert.equal(followResult({ code: 400, message: '操作太频繁' }, { kind: 'album', on: true }).message, '没能收藏：操作太频繁');
  assert.equal(followResult(undefined, { kind: 'artist', on: false }).message, '没能取消关注歌手');
});

test('fetchSublistItems keeps whole entries, each id once', async () => {
  const pages = [
    { code: 200, hasMore: true, data: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] },
    { code: 200, hasMore: false, data: [{ id: 2, name: 'b again' }, { id: 3, name: 'c' }, { id: 0 }] },
  ];
  const items = await fetchSublistItems(async (off, lim) => pages[off / lim], { pageSize: 2 });
  assert.deepEqual(items.map(x => x.name), ['a', 'b', 'c']);
  const ids = await fetchSublist(async (off, lim) => pages[off / lim], { pageSize: 2 });
  assert.deepEqual([...ids], [1, 2, 3]);
});

test('shapeFollowed: album line is artists + songs, artist line is albums', () => {
  const albums = shapeFollowed('album', [
    { id: 18915, name: '叶惠美', picUrl: 'http://p/1.jpg', size: 11, artists: [{ id: 6452, name: '周杰伦' }] },
    { id: 7, name: '合辑', artists: [{ name: '群星' }, { name: '' }] },
    { id: 0, name: 'no id' }, { id: 9 }, null,
  ]);
  assert.deepEqual(albums.map(a => a.sub), ['周杰伦 · 11 首', '群星']);
  assert.equal(albums[0].label, '叶惠美，周杰伦 · 11 首');
  assert.equal(albums[0].pic, 'http://p/1.jpg');
  const artists = shapeFollowed('artist', [{ id: 6452, name: '周杰伦', img1v1Url: 'http://p/a.jpg', albumSize: 38 }, { id: 2, name: 'X' }]);
  assert.deepEqual(artists, [
    { id: 6452, name: '周杰伦', pic: 'http://p/a.jpg', sub: '38 张专辑', label: '周杰伦，38 张专辑' },
    { id: 2, name: 'X', pic: '', sub: '', label: 'X' },
  ]);
  assert.deepEqual(shapeFollowed('album', undefined), []);
});

test('followedCount names the unit, and nothing while unknown', () => {
  assert.equal(followedCount('album', 3), '3 张');
  assert.equal(followedCount('artist', 12), '12 位');
  assert.equal(followedCount('artist', 0), '0 位');
  assert.equal(followedCount('album', undefined), '');
});

test('podcasts: page id, routes, tiles and labels', async () => {
  assert.deepEqual(followTarget('dj-336355127'), { kind: 'dj', id: 336355127 });
  assert.equal(followPath('dj', 7, true), '/dj/sub?rid=7&t=1');
  assert.equal(followPath('album', 7, false), '/album/sub?t=0&id=7');
  assert.deepEqual(sublistRoute('dj'), { path: '/dj/sublist', key: 'djRadios' });
  assert.deepEqual(sublistRoute('artist'), { path: '/artist/sublist', key: 'data' });
  const items = await fetchSublistItems(async () => ({ code: 200, count: 1, hasMore: false, djRadios: [{ id: 9, name: '故事 FM', picUrl: 'p', programCount: 812, dj: { nickname: '寇爱哲' } }] }), { key: 'djRadios' });
  assert.deepEqual(shapeFollowed('dj', items), [{ id: 9, name: '故事 FM', pic: 'p', sub: '寇爱哲 · 812 期', label: '故事 FM，寇爱哲 · 812 期', count: 812 }]);
  assert.equal(followedCount('dj', 4), '4 个');
  assert.equal(followLabels('dj', false).text, '订阅');
  assert.equal(followResult({ code: 200 }, { kind: 'dj', on: false, name: '故事 FM' }).message, '已取消订阅「故事 FM」');
});

test('programSongs: episodes play their mainSong, host as artist, podcast as album', () => {
  const songs = programSongs({ programs: [
    { id: 1, name: 'E812 一个人的旅行', coverUrl: 'c1', mainSong: { id: 2001, name: 'x', duration: 1800000 }, dj: { nickname: '寇爱哲' }, radio: { name: '故事 FM' } },
    { id: 2, name: 'no audio' },
    { id: 3, name: 'E811', duration: 60000, mainSong: { id: 2002 } },
  ] }, { name: '故事 FM', host: '主播', pic: 'r' });
  assert.deepEqual(songs, [
    { id: 2001, dj: true, name: 'E812 一个人的旅行', dt: 1800000, fee: 0, ar: [{ id: undefined, name: '寇爱哲' }], al: { id: undefined, name: '故事 FM', picUrl: 'c1' } },
    { id: 2002, dj: true, name: 'E811', dt: 60000, fee: 0, ar: [{ id: undefined, name: '主播' }], al: { id: undefined, name: '故事 FM', picUrl: 'r' } },
  ]);
  assert.deepEqual(programSongs(null), []);
});

test('programSongs keeps the episode notes (trimmed, capped)', () => {
  const [a, b] = programSongs({ programs: [
    { name: 'E1', mainSong: { id: 1 }, description: '  本期聊了旅行。\n\n嘉宾：小王  ' },
    { name: 'E2', mainSong: { id: 2 }, description: '   ' },
  ] });
  assert.equal(a.desc, '本期聊了旅行。\n\n嘉宾：小王');
  assert.equal('desc' in b, false);
  assert.equal(programSongs({ programs: [{ mainSong: { id: 3 }, description: 'x'.repeat(5000) }] })[0].desc.length, 3000);
});

test('episodeDate: 今天 / 昨天 / month-day / with the year', () => {
  const now = new Date(2026, 11, 16, 9).getTime();
  assert.equal(episodeDate(new Date(2026, 11, 16, 0, 5).getTime(), now), '今天');
  assert.equal(episodeDate(new Date(2026, 11, 15, 23).getTime(), now), '昨天');
  assert.equal(episodeDate(new Date(2026, 0, 3).getTime(), now), '1月3日');
  assert.equal(episodeDate(new Date(2025, 2, 2).getTime(), now), '2025年3月2日');
  assert.equal(episodeDate(0, now), '');
  const [ep] = programSongs({ programs: [{ name: 'E', createTime: new Date(2026, 11, 1).getTime(), mainSong: { id: 1 } }] }, {}, now);
  assert.equal(ep.reason, '12月1日');
});
