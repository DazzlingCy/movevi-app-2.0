import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWorkoutPlanRequest as parse, wantsWorkoutPlan } from './workoutPlanRequest';

test('the three sample plans preserve only stated preferences', () => {
  const busy = '我最近很忙，每晚 7 点到家，希望每周给我安排三次 20 分钟左右的跑步？';
  const holiday = '我最近休假，希望每天走个十五分钟，连续一周？';
  const weight = '我最近要减肥 10 斤，帮我安排一个减肥计划？';
  for (const text of [busy, holiday, weight]) assert.equal(wantsWorkoutPlan(text), true, text);
  assert.deepEqual(parse(busy), { activity: 'run', frequency: 3, minutes: 20, time: '19:30', afterArrival: true });
  assert.deepEqual(parse(holiday), { activity: 'walk', frequency: 7, minutes: 15, days: 7 });
  assert.deepEqual(parse(weight), { weightLoss: true, weightTarget: '10 斤' });
  assert.deepEqual(parse('想瘦五公斤'), { weightLoss: true, weightTarget: '5 公斤' });
});

test('distinguishes a weekly routine from the plan period', () => {
  assert.deepEqual(parse('每周一、三、五，早上六点半，跑步半小时，连续四周'), {
    activity: 'run', weekdays: [1, 3, 5], frequency: 3, time: '06:30', minutes: 30, days: 28,
  });
  assert.deepEqual(parse('每周一到周五，每次步行一刻钟'), {
    activity: 'walk', weekdays: [1, 2, 3, 4, 5], frequency: 5, minutes: 15,
  });
  assert.deepEqual(parse('周二、周四和周日 19:30 快走'), {
    activity: 'walk', weekdays: [2, 4, 0], frequency: 3, time: '19:30',
  });
  assert.deepEqual(parse('一周两次，每次慢跑一个半小时，持续十二周'), {
    activity: 'run', frequency: 2, minutes: 90, days: 84,
  });
  assert.deepEqual(parse('每周三天跑步连续14天'), { activity: 'run', frequency: 3, days: 14 });
  assert.deepEqual(parse('周一周三周五一起跑步').weekdays, [1, 3, 5]);
  assert.deepEqual(parse('每天步行，周末休息').weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(parse('每天跑一次，连续7天'), { activity: 'run', frequency: 7, days: 7 });
  assert.deepEqual(parse('连续七天步行15分钟'), { activity: 'walk', frequency: 7, minutes: 15, days: 7 });
  assert.deepEqual(parse('不要游泳，每周要跑3天'), { activity: 'run', frequency: 3 });
  assert.deepEqual(parse('帮我安排每周三次，每次20分钟'), { frequency: 3, minutes: 20 });
});

test('handles clock times separately from session length and commute frequency', () => {
  assert.deepEqual(parse('每晚七点半到家，每周跑两次'), {
    activity: 'run', frequency: 2, time: '20:00', afterArrival: true,
  });
  assert.deepEqual(parse('每晚7点到家，晚上8点15分快走，每周2次，每次20分钟'), {
    activity: 'walk', frequency: 2, time: '20:15', minutes: 20,
  });
  assert.deepEqual(parse('每周跑步三次，我每天工作八小时'), { activity: 'run', frequency: 3 });
  assert.deepEqual(parse('每天晚上8点 20分钟跑步'), { activity: 'run', frequency: 7, time: '20:00', minutes: 20 });
  assert.deepEqual(parse('不想跑步，改为每周两次快走'), { activity: 'walk', frequency: 2 });
  assert.equal(parse('每晚七点到家，八点跑步').time, '20:00');
});

test('weekly training days and explicit one-week limits do not become competing periods', () => {
  assert.deepEqual(parse('每周散步四天，坚持四周'), { activity: 'walk', frequency: 4, days: 28 });
  assert.deepEqual(parse('每周慢跑三天，每次20分钟'), { activity: 'run', frequency: 3, minutes: 20 });
  assert.deepEqual(parse('接下来一周跑三次'), { activity: 'run', frequency: 3, days: 7 });
  assert.deepEqual(parse('制定一个为期一周跑步3次的计划'), { activity: 'run', frequency: 3, days: 7 });
  assert.equal(wantsWorkoutPlan('下周开始跑步'), true);
});

test('keeps weekday selections next to a start time or weekend rest instruction', () => {
  for (const text of ['每周1、3、5 7:00慢跑20分钟', '每周一三五七点慢跑二十分钟']) {
    assert.deepEqual(parse(text), { activity: 'run', frequency: 3, weekdays: [1, 3, 5], time: '07:00', minutes: 20 });
  }
  assert.deepEqual(parse('每周一三五跑步，周末休息'), { activity: 'run', frequency: 3, weekdays: [1, 3, 5] });
  assert.deepEqual(parse('每周跑步三次，不要安排在周末'), { activity: 'run', frequency: 3, weekdays: [1, 3, 5] });
  assert.ok(parse('每周跑六次，周末休息').error);
});

test('rejects conflicts, unsupported requests and out-of-range values', () => {
  for (const text of [
    '', '今天什么天气', '我想制定一份学习计划，每周3次', '每晚画画半小时', '不要跑步', '每周三次瑜伽', '一周游泳三次',
    '跑步每周零次', '每周8次跑步', '每周两次跑步，周一三五', '每天跑步三次',
    '每天步行4分钟', '步行121分钟', '每周跑步30分钟，每次20分钟',
    '步行0天', '跑步85天', '连续13周跑步', '每周25点散步', '每天19:60跑步', '每次跑步-5分钟',
  ]) assert.ok(parse(text).error, text);
  for (const text of ['跑步1天，每次5分钟，每周1次', '连续84天，每周7次，每次走120分钟']) {
    assert.equal(parse(text).error, undefined, text);
  }
});

test('keeps ordinary route searches in route mode', () => {
  for (const text of [
    '去海边跑20分钟', '去森林里轻松跑半小时', '今天忙了一天，想去海边跑步', '周末在家轻松跑20分钟',
    '每晚7点到家，想去巴黎跑20分钟', '不要计划，想在海边跑步', '减脂慢跑20分钟',
  ]) assert.equal(wantsWorkoutPlan(text), false, text);
  for (const text of ['减重5公斤', '每周去海边跑三次', '连续7天慢跑', '周一周三快走', '给我制定一个锻炼方案']) {
    assert.equal(wantsWorkoutPlan(text), true, text);
  }
});
