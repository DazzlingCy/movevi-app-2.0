import { getJourneyCity } from './data';
import type { JourneyRoute } from './types';

export interface LandmarkMedal {
  id: string;
  cityId: string;
  name: string;
}

export const COINS_PER_LANDMARK_MEDAL = 500;
export const MEDAL_LOTTERY_DRAW_COST = 500;
export const COIN_LOTTERY_NAME = '金币抽奖';

export function getMedalLandmarks(route: Pick<JourneyRoute, 'landmarks' | 'medalLandmarks'>) {
  return [...new Set(route.medalLandmarks ?? route.landmarks)];
}

function createPreviewMedals(cityId: string, count: number) {
  const names = new Set(getJourneyCity(cityId)?.routes.flatMap(route => getMedalLandmarks(route)));
  return [...names].slice(0, count).map(name => ({ id: 'preview:' + cityId + ':' + name, cityId, name }));
}

export const PREVIEW_AVAILABLE_MEDALS = createPreviewMedals('tokyo', 5);
export const PREVIEW_EXCHANGED_MEDALS = createPreviewMedals('sydney', 10);

export function getRunMedals(route: JourneyRoute, runId: string): LandmarkMedal[] {
  return getMedalLandmarks(route)
    .map(name => ({ id: runId + ':' + route.cityId + ':' + name, cityId: route.cityId, name }));
}

export const MEDAL_LOTTERY_PRIZES = [
  { level: '一等奖', cents: 1_000, count: 1 },
  { level: '二等奖', cents: 500, count: 1 },
  { level: '三等奖', cents: 100, count: 3 },
  { level: '四等奖', cents: 20, count: 18 },
  { level: '五等奖', cents: 10, count: 322 },
  { level: '六等奖', cents: 4, count: 1_155 },
].map(prize => ({ ...prize, amount: (prize.cents / 100).toFixed(2), unit: '元' }));

const prizeAmounts = MEDAL_LOTTERY_PRIZES.map(prize => prize.cents / 100);
export const MEDAL_LOTTERY_PAYOUT_TEXT = `每次至少${Math.min(...prizeAmounts)}元，最高${Math.max(...prizeAmounts)}元`;
export const MEDAL_LOTTERY_POOL_SIZE = MEDAL_LOTTERY_PRIZES.reduce((total, prize) => total + prize.count, 0);
export const MEDAL_LOTTERY_POOL_CENTS = MEDAL_LOTTERY_PRIZES.reduce((total, prize) => total + prize.cents * prize.count, 0);

export function medalPrizeCents(prizeIndex: number) {
  return MEDAL_LOTTERY_PRIZES[prizeIndex].cents;
}

export function getMedalLotteryStock(wins: readonly number[]) {
  const stock = MEDAL_LOTTERY_PRIZES.map(prize => prize.count);
  for (const index of wins) {
    if (stock[index] > 0) stock[index]--;
  }
  return stock;
}

export function selectMedalLotteryPrize(stock: readonly number[], random = Math.random()) {
  const remaining = stock.reduce((total, count) => total + count, 0);
  let slot = Math.floor(random * remaining);
  for (const [index, count] of stock.entries()) {
    if (slot < count) return index;
    slot -= count;
  }
  return -1;
}
