import test from 'node:test';
import assert from 'node:assert/strict';
import { cashBalance, coinBalance, coinDayProgress, coinMileageCounter, coinWorkoutProgress, completeCommunityTask, getCommunityTasks, quoteCashExchange, readCoinLedger, recordCashExchange, recordCashWithdrawal, recordCommunityReward, recordStarterClaim, settleCoinWorkout, type CoinLedger, type CoinWorkout } from './coinRewards';

const beforeMidnight = Date.parse('2026-11-11T15:59:59Z');
const afterMidnight = beforeMidnight + 1000;
const workout = (id: string, routeId: string, meters: number, extra: Partial<CoinWorkout> = {}): CoinWorkout => ({
  id, routeId, meters, cityId: 'tokyo', routeName: routeId, activeSeconds: 900, endedAt: beforeMidnight, plannedMeters: meters, ...extra,
});

function record(ledger: CoinLedger, session: CoinWorkout) {
  const entry = settleCoinWorkout(ledger, session);
  assert.ok(entry);
  return [...ledger, entry];
}

test('community tasks pay only on manual claim, once per action per Beijing day across reloads', () => {
  let ledger: CoinLedger = [];
  const actions = [['like', 100], ['comment', 200], ['post', 1_000]] as const;
  for (const [action, amount] of actions) {
    const before = coinBalance(ledger);
    assert.equal(getCommunityTasks(ledger, beforeMidnight)[action], 'incomplete');
    assert.equal(recordCommunityReward(ledger, action, beforeMidnight), ledger);
    ledger = completeCommunityTask(ledger, action, beforeMidnight - 10_000);
    ledger = readCoinLedger(JSON.stringify(ledger));
    assert.equal(getCommunityTasks(ledger, beforeMidnight)[action], 'claimable');
    assert.equal(coinBalance(ledger), before);
    assert.equal(completeCommunityTask(ledger, action, beforeMidnight), ledger);
    assert.equal(recordCommunityReward(ledger, action, afterMidnight), ledger);

    ledger = recordCommunityReward(ledger, action, beforeMidnight);
    ledger = readCoinLedger(JSON.stringify(ledger));
    assert.equal(getCommunityTasks(ledger, beforeMidnight)[action], 'claimed');
    assert.equal(coinBalance(ledger), before + amount);
    assert.equal(completeCommunityTask(ledger, action, beforeMidnight), ledger);
    assert.equal(recordCommunityReward(ledger, action, beforeMidnight), ledger);
  }
  assert.deepEqual(getCommunityTasks(ledger, beforeMidnight), { post: 'claimed', like: 'claimed', comment: 'claimed' });
  assert.deepEqual(getCommunityTasks(ledger, afterMidnight), { post: 'incomplete', like: 'incomplete', comment: 'incomplete' });
  ledger = completeCommunityTask(ledger, 'post', afterMidnight);
  ledger = completeCommunityTask(ledger, 'like', afterMidnight);
  ledger = recordCommunityReward(ledger, 'post', afterMidnight);
  assert.deepEqual(getCommunityTasks(ledger, afterMidnight), { post: 'claimed', like: 'claimable', comment: 'incomplete' });
  assert.equal(coinBalance(ledger), 2_300);
  assert.equal(cashBalance(ledger), 0);
  assert.deepEqual(coinDayProgress(ledger, beforeMidnight), { meters: 0, routes: new Set(), earned: 0 });
  assert.deepEqual(settleCoinWorkout(ledger, workout('1', 'route-a', 1000))?.reward, { mileage: 120, route: 120 });
});

test('previous post credits survive reload and the next day uses the new reward', () => {
  const entry = { kind: 'community-reward', id: 'community-reward:2026-11-11:post', at: beforeMidnight, action: 'post', coins: 5_000 };
  const restored = readCoinLedger(JSON.stringify([{ ...entry, coins: 4_000 }, entry]));
  assert.deepEqual(restored, [entry]);
  assert.equal(coinBalance(restored), 5_000);
  assert.equal(getCommunityTasks(restored, beforeMidnight).post, 'claimed');
  assert.equal(completeCommunityTask(restored, 'post', beforeMidnight), restored);
  const next = completeCommunityTask(restored, 'post', afterMidnight);
  assert.equal(coinBalance(recordCommunityReward(next, 'post', afterMidnight)), 6_000);
});

