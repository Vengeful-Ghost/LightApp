export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// h: 0-360, s/v: 0-1
export function hsvToRgb(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

export function rgbToHsv([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}

export const toHex = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');

export function fromHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export const css = (rgb) => `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;

export const mix = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));

const NAMES = [[15, 'Red'], [40, 'Orange'], [68, 'Yellow'], [160, 'Green'], [195, 'Cyan'], [255, 'Blue'], [290, 'Purple'], [335, 'Pink'], [360, 'Red']];

export function colorName(rgb) {
  const [h, s, v] = rgbToHsv(rgb);
  if (v < 0.08) return 'Black';
  if (s < 0.15) return 'White';
  const name = NAMES.find(([max]) => h < max)[1];
  return s < 0.5 ? `Soft ${name.toLowerCase()}` : name;
}
