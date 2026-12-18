import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slimSong, filterSongs, sortSongs, summarise, playlistStamp, shuffled, PlaylistStore, subscriptionOf, withSubscription, subscribeResult } from '../app/playlists.js';

const song = (id, name, artists, album, dt = 200000) => ({ id, name, dt, ar: artists.map(n => ({ name: n })), al: { name: album, picUrl: `http://p/${id}.jpg` }, extra: 'x'.repeat(500) });
const list = [song(1, 'Levitating', ['Dua Lipa'], 'Future Nostalgia', 203000), song(2, '晴天', ['周杰伦'], '叶惠美', 269000), song(3, 'Blinding Lights', ['The Weeknd'], 'After Hours', 200000), song(4, 'levitating (Remix)', ['Dua Lipa', 'DaBaby'], 'Single', 190000)];

test('filterSongs: every word must match title, artist or album; case and width do not matter', () => {
  assert.deepEqual(filterSongs(list, 'dua lev').map(s => s.id), [1, 4]);
  assert.deepEqual(filterSongs(list, '周杰伦').map(s => s.id), [2]);
  assert.deepEqual(filterSongs(list, 'AFTER hours').map(s => s.id), [3]);
  assert.deepEqual(filterSongs(list, 'ｄｕａ').map(s => s.id), [1, 4]);
  assert.equal(filterSongs(list, '   '), list);
  assert.deepEqual(filterSongs(list, 'nothing here'), []);
});

test('sortSongs returns copies in the asked order and leaves the original alone', () => {
  assert.equal(sortSongs(list, 'default'), list);
  assert.deepEqual(sortSongs(list, 'reverse').map(s => s.id), [4, 3, 2, 1]);
  assert.deepEqual(sortSongs(list, 'duration').map(s => s.id), [4, 3, 1, 2]);
  const byName = sortSongs(list, 'name').map(s => s.name);
  assert.ok(byName.indexOf('Blinding Lights') < byName.indexOf('Levitating') && byName.indexOf('Levitating') < byName.indexOf('levitating (Remix)'));
  assert.deepEqual(list.map(s => s.id), [1, 2, 3, 4]);
});

test('summarise and playlistStamp', () => {
  assert.equal(summarise(list), '4 首 · 14 分钟');
  assert.equal(summarise(Array.from({ length: 681 }, () => ({ dt: 222000 }))), '681 首 · 约 42 小时');
  assert.equal(summarise([{ dt: 3600000 }, { dt: 1500000 }]), '2 首 · 1 小时 25 分');
  assert.equal(summarise([]), '0 首');
  assert.notEqual(playlistStamp({ trackUpdateTime: 1, trackCount: 5 }), playlistStamp({ trackUpdateTime: 2, trackCount: 5 }));
});

test('shuffled keeps every song exactly once', () => {
  const out = shuffled(list, () => 0.3);
  assert.deepEqual(out.map(s => s.id).sort(), [1, 2, 3, 4]);
  assert.deepEqual(list.map(s => s.id), [1, 2, 3, 4]);
});

function fakeStorage(limit = Infinity) {
  const m = new Map();
  return { m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { let size = 0; for (const [kk, vv] of m) if (kk !== k) size += vv.length; if (size + v.length > limit) throw new Error('QuotaExceededError'); m.set(k, v); },
    removeItem: k => m.delete(k) };
}

test('PlaylistStore: instant reopen, slim records, freshness by stamp', () => {
  const st = new PlaylistStore(fakeStorage());
  assert.equal(st.get(7), null);
  st.set(7, '1:4', list, 123);
  const rec = st.get(7);
  assert.equal(rec.songs.length, 4);
  assert.equal(rec.songs[0].extra, undefined, 'only the needed fields are stored');
  assert.deepEqual(rec.songs[0], JSON.parse(JSON.stringify(slimSong(list[0]))));
  assert.equal(st.isFresh(7, '1:4'), true);
  assert.equal(st.isFresh(7, '2:5'), false);
});

test('PlaylistStore: keeps the most recent playlists and drops the oldest when full', () => {
  const st = new PlaylistStore(fakeStorage(), { max: 3 });
  for (const id of [1, 2, 3]) st.set(id, 's', list);
  st.get(1);                 // 1 is now the most recently used
  st.set(4, 's', list);      // drops 2, the least recently used
  assert.equal(st.get(2), null);
  assert.ok(st.get(1) && st.get(3) && st.get(4));
  const small = fakeStorage(1500);                          // room for about two playlists
  const s2 = new PlaylistStore(small, { max: 6 });
  s2.set(1, 's', list); s2.set(2, 's', list); s2.set(3, 's', list);
  assert.ok(s2.get(3), 'the newest is kept');
  assert.equal(s2.get(1), null, 'the oldest made room');
  const tiny = new PlaylistStore(fakeStorage(50));
  assert.equal(tiny.set(9, 's', list), false, 'too big to cache: skipped without throwing');
});

