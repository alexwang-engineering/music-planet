import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapText } from '../app/lyric-card.js';

const m = s => [...s].length * 10;   // every character 10 px wide

test('wrapText breaks CJK anywhere but keeps closing punctuation on the line', () => {
  assert.deepEqual(wrapText('窗外的麻雀在电线杆上多嘴', 50, m), ['窗外的麻雀', '在电线杆上', '多嘴']);
  const rows = wrapText('你说这一句，很有夏天的感觉', 50, m);
  assert.ok(rows.every(r => !r.startsWith('，')), rows.join('/'));
});

test('wrapText keeps Latin words whole', () => {
  assert.deepEqual(wrapText('Someone like you is here', 120, m), ['Someone like', 'you is here']);
});

test('wrapText cuts with an ellipsis after maxLines', () => {
  const rows = wrapText('一二三四五六七八九十', 30, m, 2);
  assert.equal(rows.length, 2);
  assert.ok(rows[1].endsWith('…'));
  assert.ok(m(rows[1]) <= 30);
  assert.deepEqual(wrapText('', 30, m), []);
});
