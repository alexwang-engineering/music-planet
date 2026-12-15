// Helpers for the system media controls (media keys, AirPods, macOS Now Playing,
// Windows media overlay). Kept free of DOM so they can be unit tested.

/** Seconds the system ⏪ / ⏩ buttons jump when they don't say how far. */
export const SYSTEM_SEEK_STEP = 10;

/**
 * Where a relative seek lands: clamped to the song, and never past its last half second
 * (landing on the very end would skip straight to the next song). null while the length
 * is unknown (the song is still loading), so the caller leaves the position alone.
 */
export function seekTarget(current, duration, delta) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const cur = Number.isFinite(current) ? current : 0;
  return Math.min(Math.max(0, duration - 0.5), Math.max(0, cur + delta));
}

/**
 * A position state the browser accepts (setPositionState throws when position > duration,
 * duration <= 0 or rate is 0), or null when there is nothing to report yet.
 */
export function positionState(duration, position, rate) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const pos = Number.isFinite(position) ? Math.min(Math.max(0, position), duration) : 0;
  const playbackRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  return { duration, playbackRate, position: pos };
}
