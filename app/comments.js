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
    time: Number(c.time) || 0,
    reply: c.beReplied?.[0]?.content ? { name: c.beReplied[0].user?.nickname || '', text: String(c.beReplied[0].content) } : null,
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
