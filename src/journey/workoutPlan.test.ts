import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkoutPlan } from './workoutPlan';
import { getSceneContentRoute } from './runScenes';

const start = Date.parse('2026-12-30T18:41:00+08:00');
function generate(query: string, now = start) {
  const result = createWorkoutPlan(query, now);
  if ('error' in result) assert.fail(result.error);
  for (const week of result.weeks) {
    for (const { entry } of week.sessions) assert.ok(getSceneContentRoute(entry));
  }
  return result;
}

test('weekly runs are spaced out after the commute even across New Year', () => {
  const query = '我最近很忙，每晚 7 点到家，希望每周给我安排三次 20 分钟左右的跑步？';
  const plan = generate(query);
  assert.equal(plan.time, '19:30');
  assert.equal(plan.weeks.length, 4);
  assert.deepEqual(plan.weeks[0].sessions.map(day => day.date), ['2026-12-30', '2027-01-01', '2027-01-03']);
  for (const week of plan.weeks) {
    assert.equal(week.sessions.length, 3);
    assert.deepEqual(week.target, { activity: 'run', minutes: 20 });
  }
  assert.equal(generate(query, start + 3600000).weeks[0].start, '2026-12-31');
});

test('holiday walks cover seven consecutive dates and use existing routes', () => {
  const plan = generate('我最近休假，希望每天走个十五分钟，连续一周？');
  assert.equal(plan.weeks.length, 1);
  const week = plan.weeks[0];
  assert.equal(week.sessions.length, 7);
  assert.deepEqual(week.target, { activity: 'walk', minutes: 15 });
  assert.equal(new Set(week.sessions.map(item => item.entry.image)).size, 7);
  assert.equal(week.sessions.at(-1)?.date, '2027-01-05');
});

test('weight goal produces a gradual starter plan and respects explicit limits', () => {
  const plan = generate('我最近要减肥 10 斤，帮我安排一个减肥计划？');
  assert.equal(plan.weightTarget, '10 斤');
  assert.deepEqual(plan.weeks.map(week => week.target.minutes), [15, 20, 25, 30]);
  assert.ok(plan.weeks.every(week => week.sessions.length === 4 && week.target.activity === 'walk'));
  const custom = generate('想减重，每周一三五步行20分钟，连续两周');
  assert.deepEqual(custom.weeks.map(week => week.target.minutes), [20, 20]);
  assert.deepEqual(custom.weeks[0].sessions.map(day => new Date(day.date).getUTCDay()), [3, 5, 1]);
});

test('morning workouts start the next day if the time has already passed', () => {
  const plan = generate('每周跑3次，早上六点半，每次20分钟');
  assert.equal(plan.time, '06:30');
  assert.equal(plan.weeks[0].start, '2026-12-31');
});

test('invalid inputs produce no plan', () => {
  for (const query of ['每周跑八次', '每次跑0分钟', '每周三次游泳', '天气如何']) {
    assert.ok('error' in createWorkoutPlan(query), query);
  }
});
