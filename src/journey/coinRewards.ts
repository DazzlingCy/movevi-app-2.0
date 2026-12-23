import { exerciseDay } from './dailyExercise';
import { isFirstCityRewardClaim, type FirstCityRewardClaim } from './firstCityRewards';
import { getJourneyRoute } from './data';
import { COINS_PER_LANDMARK_MEDAL, getMedalLotteryStock, getRunMedals, medalPrizeCents, MEDAL_LOTTERY_DRAW_COST, MEDAL_LOTTERY_PRIZES, selectMedalLotteryPrize, type LandmarkMedal } from './medalLottery';
import { duoGoalComplete, puzzleAllPieces, sharedPuzzleRoute, type PuzzleTeam } from './puzzleTeam';
import { availableCityRelayRewards, cityRelayRewardId, CITY_RELAY_COINS, isCityRelayId, type CityRelayAttempt, type CityRelayReward } from './cityRelay';
import { isMileageTeamReward, LEGACY_MILEAGE_TEAM_PLAN, mileageGrantId, type MileageGrant } from './mileageTeams';

export const COINS_PER_YUAN = 20_000;
export const COINS_PER_CENT = COINS_PER_YUAN / 100;
// Transactions made before the price change retain their original amounts.
const PREVIOUS_COINS_PER_CENT = 100;
// Draws saved without a payout used the original amounts, in prize order.
const LEGACY_DRAW_CENTS = [1_660, 1_260, 660, 266, 166, 6];
const PREVIOUS_POOL_CENTS = [1_660, 1_260, 660, 240, 166, 1];
const PREVIOUS_MEDAL_EXCHANGE_RATE = 1_000;
const PREVIOUS_COMMUNITY_POST_REWARD = 5_000;
const MEDAL_DRAW_LEDGER_COSTS = [MEDAL_LOTTERY_DRAW_COST, 1_000, 5_000];
export const MILEAGE_REWARDS = [{ goal: 1, coins: 120 }, { goal: 2, coins: 100 }, { goal: 3, coins: 80 }] as const;
export const ROUTE_REWARDS = [{ goal: 1, coins: 120 }, { goal: 2, coins: 100 }, { goal: 3, coins: 80 }] as const;
export const DAILY_COIN_CAP = [...MILEAGE_REWARDS, ...ROUTE_REWARDS].reduce((total, tier) => total + tier.coins, 0);
export const WITHDRAWAL_TIERS = [1, 3, 5] as const;
export const MAX_WITHDRAWAL_CENTS = 20_000;
export const TEAM_SHARED_ROUTE_COINS = 500;
export const TEAM_DUO_COINS = TEAM_SHARED_ROUTE_COINS * 2;
export const COMMUNITY_REWARDS = { post: 1_000, like: 100, comment: 200 } as const;
export type CommunityAction = keyof typeof COMMUNITY_REWARDS;
export type CommunityTasks = Record<CommunityAction, 'incomplete' | 'claimable' | 'claimed'>;
export type WithdrawalTier = typeof WITHDRAWAL_TIERS[number];
export type CoinTrack = 'mileage' | 'route';
export const STARTER_COIN_REWARDS = { mileage: MILEAGE_REWARDS[0], route: ROUTE_REWARDS[0] } as const;

export interface CoinExerciseEvidence {
  meters: number;
  activeSeconds: number;
  endedAt: number;
  source?: 'playback';
  teamMeters?: number;
}

export interface CoinWorkout extends CoinExerciseEvidence {
  id: string;
  cityId: string;
  routeId: string;
  routeName: string;
  plannedMeters: number;
}

export interface CoinReward {
  mileage: number;
  route: number;
}

