import { dayKey, parseDayKey, eventsForDay } from './organizer.mjs';

export const plusDays = (date, distance) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + distance);
export function plusMonths(date, distance) {
  const end = new Date(date.getFullYear(), date.getMonth() + distance + 1, 0);
  return new Date(end.getFullYear(), end.getMonth(), Math.min(date.getDate(), end.getDate()));
}
export function weekDates(date, first = 1) {
  const start = plusDays(date, -((date.getDay() - first + 7) % 7));
  return Array.from({ length: 7 }, (_, index) => plusDays(start, index));
}
export function dateWithDirection(date, direction, firstDay = 1) {
  switch (direction) {
  case 'left': return plusDays(date, -1);
  case 'right': return plusDays(date, 1);
  case 'up': return plusDays(date, -7);
  case 'down': return plusDays(date, 7);
  case 'home': return weekDates(date, firstDay)[0];
  case 'end': return weekDates(date, firstDay)[6];
  default: return null;
  }
}
// A title, location or end change is not a different occurrence. A source may supply a
// stable recurrence ID; where it cannot, the start is the conservative series discriminator.
export function identity(event) {
  if (!event) return '';
  const source = event.sourceId || '';
  const uid = event.localUid || event.uid || event.id || '';
  const explicit = event.recurrenceId || event.occurrenceId;
  const start = dateOf(event);
  const moment = explicit ? ['occurrence', explicit]
    : [event.allDay ? 'date' : 'time', event.allDay ? event.start : start ? start.getTime() : event.start];
  return JSON.stringify([source, uid || event.title || '', moment]);
}

export function refreshedOccurrence(events, selected) {
  if (!selected) return null;
  const key = identity(selected);
  const matches = (events || []).filter(event => identity(event) === key);
  // Don't pick an arbitrary duplicate from an ambiguous provider reply.
  return matches.length === 1 ? matches[0] : matches.includes(selected) ? selected : null;
}

export function dateOf(event, end = false) {
  if (!event) return null;
  const raw = end ? event.end : event.start;
  const date = event.allDay ? parseDayKey(raw) : new Date(raw);
  return date && Number.isFinite(date.getTime()) ? date : null;
}
export function filtered(events, hidden, text) {
  const query = String(text || '').trim().toLocaleLowerCase();
  return (events || []).filter(e => e && !hidden.includes(e.sourceId) && (!query
    || [e.title, e.note, e.location, e.description].some(s => typeof s === 'string' && s.toLocaleLowerCase().includes(query))));
}
export function sources(calendars, events, localLabel) {
  const list = [{ id: 'pentad-local', label: localLabel, color: '' }];
  for (const row of [...(calendars || []), ...(events || []).map(e => ({ id: e.sourceId, color: e.color }))]) {
    if (row && typeof row.id === 'string' && row.id && !list.some(s => s.id === row.id))
      list.push({ id: row.id, label: row.label || row.id, color: row.color || '' });
  }
  return list;
}
// Group an occurrence just once, including events that started before the first visible day.
export function agendaGroups(events, dates) {
  if (!dates.length) return [];
  const first = dayKey(dates[0]), last = dayKey(dates[dates.length - 1]);
  const buckets = new Map();
  for (const event of events) {
    const start = dateOf(event), end = dateOf(event, true);
    if (!start || !end || end <= start || end <= dates[0] || start >= plusDays(dates[dates.length - 1], 1)) continue;
    const key = dayKey(start) < first ? first : dayKey(start);
    if (key > last) continue;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(event);
  }
  return dates.map(date => ({ date, rows: (buckets.get(dayKey(date)) || []).sort((a, b) =>
    Number(b.allDay) - Number(a.allDay) || dateOf(a) - dateOf(b) || a.title.localeCompare(b.title)) })).filter(g => g.rows.length);
}
const pad = n => String(n).padStart(2, '0');
const minutesPerDay = 24 * 60;
const msPerMinute = 60000;
const civilMinute = date => date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;

