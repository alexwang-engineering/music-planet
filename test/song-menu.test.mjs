import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPlaylistName, createdPlaylist, ownPlaylists, songLink, songMenuItems, collectResult, playlistOpResult, queueBatches, savedQueueMessage, queuePlaylistName } from '../app/song-menu.js';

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
  assert.deepEqual(acts(items), ['playnext', 'addqueue', '|', 'like', 'collect', '|', 'similar', 'album', 'artist', '|', 'info', 'copylink']);
  assert.equal(items.find(i => i.act === 'album').label, '专辑：叶惠美');
  assert.equal(items.find(i => i.act === 'artist').label, '歌手：周杰伦');
  assert.equal(items.find(i => i.act === 'like').label, '喜欢');
  assert.equal(songMenuItems(song, { liked: true }).find(i => i.act === 'like').label, '取消喜欢');
});

test('items the song or session cannot support are left out', () => {
  assert.deepEqual(acts(songMenuItems(song, { loggedIn: false, playlists: [{ id: 1 }] })).includes('collect'), false);
  // With no playlists of their own the submenu still offers 新建歌单.
  assert.deepEqual(acts(songMenuItems(song, { loggedIn: true, playlists: [] })).includes('collect'), true);
  assert.deepEqual(acts(songMenuItems(song, { loggedIn: true, demo: true })).includes('collect'), false);
  // The demo tracks have no album id and fake song ids.
  const demo = { id: 900001, name: 'Soft Pink', ar: [{ name: 'Nebula demo track' }], al: { name: 'Nebula demo' } };
  assert.deepEqual(acts(songMenuItems(demo, { demo: true })), ['playnext', 'addqueue', '|', 'like', '|', 'artist', '|', 'info']);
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

test('checkPlaylistName tidies spaces and refuses a blank name', () => {
  assert.deepEqual(checkPlaylistName('  深夜   循环 '), { name: '深夜 循环' });
  assert.ok(checkPlaylistName('   ').error);
  assert.ok(checkPlaylistName(undefined).error);
  assert.deepEqual(checkPlaylistName('🎧 夜跑'), { name: '🎧 夜跑' });
});

test('createdPlaylist reads /playlist/create and shapes the new list like /user/playlist', () => {
  const r = createdPlaylist({ code: 200, id: 77, playlist: { id: 77, name: '新歌单', trackCount: 0, userId: 9 } }, { name: '新歌单', uid: 9 });
  assert.equal(r.ok, true);
  assert.equal(r.playlist.id, 77);
  assert.equal(r.playlist.subscribed, false);
  assert.equal(r.playlist.creator.userId, 9);
  assert.equal(r.message, '已新建歌单「新歌单」');
  // HTTP error body wrapper, and an id without a playlist object.
  assert.equal(createdPlaylist({ status: 200, body: { code: 200, id: 5 } }, { name: 'x', uid: 1 }).playlist.name, 'x');
  assert.deepEqual(createdPlaylist({ code: 400, message: '歌单名称重复' }, { name: 'x' }), { ok: false, message: '没能新建歌单：歌单名称重复' });
  assert.equal(createdPlaylist(undefined).ok, false);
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

test('on a queue row the menu moves or removes the queued song instead of queueing it again', () => {
  const song = { id: 1, name: 'a', ar: [{ id: 2, name: 'b' }], al: { id: 3, name: 'c' } };
  const acts = q => songMenuItems(song, { queue: q }).filter(i => !i.sep).map(i => i.act);
  assert.deepEqual(acts({}).slice(0, 3), ['q-next', 'q-remove', 'like']);
  assert.deepEqual(acts({ next: true }).slice(0, 2), ['q-remove', 'like']);
  assert.deepEqual(acts({ current: true }).slice(0, 1), ['like']);
  assert.equal(songMenuItems(song, { queue: { current: true } })[0].act, 'like');   // no separator first
  assert.ok(!acts({}).includes('addqueue') && !acts({}).includes('playnext'));
});

test('queueBatches keeps queue order, drops repeats and songs without an id, splits into batches', () => {
  const songs = [{ id: 3 }, { id: 1 }, { id: 3 }, { id: 'demo-1' }, { id: 2 }, {}, { id: '5' }];
  assert.deepEqual(queueBatches(songs, 2), { batches: [[3, 1], [2, 5]], ids: [3, 1, 2, 5], skipped: 2 });
  assert.deepEqual(queueBatches([], 2), { batches: [], ids: [], skipped: 0 });
  const many = Array.from({ length: 450 }, (_, i) => ({ id: i + 1 }));
  assert.deepEqual(queueBatches(many).batches.map(b => b.length), [200, 200, 50]);
});

test('savedQueueMessage says what went in', () => {
  assert.equal(savedQueueMessage({ name: '夜', added: 20, total: 20 }), '已把队列存为歌单「夜」（20 首）');
  assert.equal(savedQueueMessage({ name: '夜', added: 200, total: 450, failed: 1 }), '已存入「夜」 200 首，250 首没能存进去');
  assert.equal(savedQueueMessage({ name: '夜', added: 0, total: 20, failed: 1 }), '歌单「夜」建好了，但歌没能存进去（NetEase 没有接受）');
});

test('queuePlaylistName uses the date', () => {
  assert.equal(queuePlaylistName(new Date(2026, 11, 15)), '播放队列 12月15日');
});

test('rename / delete answers: success, NetEase\'s reason, or a plain failure', () => {
  const m = { done: '已删除', failed: '没能删除歌单' };
  assert.deepEqual(playlistOpResult({ code: 200 }, m), { ok: true, message: '已删除' });
  assert.deepEqual(playlistOpResult({ body: { code: 200 } }, m), { ok: true, message: '已删除' });
  assert.deepEqual(playlistOpResult({ code: 400, message: '歌单名包含敏感词' }, m), { ok: false, message: '没能删除歌单：歌单名包含敏感词' });
  assert.deepEqual(playlistOpResult(undefined, m), { ok: false, message: '没能删除歌单' });
});

test('pageLink: playlists, albums and artists have a NetEase page; made-up pages do not', async () => {
  const { pageLink } = await import('../app/song-menu.js');
  assert.deepEqual(pageLink(2829883282), { url: 'https://music.163.com/playlist?id=2829883282', label: '复制歌单链接' });
  assert.deepEqual(pageLink('album-18905'), { url: 'https://music.163.com/album?id=18905', label: '复制专辑链接' });
  assert.deepEqual(pageLink('artist-6452'), { url: 'https://music.163.com/artist?id=6452', label: '复制歌手链接' });
  for (const id of ['daily', 'cloud', 'record-week', 'similar-123', 'artist-', null, undefined, 'album-1x']) assert.equal(pageLink(id), null, String(id));
});

import { playlistRowItems, playlistLink } from '../app/song-menu.js';

test('playlistRowItems: play, queue and link for any playlist; manage your own; unfollow followed ones', () => {
  const acts = items => items.filter(i => !i.sep).map(i => i.act);
  const base = ['pl-play', 'pl-next', 'pl-queue', 'pl-link'];
  assert.deepEqual(acts(playlistRowItems({ id: 1, creator: { userId: 42 } }, 42)), [...base, 'pl-rename', 'pl-delete']);
  assert.deepEqual(acts(playlistRowItems({ id: 2, specialType: 5, creator: { userId: 42 } }, 42)), base);
  assert.deepEqual(acts(playlistRowItems({ id: 3, subscribed: true, creator: { userId: 7 } }, 42)), [...base, 'pl-unfollow']);
  assert.deepEqual(acts(playlistRowItems({ id: 4, creator: { userId: 7 } }, 42)), [...base, 'pl-unfollow']);
  assert.deepEqual(acts(playlistRowItems({ id: 5 }, null)), base);
  assert.equal(playlistLink(19723756), 'https://music.163.com/playlist?id=19723756');
});

import { parseNeteaseLink } from '../app/song-menu.js';
test('parseNeteaseLink reads the song, playlist, album and artist links NetEase hands out', () => {
  const is = (text, kind, id) => assert.deepEqual(parseNeteaseLink(text), kind ? { kind, id } : null, text);
  is('https://music.163.com/song?id=186016', 'song', '186016');
  is('https://music.163.com/#/song?id=186016', 'song', '186016');
  is('http://music.163.com/song?id=186016&userid=77', 'song', '186016');
  is('https://music.163.com/song?userid=77&id=186016', 'song', '186016');
  is('music.163.com/song?id=186016', 'song', '186016');
  is('https://y.music.163.com/m/song?id=186016&app_version=9.1', 'song', '186016');
  is('https://music.163.com/m/song/186016/?userid=77', 'song', '186016');
  is('分享周杰伦的单曲《晴天》: https://music.163.com/song/186016/?userid=77 (来自@网易云音乐)', 'song', '186016');
  is('https://music.163.com/#/playlist?id=24381616', 'playlist', '24381616');
  is('https://music.163.com/playlist?id=24381616&userid=77', 'playlist', '24381616');
  is('https://music.163.com/#/my/m/music/playlist?id=24381616', 'playlist', '24381616');
  is('https://music.163.com/#/discover/toplist?id=3778678', 'playlist', '3778678');
  is('https://music.163.com/#/album?id=18905', 'album', '18905');
  is('https://music.163.com/album/18905/', 'album', '18905');
  is('https://music.163.com/#/artist?id=6452', 'artist', '6452');
  is('  https://MUSIC.163.com/Song?id=5  ', 'song', '5');
  // not a page Nebula can open
  is('晴天');
  is('song?id=186016');
  is('https://music.163.com/');
  is('https://music.163.com/#/mv?id=5436712');
  is('https://music.163.com/#/djradio?id=1');
  is('https://music.163.com/#/user/home?id=77');
  is('https://music.163.com/song?id=abc');
  is('https://notmusic.163.com.evil.example/song?id=1');
  is('https://example.com/?u=xmusic.163.com/song?id=1');
  is('http://163cn.tv/AbCdEf');
  is(null);
});

