// Editing the play queue: remove a song, move one, or clear everything but the
// song that is playing. Each returns a new list and where the playing song
// ended up, so the player keeps playing the same song whatever moves.

/** Removes song i. The playing song itself is not removed this way. */
export function removeAt(list, current, i) {
  if (i < 0 || i >= list.length || i === current) return { list: [...list], current };
  const next = list.filter((_, k) => k !== i);
  return { list: next, current: i < current ? current - 1 : current };
}

/** Moves the song at `from` so it sits at index `to` afterwards. */
export function moveItem(list, current, from, to) {
  const n = list.length;
  if (from < 0 || from >= n) return { list: [...list], current };
  to = Math.max(0, Math.min(n - 1, to));
  if (to === from) return { list: [...list], current };
  const next = [...list];
  const [song] = next.splice(from, 1);
  next.splice(to, 0, song);
  let cur = current;
  if (current === from) cur = to;
  else if (from < current && to >= current) cur = current - 1;
  else if (from > current && to <= current) cur = current + 1;
  return { list: next, current: cur };
}

/** Keeps only the playing song (or empties the queue when nothing plays). */
export function clearExceptCurrent(list, current) {
  if (current < 0 || current >= list.length) return { list: [], current: -1 };
  return { list: [list[current]], current: 0 };
}
