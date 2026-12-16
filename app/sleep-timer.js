// 睡眠定时: the steps the moon button cycles through, and how each is shown.
// A number is minutes; 'song' stops when the song now playing ends.

export const SLEEP_STEPS = [0, 15, 30, 45, 60, 'song'];

/** Seconds left, counted from a deadline so a throttled timer cannot drift. */
export function secondsLeft(deadline, now) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** The small label above the button. */
export function sleepIndicator(step, secs) {
  if (step === 0) return '';
  if (step === 'song') return '本曲';
  const m = Math.floor(secs / 60);
  return m > 0 ? `${m}m` : `${secs}s`;
}

/** What a screen reader hears for the button. */
export function sleepLabel(step, secs) {
  if (step === 0) return '睡眠定时：关';
  if (step === 'song') return '睡眠定时：这首歌播完后停止';
  const m = Math.ceil(secs / 60);
  return secs > 60 ? `睡眠定时：${m} 分钟后停止` : `睡眠定时：${secs} 秒后停止`;
}

/** The toast when a step is chosen. */
export function sleepToast(step) {
  if (step === 0) return '睡眠定时 关';
  if (step === 'song') return '这首歌播完后停止';
  return `${step} 分钟后停止播放`;
}

/**
 * 渐弱入睡: over the last minute before the timer stops (or the last 20 s of the song
 * with 本曲), the music fades out evenly in loudness, down 40 dB, rather than
 * cutting off. Returns the factor for the listener's volume (1 = untouched).
 */
export const SLEEP_FADE = 60;
export const SLEEP_FADE_SONG = 20;
export const SLEEP_FADE_DB = 40;
export function sleepGain(secsLeft, over = SLEEP_FADE) {
  if (!(secsLeft < over)) return 1;
  const left = Math.max(0, secsLeft) / over;
  return Math.pow(10, (-SLEEP_FADE_DB * (1 - left)) / 20);
}
