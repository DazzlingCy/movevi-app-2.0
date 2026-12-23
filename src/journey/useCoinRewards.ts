import { useEffect, useRef, useState } from 'react';
import { exerciseDay } from './dailyExercise';
import type { FirstCityRewardClaim } from './firstCityRewards';
import { cashBalance, coinBalance, coinDayProgress, completeCommunityTask, getAvailableMedals, getCommunityTasks, getExchangedMedals, getMedalDraws, getMedalLotteryDayStock, importMileageGrants, readCoinLedger, recordCashExchange, recordCashWithdrawal, recordCityRelayReward, recordCommunityReward, recordFirstCityReward, recordMedalDraw, recordMedalExchange, recordStarterClaim, recordTeamRouteReward, settleCoinWorkout, type CoinEntry, type CoinLedger, type CoinTrack, type CoinWorkout, type CommunityAction, type MedalDrawEntry } from './coinRewards';
import type { MileageGrant } from './mileageTeams';
import type { CityRelayAttempt } from './cityRelay';
import type { PuzzleTeam } from './puzzleTeam';
import { MEDAL_LOTTERY_DRAW_COST, PREVIEW_AVAILABLE_MEDALS, PREVIEW_EXCHANGED_MEDALS } from './medalLottery';

declare const __APP_VERSION__: string;
type PreviewTask = { day: string; status: 'claimable' | 'claimed' };
const isActivityEntry = (entry: CoinEntry) => entry.kind === 'team-route-reward' || entry.kind === 'city-relay-reward'
  || entry.kind === 'mileage-team-reward' || entry.kind === 'community-reward' || entry.kind === 'community-task';

function withPreviewActivityEntries(entries: CoinLedger, raw: string | null): CoinLedger {
  return [...entries.filter(entry => !isActivityEntry(entry)), ...readCoinLedger(raw).filter(isActivityEntry)];
}

function createPreviewLedger(): CoinLedger {
  const exchange = recordMedalExchange([], PREVIEW_EXCHANGED_MEDALS, Date.now());
  return exchange ? [exchange] : [];
}

