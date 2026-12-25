// sRGB <-> OKLab conversions and the helpers built on them. OKLab keeps lightness and hue
// perceptual, so a colour can be moved along one of them without the others drifting.
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const toLinear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const toGamma = value => value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

export function hexToRgb(hex) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
}

export function rgbToHex(rgb) {
  return '#' + rgb.map(value => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function rgbToOklab([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(value => toLinear(value / 255));
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

// Linear sRGB channels in 0..1; values outside that range mean the color is out of gamut.
function oklabToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function oklabToRgb(lab) {
  return oklabToLinear(lab).map(value => toGamma(clamp(value, 0, 1)) * 255);
}

export function inGamut(lab) {
  return oklabToLinear(lab).every(value => value >= -0.0005 && value <= 1.0005);
}

export function fromLch(L, C, h) {
  return [L, C * Math.cos(h), C * Math.sin(h)];
}

// Lowers chroma until the color fits sRGB, keeping lightness and hue.
export function fitGamut(L, C, h) {
  let low = 0;
  let high = C;
  if (inGamut(fromLch(L, C, h))) return fromLch(L, C, h);
  for (let step = 0; step < 24; step++) {
    const mid = (low + high) / 2;
    if (inGamut(fromLch(L, mid, h))) low = mid; else high = mid;
  }
  return fromLch(L, low, h);
}

export function luminance(rgb) {
  const [r, g, b] = rgb.map(value => toLinear(clamp(value, 0, 255) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(first, second) {
  const a = luminance(hexToRgb(first));
  const b = luminance(hexToRgb(second));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function mixOklab(first, second, amount) {
  const a = rgbToOklab(hexToRgb(first));
  const b = rgbToOklab(hexToRgb(second));
  return rgbToHex(oklabToRgb(a.map((value, index) => value + (b[index] - value) * amount)));
}

// OKLCh of a #RRGGBB colour: lightness 0..1, chroma, hue in radians.
export function hexToOklch(hex) {
  const [L, a, b] = rgbToOklab(hexToRgb(hex));
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

// The #RRGGBB colour nearest to an OKLCh one that fits sRGB: chroma gives way, lightness and hue stay.
export function oklchToHex(L, C, h) {
  return rgbToHex(oklabToRgb(fitGamut(L, C, h)));
}
