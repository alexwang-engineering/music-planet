// Search beyond single songs: the artist you most likely meant and playlists
// that match. Free of the DOM so it can be unit-tested.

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

/** Playlist results in the shape the tiles use. */
export function shapePlaylists(list, max = 6) {
  return (list || []).filter(p => p && p.id != null && p.name).slice(0, max).map(p => ({
    id: p.id, name: p.name, picUrl: p.coverImgUrl || p.picUrl || '',
    trackCount: p.trackCount || 0, playcount: p.playCount || p.playcount || 0, by: p.creator?.nickname || '',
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
