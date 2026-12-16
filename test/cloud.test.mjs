import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudSongs, fetchAllCloud } from '../app/discover.js';

const matched = { songId: 11, songName: 'x.mp3 name', simpleSong: { id: 11, name: '晴天', dt: 269000, ar: [{ id: 6452, name: '周杰伦' }], al: { id: 2, name: '叶惠美', picUrl: 'http://p/1.jpg' } } };
const unmatched = { songId: 12, songName: '', fileName: 'demo-take3.flac', artist: '我自己', album: '录音', simpleSong: { id: 12, name: null, dt: 61000, ar: [{ id: 0, name: null }], al: { id: 0, name: null, picUrl: null } } };

test('cloud songs use NetEase\'s match, and the upload\'s own tags where there is none', () => {
  const [a, b] = cloudSongs({ data: [matched, unmatched, matched] });
  assert.equal(a.name, '晴天'); assert.equal(a.ar[0].name, '周杰伦'); assert.equal(a.al.picUrl, 'http://p/1.jpg'); assert.equal(a.dt, 269000);
  assert.equal(b.name, 'demo-take3');
  assert.deepEqual(b.ar, [{ id: 0, name: '我自己' }]);
  assert.equal(b.al.name, '录音');
  assert.equal(cloudSongs({ data: [matched, unmatched, matched] }).length, 2);   // no duplicates
  assert.deepEqual(cloudSongs(undefined), []);
  assert.equal(cloudSongs({ data: [{ songId: 13, songName: '只有名字' }] })[0].name, '只有名字');
});

test('every page is fetched while hasMore says so, and the count comes from NetEase', async () => {
  const all = Array.from({ length: 450 }, (_, i) => ({ songId: i + 1, simpleSong: { id: i + 1, name: 's' + i, ar: [], al: {} } }));
  const asked = [];
  const r = await fetchAllCloud(async (offset, limit) => { asked.push(offset); return { count: 450, hasMore: offset + limit < 450, data: all.slice(offset, offset + limit) }; });
  assert.deepEqual(asked, [0, 200, 400]);
  assert.equal(r.songs.length, 450); assert.equal(r.count, 450);
  const capped = await fetchAllCloud(async () => ({ hasMore: true, data: all.slice(0, 1) }), { maxPages: 3 });
  assert.equal(capped.songs.length, 1);
  const empty = await fetchAllCloud(async () => ({ hasMore: false, data: [], count: 0 }));
  assert.deepEqual(empty, { songs: [], count: 0 });
});
