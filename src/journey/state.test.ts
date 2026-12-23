import assert from 'node:assert/strict';
import test from 'node:test';
import { CITY_ROUTE_RELEASE_SCHEDULE, hasPublishedCityRoutes, JOURNEY_CITIES } from './data';
import {
  createDemoJourneyState,
  createPrototypeJourneyState,
  getCandidateCityIds,
  getCityStatus,
  getCompletedRouteIds,
  getCountryLevelProgress,
  getHomeJourneyCityIds,
  getNextCityIds,
  getRouteStatus,
  isJourneyCityComplete,
  journeyReducer,
  validateJourneyCatalogue
} from './state';
import type { JourneyState, RunResult } from './types';
import { getCityRouteSequence } from './routeList';

const tokyoRoutes = () => getCityRouteSequence(JOURNEY_CITIES.find(city => city.id === 'tokyo')!);

const result: RunResult = { distanceKm: 5, durationSeconds: 2_100, calories: 320 };

const blankTokyoState = (): JourneyState => {
  const demo = createDemoJourneyState();
  return {
    ...demo,
    completedRouteIdsByCity: { ...demo.completedRouteIdsByCity, tokyo: [] },
    revealedRouteIdsByCity: { ...demo.revealedRouteIdsByCity, tokyo: [] }
  };
};

const revealAndComplete = (state: JourneyState, order: number) => {
  const routeId = tokyoRoutes()[order - 1].id;
  const revealed = journeyReducer(state, { type: 'REVEAL_ROUTE', cityId: 'tokyo', routeId });
  return journeyReducer(revealed, { type: 'COMPLETE_ROUTE', cityId: 'tokyo', routeId, result });
};

test('prototype journey starts selected city at 8/10 with five completed cities', () => {
  const state = createPrototypeJourneyState('paris');
  assert.equal(state.currentCityId, 'paris');
  assert.deepEqual(state.completedCityIds, ['beijing', 'seoul', 'cairo', 'mexico-city', 'singapore']);
  assert.equal(getCompletedRouteIds(state, 'paris').length, 8);
  const routes = getCityRouteSequence(JOURNEY_CITIES.find(city => city.id === 'paris')!);
  assert.equal(getRouteStatus(state, 'paris', routes[8].id), 'discoverable');
  assert.equal(getRouteStatus(state, 'paris', routes[9].id), 'locked');
  state.completedCityIds.forEach(cityId => assert.equal(getCompletedRouteIds(state, cityId).length, 10));
  assert.ok(state.discoveredSpotKeys.length > 0);
  assert.equal(state.currentPage, 'home');
  assert.equal(getHomeJourneyCityIds(state)[0], 'paris');
});

test('home carousel starts at the current city and excludes other completed cities', () => {
  const freshShanghai = createPrototypeJourneyState('shanghai');
  assert.equal(freshShanghai.currentCityId, 'beijing');
  assert.equal(createPrototypeJourneyState('los-angeles').currentCityId, 'new-york');
  const demo = createDemoJourneyState();
  for (const state of [freshShanghai, demo]) {
    const [first, ...remaining] = getHomeJourneyCityIds(state);
    assert.equal(first, state.currentCityId);
    assert.ok(remaining.every(cityId => getCityStatus(state, cityId) !== 'completed'));
  }
});

test('unpublished cities follow every route-ready city and never enter next-city candidates', () => {
  const demo = createDemoJourneyState();
  const homeCities = getHomeJourneyCityIds(demo);
  const unpublishedCityIds = Object.keys(CITY_ROUTE_RELEASE_SCHEDULE);

  assert.deepEqual(homeCities.slice(-unpublishedCityIds.length), ['toronto']);
  assert.ok(homeCities.slice(0, -unpublishedCityIds.length).every(hasPublishedCityRoutes));
  assert.ok(getCandidateCityIds(demo, JOURNEY_CITIES.length).every(hasPublishedCityRoutes));
});

test('catalogue contains exactly 70 cities and 700 complete unique routes', () => {
  assert.deepEqual(validateJourneyCatalogue(), {
    cityCount: 70,
    uniqueCityCount: 70,
    routeCount: 700,
    uniqueRouteCount: 700,
    sequenceIsComplete: true,
    everyCityHasTenRoutes: true,
    everyRouteComplete: true
  });
});