// A fold inserts genuine extra time. Find the boundary in elapsed time, not by constructing
// an ambiguous local Date, which would pick the earlier of the two instances.
export function foldForDay(day) {
  const from = plusDays(day, 0), to = plusDays(day, 1);
  const elapsed = (to - from) / msPerMinute;
  const repeat = elapsed - minutesPerDay;
  const firstOffset = from.getTimezoneOffset();
  const secondOffset = new Date(to.getTime() - 1).getTimezoneOffset();
  if (repeat <= 0 || secondOffset - firstOffset !== repeat) return null;
  let low = 0, high = elapsed - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const probe = new Date(from.getTime() + mid * msPerMinute);
    if (probe.getTimezoneOffset() === firstOffset) low = mid + 1;
    else high = mid;
  }
  const restart = new Date(from.getTime() + low * msPerMinute);
  const repeatFrom = civilMinute(restart);
  return {day:dayKey(day), repeatFrom, insertAt:repeatFrom + repeat, repeat, firstOffset, secondOffset};
}

export function weekAxis(days) {
  for (const day of days) {
    const fold = foldForDay(day);
    if (fold) return fold;
  }
  return null;
}

export function axisMinute(date, day, axis, end = false) {
  const local = civilMinute(date);
  if (!axis) return local;
  if (dayKey(day) === axis.day) return (date - plusDays(day, 0)) / msPerMinute;
  // A normal day skips the extra row. An interval ending on its near edge
  // stops before the gap, while an event starting there is after the gap.
  return local + (local > axis.insertAt || (!end && local === axis.insertAt) ? axis.repeat : 0);
}

export function weekTicks(axis) {
  const ticks = Array.from({length:24}, (_, hour) => {
    const civil = hour * 60;
    return {civil, minute:civil + (axis && civil >= axis.insertAt ? axis.repeat : 0),
      offset:axis && civil === axis.repeatFrom ? axis.firstOffset : null};
  });
  if (axis) {
    if (axis.repeatFrom % 60) ticks.push({civil:axis.repeatFrom, minute:axis.repeatFrom, offset:axis.firstOffset});
    ticks.push({civil:axis.repeatFrom, minute:axis.insertAt, offset:axis.secondOffset});
    ticks.sort((a,b) => a.minute - b.minute);
  }
  return ticks;
}

export function foldOffset(date) {
  const fold = foldForDay(date);
  const minute = civilMinute(date);
  return fold && minute >= fold.repeatFrom && minute < fold.insertAt ? date.getTimezoneOffset() : null;
}

export function offsetLabel(offset) {
  const absolute = Math.abs(offset);
  return (offset > 0 ? '−' : '+') + pad(Math.floor(absolute / 60)) + ':' + pad(absolute % 60);
}

