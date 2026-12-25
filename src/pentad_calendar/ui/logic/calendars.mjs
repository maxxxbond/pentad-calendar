// Calendar subscriptions (ICS links and CalDAV accounts) and their reminders.
//
// calendars.json keeps the sources; a CalDAV password stays in the desktop keyring
// (secret://pentad/calendars/<id>) and never in a file. The helper tools/pentad_calendar.py fetches
// events; this module validates the document, keeps the fetched events per source, answers the
// organizer's range reads and works out which reminders are due.

import { localOccurrences, parseDayKey } from './organizer.mjs';

export const maxSources = 16;
export const refreshMinutes = 15;
export const maxDefaultReminder = 120; // minutes; 0 turns the default reminder off
// Distinct from each other on both themes; a new source takes the first colour no other source uses.
export const palette = Object.freeze(['#4FA3F7', '#F2C94C', '#EB5757', '#6FCF97', '#BB6BD9', '#F2994A', '#56CCF2', '#9B8F7A']);
export const defaults = Object.freeze({ schemaVersion: 1, sources: [], reminders: true, defaultReminder: 10 });

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const idPattern = /^[a-z0-9-]{1,40}$/;
const colorPattern = /^#[0-9a-f]{6}$/i;

export function validUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  return /^(https?|webcals?):\/\/[^\s/?#]+[^\s]*$/i.test(value.trim());
}

export function validSource(source) {
  return isObject(source) && idPattern.test(source.id) && ['ics', 'caldav'].includes(source.kind)
    && typeof source.label === 'string' && source.label.trim() !== '' && source.label.length <= 64
    && validUrl(source.url) && typeof source.user === 'string' && source.user.length <= 256
    && colorPattern.test(source.color) && typeof source.enabled === 'boolean';
}

export function parseCalendars(value) {
  if (!isObject(value) || value.schemaVersion !== 1) throw new TypeError('Invalid calendars');
  const sources = value.sources === undefined ? [] : value.sources;
  if (!Array.isArray(sources) || sources.length > maxSources || !sources.every(validSource)
    || new Set(sources.map(item => item.id)).size !== sources.length) throw new TypeError('Invalid calendar sources');
  const reminders = value.reminders === undefined ? defaults.reminders : value.reminders;
  const defaultReminder = value.defaultReminder === undefined ? defaults.defaultReminder : value.defaultReminder;
  if (typeof reminders !== 'boolean' || !Number.isInteger(defaultReminder) || defaultReminder < 0
    || defaultReminder > maxDefaultReminder) throw new TypeError('Invalid calendar reminders');
  return {
    schemaVersion: 1,
    sources: sources.map(item => ({ id: item.id, kind: item.kind, label: item.label.trim(), url: item.url.trim(),
      user: item.user, color: item.color.toUpperCase(), enabled: item.enabled })),
    reminders,
    defaultReminder,
  };
}

