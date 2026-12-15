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
