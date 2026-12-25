import test from 'node:test';
import assert from 'node:assert/strict';
import { changeLocalEvents, dayKey, localOccurrences, maxLocalEvents, parseDayKey, parseOrganizer }
  from '../src/pentad_calendar/ui/logic/organizer.mjs';
import { dueReminders, localReminderPlan } from '../src/pentad_calendar/ui/logic/calendars.mjs';
import { parseDocument } from '../src/pentad_calendar/ui/logic/calendar-storage.mjs';

const old = { schemaVersion: 1, tab: 'tasks', collapsed: true,
  tasks: [{ id: 'keep', text: 'Keep', done: false, createdAt: 123 }] };
const input = { title: 'Planning', start: '2026-12-21T11:00:00+01:00',
  end: '2026-12-21T12:00:00+01:00', allDay: false };
const range = (start, end) => ({ start: parseDayKey(start), end: parseDayKey(end) });
const add = (data, id = 'event-test') => {
  const change = changeLocalEvents([], data, id);
  assert.equal(change.ok, true);
  return change.entries;
};

test('legacy organizer reads unchanged; config normalization round-trips local CRUD', () => {
  const migrated = parseOrganizer(old);
  assert.deepEqual(migrated, { ...old, localEvents: [] });
  const doc = { ...migrated, localEvents: add({ ...input, title: '  Planning  ', note: 'bring notes' }) };
  const saved = parseDocument('organizer', JSON.stringify(doc));
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.value, doc);
  assert.equal(doc.localEvents[0].start, '2026-12-21T10:00:00.000Z');
  assert.equal(doc.localEvents[0].title, 'Planning');
  const edited = changeLocalEvents(doc.localEvents, { ...doc.localEvents[0], title: 'Updated' });
  assert.equal(doc.localEvents[0].title, 'Planning');
  assert.equal(edited.entries[0].title, 'Updated');
  assert.deepEqual(changeLocalEvents(edited.entries, { uid: edited.uid }, undefined, true).entries, []);
  assert.equal(changeLocalEvents([], { ...input, uid: edited.uid }).reason, 'missing');
  assert.equal(changeLocalEvents([], { uid: 'remote-uid' }, undefined, true).reason, 'missing');
  for (const localEvents of [null, {}, [{ uid: 'bad' }], [...doc.localEvents, ...doc.localEvents]])
    assert.equal(parseDocument('organizer', JSON.stringify({ ...old, localEvents })).ok, false);
});

test('rejects invalid local input instead of silently shifting dates, trimming notes, or writing to a feed', () => {
  for (const fields of [
    { start: '2026-02-30T08:30:00Z' }, { start: '2026-12-20T25:00:00Z' },
    { start: '2026-12-21T11:00:00' }, { end: input.start }, { title: ' ' }, { title: 'q'.repeat(201) },
    { note: 'a'.repeat(2049) }, { allDay: 'true' }, { repeat: 'yearly' }, { reminderMinutes: false },
    { reminderMinutes: -1 }, { reminderMinutes: 1.5 }, { reminderMinutes: 40321 },
    { start: '2026-02-30', end: '2026-03-04', allDay: true },
    { start: '2026-01-01', end: '2026-06-01', allDay: true, repeat: 'daily' },
  ]) assert.equal(changeLocalEvents([], { ...input, ...fields }, 'event-test').reason, 'invalid', JSON.stringify(fields));
  assert.equal(changeLocalEvents(Array.from({ length: maxLocalEvents }, (_, i) => ({ uid: 'event-' + i })),
    input, 'event-next').reason, 'full');
  assert.equal(changeLocalEvents([], { ...input, uid: 'remote' }).reason, 'missing');
  assert.equal(changeLocalEvents([], input, '__proto__').reason, 'invalid');
});

test('all-day exclusive ends and timed overlaps share a bounded list with stable ids', () => {
  const series = add({ title: 'Holiday', start: '2026-12-30', end: '2027-01-02', allDay: true });
  assert.deepEqual(localOccurrences(series, range('2027-01-02', '2027-01-03')), []);
  const rows = localOccurrences(series, range('2027-01-01', '2027-01-03'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].start, '2026-12-30');
  assert.equal(rows[0].end, '2027-01-02');
  assert.equal(rows[0].sourceId, 'pentad-local');
  assert.equal(rows[0].editable, true);
  assert.equal(rows[0].localUid, 'event-test');
  assert.deepEqual(localOccurrences(series, range('2020-01-01', '2030-01-01')), []);
  const recurring = add({ ...series[0], uid: undefined, start: '1700-01-01', end: '1700-01-03', repeat: 'daily' });
  const today = localOccurrences(recurring, range('2026-12-21', '2026-12-22'));
  assert.equal(today.length, 2);
  assert.equal(new Set(today.map(row => row.id)).size, 2);
  assert.equal(new Set(today.map(row => row.localUid)).size, 1);
});

