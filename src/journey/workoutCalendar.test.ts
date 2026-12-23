import assert from 'node:assert/strict';
import test from 'node:test';
import {
  finishWorkoutDay, getCalendarMonth, getPlanWeekDates, getPlanWeekIndex, initialCalendarDate, preferredWeekDate,
} from './workoutCalendar';
import type { WorkoutPlan } from './workoutPlan';

const entry = { image: 'beach-sydney', title: '悉尼', cityId: 'sydney', routeLandmark: '悉尼歌剧院' };
const target = { activity: 'run', minutes: 20 } as const;
const plan: WorkoutPlan = {
  query: '每周跑三次，持续十天', title: '慢跑计划', createdAt: Date.parse('2026-12-30'),
  days: 10, frequency: 3,
  weeks: [
    { start: '2026-12-30', end: '2027-01-05', target,
      sessions: ['2026-12-30', '2027-01-01', '2027-01-03'].map(date => ({ date, entry })) },
    { start: '2027-01-06', end: '2027-01-08', target,
      sessions: ['2027-01-06', '2027-01-08'].map(date => ({ date, entry })) },
  ],
};

test('month bounds and Monday-first padding use UTC dates, including leap years', () => {
  assert.equal(getCalendarMonth('2024-01').leading, 0);
  assert.equal(getCalendarMonth('2025-06').leading, 6);
  assert.equal(getCalendarMonth('2025-02').days.length, 28);
  const february = getCalendarMonth('2024-02');
  assert.equal(february.days.length, 29);
  assert.deepEqual(february.days.at(-1), { date: '2024-02-29' });
  assert.equal(february.leading, 3);
});

test('training and rest days use plan indices across New Year and a partial final week', () => {
  const december = getCalendarMonth('2026-12', plan);
  const january = getCalendarMonth('2027-01', plan);
  assert.equal(december.next, '2027-01');
  assert.equal(january.previous, '2026-12');
  assert.deepEqual(december.days[28], { date: '2026-12-29' });
  assert.deepEqual(december.days[29], { date: '2026-12-30', weekIndex: 0, sessionIndex: 0 });
  assert.deepEqual(december.days[30], { date: '2026-12-31', weekIndex: 0 });
  assert.deepEqual(january.days[0], { date: '2027-01-01', weekIndex: 0, sessionIndex: 1 });
  assert.deepEqual(january.days[4], { date: '2027-01-05', weekIndex: 0 });
  assert.deepEqual(january.days[5], { date: '2027-01-06', weekIndex: 1, sessionIndex: 0 });
  assert.deepEqual(january.days[7], { date: '2027-01-08', weekIndex: 1, sessionIndex: 1 });
  assert.deepEqual(january.days[8], { date: '2027-01-09' });
});

test('plan weeks include rest dates, cross New Year, and end on the final plan date', () => {
  assert.deepEqual(getPlanWeekDates(plan, 0), [
    '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05',
  ]);
  assert.deepEqual(getPlanWeekDates(plan, 1), ['2027-01-06', '2027-01-07', '2027-01-08']);
});

test('week selection follows plan boundaries and clamps outside the plan without marking extra training dates', () => {
  for (const date of ['2026-12-01', '2026-12-30', '2027-01-04', '2027-01-05']) {
    assert.equal(getPlanWeekIndex(plan, date), 0);
  }
  for (const date of ['2027-01-06', '2027-01-07', '2027-01-08', '2027-02-01']) {
    assert.equal(getPlanWeekIndex(plan, date), 1);
  }
  assert.equal(getCalendarMonth('2027-02', plan).days[0].weekIndex, undefined);
});

test('selecting a week prefers unfinished training, then the first session, then the first rest day', () => {
  const finished = { date: '2027-01-07', entry, completed: true };
  const pending = { date: '2027-01-08', entry };
  const week = { ...plan.weeks[1], sessions: [finished, pending] };
  const partial = { ...plan, weeks: [plan.weeks[0], week] };
  assert.equal(preferredWeekDate(partial, 1), '2027-01-08');
  assert.equal(preferredWeekDate(finishWorkoutDay(partial, pending.date, 1), 1), '2027-01-07');
  assert.equal(preferredWeekDate({ ...plan, weeks: [plan.weeks[0], { ...week, sessions: [] }] }, 1), '2027-01-06');
});

test('opens on today, next session, or last session as appropriate', () => {
  assert.equal(initialCalendarDate('2026-12-29'), '2026-12-29');
  assert.equal(initialCalendarDate('2026-12-29', plan), '2026-12-30');
  assert.equal(initialCalendarDate('2026-12-31', plan), '2027-01-01');
  assert.equal(initialCalendarDate('2027-01-03', plan), '2027-01-03');
  assert.equal(initialCalendarDate('2027-01-05', plan), '2027-01-06');
  assert.equal(initialCalendarDate('2027-02-01', plan), '2027-01-08');
});

test('unstarted sessions, invalid times and rest days do not count', () => {
  for (const seconds of [0, -1, NaN, Infinity]) {
    assert.equal(finishWorkoutDay(plan, '2027-01-01', seconds), plan);
  }
  assert.equal(finishWorkoutDay(plan, '2027-01-02', 1800), plan);
});

test('early and on-target finishes both check off only the selected session once', () => {
  const date = '2027-01-01';
  const done = finishWorkoutDay(plan, date, 1);
  assert.equal(plan.weeks[0].sessions[1].completed, undefined);
  assert.deepEqual(done.weeks.flatMap(w => w.sessions.filter(d => d.completed).map(d => d.date)), [date]);
  assert.equal(initialCalendarDate(date, done), '2027-01-03');
  assert.equal(finishWorkoutDay(done, date, 1300), done);
  const next = finishWorkoutDay(done, '2027-01-08', 1200);
  assert.equal(next.weeks[1].sessions[1].completed, true);
  assert.equal(next.weeks[0].sessions[1].completed, true);
  assert.equal(initialCalendarDate('2027-01-08', next), '2027-01-08');
});
