import { getJourneyCity, getJourneyDestination } from './data';
import { getCityRouteSequence } from './routeList';
import { createDemoJourneyState, createPrototypeJourneyState } from './state';
import type { JourneyState } from './types';

export const FIRST_CITY_REWARDS_STORAGE = 'movevi-first-city-rewards-v3';
export const FIRST_CITY_REWARDS = { activation:16_000, firstRoute:32_000, firstCity:52_000 } as const;
export type FirstCityTaskId = keyof typeof FIRST_CITY_REWARDS;
export const FIRST_CITY_TASK_TITLES = { activation:'首次激活', firstRoute:'完成首条路线', firstCity:'完成首座城市' } as const;
export const FIRST_CITY_TASK_IDS = Object.keys(FIRST_CITY_REWARDS) as FirstCityTaskId[];
export const FIRST_CITY_TOTAL_COINS = Object.values(FIRST_CITY_REWARDS).reduce((sum, coins) => sum + coins, 0);
export interface FirstCityRewardClaim { kind:'first-city-reward'; id:string; taskId:FirstCityTaskId; coins:number; at:number }
export interface FirstCityRewardsState {
  version:1;
  firstCityId: string | null;
  completedRouteIds: string[];
  achievedTaskIds: FirstCityTaskId[];
  claims: FirstCityRewardClaim[];
}
const isTaskId = (id: unknown): id is FirstCityTaskId => typeof id === 'string' && Object.hasOwn(FIRST_CITY_REWARDS, id);
export const formatRewardCoins = (coins: number) => `${coins.toLocaleString('zh-CN')} 金币`;
const rewardId = (taskId: FirstCityTaskId) => `first-city-reward:${taskId}`;
const createClaim = (taskId: FirstCityTaskId, at: number): FirstCityRewardClaim => ({
  kind:'first-city-reward', id:rewardId(taskId), taskId, coins:FIRST_CITY_REWARDS[taskId], at,
});
export function isFirstCityRewardClaim(record: FirstCityRewardClaim) {
  return record?.kind === 'first-city-reward' && isTaskId(record.taskId) && record.id === rewardId(record.taskId)
    && record.coins === FIRST_CITY_REWARDS[record.taskId] && Number.isSafeInteger(record.at) && record.at >= 0 && record.at <= 8.64e15;
}
export const emptyFirstCityRewards = (): FirstCityRewardsState => ({ version:1, firstCityId:null, completedRouteIds:[], achievedTaskIds:[], claims:[] });

// Old journeys may be bound to a second city in the same country. Transfer only
// valid routes, by their position in the visible list, without granting any tasks.
function resolveFirstCityProgress(cityId: unknown, routeIds: unknown) {
  if (typeof cityId !== 'string') return;
  const original = getJourneyCity(cityId);
  const city = getJourneyDestination(cityId);
  if (!original || !city) return;
  const completed = new Set(Array.isArray(routeIds) ? routeIds : []);
  const source = getCityRouteSequence(original);
  const target = original.id === city.id ? source : getCityRouteSequence(city);
  const completedRouteIds = target.filter((_, index) => completed.has(source[index]?.id)).map(route => route.id);
  return { city, completedRouteIds };
}

export function readFirstCityRewards(raw: string | null): FirstCityRewardsState {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || value.version !== 1) return emptyFirstCityRewards();
    const { city, completedRouteIds = [] } = resolveFirstCityProgress(value.firstCityId, value.completedRouteIds) ?? {};
    const achieved = new Set<FirstCityTaskId>(Array.isArray(value.achievedTaskIds) ? value.achievedTaskIds.filter(isTaskId) : []);
    if (!city) { achieved.delete('firstRoute'); achieved.delete('firstCity'); }
    const claimed = new Set<FirstCityTaskId>();
    const claims: FirstCityRewardClaim[] = [];
    // Preserve previously claimed cash tasks as progress only. Never credit them to the wallet again.
    const oldCents = { activation:80, firstRoute:160, firstCity:260 };
    for (const saved of Array.isArray(value.claims) ? value.claims : []) {
      const taskId: unknown = saved?.taskId;
      const record = isTaskId(taskId) && saved.kind === undefined && saved.amountCents === oldCents[taskId] && typeof saved.claimedAt === 'string'
        ? createClaim(taskId, Date.parse(saved.claimedAt)) : saved;
      if (!isFirstCityRewardClaim(record) || claimed.has(record.taskId) || (!city && record.taskId !== 'activation')) continue;
      claimed.add(record.taskId); achieved.add(record.taskId);
      claims.push(record);
    }
    return { version:1, firstCityId:city?.id ?? null, completedRouteIds, achievedTaskIds:[...achieved], claims };
  } catch { return emptyFirstCityRewards(); }
}

