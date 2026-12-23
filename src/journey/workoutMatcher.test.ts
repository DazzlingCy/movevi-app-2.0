import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { RUN_SCENE_ROUTE_POOL, RUN_SCENE_SIDEBAR_TAGS } from './runSceneTags';
import { getSceneContentRoute, runSceneImage } from './runScenes';
import { matchWorkout } from './workoutMatcher';

function matches(input: string) {
  const result = matchWorkout(input);
  assert.ok(result.entries.length > 0 && result.entries.length <= 6, input);
  const routes = result.entries.map(entry => {
    assert.ok(RUN_SCENE_ROUTE_POOL.includes(entry));
    const route = getSceneContentRoute(entry);
    assert.ok(route);
    return route;
  });
  assert.equal(new Set(routes.map(route => route.id)).size, routes.length);
  return { ...result, routes };
}

test('all candidate routes have local card and detail covers', () => {
  for (const entry of RUN_SCENE_ROUTE_POOL) {
    const cardPath = runSceneImage(entry, 'card');
    const detailPath = runSceneImage(entry);
    const card = statSync(resolve('public', cardPath));
    const detail = statSync(resolve('public', detailPath));
    assert.ok(card.isFile() && card.size > 0, cardPath);
    assert.ok(detail.isFile() && detail.size > 0, detailPath);
    if (!entry.coverImage) {
      assert.equal(detailPath, `./images/run-scenes/${entry.image}.webp`);
      assert.ok(card.size < detail.size, `Expected a smaller card for ${entry.image}`);
    }
  }
});

test('matches scenery, time and distance using the existing route cards', () => {
  const beach = matches('想在海边慢跑 20 分钟');
  assert.equal(beach.minutes, 20);
  assert.match(beach.entries[0].image, /^beach-/);
  assert.ok(beach.routes[0].durationMinutes <= 25);

  const forest = matches('去森林里轻松跑半小时');
  assert.equal(forest.minutes, 30);
  assert.match(forest.entries[0].image, /^forest-/);
  assert.ok(Math.abs(forest.routes[0].durationMinutes - 30) <= 2);
  assert.equal(matches('二十分钟').routes[0].durationMinutes, 20);
  assert.equal(matches('3.2 公里').routes[0].distanceKm, 3.2);
  assert.equal(matches('慢跑一个半小时').minutes, 90);
  assert.equal(matches('坐了八个小时，想走走').minutes, null);
});

test('parses standalone units only, not English words or clock times', () => {
  assert.equal(matches('3.2 km run').routes[0].distanceKm, 3.2);
  assert.equal(matches('慢跑 1 h 30 min').minutes, 90);
  assert.equal(matches('跑步 20 分').minutes, 20);
  assert.equal(matches('早上七点三十分，开始跑步').minutes, null);
  assert.equal(matches('十分喜欢海边慢跑').minutes, null);
  assert.equal(matchWorkout('3 hiking routes').minutes, null);
  assert.equal(matches('推荐 5 Kyoto').entries[0].image, 'break-kyoto');
  assert.equal(matchWorkout('5 kids').entries.length, 0);
  assert.deepEqual(matches('以 5 km/h 跑步').entries, matches('跑步').entries);
  assert.equal(matchWorkout('3 mineral').minutes, null);
});

test('prioritizes explicit city, country and landmark over generic goals', () => {
  assert.equal(matches('想逛京都的街巷').entries[0].image, 'break-kyoto');
  assert.ok(matches('想在巴黎跑步').routes.every(route => route.cityId === 'paris'));
  assert.equal(matches('法国巴黎圣母院').entries[0].image, 'architecture-paris');
  assert.equal(matches('上海外滩').routes[0].landmarks[0], '外滩');
  assert.ok(matches('去日本跑步').routes.every(route => ['tokyo', 'scene-break-kyoto'].includes(route.cityId)));
});

test('recognizes conversational walking requests and keeps scenery ahead of time-of-day hints', () => {
  assert.equal(matches('下班后走半小时').minutes, 30);
  assert.equal(matches('想走个十五分钟。').minutes, 15);
  const forest = matches('想去森林里晨跑20分钟，每周三次');
  assert.ok(forest.entries.slice(0, 3).every(entry => entry.image.startsWith('forest-')));
  assert.equal(matches('每周一三五跑步，周末休息').modeId, undefined);
});

test('uses the existing sidebar modes for home, desk and incline requests', () => {
  for (const [text, cover] of [
    ['周末在家轻松跑 20 分钟', 'weekend-at-home'],
    ['今天不想出门，想跑半小时', 'weekend-at-home'],
    ['想挑战坡度训练', 'incline-training'],
    ['周末在家挑战爬坡', 'incline-training'],
    ['坐了一整天，想放松肩颈', 'desk-break'],
  ]) {
    assert.equal(matches(text).modeId, RUN_SCENE_SIDEBAR_TAGS.find(tag => tag.cover === cover)?.mode.id);
  }
  assert.equal(matches('周末在家轻松跑 20 分钟').routes[0].durationMinutes, 20);
  assert.match(matches('想挑战坡度训练').routes[0].landmarks.join(''), /坡/);
});

test('respects exclusions and abstains for unrelated queries', () => {
  const result = matches('不要爬坡，想去森林慢跑半个小时');
  assert.equal(result.modeId, undefined);
  assert.equal(result.minutes, 30);
  // The last character of 吉隆坡, 科伦坡 and 新加坡 is part of a place name.
  for (const route of result.routes) {
    assert.doesNotMatch(route.landmarks.join(' ').replace(/吉隆坡|科伦坡|新加坡/g, ''), /坡/);
  }
  assert.equal(matches('不要爬坡，想去吉隆坡森林生态公园').routes[0].cityId, 'kuala-lumpur');
  assert.ok(matches('想跑步，不去巴黎').routes.every(route => route.cityId !== 'paris'));
  for (const query of ['', '  ', '今天天气怎么样', '我想游泳十分钟', '篮球训练']) {
    assert.deepEqual(matchWorkout(query).entries, [], query);
  }
});
