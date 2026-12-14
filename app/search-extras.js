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