test('PlaylistStore: checking freshness does not count as opening a playlist', () => {
  const st = new PlaylistStore(fakeStorage(), { max: 2 });
  st.set(1, 'a', [{ id: 10 }]);
  st.set(2, 'b', [{ id: 20 }]);        // 2 is now the most recent, 1 the oldest
  assert.equal(st.isFresh(1, 'a'), true);   // the playlist list draws a row for 1…
  st.set(3, 'c', [{ id: 30 }]);        // …which must not save 1 from being the one dropped
  assert.equal(st.get(1), null);
  assert.ok(st.get(2));
  assert.ok(st.get(3));
});

test('fetchAllTracks pages past the 1000-song limit', async () => {
  const { fetchAllTracks } = await import('../app/playlists.js');
  const all = Array.from({ length: 2350 }, (_, i) => ({ id: i + 1 }));
  const calls = [];
  const progress = [];
  const got = await fetchAllTracks(async (offset, limit) => { calls.push(offset); return all.slice(offset, offset + limit); },
    { total: 2350, onPage: (s) => progress.push(s.length) });
  assert.equal(got.length, 2350);
  assert.deepEqual(calls, [0, 1000, 2000]);
  assert.deepEqual(progress, [1000, 2000]);
});

test('fetchAllTracks stops at total, dedupes and respects maxPages', async () => {
  const { fetchAllTracks } = await import('../app/playlists.js');
  const exact = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
  let n = 0;
  const one = await fetchAllTracks(async (o, l) => { n++; return exact.slice(o, o + l); }, { total: 1000 });
  assert.equal(one.length, 1000);
  assert.equal(n, 1, 'a playlist of exactly one page needs one call when the total is known');
  const dup = await fetchAllTracks(async (o) => (o === 0 ? [{ id: 1 }, { id: 2 }] : [{ id: 2 }, { id: 3 }]), { pageSize: 2, maxPages: 2 });
  assert.deepEqual(dup.map(s => s.id), [1, 2, 3]);
  const capped = await fetchAllTracks(async (o, l) => Array.from({ length: l }, (_, i) => ({ id: o + i })), { pageSize: 10, maxPages: 3 });
  assert.equal(capped.length, 30);
});

test('subscriptionOf tells own, followed and followable playlists apart', () => {
  const lists = [
    { id: 1, specialType: 5, creator: { userId: 42 } },
    { id: 2, creator: { userId: 42 } },
    { id: 3, creator: { userId: 7 }, subscribed: true },
  ];
  assert.equal(subscriptionOf(lists, 1, 42), 'own');
  assert.equal(subscriptionOf(lists, '2', 42), 'own');
  assert.equal(subscriptionOf(lists, 3, 42), 'subscribed');
  assert.equal(subscriptionOf(lists, 99, 42), 'none');
  assert.equal(subscriptionOf(lists, 'daily', 42), null);
  assert.equal(subscriptionOf(lists, 'album-5', 42), null);
  assert.equal(subscriptionOf(null, 99, 42), 'none');
});

test('withSubscription adds a followed playlist at the end and removes an unfollowed one', () => {
  const lists = [{ id: 1 }, { id: 2 }];
  assert.deepEqual(withSubscription(lists, { id: 9, name: 'x' }, true).map(p => [p.id, !!p.subscribed]), [[1, false], [2, false], [9, true]]);
  assert.deepEqual(withSubscription([...lists, { id: 9, subscribed: true }], { id: 9 }, false).map(p => p.id), [1, 2]);
  // Following twice does not list it twice.
  assert.equal(withSubscription([{ id: 9, subscribed: true }], { id: 9 }, true).length, 1);
});

test('subscribeResult reads NetEase answers', () => {
  assert.deepEqual(subscribeResult({ code: 200 }, true, '华语'), { ok: true, message: '已收藏「华语」' });
  assert.deepEqual(subscribeResult({ status: 200, body: { code: 200 } }, false, '华语'), { ok: true, message: '已取消收藏「华语」' });
  assert.equal(subscribeResult({ code: 501, message: '不能收藏自己的歌单' }, true).message, '没能收藏：不能收藏自己的歌单');
  assert.equal(subscribeResult(undefined, false).message, '没能取消收藏歌单');
});

