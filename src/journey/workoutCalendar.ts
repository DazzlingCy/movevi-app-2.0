import type { WorkoutPlan } from './workoutPlan';

// Settling an active session counts for its selected date, even before the time goal.
export function finishWorkoutDay(plan: WorkoutPlan, date: string, seconds: number): WorkoutPlan {
  const week = plan.weeks.find(item => item.start <= date && date <= item.end);
  if (!week || !Number.isFinite(seconds) || seconds <= 0) return plan;
  const day = week.sessions.find(item => item.date === date);
  if (!day || day.completed) return plan;
  const sessions = week.sessions.map(item => item === day ? { ...item, completed: true } : item);
  return { ...plan, weeks: plan.weeks.map(item => item === week ? { ...item, sessions } : item) };
}

interface CalendarDay {
  date: string;
  weekIndex?: number;
  sessionIndex?: number;
}

// The first training week begins on the plan's start date, even midweek.
export function getPlanWeekDates(plan: WorkoutPlan, weekIndex: number): string[] {
  const { start, end } = plan.weeks[weekIndex];
  const dates: string[] = [];
  const last = new Date(end);
  for (const day = new Date(start); day <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

// Clamp the week shown when a user browses dates outside the plan.
export function getPlanWeekIndex(plan: WorkoutPlan, date: string): number {
  const index = plan.weeks.findIndex(week => week.end >= date);
  return index < 0 ? plan.weeks.length - 1 : index;
}

export function preferredWeekDate(plan: WorkoutPlan, weekIndex: number): string {
  const { sessions, start } = plan.weeks[weekIndex];
  return sessions.find(day => !day.completed)?.date ?? sessions[0]?.date ?? start;
}

export function getCalendarMonth(month: string, plan?: WorkoutPlan) {
  const first = new Date(`${month}-01`);
  const adjacent = (offset: number) => {
    const date = new Date(first);
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date.toISOString().slice(0, 7);
  };
  const last = new Date(first);
  last.setUTCMonth(first.getUTCMonth() + 1, 0);
  const leading = (first.getUTCDay() + 6) % 7;
  const days = Array.from({ length: last.getUTCDate() }, (_, i): CalendarDay => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    if (!plan) return { date };
    // Plan weeks start on the first plan date, not necessarily on Monday.
    const weekIndex = plan.weeks.findIndex(week => week.start <= date && date <= week.end);
    if (weekIndex < 0) return { date };
    const sessionIndex = plan.weeks[weekIndex].sessions.findIndex(session => session.date === date);
    return sessionIndex < 0 ? { date, weekIndex } : { date, weekIndex, sessionIndex };
  });
  return { previous: adjacent(-1), next: adjacent(1), leading, days };
}

export function initialCalendarDate(today: string, plan?: WorkoutPlan) {
  let last: string | undefined;
  for (const week of plan?.weeks ?? []) {
    for (const { date, completed } of week.sessions) {
      if (date >= today && !completed) return date;
      if (date > today) continue;
      last = date;
    }
  }
  return last ?? plan?.weeks[0]?.sessions[0]?.date ?? today;
}
