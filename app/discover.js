// 为你推荐: the logic behind the recommendations tab (每日推荐, 私人 FM, 推荐歌单)
// and the red-heart sync, kept free of the DOM so it can be unit-tested.

/**
 * One song shape for every NetEase endpoint. /personal_fm still answers in the
 * old format (artists / album / duration); everything else uses ar / al / dt.
 */
export function normaliseSong(s) {
  if (!s || s.id == null) return null;
  const ar = s.ar || s.artists || [];
  const al = s.al || s.album || {};
  return {
    id: s.id, name: s.name || '', dt: s.dt || s.duration || 0, fee: s.fee ?? 0,
    ar: ar.map(a => ({ id: a.id, name: a.name || '' })),
    al: { id: al.id, name: al.name || '', picUrl: al.picUrl || '' },
  };
}

/**
 * 私人 FM moods, as NetEase's app offers them. 推荐 is the classic /personal_fm;
 * the others ask /personal/fm/mode (the same radio, steered).
 */
export const FM_MODES = [
  { id: 'default', label: '推荐', note: '按你的口味一直播下去' },
  { id: 'familiar', label: '熟悉', note: '多放你喜欢过的歌', mode: 'FAMILIAR' },
  { id: 'explore', label: '探索', note: '多放你没听过的新歌', mode: 'EXPLORE' },
  { id: 'exercise', label: '运动', note: '适合运动的节奏', mode: 'SCENE_RCMD', sub: 'EXERCISE' },
  { id: 'focus', label: '专注', note: '适合专注时听', mode: 'SCENE_RCMD', sub: 'FOCUS' },
  { id: 'night', label: '深夜', note: '适合夜里听', mode: 'SCENE_RCMD', sub: 'NIGHT_EMO' },
];

/** The mode for a saved id (unknown ids fall back to 推荐). */
export function fmMode(id) {
  return FM_MODES.find(m => m.id === id) || FM_MODES[0];
}

/** The API path for the next few FM songs in a mode. */
export function fmPath(id, now = Date.now()) {
  const m = fmMode(id);
  if (!m.mode) return `/personal_fm?timestamp=${now}`;
  return `/personal/fm/mode?mode=${m.mode}${m.sub ? `&submode=${m.sub}` : ''}&limit=3&timestamp=${now}`;
}

/**
 * Songs to append to the FM queue: new ones only (FM sometimes repeats a song it
 * sent a minute ago), in the order NetEase gave them.
 */
export function freshFmSongs(queue, incoming) {
  const seen = new Set(queue.map(s => String(s.id)));
  const out = [];
  for (const raw of incoming || []) {
    const s = normaliseSong(raw);
    if (!s || seen.has(String(s.id))) continue;
    seen.add(String(s.id));
    out.push(s);
  }
  return out;
}

/** FM keeps a couple of songs ahead so "next" is never a wait. */
export function fmNeedsMore(queueLength, currentIndex, ahead = 2) {
  return queueLength - 1 - currentIndex < ahead;
}

/** Daily songs, each with NetEase's reason when it gave one ("根据你喜欢的单曲推荐"). */
export function dailySongs(data) {
  const d = data?.data || data || {};
  const reasons = new Map((d.recommendReasons || []).map(r => [String(r.songId), r.reason]));
  return (d.dailySongs || []).map(raw => {
    const s = normaliseSong(raw);
    if (!s) return null;
    const reason = raw.reason || reasons.get(String(s.id));
    if (reason) s.reason = reason;
    return s;
  }).filter(Boolean);
}

/** 新歌速递 (/top/song): NetEase's newest releases, in its order, each once. Old-format songs. */
export function newSongs(data) {
  const seen = new Set();
  return (Array.isArray(data?.data) ? data.data : []).map(normaliseSong)
    .filter(s => s && !seen.has(String(s.id)) && seen.add(String(s.id))).slice(0, 100);
}

/**
 * NetEase's answer to 每日推荐 不感兴趣 (/recommend/songs/dislike): it drops the song and
 * sends one to take its place. Returns { ok, song } (song may be null) or { ok: false, message }.
 */
export function dailyDislikeResult(body) {
  const b = body?.body || body;
  if (b?.code === 200) return { ok: true, song: normaliseSong(b.data) };
  const reason = b?.message || b?.msg || '';
  return { ok: false, message: reason ? `没能换掉这首：${reason}` : '没能换掉这首，稍后再试' };
}

