import test from 'node:test';
import assert from 'node:assert/strict';
import { getCityRunners } from './cityRunners';
import { hasPublishedCityRoutes, JOURNEY_CITIES } from './data';

test('city cards use city totals and show zero runners on upcoming destinations', () => {
  assert.equal(getCityRunners('tokyo').label, '31,486 人跑过');
  assert.equal(getCityRunners('paris').label, '27,905 人跑过');
  for (const city of JOURNEY_CITIES) {
    const { count, label } = getCityRunners(city.id);
    if (hasPublishedCityRoutes(city.id)) assert.ok(count > 0, city.id);
    else assert.equal(label, '0 人跑过');
  }
});