test('every journey city maps to a three-digit country region code', () => {
  assert.ok(JOURNEY_CITIES.every(city => /^\d{3}$/.test(city.countryCode)));
  assert.equal(new Set(JOURNEY_CITIES.map(city => city.countryCode)).size, 70);
  assert.equal(new Set(JOURNEY_CITIES.map(city => city.countryName)).size, 70);
  assert.equal(new Set(JOURNEY_CITIES.map(city => city.name)).size, 70);
});

test('demo state completes five cities with Tokyo in progress', () => {
  const state = createDemoJourneyState();
  assert.equal(state.currentCityId, 'tokyo');
  assert.deepEqual(state.completedCityIds, ['beijing', 'seoul', 'cairo', 'mexico-city', 'singapore']);
  state.completedCityIds.forEach(cityId => assert.equal(getCompletedRouteIds(state, cityId).length, 10));
  assert.equal(getCompletedRouteIds(state, 'tokyo').length, 8);
  assert.equal(getRouteStatus(state, 'tokyo', tokyoRoutes()[8].id), 'discoverable');
  assert.equal(getRouteStatus(state, 'tokyo', tokyoRoutes()[9].id), 'locked');
  assert.equal(state.discoveredSpotKeys.length, 128);
});

test('country level de-duplicates completed cities in the same country and caps at 195', () => {
  const demo = createDemoJourneyState();
  const legacy = { ...demo, completedCityIds: [...demo.completedCityIds, 'shanghai'] };
  assert.deepEqual(getCountryLevelProgress(legacy), {
    level: 5,
    completedCountries: 5,
    maxLevel: 195
  });

  assert.equal(getCountryLevelProgress({ ...demo, completedCityIds: [...demo.completedCityIds, 'tokyo'] }).level, 6);
});

test('routes unlock one at a time in visible category-list order', () => {
  let state = blankTokyoState();
  const routes = tokyoRoutes();
  for (let index = 0; index < routes.length; index += 1) {
    routes.forEach((route, routeIndex) => {
      assert.equal(getRouteStatus(state, 'tokyo', route.id),
        routeIndex < index ? 'completed' : routeIndex === index ? 'discoverable' : 'locked');
    });
    state = revealAndComplete(state, index + 1);
    assert.equal(getCompletedRouteIds(state, 'tokyo').length, index + 1);
    assert.equal(getRouteStatus(state, 'tokyo', routes[index].id), 'completed');
  }
  assert.ok(routes.every(route => getRouteStatus(state, 'tokyo', route.id) === 'completed'));
  assert.equal(state.currentPage, 'cityComplete');
});

test('all cities complete top to bottom with only the next displayed route available', () => {
  for (const city of JOURNEY_CITIES) {
    let state = createDemoJourneyState();
    state = { ...state, currentCityId: city.id, completedCityIds: [],
      completedRouteIdsByCity: { [city.id]: [] }, revealedRouteIdsByCity: { [city.id]: [] } };
    const routes = getCityRouteSequence(city);
    for (const [index, route] of routes.entries()) {
      assert.deepEqual(routes.map(item => getRouteStatus(state, city.id, item.id)), routes.map((_, i) =>
        i < index ? 'completed' : i === index ? 'discoverable' : 'locked'), city.name);
      if (routes[index + 1]) {
        const blocked = routes[index + 1].id;
        assert.strictEqual(journeyReducer(state, { type: 'REVEAL_ROUTE', cityId: city.id, routeId: blocked }), state);
        assert.strictEqual(journeyReducer(state, { type: 'COMPLETE_ROUTE', cityId: city.id, routeId: blocked, result }), state);
      }
      state = journeyReducer(state, { type: 'REVEAL_ROUTE', cityId: city.id, routeId: route.id });
      assert.equal(getRouteStatus(state, city.id, route.id), 'revealed');
      state = journeyReducer(state, { type: 'COMPLETE_ROUTE', cityId: city.id, routeId: route.id, result });
      assert.equal(getCompletedRouteIds(state, city.id).length, index + 1);
    }
    assert.ok(state.completedCityIds.includes(city.id));
  }
});

