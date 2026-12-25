import { clamp, hexToOklch, oklchToHex } from "./oklab.mjs";

const legacyAccents = new Set(["#CBE32B", "#C5C7C2", "#4EEBA2"]);
const colorPattern = /^#[\da-f]{6}$/i;

export function isHexColor(value) {
  return typeof value === "string" && colorPattern.test(value);
}
const forbiddenFontCharacters = /[\x00-\x1f\x7f;{}<>"'\\():]/;

// Perceptual lightness contrast, APCA (the constants of APCA-W3 0.0.98G-4g; see docs/third-party/apca.md).
// Returns Lc: positive for dark ink on a light fill, negative for light ink on a dark one, about
// -108 to 106. Unlike a luminance ratio it knows that light text on dark needs more difference, and
// that a mid-tone fill carries light ink better than dark. Compare magnitudes with contrastLc().
function screenLuminance(hex) {
  const coefficients = [0.2126729, 0.7151522, 0.072175];
  const y = [1, 3, 5].reduce((sum, index, channel) =>
    sum + (parseInt(hex.slice(index, index + 2), 16) / 255) ** 2.4 * coefficients[channel], 0);
  return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
}

export function lightnessContrast(ink, fill) {
  const text = screenLuminance(ink);
  const under = screenLuminance(fill);
  if (Math.abs(under - text) < 0.0005) return 0;
  if (under > text) {
    const value = (under ** 0.56 - text ** 0.57) * 1.14;
    return value < 0.1 ? 0 : (value - 0.027) * 100;
  }
  const value = (under ** 0.65 - text ** 0.62) * 1.14;
  return value > -0.1 ? 0 : (value + 0.027) * 100;
}

export function contrastLc(ink, fill) {
  return Math.abs(lightnessContrast(ink, fill));
}

// The APCA levels the palette rules use.
export const contrastLevels = {
  body: 75, // text that is read: titles, values, the words in a hint
  content: 60, // labels and icons of things that are pressed
  secondary: 45, // secondary text, status colours, the ink on an accent fill
  faint: 30, // the least any text may have: placeholders, inactive lines; and what marks a state
};

// `hex` scaled toward black in small steps until it has `level` contrast (Lc) on `against`.
export function readableOn(hex, against, level) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  let color = hex.toUpperCase();
  for (let step = 0; step <= 20 && contrastLc(color, against) < level; step++) {
    const factor = 1 - step * 0.04;
    color = "#" + channels.map(value => Math.round(value * factor).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  return color;
}

// `hex` made lighter in small steps, keeping its hue, until it has `level` contrast (Lc) on every
// fill in `against`. A colour that already has it is returned unchanged.
export function raisedOn(hex, against, level) {
  const [L, C, h] = hexToOklch(hex);
  let color = hex.toUpperCase();
  for (let step = 1; step <= 100 && against.some(fill => contrastLc(color, fill) < level); step++)
    color = oklchToHex(clamp(L + step * 0.01, 0, 1), C, h);
  return color;
}

// `hex` made darker, keeping its hue, until it has `level` contrast (Lc) on `against`. On light
// surfaces a colour only scaled toward black turns muddy, so the chroma grows with the darkening (up
// to `richer` times, within sRGB): the sage reads as a deeper sage, not as a grey-green.
export function deepenedOn(hex, against, level, richer = 1.3) {
  const [L, C, h] = hexToOklch(hex);
  let color = hex.toUpperCase();
  for (let step = 1; step <= 100 && contrastLc(color, against) < level; step++)
    color = oklchToHex(clamp(L - step * 0.01, 0, 1), C * Math.min(richer, 1 + step * 0.02), h);
  return color;
}

// The base roles: everything a palette has to supply. Every other colour in the shell is derived
// from these in derivedRoles(), so a palette taken from somewhere else (a wallpaper, a preset) only
// replaces this table and has to pass contrastProblems().
// The light palette carries the same sage tint as the dark one, so the two read as one family.
export const palettes = {
  dark: {
    surface: "#0D0F0D",
    surfaceRaised: "#191D18",
    surfaceOverlay: "#242A22",
    text: "#F2F4F1",
    textMuted: "#989F93",
    outline: "#2E352B",
    // Hints and explanations: one step up on the dark theme, leaning on its shadow.
    bubble: "#242A22",
    onBubble: "#F2F4F1",
    accent: "#869677",
    success: "#5BD99F",
    warning: "#F6B865",
    error: "#FF786B",
  },
  light: {
    surface: "#F9FAF7",
    surfaceRaised: "#EEF0EA",
    surfaceOverlay: "#E2E6DD",
    text: "#161A15",
    textMuted: "#555E51",
    outline: "#C3C9BD",
    // Hints and explanations: dark ink on the light theme.
    bubble: "#1C211B",
    onBubble: "#F2F4F1",
    accent: "#3E4A37",
    success: "#216E3A",
    warning: "#855500",
    error: "#A5231B",
  },
};

const tonalLevels = ["surface", "surfaceRaised", "surfaceOverlay"];

// Where the interface colours come from: "own", the user's own colour (the Pentad sage gives the
// built-in table above, any other colour grows a palette from itself), or "wallpaper", a palette grown
// from a colour of the current image (services/Wallpaper.qml keeps the accent on it).
export const paletteSources = Object.freeze(["own", "wallpaper"]);
// The Pentad sage: always first among the user's colours, and the one that keeps the built-in palette.
export const pentadAccent = "#869677";
// How many colours the user's list keeps besides the Pentad sage; the oldest one goes first.
export const savedAccentLimit = 8;

// The palette source of a theme document. Older documents have none, or "pentad" from before the
// user's own colour could grow a palette: both mean the user's own colour.
export function paletteSource(value) {
  return value === undefined || value === "pentad" ? "own" : value;
}

// The user's saved colours after picking `hex`: a new colour goes first, one already there keeps its
// place, so the row does not jump under the pointer. Upper case, no repeats, no Pentad sage (it is
// always shown first anyway) and at most savedAccentLimit, the oldest going first. A value that is not
// a colour adds nothing.
export function rememberAccent(saved, hex) {
  const result = [];
  for (const entry of Array.isArray(saved) ? saved : [])
    if (isHexColor(entry) && entry.toUpperCase() !== pentadAccent && result.indexOf(entry.toUpperCase()) < 0) result.push(entry.toUpperCase());
  const color = isHexColor(hex) ? hex.toUpperCase() : "";
  if (color && color !== pentadAccent && result.indexOf(color) < 0) result.unshift(color);
  return result.slice(0, savedAccentLimit);
}

// The chroma of the default sage accent: the built-in palettes carry this much hue in their neutrals.
const brandSeedChroma = 0.048;
// How far the neutrals may follow a seed: a grey seed gives grey neutrals, a vivid one at most a bit
// over twice the built-in tint, so a surface still reads as a surface and not as a coloured panel.
const maxTintScale = 2.2;
// Status colours lean toward the seed by at most this many degrees, so they sit in its light without
// losing what they mean.
const statusLean = 8 * Math.PI / 180;

function leanToward(hue, seedHue, limit) {
  let delta = seedHue - hue;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return hue + clamp(delta * 0.25, -limit, limit);
}

// The base roles grown from `seed`: every neutral keeps the lightness of its built-in counterpart, so
// the tonal steps and every contrast stay where the design put them, and takes the seed's hue with a
// chroma scaled by how colourful the seed is. The accent is the seed itself (resolveTheme adjusts it
// like any accent); status colours keep their meaning and only lean toward the seed.
export function seededPalette(seed, appearance) {
  if (!isHexColor(seed)) throw new TypeError("Invalid palette seed");
  const brand = palettes[appearance === "light" ? "light" : "dark"];
  const [, seedChroma, seedHue] = hexToOklch(seed);
  const scale = clamp(seedChroma / brandSeedChroma, 0, maxTintScale);
  const palette = {};
  for (const [role, hex] of Object.entries(brand)) {
    const [L, C, h] = hexToOklch(hex);
    if (role === "accent") palette[role] = seed.toUpperCase();
    else if (role === "success" || role === "warning" || role === "error") palette[role] = oklchToHex(L, C, leanToward(h, seedHue, statusLean));
    else palette[role] = oklchToHex(L, C * scale, seedHue);
  }
  // Equal OKLab lightness is not equal APCA contrast across hues, so the inks that sit near their
  // level are moved away from the surfaces, in lightness only, until they reach it again. The accent
  // gets the same on the dark theme (resolveTheme darkens it on the light one).
  const away = appearance === "light" ? -1 : 1;
  const reach = (hex, level) => {
    const [L, C, h] = hexToOklch(hex);
    let color = hex.toUpperCase();
    for (let step = 1; step <= 40 && tonalLevels.some(name => contrastLc(color, palette[name]) < level); step++)
      color = oklchToHex(clamp(L + away * step * 0.01, 0, 1), C, h);
    return color;
  };
  palette.textMuted = reach(palette.textMuted, contrastLevels.secondary);
  for (const status of ["success", "warning", "error"]) palette[status] = reach(palette[status], contrastLevels.secondary);
  if (appearance !== "light") palette.accent = reach(palette.accent, contrastLevels.faint);
  return palette;
}

// Foreground layers: the share of `text` laid over whatever is behind, so one value reads on every
// tonal level and in both appearances. These seven are the only strengths a fill may use.
export const layers = {
  wash: 0.03, // a resting fill that is barely there: a quiet chip, a placeholder key
  hover: 0.06,
  well: 0.08, // a resting fill that holds something: an icon disc, an empty cover, a hairline
  selected: 0.1,
  pressed: 0.12,
  track: 0.16, // the empty part of a switch, a slider, a step indicator
  handle: 0.24, // a scrollbar handle, a tick, a dashed drop outline
};

const strongInk = 0.8;

function channels(hex) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
}

// `hex` at `alpha`, as the #AARRGGBB string QML reads as a colour.
export function withAlpha(hex, alpha) {
  const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, "0");
  return ("#" + byte + hex.slice(1)).toUpperCase();
}

