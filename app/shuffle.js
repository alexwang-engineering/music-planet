// The order of 随机播放. Songs are remembered by id, not by index, so editing
// the queue (removing or moving a song) never confuses it.
//
// - next():  a song not heard yet in this round; once every song has been
//            heard, a new round starts.
// - prev():  the song heard before this one, as on any player, not the song
//            above it in the list. After going back, next() steps forward
//            through the same songs again.
// - peek():  what next() will return, without moving, so the next song can be
//            buffered before it is needed.

const indexOfId = (list, id) => list.findIndex(s => s && s.id === id);
const BACK_LIMIT = 500;

export class ShuffleOrder {
  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }

  /** Forget everything: a new list, or shuffle turned on or off. */
  reset() {
    this.heard = new Set();
    this.back = [];
    this.ahead = [];
    this.upcoming = null;
  }

  peek(list, current) {
    if (!list.length) return -1;
    if (list.length === 1) return 0;
    while (this.ahead.length) {
      const i = indexOfId(list, this.ahead[this.ahead.length - 1]);
      if (i !== -1 && i !== current) return i;
      this.ahead.pop();
    }
    if (this.upcoming != null) {
      const i = indexOfId(list, this.upcoming);
      if (i !== -1 && i !== current) return i;
    }
    const curId = list[current]?.id;
    if (curId != null) this.heard.add(curId);
    const others = list.map((_, i) => i).filter(i => i !== current);
    let pool = others.filter(i => !this.heard.has(list[i].id));
    if (!pool.length) {
      this.heard = new Set(curId != null ? [curId] : []);
      pool = others;
    }
    const i = pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
    this.upcoming = list[i].id;
    return i;
  }

  next(list, current) {
    const i = this.peek(list, current);
    if (i === -1) return -1;
    const id = list[i].id;
    if (this.ahead.length && this.ahead[this.ahead.length - 1] === id) this.ahead.pop();
    else this.upcoming = null;
    const curId = list[current]?.id;
    if (curId != null && i !== current) {
      this.back.push(curId);
      if (this.back.length > BACK_LIMIT) this.back.shift();
    }
    this.heard.add(id);
    return i;
  }

  /** 下一首播放 while shuffling: this song comes next, before any random pick. */
  playNext(id) {
    this.ahead.push(id);
  }

  /** The song heard before this one, or -1 when there is none. */
  prev(list, current) {
    while (this.back.length) {
      const i = indexOfId(list, this.back.pop());
      if (i !== -1 && i !== current) {
        const curId = list[current]?.id;
        if (curId != null) this.ahead.push(curId);
        return i;
      }
    }
    return -1;
  }
}
