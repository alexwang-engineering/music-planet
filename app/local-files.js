// 本地音乐: play songs from the computer, dropped onto the window or picked with
// 本地文件… in the queue. Title, artist, album, cover and lyrics come from the
// file's own tags (ID3v2 in MP3s, Vorbis comments in FLAC), or from the file name,
// and a .lrc file with the same name brings timed lyrics.

const AUDIO_EXT = /\.(mp3|flac|m4a|aac|wav|ogg|oga|opus|webm)$/i;
const LYRIC_EXT = /\.lrc$/i;

export const isAudioFile = (f) => !!f && (AUDIO_EXT.test(f.name || '') || /^audio\//.test(f.type || ''));
export const isLyricFile = (f) => !!f && LYRIC_EXT.test(f.name || '');
export const isLocalId = (id) => typeof id === 'string' && id.startsWith('local:');

const baseName = (name) => String(name || '').replace(/\.[^.\/\\]+$/, '');

/** "03. 周杰伦 - 晴天.mp3" → { name: '晴天', artist: '周杰伦' }. */
export function titleFromFilename(fileName) {
  let s = baseName(fileName).replace(/_/g, ' ').trim();
  s = s.replace(/^\d{1,3}\s*(?:[.\-–_)]\s*|\s+)(?=\S)/, '');   // leading track number
  const parts = s.split(/\s+[-–—]\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) return { name: parts.slice(1).join(' - ').trim(), artist: parts[0].trim() };
  return { name: s || String(fileName || ''), artist: '' };
}

/** Pairs each audio file with the .lrc of the same name (case ignored), if one came along. */
export function pairLyrics(files) {
  const lrc = new Map();
  for (const f of files) if (isLyricFile(f)) lrc.set(baseName(f.name).toLowerCase(), f);
  return files.filter(isAudioFile).map(file => ({ file, lrc: lrc.get(baseName(file.name).toLowerCase()) || null }));
}

// ── text decoding ───────────────────────────────────────────────────
const latin1 = new TextDecoder('latin1');
let gbk = null;
try { gbk = new TextDecoder('gb18030'); } catch (_) { /* no full ICU */ }
/**
 * ID3 "ISO-8859-1" text. Old Chinese MP3s put GBK bytes in it, so bytes that are
 * not plain ASCII are read as UTF-8 when valid, else as GB18030.
 */
export function decodeLegacy(bytes) {
  if (bytes.every(b => b < 0x80)) return latin1.decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (_) { /* not UTF-8 */ }
  return gbk ? gbk.decode(bytes) : latin1.decode(bytes);
}
function decodeText(enc, bytes) {
  let s;
  if (enc === 1 || enc === 2) {
    let le = enc === 1, start = 0;
    if (enc === 1 && bytes.length >= 2) {
      if (bytes[0] === 0xFE && bytes[1] === 0xFF) { le = false; start = 2; }
      else if (bytes[0] === 0xFF && bytes[1] === 0xFE) { le = true; start = 2; }
    }
    s = new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(bytes.subarray(start, start + ((bytes.length - start) & ~1)));
  } else if (enc === 3) s = new TextDecoder('utf-8').decode(bytes);
  else s = decodeLegacy(bytes);
  // ID3v2.4 separates several values with NUL; trailing NULs are padding.
  return s.replace(/\0+$/, '').split('\0').filter(Boolean).join(' / ').trim();
}
/** End of a NUL-terminated string in the given encoding (index of the terminator). */
function textEnd(bytes, at, enc) {
  if (enc === 1 || enc === 2) {
    for (let i = at; i + 1 < bytes.length; i += 2) if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    return bytes.length;
  }
  const i = bytes.indexOf(0, at);
  return i < 0 ? bytes.length : i;
}
const nulLen = (enc) => (enc === 1 || enc === 2 ? 2 : 1);

