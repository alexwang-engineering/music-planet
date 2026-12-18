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

/**
 * The NetEase page behind a page in the playlist browser, for 复制链接: a playlist
 * (numeric id), an album ('album-N') or an artist ('artist-N'). Pages Nebula puts
 * together itself (每日推荐, 听歌排行, 云盘, 相似的歌…) have none: null.
 */
export function pageLink(id) {
  const m = /^(?:(album|artist)-)?(\d+)$/.exec(String(id ?? ''));
  if (!m) return null;
  const kind = m[1] || 'playlist';
  return { url: `https://music.163.com/${kind}?id=${m[2]}`, label: { playlist: '复制歌单链接', album: '复制专辑链接', artist: '复制歌手链接' }[kind] };
}

/**
 * A NetEase link pasted into the search box: { kind, id } for a song, playlist,
 * album or artist page, else null (ordinary search words, other sites, short
 * 163cn.tv links, MVs, podcasts…). Understands the web and phone forms:
 * music.163.com/song?id=1, /#/playlist?id=2, y.music.163.com/m/album?id=3,
 * /song/1/?userid=…, and the app's share text around the link.
 */
export function parseNeteaseLink(text) {
  const m = /(?:^|[\s/.:：])(?:[a-z0-9-]+\.)*music\.163\.com\/(\S*)/i.exec(String(text ?? ''));
  if (!m) return null;
  const k = /(?:^|[/#])(song|playlist|toplist|album|artist)(?=[/?]|$)(\S*)/i.exec(m[1]);
  if (!k) return null;
  const id = /[?&]id=(\d+)/.exec(k[2]) || /^\/(\d+)(?=[/?#&]|$)/.exec(k[2]);
  if (!id) return null;
  const kind = k[1].toLowerCase();
  return { kind: kind === 'toplist' ? 'playlist' : kind, id: id[1] };
}

const artistsOf = song => (song?.ar || song?.artists || []).filter(a => a && a.name);
const albumOf = song => song?.al || song?.album || null;

/**
 * Menu items for a song, in order. `ctx` says what the app can do right now:
 * { liked, loggedIn, playlists (own ones), demo }. Separators are { sep: true }.
 * Items that need NetEase data the song does not carry (an album or artist id,
 * a real song id) are left out rather than shown and failing.
 */
export function songMenuItems(song, { liked = false, loggedIn = false, playlists = [], demo = false, removeFrom = null, queue = null } = {}) {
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
  if (loggedIn && !demo) items.push({ act: 'collect', label: '收藏到歌单…' });
  // Browsing one of your own playlists: the song can leave it.
  if (loggedIn && !demo && removeFrom?.id != null && song.id != null) items.push({ act: 'remove', label: `从「${removeFrom.name}」删除`, id: removeFrom.id });
  const album = albumOf(song);
  const artists = artistsOf(song).slice(0, 3);
  const similar = !demo && song.id != null;
  if ((album?.id && album.name) || artists.length || similar) items.push({ sep: true });
  if (similar) items.push({ act: 'similar', label: '相似的歌' });
  if (album?.id && album.name) items.push({ act: 'album', label: `专辑：${album.name}`, id: album.id });
  for (const a of artists) items.push({ act: 'artist', label: `歌手：${a.name}`, id: a.id, name: a.name });
  if (song.id != null) items.push({ sep: true }, { act: 'info', label: '歌曲信息…' });
  if (!demo && song.id) items.push({ act: 'copylink', label: '复制歌曲链接' });
  return items;
}

/**
 * NetEase answers /playlist/tracks with an HTTP error *and* a body for refusals,
 * and sometimes with HTTP 200 and an inner code. Returns { ok, message }.
 */
/** Same for removing a song (op=del): { ok, message }. */
export function removeResult(body, playlistName) {
  const code = body?.body?.code ?? body?.code;
  if (code === 200) return { ok: true, message: `已从「${playlistName}」删除` };
  const reason = body?.body?.message || body?.message || body?.msg || '';
  return { ok: false, message: reason ? `没能删除：${reason}` : '没能从歌单删除' };
}

export function collectResult(body, playlistName) {
  const code = body?.body?.code ?? body?.code;
  const where = `「${playlistName}」`;
  if (code === 200) return { ok: true, message: `已收藏到${where}` };
  if (code === 502) return { ok: false, message: `${where}里已经有这首歌了` };
  const reason = body?.body?.message || body?.message || body?.msg || '';
  return { ok: false, message: reason ? `没能收藏：${reason}` : '没能收藏到歌单' };
}

/**
 * Tidies a name typed for a new playlist. Returns { name } or { error } (shown
 * under the field). How long a name may be is left to NetEase, whose refusal
 * message is shown as it comes.
 */
export function checkPlaylistName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!name) return { error: '给歌单起个名字' };
  return { name };
}

/**
 * Reads NetEase's answer to /playlist/create. Returns { ok, playlist, message };
 * playlist is shaped like the entries of /user/playlist so the library can list
 * it at once.
 */
export function createdPlaylist(body, { name, uid } = {}) {
  const b = body?.body ?? body;
  const code = b?.code;
  const id = b?.id ?? b?.playlist?.id;
  if (code === 200 && id != null) {
    const p = b.playlist || {};
    return {
      ok: true,
      message: `已新建歌单「${p.name || name}」`,
      playlist: {
        id, name: p.name || name, trackCount: p.trackCount ?? 0, coverImgUrl: p.coverImgUrl || '',
        subscribed: false, specialType: p.specialType ?? 0, privacy: p.privacy ?? 0,
        creator: { userId: p.creator?.userId ?? p.userId ?? uid }, userId: p.userId ?? uid,
      },
    };
  }
  const reason = b?.message || b?.msg || '';
  return { ok: false, message: reason ? `没能新建歌单：${reason}` : '没能新建歌单' };
}

/**
 * 存为歌单: the song ids of a queue in NetEase batches. Songs without a NetEase
 * id (the demo tracks) are left out, and a song queued twice goes in once,
 * where it first appears. Returns { batches, ids, skipped }.
 */
export function queueBatches(songs, size = 200) {
  const ids = [];
  const seen = new Set();
  let skipped = 0;
  for (const s of songs || []) {
    const id = Number(s?.id);
    if (!Number.isSafeInteger(id) || id <= 0) { skipped++; continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  const batches = [];
  for (let i = 0; i < ids.length; i += size) batches.push(ids.slice(i, i + size));
  return { batches, ids, skipped };
}

/** The toast after 存为歌单: how many went in, and what did not. */
export function savedQueueMessage({ name, added, total, failed = 0 }) {
  const where = `「${name}」`;
  if (!added) return `歌单${where}建好了，但歌没能存进去（NetEase 没有接受）`;
  if (failed || added < total) return `已存入${where} ${added} 首，${total - added} 首没能存进去`;
  return `已把队列存为歌单${where}（${added} 首）`;
}

/** A name to start from: 播放队列 and the date, e.g. 「播放队列 12月15日」. */
export const queuePlaylistName = (d = new Date()) => `播放队列 ${d.getMonth() + 1}月${d.getDate()}日`;

/**
 * Reads NetEase's answer to /playlist/name/update or /playlist/delete.
 * Returns { ok, message }: `done` on success, otherwise `failed` plus NetEase's reason.
 */
export function playlistOpResult(body, { done, failed }) {
  const b = body?.body ?? body;
  if (b?.code === 200) return { ok: true, message: done };
  const reason = b?.message || b?.msg || '';
  return { ok: false, message: reason ? `${failed}：${reason}` : failed };
}

/** The playlist's page on NetEase (what 复制歌单链接 copies). */
export const playlistLink = id => `https://music.163.com/playlist?id=${id}`;

/**
 * The right-click menu on a playlist in 我的歌单: play it, put it next or at the end
 * of the queue, copy its link; your own (not 我喜欢的音乐) can be renamed or deleted,
 * one you follow can be dropped (取消收藏).
 */
export function playlistRowItems(pl, uid) {
  const items = [
    { act: 'pl-play', icon: 'lyric-seek', label: '播放' },
    { act: 'pl-next', icon: 'playnext', label: '下一首播放' },
    { act: 'pl-queue', icon: 'addqueue', label: '加入队列' },
    { sep: true },
    { act: 'pl-link', icon: 'copylink', label: '复制歌单链接' },
  ];
  if (ownPlaylists([pl], uid).length) {
    items.push({ sep: true }, { act: 'pl-rename', icon: 'edit', label: '重命名…' }, { act: 'pl-delete', icon: 'trash', label: '删除歌单…' });
  } else if (uid != null && pl?.specialType !== 5 && (pl?.subscribed || String(pl?.creator?.userId ?? pl?.userId) !== String(uid))) {
    items.push({ sep: true }, { act: 'pl-unfollow', icon: 'remove', label: '取消收藏' });
  }
  return items;
}
