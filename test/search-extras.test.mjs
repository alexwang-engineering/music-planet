import test from 'node:test';
import assert from 'node:assert/strict';
import { pickArtist, shapePlaylists, playlistIntro, shapeArtistSongs, mergeSongPages } from '../app/search-extras.js';

const artists = [
  { id: 1, name: '周杰伦', alias: ['Jay Chou'] },
  { id: 2, name: '周深' },
];

test('pickArtist finds the artist by name, alias, or "artist + song"', () => {
  assert.equal(pickArtist('周杰伦', artists)?.id, 1);
  assert.equal(pickArtist('jay chou', artists)?.id, 1);
  assert.equal(pickArtist('JAYCHOU', artists)?.id, 1);
  assert.equal(pickArtist('周杰伦 晴天', artists)?.id, 1);
  assert.equal(pickArtist('周深', artists)?.id, 2);
});

test('pickArtist stays out of the way for song titles and empty input', () => {
  assert.equal(pickArtist('晴天', artists), null);
  assert.equal(pickArtist('周', [{ id: 3, name: '周' }])?.id, 3);
  assert.equal(pickArtist('周', artists), null);
  assert.equal(pickArtist('', artists), null);
  assert.equal(pickArtist('x', undefined), null);
});

test('shapePlaylists keeps what the tiles need', () => {
  const got = shapePlaylists([{ id: 5, name: 'a', coverImgUrl: 'c', trackCount: 9, playCount: 10, creator: { nickname: 'n' } }, { id: 6 }, null], 6);
  assert.deepEqual(got, [{ id: 5, name: 'a', picUrl: 'c', trackCount: 9, playcount: 10, by: 'n' }]);
  assert.equal(shapePlaylists(Array.from({ length: 9 }, (_, i) => ({ id: i, name: 'p' })), 6).length, 6);
});

test('shapeArtistAlbums keeps order, dedupes and reads years', async () => {
  const { shapeArtistAlbums } = await import('../app/search-extras.js');
  const t2020 = Date.UTC(2020, 5, 1);
  const out = shapeArtistAlbums({
    artist: { id: 6452, name: '周杰伦', picUrl: 'p.jpg', albumSize: 40, musicSize: 500 },
    hotAlbums: [
      { id: 1, name: '最伟大的作品', picUrl: 'a.jpg', publishTime: t2020, size: 12, subType: '录音室版' },
      { id: 1, name: 'dup' },
      { id: 2, name: '叶惠美', blurPicUrl: 'b.jpg', publishTime: 0 },
      null,
    ],
    more: true,
  });
  assert.deepEqual(out.albums.map(a => a.id), [1, 2]);
  assert.equal(out.albums[0].year, 2020);
  assert.equal(out.albums[0].size, 12);
  assert.equal(out.albums[1].pic, 'b.jpg');
  assert.equal(out.albums[1].year, null);
  assert.equal(out.artist.albumSize, 40);
  assert.equal(out.more, true);
  assert.deepEqual(shapeArtistAlbums(null).albums, []);
});

test('shapeAlbums: covers, artists, years; unrelated padding and repeats left out', async () => {
  const { shapeAlbums } = await import('../app/search-extras.js');
  const list = [
    { id: 1, name: '叶惠美', picUrl: 'p1', artist: { name: '周杰伦' }, artists: [{ name: '周杰伦' }], publishTime: Date.UTC(2003, 6, 31), size: 11 },
    { id: 1, name: '叶惠美', artists: [{ name: '周杰伦' }] },
    { id: 2, name: '晴天 (Live)', blurPicUrl: 'p2', artists: [{ name: 'A' }, { name: 'B' }], publishTime: 0, size: 1 },
    { id: 3, name: 'Totally Else', artists: [{ name: 'Nobody' }] },
    { id: 4, name: '', artists: [] },
    null,
  ];
  assert.deepEqual(shapeAlbums(list, '周杰伦'), [{ id: 1, name: '叶惠美', pic: 'p1', artist: '周杰伦', year: '2003', size: 11 }]);
  assert.deepEqual(shapeAlbums(list, '晴天').map(a => [a.id, a.artist, a.year, a.pic]), [[2, 'A / B', '', 'p2']]);
  assert.deepEqual(shapeAlbums(list, '叶 惠美').map(a => a.id), [1]);
  assert.equal(shapeAlbums(list, '').length, 3);
  assert.equal(shapeAlbums(Array.from({ length: 9 }, (_, i) => ({ id: i, name: 'x' + i })), 'x').length, 6);
  // 新碟上架 takes the newest albums as they come: no query, twelve at most.
  assert.deepEqual(shapeAlbums(Array.from({ length: 20 }, (_, i) => ({ id: i, name: 'n' + i, artist: { name: 'a' + i } })), '', 12).map(a => a.artist), Array.from({ length: 12 }, (_, i) => 'a' + i));
});

