// Editing the play queue: remove a song, move one, or clear everything but the
// song that is playing. Each returns a new list and where the playing song
// ended up, so the player keeps playing the same song whatever moves.

/** Removes song i. The playing song itself is not removed this way. */
export function removeAt(list, current, i) {
  if (i < 0 || i >= list.length || i === current) return { list: [...list], current };
  const next = list.filter((_, k) => k !== i);
  return { list: next, current: i < current ? current - 1 : current };
}

/** Moves the song at `from` so it sits at index `to` afterwards. */
export function moveItem(list, current, from, to) {
  const n = list.length;
  if (from < 0 || from >= n) return { list: [...list], current };
  to = Math.max(0, Math.min(n - 1, to));
  if (to === from) return { list: [...list], current };
  const next = [...list];
  const [song] = next.splice(from, 1);
  next.splice(to, 0, song);
  let cur = current;
  if (current === from) cur = to;
  else if (from < current && to >= current) cur = current - 1;
  else if (from > current && to <= current) cur = current + 1;
  return { list: next, current: cur };
}

/** Keeps only the playing song (or empties the queue when nothing plays). */
export function clearExceptCurrent(list, current) {
  if (current < 0 || current >= list.length) return { list: [], current: -1 };
  return { list: [list[current]], current: 0 };
}

/**
 * 去重: each song once. The playing entry always stays; of the other copies the first
 * is kept, unless it is the playing song's (those all go). Songs are the same when their
 * ids are (local files have their own 'local:n' ids); songs without an id are kept.
 * Returns { list, current, removed }.
 */
export function dedupeQueue(list, current) {
  const key = s => (s?.id == null ? null : String(s.id));
  const playing = current >= 0 && current < list.length ? key(list[current]) : null;
  const seen = new Set(playing != null ? [playing] : []);
  const next = [];
  let cur = -1;
  list.forEach((s, i) => {
    const k = key(s);
    if (i === current) { cur = next.length; next.push(s); return; }
    if (k != null && seen.has(k)) return;
    if (k != null) seen.add(k);
    next.push(s);
  });
  return { list: next, current: cur, removed: list.length - next.length };
}

/** How many entries 去重 would take out (0: the button stays hidden). */
export function duplicateCount(list, current) {
  return dedupeQueue(list, current).removed;
}

/**
 * Which part of a long queue to save for the next launch, when only `cap` songs
 * fit. The window always holds the playing song: a fifth of the room goes to
 * songs already played (so 上一首 still works), the rest to what comes next.
 * Returns the slice bounds and the playing song's index inside the slice.
 */
export function resumeWindow(length, current, cap) {
  if (length <= 0 || cap <= 0) return { start: 0, end: 0, current: -1 };
  const cur = Math.max(0, Math.min(length - 1, current));
  if (length <= cap) return { start: 0, end: length, current: cur };
  const start = Math.max(0, Math.min(cur - Math.floor(cap / 5), length - cap));
  return { start, end: start + cap, current: cur - start };
}

// Seconds of music left in the queue: the rest of the current song plus every
// song after it, at the playback rate. Songs without a length count as 0; null
// when nothing after the current song has a known length.
export function queueLeft(list, current, leftInCurrent = 0, rate = 1) {
  const after = list.slice(Math.max(0, current + 1));
  const known = after.filter(s => s?.dt > 0);
  if (!known.length) return null;
  const ms = known.reduce((t, s) => t + s.dt, 0);
  return (ms / 1000 + Math.max(0, leftInCurrent || 0)) / (rate > 0 ? rate : 1);
}

// "还剩 1 小时 12 分 · 约 23:40 播完" (minutes rounded; under a minute → "不到 1 分钟").
export function queueLeftLabel(secs, now = new Date()) {
  if (secs == null || !(secs >= 0)) return '';
  const mins = Math.round(secs / 60);
  const len = mins < 1 ? '不到 1 分钟' : mins >= 60 ? `${Math.floor(mins / 60)} 小时${mins % 60 ? ` ${mins % 60} 分` : ''}` : `${mins} 分钟`;
  const end = new Date(now.getTime() + secs * 1000);
  const hh = String(end.getHours()).padStart(2, '0'), mm = String(end.getMinutes()).padStart(2, '0');
  const nextDay = end.toDateString() !== now.toDateString() ? '明天 ' : '';
  return `还剩${mins < 1 ? '' : ' '}${len} · 约 ${nextDay}${hh}:${mm} 播完`;
}

/**
 * 撤销 for a queue edit (清空队列, removing a song). `before` is the queue before the
 * edit (list, current), `after` the list the edit left. Returns the queue to put
 * back, or null when it cannot be done safely: the queue changed since (songs
 * added, moved…) or the song playing now is not in the old queue. Playback may
 * have moved on meanwhile, so the playing song is found again in the old list
 * (the occurrence nearest to where the old queue was playing).
 */
export function undoQueue(before, after, list, current) {
  if (!before || !after || list.length !== after.length || list.some((s, k) => s !== after[k])) return null;
  const now = list[current];
  if (!now) return before.current < 0 || !list.length ? { list: [...before.list], current: before.current } : null;
  let best = -1;
  before.list.forEach((s, k) => {
    if (s === now && (best < 0 || Math.abs(k - before.current) < Math.abs(best - before.current))) best = k;
  });
  return best < 0 ? null : { list: [...before.list], current: best };
}

/**
 * Puts several songs in the queue, right after the one playing (`next`) or at the end,
 * in their own order. Returns { list, current } (the playing song keeps playing).
 */
export function insertSongs(list, current, songs, { next = false } = {}) {
  const out = [...list];
  const at = next ? Math.min(out.length, Math.max(0, current + 1)) : out.length;
  out.splice(at, 0, ...songs);
  return { list: out, current };
}