// What `hex` at `alpha` looks like over the opaque `under`.
export function composite(hex, alpha, under) {
  const below = channels(under);
  return "#" + channels(hex).map((value, index) => Math.round(value * alpha + below[index] * (1 - alpha))
    .toString(16).padStart(2, "0")).join("").toUpperCase();
}

// Of two inks, the one that reads better on `fill`.
export function inkOn(fill, first, second) {
  return contrastLc(first, fill) >= contrastLc(second, fill) ? first : second;
}

// The roles computed from the base ones. Inks and layers are `text` at a strength; the faint ink is
// the weakest strength that still has the faint level on every tonal level, so it differs per palette.
export function derivedRoles(base) {
  let faint = 0.35;
  const readable = strength => tonalLevels.every(level =>
    contrastLc(composite(base.text, strength, base[level]), base[level]) >= contrastLevels.faint);
  while (faint < 1 && !readable(faint)) faint = Math.round((faint + 0.05) * 100) / 100;
  const roles = {
    // Icons and the labels of things that are pressed: 80 % of the foreground.
    textStrong: withAlpha(base.text, strongInk),
    // The quietest ink that is still readable: disabled labels, inactive lines, placeholders.
    textFaint: withAlpha(base.text, faint),
    // The dim behind a modal window, and the colours of what is drawn over arbitrary screen content
    // (the screenshot tools, the magnifier): these do not follow the appearance.
    scrim: withAlpha("#000000", 0.5),
    shadow: "#000000",
    glass: withAlpha("#121417", 0.78),
    onGlass: "#FFFFFF",
    glassEdge: withAlpha("#000000", 0.45),
  };
  for (const name of Object.keys(layers))
    roles["layer" + name[0].toUpperCase() + name.slice(1)] = withAlpha(base.text, layers[name]);
  return roles;
}

