import assert from 'node:assert/strict';
import test from 'node:test';
import { cashBalance, coinBalance, coinDayProgress, formatMedalDrawPrize, getAvailableMedals, getExchangedMedals, getMedalDraws, getMedalLotteryDayStock, readCoinLedger, recordMedalDraw, recordMedalExchange, settleCoinWorkout, type CoinLedger, type CoinWorkout } from './coinRewards';
import { getJourneyCity } from './data';
import { getRunMedals, MEDAL_LOTTERY_POOL_CENTS, MEDAL_LOTTERY_POOL_SIZE, MEDAL_LOTTERY_PRIZES, PREVIEW_AVAILABLE_MEDALS, PREVIEW_EXCHANGED_MEDALS, selectMedalLotteryPrize } from './medalLottery';

const now = Date.UTC(2026, 10, 16, 2);

test('five preview medals are available and ten exchanged medals credit 5,000 coins', () => {
  const seed = recordMedalExchange([], PREVIEW_EXCHANGED_MEDALS, now);
  assert.ok(seed);
  assert.equal(getAvailableMedals([seed], PREVIEW_AVAILABLE_MEDALS).length, 5);
  assert.equal(getExchangedMedals([seed]).length, 10);
  assert.equal(coinBalance([seed]), 5_000);
});

test('one medal funds one draw, repeated redemption does not add coins or affect daily rewards', () => {
  const [firstMedal, secondMedal] = PREVIEW_AVAILABLE_MEDALS;
  const first = recordMedalExchange([], [firstMedal], now);
  assert.ok(first);
  assert.equal(coinBalance([first]), 500);
  const draw = recordMedalDraw([first], 'draw-1', now, 0);
  assert.ok(draw);
  assert.equal(draw.coins, 500);
  assert.equal(coinBalance([first, draw]), 0);
  assert.equal(recordMedalDraw([first, draw], 'draw-2', now), null);
  const second = recordMedalExchange([first], [firstMedal, secondMedal, secondMedal], now);
  assert.ok(second);
  assert.equal(second.coins, 500);
  const ledger = [first, second];
  assert.equal(coinBalance(ledger), 1_000);
  assert.equal(coinDayProgress(ledger, now).earned, 0);
  assert.equal(recordMedalExchange(ledger, [firstMedal, secondMedal], now), null);
  assert.deepEqual(getAvailableMedals(ledger, PREVIEW_AVAILABLE_MEDALS), PREVIEW_AVAILABLE_MEDALS.slice(2));
  assert.deepEqual(readCoinLedger(JSON.stringify([first, draw, second])), [first, draw, second]);
});

test('previous medal exchange and draw amounts survive a reload', () => {
  const exchange = recordMedalExchange([], PREVIEW_EXCHANGED_MEDALS, now);
  assert.ok(exchange);
  const draw = recordMedalDraw([exchange], 'draw-before-price-change', now, 0);
  assert.ok(draw);
  const legacyDraw = { kind: draw.kind, at: draw.at, prizeIndex: draw.prizeIndex };
  const history = [
    { ...exchange, coins: 10_000 },
    { ...legacyDraw, id: draw.id, coins: 5_000 },
    { ...legacyDraw, id: 'draw-at-1000', coins: 1_000, prizeIndex: 1 },
  ];
  const ledger = readCoinLedger(JSON.stringify(history));
  assert.deepEqual(ledger, history);
  assert.equal(coinBalance(ledger), 4_000);
  assert.equal(recordMedalExchange(ledger, PREVIEW_EXCHANGED_MEDALS, now), null);
  const draws = getMedalDraws(ledger);
  assert.deepEqual(draws.map(entry => entry.prizeIndex), [1, draw.prizeIndex]);
  assert.equal(formatMedalDrawPrize(draws[1]), '16.6 元');
});

test('recorded prizes retain their payouts after the daily pool is redistributed', () => {
  const firstDraw = { kind: 'medal-draw', id: 'old-first', at: now, coins: 500, prizeIndex: 0, prizeCents: 2_460 } as const;
  const fourthDraw = { ...firstDraw, id: 'old-fourth', prizeIndex: 3, prizeCents: 266 };
  const ledger = readCoinLedger(JSON.stringify([firstDraw, fourthDraw]));
  assert.deepEqual(ledger, [firstDraw, fourthDraw]);
  assert.equal(cashBalance(ledger), 2_726);
  assert.deepEqual(getMedalDraws(ledger).map(formatMedalDrawPrize), ['2.66 元', '24.6 元']);
  assert.equal(formatMedalDrawPrize({ ...fourthDraw, prizeCents: undefined }), '2.66 元');
});

test('previous 300-prize pool entries retain cash and coin values across reloads', () => {
  const history = [1_660, 1_260, 660, 240, 166, 1].map((prizeCents, prizeIndex) => ({
    kind: 'medal-draw', id: `previous-${prizeIndex}`, at: now, coins: 500, prizeIndex, prizeCents,
  }));
  const ledger = readCoinLedger(JSON.stringify([...history, { ...history[4], id: 'wrong-tier', prizeCents: 500 }]));
  assert.deepEqual(ledger, history);
  assert.equal(cashBalance(ledger), 3_987);
  assert.equal(coinBalance(ledger), -3_000);
  assert.deepEqual(getMedalDraws(ledger).map(formatMedalDrawPrize), ['1 分', '1.66 元', '2.4 元', '6.6 元', '12.6 元', '16.6 元']);
});

