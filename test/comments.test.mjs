import test from 'node:test';
import assert from 'node:assert/strict';
import { shortCount, commentTime, pickComments } from '../app/comments.js';

test('shortCount writes counts the way NetEase does', () => {
  assert.equal(shortCount(999), '999');
  assert.equal(shortCount(12345), '1.2万');
  assert.equal(shortCount(3456789), '346万');
  assert.equal(shortCount(250000000), '2.5亿');
  assert.equal(shortCount(null), '0');
});

test('commentTime reads like NetEase', () => {
  const now = new Date(2026, 11, 14, 15, 0).getTime();
  assert.equal(commentTime(now - 20e3, now), '刚刚');
  assert.equal(commentTime(now - 5 * 60e3, now), '5 分钟前');
  assert.equal(commentTime(new Date(2026, 11, 14, 9, 0).getTime(), now), '6 小时前');
  assert.equal(commentTime(new Date(2026, 11, 13, 23, 0).getTime(), now), '昨天');
  assert.equal(commentTime(new Date(2026, 4, 3).getTime(), now), '5月3日');
  assert.equal(commentTime(new Date(2019, 4, 3).getTime(), now), '2019年5月3日');
  assert.equal(commentTime(0, now), '');
});

test('pickComments prefers hot comments, most liked first', () => {
  const r = pickComments({
    total: 5000,
    hotComments: [
      { commentId: 1, content: 'a', likedCount: 10, user: { nickname: 'x' }, time: 1 },
      { commentId: 2, content: ' b ', likedCount: 90, user: { nickname: 'y', avatarUrl: 'u' }, time: 2,
        beReplied: [{ content: 'orig', user: { nickname: 'z' } }] },
      { commentId: 3, content: '   ', likedCount: 99 },
    ],
    comments: [{ commentId: 9, content: 'new' }],
  });
  assert.equal(r.kind, 'hot');
  assert.equal(r.total, 5000);
  assert.deepEqual(r.items.map(c => c.id), [2, 1]);
  assert.equal(r.items[0].text, 'b');
  assert.deepEqual(r.items[0].reply, { name: 'z', text: 'orig' });
  assert.equal(r.items[1].reply, null);
});

test('pickComments falls back to the newest comments', () => {
  const r = pickComments({ comments: [{ commentId: 9, content: 'new', user: {} }] });
  assert.equal(r.kind, 'recent');
  assert.equal(r.title, '最新评论');
  assert.equal(r.items[0].name, '网易云用户');
  assert.deepEqual(pickComments(undefined).items, []);
});
