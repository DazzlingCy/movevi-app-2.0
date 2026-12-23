import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { JOURNEY_CITIES, hasPublishedCityRoutes } from './data';
import { createDemoJourneyState, createPrototypeJourneyState, getRouteStatus } from './state';
import { getHomeCityAccess, getHomeCityList, nearestPublishedCity, publishedCountryCount, publishedRegions } from './homeCities';
import { getCityRouteSequence } from './routeList';
import { cityMapRing, mapWidths, MAP_HEIGHT, MAP_WIDTH, projectCityMap, zoomAnchor } from './mapProjection';

test('the phone atlas includes every published region and keeps coastlines closed', () => {
  const atlas = JSON.parse(readFileSync(new URL('../../public/globe/home-map.json', import.meta.url), 'utf8'));
  const countries = feature(atlas, atlas.objects.countries) as unknown as GeoJSON.FeatureCollection;
  const ids = new Set(countries.features.map(country => country.id));
  for (const id of publishedRegions) assert.ok(ids.has(id), `Missing region ${id}`);
  for (const { geometry } of countries.features) {
    assert.ok(geometry.type === 'Polygon' || geometry.type === 'MultiPolygon');
    const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
    for (const ring of rings) {
      assert.ok(ring.length >= 4);
      assert.deepEqual(ring[0], ring.at(-1));
    }
  }
});

test('published regions follow the catalogue, independent of personal progress', () => {
  const published = JOURNEY_CITIES.filter(city => hasPublishedCityRoutes(city.id));
  assert.equal(publishedCountryCount, new Set(published.map(city => city.countryName)).size);
  for (const { countryCode } of JOURNEY_CITIES) {
    assert.equal(publishedRegions.has(countryCode), published.some(city => city.countryCode === countryCode));
  }
  assert.equal(publishedRegions.has('158'), publishedRegions.has('156'));
});

test('locked cities exclude the current journey, finished cities and future releases', () => {
  const state = createDemoJourneyState();
  const { lockedCities, unlockedRegions } = getHomeCityAccess(state);
  assert.equal(lockedCities.has('sydney'), true);
  assert.equal(unlockedRegions.has('036'), false);
  for (const city of JOURNEY_CITIES) {
    if (city.id === state.currentCityId || state.completedCityIds.includes(city.id) || !hasPublishedCityRoutes(city.id)) {
      assert.equal(lockedCities.has(city.id), false);
    }
  }
  const next = getHomeCityAccess(createPrototypeJourneyState('sydney'));
  assert.equal(next.lockedCities.has('sydney'), false);
  assert.equal(next.unlockedRegions.has('036'), true);
});

test('only the completed destination lights its country, not the neighboring country', () => {
  const { lockedCities, unlockedRegions } = getHomeCityAccess(createDemoJourneyState());
  assert.ok(unlockedRegions.has('484'));
  assert.ok(!lockedCities.has('mexico-city'));
  assert.ok(!unlockedRegions.has('840'));
  assert.ok(lockedCities.has('new-york'));
  assert.equal(unlockedRegions.has('158'), unlockedRegions.has('156'));
});

test('home map applies the same scale on both axes', () => {
  const origin = projectCityMap(0, 0);
  assert.ok(Math.abs(projectCityMap(90, 0).x - origin.x - (origin.y - projectCityMap(0, 90).y)) < .001);
  assert.equal(MAP_WIDTH, 2 * MAP_HEIGHT);
});

test('map opens 20% closer while preserving the full manual zoom range', () => {
  for (const [width, height, reference] of [[393, 342, 1283], [320, 159, 597], [430, 121, 455], [360, 400, 1215]]) {
    const bounds = mapWidths(width, height);
    assert.equal(bounds.min, Math.min(width, height * 2));
    assert.equal(bounds.initial, Math.round(reference * 1.2));
    assert.ok(bounds.initial > bounds.min);
    assert.equal(bounds.max, reference * 4);
  }
});

test('pinch anchor accounts for both scroll offsets and centred margins', () => {
  assert.equal(zoomAnchor(80, 160, 800, 400), .3);
  assert.equal(zoomAnchor(160, 0, 200, 400), .3);
  assert.equal(zoomAnchor(210, 150, 1200, 400), .3);
});

test('a region tap selects the nearest available city, skipping unreleased destinations', () => {
  for (const city of JOURNEY_CITIES) {
    const { x, y } = projectCityMap(city.longitude, city.latitude);
    const nearest = nearestPublishedCity(city.countryCode, x, y);
    if (hasPublishedCityRoutes(city.id)) assert.equal(nearest?.id, city.id);
    else if (publishedRegions.has(city.countryCode)) assert.ok(nearest && hasPublishedCityRoutes(nearest.id));
    else assert.equal(nearest, undefined);
  }
});

test('browsing the current city preserves route progress until the user picks a route', () => {
  const demo = createDemoJourneyState();
  const city = getHomeCityList(demo)[0];
  const order = getCityRouteSequence(city);
  assert.equal(city.id, demo.currentCityId);
  assert.equal(getRouteStatus(demo, city.id, order[7].id), 'completed');
  assert.equal(getRouteStatus(demo, city.id, order[8].id), 'discoverable');
  assert.equal(getRouteStatus(demo, city.id, order[9].id), 'locked');
});

test('the home list starts with the current journey and includes every destination exactly once', () => {
  const demo = createDemoJourneyState();
  for (const state of [demo, createPrototypeJourneyState('paris'), { ...demo, completedCityIds: [...demo.completedCityIds, 'tokyo'] }]) {
    const ids = getHomeCityList(state).map(city => city.id);
    assert.equal(ids[0], state.currentCityId);
    assert.equal(ids.length, JOURNEY_CITIES.length);
    assert.deepEqual(new Set(ids), new Set(JOURNEY_CITIES.map(city => city.id)));
    const upcoming = ids.findIndex(id => !hasPublishedCityRoutes(id));
    if (upcoming >= 0) assert.ok(ids.slice(upcoming).every(id => !hasPublishedCityRoutes(id)));
  }
});

test('map coordinates fit the viewport, with longitude increasing east and latitude increasing north', () => {
  for (const { longitude, latitude } of JOURNEY_CITIES) {
    const { x, y } = projectCityMap(longitude, latitude);
    assert.ok(x > 0 && x < MAP_WIDTH && y > 0 && y < MAP_HEIGHT);
    assert.ok(projectCityMap(longitude + 1, latitude).x > x);
    assert.ok(projectCityMap(longitude, latitude + 1).y < y);
  }
});

test('an island straddling the date line stays at the two edges of the map', () => {
  const ring: [number, number][] = [[179, -16], [-179, -16], [-179, -17], [179, -17], [179, -16]];
  for (const direction of [ring, [...ring].reverse()]) {
    const halves = cityMapRing(direction).split('Z').filter(Boolean);
    assert.equal(halves.length, 2);
    for (const half of halves) {
      const xs = Array.from(half.matchAll(/[ML]([\d.]+)/g), match => Number(match[1]));
      assert.ok(Math.max(...xs) - Math.min(...xs) < 3);
    }
  }
});
