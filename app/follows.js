// 收藏专辑 and 关注歌手: the same follow pill as 收藏歌单, on album and artist pages,
// kept in step with the account (/album/sublist, /artist/sublist).

/** 'album' | 'artist' and the NetEase id for a browser page id like 'album-123', else null. */
export function followTarget(pageId) {
  const m = /^(album|artist|dj)-(\d+)$/.exec(String(pageId ?? ''));
  return m ? { kind: m[1], id: Number(m[2]) } : null;
}

/** Ids from /album/sublist or /artist/sublist ({ data: [{ id, … }], hasMore, count }). */
export function sublistIds(body) {
  return new Set((body?.data || []).map(x => Number(x?.id)).filter(n => n > 0));
}

/** Pages through a sublist until hasMore is false (or a page fails after the first): the entries, each id once. */
export async function fetchSublistItems(fetchPage, { pageSize = 100, maxPages = 20, key = 'data' } = {}) {
  const seen = new Set(), items = [];
  for (let i = 0; i < maxPages; i++) {
    let body;
    try { body = await fetchPage(i * pageSize, pageSize); }
    catch (e) { if (i === 0) throw e; break; }
    if (body?.code != null && body.code !== 200) { if (i === 0) throw new Error(body.message || `code ${body.code}`); break; }
    const page = (body?.[key] || []).filter(x => Number(x?.id) > 0);
    for (const x of page) { const id = Number(x.id); if (!seen.has(id)) { seen.add(id); items.push(x); } }
    if (!body?.hasMore || !page.length) break;
  }
  return items;
}

/** The ids only, as a Set (what the follow pills need). */
export async function fetchSublist(fetchPage, opts) {
  return new Set((await fetchSublistItems(fetchPage, opts)).map(x => Number(x.id)));
}

/**
 * Sublist entries as tiles for 收藏的专辑 / 关注的歌手: { id, name, pic, sub, label }.
 * An album's line under its name is its artists and song count; an artist's, the albums.
 */
export function shapeFollowed(kind, items) {
  return (items || []).filter(x => Number(x?.id) > 0 && x.name).map(x => {
    const id = Number(x.id);
    const pic = x.picUrl || x.img1v1Url || x.blurPicUrl || '';
    let sub = '';
    if (kind === 'album') {
      const who = (x.artists || (x.artist ? [x.artist] : [])).map(a => a?.name).filter(Boolean).join(' / ');
      sub = [who, x.size ? `${x.size} 首` : ''].filter(Boolean).join(' · ');
    } else if (kind === 'dj') {
      sub = [x.dj?.nickname, x.programCount ? `${x.programCount} 期` : ''].filter(Boolean).join(' · ');
    } else if (x.albumSize) sub = `${x.albumSize} 张专辑`;
    return { id, name: String(x.name), pic, sub, label: sub ? `${x.name}，${sub}` : String(x.name), ...(kind === 'dj' ? { count: Number(x.programCount) || 0 } : {}) };
  });
}

/** The library row's second line: '3 张' / '12 位', or '' while the count is unknown. */
export function followedCount(kind, n) {
  if (!Number.isFinite(n)) return '';
  return `${n} ${kind === 'album' ? '张' : kind === 'dj' ? '个' : '位'}`;
}

const WORDS = {
  album: { on: '收藏', off: '取消收藏', done: '已收藏', what: '专辑' },
  artist: { on: '关注', off: '取消关注', done: '已关注', what: '歌手' },
  dj: { on: '订阅', off: '取消订阅', done: '已订阅', what: '播客' },
};
/** The NetEase route that follows or lets go: /dj/sub takes rid, the others id. */
export function followPath(kind, id, on) {
  return kind === 'dj' ? `/dj/sub?rid=${id}&t=${on ? 1 : 0}` : `/${kind}/sub?t=${on ? 1 : 0}&id=${id}`;
}
/** The route listing what the account follows, and the key its entries come under. */
export function sublistRoute(kind) {
  return kind === 'dj' ? { path: '/dj/sublist', key: 'djRadios' } : { path: `/${kind}/sublist`, key: 'data' };
}

/**
 * A podcast's episodes (/dj/program) as songs: the episode's audio is its mainSong,
 * the host stands in for the artist and the podcast for the album.
 */
/** When an episode came out, short: 今天, 昨天, 12月1日, or 2025年3月2日 (local time). */
export function episodeDate(ms, now = Date.now()) {
  if (!(ms > 0)) return '';
  const d = new Date(ms), n = new Date(now);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 864e5);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return d.getFullYear() === n.getFullYear() ? md : `${d.getFullYear()}年${md}`;
}

export function programSongs(body, radio = {}, now = Date.now()) {
  return (body?.programs || []).filter(p => p?.mainSong?.id).map(p => ({
    id: p.mainSong.id,
    dj: true,   // a podcast episode: its own playback speed
    name: p.name || p.mainSong.name || '',
    dt: p.mainSong.duration || p.duration || 0,
    fee: 0,
    ar: [{ id: undefined, name: p.dj?.nickname || radio.host || p.radio?.name || '' }],
    al: { id: undefined, name: p.radio?.name || radio.name || '', picUrl: p.coverUrl || p.radio?.picUrl || radio.pic || '' },
    // The date shows before the host in the row (the slot 每日推荐 uses for its reason).
    ...(episodeDate(p.createTime, now) ? { reason: episodeDate(p.createTime, now) } : {}),
    // Shown in the lyric panel, which an episode has nothing else for.
    ...(String(p.description || '').trim() ? { desc: String(p.description).trim().slice(0, 3000) } : {}),
  }));
}
/** The pill's text, spoken name and tooltip. */
export function followLabels(kind, on) {
  const w = WORDS[kind] || WORDS.album;
  return on
    ? { text: w.done, label: `${w.done}，点按${w.off}`, title: w.off }
    : { text: w.on, label: `${w.on}这个${w.what}`, title: kind === 'artist' ? '关注后在网易云里也能看到这位歌手的新歌' : kind === 'dj' ? '订阅后新的一期会在网易云里提醒你' : '收藏到我的网易云账号' };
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
