// 长音频续播: a long track (a podcast episode, a DJ mix, an audiobook chapter) left
// part-way starts again where it was left, the next time it is played. Short songs
// always start from the top.

export const LONG_MIN_S = 600;      // 10 minutes and up count as long
export const KEEP = 60;             // positions remembered (the most recent)
const EDGE_START_S = 30;            // barely started: nothing to come back to
const EDGE_END_S = 45;              // practically finished: start over next time
const MAX_AGE_MS = 60 * 864e5;      // forgotten after 60 days

/** The saved positions, from localStorage text (anything unreadable is empty). */
export function parsePositions(text) {
  try {
    const o = JSON.parse(text || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch { return {}; }
}

/**
 * The positions after hearing `id` at `t` seconds of `dur`. Short tracks are left
 * out; the opening and the last seconds clear the entry. Keeps the KEEP newest.
 */
export function rememberAt(store, id, t, dur, now = Date.now()) {
  if (id == null || !(dur >= LONG_MIN_S) || !Number.isFinite(t)) return store;
  const key = String(id);
  const next = { ...store };
  if (t < EDGE_START_S || t > dur - EDGE_END_S) {
    if (!(key in next)) return store;
    delete next[key];
    return next;
  }
  next[key] = { t: Math.floor(t), at: now };
  const keys = Object.keys(next);
  if (keys.length > KEEP) {
    keys.sort((a, b) => (next[b].at || 0) - (next[a].at || 0)).slice(KEEP).forEach(k => delete next[k]);
  }
  return next;
}

/** Where to start `id` (seconds), or 0: from the top. */
export function resumePoint(store, id, now = Date.now()) {
  const e = store?.[String(id)];
  if (!e || !(e.t >= EDGE_START_S) || !(now - (e.at || 0) <= MAX_AGE_MS)) return 0;
  return e.t;
}
