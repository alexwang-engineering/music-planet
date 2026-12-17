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

test('commentLists splits the first answer; addPage pages on without repeats', async () => {
  const { commentLists, addPage, commentPath } = await import('../app/comments.js');
  const c = (id, likes = 0) => ({ commentId: id, content: 'c' + id, likedCount: likes, time: 1, user: { nickname: 'u' } });
  const first = { total: 99, more: true, hotComments: Array.from({ length: 15 }, (_, i) => c(i + 1, 100 - i)), comments: [c(100), c(101), { content: '' }] };
  const s = commentLists(first);
  assert.equal(s.kind, 'hot');
  assert.equal(s.total, 99);
  assert.equal(s.hot.items.length, 15);
  assert.equal(s.hot.more, true, 'a full batch of hot comments: ask /comment/hot for more');
  assert.deepEqual(s.recent.items.map(x => x.id), [100, 101]);
  assert.equal(s.recent.more, true);
  // The next hot page repeats two it already has.
  assert.equal(addPage(s.hot, { hasMore: true, hotComments: [c(14), c(15), c(16), c(17)] }, 'hot'), 2);
  assert.equal(s.hot.items.length, 17);
  assert.equal(s.hot.more, true);
  // A page with nothing new ends the list even if the server says there is more.
  assert.equal(addPage(s.hot, { hasMore: true, hotComments: [c(16)] }, 'hot'), 0);
  assert.equal(s.hot.more, false);
  assert.equal(addPage(s.recent, { more: false, comments: [c(102)] }, 'recent'), 1);
  assert.equal(s.recent.more, false);
  // No hot comments: start on 最新.
  assert.equal(commentLists({ comments: [c(1)] }).kind, 'recent');
  assert.equal(commentLists({}).hot.more, false);
  assert.equal(commentPath('hot', 7, 20), '/comment/hot?id=7&type=0&limit=20&offset=20');
  assert.equal(commentPath('recent', 7, 0), '/comment/music?id=7&limit=20&offset=0');
});

test('comments carry their liked state and a likeable id', async () => {
  const { commentLists } = await import('../app/comments.js');
  const d = commentLists({ hotComments: [{ commentId: 7, content: 'a', likedCount: 3, liked: true, user: {} }], comments: [{ content: 'b', time: 5, user: { userId: 1 } }] });
  assert.equal(d.hot.items[0].liked, true);
  assert.equal(d.hot.items[0].cid, 7);
  assert.equal(d.recent.items[0].liked, false);
  assert.equal(d.recent.items[0].cid, null);
});

test('setCommentLiked updates the comment in both lists and keeps the count in step', async () => {
  const { setCommentLiked, commentLikePath } = await import('../app/comments.js');
  const hot = { items: [{ cid: 7, liked: false, likes: 10 }] };
  const recent = { items: [{ cid: 7, liked: false, likes: 10 }, { cid: 8, liked: false, likes: 0 }] };
  assert.equal(setCommentLiked([hot, recent], 7, true).length, 2);
  assert.deepEqual([hot.items[0].likes, recent.items[0].likes, hot.items[0].liked], [11, 11, true]);
  assert.equal(setCommentLiked([hot, recent], 7, true).length, 0, 'already liked: no change');
  setCommentLiked([hot, recent], '7', false);
  assert.equal(hot.items[0].likes, 10);
  setCommentLiked([recent], 8, false);
  assert.equal(recent.items[1].likes, 0, 'never below zero');
  assert.equal(commentLikePath(186016, 7, true), '/comment/like?id=186016&cid=7&t=1&type=0');
  assert.equal(commentLikePath(186016, 7, false), '/comment/like?id=186016&cid=7&t=0&type=0');
});

test('commentPostPath builds add, reply and delete requests', async () => {
  const { commentPostPath, COMMENT_MAX } = await import('../app/comments.js');
  assert.equal(commentPostPath(5, { text: '  好听 & 喜欢 ' }), '/comment?t=1&type=0&id=5&content=%E5%A5%BD%E5%90%AC%20%26%20%E5%96%9C%E6%AC%A2');
  assert.equal(commentPostPath(5, { text: 'hi', replyTo: 9 }), '/comment?t=2&type=0&id=5&commentId=9&content=hi');
  assert.equal(commentPostPath(5, { del: 9 }), '/comment?t=0&type=0&id=5&commentId=9');
  assert.equal(commentPostPath(5, { text: '   ' }), null);
  assert.equal(commentPostPath(5, { text: '好'.repeat(COMMENT_MAX) })?.startsWith('/comment?t=1'), true);
  assert.equal(commentPostPath(5, { text: '好'.repeat(COMMENT_MAX + 1) }), null);
});