type ExerciseEntry = {
  kind: 'exercise'; id: string; at: number; routeKey: string; routeName: string;
  meters: number; completed: boolean; reward: CoinReward; medals?: readonly LandmarkMedal[];
};
type BalanceEntry = { kind: 'withdrawal' | 'demo-credit'; id: string; at: number; coins: number };
type CashExchangeEntry = { kind: 'cash-exchange'; id: string; at: number; coins: number; cents?: number };
type CashEntry = { kind: 'cash-withdrawal' | 'demo-cash-credit'; id: string; at: number; cents: number };
type StarterClaimEntry = { kind: 'starter-claim'; id: string; at: number; track: CoinTrack; coins: number };
export type MedalExchangeEntry = { kind: 'medal-exchange'; id: string; at: number; coins: number; medals: readonly LandmarkMedal[] };
export type MedalDrawEntry = { kind: 'medal-draw'; id: string; at: number; coins: number; prizeIndex: number; prizeCents?: number };
export type TeamRouteRewardEntry = { kind: 'team-route-reward'; id: string; at: number; coins: number; teamId: string; periodId: string; routeKey: string; routeName: string; mode?: 'duo' };
type CityRelayRewardEntry = {
  kind: 'city-relay-reward'; id: string; at: number; coins: number; routeName: string; reward: CityRelayReward;
  teamId?: string; periodId?: string;
};
type MileageTeamEntry = { kind: 'mileage-team-reward'; id: string; at: number; coins: number; teamId: string; targetName: string };
type CommunityRewardEntry = { kind: 'community-reward'; id: string; at: number; coins: number; action: CommunityAction };
type CommunityTaskEntry = { kind: 'community-task'; id: string; at: number; action: CommunityAction };
export type CoinEntry = ExerciseEntry | BalanceEntry | CashExchangeEntry | CashEntry | StarterClaimEntry | FirstCityRewardClaim | MedalExchangeEntry | MedalDrawEntry | TeamRouteRewardEntry | CityRelayRewardEntry | MileageTeamEntry | CommunityTaskEntry | CommunityRewardEntry;
export type CoinLedger = CoinEntry[];

function isCommunityAction(action: unknown): action is CommunityAction {
  return typeof action === 'string' && Object.hasOwn(COMMUNITY_REWARDS, action);
}

const communityRewardId = (action: CommunityAction, day: string) => `community-reward:${day}:${action}`;

export function getCommunityTasks(ledger: CoinLedger, at: number): CommunityTasks {
  const day = exerciseDay(at);
  const tasks: CommunityTasks = { post: 'incomplete', like: 'incomplete', comment: 'incomplete' };
  for (const entry of ledger) {
    if (entry.kind !== 'community-reward' && entry.kind !== 'community-task') continue;
    if (entry.id === communityRewardId(entry.action, day)) {
      tasks[entry.action] = entry.kind === 'community-reward' ? 'claimed' : 'claimable';
    }
  }
  return tasks;
}

// A completed task has no monetary value until claimed. Both states share one daily ID.
export function completeCommunityTask(ledger: CoinLedger, action: CommunityAction, at: number): CoinLedger {
  if (!validTimestamp(at) || !isCommunityAction(action)) return ledger;
  const id = communityRewardId(action, exerciseDay(at));
  if (ledger.some(entry => entry.id === id)) return ledger;
  return [...ledger, { kind: 'community-task', id, at, action }];
}

export function recordCommunityReward(ledger: CoinLedger, action: CommunityAction, at: number): CoinLedger {
  if (!validTimestamp(at) || !isCommunityAction(action)) return ledger;
  const id = communityRewardId(action, exerciseDay(at));
  const task = ledger.find(entry => entry.id === id);
  if (task?.kind !== 'community-task' || task.action !== action || task.at > at) return ledger;
  return ledger.map(entry => entry === task
    ? { kind: 'community-reward', id, at, action, coins: COMMUNITY_REWARDS[action] }
    : entry);
}

