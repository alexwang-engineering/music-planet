// Values the player keeps in localStorage between runs.
//
// A value that no longer reads back (a write cut short when the app was killed,
// a format from an older version, a hand edit) is treated as not saved: one bad
// key must not stop the player from starting, which it did when the restore code
// threw before the library and the play buttons were set up.

/** Parsed JSON at `key`, or `fallback` when it is missing, unreadable or fails `ok`. */
export function readSaved(key, fallback, ok = () => true, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(key);
    if (raw == null) return fallback;
    const value = JSON.parse(raw);
    return value != null && ok(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** A plain object (not an array, not null). */
export const isRecord = v => typeof v === 'object' && v !== null && !Array.isArray(v);
