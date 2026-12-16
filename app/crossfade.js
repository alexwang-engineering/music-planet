// Overlapping song transitions.
//
// Two <audio> elements ("decks") play through one Web Audio graph. When a song
// is about to end, the next one starts on the other deck and the two overlap:
// the old one fades out while the new one fades in on equal-power curves, so
// the loudness stays level through the blend (a straight-line fade dips in the
// middle). With the overlap set to 0 the next song still starts on the other
// deck just before the end, which removes the silence between songs.

export const GAPLESS_LEAD = 0.18;   // seconds: start the next song this early when overlap is 0
export const MANUAL_OVERLAP = 0.7;  // seconds: overlap when the listener picks another song

/** n-point equal-power gain curve from `from` to `to` (both 0..1). */
export function fadeCurve(from, to, n = 64) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    // Rising fades follow sin, falling fades cos: in² + out² = 1 at every point.
    const k = to >= from ? Math.sin(x * Math.PI / 2) : 1 - Math.cos(x * Math.PI / 2);
    out[i] = from + (to - from) * k;
  }
  return out;
}

/**
 * How long before the end (in real seconds) the next song should start.
 * Never more than a quarter of the song, so short clips are not mostly fade.
 */
export function leadSeconds(overlap, duration, rate = 1) {
  if (!(duration > 0)) return 0;
  const real = duration / (rate || 1);
  if (!(overlap > 0)) return Math.min(GAPLESS_LEAD, real / 4);
  return Math.min(overlap, real / 4);
}

/**
 * Should the next song start now?
 * s: { paused, duration, currentTime, rate, overlap, repeatOne, hasNext, alreadyFor }
 * Returns the overlap to use (real seconds, > 0) or 0 for "not yet".
 */
export function autoAdvanceNow(s) {
  if (s.paused || s.repeatOne || !s.hasNext || s.alreadyFor) return 0;
  if (!(s.duration > 0) || !Number.isFinite(s.duration)) return 0;
  const remaining = (s.duration - s.currentTime) / (s.rate || 1);
  const lead = leadSeconds(s.overlap, s.duration, s.rate);
  if (remaining > lead || remaining <= 0) return 0;
  return Math.max(remaining, 0.05);
}

/**
 * Does `b` carry straight on from `a` on the same record (track n → n+1 of one
 * album and disc)? Live albums, concept albums and DJ mixes run songs into each
 * other, so those play gapless instead of crossfading over the join.
 */
export function continuesAlbum(a, b) {
  const alA = a?.al?.id ?? a?.album?.id, alB = b?.al?.id ?? b?.album?.id;
  if (alA == null || alA !== alB || a.id === b.id) return false;
  const na = Number(a.no), nb = Number(b.no);
  if (!(na > 0) || nb !== na + 1) return false;
  return String(a.cd ?? '') === String(b.cd ?? '');
}

/**
 * 即将播放: show the next song's name this many seconds before it starts. The note
 * comes in a few seconds before the blend (歌曲衔接) begins, and only on songs long
 * enough to have an ending worth announcing.
 */
export const UP_NEXT_LEAD = 6;
export function upNextDue({ duration, currentTime, rate = 1, overlap = 0, paused = false }) {
  if (paused || !Number.isFinite(duration) || !(duration >= 30)) return false;
  const left = (duration - currentTime) / (rate || 1);
  return left > 0.3 && left <= Math.max(10, (overlap > 0 ? overlap : 0) + UP_NEXT_LEAD);
}
