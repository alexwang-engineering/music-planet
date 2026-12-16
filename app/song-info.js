// 歌曲信息: the facts about one song, as rows for a small sheet. Pure (no DOM), so it is tested.

const pad = n => String(n).padStart(2, '0');

/** 3:07, or 1:02:05 past an hour. */
export function clock(ms) {
  const s = Math.round((Number(ms) || 0) / 1000);
  if (s <= 0) return '';
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** 4.2 MB; '' when unknown. */
export function megabytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '';
  const mb = n / 1048576;
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** 320 kbps; 1411 kbps; '' when unknown. */
export function kbps(br) {
  const n = Math.round((Number(br) || 0) / 1000);
  return n > 0 ? `${n} kbps` : '';
}

// NetEase's /song/detail lists each quality it has as its own key, best first.
const QUALITIES = [
  ['hr', 'Hi-Res'], ['sq', '无损'], ['h', '极高'], ['m', '较高'], ['l', '标准'],
];

/** The qualities NetEase has for this song, best first: ['Hi-Res', '无损', '极高', …]. */
export function qualitiesOf(detail) {
  return QUALITIES.filter(([k]) => detail?.[k] && (detail[k].br || detail[k].size)).map(([, label]) => label);
}

/** 免费 / 会员 / 需购买专辑, from the song's fee. Unknown fees say nothing. */
export function feeLabel(fee) {
  return { 0: '免费', 8: '免费', 1: 'VIP 会员', 4: '需购买专辑' }[fee] || '';
}

/** 2003-07-31 (local date); '' for none (NetEase uses 0 for unknown). */
export function releaseDate(ms) {
  const n = Number(ms) || 0;
  if (n <= 0) return '';
  const d = new Date(n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The rows of the sheet, in order. `song` is the list's copy (name, ar, al, dt);
 * `detail` is /song/detail's (optional, adds date, qualities, aliases, popularity);
 * `stream` is what is playing now for this song: { label, br, size, type }.
 * Rows with nothing to say are left out.
 */
export function songFacts(song, detail = null, stream = null) {
  const s = { ...(song || {}), ...(detail || {}) };
  const rows = [];
  const add = (label, value) => { if (value) rows.push({ label, value: String(value) }); };
  const also = [...(s.alia || []), ...(s.tns || [])].filter(Boolean);
  add('歌名', also.length ? `${s.name || ''}（${also.join(' / ')}）` : s.name);
  add('歌手', (s.ar || s.artists || []).map(a => a.name).filter(Boolean).join(' / '));
  add('专辑', (s.al || s.album)?.name);
  add('时长', clock(s.dt || s.duration));
  add('发行', releaseDate(s.publishTime));
  if (stream) add('正在播放', [stream.label, kbps(stream.br), (stream.type || '').toUpperCase(), megabytes(stream.size)].filter(Boolean).join(' · '));
  add('网易云音质', qualitiesOf(detail).join(' · '));
  add('版权', s.local ? '' : feeLabel(s.fee));
  if (s.pop > 0) add('热度', `${Math.round(s.pop)} / 100`);
  if (s.local) add('来源', '电脑上的文件');
  else if (s.id != null) add('歌曲 ID', s.id);
  return rows;
}