test('albumFacts: Beijing release date, label, kind, one paragraph per line', async () => {
  const { albumFacts } = await import('../app/search-extras.js');
  // 2003-07-31 00:00 in Beijing = 2003-07-30 16:00 UTC
  const a = albumFacts({ publishTime: Date.UTC(2003, 6, 30, 16), company: ' 杰威尔音乐 ', subType: '录音室版', description: '第一段\r\n\r\n\r\n\r\n第二段　\n' });
  assert.deepEqual(a, { year: '2003', facts: '发行 2003-07-31 · 杰威尔音乐', desc: '第一段\n第二段', artists: [] });
  assert.equal(albumFacts({ publishTime: 0, subType: 'Live版', company: '' }).facts, 'Live版');
  assert.equal(albumFacts({ type: 'EP/Single' }).facts, 'EP/Single');
  assert.deepEqual(albumFacts(null), { year: '', facts: '', desc: '', artists: [] });
  assert.deepEqual(albumFacts({ artist: { id: 6452, name: '周杰伦' } }).artists, [{ id: 6452, name: '周杰伦' }]);
  assert.deepEqual(albumFacts({ artists: [{ id: 1, name: 'A' }, { id: 0, name: '群星' }, { id: 1, name: 'A' }, { id: 2, name: 'B' }], artist: { id: 9, name: 'X' } }).artists.map(x => x.name), ['A', 'B']);
});

test('artistIntro: brief first, then titled sections, no repeat of the brief', async () => {
  const { artistIntro } = await import('../app/search-extras.js');
  assert.deepEqual(artistIntro({ briefDesc: '台湾歌手。\r\n\r\n', introduction: [{ ti: '个人经历', txt: '2000年发行首张专辑。\n\n\n之后……' }, { ti: '空', txt: '' }] }),
    { desc: '台湾歌手。\n个人经历：2000年发行首张专辑。\n之后……' });
  assert.deepEqual(artistIntro({ briefDesc: '一句话。', introduction: [{ ti: '', txt: '一句话。' }] }), { desc: '一句话。' });
  assert.deepEqual(artistIntro({ introduction: [{ ti: '简介', txt: 'x' }] }), { desc: '简介：x' });
  assert.deepEqual(artistIntro(null), { desc: '' });
});

test('shapeSimilarArtists: picks, without the artist itself or repeats', async () => {
  const { shapeSimilarArtists } = await import('../app/search-extras.js');
  const body = { code: 200, artists: [
    { id: 1, name: '周杰伦', picUrl: 'p1' }, { id: 3, name: '陈奕迅', picUrl: '', img1v1Url: 'i3' },
    { id: 3, name: '陈奕迅' }, null, { name: 'no id' }, { id: 4, name: '王菲', picUrl: 'p4' },
  ] };
  assert.deepEqual(shapeSimilarArtists(body, 1), [{ id: 3, name: '陈奕迅', pic: 'i3' }, { id: 4, name: '王菲', pic: 'p4' }]);
  assert.deepEqual(shapeSimilarArtists({ code: 200, artists: [] }, 1), []);
  assert.deepEqual(shapeSimilarArtists({}, 1), []);
  assert.throws(() => shapeSimilarArtists({ code: 301, msg: '需要登录' }, 1), e => e.message === 'login' && e.code === 301);
  assert.throws(() => shapeSimilarArtists({ code: 500 }, 1), /code 500/);
  const many = { code: 200, artists: Array.from({ length: 50 }, (_, i) => ({ id: i + 10, name: 'a' + i })) };
  assert.equal(shapeSimilarArtists(many, 1).length, 30);
});

