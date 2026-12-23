import { getJourneyCity, hasPublishedCityRoutes, JOURNEY_CITIES, JOURNEY_SEQUENCE } from './data';
import { getHomeJourneyCityIds } from './state';
import { mapRegionIds, projectCityMap } from './mapProjection';
import type { JourneyCity, JourneyState } from './types';

// The first card is the active journey. Keep the same destination order as
// the journey, followed by past trips and then the announced cities.
export function getHomeCityList(state: JourneyState): JourneyCity[] {
  const remaining = getHomeJourneyCityIds(state);
  const completed = new Set(state.completedCityIds);
  return [
    state.currentCityId,
    ...remaining.slice(1).filter(hasPublishedCityRoutes),
    ...JOURNEY_SEQUENCE.filter(id => completed.has(id) && id !== state.currentCityId),
    ...remaining.slice(1).filter(id => !hasPublishedCityRoutes(id)),
  ].map(id => getJourneyCity(id)!);
}

const publishedCities = JOURNEY_CITIES.filter(city => hasPublishedCityRoutes(city.id));
export const publishedCountryCount = new Set(publishedCities.map(city => city.countryCode)).size;
export const publishedRegions = new Set(publishedCities.flatMap(city => mapRegionIds(city.countryCode)));

// Browsing a card does not unlock its destination.
export function getHomeCityAccess({ currentCityId, completedCityIds }: Pick<JourneyState, 'currentCityId' | 'completedCityIds'>) {
  const lockedCities = new Set<string>();
  const unlockedRegions = new Set<string>();
  for (const city of publishedCities) {
    if (city.id === currentCityId || completedCityIds.includes(city.id)) {
      for (const id of mapRegionIds(city.countryCode)) unlockedRegions.add(id);
    } else {
      lockedCities.add(city.id);
    }
  }
  return { lockedCities, unlockedRegions };
}

export function nearestPublishedCity(region: string, x: number, y: number) {
  let nearest: JourneyCity | undefined;
  let distance = Infinity;
  for (const city of publishedCities) {
    if (!mapRegionIds(city.countryCode).includes(region)) continue;
    const point = projectCityMap(city.longitude, city.latitude);
    const delta = Math.hypot(point.x - x, point.y - y);
    if (delta < distance) {
      nearest = city;
      distance = delta;
    }
  }
  return nearest;
}
