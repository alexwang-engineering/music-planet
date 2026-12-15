import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAudioFile, isLocalId, titleFromFilename, pairLyrics, decodeLegacy, id3Size, readId3, readFlac, readTagBytes, readTags, timedLyric, localSong } from '../app/local-files.js';

const enc = (s) => [...Buffer.from(s, 'utf8')];
const ss = (n) => [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
const u32 = (n) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
function id3(ver, frames) {
  const body = frames.flatMap(([id, data]) => [...Buffer.from(id), ...(ver === 4 ? ss(data.length) : u32(data.length)), 0, 0, ...data]);
  const pad = new Array(32).fill(0);
  const all = [...body, ...pad];
  return Uint8Array.from([0x49, 0x44, 0x33, ver, 0, 0, ...ss(all.length), ...all, 0xFF, 0xFB, 0x90, 0x00]);
}
const PNG = [0x89, 0x50, 0x4E, 0x47, 1, 2, 3, 4];

test('file kinds and ids', () => {
  assert.ok(isAudioFile({ name: '晴天.MP3' }));
  assert.ok(isAudioFile({ name: 'x', type: 'audio/flac' }));
  assert.ok(!isAudioFile({ name: 'cover.jpg', type: 'image/jpeg' }));
  assert.ok(isLocalId('local:3') && !isLocalId(186001) && !isLocalId('186001'));
});

test('titleFromFilename: track numbers and "artist - title"', () => {
  assert.deepEqual(titleFromFilename('03. 周杰伦 - 晴天.mp3'), { name: '晴天', artist: '周杰伦' });
  assert.deepEqual(titleFromFilename('01 Hello.flac'), { name: 'Hello', artist: '' });
  assert.deepEqual(titleFromFilename('Hello_World.mp3'), { name: 'Hello World', artist: '' });
  assert.deepEqual(titleFromFilename('A - B - C.mp3'), { name: 'B - C', artist: 'A' });
  assert.deepEqual(titleFromFilename('1989.mp3'), { name: '1989', artist: '' });
  assert.deepEqual(titleFromFilename('Re-Make.mp3'), { name: 'Re-Make', artist: '' });
});

test('pairLyrics matches .lrc by name, case ignored', () => {
  const files = [{ name: 'a.mp3' }, { name: 'A.lrc' }, { name: 'b.flac' }, { name: 'cover.jpg' }];
  const out = pairLyrics(files);
  assert.equal(out.length, 2);
  assert.equal(out[0].lrc.name, 'A.lrc');
  assert.equal(out[1].lrc, null);
});

test('decodeLegacy: ASCII, UTF-8 and GBK in "latin1" frames', () => {
  assert.equal(decodeLegacy(Uint8Array.from(Buffer.from('Hello'))), 'Hello');
  assert.equal(decodeLegacy(Uint8Array.from(Buffer.from('晴天', 'utf8'))), '晴天');
  assert.equal(decodeLegacy(Uint8Array.from([0xc4, 0xe3, 0xba, 0xc3])), '你好');   // GBK
});

test('readId3 v2.3: UTF-16 title, GBK artist, cover, lyrics', () => {
  const title = [1, 0xFF, 0xFE, ...Buffer.from('晴天', 'utf16le'), 0, 0];
  const artist = [0, 0xd6, 0xdc, 0xbd, 0xdc, 0xc2, 0xd7];   // 周杰伦 in GBK
  const apic = [0, ...Buffer.from('image/png'), 0, 3, ...Buffer.from('cover'), 0, ...PNG];
  const uslt = [3, ...Buffer.from('chi'), 0, ...enc('[00:01.00]故事的小黄花')];
  const tag = id3(3, [['TIT2', title], ['TPE1', artist], ['APIC', apic], ['USLT', uslt], ['TLEN', [0, ...Buffer.from('269000')]]]);
  assert.equal(id3Size(tag), tag.length - 4);
  const t = readId3(tag);
  assert.equal(t.name, '晴天');
  assert.equal(t.artist, '周杰伦');
  assert.equal(t.lyric, '[00:01.00]故事的小黄花');
  assert.equal(t.ms, 269000);
  assert.equal(t.picture.mime, 'image/png');
  assert.deepEqual([...t.picture.bytes], PNG);
});

test('readId3 v2.4: UTF-8, several artists, UTF-16 picture description', () => {
  const tag = id3(4, [
    ['TIT2', [3, ...enc('Song')]], ['TPE1', [3, ...enc('A'), 0, ...enc('B')]], ['TALB', [3, ...enc('专辑')]],
    ['APIC', [1, ...Buffer.from('image/jpeg'), 0, 3, 0xFF, 0xFE, ...Buffer.from('d', 'utf16le'), 0, 0, 0xFF, 0xD8, 0xFF]],
  ]);
  const t = readId3(tag);
  assert.deepEqual({ name: t.name, artist: t.artist, album: t.album }, { name: 'Song', artist: 'A / B', album: '专辑' });
  assert.deepEqual([...t.picture.bytes], [0xFF, 0xD8, 0xFF]);
  assert.deepEqual(readId3(Uint8Array.from([0xFF, 0xFB, 0, 0, 0, 0, 0, 0, 0, 0])), {});
});

function flac() {
  const le = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const block = (type, data, last) => [(last ? 0x80 : 0) | type, (data.length >> 16) & 255, (data.length >> 8) & 255, data.length & 255, ...data];
  // STREAMINFO: 44100 Hz, 44100*200 samples = 200 s
  const si = new Array(34).fill(0); const rate = 44100, total = 44100 * 200;
  si[10] = rate >> 12; si[11] = (rate >> 4) & 255; si[12] = (rate & 15) << 4; si[13] = 0; [si[14], si[15], si[16], si[17]] = u32(total);
  const comments = ['TITLE=後來', 'ARTIST=刘若英', 'ALBUM=我等你', 'LYRICS=[00:02.00]后来'].map(enc);
  const vc = [...le(3), ...enc('ref'), ...le(comments.length), ...comments.flatMap(c => [...le(c.length), ...c])];
  const pic = [...u32(3), ...u32(9), ...Buffer.from('image/png'), ...u32(0), ...new Array(16).fill(0), ...u32(PNG.length), ...PNG];
  return Uint8Array.from([...Buffer.from('fLaC'), ...block(0, si), ...block(4, vc), ...block(6, pic, true), 0xFF, 0xF8]);
}

test('readFlac: Vorbis comments, picture and duration', () => {
  const t = readFlac(flac());
  assert.equal(t.name, '後來'); assert.equal(t.artist, '刘若英'); assert.equal(t.album, '我等你');
  assert.equal(t.lyric, '[00:02.00]后来');
  assert.equal(t.ms, 200000);
  assert.deepEqual([...t.picture.bytes], PNG);
  assert.equal(readTags(flac()).name, '後來');
});

test('readTagBytes reads only the tag, not the whole song', async () => {
  const tag = id3(3, [['TIT2', [0, ...enc('x')]]]);
  const file = Uint8Array.from([...tag, ...new Array(5000).fill(7)]);
  const reads = [];
  const read = async (a, b) => { reads.push([a, b]); return file.subarray(a, b); };
  const got = await readTagBytes(read, file.length);
  assert.equal(got.length, id3Size(tag));
  const f = flac(); const big = Uint8Array.from([...f, ...new Array(5000).fill(1)]);
  const gotF = await readTagBytes(async (a, b) => big.subarray(a, b), big.length);
  assert.equal(gotF.length, f.length - 2);
  assert.equal(readFlac(gotF).name, '後來');
});

test('timedLyric prefers the .lrc, then timed tag lyrics', () => {
  assert.equal(timedLyric('[00:01.00]a', '[00:01.00]b'), '[00:01.00]a');
  assert.equal(timedLyric('', '[00:01.00]b'), '[00:01.00]b');
  assert.equal(timedLyric('', 'plain words'), '');
  assert.equal(timedLyric(null, undefined), '');
});

test('localSong falls back to the file name', () => {
  const s = localSong({ n: 1, fileName: '周杰伦 - 晴天.mp3', ms: 269000.4 });
  assert.deepEqual(s, { id: 'local:1', name: '晴天', ar: [{ name: '周杰伦' }], al: { name: '', picUrl: '' }, dt: 269000, local: true });
  const t = localSong({ n: 2, fileName: 'x.flac', tags: { name: 'T', artist: 'A / B', album: 'Al' }, picUrl: 'blob:1#' });
  assert.deepEqual(t.ar, [{ name: 'A' }, { name: 'B' }]);
  assert.equal(localSong({ n: 3, fileName: 'AC/DC.mp3', tags: { artist: 'AC/DC' } }).ar[0].name, 'AC/DC');
  assert.equal(localSong({ n: 4, fileName: 'y.mp3' }).ar[0].name, '本地音乐');
});