export function useCoinRewards(demo: boolean) {
  // Vite preview serves a production build, including over the local network.
  const localPreview = __APP_VERSION__.startsWith('local-');
  const { hostname, pathname } = window.location;
  const githubPages = hostname === 'dazzlingcy.github.io';
  const hostedPreview = githubPages && pathname.startsWith('/movevi-app-preview');
  const publishedPreview = githubPages && /^\/movevi-app-2\.0(?:\/|$)/.test(pathname);
  const transientPreview = localPreview || hostedPreview;
  const isPreview = transientPreview || publishedPreview;
  const replayCommunity = localPreview || hostname.endsWith('.github.io');
  const trackWorkouts = isPreview || demo;
  const canSimulateWithdrawal = isPreview || demo;
  const previewMedals = isPreview ? PREVIEW_AVAILABLE_MEDALS : [];
  const key = demo ? 'movevi-coins-demo-v1' : 'movevi-coins-v1';
  const activityKey = transientPreview ? `${key}:preview-team-rewards` : key;
  const wechatBindingKey = `${key}:wechat-preview-bound`;
  const readWechatBinding = () => {
    if (!canSimulateWithdrawal) return false;
    try { return localStorage.getItem(wechatBindingKey) === '1'; } catch { return false; }
  };
  const read = () => readCoinLedger(localStorage.getItem(key));
  const [ledger, setLedger] = useState<CoinLedger>(() => {
    if (transientPreview) {
      const seed = createPreviewLedger();
      try { return withPreviewActivityEntries(seed, localStorage.getItem(activityKey)); } catch { return seed; }
    }
    try { return read(); } catch { return []; }
  });
  const latest = useRef(ledger);
  const [now, setNow] = useState(Date.now);
  const [wechatBound, setWechatBound] = useState(readWechatBinding);
  const [previewStarterClaims, setPreviewStarterClaims] = useState<Partial<Record<CoinTrack, string>>>({});
  const [previewTasks, setPreviewTasks] = useState<Partial<Record<CommunityAction, PreviewTask>>>({});

  useEffect(() => {
    const refreshDay = () => setNow(Date.now());
    const sync = (event: StorageEvent) => {
      if (canSimulateWithdrawal && (event.key === wechatBindingKey || event.key === null)) {
        setWechatBound(event.newValue === '1');
      }
      if (event.key !== activityKey) return;
      latest.current = transientPreview ? withPreviewActivityEntries(latest.current, event.newValue) : readCoinLedger(event.newValue);
      setLedger(latest.current);
      refreshDay();
    };
    const timer = window.setInterval(refreshDay, 15_000);
    window.addEventListener('focus', refreshDay);
    window.addEventListener('storage', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshDay);
      window.removeEventListener('storage', sync);
    };
  }, [activityKey, transientPreview, canSimulateWithdrawal, wechatBindingKey]);

  const publishLedger = (next: CoinLedger) => {
    latest.current = next;
    setLedger(next);
    setNow(Date.now());
  };
  const currentLedger = () => {
    if (transientPreview) return latest.current;
    try { return read(); } catch { return latest.current; }
  };
  const update = (apply: (previous: CoinLedger) => CoinLedger) => {
    const previous = currentLedger();
    const next = apply(previous);
    if (next === previous) return false;
    if (!transientPreview) {
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { return false; }
    }
    publishLedger(next);
    return true;
  };
  const withLedgerLock = <T,>(mutate: () => T) => !transientPreview && navigator.locks
    ? navigator.locks.request(key, mutate) : mutate();

  const saveActivityChange = async (apply: (ledger: CoinLedger) => CoinLedger) => {
    const save = () => {
      const previous = transientPreview ? withPreviewActivityEntries(latest.current, localStorage.getItem(activityKey)) : read();
      const next = apply(previous);
      if (next === previous) return null;
      localStorage.setItem(activityKey, JSON.stringify(transientPreview ? next.filter(isActivityEntry) : next));
      publishLedger(next);
      return coinBalance(next) - coinBalance(previous);
    };
    return navigator.locks ? navigator.locks.request(activityKey, save) : save();
  };
  const claimActivityReward = async (apply: (ledger: CoinLedger) => CoinLedger) =>
    (await saveActivityChange(apply).catch(() => 0)) ?? 0;

  const day = exerciseDay(now);
  // Replay the community UI on each preview load. Daily wallet receipts stay authoritative.
  const communityTasks = getCommunityTasks(ledger, now);
  if (replayCommunity) {
    for (const action of Object.keys(communityTasks) as CommunityAction[]) {
      const task = previewTasks[action];
      communityTasks[action] = task?.day === day ? task.status : 'incomplete';
    }
  }
  const starterClaims = new Set(publishedPreview
    ? (['mileage', 'route'] as const).filter(track => previewStarterClaims[track] === day)
    : ledger.flatMap(entry => entry.kind === 'starter-claim' && exerciseDay(entry.at) === day ? [entry.track] : []));
  const exchangedMedals = getExchangedMedals(ledger).reverse();
  if (publishedPreview) {
    const exchangedIds = new Set(exchangedMedals.map(medal => medal.id));
    exchangedMedals.push(...PREVIEW_EXCHANGED_MEDALS.filter(medal => !exchangedIds.has(medal.id)));
  }

  return {
    demo,
    isPreview,
    trackWorkouts,
    ledger,
    balance: coinBalance(ledger),
    cashCents: cashBalance(ledger),
    canSimulateWithdrawal,
    wechatBound,
    today: coinDayProgress(ledger, now),
    communityTasks,
    async completeCommunity(action: CommunityAction) {
      const at = Date.now();
      const taskDay = exerciseDay(at);
      if (replayCommunity && previewTasks[action]?.day === taskDay) return false;
      const saved = await saveActivityChange(previous => completeCommunityTask(previous, action, at));
      if (!replayCommunity) return saved !== null;
      setNow(at);
      setPreviewTasks(previous => ({ ...previous, [action]: { day: taskDay, status: 'claimable' } }));
      return true;
    },
    async claimCommunity(action: CommunityAction) {
      if (communityTasks[action] !== 'claimable') return null;
      let alreadyClaimed = false;
      const coins = await saveActivityChange(previous => {
        const at = Date.now();
        if (exerciseDay(at) !== day) return previous;
        const next = recordCommunityReward(previous, action, at);
        // Only replay a receipt that actually exists in today's locked wallet snapshot.
        if (replayCommunity && next === previous) {
          alreadyClaimed = getCommunityTasks(previous, at)[action] === 'claimed';
        }
        return next;
      });
      const at = Date.now();
      setNow(at);
      if (exerciseDay(at) !== day && coins === null) return null;
      if (replayCommunity) {
        if (coins === null && !alreadyClaimed) {
          setPreviewTasks(previous => ({ ...previous, [action]: undefined }));
          return null;
        }
        setPreviewTasks(previous => ({ ...previous, [action]: { day, status: 'claimed' } }));
      }
      return coins ?? 0;
    },
    firstCityClaims: ledger.filter(entry => entry.kind === 'first-city-reward'),
    async creditFirstCity(claim: FirstCityRewardClaim) {
      return withLedgerLock(() => update(previous => recordFirstCityReward(previous, claim)));
    },
    starterClaims,
    replayStarterClaims: publishedPreview,
    availableMedals: getAvailableMedals(ledger, previewMedals),
    exchangedMedals,
    medalDraws: getMedalDraws(ledger),
    medalLotteryStock: getMedalLotteryDayStock(ledger, now),
    claimedTeamPeriods: new Set<string>(ledger.flatMap(entry => entry.kind === 'team-route-reward' ? [entry.periodId] : [])),
    cityRelayClaims: ledger.filter(entry => entry.kind === 'city-relay-reward'),
    claimTeamRouteReward: (team: PuzzleTeam, at: number) => claimActivityReward(ledger => recordTeamRouteReward(ledger, team, at)),
    claimCityRelayReward: (attempt: CityRelayAttempt, at: number) => claimActivityReward(ledger => recordCityRelayReward(ledger, attempt, at)),
    syncMileageGrants: (grants: readonly MileageGrant[]) => claimActivityReward(ledger => importMileageGrants(ledger, grants)),
    async exchangeMedals(ids: readonly string[]) {
      const exchange = () => {
        const selected = new Set(ids);
        let earned = 0;
        const saved = update(previous => {
          const medals = getAvailableMedals(previous, previewMedals).filter(medal => selected.has(medal.id));
          const entry = recordMedalExchange(previous, medals, Date.now());
          if (!entry) return previous;
          earned = entry.coins;
          return [...previous, entry];
        });
        return saved ? earned : 0;
      };
      return withLedgerLock(exchange);
    },
    async drawMedalLottery() {
      const draw = () => {
        let outcome: MedalDrawEntry | { message: string } = { message: '抽奖记录保存失败，请重试' };
        const saved = update(previous => {
          const at = Date.now();
          if (!getMedalLotteryDayStock(previous, at).some(count => count > 0)) {
            outcome = { message: '今日红包已抽完，明日再来' };
            return previous;
          }
          if (coinBalance(previous) < MEDAL_LOTTERY_DRAW_COST) {
            outcome = { message: '金币不足，可先兑换景点勋章' };
            return previous;
          }
          const id = 'medal-draw-' + crypto.getRandomValues(new Uint32Array(4)).join('-');
          const entry = recordMedalDraw(previous, id, at);
          if (!entry) return previous;
          outcome = entry;
          return [...previous, entry];
        });
        return !saved && 'prizeIndex' in outcome ? { message: '抽奖记录保存失败，请重试' } : outcome;
      };
      return withLedgerLock(draw);
    },
    async claimStarter(track: CoinTrack) {
      return withLedgerLock(() => {
        const at = Date.now();
        const claimDay = exerciseDay(at);
        if (publishedPreview && previewStarterClaims[track] === claimDay) return null;
        let alreadyAwarded = false;
        const credited = update(previous => {
          const next = recordStarterClaim(previous, track, at);
          alreadyAwarded = next === previous;
          return next;
        });
        if (!credited && !(publishedPreview && alreadyAwarded)) return null;
        if (publishedPreview) {
          setPreviewStarterClaims(previous => ({ ...previous, [track]: claimDay }));
          if (!credited) setNow(at);
        }
        return { credited };
      });
    },
    record(workout: CoinWorkout): ReturnType<typeof settleCoinWorkout> | undefined {
      if (!trackWorkouts) return;
      let entry: ReturnType<typeof settleCoinWorkout> = null;
      const saved = update(previous => {
        const settled = settleCoinWorkout(previous, workout);
        entry = settled;
        return settled ? [...previous, settled] : previous;
      });
      return saved ? entry ?? undefined : undefined;
    },
    async exchangeCash(coins: number, id: string) {
      return withLedgerLock(() => update(previous => recordCashExchange(previous, coins, id, Date.now())));
    },
    async loadDemoBalance() {
      return demo && withLedgerLock(() => update(previous => previous.some(entry => entry.kind === 'demo-credit' || entry.kind === 'demo-cash-credit')
        ? previous : [...previous, { kind: 'demo-cash-credit', id: 'demo-cash-credit', at: Date.now(), cents: 100 }]));
    },
    async setWechatBinding(bound: boolean) {
      if (!canSimulateWithdrawal) return false;
      return withLedgerLock(() => {
        try {
          if (bound) localStorage.setItem(wechatBindingKey, '1');
          else localStorage.removeItem(wechatBindingKey);
        } catch { return false; }
        setWechatBound(bound);
        return true;
      });
    },
    async withdraw(amount: string | number, id: string) {
      return canSimulateWithdrawal && withLedgerLock(() => readWechatBinding()
        && update(previous => recordCashWithdrawal(previous, amount, id, Date.now())));
    },
  };
}