test('shapeArtistSongs reads one page of /artist/songs', () => {
  const r = shapeArtistSongs({ code: 200, more: true, total: 230, songs: [{ id: 1, name: 'a' }, null, { name: 'no id' }, { id: 2 }] });
  assert.deepEqual(r.songs.map(s => s.id), [1, 2]);
  assert.equal(r.count, 4);
  assert.equal(r.total, 230);
  assert.equal(r.more, true);
  assert.deepEqual(shapeArtistSongs({}), { songs: [], count: 0, total: 0, more: false });
  assert.throws(() => shapeArtistSongs({ code: 404, msg: '歌手不存在' }), /歌手不存在/);
});

test('mergeSongPages keeps the first of a repeated song and the order', () => {
  const a = [{ id: 1 }, { id: 2 }];
  assert.deepEqual(mergeSongPages(a, [{ id: 2 }, { id: '3' }, { id: 1 }, { id: 4 }]).map(s => s.id), [1, 2, '3', 4]);
  assert.deepEqual(a.map(s => s.id), [1, 2]);
});

test('playlistIntro: creator (not yours), plays, up to three tags, tidy description', () => {
  const pl = { creator: { userId: 7, nickname: '老唱片' }, playCount: 1234567, tags: ['华语', '经典', ' ', '怀旧', '流行'], description: '第一段。\r\n\r\n  \n第二段。 ' };
  assert.deepEqual(playlistIntro(pl, 42), { facts: '老唱片 创建 · 播放 123万 次 · 华语 / 经典 / 怀旧', desc: '第一段。\n第二段。' });
  assert.equal(playlistIntro({ ...pl, creator: { userId: 42, nickname: '我' } }, 42).facts, '播放 123万 次 · 华语 / 经典 / 怀旧');
  assert.equal(playlistIntro({ ...pl, specialType: 5 }, null).facts.startsWith('播放'), true);   // 我喜欢的音乐
  assert.equal(playlistIntro({ by: '某人', playcount: 999 }, 42).facts, '某人 创建 · 播放 999 次');   // search result shape
  assert.deepEqual(playlistIntro({ trackCount: 3 }, 42), { facts: '', desc: '' });
  assert.deepEqual(playlistIntro(null, 42), { facts: '', desc: '' });
});

import { searchArtists } from '../app/search-extras.js';

test('searchArtists keeps artists named like the search, minus the top hit', () => {
  const list = [
    { id: 1, name: '周杰伦', alias: ['Jay Chou'], img1v1Url: 'a.jpg' },
    { id: 2, name: '周深', alias: [] },
    { id: 3, name: '五月天' },                      // NetEase padding: no 周 in it
    { id: 4, name: '周华健', trans: 'Wakin Chau' },
    { id: 2, name: '周深' },                        // repeated
  ];
  assert.deepEqual(searchArtists('周', list, 1).map(a => [a.id, a.sub]), [[2, ''], [4, 'Wakin Chau']]);
  assert.deepEqual(searchArtists('周', list).map(a => a.id), [1, 2, 4]);
  assert.equal(searchArtists('周', list)[0].pic, 'a.jpg');
  assert.deepEqual(searchArtists('jay', list).map(a => a.id), [1]);        // by alias
  assert.deepEqual(searchArtists('周深 大鱼', list).map(a => a.id), [2]);   // the query holds the name
  assert.deepEqual(searchArtists('', list), []);
  assert.equal(searchArtists('周', list, null, 2).length, 2);
});