test('fetchUserPlaylists follows `more` past the first page and keeps each playlist once', async () => {
  const { fetchUserPlaylists } = await import('../app/playlists.js');
  const all = Array.from({ length: 134 }, (_, i) => ({ id: i + 1 }));
  const calls = [];
  const got = await fetchUserPlaylists(async (offset, limit) => {
    calls.push(offset);
    return { more: offset + limit < all.length, playlist: all.slice(Math.max(0, offset - 1), offset + limit) };   // overlaps by one
  }, { pageSize: 50 });
  assert.equal(got.length, 134);
  assert.deepEqual(calls, [0, 50, 100]);
  // A later page failing keeps what came; the first failing is an error.
  const partial = await fetchUserPlaylists(async (offset) => { if (offset) throw new Error('x'); return { more: true, playlist: [{ id: 1 }] }; });
  assert.deepEqual(partial, [{ id: 1 }]);
  await assert.rejects(fetchUserPlaylists(async () => { throw new Error('down'); }));
});

test('isOffShelf: no copyright (noCopyrightRcmd or privilege.st < 0), not VIP-only', async () => {
  const { isOffShelf, withPrivileges, slimSong } = await import('../app/playlists.js');
  assert.equal(isOffShelf({ id: 1, noCopyrightRcmd: { type: 1, typeDesc: '暂无版权' } }), true);
  assert.equal(isOffShelf({ id: 1, noCopyrightRcmd: null, privilege: { st: -200 } }), true);
  assert.equal(isOffShelf({ id: 1, fee: 1, privilege: { st: 0, pl: 0 } }), false);
  assert.equal(isOffShelf({ id: 1 }), false);
  const songs = withPrivileges([{ id: 1 }, { id: 2 }], [{ id: 2, st: -100 }, { id: 1, st: 0 }]);
  assert.deepEqual(songs.map(isOffShelf), [false, true]);
  assert.equal(slimSong(songs[1]).off, true);
  assert.equal('off' in slimSong(songs[0]), false);
  assert.equal(slimSong(slimSong(songs[1])).off, true);   // survives the saved copy
});

test('a deleted playlist is forgotten by the store', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  const store = new PlaylistStore(storage);
  store.set(1, 'a', [{ id: 9, name: 'x' }]); store.set(2, 'b', [{ id: 8, name: 'y' }]);
  store.remove(1);
  assert.equal(store.get(1), null);
  assert.ok(store.get(2));
  assert.deepEqual(JSON.parse(mem.get('mp_pl_index')), ['2']);
});

test('groupPlaylists: yours (liked first) and the ones you follow', async () => {
  const { groupPlaylists } = await import('../app/playlists.js');
  const list = [
    { id: 2, name: '深夜开车', creator: { userId: 42 } },
    { id: 1, name: '我喜欢的音乐', specialType: 5, creator: { userId: 42 } },
    { id: 9, name: '华语经典', subscribed: true, creator: { userId: 7 } },
    { id: 3, name: '跑步', userId: 42 },
    { id: 8, name: '别人的', creator: { userId: 7 } },
  ];
  const g = groupPlaylists(list, 42);
  assert.deepEqual(g.mine.map(p => p.id), [1, 2, 3]);
  assert.deepEqual(g.saved.map(p => p.id), [9, 8]);
  assert.deepEqual(groupPlaylists(list, '42').mine.map(p => p.id), [1, 2, 3]);
  // No account, or an old saved list without creators: one group.
  assert.equal(groupPlaylists(list, null).saved, null);
  assert.deepEqual(groupPlaylists([{ id: 1, name: 'a' }], 42), { mine: [{ id: 1, name: 'a' }], saved: null });
  assert.deepEqual(groupPlaylists(null, 42), { mine: [], saved: null });
});

test('matchPlaylists: every word, ignoring case and full-width letters', async () => {
  const { matchPlaylists } = await import('../app/playlists.js');
  const list = [{ name: '深夜开车 Night Drive' }, { name: '跑步 ＢＰＭ180' }, { name: '学习' }];
  assert.deepEqual(matchPlaylists(list, 'night 开车').map(p => p.name), ['深夜开车 Night Drive']);
  assert.deepEqual(matchPlaylists(list, 'bpm').map(p => p.name), ['跑步 ＢＰＭ180']);
  assert.equal(matchPlaylists(list, '  ').length, 3);
  assert.deepEqual(matchPlaylists(list, '爵士'), []);
});

test('sortSongs album: albums together in track order, songs with no album last', () => {
  const s = (id, al, no, cd = '01') => ({ id, name: 'x' + id, al: { name: al }, no, cd });
  const songs = [s(1, 'B 专辑', 2), s(2, '', 0), s(3, 'A 专辑', 3), s(4, 'B 专辑', 1), s(5, 'A 专辑', 1, '02'), s(6, 'A 专辑', 1)];
  assert.deepEqual(sortSongs(songs, 'album').map(x => x.id), [6, 3, 5, 4, 1, 2]);
});

