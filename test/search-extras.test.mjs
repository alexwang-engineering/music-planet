import test from 'node:test';
import assert from 'node:assert/strict';
import { pickArtist, shapePlaylists } from '../app/search-extras.js';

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