test('postedComment fills in what the answer leaves out; removeComment drops it everywhere', async () => {
  const { postedComment, removeComment } = await import('../app/comments.js');
  const me = { nickname: '我', avatarUrl: 'a.jpg', userId: 42 };
  const r = postedComment({ code: 200, comment: { commentId: 77 } }, { text: '真好听', me, now: 1000, replyTo: { name: '听众1', text: '原评论' } });
  assert.equal(r.ok, true);
  assert.deepEqual([r.comment.cid, r.comment.text, r.comment.name, r.comment.uid, r.comment.time, r.comment.likes], [77, '真好听', '我', 42, 1000, 0]);
  assert.deepEqual(r.comment.reply, { name: '听众1', text: '原评论' });
  assert.deepEqual(postedComment({ code: 250, message: '内容含有敏感词' }, { text: 'x', me }), { ok: false, message: '没能发布：内容含有敏感词' });
  assert.equal(postedComment(undefined, { text: 'x', me }).ok, false);
  const hot = { items: [{ cid: 1 }, { cid: 77 }], seen: new Set(['1', '77']) };
  const recent = { items: [{ cid: 77 }], seen: new Set(['77']) };
  assert.equal(removeComment([hot, recent], '77'), 2);
  assert.deepEqual(hot.items, [{ cid: 1 }]);
  assert.equal(recent.seen.has('77'), false);
});

import { floorPath, newFloor, addFloorPage, floorLabel, commentLists } from '../app/comments.js';

test('a comment carries how many replies it has', () => {
  const s = commentLists({ hotComments: [{ commentId: 1, content: 'a', showFloorComment: { replyCount: 12 } }], comments: [{ commentId: 2, content: 'b' }] });
  assert.equal(s.hot.items[0].replies, 12);
  assert.equal(s.recent.items[0].replies, 0);
});

test('floorPath asks for one comment’s replies after a cursor', () => {
  assert.equal(floorPath(33, 7), '/comment/floor?parentCommentId=7&id=33&type=0&limit=20&time=-1');
  assert.equal(floorPath(33, 7, 1700000000000), '/comment/floor?parentCommentId=7&id=33&type=0&limit=20&time=1700000000000');
});

test('addFloorPage adds replies once, keeps the cursor and drops quotes of the parent', () => {
  const f = newFloor(7);
  const page = {
    code: 200,
    data: {
      totalCount: 3, hasMore: true, time: 500,
      comments: [
        { commentId: 71, content: '同感', time: 900, beReplied: [{ beRepliedCommentId: 7, content: '原评论', user: { nickname: '楼主' } }] },
        { commentId: 72, content: '你说得对', time: 800, beReplied: [{ beRepliedCommentId: 71, content: '同感', user: { nickname: '听众' } }] },
      ],
    },
  };
  assert.equal(addFloorPage(f, page), 2);
  assert.deepEqual(f.items.map(c => [c.cid, c.reply, c.floorOf]), [[71, null, '7'], [72, { name: '听众', text: '同感' }, '7']]);
  assert.equal(f.time, 500);
  assert.equal(f.total, 3);
  assert.equal(f.more, true);
  // The same page again adds nothing and stops asking.
  assert.equal(addFloorPage(f, page), 0);
  assert.equal(f.more, false);
});

test('addFloorPage falls back to the last reply’s time and an empty answer', () => {
  const f = newFloor(9);
  addFloorPage(f, { data: { comments: [{ commentId: 1, content: 'x', time: 42 }], hasMore: false } });
  assert.equal(f.time, 42);
  assert.equal(f.total, 1);
  const g = newFloor(9);
  assert.equal(addFloorPage(g, { code: 200 }), 0);
  assert.deepEqual([g.loaded, g.more, g.items.length], [true, false, 0]);
});

test('floorLabel', () => {
  assert.equal(floorLabel(12, false), '12 条回复');
  assert.equal(floorLabel(23456, false), '2.3万 条回复');
  assert.equal(floorLabel(0, false), '查看回复');
  assert.equal(floorLabel(12, true), '收起回复');
});
