// 歌词卡片: one lyric line as a picture to paste into a chat, drawn on a canvas
// in the song's colours with its cover. The line-breaking is free of the DOM so
// it can be unit-tested; drawing needs a 2D canvas context.

/**
 * Splits text into lines no wider than maxWidth, as measured by measure(str).
 * Latin words stay whole; CJK text may break between any two characters, but
 * never leaves closing punctuation at the start of a line. At most maxLines;
 * the last kept line ends with "…" when text was cut.
 */
export function wrapText(text, maxWidth, measure, maxLines = 6) {
  const tokens = String(text || '').trim().match(/[A-Za-z0-9'’\-.,!?;:]+\s*|\s+|./gu) || [];
  const lines = [];
  let cur = '';
  for (const tok of tokens) {
    const next = cur + tok;
    if (!cur || measure(next.trimEnd()) <= maxWidth) { cur = next; continue; }
    // Closing punctuation stays with the word before it.
    if (/^[，。、！？；：,.!?;:）)」』”’]/u.test(tok)) { cur = next; continue; }
    lines.push(cur.trimEnd());
    cur = tok.trimStart();
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && measure(last + '…') > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = last + '…';
  return kept;
}

/**
 * Draws the card. opts: { line, sub, title, artist, colours: [c1, c2], cover (an
 * Image that has loaded, or null) }. The canvas is 1080 wide; its height fits the text.
 */
export function drawLyricCard(canvas, { line, sub = '', title = '', artist = '', colours = [], cover = null }) {
  const W = 1080, PAD = 96;
  const c1 = colours[0] || '#7c6cff', c2 = colours[1] || '#3fb8ff';
  const g = canvas.getContext('2d');
  const font = (size, weight = 600) => `${weight} ${size}px -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
  g.font = font(64);
  const lineRows = wrapText(line, W - PAD * 2, s => g.measureText(s).width, 6);
  g.font = font(36, 400);
  const subRows = sub ? wrapText(sub, W - PAD * 2, s => g.measureText(s).width, 3) : [];
  const H = Math.max(1080, PAD * 2 + 200 + lineRows.length * 88 + (subRows.length ? 40 + subRows.length * 52 : 0) + 160);
  canvas.width = W; canvas.height = H;

  // Background: the song's two colours, darkened, with the cover blurred over it.
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, c1); bg.addColorStop(1, c2);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (cover) {
    g.save(); g.filter = 'blur(60px) saturate(140%)'; g.globalAlpha = 0.55;
    const s = Math.max(W, H) * 1.3;
    g.drawImage(cover, (W - s) / 2, (H - s) / 2, s, s);
    g.restore();
  }
  // Darker towards the bottom so the footer reads; a soft light top-left.
  const shade = g.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(8,4,18,0.18)'); shade.addColorStop(1, 'rgba(8,4,18,0.62)');
  g.fillStyle = shade; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.2, H * 0.15, 0, W * 0.2, H * 0.15, W * 0.8);
  glow.addColorStop(0, 'rgba(255,255,255,0.16)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);

  // Quote mark, the line, its translation: centred in the space above the footer.
  const block = 160 + lineRows.length * 88 + (subRows.length ? 40 + subRows.length * 52 : 0);
  let y = Math.max(PAD, (H - PAD - 140 - block) / 2) + 120;
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = font(160, 700); g.textBaseline = 'alphabetic';
  g.fillText('“', PAD - 8, y);
  y += 40;
  g.fillStyle = '#fff'; g.font = font(64);
  g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowBlur = 24;
  for (const row of lineRows) { y += 88; g.fillText(row, PAD, y); }
  g.shadowBlur = 0;
  if (subRows.length) {
    y += 40; g.fillStyle = 'rgba(255,255,255,0.72)'; g.font = font(36, 400);
    for (const row of subRows) { y += 52; g.fillText(row, PAD, y); }
  }

  // Footer: cover, title — artist, and the app's name.
  const fy = H - PAD - 96;
  if (cover) {
    g.save(); g.beginPath(); g.roundRect(PAD, fy, 96, 96, 16); g.clip();
    g.drawImage(cover, PAD, fy, 96, 96); g.restore();
  }
  const tx = cover ? PAD + 124 : PAD;
  g.fillStyle = '#fff'; g.font = font(36);
  g.fillText(wrapText(title, W - tx - PAD - 160, s => g.measureText(s).width, 1)[0] || '', tx, fy + 42);
  g.fillStyle = 'rgba(255,255,255,0.65)'; g.font = font(30, 400);
  g.fillText(wrapText(artist, W - tx - PAD - 160, s => g.measureText(s).width, 1)[0] || '', tx, fy + 84);
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.font = font(28, 600); g.textAlign = 'right';
  g.fillText('Nebula', W - PAD, fy + 84);
  g.textAlign = 'left';
  return canvas;
}
