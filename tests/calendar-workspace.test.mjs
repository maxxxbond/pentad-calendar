import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dayKey, parseDayKey } from '../src/pentad_calendar/ui/logic/organizer.mjs';
import { weekDates, plusDays, plusMonths, filtered, sources, agendaGroups, positioned, plannerLayout, weekBlocks, inputFrom, draftFrom, identity, refreshedOccurrence, draftChanged, rebaseDraft, dateWithDirection, endAfterStartMove } from '../src/pentad_calendar/ui/logic/calendar-workspace.mjs';

const day = parseDayKey('2026-12-21');
const d = (title, start, end, extra = {}) => ({title, start, end, allDay:true, sourceId:'holidays', ...extra});
const at = (hours, minutes = 0, date = 21) => new Date(2026, 11, date, hours, minutes).toISOString();
const t = (title, start, end, extra) => d(title, start, end, {allDay:false, sourceId:'team', ...extra});

test('locale week starts, month ends and years use civil dates', () => {
  assert.deepEqual(weekDates(day, 1).map(dayKey).slice(0, 2), ['2026-12-21', '2026-12-22']);
  assert.equal(dayKey(weekDates(day, 6)[6]), '2026-12-25');
  assert.equal(dayKey(plusMonths(parseDayKey('2028-01-31'), 1)), '2028-02-29');
  assert.equal(dayKey(plusMonths(parseDayKey('2026-12-31'), 1)), '2027-01-31');
});

test('hide sources by ID and search notes as well as titles, with one on-device calendar', () => {
  const events = [d('Off', '2026-12-21', '2026-12-22', {note:'Planning'}), t('Planning', at(10), at(11))];
  assert.deepEqual(filtered(events, ['holidays'], ' PLAN '), [events[1]]);
  assert.equal(filtered(events, [], 'plan').length, 2);
  assert.deepEqual(sources([{id:'team',label:'Work'}, {id:'pentad-local'}], events, 'On device').map(s=>s.id), ['pentad-local','team','holidays']);
});

test('agenda lists crossing midnight or month bounds once, never includes exclusive ends', () => {
  const events = [d('Before', '2026-12-17','2026-12-21'), d('Week off','2026-12-19','2026-12-26'),
    t('Night',at(23),at(1,0,22)),d('Next','2026-12-28','2026-12-29')];
  const groups = agendaGroups(events, weekDates(day, 1));
  assert.deepEqual(groups.map(g => [dayKey(g.date), g.rows.map(r => r.title)]), [['2026-12-21',['Week off','Night']]]);
  assert.deepEqual(agendaGroups(events,[plusDays(day,1)])[0].rows.map(e=>e.title), ['Week off','Night']);
});

test('overlap chains split into independent lanes, preserve selection and unique occurrence keys', () => {
  const a = t('A', at(9), at(11)), b = t('B', at(10), at(12)), c = t('C', at(11,30), at(12,30)), solo = t('C', at(13), at(14));
  const result = positioned([a,b,c,solo],day,30,b);
  assert.deepEqual(result.map(e => [e.column,e.columns]), [[0,2],[1,2],[0,2],[0,1]]);
  assert.deepEqual(result.map(e=>e.offset), [0,0.28,0,0]);
  assert.ok(result[1].fraction > result[0].fraction);
  assert.notEqual(identity(c),identity(solo));
});

test('night events clip to each occupied day; a minimum hit area never crosses the 24h grid', () => {
  const events = [t('Late',at(23,56),at(0,8,22)), d('Holiday','2026-12-21','2026-12-22')];
  const [first] = positioned(events,day,30), [second] = positioned(events,plusDays(day,1),30);
  assert.deepEqual([first.startMinute,first.endMinute,second.startMinute,second.endMinute],[1410,1440,0,30]);
});

test('all-day form exposes inclusive last day and round-trips the exclusive stored end', () => {
  const record = d('Break','2026-12-24','2026-12-27',{uid:'e',repeat:'weekly',note:'Hi',reminderMinutes:0});
  const f = draftFrom(day,record);
  assert.deepEqual([f.startDay,f.endDay],['2026-12-24','2026-12-26']);
  assert.deepEqual(inputFrom(f).value,{uid:'e',title:'Break',start:record.start,end:record.end,allDay:true,note:'Hi',repeat:'weekly',reminderMinutes:0});
});