// Compute overlapping lanes in the shared week axis. The fold day uses elapsed minutes.
// A very short meeting has a minimum hit area; include that area in collision detection.
export function positioned(events, day, minimumMinutes = 30, selected = null, axis = null) {
  const from = plusDays(day, 0), to = plusDays(day, 1);
  const total = minutesPerDay + (axis ? axis.repeat : 0);
  const spans = eventsForDay(events, day).filter(e => !e.allDay).map(event => {
    const start = dateOf(event), end = dateOf(event, true);
    const paintStartMinute = start <= from ? 0 : axisMinute(start, day, axis);
    const paintEndMinute = Math.max(paintStartMinute, end >= to ? total : axisMinute(end, day, axis, true));
    // The paint stays on the actual schedule. Reserve an independent hit area, extending
    // inward at midnight, and use that area for collision detection.
    const startMinute = Math.min(total - minimumMinutes, paintStartMinute);
    const endMinute = Math.min(total, Math.max(startMinute + minimumMinutes, paintEndMinute));
    return { event, startMinute, endMinute, paintStartMinute, paintEndMinute, column: 0, columns: 1 };
  }).sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute);
  let group = [], ends = [], groupEnd = 0;
  function flush() {
    // When two events overlap, keep the selected one legible; the neighbour is still
    // clickable/focusable and can be inspected to swap the emphasis.
    const focused = ends.length === 2 && selected ? group.find(box => identity(box.event) === identity(selected)) : null;
    for (const box of group) {
      box.columns = ends.length;
      const first = focused ? (focused.column === 0 ? 0.72 : 0.28) : 0;
      box.fraction = focused ? (box.column === 0 ? first : 1 - first) : 1 / ends.length;
      box.offset = focused ? (box.column === 0 ? 0 : first) : box.column / ends.length;
    }
    group = []; ends = [];
  }
  for (const span of spans) {
    if (span.startMinute >= groupEnd) { flush(); groupEnd = 0; }
    let lane = ends.findIndex(end => end <= span.startMinute);
    if (lane < 0) lane = ends.length;
    ends[lane] = span.endMinute;
    span.column = lane;
    groupEnd = Math.max(groupEnd, span.endMinute);
    group.push(span);
  }
  flush();
  return spans;
}
// Keep the planner's readable width when the calendar-list rail docks. Before that,
// wide gutters cap the day columns instead of making them wider only to take the width back.
export function plannerLayout(width, detailsOpen) {
  const sidebarWidth = 196, inspectorWidth = 266, plannerMaxWidth = 944;
  const overlayDetails = width < 880;
  const available = Math.max(0, width - (detailsOpen && !overlayDetails ? inspectorWidth : 0));
  const hasSidebar = available >= plannerMaxWidth + sidebarWidth;
  const centerSpace = available - (hasSidebar ? sidebarWidth : 0);
  const centerWidth = Math.min(centerSpace, plannerMaxWidth);
  return { sidebarWidth, inspectorWidth, overlayDetails, hasSidebar, centerWidth,
    centerX: (hasSidebar ? sidebarWidth : 0) + (centerSpace - centerWidth) / 2 };
}

// Collapse only a collision group whose real lane budget cannot carry a title. Do not
// make selection rearrange other cards or expand the time span of a group.
export function weekBlocks(events, day, minimumMinutes, trackWidth, laneGap, minimumTitleWidth, axis = null) {
  const slots = positioned(events, day, minimumMinutes, null, axis);
  const blocks = [];
  let group = [], end = 0;
  function flush() {
    if (!group.length) return;
    if (group[0].columns > 1 && trackWidth / group[0].columns - laneGap < minimumTitleWidth) {
      const firstEvent = group.reduce((first, box) => dateOf(box.event) < dateOf(first) ? box.event : first, group[0].event);
      const lastEvent = group.reduce((last, box) => dateOf(box.event, true) > dateOf(last, true) ? box.event : last, group[0].event);
      blocks.push({ startMinute: group[0].startMinute, endMinute: end,
        paintStartMinute: Math.min(...group.map(box => box.paintStartMinute)),
        paintEndMinute: Math.max(...group.map(box => box.paintEndMinute)),
        count: group.length, firstEvent, lastEvent, event: null, fraction: 1, offset: 0 });
    } else {
      for (const box of group) blocks.push(box);
    }
    group = [];
  }
  for (const slot of slots) {
    if (slot.startMinute >= end) { flush(); end = 0; }
    group.push(slot);
    end = Math.max(end, slot.endMinute);
  }
  flush();
  return blocks;
}