// ── ID3v2 ───────────────────────────────────────────────────────────
const synchsafe = (b, i) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);
const be32 = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
function unsync(bytes) {
  const out = []; for (let i = 0; i < bytes.length; i++) { out.push(bytes[i]); if (bytes[i] === 0xFF && bytes[i + 1] === 0x00) i++; }
  return Uint8Array.from(out);
}
/** Total size of an ID3v2 tag from its 10-byte header, or 0 if there is none. */
export function id3Size(head) {
  if (!head || head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0;
  return 10 + synchsafe(head, 6) + (head[5] & 0x10 ? 10 : 0);
}

/** { name, artist, album, lyric, picture: { mime, bytes } } from an ID3v2 tag (missing fields left out). */
export function readId3(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const size = id3Size(b);
  if (!size) return {};
  const ver = b[3], flags = b[5];
  let body = b.subarray(10, Math.min(b.length, size));
  if (ver < 4 && flags & 0x80) body = unsync(body);
  let p = 0;
  if (flags & 0x40) p = ver === 4 ? synchsafe(body, 0) : be32(body, 0) + 4;
  const out = {};
  const idLen = ver === 2 ? 3 : 4, headLen = ver === 2 ? 6 : 10;
  while (p + headLen <= body.length) {
    const id = latin1.decode(body.subarray(p, p + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break;   // padding
    const len = ver === 2 ? (body[p + 3] << 16) | (body[p + 4] << 8) | body[p + 5]
      : ver === 4 ? synchsafe(body, p + 4) : be32(body, p + 4);
    const fflags = ver === 2 ? 0 : body[p + 9];
    let f = body.subarray(p + headLen, p + headLen + len);
    p += headLen + len;
    if (!len || f.length < len) continue;
    if (ver === 4) {
      if (fflags & 0x0C) continue;                       // compressed / encrypted
      if (fflags & 0x01) f = f.subarray(4);              // data length indicator
      if (fflags & 0x02) f = unsync(f);
    }
    const enc = f[0];
    const text = () => decodeText(enc, f.subarray(1));
    if (id === 'TIT2' || id === 'TT2') out.name ??= text();
    else if (id === 'TPE1' || id === 'TP1') out.artist ??= text();
    else if (id === 'TAL' || id === 'TALB') out.album ??= text();
    else if (id === 'TLEN' || id === 'TLE') { const ms = Number(text()); if (ms > 0) out.ms ??= ms; }
    else if (id === 'USLT' || id === 'ULT') {
      const d = textEnd(f, 4, enc);
      out.lyric ??= decodeText(enc, f.subarray(d + nulLen(enc)));
    } else if ((id === 'APIC' || id === 'PIC') && !out.picture) {
      let q, mime;
      if (id === 'PIC') { mime = /png/i.test(latin1.decode(f.subarray(1, 4))) ? 'image/png' : 'image/jpeg'; q = 4; }
      else { const m = f.indexOf(0, 1); mime = latin1.decode(f.subarray(1, m)) || 'image/jpeg'; q = m + 1; }
      q += 1;                                             // picture type
      q = textEnd(f, q, enc) + nulLen(enc);               // description
      if (!mime.includes('/')) mime = `image/${mime.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
      if (q < f.length) out.picture = { mime, bytes: f.slice(q) };
    }
  }
  for (const k of ['name', 'artist', 'album', 'lyric']) if (!out[k]) delete out[k];
  return out;
}

// ── FLAC ────────────────────────────────────────────────────────────
/** Same fields from FLAC metadata blocks (STREAMINFO, VORBIS_COMMENT, PICTURE). */
export function readFlac(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (latin1.decode(b.subarray(0, 4)) !== 'fLaC') return {};
  const out = {}, utf8 = new TextDecoder('utf-8');
  let p = 4;
  while (p + 4 <= b.length) {
    const last = b[p] & 0x80, type = b[p] & 0x7f, len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
    const blk = b.subarray(p + 4, p + 4 + len);
    p += 4 + len;
    if (type === 0 && blk.length >= 18) {
      const rate = (blk[10] << 12) | (blk[11] << 4) | (blk[12] >> 4);
      const total = (blk[13] & 0x0f) * 2 ** 32 + be32(blk, 14);
      if (rate && total) out.ms = Math.round(total / rate * 1000);
    } else if (type === 4 && blk.length >= 8) {
      const le32 = (i) => (blk[i] | (blk[i + 1] << 8) | (blk[i + 2] << 16)) + blk[i + 3] * 2 ** 24;
      let q = 4 + le32(0);
      const n = le32(q); q += 4;
      for (let i = 0; i < n && q + 4 <= blk.length; i++) {
        const l = le32(q); const kv = utf8.decode(blk.subarray(q + 4, q + 4 + l)); q += 4 + l;
        const eq = kv.indexOf('='); if (eq < 0) continue;
        const key = kv.slice(0, eq).toUpperCase(), val = kv.slice(eq + 1).trim();
        if (!val) continue;
        if (key === 'TITLE') out.name ??= val;
        else if (key === 'ARTIST') out.artist = out.artist ? `${out.artist} / ${val}` : val;
        else if (key === 'ALBUM') out.album ??= val;
        else if (key === 'LYRICS' || key === 'UNSYNCEDLYRICS') out.lyric ??= val;
      }
    } else if (type === 6 && !out.picture && blk.length > 32) {
      let q = 4; const ml = be32(blk, q); const mime = latin1.decode(blk.subarray(q + 4, q + 4 + ml)); q += 4 + ml;
      const dl = be32(blk, q); q += 4 + dl + 16;
      const n = be32(blk, q); q += 4;
      if (q + n <= blk.length) out.picture = { mime: mime || 'image/jpeg', bytes: blk.slice(q, q + n) };
    }
    if (last) break;
  }
  return out;
}

/**
 * The tag bytes at the start of a file, read with read(start, end) → Promise<Uint8Array>,
 * without loading the whole song: the ID3 tag's own length, or FLAC's metadata blocks.
 */
export async function readTagBytes(read, fileSize, { max = 16 << 20 } = {}) {
  const head = await read(0, Math.min(fileSize, 10));
  const id3 = id3Size(head);
  if (id3) return read(0, Math.min(fileSize, id3, max));
  if (latin1.decode(head.subarray(0, 4)) !== 'fLaC') return head;
  let p = 4;
  for (let i = 0; i < 64 && p + 4 <= fileSize && p < max; i++) {
    const h = await read(p, p + 4);
    if (h.length < 4) break;
    p += 4 + ((h[1] << 16) | (h[2] << 8) | h[3]);
    if (h[0] & 0x80) break;
  }
  return read(0, Math.min(fileSize, p, max));
}

export function readTags(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return id3Size(b) ? readId3(b) : readFlac(b);
}

/** Lyrics usable as timed LRC: from a .lrc file, else tag lyrics that carry [mm:ss] stamps. */
export function timedLyric(lrcText, tagLyric) {
  const timed = (s) => typeof s === 'string' && /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(s);
  if (timed(lrcText)) return lrcText;
  if (timed(tagLyric)) return tagLyric;
  return '';
}

/** A queue entry for a local file, shaped like NetEase's songs so every list can show it. */
export function localSong({ n, fileName, tags = {}, picUrl = '', ms = 0 }) {
  const guess = titleFromFilename(fileName);
  const artist = tags.artist || guess.artist;
  return {
    id: `local:${n}`,
    name: tags.name || guess.name,
    ar: artist ? artist.split(' / ').filter(Boolean).map(name => ({ name })) : [{ name: '本地音乐' }],
    al: { name: tags.album || '', picUrl },
    dt: Math.round(ms || tags.ms || 0),
    local: true,
  };
}