test('invalid days, missing title and reversed times never get passed to Organizer', () => {
  const f = {...draftFrom(day,null),title:' Test '};
  assert.equal(inputFrom({...f,title:' '}).error,'title');
  assert.equal(inputFrom({...f,startDay:'2026-02-30'}).error,'date');
  assert.equal(inputFrom({...f,endTime:'24:00'}).error,'date');
  assert.equal(inputFrom({...f,endTime:'08:00'}).error,'order');
  assert.equal(inputFrom(f).value.title,'Test');
});

test('local editing does not move fold-hour instants, and a nonexistent DST wall time is rejected', () => {
  const moduleUrl = new URL('../src/pentad_calendar/ui/logic/calendar-workspace.mjs', import.meta.url).href;
  const r = spawnSync(process.execPath,['--input-type=module','-e',`
    import {draftFrom,inputFrom,localTimestamp} from ${JSON.stringify(moduleUrl)};
    import assert from 'node:assert/strict';
    const record = {uid:'x',allDay:false,title:'Fold',start:'2026-10-25T02:25:00+01:00',end:'2026-10-25T02:55:00+01:00'};
    assert.equal(new Date(record.start).getTimezoneOffset(), -60);
    assert.equal(inputFrom(draftFrom(new Date(), record)).value.start, '2026-10-25T01:25:00.000Z');
    assert.equal(localTimestamp('2026-03-29','02:15'),null);
  `],{env:{...process.env,TZ:'Europe/Berlin'},encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
});

test('docking the source list never takes width from the planner', () => {
  for (const details of [false, true]) {
    const dock = details ? 1406 : 1140;
    assert.equal(plannerLayout(dock - 1, details).hasSidebar, false);
    assert.equal(plannerLayout(dock, details).hasSidebar, true);
    assert.equal(plannerLayout(dock - 1, details).centerWidth, plannerLayout(dock, details).centerWidth);
    const first = details ? 880 : 1;
    let previous = 0;
    for (let width = first; width <= 1600; width++) {
      const current = plannerLayout(width, details);
      assert.ok(current.centerWidth >= previous, `planner shrank at ${width}`);
      const inspector = details && !current.overlayDetails ? current.inspectorWidth : 0;
      assert.ok(current.centerX + current.centerWidth + inspector <= width);
      previous = current.centerWidth;
    }
  }
  assert.equal(plannerLayout(979, true).centerWidth, 713);
  assert.equal(plannerLayout(980, true).centerWidth, 714);
});

test('compressed overlaps become one timed group; roomy lanes and isolated cards stay distinct', () => {
  const events = [t('First', at(10), at(11)), t('Second', at(10,15), at(12)),
    t('Third', at(10,30), at(11,30)), t('Solo', at(14), at(15))];
  const narrow = weekBlocks(events, day, 34, 60, 4, 48);
  assert.deepEqual(narrow[0],
    {startMinute:600,endMinute:720,paintStartMinute:600,paintEndMinute:720,count:3,firstEvent:events[0],lastEvent:events[1],event:null,fraction:1,offset:0});
  assert.equal(narrow[1].event.title, 'Solo');
  const roomy = weekBlocks(events, day, 34, 156, 4, 48);
  assert.deepEqual(roomy.map(block => block.event.title), events.map(event => event.title));
  assert.deepEqual(roomy.slice(0,3).map(block => block.fraction), [1/3,1/3,1/3]);
  assert.deepEqual(weekBlocks([], day, 34, 60, 4, 48), []);
});

test('two distant overlap groups never become one count', () => {
  const events = [t('Morning', at(9), at(11)), t('Midmorning', at(10), at(11)),
    t('Afternoon', at(14), at(16)), t('Later', at(15), at(17))];
  const blocks = weekBlocks(events, day, 34, 60, 4, 48);
  assert.deepEqual(blocks.map(b => [b.startMinute,b.endMinute,b.count,b.firstEvent.title]),
    [[540,660,2,'Morning'],[840,1020,2,'Afternoon']]);
});

test('a late appointment paints at 23:59 while its separate hit area stays inside the day', () => {
  const events = [t('Last minute', at(23,59), at(0,0,22))];
  const [slot] = weekBlocks(events, day, 34, 120, 4, 48);
  assert.deepEqual([slot.paintStartMinute, slot.paintEndMinute], [1439,1440]);
  assert.deepEqual([slot.startMinute, slot.endMinute], [1406,1440]);
});

test('aggregate announcements use the actual event range, not the larger hit footprint', () => {
  const [group] = weekBlocks([t('Five',at(10),at(10,5)),t('Seven',at(10),at(10,7))], day, 34, 60, 4, 48);
  assert.deepEqual([group.paintStartMinute,group.paintEndMinute,group.endMinute],[600,607,634]);
});

test('occurrence refresh updates the time and title without matching a different source or occurrence', () => {
  const selected = t('Former title', at(10), at(11), {uid:'same'});
  const renamed = t('New title', at(10), at(11,30), {uid:'same'});
  const otherSource = {...renamed,sourceId:'other'};
  const sibling = {...renamed,start:at(10,0,22),end:at(11,30,22)};
  assert.equal(refreshedOccurrence([otherSource, sibling, renamed], selected), renamed);
  assert.equal(refreshedOccurrence([otherSource, sibling], selected), null);
  assert.equal(refreshedOccurrence([renamed, {...renamed}], selected), null);
  assert.equal(refreshedOccurrence([{...sibling, recurrenceId:'occ1'}], {...selected, recurrenceId:'occ1'}).start, sibling.start);
  const oldRangeRow = {sourceId:'work',id:'r2@'+at(10),title:'Old',start:at(10),end:at(11)};
  const newRangeRow = {...oldRangeRow,title:'New',end:at(11,30)};
  assert.equal(refreshedOccurrence([newRangeRow], oldRangeRow), newRangeRow);
});

test('dirty drafts track raw edits and a corrected field reports its own error location', () => {
  const initial = draftFrom(day, null), entered = {...initial,title:'Fixture'};
  assert.equal(draftChanged(initial,{...initial}),false);
  assert.equal(draftChanged(initial,entered),true);
  assert.equal(draftChanged(entered,{...entered,note:'  '}),true);
  for (const [field, value] of [['startDay','2026-02-30'],['endDay','tomorrow'],['startTime','24:01'],['endTime','xx:yy']])
    assert.deepEqual(inputFrom({...entered,[field]:value}),{error:'date',field});
  assert.equal(inputFrom({...entered,endTime:'08:00'}).field,undefined);
});

test('conflict review rebases only the fields edited by the user', () => {
  const opening = {...draftFrom(day, null),uid:'e',title:'Opening title',note:'Opening note',reminderMinutes:15};
  const mine = {...opening,title:'My title',repeat:'weekly'};
  const latest = {...opening,title:'Latest title',note:'Latest note',reminderMinutes:30};
  const resolved = rebaseDraft(opening,mine,latest,true);
  assert.deepEqual(resolved.changedElsewhere,['title','reminder','note']);
  assert.deepEqual(resolved.conflicts,['title']);
  assert.deepEqual([resolved.draft.title,resolved.draft.note,resolved.draft.reminderMinutes,resolved.draft.repeat],
    ['My title','Latest note',30,'weekly']);
  assert.deepEqual(rebaseDraft(opening,mine,latest,false).draft,{...latest,repeat:'weekly'});
});

test('both sides moving one occurrence never merges half of two schedules or loses its original instants', () => {
  const opening = {...draftFrom(day,null),title:'Fixture',startTime:'02:10',endTime:'02:40',
    originalStart:'2026-10-25T02:10:00+02:00',originalEnd:'2026-10-25T02:40:00+02:00'};
  const mine = {...opening,endTime:'02:45'};
  const latest = {...opening,startTime:'02:15',originalStart:'2026-10-25T02:15:00+01:00'};
  const ours = rebaseDraft(opening,mine,latest,true);
  assert.deepEqual(ours.conflicts,['schedule']);
  assert.deepEqual(ours.draft,mine);
  assert.deepEqual(rebaseDraft(opening,mine,latest,false).draft,latest);
});

test('date arrows use civil weeks and do not assume everyone starts the week on Monday', () => {
  const edge = parseDayKey('2027-01-03');
  assert.equal(dayKey(dateWithDirection(edge,'right',1)),'2027-01-04');
  assert.equal(dayKey(dateWithDirection(edge,'home',1)),'2026-12-28');
  assert.equal(dayKey(dateWithDirection(edge,'end',0)),'2027-01-09');
  assert.equal(dayKey(dateWithDirection(edge,'up',1)),'2026-12-27');
  assert.equal(dateWithDirection(edge,'invalid',0),null);
});

test('fall-back week paints both repeated hours and does not invent an overlap', () => {
  const moduleUrl = new URL('../src/pentad_calendar/ui/logic/calendar-workspace.mjs', import.meta.url).href;
  const r = spawnSync(process.execPath,['--input-type=module','-e',`
    import {weekDates,weekAxis,weekTicks,weekBlocks,axisMinute,foldOffset,offsetLabel} from ${JSON.stringify(moduleUrl)};
    import assert from 'node:assert/strict';
    const day = new Date(2026, 9, 25);
    const axis = weekAxis(weekDates(day));
    assert.deepEqual(axis,{day:'2026-10-25',repeatFrom:120,insertAt:180,repeat:60,firstOffset:-120,secondOffset:-60});
    const rows = ['+02:00','+01:00'].map((offset,i) => ({title:'Meeting '+i,start:'2026-10-25T02:10:00'+offset,end:'2026-10-25T02:45:00'+offset,allDay:false}));
    const boxes = weekBlocks(rows, day, 34, 96, 4, 48, axis);
    assert.deepEqual(boxes.map(x => [x.paintStartMinute,x.paintEndMinute,x.columns]),[[130,165,1],[190,225,1]]);
    assert.deepEqual(rows.map(e=>offsetLabel(foldOffset(new Date(e.start)))),['+02:00','+01:00']);
    assert.equal(foldOffset(new Date('2026-10-25T04:10:00+01:00')),null);
    assert.deepEqual(weekTicks(axis).filter(t=>t.offset!==null).map(t=>[t.civil,t.minute]),[[120,120],[120,180]]);
    const ordinary = new Date(2026,9,24,3,0);
    assert.equal(axisMinute(ordinary, ordinary, axis),240);
    assert.equal(axisMinute(ordinary, ordinary, axis, true),180);
    const crossing={title:'Crosses fold',start:'2026-10-25T02:50:00+02:00',end:'2026-10-25T02:20:00+01:00',allDay:false};
    const [separate]=weekBlocks([crossing],day,34,96,4,48,axis);
    assert.deepEqual([separate.paintStartMinute,separate.paintEndMinute],[170,200]);
  `],{env:{...process.env,TZ:'Europe/Berlin'},encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
});

test('half-hour folds insert only the repeated half-hour', () => {
  const moduleUrl = new URL('../src/pentad_calendar/ui/logic/calendar-workspace.mjs', import.meta.url).href;
  const r = spawnSync(process.execPath,['--input-type=module','-e',`
    import {weekDates,weekAxis,weekTicks} from ${JSON.stringify(moduleUrl)};
    import assert from 'node:assert/strict';
    const axis = weekAxis(weekDates(new Date(2026,3,5)));
    assert.equal(axis.repeat,30);
    assert.deepEqual(weekTicks(axis).filter(t=>t.offset!==null).map(t=>[t.civil,t.minute]),[[90,90],[90,120]]);
    assert.equal(weekTicks(null).length,24);
  `],{env:{...process.env,TZ:'Australia/Lord_Howe'},encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
});

test('moving the start keeps the length of the event', () => {
  const from = {startDay:'2027-01-09', startTime:'09:00'}, end = {endDay:'2027-01-09', endTime:'10:30'};
  assert.deepEqual(endAfterStartMove(from, {startDay:'2027-01-09', startTime:'14:00', ...end}), {endDay:'2027-01-09', endTime:'15:30'});
  assert.deepEqual(endAfterStartMove(from, {startDay:'2027-01-09', startTime:'23:15', ...end}), {endDay:'2027-01-10', endTime:'00:45'});
  assert.deepEqual(endAfterStartMove(from, {startDay:'2026-12-31', startTime:'09:00', ...end}), {endDay:'2026-12-31', endTime:'10:30'});
  assert.equal(endAfterStartMove(from, {startDay:'2027-01-09', startTime:'1', ...end}), null);
  assert.equal(endAfterStartMove(from, {startDay:'2027-01-09', startTime:'14:00', endDay:'2027-01-09', endTime:'08:00'}), null);
});
