// 最近播放: this computer's plays merged with the account's own record from
// NetEase (/record/recent/song), so a song played on the phone shows here too,
// newest first. 清除 and 从最近播放中删除 hide records up to that moment, since
// NetEase's record itself can't be edited.

import { normaliseSong } from './discover.js';

/** NetEase's recent-play list → [{ song, at, device }], skipping banned songs. */
export function remoteRecent(body) {
  const list = body?.data?.list || [];
  const out = [];
  for (const item of list) {
    if (item?.banned) continue;
    const song = normaliseSong(item?.data);
    if (!song) continue;
    out.push({ song, at: Number(item.playTime) || 0, device: item.multiTerminalInfo?.osText || '' });
  }
  return out;
}

/**
 * One list, newest first, each song once. Local entries without a time (saved by
 * older versions) keep their order, just after anything timed later than now - 1 day.
 * hidden: { [id]: ms } hides plays at or before that time; clearedAt hides all such plays.
 */
export function mergeHistory(local, remote, { clearedAt = 0, hidden = {}, max = 50, now = Date.now() } = {}) {
  const entries = [];
  (local || []).forEach((s, i) => entries.push({ song: s, at: Number(s.at) || (now - 86400000 - i * 1000), device: '', local: true }));
  for (const r of remote || []) entries.push({ ...r, local: false });
  entries.sort((a, b) => b.at - a.at);
  const seen = new Set(), out = [];
  for (const e of entries) {
    const id = String(e.song.id);
    if (seen.has(id)) continue;
    if (e.at <= clearedAt || e.at <= (Number(hidden[id]) || 0)) continue;
    seen.add(id);
    // A record from NetEase newer than any play here was played on another device.
    out.push({ ...e.song, at: e.at, device: e.local ? '' : e.device });
    if (out.length >= max) break;
  }
  return out;
}

/** "iPhone" or "Android" etc. for the row label; nothing for this computer's own plays. */
export function deviceLabel(device) {
  const d = String(device || '').trim();
  if (!d || /^(pc|web|mac|windows|电脑|网页)/i.test(d)) return '';
  return d.length > 10 ? d.slice(0, 10) : d;
}

/**
 * 接力: the song last played on another device (a phone), when that was after this
 * computer last played and recently enough to still be "what I was listening to".
 * remote: remoteRecent() entries. Returns { song, at, device } or null.
 */
export function handoffCandidate(remote, { localAt = 0, seenAt = 0, now = Date.now(), maxAge = 6 * 3600e3 } = {}) {
  let best = null;
  for (const r of remote || []) if (!best || r.at > best.at) best = r;
  if (!best || !deviceLabel(best.device)) return null;   // newest play was on this computer (or a PC)
  if (best.at <= localAt || best.at <= seenAt || now - best.at > maxAge || best.at > now + 60e3) return null;
  return best;
}
