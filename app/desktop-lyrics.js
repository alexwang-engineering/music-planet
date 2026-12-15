// 桌面歌词: the floating lyric window of the desktop app.
//
// The player sends the sung line with its word timings, the lyric clock and
// whether it is playing (see deskLyrics in index.html). This window runs the
// clock on by itself between messages, so the karaoke fill is smooth without a
// message every frame. Everything shown is set as text, never as HTML.

/** How far through a line the singer is, 0..1, from its timed words. */
export function lineProgress(words, t) {
  if (!words?.length) return 0;
  const total = words.reduce((n, w) => n + w.text.length, 0) || 1;
  let done = 0;
  for (const w of words) {
    if (t >= w.end || w.end <= w.time) done += w.text.length;
    else if (t > w.time) done += w.text.length * (t - w.time) / (w.end - w.time);
    else break;
  }
  return Math.min(1, Math.max(0, done / total));
}

/** The lyric clock now, given the last message and how long ago it came. */
export function clockAt(update, elapsedSeconds) {
  if (!update) return 0;
  return update.playing ? update.t + elapsedSeconds * (update.rate || 1) : update.t;
}

function start() {
  const bridge = window.nebulaLyrics;
  const $ = id => document.getElementById(id);
  const line = $('line'), fill = $('fill'), base = $('base'), sub = $('sub'), lock = $('lock');
  let last = null, at = 0, locked = false, scale = 1;

  let shown = '';
  const paint = () => {
    const p = last?.words?.length ? lineProgress(last.words, clockAt(last, (performance.now() - at) / 1000)) : 0;
    const clip = `inset(0 ${(100 - p * 100).toFixed(1)}% 0 0)`;
    if (clip !== shown) { fill.style.clipPath = clip; shown = clip; }   // nothing to redraw while paused
    requestAnimationFrame(paint);
  };

  bridge?.onUpdate(u => {
    const changed = !last || u.text !== last.text;
    last = u; at = performance.now();
    if (changed) {
      const text = u.text || u.hint || '';
      base.textContent = text; fill.textContent = u.words?.length ? text : '';
      sub.textContent = u.sub || '';
      line.classList.remove('in'); void line.offsetWidth; line.classList.add('in');
      document.body.classList.toggle('empty', !text);
    }
    if (u.colours?.length) {
      document.body.style.setProperty('--c1', u.colours[0]);
      document.body.style.setProperty('--c2', u.colours[1] || u.colours[0]);
    }
    document.body.classList.toggle('paused', !u.playing);
  });
  bridge?.onState(s => {
    locked = !!s.locked; scale = s.scale || 1;
    document.body.classList.toggle('locked', locked);
    document.body.style.setProperty('--scale', String(scale));
    lock.setAttribute('aria-pressed', String(locked));
    lock.title = lock.ariaLabel = locked ? '解锁（可拖动）' : '锁定（点击穿透）';
  });
  lock.addEventListener('click', () => bridge?.setLocked(!locked));
  $('smaller').addEventListener('click', () => bridge?.setScale(scale - 0.1));
  $('larger').addEventListener('click', () => bridge?.setScale(scale + 0.1));
  $('close').addEventListener('click', () => bridge?.close());
  // Locked, the window lets clicks through; over the lock button it takes them,
  // so it can always be unlocked.
  lock.addEventListener('mouseenter', () => bridge?.setHoverControls(true));
  lock.addEventListener('mouseleave', () => bridge?.setHoverControls(false));
  requestAnimationFrame(paint);
}

if (typeof document !== 'undefined') start();