// The contrast rules a palette has to keep, checked on all three tonal levels. Returns the rules
// that fail as text; an empty list means the palette is usable. The built-in palettes are tested
// against it, and a generated palette must be too before it is applied.
export function contrastProblems(tokens) {
  const problems = [];
  const need = (name, ink, fill, level) => {
    const got = contrastLc(ink, fill);
    if (got < level) problems.push(`${name}: Lc ${got.toFixed(1)} < ${level}`);
  };
  const faint = parseInt(tokens.textFaint.slice(1, 3), 16) / 255;
  for (const level of tonalLevels) {
    const fill = tokens[level];
    need(`text on ${level}`, tokens.text, fill, contrastLevels.body);
    need(`textStrong on ${level}`, composite(tokens.text, strongInk, fill), fill, contrastLevels.content);
    need(`textMuted on ${level}`, tokens.textMuted, fill, contrastLevels.secondary);
    need(`textFaint on ${level}`, composite(tokens.text, faint, fill), fill, contrastLevels.faint);
    for (const status of ["success", "warning", "error"]) need(`${status} on ${level}`, tokens[status], fill, contrastLevels.secondary);
    need(`accent on ${level}`, tokens.accent, fill, contrastLevels.faint);
  }
  need("onAccent on accent", tokens.onAccent, tokens.accent, contrastLevels.secondary);
  need("onBubble on bubble", tokens.onBubble, tokens.bubble, contrastLevels.body);
  return problems;
}