test('monthly series skip nonexistent dates and never drift from the originally selected day', () => {
  const monthly = add({ title: 'Closing', allDay: true, start: '2024-01-31', end: '2024-02-01', repeat: 'monthly' });
  assert.deepEqual(localOccurrences(monthly, range('2024-01-15', '2024-04-15')).map(e => e.start),
    ['2024-01-31', '2024-03-31']);
  assert.deepEqual(localOccurrences(monthly, range('2026-04-01', '2026-07-01')).map(e => e.start), ['2026-05-31']);
  assert.equal(localOccurrences(monthly, range('2000-01-01', '2000-02-01')).length, 0);
});

test('daily and weekly keep wall time over DST, skip a nonexistent clock time and preserve all-day width', () => {
  const before = process.env.TZ;
  try {
    process.env.TZ = 'Europe/Berlin';
    const rows = add({ title: 'Standup', allDay: false, repeat: 'weekly',
      start: '2026-03-22T09:00:00+01:00', end: '2026-03-22T10:00:00+01:00' });
    const dates = localOccurrences(rows, range('2026-03-22', '2026-04-01'));
    assert.deepEqual(dates.map(e => e.start), ['2026-03-22T08:00:00.000Z', '2026-03-29T07:00:00.000Z']);
    const gap = add({ title: 'Night', allDay: false, repeat: 'daily',
      start: '2026-03-28T02:30:00+01:00', end: '2026-03-28T02:45:00+01:00' });
    assert.deepEqual(localOccurrences(gap, range('2026-03-28', '2026-03-31')).map(e => dayKey(new Date(e.start))),
      ['2026-03-28', '2026-03-30']);
    const fold = add({ title: 'Late night', allDay: false, repeat: 'weekly',
      start: '2026-10-25T02:30:00+01:00', end: '2026-10-25T02:45:00+01:00' });
    assert.equal(localOccurrences(fold, range('2026-10-25', '2026-10-26'))[0].start, '2026-10-25T01:30:00.000Z');
    const weekend = add({ title: 'Two days', allDay: true, repeat: 'weekly', start: '2026-03-21', end: '2026-03-23' });
    assert.equal(localOccurrences(weekend, range('2026-03-29', '2026-03-30'))[0].end, '2026-03-30');
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});

test('local reminders follow the clock, never redeliver the same occurrence, and need no feed or open view', () => {
  const now = new Date('2026-12-21T10:00:00Z').getTime();
  const series = add({ ...input, repeat: 'daily', reminderMinutes: 10 });
  const due = localReminderPlan(series, '2026-12-21');
  const once = dueReminders(due.moments, now - 11 * 60000, now - 10 * 60000, []);
  assert.equal(once.length, 1);
  assert.deepEqual(dueReminders(due.moments, now - 11 * 60000, now - 10 * 60000, [once[0].key]), []);
  // Browsing another date only changes visible event rows, not scheduling.
  localOccurrences(series, range('2020-04-01', '2020-05-10'));
  assert.deepEqual(localReminderPlan(series, '2026-12-21'), due);
  assert.equal(localReminderPlan(add({ ...input, reminderMinutes: null }), '2026-12-21').moments.length, 0);
  assert.equal(localReminderPlan(add({ ...input, reminderMinutes: 0 }), '2026-12-21').moments[0].at, now);
  assert.equal(localReminderPlan(add({ ...input, reminderMinutes: 0 }), '2027-01-01').pending, false);
  assert.equal(localReminderPlan(add({ ...input, reminderMinutes: 0 }), '2026-01-01').pending, true);
  const ahead = add({ ...input, start: '2027-01-18T10:00:00Z', end: '2027-01-18T11:00:00Z', reminderMinutes: 40320 });
  assert.equal(localReminderPlan(ahead, '2026-12-21').moments[0].at, now);
});
