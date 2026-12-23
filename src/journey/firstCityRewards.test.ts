import test from 'node:test';
import assert from 'node:assert/strict';
import { bindFirstCity, claimFirstCityReward, completeFirstCityRoute, emptyFirstCityRewards, FIRST_CITY_REWARDS, FIRST_CITY_TOTAL_COINS, formatRewardCoins, observeFirstCityRewards, readFirstCityRewards, restoreFirstCityJourney, type FirstCityTaskId } from './firstCityRewards';
import { cashBalance, coinBalance, coinDayProgress, readCoinLedger, recordFirstCityReward, type CoinLedger } from './coinRewards';
import { getJourneyCity } from './data';
import { getCityRouteSequence } from './routeList';
import { createDemoJourneyState, getRouteStatus } from './state';

const tokyo = getJourneyCity('tokyo')!;
const routes = getCityRouteSequence(tokyo).map(route => route.id);
const now = Date.parse('2026-11-04T12:00:00+08:00');

test('newcomer preview keeps eight Tokyo routes without crediting seeded progress as first-route reward', () => {
  const initial = emptyFirstCityRewards();
  const journey = restoreFirstCityJourney(initial);
  assert.equal(journey.currentCityId, 'tokyo');
  assert.equal(journey.completedRouteIdsByCity.tokyo.length, 8);
  const rewards = bindFirstCity(initial, journey.currentCityId, journey.completedRouteIdsByCity.tokyo);
  assert.deepEqual(observeFirstCityRewards(rewards, false, 'tokyo', []).achievedTaskIds, []);
  for (const id of ['activation','firstRoute','firstCity'] as const) assert.equal(claimFirstCityReward(rewards, id).success, false);
  const connected = observeFirstCityRewards(rewards, true, 'tokyo', []);
  assert.deepEqual(connected.achievedTaskIds, ['activation']);
  const ran = completeFirstCityRoute(connected, 'tokyo', routes[8]);
  assert.deepEqual(ran.achievedTaskIds, ['activation', 'firstRoute']);
  assert.equal(claimFirstCityReward(ran, 'firstCity').success, false);
});

test('three newcomer rewards total 100,000 coins', () => {
  assert.deepEqual(FIRST_CITY_REWARDS, { activation:16_000, firstRoute:32_000, firstCity:52_000 });
  assert.equal(FIRST_CITY_TOTAL_COINS, 100_000);
  assert.equal(formatRewardCoins(FIRST_CITY_TOTAL_COINS), '100,000 金币');
});

test('the prototype target is Tokyo at eight routes; other preset completed cities do not satisfy first-city task', () => {
  const journey = createDemoJourneyState();
  assert.ok(journey.completedCityIds.length > 0);
  const rewards = bindFirstCity(emptyFirstCityRewards(), journey.currentCityId, journey.completedRouteIdsByCity.tokyo);
  assert.equal(rewards.firstCityId, 'tokyo');
  assert.equal(rewards.completedRouteIds.length, 8);
  assert.ok(!rewards.achievedTaskIds.includes('firstRoute'));
  assert.ok(!rewards.achievedTaskIds.includes('firstCity'));
  assert.strictEqual(observeFirstCityRewards(rewards, false, 'beijing', getJourneyCity('beijing')!.routes.map(r => r.id)), rewards);
});

test('eight and nine routes cannot claim the city reward; ten unique routes unlock it', () => {
  let state = bindFirstCity(emptyFirstCityRewards(), 'tokyo', routes.slice(0,8));
  assert.equal(claimFirstCityReward(state, 'firstCity', now).success, false);
  state = observeFirstCityRewards(state, false, 'tokyo', [...routes.slice(0,8), routes[7], 'unknown']);
  assert.equal(state.completedRouteIds.length, 8);
  state = observeFirstCityRewards(state, false, 'tokyo', routes.slice(0,9));
  assert.equal(state.completedRouteIds.length, 9);
  assert.equal(claimFirstCityReward(state, 'firstCity', now).success, false);
  state = observeFirstCityRewards(state, false, 'tokyo', routes);
  assert.equal(claimFirstCityReward(state, 'firstCity', now).claim?.coins, 52_000);
  assert.strictEqual(observeFirstCityRewards(state, false, 'tokyo', routes), state);
});

