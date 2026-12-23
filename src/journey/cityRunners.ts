import { getRouteRunners } from '../data/routeRunners';
import { hasPublishedCityRoutes } from './data';
import { ADDITIONAL_CITIES } from './additionalCities';

// City-level totals from the original home prototype, independent of personal progress.
const CITY_RUNNER_COUNTS: Readonly<Record<string, number>> = {
  // Stable demo counts, independent of catalogue order.
  ...Object.fromEntries(ADDITIONAL_CITIES.map(city => [city.id, 4000 + Number(city.countryCode) * 23])),
  hangzhou: 18642,
  beijing: 28376,
  shanghai: 25819,
  xian: 14208,
  tokyo: 31486,
  paris: 27905,
  london: 24613,
  'new-york': 29740,
  sydney: 16386,
  rio: 12948,
  cairo: 11672,
  bangkok: 15931,
  mumbai: 19284,
  singapore: 13756,
  moscow: 10843,
  'los-angeles': 21567,
  rome: 17429,
  dubai: 18906,
  berlin: 16752,
  toronto: 14635,
};

export function getCityRunners(cityId: string) {
  const count = hasPublishedCityRoutes(cityId) ? CITY_RUNNER_COUNTS[cityId] ?? 0 : 0;
  return getRouteRunners(count);
}
