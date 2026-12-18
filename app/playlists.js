// Playlist helpers: searching, sorting, summarising and caching a playlist's songs.
// All pure (the store takes its storage as an argument), so they are unit-tested.

/** The fields the player and the list need; keeps a cached 700-song playlist around 100 KB. */
/**
 * NetEase has no rights to play this song in the listener's region (a grey row in
 * NetEase's own app): it says so with noCopyrightRcmd on the song, or with a negative
 * `st` in the song's privilege. VIP-only songs are not "off": an account may play them.
 */
export function isOffShelf(s) {
  if (!s) return false;
  if (s.off === true) return true;
  if (s.noCopyrightRcmd) return true;
  const st = s.privilege?.st;
  return typeof st === 'number' && st < 0;
}

/** /playlist/track/all sends privileges in a separate list; put each on its song (by id). */
export function withPrivileges(songs, privileges) {
  const byId = new Map((privileges || []).filter(p => p && p.id != null).map(p => [String(p.id), p]));
  return (songs || []).map(s => (s && !s.privilege && byId.has(String(s.id)) ? { ...s, privilege: byId.get(String(s.id)) } : s));
}

export function slimSong(s) {
  return {
    ...(isOffShelf(s) ? { off: true } : {}),
    // A song NetEase sends without a name still gets a row that can be read and found.
    id: s.id, name: s.name || '未知歌曲', dt: s.dt || 0, fee: s.fee ?? 0,
    ar: (Array.isArray(s.ar) ? s.ar : []).filter(a => a && a.name).map(a => ({ id: a.id, name: a.name })),
    al: { id: s.al?.id, name: s.al?.name || '', picUrl: s.al?.picUrl || '' },
    ...(s.reason ? { reason: s.reason } : {}),   // 每日推荐 says why it picked a song
    ...(s.no > 0 ? { no: s.no, cd: s.cd || '' } : {}),   // track number: an album played in order joins gaplessly
  };
}

/**
 * A list from NetEase as songs for the app. An entry that is not a song (a hole in the
 * list, or one with no id: NetEase sends these now and then for removed tracks) is left
 * out, so one bad entry cannot stop a whole playlist from opening.
 */
