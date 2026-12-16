// A-B 循环: press A once to mark the start, again to mark the end and loop the
// part in between, a third time to stop. For learning a riff, a verse or a line.

export const AB_MIN = 1;        // shortest loop, seconds
export const AB_SLACK = 1.5;    // past B by more than this = the listener seeked away

export class ABLoop {
  constructor() { this.a = null; this.b = null; }
  get on() { return this.b != null; }
  get marking() { return this.a != null && this.b == null; }

  // One press of A at playback time t. Returns what happened:
  // { kind: 'a', a } | { kind: 'loop', a, b } | { kind: 'short' } | { kind: 'clear' }
  press(t) {
    if (this.b != null) { this.clear(); return { kind: 'clear' }; }
    if (this.a == null) { this.a = Math.max(0, t); return { kind: 'a', a: this.a }; }
    let a = this.a, b = Math.max(0, t);
    if (b < a) [a, b] = [b, a];          // marked backwards: still the same span
    if (b - a < AB_MIN) return { kind: 'short' };
    this.a = a; this.b = b;
    return { kind: 'loop', a, b };
  }

  clear() { this.a = null; this.b = null; }

  // Called often while playing. Returns the time to jump back to when playback
  // has just reached B, 'left' (and stops) when the listener seeked well past
  // B, else null. Seeking to before A is fine: it plays on into the loop.
  check(t) {
    if (this.b == null || t < this.b) return null;
    if (t - this.b <= AB_SLACK) return this.a;
    this.clear();
    return 'left';
  }
}