export function getTeamCoinReward(team: PuzzleTeam) {
  if (team.mode === 'duo') {
    if (!duoGoalComplete(team)) return;
    const route = team.sharedRoute;
    return {
      coins: TEAM_DUO_COINS,
      routeKey: route ? `${route.id}:${route.routeId}` : team.city.id,
      routeName: route ? `${route.name} · ${route.title}` : `${team.city.name}场景`,
      finishedAt: Math.max(...team.pieces.map(piece => piece.finishedAt)),
    };
  }
  const route = sharedPuzzleRoute(team);
  if (!route) return;
  return {
    coins: TEAM_SHARED_ROUTE_COINS,
    routeKey: `${route.id}:${route.routeId}`,
    routeName: `${route.name} · ${route.title}`,
    finishedAt: Math.max(...puzzleAllPieces(team).filter(piece => piece.route.id === route.id && piece.route.routeId === route.routeId)
      .map(piece => piece.finishedAt)),
  };
}

export function recordTeamRouteReward(ledger: CoinLedger, team: PuzzleTeam, at: number, memberId = 'self'): CoinLedger {
  const reward = getTeamCoinReward(team);
  const id = `team-route-reward:${team.period.id}:self`;
  if (!reward || !validTimestamp(at) || !team.members.some(member => member.id === memberId)
    || ledger.some(entry => entry.id === id || entry.kind === 'team-route-reward' && entry.periodId === team.period.id)
    || reward.finishedAt > at) return ledger;
  return [...ledger, {kind: 'team-route-reward', id, at, coins: reward.coins, teamId: team.id,
    periodId: team.period.id, routeKey: reward.routeKey, routeName: reward.routeName, ...(team.mode ? {mode: team.mode} : {})}];
}

export function recordCityRelayReward(ledger: CoinLedger, attempt: CityRelayAttempt, at: number): CoinLedger {
  if (!validTimestamp(at) || !isCityRelayId(attempt.id) || !attempt.route) return ledger;
  const routeName = attempt.route.name;
  const reference = attempt.teamSize === 4 ? { periodId: attempt.id } : { teamId: attempt.id };
  const rewards = availableCityRelayRewards(attempt, at, new Set(ledger.map(entry => entry.id)));
  if (!rewards.length) return ledger;
  return [...ledger, ...rewards.map((reward): CityRelayRewardEntry => ({
    kind: 'city-relay-reward', id: cityRelayRewardId(attempt.id, reward), at,
    coins: CITY_RELAY_COINS[reward], ...reference, routeName, reward,
  }))];
}

export function importMileageGrants(ledger: CoinLedger, grants: readonly MileageGrant[]): CoinLedger {
  const known = new Set(ledger.map(entry => entry.id));
  const entries = grants.flatMap((grant): MileageTeamEntry[] => {
    const id = mileageGrantId(grant.teamId);
    const coins = grant.coins ?? LEGACY_MILEAGE_TEAM_PLAN.rewardCoins;
    if (known.has(id) || !isCityRelayId(grant.teamId) || !validTimestamp(grant.at) || !grant.targetName || !isMileageTeamReward(coins)) return [];
    known.add(id);
    return [{ ...grant, id, kind: 'mileage-team-reward', coins }];
  });
  return entries.length ? [...ledger, ...entries] : ledger;
}