test('each task credits the wallet once without changing cash or daily exercise rewards', () => {
  let ledger: CoinLedger = [];
  let state = bindFirstCity(emptyFirstCityRewards(), 'tokyo', routes);
  state = observeFirstCityRewards(state, true, 'tokyo', routes);
  state = completeFirstCityRoute(state, 'tokyo', routes[0]);
  for (const id of ['activation','firstRoute','firstCity'] as const) {
    const result = claimFirstCityReward(state, id, now);
    assert.equal(result.success, true); state = result.state;
    assert.ok(result.claim);
    ledger = recordFirstCityReward(ledger, result.claim);
    assert.strictEqual(recordFirstCityReward(ledger, { ...result.claim, at:now + 1 }), ledger);
    const duplicate = claimFirstCityReward(state, id, now + 1);
    assert.equal(duplicate.success, false); assert.strictEqual(duplicate.state, state);
  }
  assert.strictEqual(bindFirstCity(state, 'paris'), state);
  assert.strictEqual(observeFirstCityRewards(state, true, 'paris', getJourneyCity('paris')!.routes.map(r => r.id)), state);
  assert.equal(state.claims.length, 3);
  assert.deepEqual(ledger, state.claims);
  assert.deepEqual(readCoinLedger(JSON.stringify([...ledger, ...ledger])), ledger);
  assert.equal(coinBalance(ledger), 100_000);
  assert.equal(cashBalance(ledger), 0);
  assert.equal(coinDayProgress(ledger, now).earned, 0);
  assert.equal(claimFirstCityReward(state, 'not-a-task' as FirstCityTaskId, now).success, false);
});

test('achievements survive disconnects, elapsed time and lower live progress after reload', () => {
  let state = bindFirstCity(emptyFirstCityRewards(), 'tokyo', routes);
  state = observeFirstCityRewards(state, true, 'tokyo', routes);
  state = readFirstCityRewards(JSON.stringify(state));
  assert.strictEqual(observeFirstCityRewards(state, false, 'tokyo', []), state);
  assert.equal(claimFirstCityReward(state, 'activation', now + 40 * 86_400_000).success, true);
  assert.equal(claimFirstCityReward(state, 'firstCity', now + 40 * 86_400_000).success, true);
});

test('refresh restores first-city route progression rather than returning to the default eight routes', () => {
  const saved = readFirstCityRewards(JSON.stringify(bindFirstCity(emptyFirstCityRewards(), 'tokyo', routes.slice(0,9))));
  const journey = restoreFirstCityJourney(saved);
  assert.equal(journey.currentCityId, 'tokyo');
  assert.equal(journey.completedRouteIdsByCity.tokyo.length, 9);
  assert.equal(getRouteStatus(journey, 'tokyo', routes[9]), 'discoverable');
  const completed = restoreFirstCityJourney(observeFirstCityRewards(saved, true, 'tokyo', routes));
  assert.ok(completed.completedCityIds.includes('tokyo'));
  assert.equal(completed.completedRouteIdsByCity.tokyo.length, 10);
});

test('a different first selected city stays bound and does not inherit its preset completion', () => {
  const beijing = getJourneyCity('beijing')!;
  const ids = getCityRouteSequence(beijing).slice(0,8).map(r => r.id);
  const saved = bindFirstCity(emptyFirstCityRewards(), beijing.id, ids);
  const restored = restoreFirstCityJourney(saved);
  assert.equal(restored.currentCityId, 'beijing');
  assert.equal(restored.completedRouteIdsByCity.beijing.length, 8);
  assert.ok(!restored.completedCityIds.includes('beijing'));
  assert.strictEqual(bindFirstCity(saved, 'tokyo', routes), saved);
});

test('legacy first cities transfer valid progress in display order to the sole destination in each country', () => {
  for (const [previous, current] of [
    ['shanghai', 'beijing'], ['hangzhou', 'beijing'], ['xian', 'beijing'], ['los-angeles', 'new-york'],
  ]) {
    const oldRoutes = getCityRouteSequence(getJourneyCity(previous)!).map(route => route.id);
    const newRoutes = getCityRouteSequence(getJourneyCity(current)!).map(route => route.id);
    const completedRouteIds = [...oldRoutes.slice(0, 3), oldRoutes[1], oldRoutes[5], newRoutes[3], 'unknown'];
    const legacy = { ...emptyFirstCityRewards(), firstCityId:previous, completedRouteIds };
    const saved = readFirstCityRewards(JSON.stringify(legacy));
    assert.equal(saved.firstCityId, current);
    assert.deepEqual(saved.completedRouteIds, [...newRoutes.slice(0, 3), newRoutes[5]]);
    assert.deepEqual(saved.achievedTaskIds, []);
    assert.deepEqual(readFirstCityRewards(JSON.stringify(saved)), saved);
    assert.deepEqual(bindFirstCity(emptyFirstCityRewards(), previous, completedRouteIds), saved);
    const journey = restoreFirstCityJourney(legacy);
    assert.deepEqual(journey, restoreFirstCityJourney(saved));
    assert.equal(journey.currentCityId, current);
    assert.ok(!journey.completedCityIds.includes(current));
    assert.ok(!(previous in journey.completedRouteIdsByCity));
    const spots = getJourneyCity(current)!.routes.filter(route => saved.completedRouteIds.includes(route.id))
      .flatMap(route => route.landmarks.map(landmark => `${current}:${landmark}`));
    assert.deepEqual(new Set(journey.discoveredSpotKeys.filter(key => key.startsWith(`${current}:`))), new Set(spots));
    assert.deepEqual(journey.completedRouteIdsByCity[current], saved.completedRouteIds);
    assert.deepEqual(journey.revealedRouteIdsByCity[current], saved.completedRouteIds);
    assert.equal(getRouteStatus(journey, current, newRoutes[3]), 'discoverable');
    assert.equal(getRouteStatus(journey, current, newRoutes[4]), 'locked');
  }
});

