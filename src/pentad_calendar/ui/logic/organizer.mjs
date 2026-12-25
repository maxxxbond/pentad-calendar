// Local calendar entries are series, never pre-expanded copies. Nothing here writes a subscribed calendar.
export const maxLocalEvents = 256;
export const maxLocalReminderMinutes = 28 * 24 * 60;
const dayMs = 86400000;
const dateTimePattern = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const civilDays = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs;

export const DEFAULT_ORGANIZER = Object.freeze({
  schemaVersion: 1,
  tab: 'calendar',
  collapsed: false,
  tasks: [],
  localEvents: [],
});

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return dayKey(date) === value ? date : null;
}

// interface.firstDayOfWeek as Date#getDay numbering; 'auto' and unknown values keep the locale's day.
export function weekStart(preference, localeDay) {
  const fixed = { sunday: 0, monday: 1, saturday: 6 }[preference];
  if (fixed !== undefined) return fixed;
  return Number.isInteger(localeDay) ? ((localeDay % 7) + 7) % 7 : 1;
}

// firstDayOfWeek uses Date#getDay numbering (0 = Sunday), as does QML's Locale.firstDayOfWeek.
export function monthDates(month, firstDayOfWeek = 1) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const weekStart = Number.isInteger(firstDayOfWeek) ? ((firstDayOfWeek % 7) + 7) % 7 : 1;
  const offset = (first.getDay() - weekStart + 7) % 7;
  return Array.from({ length: 42 }, (_, index) =>
    new Date(first.getFullYear(), first.getMonth(), 1 - offset + index));
}

// Source colours are untrusted; anything but #rrggbb or #rrggbbaa falls back to the theme accent.
export function eventColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value) ? value : '';
}

function eventDate(value, allDay) {
  if (allDay) return parseDayKey(value) || new Date(NaN);
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : new Date(NaN);
}

export function eventsForDay(events, day) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return events.filter((event) => {
    const from = eventDate(event.start, event.allDay).getTime();
    const to = eventDate(event.end, event.allDay).getTime();
    return from < to && from < end.getTime() && to > start.getTime();
  }).sort((a, b) => Number(b.allDay) - Number(a.allDay)
    || eventDate(a.start, a.allDay).getTime() - eventDate(b.start, b.allDay).getTime()
    || a.title.localeCompare(b.title));
}

// One mark per event, at most `limit` per day, keyed by dayKey; days without events are absent.
export function eventMarksByDay(events, dates, limit = 3) {
  const marks = {};
  if (!Array.isArray(events) || !events.length) return marks;
  dates.forEach((date) => {
    const dayEvents = eventsForDay(events, date);
    if (dayEvents.length) marks[dayKey(date)] = dayEvents.slice(0, limit).map((event) => eventColor(event.color));
  });
  return marks;
}

function validateTask(task, ids) {
  if (!object(task) || typeof task.id !== 'string' || !task.id || ids.has(task.id)
    || typeof task.text !== 'string' || !task.text.trim() || task.text.length > 500
    || task.text !== task.text.trim() || typeof task.done !== 'boolean'
    || !Number.isFinite(task.createdAt)) throw new TypeError('Invalid organizer task');
  ids.add(task.id);
  return { id: task.id, text: task.text, done: task.done, createdAt: task.createdAt };
}

// The organizer's tabs; 'focus' holds focus sessions and screen time.
export const organizerTabs = Object.freeze(['calendar', 'tasks', 'focus']);

export function parseOrganizer(value) {
  if (!object(value) || value.schemaVersion !== 1 || !organizerTabs.includes(value.tab)
    || typeof value.collapsed !== 'boolean' || !Array.isArray(value.tasks) || value.tasks.length > 500)
    throw new TypeError('Invalid organizer document');
  // Existing v1 organizer files have no local calendar. Never treat a malformed collection as empty.
  const entries = value.localEvents === undefined ? [] : value.localEvents;
  if (!Array.isArray(entries) || entries.length > maxLocalEvents) throw new TypeError('Invalid local calendar');
  const ids = new Set(), eventIds = new Set();
  return {
    schemaVersion: 1,
    tab: value.tab,
    collapsed: value.collapsed,
    tasks: value.tasks.map((task) => validateTask(task, ids)),
    localEvents: entries.map(entry => {
      const row = localEvent(entry, entry && entry.uid);
      if (eventIds.has(row.uid)) throw new TypeError('Duplicate local event');
      eventIds.add(row.uid);
      return row;
    }),
  };
}

export function addTask(tasks, text, id, now = Date.now()) {
  if (tasks.length >= 500 || typeof text !== 'string' || typeof id !== 'string' || !id
    || !Number.isFinite(now)) throw new TypeError('Invalid organizer task');
  const clean = text.trim();
  if (!clean || clean.length > 500 || tasks.some((task) => task.id === id))
    throw new TypeError('Invalid organizer task');
  return tasks.concat([{ id, text: clean, done: false, createdAt: now }]);
}

export function updateTask(tasks, id, patch) {
  if (!object(patch) || !tasks.some((task) => task.id === id)) throw new TypeError('Unknown organizer task');
  return tasks.map((task) => {
    if (task.id !== id) return task;
    const next = Object.assign({}, task, patch);
    const ids = new Set(tasks.filter((item) => item.id !== id).map((item) => item.id));
    return validateTask(next, ids);
  });
}

