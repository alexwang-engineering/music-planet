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

/**
 * What an album page says about the album, from /album's `album`: the release
 * date (YYYY-MM-DD, Beijing time, as NetEase shows it), label, kind (EP, Live…)
 * and the description with NetEase's blank lines tidied. Missing parts are empty.
 */
export function albumFacts(album) {
  if (!album) return { year: '', facts: '', desc: '' };
  let date = '', year = '';
  if (Number(album.publishTime) > 0) {
    const d = new Date(Number(album.publishTime) + 8 * 3600000);   // NetEase dates are midnight in Beijing
    year = String(d.getUTCFullYear());
    date = `${year}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const kind = album.subType && !/^录音室版$/.test(album.subType) ? album.subType : (album.type && /^(EP|Single|EP\/Single|单曲)$/i.test(album.type) ? album.type : '');
  const facts = [date && `发行 ${date}`, (album.company || '').trim(), kind].filter(Boolean).join(' · ');
  const desc = String(album.description || '').replace(/\r\n?/g, '\n').replace(/[ \t　]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();   // one paragraph per line: the two-line preview shows text, not a gap
  return { year, facts, desc };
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
