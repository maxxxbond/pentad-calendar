// Light, dark or automatic, and the colour scheme apps are told to use.
//
// theme.appearance is "dark", "light" or "auto". "auto" is light from theme.lightFrom until
// theme.darkFrom (local "HH:MM") and dark for the rest of the day. Theme.qml resolves it to the
// appearance in effect and re-resolves at the next switch, so everything that reads
// Theme.config.appearance only ever sees "dark" or "light".
//
// theme.appThemes (on by default) also tells apps: org.gnome.desktop.interface color-scheme, which
// GTK 4, libadwaita, Qt 6 through the desktop portal, Firefox and Chromium follow, and gtk-theme
// for GTK 3 when the current theme has a light and a dark variant (tools/pentad_appearance.py).

export const appearances = Object.freeze(['dark', 'light', 'auto']);
export const appearanceDefaults = Object.freeze({ lightFrom: '07:00', darkFrom: '19:00', appThemes: true });
const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

function minutesOf(value) {
  const match = timePattern.exec(String(value));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function isTime(value) {
  return typeof value === 'string' && timePattern.test(value);
}

function window(theme) {
  const value = theme && typeof theme === 'object' ? theme : {};
  return {
    from: minutesOf(isTime(value.lightFrom) ? value.lightFrom : appearanceDefaults.lightFrom),
    to: minutesOf(isTime(value.darkFrom) ? value.darkFrom : appearanceDefaults.darkFrom),
  };
}

// "dark" or "light" at `minutes` past local midnight.
export function effectiveAppearance(theme, minutes) {
  const mode = theme && theme.appearance;
  if (mode === 'light' || mode === 'dark') return mode;
  if (mode !== 'auto') return 'dark';
  const { from, to } = window(theme);
  if (from === to) return 'light';
  const light = from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
  return light ? 'light' : 'dark';
}

// The theme document with its appearance resolved for `date`, ready for resolveTheme.
export function resolvedAt(theme, date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return Object.assign({}, theme, { appearance: effectiveAppearance(theme, minutes) });
}

// Milliseconds from `date` until automatic mode switches next, or null when it never does.
export function nextSwitch(theme, date) {
  if (!theme || theme.appearance !== 'auto') return null;
  const { from, to } = window(theme);
  if (from === to) return null;
  const now = date.getHours() * 60 + date.getMinutes();
  const ahead = edge => ((edge - now + 1440) % 1440) || 1440;
  return Math.min(ahead(from), ahead(to)) * 60000 - date.getSeconds() * 1000 - date.getMilliseconds();
}

// The command that tells apps about the appearance, or null when the user keeps apps as they are.
export function appCommand(theme, appearance, helperPath) {
  if (!theme || theme.appThemes === false || !helperPath) return null;
  return ['python3', '-I', helperPath, appearance === 'light' ? 'light' : 'dark'];
}
