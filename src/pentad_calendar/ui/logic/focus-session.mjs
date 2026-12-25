// Focus sessions and screen time. Qt-free.
//
// A focus session is a timed block of work: Do not disturb turns on by itself for its length (an
// automatic reason, never the saved switch), the island counts down, and a short break follows. Screen
// time adds up how long each app had the focused window, per day, while the person was at the computer.

export const FOCUS_CHOICES = Object.freeze([15, 25, 50, 90]);
export const DEFAULT_FOCUS = 25;
export const DEFAULT_BREAK = 5;
export const KEEP_DAYS = 14;
// A sample longer than this (a suspend, a stalled timer) counts only up to it.
export const MAX_SAMPLE_SECONDS = 120;
export const IDLE_SECONDS = 180;

export function idleSession() {
  return { phase: 'idle', startedAt: 0, endsAt: 0, focusMinutes: DEFAULT_FOCUS, breakMinutes: DEFAULT_BREAK };
}

export function focusMinutes(value) {
  return FOCUS_CHOICES.indexOf(value) >= 0 ? value : DEFAULT_FOCUS;
}

export function startFocus(minutes, breakMinutes, now) {
  const length = focusMinutes(minutes);
  const pause = Number.isInteger(breakMinutes) && breakMinutes >= 0 && breakMinutes <= 30 ? breakMinutes : DEFAULT_BREAK;
  return { phase: 'focus', startedAt: now, endsAt: now + length * 60000, focusMinutes: length, breakMinutes: pause };
}

// What the session becomes at `now`: focus ends in a break (or idle without one), a break ends in idle.
// `ended` names the phase that just finished, so the service can say so once.
export function advance(session, now) {
  const value = session || idleSession();
  if (value.phase === 'idle' || now < value.endsAt) return { session: value, ended: '' };
  if (value.phase === 'focus' && value.breakMinutes > 0) {
    return { session: Object.assign({}, value, { phase: 'break', startedAt: value.endsAt,
      endsAt: value.endsAt + value.breakMinutes * 60000 }), ended: 'focus' };
  }
  return { session: Object.assign(idleSession(), { focusMinutes: value.focusMinutes, breakMinutes: value.breakMinutes }),
    ended: value.phase };
}

export function remainingSeconds(session, now) {
  if (!session || session.phase === 'idle') return 0;
  return Math.max(0, Math.ceil((session.endsAt - now) / 1000));
}

// mm:ss under an hour, h:mm:ss above.
export function clock(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
  const two = n => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

export function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The app a window counts for: its class, lowercased, or '' for no window.
export function appKey(appClass) {
  return String(appClass || '').trim().toLowerCase().slice(0, 128);
}

// Screen time after one sample: `seconds` more for `app` on `day`, capped, and days beyond KEEP_DAYS dropped.
export function addUsage(usage, day, app, seconds) {
  const days = Object.assign({}, usage && typeof usage === 'object' && !Array.isArray(usage) ? usage : {});
  const add = Math.min(MAX_SAMPLE_SECONDS, Math.max(0, Math.round(seconds)));
  if (!app || !day || add === 0) return days;
  const entry = Object.assign({}, days[day] || {});
  entry[app] = (entry[app] || 0) + add;
  days[day] = entry;
  const keys = Object.keys(days).sort();
  while (keys.length > KEEP_DAYS) delete days[keys.shift()];
  return days;
}

export function parseUsage(text) {
  try {
    const value = JSON.parse(text);
    if (!value || value.version !== 1 || typeof value.days !== 'object' || Array.isArray(value.days)) return {};
    const days = {};
    for (const [day, apps] of Object.entries(value.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !apps || typeof apps !== 'object') continue;
      const clean = {};
      for (const [app, seconds] of Object.entries(apps))
        if (app && app.length <= 128 && Number.isFinite(seconds) && seconds > 0) clean[app] = Math.round(seconds);
      days[day] = clean;
    }
    return days;
  } catch (error) { return {}; }
}

export function serializeUsage(days) {
  return JSON.stringify({ version: 1, days }) + '\n';
}

// A day's apps by time, the first `limit`, with each one's share of the longest.
export function topApps(usage, day, limit) {
  const apps = usage && usage[day] ? usage[day] : {};
  const rows = Object.entries(apps).map(([app, seconds]) => ({ app, seconds })).sort((a, b) => b.seconds - a.seconds
    || a.app.localeCompare(b.app));
  const longest = rows.length > 0 ? rows[0].seconds : 0;
  return rows.slice(0, Number.isFinite(limit) && limit > 0 ? limit : 5)
    .map(row => Object.assign(row, { share: longest > 0 ? row.seconds / longest : 0 }));
}

export function dayTotal(usage, day) {
  const apps = usage && usage[day] ? usage[day] : {};
  return Object.values(apps).reduce((sum, seconds) => sum + seconds, 0);
}

// "1 h 05 min", "12 min", "< 1 min"; text() translates the units.
export function duration(seconds, text) {
  const t = typeof text === 'function' ? text : (source, args) => String(source).replace(/\{(\w+)\}/g, (m, k) => args && k in args ? args[k] : m);
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes < 1) return t('< 1 min');
  if (minutes < 60) return t('{minutes} min', { minutes });
  return t('{hours} h {minutes} min', { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, '0') });
}
