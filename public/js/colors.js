// Colours taken from pictures and the colours of the whole panel.
function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
// Up to three leading colours, strongest first. An empty list means the picture is grey.
export function pictureColors(img) {
  try {
    const n = 32, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    const bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const chroma = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
      if (chroma < 0.12) continue;
      const bin = bins[Math.floor(toHsl(d[i], d[i + 1], d[i + 2])[0] / 30) % 12], w = chroma ** 1.5;
      bin.w += w; bin.r += d[i] * w; bin.g += d[i + 1] * w; bin.b += d[i + 2] * w;
    }
    return bins.filter((b) => b.w > 4).sort((a, b) => b.w - a.w).slice(0, 3)
      .map((b) => `rgb(${Math.round(b.r / b.w)} ${Math.round(b.g / b.w)} ${Math.round(b.b / b.w)})`);
  } catch { return []; }
}

// Square icons are a logo on a plain plate. Gives the plate's colour, or null when the edge is see-through or patterned.
export function plateColor(img) {
  try {
    const n = 48, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, at = (x, y) => d.slice((y * n + x) * 4, (y * n + x) * 4 + 4), a = 5, b = n - 6;
    const ring = [];
    for (let i = a; i <= b; i++) ring.push(at(i, a), at(i, b), at(a, i), at(b, i));
    if (ring.some((p) => p[3] < 250)) return null;
    const mid = [0, 1, 2].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
    if (ring.some((p) => Math.abs(p[0] - mid[0]) + Math.abs(p[1] - mid[1]) + Math.abs(p[2] - mid[2]) > 36)) return null;
    return `rgb(${mid.map(Math.round).join(' ')})`;
  } catch { return null; }
}

export const THEMES = {
  music: ['Podle hudby', null], sky: ['Podle denní doby', null],
  coral: ['Korál', ['#ff7d5c', '#d6496f', '#6a3f8f']], honey: ['Med', ['#f2b13c', '#c96a2b', '#6b3f5c']],
  sage: ['Šalvěj', ['#7fc08a', '#3f8f86', '#3b5a7a']], lagoon: ['Laguna', ['#3fc1c9', '#2f7fbf', '#354a9c']],
  iris: ['Kosatec', ['#8f8cf5', '#b36fd6', '#3f5fb5']], rose: ['Růže', ['#f58fb0', '#b85a9e', '#4f4a9a']],
  graphite: ['Grafit', ['#9aa3ad', '#6f7883', '#4c545e']],
};
export function skyColors(h = new Date().getHours()) {
  if (h < 5 || h >= 21) return ['#6f86e8', '#31508f', '#3a2f6b'];
  if (h < 8) return ['#ff9f7a', '#c96a9a', '#4f6fc0'];
  if (h < 16) return ['#5fb4f2', '#3f86d0', '#3fa7a0'];
  return ['#ff8a5c', '#b84f7f', '#4a3f95'];
}
export function useColors(list) { list.forEach((c, i) => document.documentElement.style.setProperty('--c' + (i + 1), c)); }