test('locked routes cannot be revealed or completed ahead of their predecessors', () => {
  const state = blankTokyoState();
  const route = tokyoRoutes()[2];
  assert.strictEqual(journeyReducer(state, { type: 'REVEAL_ROUTE', cityId: 'tokyo', routeId: route.id }), state);
  assert.strictEqual(journeyReducer(state, { type: 'COMPLETE_ROUTE', cityId: 'tokyo', routeId: route.id, result }), state);
  const stale = { ...state, revealedRouteIdsByCity: { ...state.revealedRouteIdsByCity, tokyo: [route.id] } };
  assert.equal(getRouteStatus(stale, 'tokyo', route.id), 'locked');
  assert.strictEqual(journeyReducer(stale, { type: 'COMPLETE_ROUTE', cityId: 'tokyo', routeId: route.id, result }), stale);
});

test('existing out-of-order completions are preserved without unlocking past gaps', () => {
  let state = blankTokyoState();
  const routes = tokyoRoutes();
  state = { ...state, completedRouteIdsByCity: { ...state.completedRouteIdsByCity, tokyo: [routes[2].id] } };
  assert.equal(getRouteStatus(state, 'tokyo', routes[0].id), 'discoverable');
  assert.equal(getRouteStatus(state, 'tokyo', routes[1].id), 'locked');
  assert.equal(getRouteStatus(state, 'tokyo', routes[2].id), 'completed');
  assert.equal(getRouteStatus(state, 'tokyo', routes[3].id), 'locked');
  state = revealAndComplete(state, 1);
  assert.equal(getRouteStatus(state, 'tokyo', routes[1].id), 'discoverable');
  assert.equal(getRouteStatus(state, 'tokyo', routes[3].id), 'locked');
  state = revealAndComplete(state, 2);
  assert.equal(getRouteStatus(state, 'tokyo', routes[3].id), 'discoverable');
});

test('revealing an unknown route exposes it without completing it', () => {
  const state = createDemoJourneyState();
  const route = tokyoRoutes()[8];
  assert.equal(getRouteStatus(state, 'tokyo', route.id), 'discoverable');
  const next = journeyReducer(state, { type: 'REVEAL_ROUTE', cityId: 'tokyo', routeId: route.id });
  assert.equal(getRouteStatus(next, 'tokyo', route.id), 'revealed');
  assert.equal(getCompletedRouteIds(next, 'tokyo').length, 8);
});

test('repeated route completion is idempotent', () => {
  const initial = createDemoJourneyState();
  const route = JOURNEY_CITIES.find(city => city.id === 'tokyo')!.routes[0];
  const once = journeyReducer(initial, { type: 'COMPLETE_ROUTE', cityId: 'tokyo', routeId: route.id, result });
  const twice = journeyReducer(once, { type: 'COMPLETE_ROUTE', cityId: 'tokyo', routeId: route.id, result });
  assert.equal(getCompletedRouteIds(twice, 'tokyo').length, 8);
  assert.equal(twice.discoveredSpotKeys.length, initial.discoveredSpotKeys.length);
  assert.equal(twice.lastRun?.isFirstCompletion, false);
});

test('tenth route opens selection for every available city in journey order', () => {
  let state = createDemoJourneyState();
  state = revealAndComplete(state, 9);
  state = revealAndComplete(state, 10);
  assert.equal(state.currentPage, 'cityComplete');
  assert.ok(state.completedCityIds.includes('tokyo'));
  assert.equal(getCityStatus(state, 'tokyo'), 'completed');
  assert.deepEqual(getCandidateCityIds(state), ['paris', 'new-york', 'london', 'rome']);
  const next = getNextCityIds(state);
  assert.deepEqual(next, getCandidateCityIds(state, JOURNEY_CITIES.length));
  assert.ok(next.every(id => getCityStatus(state, id) === 'candidate'));
  assert.equal(getCityStatus(state, 'toronto'), 'locked');
  assert.equal(next.length, JOURNEY_CITIES.filter(city => hasPublishedCityRoutes(city.id)).length - state.completedCityIds.length);
});

