import { exerciseDay } from './dailyExercise';
import type { RunSceneMode, SceneContent } from './runScenes';
import type { WorkoutTarget } from './runSpeed';
import { matchWorkout } from './workoutMatcher';
import { parseWorkoutPlanRequest } from './workoutPlanRequest';

export interface WorkoutDay {
  date: string;
  entry: SceneContent;
  completed?: boolean;
}

export interface WorkoutWeek {
  start: string;
  end: string;
  target: WorkoutTarget;
  sessions: WorkoutDay[];
}

export interface WorkoutPlan {
  query: string;
  createdAt: number;
  title: string;
  days: number;
  frequency: number;
  time?: string;
  afterArrival?: boolean;
  weightLoss?: boolean;
  weightTarget?: string;
  modeId?: RunSceneMode['id'];
  weeks: WorkoutWeek[];
}

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Shanghai',
});

// Anchor to the same day as the app's activity log, then do calendar math in UTC.
function addDays(date: string, count: number) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

export function createWorkoutPlan(input: string, now = Date.now()): WorkoutPlan | { error: string } {
  const query = input.trim();
  const request = parseWorkoutPlanRequest(query);
  if (request.error) return { error: request.error };
  const { time, afterArrival, weightLoss, weightTarget, weekdays } = request;
  const days = request.days ?? (weightLoss || request.frequency || weekdays ? 28 : 7);
  const frequency = weekdays?.length || request.frequency || (weightLoss ? 4 : 3);
  const activity = request.activity ?? (weightLoss ? 'walk' : 'run');
  const evening = time && time >= '18:00';
  const title = weightLoss ? '减重起步计划' : (evening ? '晚间' : frequency === 7 ? '每日' : '') +
    (activity === 'walk' ? '步行计划' : '慢跑计划');

  let start = exerciseDay(now);
  if (/下(?:周|星期|礼拜)/.test(query)) {
    start = addDays(start, 7 - (new Date(start).getUTCDay() + 6) % 7);
  } else if (/明天|明早|明晚/.test(query) || (time && clock.format(now) > time)) {
    start = addDays(start, 1);
  }

  // Space workouts across each rolling week. Explicit weekdays take precedence.
  const offsets = Array.from({ length: frequency }, (_, i) => Math.floor(i * 7 / frequency));
  const weeks: WorkoutWeek[] = [];
  const used = new Set<string>();
  let modeId: WorkoutPlan['modeId'];
  let previous: SceneContent | undefined;
  for (let day = 0; day < days; day += 7) {
    const length = Math.min(7, days - day);
    const minutes = request.minutes ?? (weightLoss ? Math.min(30, 15 + weeks.length * 5) : 20);
    const preference = activity === 'walk' ? '步行' : '慢跑';
    const context = evening && afterArrival ? '夜景' : '';
    const { entries, modeId: mode } = matchWorkout(`${query}，${context}${preference} ${minutes} 分钟`, Math.max(7, frequency * 2));
    if (!entries.length) return { error: '没有找到符合要求的路线，试试换个地点或运动方式。' };
    modeId = mode;
    const sessions: WorkoutDay[] = [];
    for (let offset = 0; offset < length; offset++) {
      const date = addDays(start, day + offset);
      const active = weekdays?.length ? weekdays.includes(new Date(date).getUTCDay()) : offsets.includes(offset);
      if (!active) continue;
      if (entries.every(item => used.has(item.image))) used.clear();
      const entry = entries.find(item => !used.has(item.image) && item !== previous)
        ?? entries.find(item => !used.has(item.image)) ?? entries[0];
      sessions.push({ date, entry });
      used.add(entry.image);
      previous = entry;
    }
    weeks.push({ start: addDays(start, day), end: addDays(start, day + length - 1), target: { activity, minutes }, sessions });
  }
  if (!weeks.some(week => week.sessions.length)) return { error: '所选日期内没有对应的训练日，试试延长计划或更换星期。' };
  return { query, createdAt: now, title, days, frequency, time, afterArrival, weightLoss, weightTarget, modeId, weeks };
}