// How the surfaces attached to the bar move (logic/jelly.mjs holds what each style means).
export const motionStyles = Object.freeze(["jelly", "smooth"]);

export function resolveTheme(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new TypeError("Theme config must be an object");
  }
  const { appearance, accent, fontFamily, reducedMotion } = config;
  // Older theme documents have no style; they keep the one Pentad shipped with.
  const motionStyle = config.motionStyle === undefined ? motionStyles[0] : config.motionStyle;
  const palette = paletteSource(config.palette);
  if (appearance !== "dark" && appearance !== "light") {
    throw new TypeError("Invalid theme appearance");
  }
  if (typeof accent !== "string" || !colorPattern.test(accent)) {
    throw new TypeError("Invalid theme accent");
  }
  if (typeof fontFamily !== "string" || !fontFamily.trim() || fontFamily.length > 80
      || forbiddenFontCharacters.test(fontFamily)) {
    throw new TypeError("Invalid theme font family");
  }
  if (typeof reducedMotion !== "boolean") {
    throw new TypeError("Invalid reducedMotion setting");
  }
  if (!motionStyles.includes(motionStyle)) {
    throw new TypeError("Invalid motion style");
  }
  if (!paletteSources.includes(palette)) {
    throw new TypeError("Invalid palette source");
  }

  const chosen = legacyAccents.has(accent.toUpperCase()) ? palettes[appearance].accent : accent;
  const build = (base, ownAccent) => {
    const tokens = Object.assign({}, base, { accent: ownAccent, fontFamily, reducedMotion, motionStyle, palette });
    // An accent picked on the dark theme is often too pale for the light one: darken it, keeping its
    // hue, until it stands out from the light surfaces.
    // The fills it marks (a toggle, a slider, the current page) carry light ink, so it goes down to
    // the content level: a deeper, richer tone instead of a mid-tone that reads as grey.
    if (appearance === "light") tokens.accent = deepenedOn(tokens.accent, tokens.surfaceOverlay, contrastLevels.content);
    // An accent too dark for the dark theme is raised the same way: the focus ring, the selected disc
    // and the toggle's track are drawn with it and have to stand out from every surface.
    else tokens.accent = raisedOn(tokens.accent, tonalLevels.map(name => tokens[name]), contrastLevels.faint);
    tokens.onAccent = inkOn(tokens.accent, tokens.text, tokens.surface);
    return Object.assign(tokens, derivedRoles(tokens));
  };
  // The Pentad sage (its light tone, and the accents of older versions it replaced) keeps the built-in palette; any
  // other colour, the user's own or the wallpaper's, grows the panels, text and accent from itself.
  const pentadTones = [pentadAccent, palettes.light.accent.toUpperCase()];
  const builtIn = palette === "own" && (pentadTones.includes(chosen.toUpperCase()) || legacyAccents.has(accent.toUpperCase()));
  if (!builtIn) {
    // A grown palette is applied only when it keeps every contrast rule; otherwise the built-in one is.
    const grown = seededPalette(chosen, appearance);
    const tokens = build(grown, grown.accent);
    if (!contrastProblems(tokens).length) return tokens;
  }
  return build(palettes[appearance], chosen);
}

