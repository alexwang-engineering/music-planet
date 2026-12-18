// Getting a song's audio URL quickly.
//
// NetEase is asked for each quality level (best first). Asking one after the
// other cost ~1.3 s per refused level; here all levels are requested at the
// same time and the best one that answered wins. Results are cached for a few
// minutes so a prefetched song (next in queue, or one being hovered) starts
// almost at once.

export const URL_TTL_MS = 8 * 60 * 1000;   // NetEase links expire after ~20 min

/**
 * tries: [{ quality, run: () => Promise<{url, trial}|null> }] in best-first order.
 * All run at once; resolves with the first success in priority order, or null.
 */
export async function bestOf(tries) {
  // A run may report the quality it actually got; otherwise the one it was asked for.
  const errors = [];
  const pending = tries.map(t => Promise.resolve().then(t.run).then(r => (r && r.url ? { ...r, quality: r.quality ?? t.quality } : null)).catch(e => { errors.push(e); return null; }));
  for (const p of pending) {
    const r = await p;
    if (r) return r;
  }
  // Nobody answered at all (no network, NetEase down): that is not "this song has no
  // URL", and the player must not skip on to the next song saying it is locked.
  if (tries.length && errors.length === tries.length && errors.every(isUnreachable)) throw unreachable(errors[0]);
  return null;
}

/**
 * True for an error that means NetEase could not be reached at all: the request
 * failed or timed out, or the local API answered with a 5xx (it could not reach
 * NetEase). A refusal NetEase itself sent (no copyright, VIP, risk control) is not.
 */
export function isUnreachable(e) {
  if (!e) return false;
  if (e.unreachable) return true;
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return true;
  const m = String(e.message || '');
  if (e.name === 'TypeError' && /fetch|network/i.test(m)) return true;
  return /^HTTP 5\d\d\b/.test(m);
}
function unreachable(cause) {
  const e = new Error('NetEase unreachable');
  e.unreachable = true;
  e.cause = cause;
  return e;
}

export class UrlCache {
  constructor(ttl = URL_TTL_MS, now = () => Date.now(), max = 40) {
    this.ttl = ttl; this.now = now; this.max = max; this.map = new Map();
  }

  /** Returns the cached promise for id, or starts load() and caches it. */
  get(id, load) {
    const hit = this.map.get(id);
    if (hit && this.now() - hit.at < this.ttl) return hit.p;
    const entry = { at: this.now(), p: null };
    entry.p = Promise.resolve().then(load).then(r => {
      if (!r && this.map.get(id) === entry) this.map.delete(id);   // don't cache failures
      return r;
    }, (e) => {
      if (this.map.get(id) === entry) this.map.delete(id);
      if (e?.unreachable) throw e;   // the caller says "no network", not "no URL"
      return null;
    });
    this.map.set(id, entry);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
    return entry.p;
  }

  has(id) {
    const hit = this.map.get(id);
    return !!hit && this.now() - hit.at < this.ttl;
  }

  drop(id) { this.map.delete(id); }

  clear() { this.map.clear(); }
}

// ── 音质 (the level asked for first) ─────────────────────────────────
// NetEase levels, best first. Lossless and Hi-Res need a VIP account; without one
// NetEase quietly answers with a lower level, so the badge is taken from the
// level it actually sent, not from what was asked.
export const QUALITY_PREFS = [
  { id: 'exhigh', label: '极高', hint: '320k MP3，省流量，几乎所有歌都有' },
  { id: 'lossless', label: '无损', hint: 'FLAC 无损（需要黑胶 VIP），一首约 30 MB' },
  { id: 'hires', label: 'Hi-Res', hint: '高解析度无损（需要黑胶 VIP），一首可达 100 MB' },
];
const LEVEL_ORDER = ['hires', 'lossless', 'exhigh', 'standard'];
const LEVEL_INFO = {
  hires: { label: 'Hi-Res', note: 'Hi-Res 高解析度无损' },
  lossless: { label: '无损', note: '无损音质 (FLAC)' },
  exhigh: { label: '极高', note: '极高音质 (320k)' },
  higher: { label: '较高', note: '较高音质 (192k)' },
  standard: { label: '标准', note: '标准音质' },
};

/** The levels to ask for, best first, for a preference ('exhigh' when unknown). */
export function levelsFor(pref) {
  const start = Math.max(0, LEVEL_ORDER.indexOf(QUALITY_PREFS.some(q => q.id === pref) ? pref : 'exhigh'));
  return LEVEL_ORDER.slice(start);
}

/**
 * Badge for what NetEase actually sent: its `level` field when present, else the
 * bitrate (999000+ is lossless), else the level that was asked for.
 */
export function qualityOf(item, asked) {
  let level = item?.level;
  if (!LEVEL_INFO[level]) {
    const br = Number(item?.br) || 0;
    level = br >= 1900000 ? 'hires' : br >= 999000 ? 'lossless' : br >= 320000 ? 'exhigh' : br >= 192000 ? 'higher' : br > 0 ? 'standard' : asked;
  }
  const info = LEVEL_INFO[level] || LEVEL_INFO.standard;
  return { label: info.label, low: false, note: info.note, level };
}

/**
 * Where a 试听 clip starts inside the full song, in seconds (0 when it is not a
 * clip, or starts at the beginning). NetEase's freeTrialInfo gives { start, end }
 * in seconds of the full song, and the file it sends holds only that piece. The
 * shift is used only when the loaded file really is that long (within 5 s), so a
 * full-length file is never shifted.
 */
export function trialStartOf(info, clipSeconds) {
  const start = Number(info?.start), end = Number(info?.end), clip = Number(clipSeconds);
  if (!(start > 0) || !(end > start) || !Number.isFinite(clip) || clip <= 0) return 0;
  return Math.abs(clip - (end - start)) <= 5 ? start : 0;
}