/** "8,214" / "12.3万" / "1.2亿" as NetEase writes play counts. */
export function formatPlayCount(n) {
  n = Number(n) || 0;
  if (n >= 1e8) return `${trim(n / 1e8)}亿`;
  if (n >= 1e4) return `${trim(n / 1e4)}万`;
  return String(Math.round(n));
}
const trim = v => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toString();

/** The daily list changes once a day; this is the cache stamp for "today". */
export function dayStamp(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** What the calendar tile shows: { day: '14', week: '周日' }. */
export function calendarTile(date = new Date()) {
  return { day: String(date.getDate()), week: WEEK[date.getDay()] };
}

/**
 * Bring the local heart list in line with the account's red-heart list.
 * Songs liked on another device are added; a song that came from the account
 * (or was synced to it) and is no longer liked there is removed. Hearts given
 * while logged out never reached the account, so they are kept.
 */
export function mergeLikes(favMap, ids) {
  const remote = new Set((ids || []).map(String));
  const out = {};
  for (const [id, v] of Object.entries(favMap || {})) {
    if (v?.remote && !remote.has(String(id))) continue;
    out[id] = remote.has(String(id)) ? { ...v, remote: true } : v;
  }
  for (const id of remote) if (!out[id]) out[id] = { id: Number(id), remote: true };
  return out;
}

/**
 * 心动模式 (/playmode/intelligence/list): starting from one liked song, NetEase mixes
 * your liked songs with similar ones. The queue is the seed first, then the answer in
 * order without repeats. Items that come without song details are listed in
 * `missing` (ids) so the caller can fetch them; `recommended` marks the new finds.
 */
export function heartbeatQueue(data, seed) {
  const songs = [];
  const missing = [];
  const seen = new Set();
  const s0 = normaliseSong(seed);
  if (s0) { songs.push(s0); seen.add(String(s0.id)); }
  for (const item of data?.data || []) {
    const id = item?.id ?? item?.songInfo?.id;
    if (id == null || seen.has(String(id))) continue;
    seen.add(String(id));
    const s = normaliseSong(item.songInfo);
    if (s) { if (item.recommended) s.reason = '心动推荐'; songs.push(s); }
    else missing.push(id);
  }
  return { songs, missing };
}

/**
 * 听歌排行 (/user/record): your most played songs, most played first. type 1 is the
 * last week (weekData), type 0 all time (allData). NetEase gives a play count for all
 * time only; it becomes the line under the song ("听了 23 次").
 */
export function recordSongs(data, week) {
  const list = (week ? data?.weekData : data?.allData) || [];
  const seen = new Set();
  return list.map(item => {
    const s = normaliseSong(item?.song);
    if (!s || seen.has(String(s.id))) return null;
    seen.add(String(s.id));
    if (item.playCount > 0) s.reason = `听了 ${item.playCount} 次`;
    return s;
  }).filter(Boolean);
}

/**
 * /toplist/detail → the official charts that come with a preview of their top
 * songs (飙升榜, 新歌榜, 热歌榜, 原创榜…), as
 * [{ id, name, cover, update, top: [{ name, artist }] }], at most `limit`.
 */
export function shapeToplists(data, limit = 4) {
  return (Array.isArray(data?.list) ? data.list : [])
    .filter(c => c && c.id != null && typeof c.name === 'string' && Array.isArray(c.tracks) && c.tracks.length)
    .slice(0, limit)
    .map(c => ({
      id: c.id,
      name: c.name,
      cover: typeof c.coverImgUrl === 'string' ? c.coverImgUrl : '',
      update: typeof c.updateFrequency === 'string' ? c.updateFrequency : '',
      top: c.tracks.slice(0, 3).map(t => ({ name: String(t?.first ?? ''), artist: String(t?.second ?? '') })).filter(t => t.name),
    }));
}

/**
 * The charts 排行榜 does not show as rows (说唱榜, 电音榜, ACG 榜, 欧美榜 …): everything else
 * in /toplist/detail, each once, shaped like a playlist tile (they open as playlists).
 */
export function moreToplists(data, shown = [], max = 100) {
  const seen = new Set((Array.isArray(shown) ? shown : []).map(c => String(c?.id)));
  const out = [];
  for (const c of Array.isArray(data?.list) ? data.list : []) {
    if (!c || c.id == null || typeof c.name !== 'string' || !c.name.trim() || seen.has(String(c.id))) continue;
    seen.add(String(c.id));
    const update = typeof c.updateFrequency === 'string' ? c.updateFrequency : '';
    out.push({
      id: c.id,
      name: c.name.trim(),
      picUrl: typeof c.coverImgUrl === 'string' ? c.coverImgUrl : '',
      playcount: Number(c.playCount) || 0,
      copywriter: update ? `${c.name.trim()} · ${update}` : '',
      chart: true,
      raw: { description: typeof c.description === 'string' ? c.description : '', playCount: Number(c.playCount) || 0 },
    });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Likes made while NetEase could not be reached wait in `pending` ({ id: true|false })
 * until they are sent. Until then they win over the account's list, so a heart taken
 * off offline does not come back on the next sync (and one added stays).
 */
export function applyPendingLikes(favMap, pending) {
  const out = { ...(favMap || {}) };
  for (const [id, like] of Object.entries(pending || {})) {
    if (like) out[id] = out[id] ? { ...out[id], remote: false } : { id: Number(id), remote: false };
    else delete out[id];
  }
  return out;
}

/**
 * 我的云盘: the songs the listener uploaded to NetEase (/user/cloud). Each item has
 * simpleSong (NetEase's match, if it found one) plus the upload's own songName,
 * artist, album and fileName, which stand in for the parts a match lacks.
 */
export function cloudSongs(data) {
  const seen = new Set();
  return (data?.data || []).map(item => {
    const raw = item?.simpleSong || {};
    const id = raw.id ?? item?.songId;
    if (id == null || seen.has(String(id))) return null;
    seen.add(String(id));
    const s = normaliseSong({ ...raw, id });
    s.name = s.name || item.songName || String(item.fileName || '').replace(/\.[a-z0-9]{2,5}$/i, '') || '未知歌曲';
    if (!s.ar.some(a => a.name)) s.ar = item.artist ? [{ id: 0, name: item.artist }] : [];
    if (!s.al.name && item.album) s.al = { ...s.al, name: item.album };
    return s;
  }).filter(Boolean);
}

/** Every page of the cloud drive, following hasMore (capped, so a huge drive can't loop forever). */
export async function fetchAllCloud(fetchPage, { pageSize = 200, maxPages = 25 } = {}) {
  const songs = [], seen = new Set();
  let count = null;
  for (let page = 0; page < maxPages; page++) {
    const data = await fetchPage(page * pageSize, pageSize);
    if (typeof data?.count === 'number') count = data.count;
    for (const s of cloudSongs(data)) if (!seen.has(String(s.id))) { seen.add(String(s.id)); songs.push(s); }
    if (!data?.hasMore || !(data?.data || []).length) break;
  }
  return { songs, count: count ?? songs.length };
}

/** 歌单广场 categories from /playlist/hot: 全部 first, then NetEase's hot tags (at most `max`). */
export function squareCats(data, max = 10) {
  const names = (data?.tags || []).map(t => String(t?.name || t?.playlistTag?.name || '').trim()).filter(Boolean);
  return ['全部', ...[...new Set(names)].filter(n => n !== '全部').slice(0, max)];
}

/** The /top/playlist path for a page of a category's popular playlists. */
export function squarePath(cat, offset = 0, limit = 6) {
  return `/top/playlist?cat=${encodeURIComponent(cat || '全部')}&order=hot&limit=${limit}&offset=${offset}`;
}

/**
 * Adds a /top/playlist page to a category's list ({ items, more }), skipping playlists
 * already in it (NetEase's pages can overlap while counts change). Returns how many were new.
 */
export function addSquarePage(list, data) {
  const seen = new Set(list.items.map(p => String(p.id)));
  let added = 0;
  for (const p of data?.playlists || []) {
    if (!p || p.id == null || !p.name || seen.has(String(p.id))) continue;
    seen.add(String(p.id));
    list.items.push({
      id: p.id, name: p.name, picUrl: p.coverImgUrl || p.picUrl || '',
      trackCount: p.trackCount || 0, playcount: p.playCount || 0, by: p.creator?.nickname || '',
      // What the playlist page's intro (creator, plays, tags, description) can show.
      raw: { coverImgUrl: p.coverImgUrl || '', trackCount: p.trackCount || 0, playCount: p.playCount || 0, creator: p.creator ? { nickname: p.creator.nickname || '', userId: p.creator.userId } : undefined, tags: p.tags || [], description: p.description || '' },
    });
    added++;
  }
  list.more = added > 0 && !!data?.more;
  return added;
}
