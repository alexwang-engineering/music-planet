// 多选 in a song list (a playlist, album or artist page): ⌘/Ctrl+click adds or takes out
// one song, Shift+click (or Shift+↑/↓) takes every song between the last one picked and
// this one, ⌘/Ctrl+A takes them all. The picked songs are kept by id, so a redraw (more
// songs arriving, a new order) keeps them; songs a filter hides are let go.

const key = id => String(id);

/** ⌘/Ctrl+click: the song goes in or out; it becomes where the next Shift+click counts from. */
export function toggleSelected(selected, id) {
  const next = new Set(selected);
  if (next.has(key(id))) next.delete(key(id)); else next.add(key(id));
  return next;
}

/**
 * Shift+click: every song from the anchor's row to this row, on top of what was picked
 * before the anchor was set (as Finder does). With no anchor the range is this song alone.
 */
export function selectRange(shownIds, anchorId, id, base = new Set()) {
  const ids = shownIds.map(key);
  const to = ids.indexOf(key(id));
  if (to < 0) return new Set(base);
  let from = anchorId == null ? -1 : ids.indexOf(key(anchorId));
  if (from < 0) from = to;
  const next = new Set(base);
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(ids[i]);
  return next;
}

/** The picked songs, in the order the list shows them (what the actions use). */
export function selectedSongs(shown, selected) {
  const seen = new Set();
  return shown.filter(s => {
    const k = key(s.id);
    if (!selected.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Keeps only songs still in the list shown (after a filter, a refresh or a removal). */
export function pruneSelected(selected, shown) {
  const here = new Set(shown.map(s => key(s.id)));
  const next = new Set([...selected].filter(k => here.has(k)));
  return next.size === selected.size ? selected : next;
}

/** "已选 3 首". */
export const selectionLabel = n => `已选 ${n} 首`;
