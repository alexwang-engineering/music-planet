// Full screen with music playing is something to watch: the display should not
// dim or sleep in the middle of a song. ScreenAwake holds a screen wake lock
// (navigator.wakeLock, also in Electron) while that is wanted and gives it back
// the moment it is not: paused, out of full screen, or the window hidden.

export class ScreenAwake {
  /** @param wakeLock navigator.wakeLock (may be missing: then nothing happens) */
  constructor(wakeLock) {
    this.api = wakeLock;
    this.want = false;
    this.lock = null;
    this.pending = false;
  }
  get held() { return !!this.lock; }
  /**
   * Say whether the screen should stay on now. Call it on every change, and again
   * when the page becomes visible: the browser drops the lock when it is hidden.
   */
  async set(want) {
    this.want = !!want;
    if (this.pending) return;   // the request on its way looks at `want` again when it settles
    if (this.want && !this.lock) {
      if (typeof this.api?.request !== 'function') return;
      this.pending = true;
      let lock = null;
      // Refused (page hidden, battery saver…): no lock; the next change tries again.
      try { lock = await this.api.request('screen'); } catch (_) {}
      this.pending = false;
      if (lock) {
        this.lock = lock;
        lock.addEventListener?.('release', () => { if (this.lock === lock) this.lock = null; });
      }
      if (!this.want) await this.set(false);
    } else if (!this.want && this.lock) {
      const lock = this.lock;
      this.lock = null;
      try { await lock.release(); } catch (_) {}
    }
  }
}
