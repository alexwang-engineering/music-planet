import test from 'node:test';
import assert from 'node:assert/strict';
import { ownPlaylists, songLink, songMenuItems, collectResult } from '../app/song-menu.js';

const song = { id: 186016, name: '晴天', ar: [{ id: 6452, name: '周杰伦' }], al: { id: 18905, name: '叶惠美', picUrl: 'x.jpg' } };
const acts = items => items.map(i => i.sep ? '|' : i.act);

test('ownPlaylists keeps the playlists the user made, not followed ones or 我喜欢的音乐', () => {
  const lists = [
    { id: 1, creator: { userId: 42 } },
    { id: 2, creator: { userId: 42 }, subscribed: true },
    { id: 3, creator: { userId: 7 } },
    { id: 4, userId: 42 },
    { id: 5, creator: { userId: 42 }, specialType: 5 },
  ];
  assert.deepEqual(ownPlaylists(lists, 42).map(p => p.id), [1, 4]);
  assert.deepEqual(ownPlaylists(lists, '42').map(p => p.id), [1, 4]);
  assert.deepEqual(ownPlaylists(lists, null), []);
  assert.deepEqual(ownPlaylists(undefined, 42), []);
});

test('a logged-in song menu offers queue, like, collect, album, artist and link', () => {
  const items = songMenuItems(song, { loggedIn: true, playlists: [{ id: 1 }] });
  assert.deepEqual(acts(items), ['playnext', 'addqueue', '|', 'like', 'collect', '|', 'similar', 'album', 'artist', '|', 'copylink']);
  assert.equal(items.find(i => i.act === 'album').label, '专辑：叶惠美');
  assert.equal(items.find(i => i.act === 'artist').label, '歌手：周杰伦');
  assert.equal(items.find(i => i.act === 'like').label, '喜欢');
  assert.equal(songMenuItems(song, { liked: true }).find(i => i.act === 'like').label, '取消喜欢');
});

test('items the song or session cannot support are left out', () => {
  assert.deepEqual(acts(songMenuItems(song, { loggedIn: false, playlists: [{ id: 1 }] })).includes('collect'), false);
  assert.deepEqual(acts(songMenuItems(song, { loggedIn: true, playlists: [] })).includes('collect'), false);
  // The demo tracks have no album id and fake song ids.
  const demo = { id: 900001, name: 'Soft Pink', ar: [{ name: 'Nebula demo track' }], al: { name: 'Nebula demo' } };
  assert.deepEqual(acts(songMenuItems(demo, { demo: true })), ['playnext', 'addqueue', '|', 'like', '|', 'artist']);
  // Old-style songs use artists/album; at most three artists are listed.
  const many = { id: 1, artists: [1, 2, 3, 4].map(n => ({ id: n, name: 'A' + n })), album: { id: 9, name: 'B' } };
  assert.equal(songMenuItems(many).filter(i => i.act === 'artist').length, 3);
  assert.deepEqual(songMenuItems(null), []);
});

test('songLink points at the NetEase song page', () => {
  assert.equal(songLink(186016), 'https://music.163.com/song?id=186016');
});

test('collectResult reads every shape /playlist/tracks answers with', () => {
  assert.deepEqual(collectResult({ status: 200, body: { code: 200 }, cookie: [] }, '深夜'), { ok: true, message: '已收藏到「深夜」' });
  assert.deepEqual(collectResult({ code: 200 }, '深夜'), { ok: true, message: '已收藏到「深夜」' });
  assert.deepEqual(collectResult({ code: 502, message: '歌曲已存在！' }, '深夜'), { ok: false, message: '「深夜」里已经有这首歌了' });
  assert.equal(collectResult({ code: 401, message: '没有权限' }, '深夜').message, '没能收藏：没有权限');
  assert.equal(collectResult(undefined, '深夜').message, '没能收藏到歌单');
});

test('remove appears only for your own playlist when logged in', async () => {
  const { songMenuItems, removeResult } = await import('../app/song-menu.js');
  const s = { id: 1, name: 'x', ar: [{ id: 2, name: 'A' }], al: { id: 3, name: 'B' } };
  const own = { id: 9, name: '深夜开车' };
  const item = songMenuItems(s, { loggedIn: true, removeFrom: own }).find(i => i.act === 'remove');
  assert.equal(item.label, '从「深夜开车」删除');
  assert.equal(item.id, 9);
  assert.equal(songMenuItems(s, { loggedIn: false, removeFrom: own }).some(i => i.act === 'remove'), false);
  assert.equal(songMenuItems(s, { loggedIn: true, demo: true, removeFrom: own }).some(i => i.act === 'remove'), false);
  assert.equal(songMenuItems(s, { loggedIn: true }).some(i => i.act === 'remove'), false);
  assert.deepEqual(removeResult({ status: 200, body: { code: 200 } }, '深夜开车'), { ok: true, message: '已从「深夜开车」删除' });
  assert.equal(removeResult({ code: 404, message: '歌单不存在' }, 'x').message, '没能删除：歌单不存在');
  assert.equal(removeResult(undefined, 'x').ok, false);
});