export function removeTask(tasks, id) {
  return tasks.filter((task) => task.id !== id);
}

export function orderedTasks(tasks) {
  return tasks.slice().sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt);
}

function instant(value) {
  const match = typeof value === 'string' && dateTimePattern.exec(value);
  // Date.parse normalizes some nonexistent dates (e.g. February 30). Reject instead.
  if (!match || !parseDayKey(match[1])) return null;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? time : null;
}

function localEvent(input, uid) {
  if (!object(input) || typeof uid !== 'string' || !/^event-[a-z0-9-]{1,60}$/.test(uid)
    || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200
    || typeof input.allDay !== 'boolean') throw new TypeError('Invalid local event');
  const { allDay } = input;
  const note = input.note === undefined ? '' : input.note;
  const repeat = input.repeat === undefined ? 'none' : input.repeat;
  const reminderMinutes = input.reminderMinutes === undefined ? null : input.reminderMinutes;
  const from = allDay ? parseDayKey(input.start) : instant(input.start);
  const to = allDay ? parseDayKey(input.end) : instant(input.end);
  if (!from || !to || to <= from || typeof note !== 'string' || note.length > 2048
    || !['none', 'daily', 'weekly', 'monthly'].includes(repeat)
    || (repeat !== 'none' && civilDays(to) - civilDays(from) > 31)
    || (reminderMinutes !== null && (!Number.isInteger(reminderMinutes) || reminderMinutes < 0
      || reminderMinutes > maxLocalReminderMinutes))) throw new TypeError('Invalid local event');
  return { uid, title: input.title.trim(), allDay, start: allDay ? input.start : from.toISOString(),
    end: allDay ? input.end : to.toISOString(), note, repeat, reminderMinutes };
}

// Omitting uid creates; specifying uid edits only an existing local series. The service supplies
// newId on create. Absence, including a stale edit from another window, is never an implicit create.
export function changeLocalEvents(entries, input, newId, remove = false) {
  if (!object(input)) return { ok: false, reason: 'invalid' };
  const existing = input.uid !== undefined;
  const uid = existing ? input.uid : newId;
  const index = entries.findIndex(entry => entry.uid === uid);
  if ((existing || remove) && index < 0) return { ok: false, reason: 'missing' };
  if (!existing && (entries.length >= maxLocalEvents || index >= 0)) return { ok: false, reason: 'full' };
  if (remove) return { ok: true, uid, entries: entries.filter(entry => entry.uid !== uid) };
  let row;
  try { row = localEvent(input, uid); } catch (_) { return { ok: false, reason: 'invalid' }; }
  const next = entries.slice();
  if (existing) next[index] = row; else next.push(row);
  return { ok: true, uid, entries: next };
}

function shiftOccurrence(base, repeat, index) {
  if (!index) return base; // Preserve the exact first instant, including the second hour of a fall-back.
  const result = new Date(base.getTime());
  if (repeat === 'monthly') {
    result.setMonth(result.getMonth() + index);
    if (result.getDate() !== base.getDate()) return null; // No February 31st; never drift into March.
  } else result.setDate(result.getDate() + index * (repeat === 'weekly' ? 7 : 1));
  // Skip a wall-clock time that does not exist when the clock jumps forward.
  return result.getHours() === base.getHours() && result.getMinutes() === base.getMinutes() ? result : null;
}

export function localOccurrences(entries, range) {
  if (!range || !(range.start instanceof Date) || !(range.end instanceof Date)) return [];
  const low = range.start.getTime(), high = range.end.getTime();
  // Consumers request at most a six-week grid or a rolling reminder window. Never iterate
  // from the original start year or expand an unbounded interval from a malformed caller.
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low || high - low > 93 * dayMs) return [];
  const rows = [];
  for (const series of entries || []) {
    const first = eventDate(series.start, series.allDay), last = eventDate(series.end, series.allDay);
    const duration = last.getTime() - first.getTime(), days = civilDays(last) - civilDays(first);
    const floor = new Date(low - (series.allDay ? (days + 1) * dayMs : duration) - dayMs);
    const indexAt = date => series.repeat === 'monthly'
      ? (date.getFullYear() - first.getFullYear()) * 12 + date.getMonth() - first.getMonth()
      : Math.floor((civilDays(date) - civilDays(first)) / (series.repeat === 'weekly' ? 7 : 1));
    const begin = series.repeat === 'none' ? 0 : Math.max(0, indexAt(floor));
    const end = series.repeat === 'none' ? 0 : indexAt(range.end) + 1;
    for (let index = begin; index <= end; index++) {
      const from = shiftOccurrence(first, series.repeat, index);
      if (!from || from.getTime() >= high) continue;
      const to = new Date(from.getTime() + duration);
      if (series.allDay) { to.setTime(from.getTime()); to.setDate(to.getDate() + days); }
      if (to.getTime() <= low) continue;
      const start = series.allDay ? dayKey(from) : from.toISOString();
      rows.push(Object.assign({}, series, { id: series.uid + '@' + start, sourceId: 'pentad-local',
        localUid: series.uid, editable: true, start, end: series.allDay ? dayKey(to) : to.toISOString() }));
    }
  }
  return rows;
}