// The accent the user had before the wallpaper picked one is kept in the theme document as
// `ownAccent`, so the way back always exists: turning wallpaper colours off, turning "Accent follows
// wallpaper" off, or tapping that colour among the wallpaper swatches brings it back.
// `before` and `after` are theme documents; `source` says who changed the accent: "own" for the
// Accent color field, "wallpaper" for a swatch or the automatic pick. `follows` is the wallpaper
// document's "Accent follows wallpaper" switch: while it is on, the accent stays the wallpaper's.
export function keepOwnAccent(before, after, source, follows) {
  const own = before && isHexColor(before.ownAccent) ? before.ownAccent.toUpperCase() : "";
  const was = before && typeof before.accent === "string" ? before.accent.toUpperCase() : "";
  const result = Object.assign({}, after, { ownAccent: own });
  const fromWallpaper = before && before.palette === "wallpaper";
  const toWallpaper = after.palette === "wallpaper";
  const accent = typeof after.accent === "string" ? after.accent.toUpperCase() : "";
  if (fromWallpaper && !toWallpaper) {
    if (own && !follows) {
      result.accent = own;
      result.ownAccent = "";
    }
  } else if (toWallpaper && !fromWallpaper) {
    result.ownAccent = own || was;
  } else if (accent !== was) {
    // The user's own pick is the new accent to come back to; a wallpaper colour keeps the old one.
    result.ownAccent = source === "own" ? "" : own || was;
    // Back on the accent it remembers: nothing is left to go back to.
    if (accent === result.ownAccent) result.ownAccent = "";
  }
  return result;
}

// Older versions had a separate "Accent follows wallpaper" switch in the wallpaper document. Its job is
// now the "wallpaper" palette source: returns the theme and wallpaper documents to save once, with the
// switch moved over, or null when there is nothing to move.
export function migrateAccentSource(theme, wallpaper) {
  if (!theme || !wallpaper || wallpaper.accentFromWallpaper !== true) return null;
  const nextWallpaper = Object.assign({}, wallpaper, { accentFromWallpaper: false });
  if (paletteSource(theme.palette) === "wallpaper") return { theme: null, wallpaper: nextWallpaper };
  const nextTheme = keepOwnAccent(theme, Object.assign({}, theme, { palette: "wallpaper" }), "wallpaper", false);
  return { theme: nextTheme, wallpaper: nextWallpaper };
}

// Whether two resolved themes draw in different colours: any colour token (an accent, a grown palette,
// a light or dark switch). The font, the motion settings and the palette source alone are not.
export function paletteChanged(before, after) {
  if (!before || !after) return false;
  const keys = new Set(Object.keys(before).concat(Object.keys(after)));
  for (const key of keys) {
    const a = before[key];
    const b = after[key];
    if ((typeof a === "string" && a.startsWith("#")) || (typeof b === "string" && b.startsWith("#"))) {
      if (String(a).toUpperCase() !== String(b).toUpperCase()) return true;
    }
  }
  return false;
}

// A palette change is drawn as one cross-fade through a blur on every open surface (Theme.qml,
// components/PentadRecolorVeil.qml): the old colours blur away while the new ones come into focus.
// `duration` is the whole fade; `blur` is the share of MultiEffect's blur at the middle of it.
// `waitTimeout` is the longest the change waits for what has to be ready in the new colours first
// (a recoloured wallpaper); `captureTimeout` the longest it waits for the surfaces' pictures.
// Reduced motion swaps the colours at once.
export const recolorTransition = Object.freeze({ duration: 520, blur: 0.6, blurMax: 40, captureTimeout: 160, waitTimeout: 6000 });

// How far the old picture (`from`) and the new one (`to`) are at `progress` 0..1: their opacity and
// their blur. The new picture comes in over the old one, so the old one fades only in the second half;
// the new one arrives blurred and comes into focus after the middle, where both are most blurred.
export function recolorFrame(progress) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  return {
    toOpacity: ease(Math.min(1, p / 0.7)),
    fromOpacity: 1 - ease(Math.max(0, (p - 0.45) / 0.55)),
    fromBlur: Math.min(1, ease(Math.min(1, p / 0.5))),
    toBlur: 1 - ease(Math.max(0, (p - 0.5) / 0.5)),
  };
}
