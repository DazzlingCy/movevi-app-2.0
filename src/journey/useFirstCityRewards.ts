import { useCallback, useEffect, useRef, useState } from 'react';
import { bindFirstCity, claimFirstCityReward, completeFirstCityRoute, emptyFirstCityRewards, FIRST_CITY_REWARDS_STORAGE, observeFirstCityRewards, type FirstCityRewardsState, type FirstCityTaskId } from './firstCityRewards';
import type { JourneyState } from './types';
import type { useCoinRewards } from './useCoinRewards';

export function useFirstCityRewards(initial: FirstCityRewardsState, journey: JourneyState, connected: boolean, ready: boolean, persist: boolean, wallet: Pick<ReturnType<typeof useCoinRewards>, 'firstCityClaims' | 'creditFirstCity'>) {
  const [state, setState] = useState(initial);
  const latest = useRef(initial);
  const [storageFailed, setStorageFailed] = useState(false);
  const commit = useCallback((next: FirstCityRewardsState) => {
    if (next === latest.current) return;
    latest.current = next;
    setState(next);
    if (!persist) return;
    try { localStorage.setItem(FIRST_CITY_REWARDS_STORAGE, JSON.stringify(next)); setStorageFailed(false); }
    catch { setStorageFailed(true); }
  }, [persist]);
  useEffect(() => {
    if (!ready) return;
    let next = latest.current;
    if (!next.firstCityId) next = bindFirstCity(next, journey.currentCityId, journey.completedRouteIdsByCity[journey.currentCityId] ?? []);
    const id = next.firstCityId!;
    next = observeFirstCityRewards(next, connected, id, journey.completedRouteIdsByCity[id] ?? []);
    commit(next);
  }, [journey, connected, ready, commit]);
  // The wallet owns new claims, so the balance and task status always update together.
  const claims = [...wallet.firstCityClaims, ...state.claims.filter(old => !wallet.firstCityClaims.some(entry => entry.taskId === old.taskId))];
  return {
    state: { ...state, claims }, storageFailed,
    bind(cityId: string, routeIds: readonly string[]) { commit(bindFirstCity(latest.current, cityId, routeIds)); },
    completeRoute(cityId: string, routeId: string) { commit(completeFirstCityRoute(latest.current, cityId, routeId)); },
    async claim(taskId: FirstCityTaskId) {
      const result = claimFirstCityReward({ ...latest.current, claims }, taskId);
      if (!result.claim) return result;
      if (!await wallet.creditFirstCity(result.claim)) return { success:false, message:'金币未入账，请刷新后重试' };
      return result;
    },
    reset() { commit(emptyFirstCityRewards()); }
  };
}
