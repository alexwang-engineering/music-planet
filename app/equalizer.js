// 音效: a five-band equaliser with presets. The bands are Web Audio
// BiquadFilterNodes on the output path (after the analysers, so the visuals
// still follow the music itself). The response maths here mirrors what those
// nodes do, so the curve in the panel can be drawn before audio starts.

export const EQ_BANDS = [
  { type: 'lowshelf', freq: 80, label: '80' },
  { type: 'peaking', freq: 250, q: 1, label: '250' },
  { type: 'peaking', freq: 1000, q: 1, label: '1k' },
  { type: 'peaking', freq: 3500, q: 1, label: '3.5k' },
  { type: 'highshelf', freq: 10000, label: '10k' },
];

export const EQ_PRESETS = [
  { id: 'flat', label: '原声', gains: [0, 0, 0, 0, 0], hint: '不做任何处理' },
  { id: 'bass', label: '低音增强', gains: [6, 3, 0, 0, 0], hint: '鼓和贝斯更饱满' },
  { id: 'vocal', label: '人声', gains: [-2, -1, 2, 3, 1], hint: '歌声更靠前、更清楚' },
  { id: 'pop', label: '流行', gains: [2, 1, -1, 2, 3], hint: '低音和高音都提一点' },
  { id: 'rock', label: '摇滚', gains: [4, 2, -2, 2, 4], hint: '鼓更有力，吉他更亮' },
  { id: 'electronic', label: '电子', gains: [5, 2, 0, 1, 4], hint: '低频更重，高频更闪' },
  { id: 'acoustic', label: '原木', gains: [2, 0, 0, 1, 3], hint: '吉他、钢琴更通透' },
  { id: 'soft', label: '轻柔', gains: [-1, 0, 0, -2, -4], hint: '高音收一点，适合夜里和长时间听' },
];

/** The preset with this id, or 原声. */
export function presetById(id) {
  return EQ_PRESETS.find(p => p.id === id) || EQ_PRESETS[0];
}

/**
 * Headroom: boosting a band can push loud songs past full scale, so the signal
 * is turned down by half the largest boost first (a 6 dB bass boost → −3 dB).
 */
export function preampDb(gains) {
  const top = Math.max(0, ...gains.map(g => Number(g) || 0));
  return top ? -top / 2 : 0;
}

// Biquad coefficients as the Web Audio spec defines them (RBJ cookbook, S = 1 for shelves).
function coefficients(band, gainDb, sampleRate) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = 2 * Math.PI * band.freq / sampleRate;
  const cos = Math.cos(w0), sin = Math.sin(w0);
  if (band.type === 'peaking') {
    const alpha = sin / (2 * (band.q || 1));
    return [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A];
  }
  const alpha = sin / 2 * Math.SQRT2, s = 2 * Math.sqrt(A) * alpha;
  if (band.type === 'lowshelf') {
    return [
      A * ((A + 1) - (A - 1) * cos + s), 2 * A * ((A - 1) - (A + 1) * cos), A * ((A + 1) - (A - 1) * cos - s),
      (A + 1) + (A - 1) * cos + s, -2 * ((A - 1) + (A + 1) * cos), (A + 1) + (A - 1) * cos - s,
    ];
  }
  return [
    A * ((A + 1) + (A - 1) * cos + s), -2 * A * ((A - 1) + (A + 1) * cos), A * ((A + 1) + (A - 1) * cos - s),
    (A + 1) - (A - 1) * cos + s, 2 * ((A - 1) - (A + 1) * cos), (A + 1) - (A - 1) * cos - s,
  ];
}

function magnitude([b0, b1, b2, a0, a1, a2], w) {
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2);
  const dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
  return Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
}

/** The whole chain's gain in dB at `freq` (without the preamp). */
export function responseDb(gains, freq, sampleRate = 48000) {
  const w = 2 * Math.PI * freq / sampleRate;
  let mag = 1;
  EQ_BANDS.forEach((band, i) => { if (gains[i]) mag *= magnitude(coefficients(band, gains[i], sampleRate), w); });
  return 20 * Math.log10(mag);
}

/**
 * An SVG path of the response from 20 Hz to 20 kHz (log scale) in a w × h box,
 * ±`range` dB from the middle line.
 */
export function curvePath(gains, w, h, range = 7, steps = 60) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const f = 20 * Math.pow(1000, i / steps);
    const db = Math.max(-range, Math.min(range, responseDb(gains, f)));
    pts.push(`${(i / steps * w).toFixed(1)},${(h / 2 - db / range * (h / 2 - 2)).toFixed(1)}`);
  }
  return 'M' + pts.join(' L');
}

// 自定义: the listener's own five gains, tweaked from wherever they started.
export const CUSTOM_ID = 'custom';
export const CUSTOM_RANGE = 12;   // ±dB per band

/** Five finite gains within ±12 dB, in half-dB steps; anything else counts as 0. */
export function cleanGains(gains) {
  return EQ_BANDS.map((_, i) => {
    const g = Number(Array.isArray(gains) ? gains[i] : 0);
    if (!Number.isFinite(g)) return 0;
    return Math.round(Math.max(-CUSTOM_RANGE, Math.min(CUSTOM_RANGE, g)) * 2) / 2;
  });
}

const fmtDb = g => (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g);
/** A preset-shaped object for custom gains, with a hint naming the bands that moved. */
export function customPreset(gains) {
  const g = cleanGains(gains);
  const moved = EQ_BANDS.map((b, i) => (g[i] ? `${b.label} ${fmtDb(g[i])}` : '')).filter(Boolean);
  return { id: CUSTOM_ID, label: '自定义', gains: g, hint: moved.length ? moved.join(' · ') : '五段都在 0' };
}

/** The preset for an id, custom included. */
export function eqPreset(id, custom) {
  return id === CUSTOM_ID ? customPreset(custom) : presetById(id);
}

/** The dB range the curve shows: ±7, wider when a custom band goes further. */
export function curveRange(gains) {
  const top = Math.max(0, ...cleanGains(gains).map(Math.abs));
  return Math.max(7, Math.ceil(top) + 1);
}

/** How a band reads aloud and on screen: "80 Hz +3 dB". */
export function bandText(i, gain) {
  const b = EQ_BANDS[i];
  return `${b.label.endsWith('k') ? b.label.replace('k', ' kHz') : b.label + ' Hz'} ${fmtDb(gain) || '0'} dB`;
}
