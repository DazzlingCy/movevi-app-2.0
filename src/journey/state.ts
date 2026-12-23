import { getJourneyCity, getJourneyDestination, getJourneyRoute, hasPublishedCityRoutes, JOURNEY_CITIES, JOURNEY_SEQUENCE, WORLD_COUNTRY_COUNT } from './data';
import { getCityRouteSequence } from './routeList';
import type {
  CityJourneyStatus,
  JourneyAction,
  JourneyState,
  RouteJourneyStatus
} from './types';

const routeIdsFor = (cityId: string, count: number) => {
  const city = getJourneyCity(cityId);
  return city ? getCityRouteSequence(city).slice(0, count).map(route => route.id) : [];
};

const demoCompletedCityIds = ['beijing', 'seoul', 'cairo', 'mexico-city', 'singapore'] as const;
const PREVIEW_COMPLETED_ROUTE_COUNT = 8;

const initialCompletedRoutes: Record<string, string[]> = Object.fromEntries([
  ...demoCompletedCityIds.map(id => [id, routeIdsFor(id, 10)]),
  ['tokyo', routeIdsFor('tokyo', PREVIEW_COMPLETED_ROUTE_COUNT)]
]);

export const createDemoJourneyState = (): JourneyState => ({
  currentCityId: 'tokyo',
  completedCityIds: [...demoCompletedCityIds],
  completedRouteIdsByCity: Object.fromEntries(
    Object.entries(initialCompletedRoutes).map(([cityId, routeIds]) => [cityId, [...routeIds]])
  ),
  revealedRouteIdsByCity: Object.fromEntries(
    Object.entries(initialCompletedRoutes).map(([cityId, routeIds]) => [cityId, [...routeIds]])
  ),
  discoveredSpotKeys: Array.from({ length: 128 }, (_, index) => `demo-spot-${index + 1}`),
  pendingNextCityId: null,
  currentPage: 'home',
  lastRun: null
});

export const createPrototypeJourneyState = (cityId: string, completedRouteIds?: string[]): JourneyState => {
  const currentCityId = getJourneyDestination(cityId)?.id ?? JOURNEY_SEQUENCE[0];
  const completedCityIds = demoCompletedCityIds.filter(item => item !== currentCityId);
  const completedRouteIdsByCity: Record<string, string[]> = Object.fromEntries([
    ...completedCityIds.map(item => [item, routeIdsFor(item, 10)]),
    [currentCityId, completedRouteIds ? [...completedRouteIds] : routeIdsFor(currentCityId, PREVIEW_COMPLETED_ROUTE_COUNT)]
  ]);
  const discoveredSpotKeys = Object.entries(completedRouteIdsByCity).flatMap(([completedCityId, routeIds]) =>
    routeIds.flatMap(routeId =>
      getJourneyRoute(completedCityId, routeId)?.landmarks.map(landmark => `${completedCityId}:${landmark}`) ?? []
    )
  );

  return {
    currentCityId,
    completedCityIds,
    completedRouteIdsByCity,
    revealedRouteIdsByCity: Object.fromEntries(
      Object.entries(completedRouteIdsByCity).map(([completedCityId, routeIds]) => [completedCityId, [...routeIds]])
    ),
    discoveredSpotKeys: unique(discoveredSpotKeys),
    pendingNextCityId: null,
    currentPage: 'home',
    lastRun: null
  };
};

export const getCompletedRouteIds = (state: JourneyState, cityId: string) =>
  state.completedRouteIdsByCity[cityId] ?? [];

export function isJourneyCityComplete(state: JourneyState, cityId: string = state.currentCityId): boolean {
  const city = getJourneyCity(cityId);
  if (!city?.routes.length) return false;
  // Older journeys can retain the completion stamp without individual route records.
  if (state.completedCityIds.includes(cityId)) return true;
  const completed = getCompletedRouteIds(state, cityId);
  return completed.length >= city.routes.length && city.routes.every(route => completed.includes(route.id));
}

export const getRevealedRouteIds = (state: JourneyState, cityId: string) =>
  state.revealedRouteIdsByCity[cityId] ?? [];

export const getOpenRouteCount = (completedCount: number) => {
  return Math.min(10, Math.max(0, completedCount) + 1);
};