test('community ledger keeps legacy payouts and rejects malformed tasks and duplicate receipts', () => {
  const ledger = completeCommunityTask([], 'comment', beforeMidnight);
  const [task] = ledger;
  assert.equal(completeCommunityTask(ledger, 'post', NaN), ledger);
  assert.equal(recordCommunityReward(ledger, 'comment', NaN), ledger);
  assert.equal(recordCommunityReward(ledger, 'comment', beforeMidnight - 1), ledger);
  const entry = { kind: 'community-reward', id: 'community-reward:2026-11-11:comment', at: beforeMidnight, action: 'comment', coins: 200 };
  const restored = readCoinLedger(JSON.stringify([
    { ...task, coins: 200 }, { ...task, at: afterMidnight }, { ...task, action: 'post' },
    { ...entry, at: afterMidnight }, { ...entry, coins: 5000 }, { ...entry, action: 'other' },
    { ...entry, action: 'like', coins: 100 }, { ...entry, id: 'duplicate' }, entry, entry,
  ]));
  assert.deepEqual(restored, [entry]);
  assert.equal(getCommunityTasks(restored, beforeMidnight).comment, 'claimed');
  assert.equal(completeCommunityTask(restored, 'comment', beforeMidnight), restored);
  assert.equal(recordCommunityReward(restored, 'comment', beforeMidnight), restored);
  assert.equal(coinBalance(restored), 200);
});

test('both coin tracks stack and stop at the confirmed daily cap', () => {
  let ledger = record([], workout('1', 'route-a', 1000));
  assert.deepEqual(ledger[0].kind === 'exercise' && ledger[0].reward, { mileage: 120, route: 120 });
  ledger = record(ledger, workout('2', 'route-b', 1000));
  assert.deepEqual(ledger[1].kind === 'exercise' && ledger[1].reward, { mileage: 100, route: 100 });
  ledger = record(ledger, workout('3', 'route-c', 1000));
  assert.deepEqual(ledger[2].kind === 'exercise' && ledger[2].reward, { mileage: 80, route: 80 });
  assert.equal(coinBalance(ledger), 600);
  assert.equal(cashBalance(ledger), 0);
  ledger = record(ledger, workout('4', 'route-d', 5000));
  assert.equal(coinBalance(ledger), 600);
  assert.equal(cashBalance(ledger), 0);
  assert.deepEqual(settleCoinWorkout(ledger, workout('5', 'route-e', 5000))?.reward, { mileage: 0, route: 0 });
});

test('partial workouts cross multiple mileage milestones without crediting a route', () => {
  const partial = workout('1', 'route-a', 5000, { plannedMeters: 5500, activeSeconds: 899 });
  assert.deepEqual(settleCoinWorkout([], partial)?.reward, { mileage: 300, route: 0 });
  assert.deepEqual(settleCoinWorkout([], workout('2', 'route-a', 900, { plannedMeters: 1000 }))?.reward, { mileage: 0, route: 120 });
  assert.equal(settleCoinWorkout([], workout('3', 'route-a', 0)), null);
  assert.equal(settleCoinWorkout([], workout('4', 'route-a', 1000, { activeSeconds: 0 })), null);
});

test('live coin feedback follows mileage and route eligibility without recording a payout', () => {
  const shortRun = workout('live', 'route-a', 500, { plannedMeters: 5000, activeSeconds: 150 });
  assert.deepEqual(coinWorkoutProgress([], shortRun), { fraction: 0.5, coins: 0 });
  assert.equal(coinWorkoutProgress([], { ...shortRun, meters: 1000 }).coins, 120);
  assert.equal(coinWorkoutProgress([], { ...shortRun, meters: 4500, activeSeconds: 899 }).coins, 300);
  const fullRun = { ...shortRun, meters: 4500, activeSeconds: 900 };
  assert.equal(coinWorkoutProgress([], fullRun).coins, 420);
  const claimed = recordStarterClaim([], 'mileage', beforeMidnight);
  assert.equal(coinWorkoutProgress(claimed, fullRun).coins, 300);
  const settled = record(claimed, fullRun);
  assert.equal(coinWorkoutProgress(settled, fullRun).coins, 0);
  assert.equal(coinWorkoutProgress(settled, { ...fullRun, id: 'replay', meters: 450 }).coins, 0);
});

