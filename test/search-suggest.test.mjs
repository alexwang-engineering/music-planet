import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberQuery, shapeHotList, shapeSuggest } from '../app/search-suggest.js';

test('rememberQuery keeps the newest first, without duplicates, up to the limit', () => {
  assert.deepEqual(rememberQuery([], '  周杰伦  '), ['周杰伦']);
  assert.deepEqual(rememberQuery(['晴天', 'Dua Lipa'], 'dua  lipa'), ['dua lipa', '晴天']);
  assert.deepEqual(rememberQuery(['a'], ''), ['a']);
  assert.deepEqual(rememberQuery(undefined, 'x'), ['x']);
  const ten = Array.from({ length: 10 }, (_, i) => 'q' + i);
  assert.deepEqual(rememberQuery(ten, 'new'), ['new', ...ten.slice(0, 9)]);
});

test('shapeHotList reads the 热搜榜 and drops broken entries', () => {
  const data = { code: 200, data: [
    { searchWord: '晴天', content: '周杰伦经典', iconType: 1 },
    { searchWord: ' ', content: 'x' },
    null,
    { searchWord: '海阔天空', iconType: 0 },
  ] };
  assert.deepEqual(shapeHotList(data), [
    { word: '晴天', note: '周杰伦经典', hot: true },
    { word: '海阔天空', note: '', hot: false },
  ]);
  assert.deepEqual(shapeHotList({ code: 200 }), []);
  assert.deepEqual(shapeHotList(undefined), []);
  assert.equal(shapeHotList({ data: Array(30).fill({ searchWord: 'a' }) }).length, 10);
});

test('shapeSuggest returns distinct keywords other than the query', () => {
  const data = { result: { allMatch: [{ keyword: '周杰伦' }, { keyword: '周杰伦 晴天' }, { keyword: '周杰伦 晴天' }, { keyword: '' }, {}] } };
  assert.deepEqual(shapeSuggest(data, '周杰伦'), ['周杰伦 晴天']);
  assert.deepEqual(shapeSuggest({}, 'x'), []);
});
