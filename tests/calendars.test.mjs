import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaults, dueReminders, eventsInRange, fetchWindow, guessKind, newSource, parseCalendars, reminderBody,
  reminderMoments, sourceResult, withSource, withoutSource,
} from '../src/pentad_calendar/ui/logic/calendars.mjs';

const source = { id: 'work', kind: 'caldav', label: 'Work', url: 'https://dav.example/', user: 'me', color: '#4fa3f7', enabled: true };

test('calendars.json is validated and normalized', () => {
  assert.deepEqual(parseCalendars({ schemaVersion: 1 }), defaults);
  assert.equal(parseCalendars({ schemaVersion: 1, sources: [source] }).sources[0].color, '#4FA3F7');
  assert.throws(() => parseCalendars({ schemaVersion: 1, sources: [source, source] }), /sources/);
  assert.throws(() => parseCalendars({ schemaVersion: 1, sources: [Object.assign({}, source, { url: 'file:///etc' })] }));
  assert.throws(() => parseCalendars({ schemaVersion: 1, defaultReminder: 7.5 }), /reminders/);
  assert.throws(() => parseCalendars({ schemaVersion: 2 }));
});

test('a new source gets a unique id, a free colour and a guessed kind', () => {
  let document = parseCalendars({ schemaVersion: 1, sources: [source] });
  const added = newSource(document, { url: 'webcal://www.holidays.example/ua.ics', user: '' });
  assert.equal(added.ok, true);
  assert.deepEqual(added.source, { id: 'holidays-example', kind: 'ics', label: 'holidays.example',
    url: 'webcal://www.holidays.example/ua.ics', user: '', color: '#F2C94C', enabled: true });
  document = withSource(document, added.source);
  assert.equal(newSource(document, { url: 'https://x.example/a', label: 'Work' }).source.id, 'work-2');
  assert.deepEqual(newSource(document, { url: 'webcal://www.holidays.example/ua.ics' }), { ok: false, reason: 'duplicate' });
  assert.deepEqual(newSource(document, { url: 'not a link' }), { ok: false, reason: 'invalid-url' });
  assert.equal(withoutSource(document, 'work').sources.length, 1);
  assert.equal(guessKind('https://cloud.example/remote.php/dav', 'me'), 'caldav');
  assert.equal(guessKind('https://cloud.example/cal.ics?key=1', 'me'), 'ics');
});

test('range reads return events that overlap the range', () => {
  const events = [
    { uid: 'a', title: 'Trip', start: '2026-12-05', end: '2026-12-07', allDay: true },
    { uid: 'b', title: 'Call', start: '2026-12-10T18:00:00+02:00', end: '2026-12-10T19:00:00+02:00', allDay: false },
    { uid: 'c', title: 'Later', start: '2027-01-10', end: '2027-01-11', allDay: true },
  ];
  const found = eventsInRange(events, { start: new Date(2026, 11, 6), end: new Date(2026, 11, 31) });
  assert.deepEqual(found.map(item => item.title), ['Trip', 'Call']);
  assert.equal(found[0].id, 'a@2026-12-05');
  const window = fetchWindow(new Date(2026, 11, 1));
  assert.deepEqual([window.start.getMonth(), window.end.getFullYear(), window.end.getMonth()], [8, 2028, 0]);
});

test('helper replies keep only well-formed events', () => {
  assert.deepEqual(sourceResult({ ok: false, reason: 'unauthorized' }), { ok: false, reason: 'unauthorized' });
  const result = sourceResult({ ok: true, events: [
    { title: 'Ok', start: '2026-12-01', end: '2026-12-02', allDay: true },
    { title: 'Backwards', start: '2026-12-03T10:00:00Z', end: '2026-12-03T09:00:00Z', allDay: false },
    { start: 'x' },
  ] });
  assert.deepEqual(result.events.map(item => item.title), ['Ok']);
});

test('reminders use the calendar alarms, else the default for timed events, and never repeat', () => {
  const start = new Date('2026-12-10T10:00:00Z').getTime();
  const events = [
    { uid: 'a', title: 'Standup', start: '2026-12-10T10:00:00Z', end: '2026-12-10T10:15:00Z', allDay: false, alarms: [] },
    { uid: 'b', title: 'Review', start: '2026-12-10T10:00:00Z', end: '2026-12-10T11:00:00Z', allDay: false, alarms: [30, 5] },
    { uid: 'c', title: 'Holiday', start: '2026-12-10', end: '2026-12-11', allDay: true },
  ];
  const moments = reminderMoments(events, 10);
  assert.deepEqual(moments.map(item => [item.title, item.minutes]), [['Review', 30], ['Standup', 10], ['Review', 5]]);
  const due = dueReminders(moments, start - 11 * 60000, start - 9 * 60000, new Set());
  assert.deepEqual(due.map(item => item.title), ['Standup']);
  assert.deepEqual(dueReminders(moments, start - 11 * 60000, start - 9 * 60000, new Set([due[0].key])), []);
  assert.deepEqual(dueReminders(moments, start - 60 * 60000, start - 15 * 60000, []), [], 'a reminder 15 minutes late is dropped');
  assert.equal(reminderMoments(events, 0).length, 2, 'no default reminder');
});

test('the reminder body says when and where', () => {
  const moment = { start: 600000, location: 'Room 1', allDay: false };
  assert.equal(reminderBody(moment, 0), 'In 10 min · Room 1');
  assert.equal(reminderBody(Object.assign({}, moment, { location: '' }), 600000), 'Now');
  assert.equal(reminderBody({ start: 86400000, allDay: true, location: '' }, 0), 'Tomorrow');
});