test('running counter follows descending mileage tiers and stops after 3 km', () => {
  assert.deepEqual(coinMileageCounter(0), { coins: 0, fraction: 0 });
  assert.equal(coinMileageCounter(8).coins, 0);
  assert.equal(coinMileageCounter(9).coins, 1);
  assert.equal(coinMileageCounter(25).coins, 3);
  assert.equal(coinMileageCounter(999).coins, 119);
  assert.deepEqual(coinMileageCounter(1000), { coins: 120, fraction: 1 });
  assert.deepEqual(coinMileageCounter(1001), { coins: 120, fraction: 0.001 });
  assert.equal(coinMileageCounter(1010).coins, 121);
  assert.deepEqual(coinMileageCounter(2000), { coins: 220, fraction: 1 });
  assert.equal(coinMileageCounter(2013).coins, 221);
  assert.deepEqual(coinMileageCounter(3000), { coins: 300, fraction: 1 });
  assert.deepEqual(coinMileageCounter(10000), { coins: 300, fraction: 1 });
});
test('duplicates cannot pay twice and replaying a route after Shanghai midnight can earn again', () => {
  const first = workout('1', 'route-a', 1000);
  let ledger = record([], first);
  assert.equal(settleCoinWorkout(ledger, first), null);
  const sameDay = workout('2', 'route-a', 2000);
  assert.deepEqual(settleCoinWorkout(ledger, sameDay)?.reward, { mileage: 180, route: 0 });
  ledger = record(ledger, sameDay);
  const newDay = workout('3', 'route-a', 1000, { endedAt: afterMidnight });
  assert.deepEqual(settleCoinWorkout(ledger, newDay)?.reward, { mileage: 120, route: 120 });
  assert.deepEqual(coinDayProgress(ledger, afterMidnight), { meters: 0, routes: new Set(), earned: 0 });
  assert.equal(coinBalance(ledger), 420);
});

test('cash exchange debits coins and credits cash only on confirmation and retains partial cents', () => {
  const mileageClaim = recordStarterClaim([], 'mileage', beforeMidnight);
  const ledger = recordStarterClaim(mileageClaim, 'route', beforeMidnight);
  assert.equal(cashBalance(ledger), 0);
  assert.equal(coinBalance(ledger), 240);
  assert.deepEqual(quoteCashExchange(199), { coins: 0, cents: 0 });
  assert.deepEqual(quoteCashExchange(coinBalance(ledger)), { coins: 200, cents: 1 });
  for (const coins of [0, 1, 100, 120, 400]) {
    assert.equal(recordCashExchange(ledger, coins, 'exchange-1', beforeMidnight), ledger);
  }
  const exchanged = recordCashExchange(ledger, 200, 'exchange-1', afterMidnight);
  assert.equal(coinBalance(exchanged), 40);
  assert.equal(cashBalance(exchanged), 1);
  assert.deepEqual(quoteCashExchange(coinBalance(exchanged)), { coins: 0, cents: 0 });
  const newlyFunded = recordStarterClaim(recordStarterClaim(exchanged, 'route', afterMidnight), 'mileage', afterMidnight);
  assert.equal(recordCashExchange(newlyFunded, 200, 'exchange-1', afterMidnight), newlyFunded);
  assert.equal(coinDayProgress(exchanged, afterMidnight).earned, 0);
  assert.deepEqual(readCoinLedger(JSON.stringify(exchanged)), exchanged);
  assert.deepEqual(readCoinLedger('{bad'), []);
});

test('older cash exchanges retain the original cash credited', () => {
  const history: CoinLedger = [{ kind: 'cash-exchange', id: 'legacy-exchange', at: beforeMidnight, coins: 100 }];
  const ledger = readCoinLedger(JSON.stringify(history));
  assert.deepEqual(ledger, history);
  assert.equal(coinBalance(ledger), -100);
  assert.equal(cashBalance(ledger), 1);
});

