// Frame pacing: full frame rate while music plays or someone is using the
// window; when the music is paused and nobody is touching anything, the scene
// is drawn less often (it only drifts slowly then), which saves the GPU and
// battery on a Mac left open on a paused song. A ProMotion display otherwise
// redraws the whole bloom pipeline 120 times a second even when paused.

export class FramePacer {
  constructor({ idleFps = 30, backgroundFps = 15, wakeMs = 3000 } = {}) {
    this.idleFps = idleFps;
    this.backgroundFps = backgroundFps;
    this.wakeMs = wakeMs;
    this.awakeUntil = 0;
    this.last = -Infinity;
    this.throttled = false;
  }
  /** Someone moved the pointer, scrolled, pressed a key…: full rate for a few seconds. */
  poke(now) { this.awakeUntil = Math.max(this.awakeUntil, now + this.wakeMs); }
  /** The frame rate wanted right now (Infinity = every display frame). */
  target(now, { playing = false, focused = true, busy = false } = {}) {
    if (playing || busy || now < this.awakeUntil) return Infinity;
    return focused ? this.idleFps : this.backgroundFps;
  }
  /**
   * Whether to draw this display frame. Allows ~1 ms of jitter so a 60 Hz
   * display paced to 30 fps draws every second frame, not every third.
   */
  shouldRender(now, ctx) {
    const fps = this.target(now, ctx);
    this.throttled = fps !== Infinity;
    if (this.throttled && now - this.last < 1000 / fps - 1.5) return false;
    this.last = now;
    return true;
  }
}
