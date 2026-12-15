// The right-click menu on a song: what it offers for a given song, and how to
// read NetEase's answer when a song is added to a playlist. The renderer in
// index.html draws the items and runs the actions.

/**
 * The playlists a song can be added to: the user's own, not the ones they
 * follow, and not 我喜欢的音乐 (specialType 5), which the heart already fills.
 */
export function ownPlaylists(playlists, uid) {
  if (uid == null) return [];
  return (playlists || []).filter(p => !p.subscribed && p.specialType !== 5 && String(p.creator?.userId ?? p.userId) === String(uid));
}

/** The song's page on NetEase (what 复制歌曲链接 copies). */
export const songLink = id => `https://music.163.com/song?id=${id}`;

const artistsOf = song => (song?.ar || song?.artists || []).filter(a => a && a.name);
const albumOf = song => song?.al || song?.album || null;

/**
 * Menu items for a song, in order. `ctx` says what the app can do right now:
 * { liked, loggedIn, playlists (own ones), demo }. Separators are { sep: true }.
 * Items that need NetEase data the song does not carry (an album or artist id,
 * a real song id) are left out rather than shown and failing.
 */
export function songMenuItems(song, { liked = false, loggedIn = false, playlists = [], demo = false, queue = null } = {}) {
  if (!song) return [];
  // On a row of the play queue (queue = { current, next }) the song is queued
  // already: 下一首播放 moves it up, and 从队列移除 takes it out. Neither applies
  // to the song that is playing, and 下一首播放 not to the one already next.
  const head = queue
    ? [...(queue.current || queue.next ? [] : [{ act: 'q-next', label: '下一首播放', icon: 'playnext' }]),
       ...(queue.current ? [] : [{ act: 'q-remove', label: '从队列移除' }])]
    : [{ act: 'playnext', label: '下一首播放' }, { act: 'addqueue', label: '加入队列' }];
  const items = [
    ...head,
    ...(head.length ? [{ sep: true }] : []),
    { act: 'like', label: liked ? '取消喜欢' : '喜欢', pressed: liked },
  ];
  if (loggedIn && !demo && playlists.length) items.push({ act: 'collect', label: '收藏到歌单…' });
  const album = albumOf(song);
  const artists = artistsOf(song).slice(0, 3);
  const similar = !demo && song.id != null;
  if ((album?.id && album.name) || artists.length || similar) items.push({ sep: true });
  if (similar) items.push({ act: 'similar', label: '相似的歌' });
  if (album?.id && album.name) items.push({ act: 'album', label: `专辑：${album.name}`, id: album.id });
  for (const a of artists) items.push({ act: 'artist', label: `歌手：${a.name}`, id: a.id, name: a.name });
  if (!demo && song.id) items.push({ sep: true }, { act: 'copylink', label: '复制歌曲链接' });
  return items;
}

/**
 * NetEase answers /playlist/tracks with an HTTP error *and* a body for refusals,
 * and sometimes with HTTP 200 and an inner code. Returns { ok, message }.
 */
export function collectResult(body, playlistName) {
  const code = body?.body?.code ?? body?.code;
  const where = `「${playlistName}」`;
  if (code === 200) return { ok: true, message: `已收藏到${where}` };
  if (code === 502) return { ok: false, message: `${where}里已经有这首歌了` };
  const reason = body?.body?.message || body?.message || body?.msg || '';
  return { ok: false, message: reason ? `没能收藏：${reason}` : '没能收藏到歌单' };
}