test('withdrawals use cash only and accept exact cents without overdrawing or repeating', () => {
  const ledger: CoinLedger = [{ kind: 'demo-credit', id: 'demo-credit', at: beforeMidnight, coins: 20_000 }];
  assert.equal(recordCashWithdrawal(ledger, '0.01', 'custom-1', beforeMidnight), ledger);
  const exchanged = recordCashExchange(ledger, 20_000, 'exchange-1', beforeMidnight);
  const withdrawn = recordCashWithdrawal(exchanged, '0.29', 'custom-1', beforeMidnight);
  assert.equal(coinBalance(withdrawn), 0);
  assert.equal(cashBalance(withdrawn), 71);
  assert.deepEqual(readCoinLedger(JSON.stringify(withdrawn)), withdrawn);
  assert.equal(recordCashWithdrawal(withdrawn, '0.29', 'custom-1', beforeMidnight), withdrawn);
  for (const invalid of ['0', '-0.01', '0.001', '1e-2', '0.72', '9007199254740992']) {
    assert.equal(recordCashWithdrawal(withdrawn, invalid, 'custom-2', beforeMidnight), withdrawn);
  }
  assert.equal(cashBalance(recordCashWithdrawal(withdrawn, '0.71', 'custom-2', beforeMidnight)), 0);
});

test('withdrawals cap each request at 200 yuan and retain older larger receipts', () => {
  const ledger: CoinLedger = [{ kind: 'cash-exchange', id: 'funded-wallet', at: beforeMidnight, coins: 3_000_000 }];
  for (const amount of ['199.99', '200', '200.00', 200]) {
    const result = recordCashWithdrawal(ledger, amount, 'at-limit', beforeMidnight);
    assert.equal(result.length, 2);
    assert.equal(cashBalance(result), 30_000 - Math.round(Number(amount) * 100));
  }
  for (const amount of ['200.01', 200.01, '201', '300']) {
    assert.equal(recordCashWithdrawal(ledger, amount, 'over-limit', beforeMidnight), ledger);
  }
  const history: CoinLedger = [...ledger, { kind: 'cash-withdrawal', id: 'older-withdrawal', at: beforeMidnight, cents: 20_100 }];
  assert.deepEqual(readCoinLedger(JSON.stringify(history)), history);
});

test('previous direct withdrawals retain their original coin deductions', () => {
  const history: CoinLedger = [
    { kind: 'demo-credit', id: 'demo-credit', at: beforeMidnight, coins: 10_000 },
    { kind: 'withdrawal', id: 'legacy-withdrawal', at: beforeMidnight, coins: 2_900 },
  ];
  const ledger = readCoinLedger(JSON.stringify(history));
  assert.deepEqual(ledger, history);
  assert.equal(coinBalance(ledger), 7_100);
  assert.equal(cashBalance(ledger), 0);
});

test('starter rewards can be claimed once per track per day and do not duplicate workout rewards', () => {
  let ledger = recordStarterClaim([], 'mileage', beforeMidnight);
  ledger = recordStarterClaim(ledger, 'route', beforeMidnight);
  assert.equal(coinBalance(ledger), 240);
  assert.deepEqual(coinDayProgress(ledger, beforeMidnight), { meters: 0, routes: new Set(), earned: 240 });
  assert.equal(recordStarterClaim(ledger, 'mileage', beforeMidnight), ledger);
  assert.equal(recordStarterClaim(ledger, 'route', beforeMidnight), ledger);
  assert.deepEqual(readCoinLedger(JSON.stringify(ledger)), ledger);
  assert.equal(coinBalance(recordStarterClaim(ledger, 'route', afterMidnight)), 360);

  ledger = record(ledger, workout('1', 'route-a', 1000));
  assert.equal(coinBalance(ledger), 240);
  ledger = record(ledger, workout('2', 'route-b', 2000));
  ledger = record(ledger, workout('3', 'route-c', 7000));
  assert.equal(coinDayProgress(ledger, beforeMidnight).earned, 600);

  const alreadyPaid = record([], workout('4', 'route-a', 1000));
  assert.equal(recordStarterClaim(alreadyPaid, 'mileage', beforeMidnight), alreadyPaid);
  assert.equal(recordStarterClaim(alreadyPaid, 'route', beforeMidnight), alreadyPaid);
});
