// Search beyond single songs: the artist you most likely meant and playlists
// that match. Free of the DOM so it can be unit-tested.

import { formatPlayCount } from './discover.js';

const norm = t => String(t || '').toLowerCase().normalize('NFKC').replace(/[\s·・.\-_'’]/g, '');

/**
 * The artist the query is about, or null. Only a close match counts (the name,
 * an alias or a translation equals the query or contains it, or the query is
 * "artist + song"), so searching a song title does not put some artist on top.
 */
export function pickArtist(query, artists) {
  const q = norm(query);
  if (!q) return null;
  for (const a of (artists || []).slice(0, 3)) {
    const names = [a?.name, ...(a?.alias || []), ...(a?.transNames || []), a?.trans].map(norm).filter(n => n.length >= 2 || (n && n === q));
    if (names.some(n => n === q || (q.length >= 2 && n.includes(q)) || (n.length >= 2 && q.startsWith(n)))) return a;
  }
  return null;
}

/**
 * The 歌手 row under search: artists whose name (or alias / translation) holds the search,
 * or is held by it, other than the one already shown as the top hit. Loosely related
 * names NetEase adds are left out.
 */
export function searchArtists(query, artists, pickedId = null, max = 8) {
  const q = norm(query);
  if (!q) return [];
  const seen = new Set(pickedId != null ? [String(pickedId)] : []);
  const out = [];
  for (const a of artists || []) {
    if (!a || a.id == null || !a.name || seen.has(String(a.id))) continue;
    const names = [a.name, ...(a.alias || []), ...(a.transNames || []), a.trans].map(norm).filter(Boolean);
    if (!names.some(n => n.includes(q) || (n.length >= 2 && q.includes(n)))) continue;
    seen.add(String(a.id));
    const alias = (a.alias || [])[0] || a.trans || (a.transNames || [])[0] || '';
    out.push({ id: a.id, name: a.name, pic: a.img1v1Url || a.picUrl || '', sub: alias && norm(alias) !== norm(a.name) ? alias : '' });
    if (out.length >= max) break;
  }
  return out;
}

/** Playlist results in the shape the tiles use. */
export function shapePlaylists(list, max = 6) {
  return (list || []).filter(p => p && p.id != null && p.name).slice(0, max).map(p => ({
    id: p.id, name: p.name, picUrl: p.coverImgUrl || p.picUrl || '',
    trackCount: p.trackCount || 0, playcount: p.playCount || p.playcount || 0, by: p.creator?.nickname || '',
    ...(p.description ? { description: p.description } : {}), ...(p.tags?.length ? { tags: p.tags } : {}),
  }));
}

/**
 * An artist's albums from /artist/album: newest first as NetEase sends them, each with
 * its cover, year and song count, plus the artist's picture and counts for the header.
 */
export function shapeArtistAlbums(data) {
  const a = data?.artist || {};
  const seen = new Set();
  const albums = (data?.hotAlbums || []).map(al => {
    if (!al || al.id == null || seen.has(String(al.id))) return null;
    seen.add(String(al.id));
    const year = al.publishTime > 0 ? new Date(al.publishTime).getFullYear() : null;
    return { id: al.id, name: al.name || '', pic: al.picUrl || al.blurPicUrl || '', year, size: al.size || 0, type: al.subType || al.type || '' };
  }).filter(Boolean);
  return {
    artist: { id: a.id, name: a.name || '', pic: a.picUrl || a.img1v1Url || '', albumSize: a.albumSize || 0, musicSize: a.musicSize || 0 },
    albums,
    more: !!data?.more,
  };
}

// 歌词里有…: songs found by a line of their lyrics (/cloudsearch type=1006).
// Punctuation and spacing are ignored when matching, so 「你说 把爱渐渐放下会走更远」
// finds 「你说把爱渐渐 放下会走更远」.
const loose = t => String(t || '').toLowerCase().normalize('NFKC').replace(/<\/?b>/g, '').replace(/[\s\p{P}\p{S}]/gu, '');

/** Worth asking for lyric hits: a phrase, not a name (4+ CJK characters, or 3+ words). */
export function looksLikeLyric(q) {
  const s = String(q || '').trim();
  const cjk = (s.match(/[぀-ヿ㐀-鿿가-힯]/g) || []).length;
  return cjk >= 4 || s.split(/\s+/).filter(w => /[a-z0-9]/i.test(w)).length >= 3;
}

// The lyrics' lines, from any shape NetEase answers with: { txt }, a string, or an array of lines.
function lyricLines(lyrics) {
  const raw = Array.isArray(lyrics) ? lyrics.join('\n') : typeof lyrics === 'string' ? lyrics : lyrics?.txt || '';
  return raw.replace(/<\/?b>/g, '').replace(/\[[^\]]*\]/g, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
}

/** The line (or two lines, joined by " / ") that holds the query, or ''. */
export function matchedLine(lyrics, q) {
  const want = loose(q);
  if (!want) return '';
  const lines = lyricLines(lyrics);
  const i = lines.findIndex(l => loose(l).includes(want));
  if (i >= 0) return lines[i];
  for (let k = 0; k + 1 < lines.length; k++) if (loose(lines[k] + lines[k + 1]).includes(want)) return `${lines[k]} / ${lines[k + 1]}`;
  return '';
}

/** /cloudsearch type=1006 → [{ song, line }] for songs whose lyrics really hold the query. */
export function lyricHits(data, q, limit = 5) {
  const seen = new Set(), out = [];
  for (const s of data?.result?.songs || []) {
    if (!s || s.id == null || seen.has(String(s.id))) continue;
    const line = matchedLine(s.lyrics, q);
    if (!line) continue;
    seen.add(String(s.id));
    out.push({ song: s, line });
    if (out.length >= limit) break;
  }
  return out;
}

/** Where to start playing: the first timed lyric line that matches `line` (its first half if two). */
export function lyricLineIndex(timed, line) {
  const want = loose(String(line || '').split(' / ')[0]);
  if (!want) return -1;
  return (timed || []).findIndex(l => l && l.text && (loose(l.text) === want || loose(l.text).includes(want)));
}

/**
 * Albums from /cloudsearch type=10, for the 专辑 row: cover, artists, year and
 * song count. Albums whose name or artist has nothing to do with the query (NetEase
 * pads the list with loosely related ones) are left out.
 */
export function shapeAlbums(list, q = '', max = 6) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s·・()（）\[\]【】'"“”‘’.,，。!！?？\-–—_/\\]+/g, '');
  const want = norm(q);
  const seen = new Set();
  const out = [];
  for (const al of list || []) {
    if (!al || al.id == null || !al.name || seen.has(String(al.id))) continue;
    const artists = (al.artists?.length ? al.artists : al.artist ? [al.artist] : []).map(a => a?.name).filter(Boolean);
    const hay = [al.name, ...artists, ...(al.alias || []), ...(al.transNames || [])].map(norm);
    if (want && !hay.some(h => h && (h.includes(want) || want.includes(h)))) continue;
    seen.add(String(al.id));
    const year = al.publishTime > 0 ? new Date(al.publishTime).getFullYear() : '';
    out.push({ id: al.id, name: al.name, pic: al.picUrl || al.blurPicUrl || '', artist: artists.join(' / '), year: year ? String(year) : '', size: al.size || 0 });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * What an album page says about the album, from /album's `album`: the release
 * date (YYYY-MM-DD, Beijing time, as NetEase shows it), label, kind (EP, Live…)
 * and the description with NetEase's blank lines tidied. Missing parts are empty.
 */
export function albumFacts(album) {
  if (!album) return { year: '', facts: '', desc: '', artists: [] };
  let date = '', year = '';
  if (Number(album.publishTime) > 0) {
    const d = new Date(Number(album.publishTime) + 8 * 3600000);   // NetEase dates are midnight in Beijing
    year = String(d.getUTCFullYear());
    date = `${year}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const kind = album.subType && !/^录音室版$/.test(album.subType) ? album.subType : (album.type && /^(EP|Single|EP\/Single|单曲)$/i.test(album.type) ? album.type : '');
  const facts = [date && `发行 ${date}`, (album.company || '').trim(), kind].filter(Boolean).join(' · ');
  const desc = String(album.description || '').replace(/\r\n?/g, '\n').replace(/[ \t　]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();   // one paragraph per line: the two-line preview shows text, not a gap
  // The album's artists (a link to each page); NetEase's "Various Artists" stand-in (id 0) is not a page.
  const seen = new Set();
  const artists = (Array.isArray(album.artists) && album.artists.length ? album.artists : [album.artist])
    .filter(a => a && Number(a.id) > 0 && a.name && !seen.has(String(a.id)) && seen.add(String(a.id)))
    .slice(0, 4).map(a => ({ id: a.id, name: a.name }));
  return { year, facts, desc, artists };
}

/**
 * An artist's intro from /artist/desc: the short bio first, then NetEase's
 * sections (个人经历, 主要成就…) as 「title：text」 lines, tidied like album text.
 */
export function artistIntro(body) {
  const tidy = (s) => String(s || '').replace(/\r\n?/g, '\n').replace(/[ \t　]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
  const brief = tidy(body?.briefDesc);
  const sections = (body?.introduction || []).map(x => ({ title: tidy(x?.ti), text: tidy(x?.txt) })).filter(x => x.text);
  const lines = [brief, ...sections.map(x => (x.title ? `${x.title}：${x.text}` : x.text))].filter(Boolean);
  // The brief is often the first section again, word for word.
  const desc = lines.filter((l, i) => i === 0 || !lines[0] || !l.endsWith(lines[0])).join('\n');
  return { desc };
}

// /simi/artist → [{ id, name, pic }] (NetEase's own picks; it needs a login).
// The artist itself and repeats are left out. Throws on an error answer so the
// page can say why (301 = not logged in).
export function shapeSimilarArtists(body, selfId) {
  if (body?.code && body.code !== 200) {
    const err = new Error(body.code === 301 ? 'login' : (body.msg || body.message || `code ${body.code}`));
    err.code = body.code;
    throw err;
  }
  const seen = new Set([String(selfId)]);
  return (body?.artists || []).map(a => {
    if (!a || a.id == null || seen.has(String(a.id))) return null;
    seen.add(String(a.id));
    return { id: a.id, name: a.name || '', pic: a.picUrl || a.img1v1Url || '' };
  }).filter(Boolean).slice(0, 30);
}

// /artist/songs (one page of all the artist's songs, newest first with order=time) →
// { songs, more, total, count }. Repeats (the same id on two pages) are left out by the
// caller; count is the page's own length, for the next offset. Throws on an error answer.
export function shapeArtistSongs(body) {
  if (body?.code && body.code !== 200) {
    const err = new Error(body.msg || body.message || `code ${body.code}`);
    err.code = body.code;
    throw err;
  }
  const raw = Array.isArray(body?.songs) ? body.songs : [];
  const songs = raw.filter(s => s && s.id != null);
  const total = Number(body?.total) || 0;
  return { songs, count: raw.length, total, more: body?.more === true };
}

// Songs from several pages, first appearance kept.
export function mergeSongPages(sofar, page) {
  const seen = new Set(sofar.map(s => String(s.id)));
  const out = sofar.slice();
  for (const s of page) if (!seen.has(String(s.id))) { seen.add(String(s.id)); out.push(s); }
  return out;
}

/**
 * The line under a playlist's title, from what the list of playlists already brings
 * (/user/playlist, search, 推荐歌单): who made it (not when it is yours), how often it
 * was played, its tags, and its description tidied like an album's. No extra request.
 */
export function playlistIntro(pl, selfUid) {
  if (!pl) return { facts: '', desc: '' };
  const creatorId = pl.creator?.userId ?? pl.userId;
  const mine = selfUid != null && creatorId != null && String(creatorId) === String(selfUid);
  const by = mine || pl.specialType === 5 ? '' : String(pl.creator?.nickname || pl.by || '').trim();
  const plays = Number(pl.playCount ?? pl.playcount) || 0;
  const tags = (Array.isArray(pl.tags) ? pl.tags : []).map(t => String(t || '').trim()).filter(Boolean).slice(0, 3);
  const facts = [by && `${by} 创建`, plays > 0 && `播放 ${formatPlayCount(plays)} 次`, tags.join(' / ')].filter(Boolean).join(' · ');
  const desc = String(pl.description || '').replace(/\r\n?/g, '\n').replace(/[ \t　]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
  return { facts, desc };
}
