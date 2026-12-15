import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followTarget, sublistIds, fetchSublist, followLabels, followResult } from '../app/follows.js';

test('followTarget reads album and artist page ids only', () => {
  assert.deepEqual(followTarget('album-18915'), { kind: 'album', id: 18915 });
  assert.deepEqual(followTarget('artist-6452'), { kind: 'artist', id: 6452 });
  assert.equal(followTarget(12345), null);
  assert.equal(followTarget('daily'), null);
  assert.equal(followTarget('similar-1'), null);
  assert.equal(followTarget(null), null);
});

test('sublistIds and fetchSublist page until hasMore is false', async () => {
  assert.deepEqual([...sublistIds({ data: [{ id: 1 }, { id: '2' }, {}, null] })], [1, 2]);
  const all = Array.from({ length: 230 }, (_, i) => ({ id: i + 1 }));
  const calls = [];
  const ids = await fetchSublist(async (off, lim) => { calls.push(off); return { code: 200, data: all.slice(off, off + lim), hasMore: off + lim < all.length }; });
  assert.equal(ids.size, 230);
  assert.deepEqual(calls, [0, 100, 200]);
  await assert.rejects(fetchSublist(async () => ({ code: 301, message: '需要登录' })), /需要登录/);
  const partial = await fetchSublist(async (off) => { if (off) throw new Error('x'); return { code: 200, data: [{ id: 5 }], hasMore: true }; });
  assert.deepEqual([...partial], [5]);
});

test('followLabels and followResult speak the right verb', () => {
  assert.equal(followLabels('artist', false).text, '关注');
  assert.equal(followLabels('artist', true).label, '已关注，点按取消关注');
  assert.equal(followLabels('album', false).label, '收藏这个专辑');
  assert.deepEqual(followResult({ code: 200 }, { kind: 'artist', on: true, name: '周杰伦' }), { ok: true, message: '已关注「周杰伦」' });
  assert.deepEqual(followResult({ body: { code: 200 } }, { kind: 'album', on: false, name: '叶惠美' }), { ok: true, message: '已取消收藏「叶惠美」' });
  assert.equal(followResult({ code: 400, message: '操作太频繁' }, { kind: 'album', on: true }).message, '没能收藏：操作太频繁');
  assert.equal(followResult(undefined, { kind: 'artist', on: false }).message, '没能取消关注歌手');
});