test('selecting a new city requires all distinct routes for the current city or a saved completion stamp', () => {
  const ids = tokyoRoutes().map(route => route.id);
  const notFinished = createPrototypeJourneyState('tokyo', [...ids.slice(0, -1), ids[0], 'paris-route-1', 'invalid']);
  assert.equal(isJourneyCityComplete(notFinished), false);
  assert.deepEqual(getNextCityIds(notFinished), []);
  assert.strictEqual(journeyReducer(notFinished, { type: 'SELECT_NEXT_CITY', cityId: 'paris' }), notFinished);
  assert.strictEqual(journeyReducer(notFinished, { type: 'COMPLETE_CITY', cityId: 'tokyo' }), notFinished);
  const finished = revealAndComplete(notFinished, 10);
  assert.equal(finished.currentPage, 'cityComplete');
  assert.ok(isJourneyCityComplete(finished));

  const stampOnly = { ...finished, completedRouteIdsByCity: {} };
  assert.ok(isJourneyCityComplete(stampOnly));
  assert.deepEqual(getNextCityIds(stampOnly), getNextCityIds(finished));
  assert.equal(isJourneyCityComplete(stampOnly, 'missing'), false);
  const routesOnly = createPrototypeJourneyState('tokyo', ids);
  assert.ok(isJourneyCityComplete(routesOnly));
  const travel = journeyReducer(routesOnly, { type: 'SELECT_NEXT_CITY', cityId: 'paris' });
  const arrived = journeyReducer(travel, { type: 'ARRIVE_NEXT_CITY' });
  assert.equal(arrived.currentCityId, 'paris');
  assert.ok(arrived.completedCityIds.includes('tokyo'));
  assert.deepEqual(getNextCityIds(arrived), []);
});

test('running a completed route again records the run without another city completion', () => {
  const finished = revealAndComplete(revealAndComplete(createDemoJourneyState(), 9), 10);
  const home = journeyReducer(finished, { type: 'NAVIGATE', page: 'home' });
  assert.strictEqual(journeyReducer(home, { type: 'COMPLETE_CITY', cityId: 'tokyo' }), home);
  const repeated = revealAndComplete(home, 10);
  assert.equal(repeated.currentPage, 'routeComplete');
  assert.equal(repeated.lastRun?.isFirstCompletion, false);
  assert.deepEqual(repeated.completedCityIds, finished.completedCityIds);
  assert.deepEqual(getNextCityIds(repeated), getNextCityIds(finished));
});

test('the next-city screen can be reopened after completion but never before or mid-trip', () => {
  const demo = createDemoJourneyState();
  const reopen = { type: 'NAVIGATE', page: 'cityComplete' } as const;
  assert.strictEqual(journeyReducer(demo, reopen), demo);
  const finished = revealAndComplete(revealAndComplete(demo, 9), 10);
  const home = journeyReducer(finished, { type: 'NAVIGATE', page: 'home' });
  const reopened = journeyReducer(home, reopen);
  assert.equal(reopened.currentPage, 'cityComplete');
  assert.deepEqual(getNextCityIds(reopened), getNextCityIds(finished));
  const travel = journeyReducer(reopened, { type: 'SELECT_NEXT_CITY', cityId: 'paris' });
  assert.strictEqual(journeyReducer(travel, reopen), travel);
});

test('selecting and arriving changes the unique current city with zero progress', () => {
  let state = createDemoJourneyState();
  state = revealAndComplete(state, 9);
  state = revealAndComplete(state, 10);
  state = journeyReducer(state, { type: 'SELECT_NEXT_CITY', cityId: 'paris' });
  assert.equal(state.currentPage, 'travel');
  state = journeyReducer(state, { type: 'ARRIVE_NEXT_CITY' });
  assert.equal(state.currentCityId, 'paris');
  assert.equal(getCompletedRouteIds(state, 'paris').length, 0);
  assert.equal(state.currentPage, 'home');
});

test('next-city selection accepts recommendations from later batches', () => {
  let state = createDemoJourneyState();
  state = revealAndComplete(state, 9);
  state = revealAndComplete(state, 10);
  assert.ok(!getCandidateCityIds(state).includes('berlin'));
  state = journeyReducer(state, { type: 'SELECT_NEXT_CITY', cityId: 'berlin' });
  assert.equal(state.pendingNextCityId, 'berlin');
  assert.equal(state.currentPage, 'travel');
});

