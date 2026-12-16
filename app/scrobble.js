// 听歌打卡: tell NetEase which songs were really listened to, so 听歌排行, 每日推荐
// and 私人FM learn from listening in Nebula as they do from the official app.
//
// Only time actually heard counts: a seek or a skip ahead adds nothing, and a
// song that was only sampled is not reported.

/** Seconds of a song that must be heard before it counts as a play. */
export function listenThreshold(duration) {
  const d = Number(duration);
  if (!(d > 0)) return 30;
  // Half the song, at least 30 s (or most of a very short one), at most 4 min.
  return Math.min(240, Math.max(Math.min(30, d * 0.8), d / 2));
}

/** One timeupdate step's worth of listening: ordinary forward play only. */
export function heardStep(prev, now) {
  const d = Number(now) - Number(prev);
  // timeupdate fires ~4×/s; anything bigger (or backwards) is a seek.
  return d > 0 && d <= 1.5 ? d : 0;
}

/** The /scrobble query for a play, or null when it should not be reported. */
export function scrobbleQuery({ song, listened, duration }) {
  const id = Number(song?.id);
  if (!(id > 0) || song?.local) return null;
  if (!(listened >= listenThreshold(duration))) return null;
  const sourceid = Number(song.al?.id ?? song.album?.id) || id;
  return `/scrobble?id=${id}&sourceid=${sourceid}&time=${Math.round(listened)}`;
}

/** Tracks the current song's heard seconds; take() hands back the finished play. */
export class ListenClock {
  constructor() { this.song = null; this.listened = 0; this.duration = 0; this.last = null; }
  start(song) { this.song = song; this.listened = 0; this.duration = 0; this.last = null; }
  /** Feed the deck's currentTime (and duration once known). */
  tick(currentTime, duration) {
    if (!this.song) return;
    if (duration > 0) this.duration = duration;
    if (this.last !== null) this.listened += heardStep(this.last, currentTime);
    this.last = currentTime;
  }
  /** A pause, seek or stall: the next tick starts a fresh step. */
  gap() { this.last = null; }
  /** The query for what was heard (or null), and the clock starts over for the same song. */
  take() {
    const q = this.song ? scrobbleQuery({ song: this.song, listened: this.listened, duration: this.duration }) : null;
    this.listened = 0; this.last = null;
    return q;
  }
}
