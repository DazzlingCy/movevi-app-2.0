import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, PencilLine, Trash2 } from 'lucide-react';
import { getWorkoutPhases } from '../journey/runSpeed';
import { exerciseDay } from '../journey/dailyExercise';
import { getSceneContentRoute, runSceneImage, type SceneContent } from '../journey/runScenes';
import type { WorkoutPlan } from '../journey/workoutPlan';
import { getPlanWeekDates, getPlanWeekIndex, initialCalendarDate, preferredWeekDate } from '../journey/workoutCalendar';
import type { JourneyRoute } from '../journey/types';
import { PlanCalendar } from './WorkoutCalendarView';
import restDayImage from './workout-rest-day.svg';
import styles from './WorkoutPlanView.module.css';

export interface PlanPosition {
  date: string;
  monthly: boolean;
  scrollTop: number;
}

interface Props {
  plan: WorkoutPlan;
  saved?: WorkoutPlan;
  initialPosition?: PlanPosition;
  backLabel: string;
  onSavedChange: (plan: WorkoutPlan | undefined, position: PlanPosition) => void;
  onRouteClick: (entry: SceneContent, route: JourneyRoute, weekIndex: number, position: PlanPosition) => void;
  onBack: () => void;
  onEdit: () => void;
}

const shortDate = (date: string) => date.slice(5).replace('-', '/');
const weekday = (date: string) => '周' + '日一二三四五六'[new Date(date).getUTCDay()];
type PlanDialog = 'remove' | 'replace' | 'saved' | 'updated';

function PlanCover({ plan, preview = false }: { plan: WorkoutPlan; preview?: boolean }) {
  const first = plan.weeks[0].target.minutes;
  const last = plan.weeks.at(-1)!.target.minutes;
  const period = plan.days % 7 === 0 && plan.days > 7 ? plan.days / 7 + ' 周' : plan.days + ' 天';
  const training = plan.weeks.flatMap(item => item.sessions);
  // Keep the plan cover stable and distinct from the selected route's large photo.
  const walking = plan.weeks[0].target.activity === 'walk';
  const theme = plan.time && plan.time >= '18:00' ? 'break-singapore' : walking ? 'forest-auckland' : 'mode-covers/incline-training';
  const cover = training.some(day => day.entry.image === theme)
    ? walking ? 'mode-covers/weekend-at-home' : 'mode-covers/incline-training'
    : theme;
  const Cover = preview ? 'span' : 'div';
  const Title = preview ? 'strong' : 'h2';
  return (
    <Cover className={styles.hero}>
      <img src={runSceneImage({ image: cover })} alt="" />
      {!preview && <span className={styles.progress}>已完成 {training.filter(day => day.completed).length}/{training.length} 次</span>}
      <Title>{plan.title}</Title>
      <span className={styles.summary}>{period}<span>{plan.frequency === 7 ? '每天' : '每周 ' + plan.frequency + ' 次'}</span>
        {first === last ? `每次 ${first} 分钟` : `${first} 至 ${last} 分钟`}</span>
    </Cover>
  );
}

export function WorkoutPlanPreview({ plan, onOpen }: { plan: WorkoutPlan; onOpen: () => void }) {
  const week = plan.weeks[0];
  const count = plan.weeks.reduce((sum, item) => sum + item.sessions.length, 0);
  const dates = getPlanWeekDates(plan, 0);
  return (
    <button type="button" className={styles.preview} onClick={onOpen}>
      <PlanCover plan={plan} preview />
      <span className={styles.previewHeader}>
        <span>
          <strong>{plan.days > 7 ? '首周安排' : '训练安排'}</strong>
          {shortDate(week.start)}{week.start !== week.end && ' – ' + shortDate(week.end)}
        </span>
        <span><i />训练日{plan.time && ' · ' + plan.time}</span>
      </span>
      <span className={styles.previewDays}>
        {dates.map(date => {
          const active = week.sessions.some(day => day.date === date);
          return <time key={date} dateTime={date} data-active={active || undefined}
            aria-label={shortDate(date) + weekday(date) + (active ? '训练' : '休息')}>
            {weekday(date)}<b>{Number(date.slice(-2))}</b>
          </time>;
        })}
      </span>
      <span className={styles.previewFooter}>
        <span>共 {count} 次训练</span>
        <strong>查看计划详情<ChevronRight size={16} aria-hidden="true" /></strong>
      </span>
    </button>
  );
}

