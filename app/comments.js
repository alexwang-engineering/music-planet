// 热评: the song's comments from NetEase, shaped for the comments panel.
// Free of the DOM so it can be unit-tested.

/** "8214" / "12.3万" / "1.2亿". */
export function shortCount(n) {
  n = Number(n) || 0;
  const t = v => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toString();
  if (n >= 1e8) return `${t(n / 1e8)}亿`;
  if (n >= 1e4) return `${t(n / 1e4)}万`;
  return String(Math.round(n));
}

/**
 * When a comment was written, the way NetEase shows it: "刚刚", "5 分钟前",
 * "3 小时前", "昨天", "12月3日" this year, "2019年5月3日" before that.
 */
export function commentTime(ms, now = Date.now()) {
  if (!ms) return '';
  const diff = now - ms;
  if (diff < 60e3) return '刚刚';
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)} 分钟前`;
  const d = new Date(ms), n = new Date(now);
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, n)) return `${Math.floor(diff / 3600e3)} 小时前`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return '昨天';
  if (d.getFullYear() === n.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function shape(c) {
  const text = String(c?.content || '').trim();
  if (!c || !text) return null;
  return {
    id: c.commentId ?? `${c.time}-${c.user?.userId}`,
    name: c.user?.nickname || '网易云用户',
    avatar: c.user?.avatarUrl || '',
    text,
    likes: Number(c.likedCount) || 0,
    liked: !!c.liked,
    // Only a real NetEase comment id can be liked (the fallback id is made up here).
    cid: c.commentId ?? null,
    uid: c.user?.userId ?? null,
    time: Number(c.time) || 0,
    reply: c.beReplied?.[0]?.content ? { name: c.beReplied[0].user?.nickname || '', text: String(c.beReplied[0].content) } : null,
    // How many replies NetEase keeps under it (its 楼层), 0 when the answer doesn't say.
    replies: Number(c.showFloorComment?.replyCount ?? c.replyCount) || 0,
  };
}

/**
 * The panel's content from a /comment/music answer: the hot comments when the
 * song has them (most liked first), otherwise the newest ones.
 */
export function pickComments(data) {
  const hot = (data?.hotComments || []).map(shape).filter(Boolean).sort((a, b) => b.likes - a.likes);
  const recent = (data?.comments || []).map(shape).filter(Boolean);
  const total = Number(data?.total) || 0;
  if (hot.length) return { kind: 'hot', title: '热门评论', items: hot, total };
  return { kind: 'recent', title: '最新评论', items: recent, total };
}

export const COMMENT_PAGE = 20;

/** The API path for a page of comments: kind 'hot' (most liked) or 'recent' (newest). */
export function commentPath(kind, id, offset = 0) {
  return kind === 'hot'
    ? `/comment/hot?id=${id}&type=0&limit=${COMMENT_PAGE}&offset=${offset}`
    : `/comment/music?id=${id}&limit=${COMMENT_PAGE}&offset=${offset}`;
}

/**
 * Both lists from the first /comment/music answer, which carries the top hot comments
 * and the first page of the newest. Each list is { items, more, seen }; `kind` is the
 * one to show first (热门 when there are any).
 */
export function commentLists(data) {
  const hot = { items: [], more: false, seen: new Set() };
  const recent = { items: [], more: false, seen: new Set() };
  addPage(hot, data, 'hot');
  addPage(recent, data, 'recent');
  // /comment/music sends no "more" for its hot comments: a full first batch means
  // /comment/hot probably has more (an empty answer there settles it).
  hot.more = hot.items.length >= 10;
  recent.more = !!data?.more;
  return { total: Number(data?.total) || 0, kind: hot.items.length ? 'hot' : 'recent', hot, recent };
}

/** Adds a page to a list, skipping comments already in it. Returns how many were new. */
export function addPage(list, data, kind) {
  const raw = kind === 'hot' ? data?.hotComments : data?.comments;
  let added = 0;
  for (const c of (raw || []).map(shape).filter(Boolean)) {
    const key = String(c.id);
    if (list.seen.has(key)) continue;
    list.seen.add(key); list.items.push(c); added++;
  }
  list.more = added > 0 && (kind === 'hot' ? !!data?.hasMore : !!data?.more);
  return added;
}

/** The API path that likes (on) or unlikes a song's comment. */
export function commentLikePath(songId, cid, on) {
  return `/comment/like?id=${encodeURIComponent(songId)}&cid=${encodeURIComponent(cid)}&t=${on ? 1 : 0}&type=0`;
}

/**
 * Sets a comment's liked state in every list that holds it (热门 and 最新 can both have
 * the same comment), keeping the count in step. Returns the comments it changed.
 */
export function setCommentLiked(lists, cid, on) {
  const changed = [];
  for (const l of lists) {
    for (const c of l?.items || []) {
      if (String(c.cid) !== String(cid) || c.liked === on) continue;
      c.liked = on;
      c.likes = Math.max(0, c.likes + (on ? 1 : -1));
      changed.push(c);
    }
  }
  return changed;
}

/** The longest comment NetEase takes. */
export const COMMENT_MAX = 140;

/**
 * The /comment path that posts a comment (or a reply to `replyTo`, a comment id) under a
 * song, or deletes one of your own (`del`). Returns null for an empty or too long text.
 */
export function commentPostPath(songId, { text = '', replyTo = null, del = null } = {}) {
  const id = encodeURIComponent(songId);
  if (del != null) return `/comment?t=0&type=0&id=${id}&commentId=${encodeURIComponent(del)}`;
  const content = String(text).trim();
  if (!content || [...content].length > COMMENT_MAX) return null;
  const c = encodeURIComponent(content);
  return replyTo != null
    ? `/comment?t=2&type=0&id=${id}&commentId=${encodeURIComponent(replyTo)}&content=${c}`
    : `/comment?t=1&type=0&id=${id}&content=${c}`;
}

/**
 * The comment just posted, shaped like the others, from NetEase's answer. Fills in what
 * the answer leaves out: your name and picture, the time, the text and what it replied to.
 * Returns { ok, comment } or { ok: false, message }.
 */
export function postedComment(body, { text, me = {}, replyTo = null, now = Date.now() } = {}) {
  const b = body?.body || body;
  if (b?.code !== 200) {
    const reason = b?.message || b?.msg || '';
    return { ok: false, message: reason ? `没能发布：${reason}` : '没能发布评论，稍后再试' };
  }
  const raw = b.comment || {};
  const c = shape({
    commentId: raw.commentId, content: raw.content || text, time: raw.time || now, likedCount: 0,
    user: { nickname: raw.user?.nickname || me.nickname, avatarUrl: raw.user?.avatarUrl || me.avatarUrl, userId: raw.user?.userId ?? me.userId },
  });
  if (!c) return { ok: false, message: '没能发布评论，稍后再试' };
  if (replyTo) c.reply = { name: replyTo.name, text: replyTo.text };
  return { ok: true, comment: c };
}

/** Takes a comment out of every list that holds it. Returns how many lists had it. */
export function removeComment(lists, cid) {
  let n = 0;
  for (const l of lists) {
    const i = (l?.items || []).findIndex(c => String(c.cid) === String(cid));
    if (i < 0) continue;
    l.items.splice(i, 1);
    l.seen?.delete(String(cid));
    n++;
  }
  return n;
}

/** Replies to one comment are fetched this many at a time. */
export const FLOOR_PAGE = 20;

/**
 * The API path for a page of replies to comment `parentId` under a song. `time` is the
 * cursor NetEase hands back with each page (-1 for the first).
 */
export function floorPath(songId, parentId, time = -1) {
  return `/comment/floor?parentCommentId=${encodeURIComponent(parentId)}&id=${encodeURIComponent(songId)}&type=0&limit=${FLOOR_PAGE}&time=${encodeURIComponent(time)}`;
}

/** An empty list of replies to `parentId`, filled by addFloorPage. */
export function newFloor(parentId) {
  return { parent: String(parentId), items: [], seen: new Set(), more: false, time: -1, total: 0, loaded: false };
}

/**
 * Adds a /comment/floor answer to a list of replies, skipping ones already in it. A reply
 * aimed at the comment the replies are under loses its quote (it would only repeat that
 * comment); a reply to another reply keeps it. Returns how many were new.
 */
export function addFloorPage(floor, body) {
  const d = body?.data || body || {};
  let added = 0, last = null;
  for (const raw of d.comments || []) {
    const c = shape(raw);
    if (!c) continue;
    last = c;
    const to = raw.beReplied?.[0];
    if (to && (to.beRepliedCommentId == null || String(to.beRepliedCommentId) === floor.parent)) c.reply = null;
    c.floorOf = floor.parent;
    const key = String(c.id);
    if (floor.seen.has(key)) continue;
    floor.seen.add(key); floor.items.push(c); added++;
  }
  floor.loaded = true;
  floor.total = Number(d.totalCount) || Math.max(floor.total, floor.items.length);
  const cursor = d.time ?? last?.time;
  if (cursor != null && cursor !== -1) floor.time = cursor;
  floor.more = added > 0 && !!d.hasMore;
  return added;
}

/** The label of the button that shows or hides a comment's replies. */
export function floorLabel(count, open) {
  if (open) return '收起回复';
  return count > 0 ? `${shortCount(count)} 条回复` : '查看回复';
}