export function loadFirstCityRewards() {
  try { return readFirstCityRewards(localStorage.getItem(FIRST_CITY_REWARDS_STORAGE)); }
  catch { return emptyFirstCityRewards(); }
}

export function bindFirstCity(state: FirstCityRewardsState, cityId: string, completedRouteIds: readonly string[] = []): FirstCityRewardsState {
  if (state.firstCityId) return state;
  const progress = resolveFirstCityProgress(cityId, completedRouteIds);
  if (!progress) return state;
  return observeFirstCityRewards({ ...state, firstCityId:progress.city.id }, false, progress.city.id, progress.completedRouteIds);
}

export function observeFirstCityRewards(state: FirstCityRewardsState, connected: boolean, cityId: string, routeIds: readonly string[]): FirstCityRewardsState {
  const achieved = new Set(state.achievedTaskIds);
  if (connected) achieved.add('activation');
  const city = state.firstCityId ? getJourneyCity(state.firstCityId) : undefined;
  const valid = new Set(city?.routes.map(route => route.id) ?? []);
  const completed = new Set(state.completedRouteIds);
  if (city && cityId === city.id) routeIds.forEach(id => { if (valid.has(id)) completed.add(id); });
  // Seeded city progress is display data; first-route rewards need an actual completion event.
  if (city && city.routes.length > 0 && completed.size >= city.routes.length) achieved.add('firstCity');
  if (achieved.size === state.achievedTaskIds.length && completed.size === state.completedRouteIds.length) return state;
  return { ...state, completedRouteIds:[...completed], achievedTaskIds:[...achieved] };
}

export function claimFirstCityReward(state: FirstCityRewardsState, taskId: FirstCityTaskId, now = Date.now()) {
  if (!isTaskId(taskId)) return { state, success:false, message:'奖励任务不存在' };
  if (state.claims.some(claim => claim.taskId === taskId)) return { state, success:false, message:'这项奖励已领取' };
  if (!state.achievedTaskIds.includes(taskId)) return { state, success:false, message:'完成任务后即可领取奖励' };
  const claim = createClaim(taskId, now);
  return { state:{ ...state, claims:[...state.claims, claim] }, success:true, message:`已领取 ${formatRewardCoins(claim.coins)}`, claim };
}

export function completeFirstCityRoute(state: FirstCityRewardsState, cityId: string, routeId: string): FirstCityRewardsState {
  if (state.firstCityId !== cityId || !getJourneyCity(cityId)?.routes.some(route => route.id === routeId)) return state;
  const next = observeFirstCityRewards(state, false, cityId, [routeId]);
  if (next.achievedTaskIds.includes('firstRoute')) return next;
  return { ...next, achievedTaskIds:[...next.achievedTaskIds, 'firstRoute'] };
}

// Restore only the bound city's saved route progress. Other prototype cities stay unchanged.
export function restoreFirstCityJourney(saved: FirstCityRewardsState): JourneyState {
  const progress = resolveFirstCityProgress(saved.firstCityId, saved.completedRouteIds);
  if (!progress) return createDemoJourneyState();
  const { city } = progress;
  const completed = saved.achievedTaskIds.includes('firstCity') ? city.routes.map(route => route.id) : progress.completedRouteIds;
  const initial = createPrototypeJourneyState(city.id, completed);
  if (!city.routes.length || completed.length < city.routes.length || initial.completedCityIds.includes(city.id)) return initial;
  return { ...initial, completedCityIds:[...initial.completedCityIds, city.id] };
}