export const getRouteStatus = (
  state: JourneyState,
  cityId: string,
  routeId: string
): RouteJourneyStatus => {
  if (getCompletedRouteIds(state, cityId).includes(routeId)) return 'completed';
  const city = getJourneyCity(cityId);
  const routes = city ? getCityRouteSequence(city) : [];
  const routeIndex = routes.findIndex(route => route.id === routeId);
  if (!city || routeIndex < 0) return 'locked';
  // Only the first unfinished route is available, even for old out-of-order progress.
  const completed = new Set(getCompletedRouteIds(state, cityId));
  if (!routes.slice(0, routeIndex).every(route => completed.has(route.id))) return 'locked';
  if (getRevealedRouteIds(state, cityId).includes(routeId)) return 'revealed';
  return 'discoverable';
};

export const getCandidateCityIds = (state: JourneyState, limit = 4): string[] => {
  const startIndex = JOURNEY_SEQUENCE.indexOf(state.currentCityId);
  if (startIndex < 0) return [];

  const candidates: string[] = [];
  for (let offset = 1; offset < JOURNEY_SEQUENCE.length && candidates.length < limit; offset += 1) {
    const cityId = JOURNEY_SEQUENCE[(startIndex + offset) % JOURNEY_SEQUENCE.length];
    if (hasPublishedCityRoutes(cityId) && !isJourneyCityComplete(state, cityId)) candidates.push(cityId);
  }
  return candidates;
};

export function getNextCityIds(state: JourneyState): string[] {
  return isJourneyCityComplete(state) ? getCandidateCityIds(state, JOURNEY_SEQUENCE.length) : [];
}

export const getHomeJourneyCityIds = (state: JourneyState): string[] => {
  const currentIndex = JOURNEY_SEQUENCE.indexOf(state.currentCityId);
  if (currentIndex < 0) return [...JOURNEY_SEQUENCE];

  const completed = new Set(state.completedCityIds);
  const futureFromCurrent = [
    ...JOURNEY_SEQUENCE.slice(currentIndex + 1),
    ...JOURNEY_SEQUENCE.slice(0, currentIndex)
  ].filter(cityId => !completed.has(cityId));

  const publishedFutureCities = futureFromCurrent.filter(hasPublishedCityRoutes);
  const upcomingFutureCities = futureFromCurrent.filter(cityId => !hasPublishedCityRoutes(cityId));

  return [state.currentCityId, ...publishedFutureCities, ...upcomingFutureCities];
};

export const getCityStatus = (state: JourneyState, cityId: string): CityJourneyStatus => {
  if (isJourneyCityComplete(state, cityId)) return 'completed';
  if (cityId === state.currentCityId) return 'current';
  if (isJourneyCityComplete(state)) return hasPublishedCityRoutes(cityId) ? 'candidate' : 'locked';
  if (getCandidateCityIds(state).includes(cityId)) return 'candidate';
  return 'locked';
};

const unique = (values: string[]) => [...new Set(values)];

const completeCity = (state: JourneyState, cityId: string): JourneyState => {
  if (state.completedCityIds.includes(cityId) || !isJourneyCityComplete(state, cityId)) return state;
  return {
    ...state,
    completedCityIds: [...state.completedCityIds, cityId],
    currentPage: cityId === state.currentCityId ? 'cityComplete' : state.currentPage
  };
};