export const formatCashValue = (cents: number) => `¥${(cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function coinChange(entry: CoinEntry) {
  if (entry.kind === 'exercise') return entry.reward.mileage + entry.reward.route;
  if (entry.kind === 'withdrawal' || entry.kind === 'medal-draw' || entry.kind === 'cash-exchange') return -entry.coins;
  return 'coins' in entry ? entry.coins : 0;
}

export function cashChange(entry: CoinEntry) {
  if (entry.kind === 'cash-exchange') return entry.cents ?? entry.coins / PREVIOUS_COINS_PER_CENT;
  if (entry.kind === 'medal-draw') return entry.prizeCents ?? 0;
  if (entry.kind === 'cash-withdrawal') return -entry.cents;
  if (entry.kind === 'demo-cash-credit') return entry.cents;
  return 0;
}

export const coinBalance = (ledger: CoinLedger) => ledger.reduce((balance, entry) => balance + coinChange(entry), 0);
export const cashBalance = (ledger: CoinLedger) => ledger.reduce((balance, entry) => balance + cashChange(entry), 0);

export function getExchangedMedals(ledger: CoinLedger) {
  return ledger.flatMap(entry => entry.kind === 'medal-exchange' ? entry.medals : []);
}

export function getAvailableMedals(ledger: CoinLedger, seed: readonly LandmarkMedal[] = []) {
  const used = new Set(getExchangedMedals(ledger).map(medal => medal.id));
  const earned = ledger.flatMap(entry => entry.kind === 'exercise' ? entry.medals ?? [] : []);
  return [...seed, ...earned].filter(medal => !used.has(medal.id));
}

export function getMedalDraws(ledger: CoinLedger) {
  return ledger.filter((entry): entry is MedalDrawEntry => entry.kind === 'medal-draw').reverse();
}

export function getMedalLotteryDayStock(ledger: CoinLedger, at: number) {
  const day = exerciseDay(at);
  const prizesDrawn = ledger.flatMap(entry => entry.kind === 'medal-draw' && exerciseDay(entry.at) === day ? [entry.prizeIndex] : []);
  return getMedalLotteryStock(prizesDrawn);
}

export function formatMedalDrawPrize(entry: MedalDrawEntry) {
  const prize = MEDAL_LOTTERY_PRIZES[entry.prizeIndex];
  if (entry.prizeCents === prize.cents) return `${prize.amount} ${prize.unit}`;
  const cents = entry.prizeCents ?? LEGACY_DRAW_CENTS[entry.prizeIndex];
  return cents < 100 ? `${cents} 分` : `${cents / 100} 元`;
}

export function recordMedalExchange(ledger: CoinLedger, selected: readonly LandmarkMedal[], at: number): MedalExchangeEntry | null {
  if (!validTimestamp(at)) return null;
  const used = new Set(getExchangedMedals(ledger).map(medal => medal.id));
  const medals = selected.filter(medal => {
    if (used.has(medal.id)) return false;
    used.add(medal.id);
    return true;
  });
  if (!medals.length) return null;
  return { kind: 'medal-exchange', id: 'medal-exchange:' + medals[0].id, at, coins: medals.length * COINS_PER_LANDMARK_MEDAL, medals };
}

export function recordMedalDraw(ledger: CoinLedger, id: string, at: number, random = Math.random()): MedalDrawEntry | null {
  if (!id || !validTimestamp(at) || coinBalance(ledger) < MEDAL_LOTTERY_DRAW_COST || ledger.some(entry => entry.id === id)) return null;
  const prizeIndex = selectMedalLotteryPrize(getMedalLotteryDayStock(ledger, at), random);
  if (prizeIndex < 0) return null;
  return { kind: 'medal-draw', id, at, coins: MEDAL_LOTTERY_DRAW_COST, prizeIndex, prizeCents: medalPrizeCents(prizeIndex) };
}

export function coinDayProgress(ledger: CoinLedger, at: number) {
  const day = exerciseDay(at);
  const routes = new Set<string>();
  let meters = 0;
  let earned = 0;
  for (const entry of ledger) {
    if (entry.kind !== 'exercise' && entry.kind !== 'starter-claim') continue;
    if (exerciseDay(entry.at) !== day) continue;
    if (entry.kind === 'starter-claim') {
      earned += entry.coins;
      continue;
    }
    meters += entry.meters;
    earned += entry.reward.mileage + entry.reward.route;
    if (entry.completed) routes.add(entry.routeKey);
  }
  return { meters, routes, earned };
}

export function recordFirstCityReward(ledger: CoinLedger, claim: FirstCityRewardClaim): CoinLedger {
  if (!isFirstCityRewardClaim(claim) || ledger.some(entry => entry.id === claim.id)) return ledger;
  return [...ledger, claim];
}

function starterClaimId(track: CoinTrack, at: number) {
  return `starter-claim:${exerciseDay(at)}:${track}`;
}

function hasStarterClaim(ledger: CoinLedger, track: CoinTrack, at: number) {
  const id = starterClaimId(track, at);
  return ledger.some(entry => entry.kind === 'starter-claim' && entry.id === id);
}

export function recordStarterClaim(ledger: CoinLedger, track: CoinTrack, at: number): CoinLedger {
  if (!validTimestamp(at) || hasStarterClaim(ledger, track, at)) return ledger;
  const progress = coinDayProgress(ledger, at);
  const goal = STARTER_COIN_REWARDS[track].goal;
  const reached = track === 'mileage' ? progress.meters >= goal * 1000 : progress.routes.size >= goal;
  if (reached) return ledger;
  return [...ledger, { kind: 'starter-claim', id: starterClaimId(track, at), at, track, coins: STARTER_COIN_REWARDS[track].coins }];
}

function validTimestamp(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

export function isCoinRouteComplete(workout: Pick<CoinWorkout, 'meters' | 'plannedMeters' | 'activeSeconds'>) {
  return workout.plannedMeters > 0 && workout.meters >= workout.plannedMeters * 0.9 && workout.activeSeconds >= 15 * 60;
}

export function settleCoinWorkout(ledger: CoinLedger, workout: CoinWorkout): ExerciseEntry | null {
  if (!workout.id || !workout.routeId || !workout.cityId || ledger.some(entry => entry.id === workout.id)) return null;
  const { meters, activeSeconds, endedAt } = workout;
  if (!Number.isSafeInteger(meters) || meters <= 0 || !Number.isSafeInteger(activeSeconds) || activeSeconds <= 0 || !validTimestamp(endedAt)) return null;

  const before = coinDayProgress(ledger, endedAt);
  const routeKey = `${workout.cityId}:${workout.routeId}`;
  const completed = isCoinRouteComplete(workout);
  const routeTier = ROUTE_REWARDS[before.routes.size];
  const routeAlreadyPaid = routeTier === STARTER_COIN_REWARDS.route && hasStarterClaim(ledger, 'route', endedAt);
  const route = completed && !before.routes.has(routeKey) && !routeAlreadyPaid ? routeTier?.coins ?? 0 : 0;
  const mileage = MILEAGE_REWARDS.reduce((coins, tier) => {
    if (tier === STARTER_COIN_REWARDS.mileage && hasStarterClaim(ledger, 'mileage', endedAt)) return coins;
    const goal = tier.goal * 1000;
    return before.meters < goal && before.meters + meters >= goal ? coins + tier.coins : coins;
  }, 0);
  const completedRoute = completed ? getJourneyRoute(workout.cityId, workout.routeId) : undefined;
  const medals = completedRoute ? getRunMedals(completedRoute, workout.id) : undefined;
  return { kind: 'exercise', id: workout.id, at: endedAt, routeKey, routeName: workout.routeName, meters, completed, reward: { mileage, route },
    ...(medals?.length ? { medals } : {}) };
}

export function coinWorkoutProgress(ledger: CoinLedger, workout: CoinWorkout) {
  const { meters, routes, earned } = coinDayProgress(ledger, workout.endedAt);
  const mileageGoals = MILEAGE_REWARDS.filter(tier => meters < tier.goal * 1000
    && (tier.goal !== 1 || !hasStarterClaim(ledger, 'mileage', workout.endedAt)));
  const totalMeters = meters + workout.meters;
  const nextMileageIndex = mileageGoals.findIndex(tier => totalMeters < tier.goal * 1000);
  const previousMileage = (mileageGoals[nextMileageIndex - 1]?.goal ?? 0) * 1000;
  const mileage = nextMileageIndex < 0 ? Number(mileageGoals.length > 0)
    : (totalMeters - previousMileage) / (mileageGoals[nextMileageIndex].goal * 1000 - previousMileage);
  const routeTier = ROUTE_REWARDS[routes.size];
  const route = routeTier && workout.plannedMeters > 0 && !routes.has(`${workout.cityId}:${workout.routeId}`)
    && (routeTier.goal !== 1 || !hasStarterClaim(ledger, 'route', workout.endedAt))
    ? Math.min(workout.meters / (workout.plannedMeters * .9), workout.activeSeconds / 900)
    : 0;
  const reward = settleCoinWorkout(ledger, workout)?.reward;
  return {
    fraction: earned >= DAILY_COIN_CAP ? 1 : Math.min(1, Math.max(mileage, route)),
    coins: reward ? reward.mileage + reward.route : 0,
  };
}

export function coinMileageCounter(meters: number) {
  let coins = 0;
  let previousMeters = 0;
  for (const tier of MILEAGE_REWARDS) {
    const goalMeters = tier.goal * 1000;
    const fraction = Math.max(0, Math.min(1, (meters - previousMeters) / (goalMeters - previousMeters)));
    coins += Math.floor(fraction * tier.coins);
    if (meters <= goalMeters) return { coins, fraction };
    previousMeters = goalMeters;
  }
  return { coins, fraction: 1 };
}

function isPositiveInteger(amount: number) {
  return Number.isSafeInteger(amount) && amount > 0;
}

export function quoteCashExchange(balance: number) {
  const cents = Math.max(0, Math.floor(balance / COINS_PER_CENT));
  return { cents, coins: cents * COINS_PER_CENT };
}

export function parseWithdrawalCents(amount: string | number): number | null {
  const value = String(amount).trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const [yuan, fraction = ''] = value.split('.');
  const cents = Number(yuan) * 100 + Number(fraction.padEnd(2, '0'));
  return isPositiveInteger(cents) ? cents : null;
}

export function recordCashExchange(ledger: CoinLedger, coins: number, id: string, at: number): CoinLedger {
  if (!isPositiveInteger(coins) || coins % COINS_PER_CENT !== 0 || !id || !validTimestamp(at)
    || coinBalance(ledger) < coins || ledger.some(entry => entry.id === id)) return ledger;
  return [...ledger, { kind: 'cash-exchange', id, at, coins, cents: coins / COINS_PER_CENT }];
}

export function recordCashWithdrawal(ledger: CoinLedger, amount: string | number, id: string, at: number): CoinLedger {
  const cents = parseWithdrawalCents(amount);
  if (cents === null || cents > MAX_WITHDRAWAL_CENTS || !id || !validTimestamp(at)
    || cashBalance(ledger) < cents || ledger.some(entry => entry.id === id)) return ledger;
  return [...ledger, { kind: 'cash-withdrawal', id, at, cents }];
}

export function readCoinLedger(raw: string | null): CoinLedger {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    const ids = new Set<string>();
    const medalIds = new Set<string>();
    return data.filter((entry): entry is CoinEntry => {
      if (!entry || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) || !validTimestamp(entry.at)) return false;
      const valid = entry.kind === 'exercise'
        ? typeof entry.routeKey === 'string' && typeof entry.routeName === 'string' && typeof entry.completed === 'boolean'
          && Number.isSafeInteger(entry.meters) && entry.meters > 0 && Number.isSafeInteger(entry.reward?.mileage)
          && entry.reward.mileage >= 0 && entry.reward.mileage <= 380 && [0, 80, 100, 120].includes(entry.reward.route)
          && (entry.medals === undefined || (entry.completed && validMedals(entry.medals)))
        : entry.kind === 'first-city-reward' ? isFirstCityRewardClaim(entry)
        : entry.kind === 'community-reward' || entry.kind === 'community-task' ? isCommunityAction(entry.action)
            && entry.id === communityRewardId(entry.action, exerciseDay(entry.at))
            && (entry.kind === 'community-task' ? !('coins' in entry)
              : entry.coins === COMMUNITY_REWARDS[entry.action]
                || (entry.action === 'post' && entry.coins === PREVIOUS_COMMUNITY_POST_REWARD))
        : entry.kind === 'starter-claim'
          ? (entry.track === 'mileage' || entry.track === 'route')
            && entry.id === starterClaimId(entry.track, entry.at) && entry.coins === STARTER_COIN_REWARDS[entry.track as CoinTrack].coins
        : entry.kind === 'team-route-reward' ? typeof entry.teamId === 'string' && !!entry.teamId
            && typeof entry.periodId === 'string' && !!entry.periodId && entry.id === `team-route-reward:${entry.periodId}:self`
            && typeof entry.routeKey === 'string' && !!entry.routeKey && typeof entry.routeName === 'string' && !!entry.routeName
            && (entry.mode === 'duo' ? entry.coins === TEAM_DUO_COINS : entry.mode === undefined && entry.coins === TEAM_SHARED_ROUTE_COINS)
        : entry.kind === 'city-relay-reward' ? (entry.reward === 'personal' || entry.reward === 'team')
            && isCityRelayId(entry.teamId ?? entry.periodId)
            && entry.id === cityRelayRewardId(entry.teamId ?? entry.periodId, entry.reward) && entry.coins === CITY_RELAY_COINS[entry.reward as CityRelayReward]
            && typeof entry.routeName === 'string' && !!entry.routeName
        : entry.kind === 'mileage-team-reward' ? isCityRelayId(entry.teamId)
            && entry.id === mileageGrantId(entry.teamId) && isMileageTeamReward(entry.coins)
            && typeof entry.targetName === 'string' && !!entry.targetName
        : entry.kind === 'demo-credit' ? entry.id === 'demo-credit'
            && [PREVIOUS_COINS_PER_CENT * 100, COINS_PER_YUAN].includes(entry.coins)
          : entry.kind === 'medal-draw' ? MEDAL_DRAW_LEDGER_COSTS.includes(entry.coins) && Number.isInteger(entry.prizeIndex)
            && entry.prizeIndex >= 0 && entry.prizeIndex < MEDAL_LOTTERY_PRIZES.length
            && (entry.prizeCents === undefined || entry.prizeCents === medalPrizeCents(entry.prizeIndex)
              || entry.prizeCents === PREVIOUS_POOL_CENTS[entry.prizeIndex]
              || entry.prizeCents === LEGACY_DRAW_CENTS[entry.prizeIndex]
              || (entry.prizeIndex === 0 && entry.prizeCents === 2_460))
          : entry.kind === 'medal-exchange' ? validMedals(entry.medals) && entry.medals.length > 0
            && [COINS_PER_LANDMARK_MEDAL, PREVIOUS_MEDAL_EXCHANGE_RATE].some(rate => entry.coins === entry.medals.length * rate)
            && entry.medals.every(medal => !medalIds.has(medal.id))
          : entry.kind === 'demo-cash-credit' ? entry.id === 'demo-cash-credit' && entry.cents === 100
          : entry.kind === 'cash-withdrawal' ? isPositiveInteger(entry.cents)
          : entry.kind === 'cash-exchange' ? isPositiveInteger(entry.coins) && (entry.cents === undefined
            ? entry.coins % PREVIOUS_COINS_PER_CENT === 0
            : isPositiveInteger(entry.cents) && entry.coins === entry.cents * COINS_PER_CENT)
          : entry.kind === 'withdrawal' && isPositiveInteger(entry.coins) && entry.coins % PREVIOUS_COINS_PER_CENT === 0;
      if (valid) {
        ids.add(entry.id);
        if (entry.kind === 'medal-exchange') entry.medals.forEach(medal => medalIds.add(medal.id));
      }
      return valid;
    });
  } catch { return []; }
}

function validMedals(value: unknown): value is LandmarkMedal[] {
  return Array.isArray(value) && value.every(medal => medal && typeof medal.id === 'string' && medal.id.length > 0
    && typeof medal.name === 'string' && typeof medal.cityId === 'string')
    && new Set(value.map(medal => medal.id)).size === value.length;
}
