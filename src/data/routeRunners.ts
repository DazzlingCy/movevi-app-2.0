// Existing prototype fixtures, not live participant statistics.
const DEMO_RUNNER_COUNT = 29;
const DEMO_RUNNER_AVATARS = [11, 12, 13].map(id => `https://i.pravatar.cc/100?img=${id}`);

// Key preview counts by route so reshuffling the cards never changes their totals.
export function getDemoRouteRunnerCount(routeId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < routeId.length; i++) {
    hash = Math.imul(hash ^ routeId.charCodeAt(i), 0x01000193);
  }
  return 320 + (hash >>> 0) % 3500;
}

export function getRouteRunners(count?: number, avatars?: readonly string[]) {
  const resolvedCount = count === undefined ? DEMO_RUNNER_COUNT
    : Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  // Never present demo portraits as real people when backend counts are supplied.
  const resolvedAvatars = avatars ?? (count === undefined ? DEMO_RUNNER_AVATARS : []);
  return {
    count: resolvedCount,
    label: `${resolvedCount.toLocaleString('zh-CN')} 人跑过`,
    avatars: resolvedAvatars.filter(Boolean).slice(0, Math.min(3, resolvedCount))
  };
}