export function slimSongs(list) {
  return (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object' && s.id != null).map(slimSong);
}

const norm = t => String(t || '').toLowerCase().normalize('NFKC');
const haystack = s => norm(`${s.name} ${(s.ar || []).map(a => a.name).join(' ')} ${s.al?.name || ''}`);

/**
 * Songs matching a query. Every word must appear somewhere in the title, an
 * artist or the album ("dua lev" finds Levitating by Dua Lipa). Order is kept.
 */
export function filterSongs(songs, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return songs;
  return songs.filter(s => { const h = haystack(s); return words.every(w => h.includes(w)); });
}

export const SORTS = [
  { id: 'default', label: '默认顺序' },
  { id: 'reverse', label: '倒序' },
  { id: 'name', label: '按歌名' },
  { id: 'artist', label: '按歌手' },
  { id: 'album', label: '按专辑' },
  { id: 'duration', label: '按时长' },
];

/** A sorted copy; 'default' returns the list as the playlist has it. */
export function sortSongs(songs, mode) {
  const cmp = (a, b) => String(a).localeCompare(String(b), 'zh-Hans-CN', { sensitivity: 'base', numeric: true });
  const artist = s => (s.ar || []).map(a => a.name).join(' ');
  switch (mode) {
    case 'reverse': return songs.slice().reverse();
    case 'name': return songs.slice().sort((a, b) => cmp(a.name, b.name));
    case 'artist': return songs.slice().sort((a, b) => cmp(artist(a), artist(b)) || cmp(a.name, b.name));
    case 'duration': return songs.slice().sort((a, b) => (a.dt || 0) - (b.dt || 0));
    // An album's songs together and in track order; songs with no album last.
    case 'album': return songs.slice().sort((a, b) => (!a.al?.name - !b.al?.name) || cmp(a.al?.name || '', b.al?.name || '')
      || cmp(a.cd || '', b.cd || '') || (a.no || 0) - (b.no || 0) || cmp(a.name, b.name));
    default: return songs;
  }
}

/** "681 首 · 约 42 小时" / "12 首 · 48 分钟". */
export function summarise(songs) {
  const ms = songs.reduce((t, s) => t + (s.dt || 0), 0);
  const mins = Math.round(ms / 60000);
  let len = '';
  if (mins >= 600) len = `约 ${Math.round(mins / 60)} 小时`;
  else if (mins >= 60) len = `${Math.floor(mins / 60)} 小时 ${mins % 60} 分`;
  else if (mins > 0) len = `${mins} 分钟`;
  return `${songs.length} 首` + (len ? ` · ${len}` : '');
}

/** Changes whenever the playlist's contents do (the server bumps trackUpdateTime). */
export function playlistStamp(pl) { return `${pl?.trackUpdateTime || 0}:${pl?.trackCount ?? 0}`; }

/** A shuffled copy (Fisher–Yates); rnd is injectable for tests. */
export function shuffled(list, rnd = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Remembers the songs of the playlists opened most recently, so reopening one
 * is instant and works on a slow connection. Keeps `max` playlists; the least
 * recently used one is dropped first, also when storage is full.
 */
export class PlaylistStore {
  constructor(storage, { max = 6, prefix = 'mp_pl_' } = {}) { this.s = storage; this.max = max; this.prefix = prefix; }
  _index() { try { return JSON.parse(this.s.getItem(this.prefix + 'index') || '[]'); } catch { return []; } }
  _saveIndex(ix) { try { this.s.setItem(this.prefix + 'index', JSON.stringify(ix)); } catch { /* full: the entries are still readable */ } }
  /** { stamp, songs, savedAt } or null. */
  get(id) {
    try {
      const rec = JSON.parse(this.s.getItem(this.prefix + id) || 'null');
      if (!rec || !Array.isArray(rec.songs)) return null;
      this._saveIndex([String(id), ...this._index().filter(x => x !== String(id))]);   // most recent first
      return rec;
    } catch { return null; }
  }
  /** Forgets one playlist (it was deleted). */
  remove(id) {
    const key = String(id);
    this.s.removeItem(this.prefix + key);
    this._saveIndex(this._index().filter(x => x !== key));
  }
  set(id, stamp, songs, now = Date.now()) {
    const key = String(id);
    let ix = [key, ...this._index().filter(x => x !== key)];
    while (ix.length > this.max) this.s.removeItem(this.prefix + ix.pop());
    const data = JSON.stringify({ stamp, savedAt: now, songs: songs.map(slimSong) });
    for (;;) {
      try { this.s.setItem(this.prefix + key, data); break; }
      catch {
        if (ix.length <= 1) { ix = []; break; }          // does not fit even alone: skip caching it
        this.s.removeItem(this.prefix + ix.pop());       // make room by dropping the oldest
      }
    }
    this._saveIndex(ix);
    return ix.includes(key);
  }
  /** Same record as get(), without counting as a use (drawing the list of playlists must not reorder what is kept). */
  peek(id) {
    try {
      const rec = JSON.parse(this.s.getItem(this.prefix + id) || 'null');
      return rec && Array.isArray(rec.songs) ? rec : null;
    } catch { return null; }
  }
  /** Drops the least recently used playlist, to make room for something else. False when none is left. */
  dropOldest() {
    const ix = this._index();
    const key = ix.pop();
    if (key == null) return false;
    this.s.removeItem(this.prefix + key);
    this._saveIndex(ix);
    return true;
  }
  isFresh(id, stamp) { const r = this.peek(id); return !!r && r.stamp === stamp; }
}

/**
 * Every song of a playlist, a page at a time. NetEase's /playlist/track/all returns at most
 * `limit` songs (1000 by default), so a long playlist (我喜欢的音乐 often has thousands)
 * needs several calls with a growing offset. Stops at a short page, at `total` when known,
 * or after `maxPages`. Songs seen twice (a page boundary moved while loading) are kept once.
 * onPage(songsSoFar) runs after each page except the last, so the caller can show progress.
 */
export async function fetchAllTracks(fetchPage, { total = 0, pageSize = 1000, maxPages = 30, onPage } = {}) {
  const out = [];
  const seen = new Set();
  for (let page = 0; page < maxPages; page++) {
    const songs = (await fetchPage(page * pageSize, pageSize)) || [];
    for (const s of songs) {
      const k = String(s?.id);
      if (s && !seen.has(k)) { seen.add(k); out.push(s); }
    }
    const done = songs.length < pageSize || (total > 0 && page * pageSize + songs.length >= total);
    if (done) break;
    if (onPage) onPage(out.slice());
  }
  return out;
}

/**
 * Whether a NetEase playlist can be followed (收藏) by this user, from the user's
 * own list (/user/playlist): 'own' (theirs, incl. 我喜欢的音乐), 'subscribed'
 * (already followed), 'none' (can follow), or null when the id is not a NetEase
 * playlist id (每日推荐, an album, an artist…).
 */
export function subscriptionOf(playlists, id, uid) {
  if (!/^\d+$/.test(String(id ?? ''))) return null;
  const pl = (playlists || []).find(p => String(p.id) === String(id));
  if (pl && !pl.subscribed && (pl.specialType === 5 || uid == null || String(pl.creator?.userId ?? pl.userId) === String(uid))) return 'own';
  return pl?.subscribed ? 'subscribed' : 'none';
}

/**
 * The user's playlists after following (subscribe true) or unfollowing a playlist.
 * A followed one goes at the end, after the user's own, as NetEase lists them.
 */
export function withSubscription(playlists, entry, subscribe) {
  const rest = (playlists || []).filter(p => String(p.id) !== String(entry.id));
  return subscribe ? [...rest, { ...entry, subscribed: true }] : rest;
}

/** Reads NetEase's answer to /playlist/subscribe. Returns { ok, message }. */
export function subscribeResult(body, subscribe, name) {
  const b = body?.body ?? body;
  const where = name ? `「${name}」` : '歌单';
  if (b?.code === 200) return { ok: true, message: subscribe ? `已收藏${where}` : `已取消收藏${where}` };
  const reason = b?.message || b?.msg || '';
  const what = subscribe ? '收藏' : '取消收藏';
  return { ok: false, message: reason ? `没能${what}：${reason}` : `没能${what}歌单` };
}

/**
 * Every playlist of an account (made and followed). /user/playlist answers a page at a
 * time with `more: true` while there are more; a library is not cut off at the first page.
 * fetchPage(offset, limit) → the response body. A failure on a later page keeps what came.
 */
export async function fetchUserPlaylists(fetchPage, { pageSize = 100, maxPages = 20 } = {}) {
  const out = [];
  const seen = new Set();
  for (let page = 0; page < maxPages; page++) {
    let data;
    try { data = await fetchPage(page * pageSize, pageSize); }
    catch (e) { if (page === 0) throw e; break; }
    const list = data?.playlist || [];
    for (const p of list) {
      const k = String(p?.id);
      if (p && !seen.has(k)) { seen.add(k); out.push(p); }
    }
    if (!data?.more || !list.length) break;
  }
  return out;
}

/**
 * 我的歌单 in two groups, as in NetEase's app: 创建的歌单 (yours, 我喜欢的音乐 first)
 * and 收藏的歌单 (other people's that you follow). Without an account id, or for
 * a list saved before creators were remembered, everything is one group (saved = null).
 */
export function groupPlaylists(list, uid) {
  const all = (list || []).filter(Boolean);
  const owner = p => p.creator?.userId ?? p.userId;
  if (uid == null || !all.some(p => owner(p) != null)) return { mine: all, saved: null };
  const mine = [], saved = [];
  for (const p of all) (!p.subscribed && (owner(p) == null || String(owner(p)) === String(uid)) ? mine : saved).push(p);   // no creator yet: one just made here
  const liked = mine.findIndex(p => p.specialType === 5);
  if (liked > 0) mine.unshift(...mine.splice(liked, 1));
  return { mine, saved };
}

/** Playlists whose name holds every word of the query (case, width and spacing ignored). */
export function matchPlaylists(list, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return list || [];
  return (list || []).filter(p => { const n = norm(p?.name); return words.every(w => n.includes(w)); });
}

/**
 * Where the queue came from, for the queue's 「来自」 line: { label, page } from the page
 * that was open ({ id, name, host }) when playing started. `page` is what reopens it, or
 * null when that page can't be opened again on its own (相似的歌 needs the song).
 */
export function sourceOf(page) {
  if (!page || page.id == null) return null;
  const id = String(page.id), name = String(page.name || '');
  if (id === 'daily') return { label: '每日推荐', page: { id: 'daily', name: '每日推荐', host: 'discover' } };
  if (id.startsWith('album-')) {
    const al = name.replace(/^专辑\s*·\s*/, '');   // the album page is titled 「专辑 · name」
    return { label: `专辑「${al}」`, page: { id, name: al, host: 'search' } };
  }
  if (id.startsWith('artist-')) return { label: `歌手「${name}」`, page: { id, name, host: 'search' } };
  if (/^\d+$/.test(id)) return { label: `歌单「${name}」`, page: { id, name, host: page.host || 'mylist' } };
  return name ? { label: name, page: null } : null;
}

// Your own playlist's order can change (drag a row, or Alt+↑/↓) when the list shows
// every song in its real order. 我喜欢的音乐 keeps NetEase's newest-first order, and
// NetEase takes at most 1000 ids in one /song/order/update.
export const REORDER_MAX = 1000;
export function canReorder({ own, liked, host, mode, sort, query, count }) {
  return !!own && !liked && host === 'mylist' && mode === 'songs' && sort === 'default' && !String(query || '').trim() && count > 1 && count <= REORDER_MAX;
}
/** /song/order/update's answer (the body may come wrapped) → { ok, message }. */
export function orderResult(body) {
  const b = body?.body ?? body;
  if (b?.code === 200) return { ok: true, message: '' };
  const reason = b?.message || b?.msg || '';
  return { ok: false, message: reason ? `没能保存新的顺序：${reason}` : '没能保存新的顺序，已换回原来的顺序' };
}