// A webcal link or a .ics file is a subscription; a link with a user name is a CalDAV account.
export function guessKind(url, user) {
  const text = String(url || '').trim().toLowerCase();
  if (/^webcals?:/.test(text) || /\.ics(?:[?#]|$)/.test(text)) return 'ics';
  return String(user || '').trim() ? 'caldav' : 'ics';
}

export function labelFromUrl(url) {
  const match = /^[a-z]+:\/\/([^/?#:]+)/i.exec(String(url || '').trim());
  return match ? match[1].replace(/^www\./i, '').slice(0, 64) : 'Calendar';
}

// A new source: { ok, source } or { ok: false, reason }.
export function newSource(document, input) {
  const sources = isObject(document) && Array.isArray(document.sources) ? document.sources : [];
  const url = String(input && input.url || '').trim();
  const user = String(input && input.user || '').trim();
  if (sources.length >= maxSources) return { ok: false, reason: 'full' };
  if (!validUrl(url)) return { ok: false, reason: 'invalid-url' };
  if (sources.some(item => item.url === url && item.user === user)) return { ok: false, reason: 'duplicate' };
  const label = (String(input && input.label || '').trim() || labelFromUrl(url)).slice(0, 64);
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'calendar';
  let id = base, serial = 2;
  while (sources.some(item => item.id === id)) id = base + '-' + serial++;
  const used = new Set(sources.map(item => item.color.toUpperCase()));
  const color = palette.find(item => !used.has(item)) || palette[sources.length % palette.length];
  return { ok: true, source: { id, kind: guessKind(url, user), label, url, user, color, enabled: true } };
}

export function withSource(document, source) {
  return Object.assign({}, document, { sources: (document.sources || []).concat([source]) });
}

export function withoutSource(document, id) {
  return Object.assign({}, document, { sources: (document.sources || []).filter(item => item.id !== id) });
}

export function withSourceChange(document, id, change) {
  return Object.assign({}, document, {
    sources: (document.sources || []).map(item => item.id === id ? Object.assign({}, item, change) : item),
  });
}

// ---- events ----

function eventTime(value, allDay) {
  if (allDay) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime() : NaN;
  }
  return new Date(value).getTime();
}

export function validEvent(event) {
  return isObject(event) && typeof event.title === 'string' && typeof event.allDay === 'boolean'
    && Number.isFinite(eventTime(event.start, event.allDay)) && Number.isFinite(eventTime(event.end, event.allDay))
    && eventTime(event.end, event.allDay) >= eventTime(event.start, event.allDay);
}

// The window fetched around `now`: three months back and a year ahead.
export function fetchWindow(now) {
  return {
    start: new Date(now.getFullYear(), now.getMonth() - 3, 1),
    end: new Date(now.getFullYear() + 1, now.getMonth() + 1, 1),
  };
}

// Events overlapping [range.start, range.end), as the organizer reads them.
export function eventsInRange(events, range) {
  const from = range.start.getTime(), to = range.end.getTime();
  return (Array.isArray(events) ? events : []).filter(event => {
    const start = eventTime(event.start, event.allDay);
    const end = Math.max(eventTime(event.end, event.allDay), start + (event.allDay ? 86400000 : 1));
    return start < to && end > from;
  }).map(event => ({ id: (event.uid || event.title) + '@' + event.start, title: event.title, start: event.start,
    end: event.end, allDay: event.allDay, location: event.location || '' }));
}

// The helper's reply for one source → { ok, events } or { ok: false, reason }.
export function sourceResult(reply) {
  if (!isObject(reply)) return { ok: false, reason: 'failed' };
  if (reply.ok !== true) return { ok: false, reason: typeof reply.reason === 'string' ? reply.reason : 'failed' };
  return { ok: true, events: (Array.isArray(reply.events) ? reply.events : []).filter(validEvent) };
}

// ---- reminders ----

// Every reminder moment of the events: the calendar's own alarms, else the default reminder for
// timed events. All-day events only remind when the calendar asks for it.
export function reminderMoments(events, defaultReminder) {
  const moments = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!validEvent(event)) continue;
    const alarms = Array.isArray(event.alarms) ? event.alarms.filter(item => Number.isInteger(item) && item >= 0 && item <= 40320) : [];
    const offsets = alarms.length ? alarms : (!event.allDay && defaultReminder > 0 ? [defaultReminder] : []);
    const start = eventTime(event.start, event.allDay);
    for (const minutes of offsets)
      moments.push({ key: (event.uid || event.title) + '@' + event.start + '-' + minutes, at: start - minutes * 60000,
        start, minutes, title: event.title, location: event.location || '', allDay: event.allDay });
  }
  return moments.sort((a, b) => a.at - b.at);
}

// A short alarm window follows the clock, not the month being browsed. Shift the window by
// each event's own reminder lead so alarms weeks before the start still work. Cached for a
// civil day; one extra day covers the tick across midnight and local DST transitions.
export function localReminderPlan(series, todayKey) {
  const day = parseDayKey(todayKey), moments = [];
  if (!day) return { moments, pending: false };
  const lower = day.getTime() - 600000;
  const upper = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 2).getTime();
  let pending = false;
  for (const entry of series || []) {
    if (!Number.isInteger(entry.reminderMinutes)) continue; // null means off, never "use default".
    const lead = entry.reminderMinutes * 60000;
    if (entry.repeat === 'none' && eventTime(entry.start, entry.allDay) - lead < lower) continue;
    pending = true;
    const rows = localOccurrences([entry], { start: new Date(lower + lead), end: new Date(upper + lead) });
    for (const row of rows) {
      const start = eventTime(row.start, row.allDay), at = start - lead;
      if (at >= lower && at < upper)
        moments.push({ key: 'local:' + row.id + '-' + entry.reminderMinutes, at, start,
          minutes: entry.reminderMinutes, title: entry.title, location: '', allDay: entry.allDay });
    }
  }
  return { moments: moments.sort((a, b) => a.at - b.at), pending };
}

// Reminders that fall in (since, now]. Ones more than ten minutes late (after a suspend) are dropped,
// as are events that have already started; `fired` keys are never repeated.
export function dueReminders(moments, since, now, fired) {
  const done = fired instanceof Set ? fired : new Set(fired || []);
  return moments.filter(item => item.at > since && item.at <= now && now - item.at <= 600000
    && now < item.start + 60000 && !done.has(item.key));
}

// The notification body: "In 10 minutes · Room 1", "Now", "Tomorrow" and so on, translated by `text`.
export function reminderBody(moment, now, text) {
  const t = typeof text === 'function' ? text : (source, args) => source.replace(/\{(\w+)\}/g, (_, key) => args[key]);
  const minutes = Math.round((moment.start - now) / 60000);
  let when;
  if (moment.allDay) when = minutes <= 0 ? t('Today') : minutes <= 1440 ? t('Tomorrow') : t('In {count} days', { count: Math.round(minutes / 1440) });
  else if (minutes <= 0) when = t('Now');
  else if (minutes < 60) when = t('In {count} min', { count: minutes });
  else when = t('In {count} h', { count: Math.round(minutes / 6) / 10 });
  return moment.location ? when + ' · ' + moment.location : when;
}
