import test from 'node:test';
import assert from 'node:assert/strict';
import { idleSession, focusMinutes, startFocus, advance, remainingSeconds, clock, dayKey, appKey, addUsage,
  parseUsage, serializeUsage, topApps, dayTotal, duration, KEEP_DAYS, MAX_SAMPLE_SECONDS }
  from '../src/pentad_calendar/ui/logic/focus-session.mjs';

test('a focus session runs, turns into a break, then ends', () => {
  const start = startFocus(25, 5, 0);
  assert.equal(start.phase, 'focus');
  assert.equal(remainingSeconds(start, 60000), 24 * 60);
  assert.deepEqual(advance(start, 1000), { session: start, ended: '' });
  const breakTime = advance(start, 25 * 60000);
  assert.equal(breakTime.ended, 'focus');
  assert.equal(breakTime.session.phase, 'break');
  assert.equal(breakTime.session.endsAt, 30 * 60000);
  const done = advance(breakTime.session, 30 * 60000);
  assert.equal(done.ended, 'break');
  assert.equal(done.session.phase, 'idle');
});

test('no break means focus ends straight in idle; odd lengths fall back', () => {
  const done = advance(startFocus(50, 0, 0), 50 * 60000);
  assert.deepEqual([done.ended, done.session.phase], ['focus', 'idle']);
  assert.equal(focusMinutes(7), 25);
  assert.equal(startFocus(90, 99, 0).breakMinutes, 5);
  assert.equal(remainingSeconds(idleSession(), 5), 0);
});

test('clock and duration formats', () => {
  assert.equal(clock(65), '01:05');
  assert.equal(clock(3725), '1:02:05');
  assert.equal(duration(30, null), '< 1 min');
  assert.equal(duration(12 * 60 + 5, null), '12 min');
  assert.equal(duration(65 * 60, null), '1 h 05 min');
});

test('usage adds capped samples per app and day and keeps two weeks', () => {
  let usage = addUsage({}, '2026-12-02', 'firefox', 60);
  usage = addUsage(usage, '2026-12-02', 'firefox', 3600);
  usage = addUsage(usage, '2026-12-02', 'kitty', 30);
  usage = addUsage(usage, '2026-12-02', '', 30);
  assert.deepEqual(usage['2026-12-02'], { firefox: 60 + MAX_SAMPLE_SECONDS, kitty: 30 });
  for (let day = 1; day <= KEEP_DAYS + 3; day++) usage = addUsage(usage, `2026-11-${String(day).padStart(2, '0')}`, 'a', 10);
  assert.equal(Object.keys(usage).length, KEEP_DAYS);
  assert.ok(usage['2026-12-02']);
});

test('usage file round trip drops garbage', () => {
  const days = { '2026-12-02': { firefox: 300 } };
  assert.deepEqual(parseUsage(serializeUsage(days)), days);
  assert.deepEqual(parseUsage('{"version":1,"days":{"bad":{"a":1},"2026-12-01":{"a":-5,"b":"x","c":7}}}'), { '2026-12-01': { c: 7 } });
  assert.deepEqual(parseUsage('nope'), {});
});

test('top apps and totals', () => {
  const usage = { d: { a: 100, b: 400, c: 200 } };
  assert.deepEqual(topApps(usage, 'd', 2), [{ app: 'b', seconds: 400, share: 1 }, { app: 'c', seconds: 200, share: 0.5 }]);
  assert.equal(dayTotal(usage, 'd'), 700);
  assert.deepEqual(topApps(usage, 'none'), []);
  assert.equal(dayKey(new Date(2026, 0, 5, 12)), '2026-01-05');
  assert.equal(appKey(' Firefox '), 'firefox');
});
