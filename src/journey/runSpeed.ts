const walkCruiseKmh = 4;
const smartSpeedProfiles = {
  'desk-break': [.72, .90, 1.09, 1.12, 1.10, 1.06, .97, .80],
  'weekend-home': [.84, 1, 1.02, 1.04, 1.04, 1.03, 1, .90],
  incline: [.76, .90, 1.16, .90, 1.26, .90, 1.12, .76],
  walk: [.875, 1, 1.075, 1.125, 1.075, 1.125, 1, .875],
};

export interface WorkoutTarget {
  activity: 'walk' | 'run';
  minutes: number;
}

export type SmartSpeedProfile = keyof typeof smartSpeedProfiles;
export type SmartRunSpeed = { mode: 'smart'; profile?: SmartSpeedProfile };
export type RunSpeed = { mode: 'custom'; kmh: number } | SmartRunSpeed;

export const RUN_SPEED_LIMITS = { min: 1, max: 12, initial: 6 };
export const WALK_INITIAL_KMH = walkCruiseKmh * smartSpeedProfiles.walk[0];

export function getWorkoutPhases(minutes: number) {
  const warm = Math.max(1, Math.min(5, Math.round(minutes * .15)));
  return { warm, main: minutes - 2 * warm };
}

function getWorkoutSpeed(target: WorkoutTarget, seconds: number, routeKmh: number) {
  const { warm, main } = getWorkoutPhases(target.minutes);
  // Keep the two walking segments symmetric, even if the user continues after the goal.
  const remaining = target.minutes * 60 - seconds;
  const walkProgress = Math.max(0, Math.min(seconds, remaining)) / (warm * 60);
  const transition = 4;
  if (walkProgress <= 1) return WALK_INITIAL_KMH + (transition - WALK_INITIAL_KMH) * walkProgress;

  const cruise = target.activity === 'walk' ? 4.4 : Math.max(6, Math.min(8, routeKmh));
  const progress = (seconds - warm * 60) / (main * 60);
  const ramp = Math.min(1, (Math.min(seconds, remaining) - warm * 60) / Math.min(30, main * 15));
  const variation = .02 * Math.sin(4 * Math.PI * progress);
  return transition + (cruise * (1 + variation) - transition) * ramp;
}

export function getRunSpeedKmh(speed: RunSpeed, seconds: number, routeKm: number, routeSeconds: number, workoutTarget?: WorkoutTarget): number {
  if (speed.mode === 'custom') return speed.kmh;

  const { min, max, initial } = RUN_SPEED_LIMITS;
  const duration = routeSeconds > 0 ? routeSeconds : 300;
  const average = routeKm > 0 && routeSeconds > 0 ? routeKm * 3600 / routeSeconds : initial;
  if (workoutTarget) return Math.round(getWorkoutSpeed(workoutTarget, seconds, average) * 10) / 10;
  // Walking pace should not depend on the route's estimated running time.
  const cruise = speed.profile === 'walk' ? walkCruiseKmh : Math.max(min, Math.min(max, average));
  const progress = Math.max(0, Math.min(1, seconds / duration));
  let target: number;
  if (speed.profile) {
    const profile = smartSpeedProfiles[speed.profile];
    const position = progress * (profile.length - 1);
    const segment = Math.floor(position);
    const start = profile[segment];
    const end = profile[Math.ceil(position)];
    target = cruise * (start + (end - start) * (position - segment));
  } else {
    const rampSeconds = Math.min(60, duration / 3);
    const ramp = Math.max(0, Math.min(1, seconds / rampSeconds, (duration - seconds) / rampSeconds));
    const phase = 2 * Math.PI * progress;
    const variation = .12 * Math.sin(4 * phase) + .04 * Math.sin(7 * phase);
    target = cruise * (.7 + ramp * (.3 + variation));
  }
  return Math.round(Math.max(min, Math.min(max, target)) * 10) / 10;
}
