import test from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeLyric, matchedLine, lyricHits, lyricLineIndex } from '../app/search-extras.js';

test('a phrase is worth a lyric search; a name is not', () => {
  assert.equal(looksLikeLyric('周杰伦'), false);
  assert.equal(looksLikeLyric('故事的小黄花'), true);
  assert.equal(looksLikeLyric('taylor swift'), false);
  assert.equal(looksLikeLyric('we were both young'), true);
  assert.equal(looksLikeLyric(''), false);
});

test('the matched line ignores spaces, punctuation, tags and timestamps; it can span two lines', () => {
  const txt = '[00:12.00]故事的小黄花\n从出生那年就飘着\n童年的荡秋千\n随记忆一直晃到现在';
  assert.equal(matchedLine({ txt }, '故事的 小黄花'), '故事的小黄花');
  assert.equal(matchedLine(txt, '小黄花从出生'), '故事的小黄花 / 从出生那年就飘着');
  assert.equal(matchedLine(['<b>We were</b> both young when', 'I first saw you'], 'we were both young!'), 'We were both young when');
  assert.equal(matchedLine({ txt }, '不存在的一句'), '');
  assert.equal(matchedLine(undefined, '故事'), '');
});

test('hits keep songs whose lyrics really hold the query, once each, at most five', () => {
  const song = (id, txt) => ({ id, name: 's' + id, ar: [], al: {}, lyrics: { txt } });
  const data = { result: { songs: [song(1, '故事的小黄花'), song(2, '别的歌词'), song(1, '故事的小黄花'), ...Array.from({ length: 8 }, (_, i) => song(10 + i, 'x\n故事的小黄花呀')) ] } };
  const hits = lyricHits(data, '故事的小黄花');
  assert.deepEqual(hits.map(h => h.song.id), [1, 10, 11, 12, 13]);
  assert.equal(hits[1].line, '故事的小黄花呀');
  assert.deepEqual(lyricHits(undefined, 'x'), []);
});

test('the timed line to start from', () => {
  const timed = [{ time: 0, text: '作词：方文山' }, { time: 12, text: '故事的小黄花' }, { time: 16, text: '从出生那年就飘着' }];
  assert.equal(lyricLineIndex(timed, '故事的小黄花 / 从出生那年就飘着'), 1);
  assert.equal(lyricLineIndex(timed, '从出生那年就飘着'), 2);
  assert.equal(lyricLineIndex(timed, '没有'), -1);
  assert.equal(lyricLineIndex([], 'x'), -1);
});
