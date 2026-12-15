// 收藏专辑 and 关注歌手: the same follow pill as 收藏歌单, on album and artist pages,
// kept in step with the account (/album/sublist, /artist/sublist).

/** 'album' | 'artist' and the NetEase id for a browser page id like 'album-123', else null. */
export function followTarget(pageId) {
  const m = /^(album|artist)-(\d+)$/.exec(String(pageId ?? ''));
  return m ? { kind: m[1], id: Number(m[2]) } : null;
}

/** Ids from /album/sublist or /artist/sublist ({ data: [{ id, … }], hasMore, count }). */
export function sublistIds(body) {
  return new Set((body?.data || []).map(x => Number(x?.id)).filter(n => n > 0));
}

/** Pages through a sublist until hasMore is false (or a page fails after the first). */
export async function fetchSublist(fetchPage, { pageSize = 100, maxPages = 20 } = {}) {
  const ids = new Set();
  for (let i = 0; i < maxPages; i++) {
    let body;
    try { body = await fetchPage(i * pageSize, pageSize); }
    catch (e) { if (i === 0) throw e; break; }
    if (body?.code != null && body.code !== 200) { if (i === 0) throw new Error(body.message || `code ${body.code}`); break; }
    const page = sublistIds(body);
    for (const id of page) ids.add(id);
    if (!body?.hasMore || !page.size) break;
  }
  return ids;
}

const WORDS = {
  album: { on: '收藏', off: '取消收藏', done: '已收藏', what: '专辑' },
  artist: { on: '关注', off: '取消关注', done: '已关注', what: '歌手' },
};
/** The pill's text, spoken name and tooltip. */
export function followLabels(kind, on) {
  const w = WORDS[kind] || WORDS.album;
  return on
    ? { text: w.done, label: `${w.done}，点按${w.off}`, title: w.off }
    : { text: w.on, label: `${w.on}这个${w.what}`, title: kind === 'artist' ? '关注后在网易云里也能看到这位歌手的新歌' : '收藏到我的网易云账号' };
}

/** NetEase's answer to /album/sub or /artist/sub → { ok, message }. */
export function followResult(body, { kind, on, name }) {
  const w = WORDS[kind] || WORDS.album;
  const b = body?.body ?? body;
  const who = name ? `「${name}」` : `这个${w.what}`;
  if (b?.code === 200) return { ok: true, message: on ? `${w.done}${who}` : `已${w.off}${who}` };
  const reason = b?.message || b?.msg || '';
  const act = on ? w.on : w.off;
  return { ok: false, message: reason ? `没能${act}：${reason}` : `没能${act}${w.what}` };
}