test('settlement credits only valid route runs and uses one medal per configured landmark', () => {
  const route = getJourneyCity('tokyo')!.routes[0];
  const names = route.landmarks.slice(0, 2);
  assert.deepEqual(getRunMedals({ ...route, medalLandmarks: [...names, names[0]] }, 'run-a').map(medal => medal.name), names);

  const workout: CoinWorkout = {
    id: 'run-a', cityId: route.cityId, routeId: route.id, routeName: route.name,
    plannedMeters: route.distanceKm * 1000, meters: route.distanceKm * 1000, activeSeconds: 1800, endedAt: now,
  };
  const shortRun = settleCoinWorkout([], { ...workout, meters: 5, activeSeconds: 2 });
  assert.ok(shortRun);
  assert.deepEqual(getAvailableMedals([shortRun]), []);
  const finished = settleCoinWorkout([], workout);
  assert.ok(finished);
  assert.deepEqual(getAvailableMedals([finished]).map(medal => medal.name), route.landmarks);
  assert.equal(settleCoinWorkout([finished], workout), null);
  const redo = settleCoinWorkout([finished], { ...workout, id: 'run-b' });
  assert.ok(redo);
  assert.equal(getAvailableMedals([finished, redo]).length, route.landmarks.length * 2);
});

test('draws debit the same wallet and avoid replayed IDs and depleted prize tiers', () => {
  const seed = recordMedalExchange([], PREVIEW_EXCHANGED_MEDALS.slice(0, 2), now);
  assert.ok(seed);
  const first = recordMedalDraw([seed], 'draw-1', now, 0);
  assert.ok(first);
  assert.equal(first.prizeIndex, 0);
  assert.equal(first.prizeCents, 1_000);
  assert.equal(formatMedalDrawPrize(first), '10.00 元');
  assert.equal(coinBalance([seed, first]), 500);
  assert.equal(recordMedalDraw([seed, first], 'draw-1', now, 0), null);
  const second = recordMedalDraw([seed, first], 'draw-2', now, 0);
  assert.ok(second);
  const ledger = [seed, first, second];
  assert.equal(second.prizeIndex, 1);
  assert.equal(coinBalance(ledger), 0);
  assert.equal(getMedalLotteryDayStock(ledger, now).reduce((sum, count) => sum + count, 0), MEDAL_LOTTERY_POOL_SIZE - 2);
  assert.equal(recordMedalDraw(ledger, 'draw-3', now), null);
});

test('the initial and remaining odds follow the exact prize counts', () => {
  assert.equal(MEDAL_LOTTERY_POOL_SIZE, 1_500);
  assert.equal(MEDAL_LOTTERY_POOL_CENTS, 10_000);
  const stock = getMedalLotteryDayStock([], now);
  assert.deepEqual(stock, [1, 1, 3, 18, 322, 1_155]);
  assert.deepEqual(MEDAL_LOTTERY_PRIZES.map((prize, i) => prize.cents * stock[i]), [1_000, 500, 300, 360, 3_220, 4_620]);
  const frequency = stock.map(() => 0);
  for (let slot = 0; slot < MEDAL_LOTTERY_POOL_SIZE; slot++) {
    frequency[selectMedalLotteryPrize(stock, (slot + .5) / MEDAL_LOTTERY_POOL_SIZE)]++;
  }
  assert.deepEqual(frequency, stock);
  assert.deepEqual(frequency.map(count => (100 * count / MEDAL_LOTTERY_POOL_SIZE).toFixed(3)),
    ['0.067', '0.067', '0.200', '1.200', '21.467', '77.000']);
  assert.equal(selectMedalLotteryPrize([0, 0, 0, 0, 1, 1], .49), 4);
  assert.equal(selectMedalLotteryPrize([0, 0, 0, 0, 1, 1], .50), 5);
});

test('all 1,500 daily prizes pay exactly 100 yuan and replenish at Beijing midnight', () => {
  const midnight = Date.parse('2026-12-03T00:00:00+08:00');
  const seed = recordMedalExchange([], Array.from({ length: MEDAL_LOTTERY_POOL_SIZE + 2 }, (_, index) => ({
    id: `medal-${index}`, cityId: 'tokyo', name: `景点 ${index}`,
  })), midnight - 1);
  assert.ok(seed);
  const ledger: CoinLedger = [seed];
  for (let index = 0; index < MEDAL_LOTTERY_POOL_SIZE; index++) {
    const draw = recordMedalDraw(ledger, `draw-${index}`, midnight - 1, 0);
    assert.ok(draw);
    ledger.push(draw);
  }
  assert.deepEqual(getMedalLotteryDayStock(ledger, midnight - 1), [0, 0, 0, 0, 0, 0]);
  assert.equal(recordMedalDraw(ledger, 'next-draw', midnight - 1, 0), null);
  assert.equal(coinBalance(ledger), 1_000);
  assert.equal(cashBalance(ledger), 10_000);
  assert.deepEqual(getMedalLotteryDayStock(ledger, midnight), [1, 1, 3, 18, 322, 1_155]);
  const draw = recordMedalDraw(ledger, 'next-draw', midnight, .99);
  assert.ok(draw);
  assert.equal(draw.prizeIndex, 5);
  assert.equal(draw.prizeCents, 4);
  assert.equal(formatMedalDrawPrize(draw), '0.04 元');
  assert.equal(formatMedalDrawPrize({ ...draw, prizeCents: undefined }), '6 分');
  const restored = readCoinLedger(JSON.stringify([...ledger, draw]));
  assert.equal(cashBalance(restored), 10_004);
  assert.equal(getMedalDraws(restored).length, 1_501);
});