export default function WorkoutPlanView({
  plan, saved, initialPosition, backLabel, onSavedChange, onRouteClick, onBack, onEdit,
}: Props) {
  const today = exerciseDay();
  const [date, setDate] = useState(() => initialPosition?.date ?? initialCalendarDate(today, plan));
  const [monthly, setMonthly] = useState(initialPosition?.monthly ?? false);
  const [dialog, setDialog] = useState<PlanDialog>();
  const modal = useRef<HTMLDialogElement>(null);
  const success = dialog === 'saved' || dialog === 'updated';
  const removing = dialog === 'remove';
  const scroll = useRef<HTMLDivElement>(null);
  const schedule = useRef<HTMLDivElement>(null);
  const agenda = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const current = saved?.createdAt === plan.createdAt;
  const weekIndex = getPlanWeekIndex(plan, date);
  const week = plan.weeks[weekIndex];
  const inPlan = date >= week.start && date <= week.end;
  const selected = week.sessions.find(day => day.date === date);
  const restDay = inPlan && !selected;
  const route = selected && getSceneContentRoute(selected.entry);
  const training = plan.weeks.flatMap(item => item.sessions);
  const nextDate = training.find(day => !day.completed)?.date;
  const upcoming = training.find(day => day.date > date && !day.completed) ?? training.find(day => day.date > date);
  const nearest = upcoming ?? training.at(-1)!;
  const jumpLabel = upcoming ? '下次训练' : '上次训练';
  const { minutes, activity } = week.target;
  const walk = activity === 'walk';
  const label = walk ? '步行' : '慢跑';
  const { warm, main } = getWorkoutPhases(minutes);

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = initialPosition?.scrollTop ?? 0;
    const routeButton = initialPosition && agenda.current?.querySelector('button');
    (routeButton ?? title.current)?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const element = modal.current;
    if (!dialog || !element) return;
    element.showModal();
    // Start on the message, leaving the confirmation buttons reachable by Tab.
    element.focus({ preventScroll: true });
    return () => element.close();
  }, [dialog]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setDialog(undefined), 2800);
    return () => window.clearTimeout(timer);
  }, [success]);

  // Keep the date picker and the start of the selected workout together on short screens.
  const month = date.slice(0, 7);
  useLayoutEffect(() => {
    const container = scroll.current;
    if (!monthly || !container || !schedule.current || !agenda.current) return;
    const bounds = container.getBoundingClientRect();
    const calendarTop = schedule.current.getBoundingClientRect().top - bounds.top;
    const spaceNeeded = agenda.current.getBoundingClientRect().bottom - bounds.bottom;
    if (spaceNeeded > 0 && calendarTop > 0) container.scrollTop += calendarTop;
  }, [monthly, month]);

  function position(): PlanPosition {
    return { date, monthly, scrollTop: scroll.current?.scrollTop ?? 0 };
  }

  function toggleCalendar() {
    if (monthly && !inPlan) setDate(preferredWeekDate(plan, weekIndex));
    if (monthly) scroll.current?.scrollTo(0, 0);
    setMonthly(!monthly);
  }

  function showToday() {
    if (today < plan.weeks[0].start || today > plan.weeks.at(-1)!.end) setMonthly(true);
    setDate(today);
    const container = scroll.current;
    if (container && monthly && schedule.current) {
      const offset = schedule.current.getBoundingClientRect().top - container.getBoundingClientRect().top;
      if (offset < 0) container.scrollTop += offset;
    } else container?.scrollTo(0, 0);
  }

  function openRoute() {
    if (selected && route) onRouteClick(selected.entry, route, weekIndex, position());
  }

  function savePlan() {
    onSavedChange(plan, position());
    setDialog(saved ? 'updated' : 'saved');
  }

  function primaryAction() {
    if (!current) saved ? setDialog('replace') : savePlan();
    else if (selected) openRoute();
    else setDate(nearest.date);
  }

  const action = !current ? '保存计划' : selected ? '开始运动' : jumpLabel;

  return (
    <main className={styles.page} aria-labelledby="plan-title"
      onKeyDown={event => {
        if (event.key === 'Escape' && !dialog) monthly ? toggleCalendar() : onBack();
      }}>
      <header className={styles.bar}>
        <button type="button" aria-label={backLabel} onClick={onBack}><ChevronLeft size={23} /></button>
        <h1 ref={title} id="plan-title" tabIndex={-1}>运动计划</h1>
        <div className={styles.tools}>
          {date !== today && <button type="button" className={styles.today} onClick={showToday}>今天</button>}
          {current && <button type="button" aria-label="移除计划" onClick={() => setDialog('remove')}><Trash2 size={18} /></button>}
        </div>
      </header>
      <div className={`${styles.scroll} ${styles.schedule}`} ref={scroll} data-monthly={monthly || undefined}>
        <PlanCover plan={plan} />
        <div className={styles.body} ref={schedule}>
          <PlanCalendar plan={plan} weekIndex={weekIndex} today={today} date={date} monthly={monthly}
            onDate={setDate} onToggle={toggleCalendar} />
          <section className={restDay ? styles.restDay : selected ? styles.agenda : undefined} aria-label="当日安排" aria-live="polite" ref={agenda}>
            {selected ? <div className={styles.training} key={date}>
              <button type="button" className={styles.route} aria-description={date + ' ' + weekday(date)} onClick={openRoute}>
                <span className={styles.scenery}><img src={runSceneImage(selected.entry)} alt="" /></span>
                <span className={styles.details}>
                  <span className={styles.session}>
                    <strong>{route?.name.split('·')[0].trim()}</strong>
                    {plan.time && <time dateTime={date + 'T' + plan.time}><Clock3 size={15} aria-hidden="true" />{plan.time}</time>}
                    {label} {minutes} 分钟
                  </span>
                  {selected.completed ? <span className={styles.done}><CircleCheck size={16} />已完成</span>
                    : <ChevronRight size={19} aria-hidden="true" />}
                </span>
              </button>
              <div className={styles.phases}>
                <div className={styles.ruler} aria-hidden="true">
                  <i style={{ flex: warm }} /><i style={{ flex: main }} /><i style={{ flex: warm }} />
                </div>
                <div className={styles.timing}>
                  <span>热身走 {warm} 分钟</span>
                  <strong>{walk ? plan.weightLoss ? '快走' : '轻松走' : '慢跑'} {main} 分钟</strong>
                  <span>放松走 {warm} 分钟</span>
                </div>
              </div>
            </div> : restDay ? <>
              <img src={restDayImage} alt="" />
              <p>休息日</p>
            </> : <div className={styles.rest}>
              <p>当天没有训练安排</p>
              {!current && <button type="button" onClick={() => setDate(nearest.date)}>
                {jumpLabel}<ChevronRight size={15} />
              </button>}
            </div>}
          </section>
          {selected && plan.weightLoss && <p className={styles.note}>
            {plan.weightTarget ? <>个人目标为减重 <b>{plan.weightTarget}</b>。这是起步安排，减重进度因人而异。</> : '先养成规律运动的习惯，根据体感调整节奏。'}
          </p>}
          {selected && !plan.weightLoss && <p className={styles.note}>
            {plan.afterArrival ? '到家后预留 30 分钟再开始。'
              : walk ? '保持能交谈的步速，累了就放慢。' : '按自己的节奏慢跑，也可以穿插步行。'}
          </p>}
        </div>
      </div>
      {(!current || !restDay) && <footer className={styles.actions}>
        {!current && <button type="button" onClick={onEdit}>
          <PencilLine size={16} aria-hidden="true" />修改需求
        </button>}
        <button type="button" onClick={primaryAction}>
          {!current && <Bookmark size={18} aria-hidden="true" />}
          {action}
          {current && <ChevronRight size={17} aria-hidden="true" />}
        </button>
      </footer>}
      {dialog && <dialog ref={modal} className={styles.modal} data-success={success || undefined}
        aria-labelledby="plan-dialog-title" aria-describedby="plan-dialog-description"
        onCancel={() => setDialog(undefined)}
        onClick={event => { if (success || event.target === event.currentTarget) setDialog(undefined); }}>
        {success ? <div className={styles.receipt}>
          <Check size={52} aria-hidden="true" />
          <h2 id="plan-dialog-title">{dialog === 'saved' ? '计划已保存' : '计划已更新'}</h2>
          <p id="plan-dialog-description">{nextDate ? <>
            {nextDate === training[0].date ? '首次训练' : '下次训练'} · {Number(nextDate.slice(5, 7))}月{Number(nextDate.slice(8))}日 {plan.time ?? weekday(nextDate)}
          </> : '全部训练已完成'}</p>
        </div> : <div>
          <h2 id="plan-dialog-title">{removing ? '移除运动计划？' : '替换当前计划？'}</h2>
          <p id="plan-dialog-description">{removing ? '这份计划和完成进度将一并移除。' : '保存后将替换当前计划和完成进度。'}</p>
          <div className={styles.choices}>
            <button type="button" onClick={() => setDialog(undefined)}>取消</button>
            <button type="button" data-remove={removing || undefined}
              onClick={() => removing ? onSavedChange(undefined, position()) : savePlan()}>
              {removing ? '确认移除' : '确认替换'}
            </button>
          </div>
        </div>}
      </dialog>}
    </main>
  );
}