test('the next-city list wraps around and skips a city with a full set of routes but no stamp', () => {
  const last = JOURNEY_CITIES.filter(city => hasPublishedCityRoutes(city.id)).at(-1)!;
  const state = createPrototypeJourneyState(last.id, last.routes.map(route => route.id));
  state.completedRouteIdsByCity.tokyo = tokyoRoutes().map(route => route.id);
  assert.equal(isJourneyCityComplete(state, 'tokyo'), true);
  assert.equal(getNextCityIds(state)[0], 'paris');
  assert.strictEqual(journeyReducer(state, { type: 'SELECT_NEXT_CITY', cityId: 'tokyo' }), state);
});

test('a single trip rejects locked-out destinations, repeated selections and stale arrivals', () => {
  const finished = revealAndComplete(revealAndComplete(createDemoJourneyState(), 9), 10);
  for (const id of ['tokyo', 'beijing', 'toronto', 'shanghai', 'missing']) {
    assert.strictEqual(journeyReducer(finished, { type: 'SELECT_NEXT_CITY', cityId: id }), finished);
  }
  const travel = journeyReducer(finished, { type: 'SELECT_NEXT_CITY', cityId: 'paris' });
  for (const id of ['paris', 'berlin']) {
    assert.strictEqual(journeyReducer(travel, { type: 'SELECT_NEXT_CITY', cityId: id }), travel);
  }
  const cancelled = journeyReducer(travel, { type: 'NAVIGATE', page: 'map' });
  assert.strictEqual(journeyReducer(cancelled, { type: 'ARRIVE_NEXT_CITY' }), cancelled);
  const arrived = journeyReducer(travel, { type: 'ARRIVE_NEXT_CITY' });
  assert.strictEqual(journeyReducer(arrived, { type: 'ARRIVE_NEXT_CITY' }), arrived);

  for (const stale of [
    { ...travel, pendingNextCityId: 'toronto' },
    { ...travel, pendingNextCityId: 'missing' },
    { ...travel, completedCityIds: [...travel.completedCityIds, 'paris'] },
    { ...createDemoJourneyState(), currentPage: 'travel' as const, pendingNextCityId: 'paris' },
  ]) {
    const recovered = journeyReducer(stale, { type: 'ARRIVE_NEXT_CITY' });
    assert.equal(recovered.currentCityId, 'tokyo');
    assert.equal(recovered.currentPage, 'home');
    assert.equal(recovered.pendingNextCityId, null);
  }
});

test('the final published city still completes without offering a trip to an upcoming city', () => {
  const otherPublished = JOURNEY_CITIES.filter(city => city.id !== 'tokyo' && hasPublishedCityRoutes(city.id));
  const state = { ...createDemoJourneyState(), completedCityIds: otherPublished.map(city => city.id) };
  const finished = revealAndComplete(revealAndComplete(state, 9), 10);
  assert.equal(finished.currentPage, 'cityComplete');
  assert.ok(isJourneyCityComplete(finished));
  assert.deepEqual(getNextCityIds(finished), []);
  assert.strictEqual(journeyReducer(finished, { type: 'SELECT_NEXT_CITY', cityId: 'toronto' }), finished);
});

test('background route completion marks a completed city without taking over activity navigation',()=>{
  let state=revealAndComplete(createDemoJourneyState(),9);
  state=journeyReducer(state,{type:'NAVIGATE',page:'home'});
  const route=tokyoRoutes()[9];
  state=journeyReducer(state,{type:'REVEAL_ROUTE',cityId:'tokyo',routeId:route.id});
  const next=journeyReducer(state,{type:'COMPLETE_ROUTE',cityId:'tokyo',routeId:route.id,result,background:true});
  assert.equal(next.currentPage,'home');assert.ok(next.completedCityIds.includes('tokyo'));
  assert.equal(getCompletedRouteIds(next,'tokyo').length,10);
  assert.equal(getNextCityIds(next)[0], 'paris');
});
