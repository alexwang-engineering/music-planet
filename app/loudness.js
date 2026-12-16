// 音量均衡: NetEase's /song/url/v1 sends a ReplayGain-style `gain` per song (dB to
// apply; loud modern masters come back around -10, quiet older ones near -2) and
// the sample `peak`. Songs louder than the reference are turned down to it, so a
// playlist that mixes old and new masters keeps an even level. Nothing is ever
// boosted: a quiet song would need headroom it may not have.

export const LOUDNESS_REF_DB = -8;
export const MAX_CUT_DB = 12;

// { gain, peak } from a song-url item, or null when NetEase didn't measure it
// (gain 0 with no peak is how an unmeasured song comes back).
export function loudnessOf(item) {
  const gain = Number(item?.gain), peak = Number(item?.peak);
  if (item?.gain == null || !Number.isFinite(gain)) return null;
  const hasPeak = item?.peak != null && Number.isFinite(peak) && peak > 0;
  if (gain === 0 && !hasPeak) return null;
  return { gain, peak: hasPeak ? peak : null };
}

// Linear factor for a deck playing a song with this loudness (1 = unchanged).
export function matchGain(loud, { on = true, ref = LOUDNESS_REF_DB } = {}) {
  if (!on || !loud) return 1;
  const db = Math.max(-MAX_CUT_DB, Math.min(0, loud.gain - ref));
  return Math.pow(10, db / 20);
}