export const journeyReducer = (state: JourneyState, action: JourneyAction): JourneyState => {
  switch (action.type) {
    case 'START_JOURNEY':
      return createPrototypeJourneyState(action.cityId);

    case 'NAVIGATE':
      if (action.page === 'cityComplete' && (state.currentPage === 'travel' || !isJourneyCityComplete(state))) return state;
      return { ...state, currentPage: action.page, pendingNextCityId: null };

    case 'REVEAL_ROUTE': {
      if (getRouteStatus(state, action.cityId, action.routeId) !== 'discoverable') return state;
      return {
        ...state,
        revealedRouteIdsByCity: {
          ...state.revealedRouteIdsByCity,
          [action.cityId]: unique([
            ...getRevealedRouteIds(state, action.cityId),
            action.routeId
          ])
        }
      };
    }

    case 'COMPLETE_ROUTE': {
      const route = getJourneyRoute(action.cityId, action.routeId);
      const routeStatus = getRouteStatus(state, action.cityId, action.routeId);
      if (!route || routeStatus === 'locked' || routeStatus === 'discoverable') return state;

      const previousRouteIds = getCompletedRouteIds(state, action.cityId);
      const isFirstCompletion = !previousRouteIds.includes(action.routeId);
      const completedRouteIds = unique([...previousRouteIds, action.routeId]);
      const discoveredSpotKeys = isFirstCompletion
        ? unique([
            ...state.discoveredSpotKeys,
            ...route.landmarks.map(landmark => `${action.cityId}:${landmark}`)
          ])
        : state.discoveredSpotKeys;
      const nextState: JourneyState = {
        ...state,
        completedRouteIdsByCity: {
          ...state.completedRouteIdsByCity,
          [action.cityId]: completedRouteIds
        },
        revealedRouteIdsByCity: {
          ...state.revealedRouteIdsByCity,
          [action.cityId]: unique([...getRevealedRouteIds(state, action.cityId), action.routeId])
        },
        discoveredSpotKeys,
        lastRun: {
          cityId: action.cityId,
          routeId: action.routeId,
          isFirstCompletion,
          ...action.result
        },
        currentPage: 'routeComplete'
      };

      const completedState = action.cityId === state.currentCityId && isFirstCompletion
        ? completeCity(nextState, action.cityId) : nextState;
      return action.background ? { ...completedState, currentPage: state.currentPage } : completedState;
    }

    case 'COMPLETE_CITY':
      return completeCity(state, action.cityId);

    case 'SELECT_NEXT_CITY': {
      if (state.pendingNextCityId || state.currentPage === 'travel' || !getNextCityIds(state).includes(action.cityId)) return state;
      return { ...state, pendingNextCityId: action.cityId, currentPage: 'travel' };
    }

    case 'ARRIVE_NEXT_CITY': {
      if (state.currentPage !== 'travel') return state;
      if (!state.pendingNextCityId || !getNextCityIds(state).includes(state.pendingNextCityId)) {
        return { ...state, pendingNextCityId: null, currentPage: 'home' };
      }
      return {
        ...completeCity(state, state.currentCityId),
        currentCityId: state.pendingNextCityId,
        pendingNextCityId: null,
        currentPage: 'home',
        lastRun: null
      };
    }

    case 'RESET_DEMO':
      return createDemoJourneyState();

    default:
      return state;
  }
};

export const getJourneyTotals = (state: JourneyState) => ({
  completedCities: state.completedCityIds.length,
  completedRoutes: Object.values(state.completedRouteIdsByCity).reduce(
    (total, routeIds) => total + routeIds.length,
    0
  ),
  discoveredSpots: state.discoveredSpotKeys.length
});

export const COUNTRY_LEVEL_CAP = WORLD_COUNTRY_COUNT;

export const getCountryLevelProgress = (state: JourneyState) => {
  const completedCountryNames = new Set(
    state.completedCityIds
      .map(cityId => getJourneyCity(cityId)?.countryName)
      .filter((countryName): countryName is string => Boolean(countryName))
  );
  const completedCountries = Math.min(COUNTRY_LEVEL_CAP, completedCountryNames.size);

  return {
    level: completedCountries,
    completedCountries,
    maxLevel: COUNTRY_LEVEL_CAP
  };
};

export const getCityPlanTotals = (cityId: string) => {
  const routes = getJourneyCity(cityId)?.routes ?? [];
  return routes.reduce(
    (totals, route) => ({
      distanceKm: totals.distanceKm + route.distanceKm,
      durationMinutes: totals.durationMinutes + route.durationMinutes,
      landmarks: unique([...totals.landmarks, ...route.landmarks])
    }),
    { distanceKm: 0, durationMinutes: 0, landmarks: [] as string[] }
  );
};

export const validateJourneyCatalogue = () => {
  const cityIds = JOURNEY_CITIES.map(city => city.id);
  const routeIds = JOURNEY_CITIES.flatMap(city => city.routes.map(route => route.id));
  return {
    cityCount: JOURNEY_CITIES.length,
    uniqueCityCount: new Set(cityIds).size,
    routeCount: routeIds.length,
    uniqueRouteCount: new Set(routeIds).size,
    sequenceIsComplete: JOURNEY_SEQUENCE.length === JOURNEY_CITIES.length
      && JOURNEY_SEQUENCE.every(cityId => cityIds.includes(cityId)),
    everyCityHasTenRoutes: JOURNEY_CITIES.every(city => city.routes.length === 10),
    everyRouteComplete: JOURNEY_CITIES.every(city => city.routes.every(route =>
      Boolean(route.id && route.cityId && route.name && route.description)
      && route.landmarks.length > 0
      && route.distanceKm > 0
      && route.durationMinutes > 0
      && route.calories > 0
    ))
  };
};