test('a migrated first city keeps previous claims even when the old route list is missing', () => {
  const firstRoute = claimFirstCityReward({ ...emptyFirstCityRewards(), achievedTaskIds:['firstRoute'] }, 'firstRoute', now).claim!;
  const firstCity = { taskId:'firstCity', amountCents:260, claimedAt:new Date(now).toISOString() };
  const saved = readFirstCityRewards(JSON.stringify({
    ...emptyFirstCityRewards(), firstCityId:'shanghai', claims:[firstRoute, firstRoute, firstCity, firstCity],
  }));
  assert.equal(saved.firstCityId, 'beijing');
  assert.equal(saved.claims.length, 2);
  assert.deepEqual(saved.claims[0], firstRoute);
  assert.deepEqual(readFirstCityRewards(JSON.stringify(saved)), saved);
  assert.equal(claimFirstCityReward(saved, 'firstRoute', now + 1).success, false);
  assert.equal(claimFirstCityReward(saved, 'firstCity', now + 1).success, false);
  const restored = restoreFirstCityJourney(saved);
  assert.equal(restored.completedCityIds.filter(id => id === 'beijing').length, 1);
  assert.equal(restored.completedRouteIdsByCity.beijing.length, getJourneyCity('beijing')!.routes.length);
});

test('bad storage and tampered amounts cannot create extra rewards', () => {
  assert.deepEqual(readFirstCityRewards('broken'), emptyFirstCityRewards());
  const source = observeFirstCityRewards(bindFirstCity(emptyFirstCityRewards(), 'tokyo', routes), true, 'tokyo', routes);
  const valid = claimFirstCityReward(source, 'activation', now).claim!;
  const invalid = [{...valid, coins:999}, {...valid, id:'another-id'}, {...valid,taskId:'missing'}, {...valid, at:'invalid'}];
  const saved = readFirstCityRewards(JSON.stringify({ ...source, completedRouteIds:[...routes, routes[0], 'bad'], claims:[...invalid, valid, valid] }));
  assert.deepEqual(readCoinLedger(JSON.stringify(invalid)), []);
  assert.deepEqual(saved.claims, [valid]);
  assert.equal(saved.completedRouteIds.length, 10);
});

test('old cash claims block a second claim but are not new wallet transactions', () => {
  const old = { taskId:'activation', amountCents:80, claimedAt:new Date(now).toISOString() };
  const saved = readFirstCityRewards(JSON.stringify({ ...emptyFirstCityRewards(), claims:[old, old] }));
  assert.equal(saved.claims.length, 1);
  assert.equal(claimFirstCityReward(saved, 'activation', now).success, false);
  assert.deepEqual(readCoinLedger(JSON.stringify([old])), []);
});

test('only valid completed routes in the bound city satisfy the first-route task, including reruns', () => {
  const state = bindFirstCity(emptyFirstCityRewards(), 'tokyo', routes.slice(0,8));
  assert.strictEqual(completeFirstCityRoute(state, 'paris', routes[0]), state);
  assert.strictEqual(completeFirstCityRoute(state, 'tokyo', 'unknown'), state);
  const next = completeFirstCityRoute(state, 'tokyo', routes[0]);
  assert.equal(next.completedRouteIds.length, 8);
  assert.ok(next.achievedTaskIds.includes('firstRoute'));
  assert.strictEqual(completeFirstCityRoute(next, 'tokyo', routes[0]), next);
  assert.equal(claimFirstCityReward(next, 'firstRoute', now).success, true);
});
