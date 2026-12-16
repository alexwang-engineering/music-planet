// 跳过结尾静音: many tracks end with long silence (or a "hidden track" after it). Near the
// end of a song, once the music has been silent for a few seconds, the next song can
// start instead of waiting out the quiet. Pure (no DOM, no Web Audio), so it is tested.

export const TAIL_WINDOW = 40;   // seconds before the end in which silence counts
export const MIN_SONG = 60;      // shorter tracks (intros, interludes) are left alone
export const SILENT_FOR = 3;     // seconds of continuous silence before moving on
export const SILENCE_DB = -70;   // RMS level (dBFS) at full volume that counts as silence

/**
 * The level below which the analyser hears silence. The listener's volume can lower
 * what the analyser sees, so the bar drops with it: a quiet setting never makes a
 * quiet passage look like silence.
 */
export function silenceThreshold(volume = 1) {
  const v = Math.max(Number(volume) || 0, 1e-4);
  return Math.max(-95, SILENCE_DB + 20 * Math.log10(Math.min(v, 1)));
}

/** RMS level of time-domain samples (-1…1), in dBFS; -Infinity for digital silence. */
export function rmsDb(samples) {
  if (!samples?.length) return -Infinity;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}

/** Seconds of the song left at this playback rate. */
export function secondsLeft(currentTime, duration, rate = 1) {
  return (duration - currentTime) / (rate || 1);
}

/** Is it worth measuring now? (Saves reading the analyser for most of the song.) */
export function inTail({ currentTime, duration, rate = 1 }) {
  if (!Number.isFinite(duration) || !(duration >= MIN_SONG)) return false;
  const left = secondsLeft(currentTime, duration, rate);
  return left <= TAIL_WINDOW && left >= 1;   // the last second is the normal ending's job
}

/**
 * Feed it one reading at a time; it says true once the song's tail has been silent long
 * enough. Anything else (another song, a pause, sound, leaving the tail) starts over.
 */
export class TailSilence {
  constructor() { this.reset(); }
  reset() { this.key = null; this.since = null; this.fired = false; }
  update({ key, now, currentTime, duration, rate = 1, db, threshold = SILENCE_DB, playing = true }) {
    if (key !== this.key) { this.key = key; this.since = null; this.fired = false; }
    if (this.fired) return false;
    if (!playing || !inTail({ currentTime, duration, rate }) || !(db < threshold)) { this.since = null; return false; }
    if (this.since == null) this.since = now;
    if (now - this.since < SILENT_FOR) return false;
    this.fired = true;
    return true;
  }
}
