import { useLayoutEffect, useRef } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Sparkles } from 'lucide-react';
import { getCalendarMonth, getPlanWeekDates, preferredWeekDate } from '../journey/workoutCalendar';
import type { WorkoutPlan } from '../journey/workoutPlan';
import layout from './WorkoutPlanView.module.css';
import styles from './WorkoutCalendarView.module.css';

interface Props {
  plan: WorkoutPlan;
  date: string;
  today: string;
  weekIndex: number;
  monthly: boolean;
  onDate: (date: string) => void;
  onToggle: () => void;
}

const weekdays = Array.from('一二三四五六日');

export function PlanCalendar({ plan, date, today, weekIndex, monthly, onDate, onToggle }: Props) {
  const week = plan.weeks[weekIndex];
  const startMonth = Number(week.start.slice(5, 7));
  const endMonth = Number(week.end.slice(5, 7));
  const month = date.slice(0, 7);
  const { days, leading, previous, next } = getCalendarMonth(month, plan);
  const dates = monthly ? days : getPlanWeekDates(plan, weekIndex).map(value => {
    const index = week.sessions.findIndex(session => session.date === value);
    return { date: value, weekIndex, sessionIndex: index < 0 ? undefined : index };
  });

  function move(offset: number) {
    if (!monthly) {
      onDate(preferredWeekDate(plan, weekIndex + offset));
      return;
    }
    const value = offset < 0 ? previous : next;
    const sessions = plan.weeks.flatMap(item => item.sessions).filter(item => item.date.startsWith(value));
    const first = sessions.find(item => !item.completed) ?? sessions[0];
    onDate(first?.date ?? (today.startsWith(value) ? today : value + '-01'));
  }

  return (
    <section aria-label={monthly ? '月历' : '周历'} className={styles.calendar}>
      <div className={styles.controls}>
        <div className={styles.range} aria-live="polite">
          {monthly ? <>
            <h3>{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</h3>
            <span className={styles.legend}>训练日</span>
          </> : <>
            <h3>第 {weekIndex + 1} 周</h3>
            <span>{startMonth} 月{startMonth !== endMonth && ' – ' + endMonth + ' 月'}</span>
          </>}
        </div>
        <button type="button" className={styles.toggle} aria-expanded={monthly} aria-controls="plan-dates"
          aria-label={monthly ? '收起月历' : '展开月历'} onClick={onToggle}>
          {monthly ? '周历' : '月历'}<ChevronDown size={15} aria-hidden="true" />
        </button>
        <button type="button" aria-label={monthly ? '上个月' : '上一周'} disabled={!monthly && !weekIndex} onClick={() => move(-1)}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label={monthly ? '下个月' : '下一周'} disabled={!monthly && weekIndex === plan.weeks.length - 1} onClick={() => move(1)}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div id="plan-dates" className={styles.days} data-monthly={monthly || undefined}>
        {monthly && weekdays.map(label => <span key={label} aria-hidden="true">{label}</span>)}
        {dates.map((day, index) => {
          const scheduled = day.weekIndex === undefined ? undefined : plan.weeks[day.weekIndex];
          const session = day.sessionIndex === undefined ? undefined : scheduled?.sessions[day.sessionIndex];
          const label = scheduled && session
            ? (scheduled.target.activity === 'walk' ? '步行' : '慢跑') + ' ' + scheduled.target.minutes + ' 分钟' + (session.completed ? ' 已完成' : '')
            : scheduled ? '休息日' : '';
          return (
            <button type="button" key={day.date} style={index === 0 ? { gridColumnStart: monthly ? leading + 1 : 1 } : undefined}
              aria-label={[day.date, label].filter(Boolean).join(' ')} aria-pressed={date === day.date}
              aria-current={day.date === today ? 'date' : undefined} data-training={!!session || undefined}
              data-done={session?.completed || undefined} onClick={() => onDate(day.date)}>
              {!monthly && <small>{day.date === today && date === today ? '今天' : weekdays[(new Date(day.date).getUTCDay() + 6) % 7]}</small>}
              <span>{Number(day.date.slice(8))}{session?.completed && <Check size={13} strokeWidth={3} aria-hidden="true" />}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface EmptyProps {
  notice?: string;
  backLabel: string;
  onBack: () => void;
  onCreate: () => void;
}

export function EmptyWorkoutPlan({ notice, backLabel, onBack, onCreate }: EmptyProps) {
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  return (
    <main className={layout.page} aria-labelledby="calendar-title"
      onKeyDown={event => { if (event.key === 'Escape') onBack(); }}>
      <header className={layout.bar}>
        <button type="button" onClick={onBack} aria-label={backLabel}><ChevronLeft size={23} /></button>
        <h1 ref={title} tabIndex={-1} id="calendar-title">运动计划</h1>
      </header>
      {notice && <p className={styles.notice} role="status"><CircleCheck size={16} />{notice}</p>}
      <div className={layout.scroll}>
        <section className={styles.empty}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <CalendarDays size={64} strokeWidth={1.5} />
            <Sparkles size={30} strokeWidth={1.6} />
          </div>
          <h2>还没有运动计划</h2>
          <p>告诉 AI 你的目标和空闲时间，<br />让它帮你安排每周训练。</p>
          <button type="button" onClick={onCreate}><Sparkles size={18} aria-hidden="true" />用 AI 生成计划</button>
        </section>
      </div>
    </main>
  );
}