test('sourceOf names the page the queue came from and how to reopen it', async () => {
  const { sourceOf } = await import('../app/playlists.js');
  assert.deepEqual(sourceOf({ id: 4, name: '深夜开车', host: 'mylist' }), { label: '歌单「深夜开车」', page: { id: '4', name: '深夜开车', host: 'mylist' } });
  assert.deepEqual(sourceOf({ id: 99, name: '华语经典', host: 'discover' }).page.host, 'discover');
  assert.equal(sourceOf({ id: 'album-501', name: '范特西' }).label, '专辑「范特西」');
  assert.deepEqual(sourceOf({ id: 'album-501', name: '专辑 · 范特西' }), { label: '专辑「范特西」', page: { id: 'album-501', name: '范特西', host: 'search' } });
  assert.equal(sourceOf({ id: 'artist-6452', name: '周杰伦' }).label, '歌手「周杰伦」');
  assert.equal(sourceOf({ id: 'daily', name: '每日推荐' }).label, '每日推荐');
  assert.deepEqual(sourceOf({ id: 'similar-5', name: '和「晴天」相似的歌' }), { label: '和「晴天」相似的歌', page: null });
  assert.equal(sourceOf({ id: null }), null);
  assert.equal(sourceOf(null), null);
});

test('canReorder: own playlists in their real order only', async () => {
  const { canReorder, REORDER_MAX } = await import('../app/playlists.js');
  const base = { own: true, liked: false, host: 'mylist', mode: 'songs', sort: 'default', query: '', count: 12 };
  assert.equal(canReorder(base), true);
  assert.equal(canReorder({ ...base, own: false }), false);
  assert.equal(canReorder({ ...base, liked: true }), false);
  assert.equal(canReorder({ ...base, host: 'search' }), false);
  assert.equal(canReorder({ ...base, sort: 'name' }), false);
  assert.equal(canReorder({ ...base, query: '晴' }), false);
  assert.equal(canReorder({ ...base, query: '  ' }), true);
  assert.equal(canReorder({ ...base, count: 1 }), false);
  assert.equal(canReorder({ ...base, count: REORDER_MAX + 1 }), false);
  assert.equal(canReorder({ ...base, mode: 'grid' }), false);
});

test('orderResult reads wrapped and plain answers', async () => {
  const { orderResult } = await import('../app/playlists.js');
  assert.deepEqual(orderResult({ status: 200, body: { code: 200 } }), { ok: true, message: '' });
  assert.deepEqual(orderResult({ code: 200 }), { ok: true, message: '' });
  assert.equal(orderResult({ body: { code: 400, message: '操作太频繁' } }).message, '没能保存新的顺序：操作太频繁');
  assert.equal(orderResult(undefined).ok, false);
});

test('PlaylistStore.dropOldest: the playlist opened longest ago goes first', () => {
  const st = new PlaylistStore(fakeStorage());
  st.set(1, 'a', [{ id: 1, name: 'x' }]);
  st.set(2, 'b', [{ id: 2, name: 'y' }]);
  st.get(1);   // 1 is now the most recent
  assert.equal(st.dropOldest(), true);
  assert.equal(st.peek(2), null);
  assert.ok(st.peek(1));
  assert.equal(st.dropOldest(), true);
  assert.equal(st.dropOldest(), false);
});

test('slimSongs leaves out entries that are not songs, so one bad entry cannot break a playlist', async () => {
  const { slimSongs, slimSong, filterSongs } = await import('../app/playlists.js');
  const good = { id: 1, name: '晴天', dt: 269000, ar: [{ id: 6452, name: '周杰伦' }], al: { id: 18905, name: '叶惠美', picUrl: 'p' } };
  const list = [good, null, undefined, 'x', { name: 'no id' }, { id: 2 }, { id: 3, name: null, ar: [null, { id: 0, name: null }, { id: 9, name: '歌手' }], al: null }];
  const out = slimSongs(list);
  assert.deepEqual(out.map(s => s.id), [1, 2, 3]);
  assert.deepEqual(out[0], slimSong(good));
  assert.deepEqual(out[1], { id: 2, name: '未知歌曲', dt: 0, fee: 0, ar: [], al: { id: undefined, name: '', picUrl: '' } });
  assert.equal(out[2].name, '未知歌曲');
  assert.deepEqual(out[2].ar, [{ id: 9, name: '歌手' }], 'artists without a name are dropped');
  assert.deepEqual(slimSongs(null), []);
  assert.deepEqual(slimSongs({ songs: [] }), []);
  assert.equal(filterSongs(out, '未知').length, 2, 'a nameless song can still be found');
});

