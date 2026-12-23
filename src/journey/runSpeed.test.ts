import assert from 'node:assert/strict';
import test from 'node:test';
import { getRunSpeedKmh, getWorkoutPhases, WALK_INITIAL_KMH } from './runSpeed';

test('plan segments share the target duration and warm-up is capped at five minutes', () => {
  assert.deepEqual(getWorkoutPhases(5), { warm: 1, main: 3 });
  assert.deepEqual(getWorkoutPhases(15), { warm: 2, main: 11 });
  assert.deepEqual(getWorkoutPhases(20), { warm: 3, main: 14 });
  assert.deepEqual(getWorkoutPhases(60), { warm: 5, main: 50 });
});

test('a planned run warms up, jogs, and cools down on the plan clock, independent of video length', () => {
  const target = { activity: 'run', minutes: 20 } as const;
  const pace = (t: number) => getRunSpeedKmh({ mode: 'smart', profile: 'incline' }, t, 5.8, 42 * 60, target);
  assert.equal(pace(0), WALK_INITIAL_KMH);
  assert.equal(pace(180), 4);
  assert.equal(pace(600), 8);
  assert.equal(pace(1020), 4);
  assert.equal(pace(1200), WALK_INITIAL_KMH);
  assert.equal(pace(1210), WALK_INITIAL_KMH);
  assert.equal(getRunSpeedKmh({ mode: 'custom', kmh: 5 }, 75, 5.8, 42 * 60, target), 5);
});

test('a planned walk uses the walking speed even when the scene supplied a running profile', () => {
  const target = { activity: 'walk', minutes: 15 } as const;
  const pace = (t: number) => getRunSpeedKmh({ mode: 'smart', profile: 'weekend-home' }, t, 4.5, 35 * 60, target);
  assert.equal(pace(120), 4);
  assert.equal(pace(450), 4.4);
  assert.equal(pace(780), 4);
  for (let t = 0; t <= 900; t++) assert.ok(pace(t) >= WALK_INITIAL_KMH && pace(t) <= 4.5);
});

test('planned walks use the walking profile independently of the route running pace', () => {
  const walking = { mode: 'smart', profile: 'walk' } as const;
  const duration = 15 * 60;
  for (const distance of [1, 2.5, 6]) {
    const pace = (seconds: number) => getRunSpeedKmh(walking, seconds, distance, duration);
    assert.equal(pace(0), 3.5);
    assert.equal(pace(0), WALK_INITIAL_KMH);
    assert.ok(pace(duration / 2) > pace(0));
    assert.equal(pace(duration), pace(0));
    assert.equal(pace(duration + 60), pace(0));
    for (let t = 0; t <= duration; t++) assert.ok(pace(t) >= 3.5 && pace(t) <= 4.5);
  }
});

test('custom speed and regular running profiles keep their existing behavior', () => {
  assert.equal(getRunSpeedKmh({ mode: 'custom', kmh: 4.7 }, 60, 5, 1800), 4.7);
  assert.equal(getRunSpeedKmh({ mode: 'smart', profile: 'weekend-home' }, 0, 5, 1800), 8.4);
  assert.equal(getRunSpeedKmh({ mode: 'smart' }, 0, 5, 1800), 7);
});