export const clockText = date => pad(date.getHours()) + ':' + pad(date.getMinutes());
export function localTimestamp(key, time) {
  const day = parseDayKey(key);
  if (!day || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
  return dayKey(date) === key && date.getHours() === hours && date.getMinutes() === minutes ? date : null;
}
// Display the final occupied date inclusively; the persisted all-day interval is exclusive.
// Keep timed instants on an unchanged field: an ambiguous 02:30 can refer to either side of DST.
export function draftFrom(day, record) {
  const start = dateOf(record) || day, end = dateOf(record, true) || day, allDay = !!(record && record.allDay);
  return { uid: record && record.uid || '', title: record && record.title || '', allDay,
    startDay: dayKey(start), endDay: dayKey(allDay ? plusDays(end, -1) : end),
    startTime: record && !allDay ? clockText(start) : '09:00', endTime: record && !allDay ? clockText(end) : '10:00',
    originalStart: record && !allDay ? record.start : '', originalEnd: record && !allDay ? record.end : '',
    repeat: record && record.repeat || 'none', reminderMinutes: record && record.reminderMinutes != null ? record.reminderMinutes : null,
    note: record && record.note || '' };
}
function asDate(key, time, original) {
  const prior = new Date(original);
  if (Number.isFinite(prior.getTime()) && dayKey(prior) === key && clockText(prior) === time) return prior;
  return localTimestamp(key, time);
}
export function draftChanged(initial, entered) {
  const keys = ['title', 'allDay', 'startDay', 'endDay', 'repeat', 'reminderMinutes', 'note'];
  if (!initial.allDay || !entered.allDay) keys.push('startTime', 'endTime', 'originalStart', 'originalEnd');
  return keys.some(key => initial[key] !== entered[key]);
}

// Compare groups rather than individual clock fields: merging half an interval, the all-day
// flag, or only one of its original instants can create a different occurrence.
const draftGroups = {
  title: ['title'],
  schedule: ['allDay', 'startDay', 'endDay', 'startTime', 'endTime', 'originalStart', 'originalEnd'],
  repeat: ['repeat'],
  reminder: ['reminderMinutes'],
  note: ['note'],
};

export function rebaseDraft(initial, entered, latest, keepMine) {
  const draft = Object.assign({}, latest), changedElsewhere = [], conflicts = [];
  for (const [group, keys] of Object.entries(draftGroups)) {
    const differs = (a, b) => keys.some(key => a[key] !== b[key]);
    const mine = differs(initial, entered), theirs = differs(initial, latest);
    const conflict = mine && theirs && differs(entered, latest);
    if (theirs) changedElsewhere.push(group);
    if (conflict) conflicts.push(group);
    if (mine && (!conflict || keepMine))
      for (const key of keys) draft[key] = entered[key];
  }
  return {draft, changedElsewhere, conflicts};
}

// Civil minutes of a complete "YYYY-MM-DD" and "HH:MM" pair, or null while it is still being typed.
function civilStamp(day, time) {
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || '')), date = parseDayKey(day);
  if (!clock || !date) return null;
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), +clock[1], +clock[2]) / msPerMinute;
}
export function startComplete(draft) { return civilStamp(draft.startDay, draft.startTime) !== null; }
// Moving the start keeps the length: the end moves by the same civil time. Returns null when there
// is nothing to move, so an end the user is still fixing stays as typed.
export function endAfterStartMove(previous, next) {
  const from = civilStamp(previous.startDay, previous.startTime), to = civilStamp(next.startDay, next.startTime);
  const end = civilStamp(next.endDay, next.endTime);
  if (from === null || to === null || end === null || from === to || end < from) return null;
  const moved = new Date((end + to - from) * msPerMinute);
  return { endDay: [moved.getUTCFullYear(), pad(moved.getUTCMonth() + 1), pad(moved.getUTCDate())].join('-'),
    endTime: pad(moved.getUTCHours()) + ':' + pad(moved.getUTCMinutes()) };
}
export function inputFrom(draft) {
  const title = String(draft.title || '').trim(), allDay = !!draft.allDay;
  if (!title) return { error: 'title', field: 'title' };
  const startDay = parseDayKey(draft.startDay);
  if (!startDay) return { error: 'date', field: 'startDay' };
  const start = allDay ? startDay : asDate(draft.startDay, draft.startTime, draft.originalStart);
  if (!start) return { error: 'date', field: 'startTime' };
  const endDay = parseDayKey(draft.endDay);
  if (!endDay) return { error: 'date', field: 'endDay' };
  let end = allDay ? plusDays(endDay, 1) : asDate(draft.endDay, draft.endTime, draft.originalEnd);
  if (!end) return { error: 'date', field: 'endTime' };
  if (end <= start) return { error: 'order' };
  const value = { title, allDay, start: allDay ? dayKey(start) : start.toISOString(),
    end: allDay ? dayKey(end) : end.toISOString(), note: String(draft.note || '').trim(),
    repeat: draft.repeat || 'none', reminderMinutes: draft.reminderMinutes == null ? null : draft.reminderMinutes };
  if (draft.uid) value.uid = draft.uid;
  return { value };
}
