import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from 'react';
import {
  ArrowUp, Building2, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleX, Flame, Footprints, MoonStar,
  Pencil, RefreshCw, Route, Sparkles, Square, Sun, Timer, Trees, Waves,
} from 'lucide-react';
import { getSceneContentRoute, type RunSceneMode, type SceneContent } from '../journey/runScenes';
import type { JourneyRoute } from '../journey/types';
import { matchWorkout } from '../journey/workoutMatcher';
import { warmSceneRouteImages } from '../journey/runSceneMedia';
import { wantsWorkoutPlan } from '../journey/workoutPlanRequest';
import { createWorkoutPlan, type WorkoutPlan } from '../journey/workoutPlan';
import WorkoutPlanView, { WorkoutPlanPreview, type PlanPosition } from './WorkoutPlanView';
import { EmptyWorkoutPlan } from './WorkoutCalendarView';
import { SceneRouteButton } from './RunSceneContentView';
import routeStyles from './DailyRouteRecommendationsView.module.css';
import styles from './AiWorkoutView.module.css';

interface RouteCard {
  entry: SceneContent;
  route: JourneyRoute;
  modeId?: RunSceneMode['id'];
}

const recommendations = [
  ['想在海边慢跑 25 分钟', '去森林里轻松跑 28 分钟', '想逛京都的街巷'],
  ['下班后去哪儿能边跑边看夜景？', '想在巴黎跑步', '坐久了，想散步 20 分钟'],
  ['沿着悉尼海岸慢跑', '推荐一条适合爬坡训练的路线', '想在公园绿道跑 5.4 公里'],
  ['去新加坡看看城市夜景', '去看看金字塔', '周末在家跑步，想看看河边的风景'],
];

// Match each group once, on first display.
const recommendationCache = new Map<number, RouteCard[]>();
function getRecommendations(batch: number) {
  const index = batch % recommendations.length;
  const cached = recommendationCache.get(index);
  if (cached) return cached;
  const cards = recommendations[index].flatMap(request => {
    const { entries: [entry], modeId } = matchWorkout(request, 1);
    const route = entry && getSceneContentRoute(entry);
    return route ? [{ entry, route, modeId }] : [];
  });
  recommendationCache.set(index, cards);
  return cards;
}

export function warmWorkoutSuggestions() {
  warmSceneRouteImages(getRecommendations(0).map(card => card.entry));
}

const planExamples = [
  [
    [MoonStar, '下班后慢跑', '晚上 7 点到家，每周跑三次，每次 20 分钟'],
    [Footprints, '假期散步', '休假一周，每天走 15 分钟'],
    [Flame, '减重起步', '想减重 10 斤，帮我安排运动计划'],
    [Sun, '规律晨跑', '每周一、三、五早上 7 点慢跑半小时'],
  ], [
    [Timer, '午间快走', '午休只有 20 分钟，每周想走三次'],
    [Sun, '晨跑一周', '帮我安排一周的晨跑，每次 15 分钟'],
    [MoonStar, '晚间散步', '下周开始，每天晚上 8 点散步'],
    [CalendarDays, '慢跑一个月', '想坚持慢跑一个月，每周两次'],
  ],
] as const;
const routeShortcuts = [
  { icon: Waves, label: '海边', text: '想沿着海边慢跑' },
  { icon: Trees, label: '森林', text: '想去森林里散步' },
  { icon: Building2, label: '城市', text: '想跑一条能看到城市天际线的路线' },
  { icon: MoonStar, label: '夜跑', text: '推荐一条适合夜跑的路线' },
];

export interface AiWorkoutSession {
  query: string;
  trainingDate?: string;
  mode?: 'plan' | 'route';
  drafts?: { plan: string; route: string };
  calendar?: { open: boolean; position?: PlanPosition };
  planPosition?: PlanPosition;
  result?: ReturnType<typeof matchWorkout> & { request: string };
  plan?: WorkoutPlan;
  weekIndex?: number;
  scrollTop?: number;
  selectedRoute?: { source: 'results' | 'recommendations'; index: number; modeId?: RunSceneMode['id'] };
  batch?: number;
}

interface Props {
  session: AiWorkoutSession;
  reduceMotion: boolean;
  saved?: WorkoutPlan;
  onSavedChange: (plan?: WorkoutPlan) => void;
  onBack: () => void;
  onRouteClick: (entry: SceneContent, route: JourneyRoute, session: AiWorkoutSession) => void;
}

const planStages = ['正在理解你的需求', '正在安排训练日程', '正在匹配训练路线'];
const routeStages = ['正在理解你的需求', '正在筛选运动路线'];
const stageMs = 760;
const trail = 'M12 69 C53 69 49 31 91 31 S132 64 171 64 S224 18 263 18 S303 39 336 39';

function AnswerProgress({ stages }: { stages: string[] }) {
  const id = useId();
  const [stage, setStage] = useState(0);
  const answerMs = stages.length * stageMs;
  useEffect(() => {
    const timers = stages.slice(1).map((_, i) => window.setTimeout(() => setStage(i + 1), (i + 1) * stageMs));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [stages]);
  const message = stages[stage];
  return (
    <div className={styles.progress} role="status" aria-atomic="true">
      <div className={styles.thinking}>
        <Sparkles size={21} aria-hidden="true" />
        <span key={message}>{message}</span>
        <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
      </div>
      <svg viewBox="0 0 348 92" className={styles.trail} aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
            <stop stopColor="#426bfa" /><stop offset="1" stopColor="#17b9b0" />
          </linearGradient>
        </defs>
        <g fill="none" strokeLinecap="round">
          {Array.from({ length: 6 }, (_, i) => (
            <path key={i} d={trail} transform={`translate(0 ${6 + 5 * i})`} stroke={`url(#${id})`} opacity={.13 - .022 * i} />
          ))}
          <path d={trail} stroke="#e4eefb" strokeWidth="3" />
          <path d={trail} stroke={`url(#${id})`} strokeWidth="3" pathLength="1" strokeDasharray="1">
            <animate attributeName="stroke-dashoffset" from="1" to="0" dur={answerMs + 'ms'} fill="freeze" />
          </path>
        </g>
        <circle cx="12" cy="69" r="4" fill="#426bfa" />
        <circle cx="336" cy="39" r="4" fill="white" stroke="#17b9b0" strokeWidth="2" />
        <g fill="#177cee">
          <animateMotion path={trail} dur={answerMs + 'ms'} fill="freeze" />
          <circle r="11" opacity=".13" />
          <circle r="5" stroke="white" strokeWidth="2" />
        </g>
      </svg>
    </div>
  );
}

function RouteGrid({ cards, label, gridRef, onSelect }: {
  cards: RouteCard[];
  label: string;
  gridRef?: Ref<HTMLUListElement>;
  onSelect: (card: RouteCard, index: number) => void;
}) {
  return (
    <ul className={routeStyles.sceneGrid + ' ' + styles.matches} ref={gridRef} role="list" aria-label={label}>
      {cards.map((card, index) => (
        <li key={card.entry.image}>
          <SceneRouteButton entry={card.entry} route={card.route} priority={index < 3} onClick={() => onSelect(card, index)} />
          {cards.length === 1 ? (
            <div className={styles.routeSummary}>
              <strong>{card.route.distanceKm} 公里 · 约 {card.route.durationMinutes} 分钟</strong>
              <p>{card.route.description}</p>
            </div>
          ) : <span className={styles.routeInfo}>{card.route.distanceKm} km · {card.route.durationMinutes} 分钟</span>}
        </li>
      ))}
    </ul>
  );
}

export default function AiWorkoutView({ session, saved, reduceMotion, onSavedChange, onBack, onRouteClick }: Props) {
  const [query, setQuery] = useState(session.query);
  const [batch, setBatch] = useState(session.batch ?? 0);
  const [result, setResult] = useState(session.result);
  const [calendar, setCalendar] = useState(session.calendar);
  const [proposal, setProposal] = useState<WorkoutPlan>();
  const [plan, setPlan] = useState(session.calendar?.open ? undefined : session.plan);
  const [manualMode, setManualMode] = useState(session.mode);
  const [notice, setNotice] = useState('');
  const drafts = useRef(session.drafts ?? { plan: '', route: '' });
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{ request: string; planning: boolean }>();
  const planning = pending?.planning ?? (manualMode ? manualMode === 'plan' : wantsWorkoutPlan(query));
  const page = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const suggestions = useRef<HTMLUListElement>(null);
  const cards = result?.entries.flatMap(entry => {
    const route = getSceneContentRoute(entry);
    return route ? [{ entry, route, modeId: result.modeId }] : [];
  }) ?? [];
  const matched = cards.length > 0;
  const batchCount = planning ? planExamples.length : recommendations.length;
  // A saved plan is the default answer, not a draft to copy into the composer.
  const activeRequest = pending?.request ?? proposal?.query ?? result?.request;
  const preview = proposal ?? (planning && !activeRequest ? saved : undefined);
  const question = activeRequest ?? preview?.query;
  const stages = planning ? planStages : routeStages;

  useEffect(() => {
    if (!pending) return;
    const { request } = pending;
    const timer = window.setTimeout(() => {
      setPending(undefined);
      if (pending.planning) {
        const next = createWorkoutPlan(request);
        if ('error' in next) {
          setError(next.error);
        } else {
          setManualMode('plan');
          setQuery('');
          setProposal(next);
        }
      } else {
        setQuery('');
        const match = matchWorkout(request);
        setResult({ ...match, request });
        if (match.entries.length <= 3) {
          setBatch(index => getRecommendations(index).some(card =>
            match.entries.some(entry => entry.image === card.entry.image))
            ? (index + 1) % recommendations.length : index);
        }
      }
    }, reduceMotion ? 0 : stages.length * stageMs);
    return () => window.clearTimeout(timer);
  }, [pending, reduceMotion, stages]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useLayoutEffect(() => {
    if (plan || calendar?.open) return;
    if (scroll.current) scroll.current.scrollTop = session.plan ? 0 : session.scrollTop ?? 0;
    const selection = session.selectedRoute;
    const list = selection?.source === 'recommendations' ? suggestions : grid;
    const selected = selection && list.current?.querySelectorAll('button')[selection.index];
    (selected ?? heading.current)?.focus({ preventScroll: true });
  }, [session, plan, calendar?.open]);

  // Keep the original layout while a keyboard resizes the webview or pans iOS.
  useLayoutEffect(() => {
    const root = page.current;
    // Measure the stationary viewport, never the sheet translating in from below.
    const host = root?.closest<HTMLElement>('.home-ai-viewport') ?? root?.parentElement;
    const field = input.current;
    const list = scroll.current;
    const viewport = window.visualViewport;
    if (!root || !host || !field || !list || !viewport) return;
    let frame = 0;
    let releaseTimer = 0;
    let lockedWidth = 0;
    const release = () => {
      lockedWidth = 0;
      root.style.removeProperty('--layout-height');
      root.style.removeProperty('--reading-height');
    };
    const sync = () => {
      if (lockedWidth && lockedWidth !== host.clientWidth) {
        release();
        root.style.removeProperty('--reading-offset');
      }
      const bounds = host.getBoundingClientRect();
      const height = root.clientHeight;
      // Preserve deliberate pinch zoom. When typing, intersect both viewports
      // so a resized host and the on-screen keyboard aren't deducted twice.
      const pinchOnly = Math.abs(viewport.scale - 1) > .01 && viewport.height * viewport.scale >= height - 1;
      const start = viewport.offsetTop - bounds.top;
      const end = pinchOnly ? bounds.height : Math.min(bounds.height, start + viewport.height);
      const top = pinchOnly ? 0 : Math.max(0, Math.min(start, bounds.height - viewport.height));
      root.style.setProperty('--visible-top', Math.round(top) + 'px');
      root.style.setProperty('--covered-bottom', Math.max(0, Math.round(height - end)) + 'px');
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); });
    };
    const resetReadingOffset = () => {
      if (list.scrollTop <= 0) root.style.removeProperty('--reading-offset');
    };
    const focus = () => {
      window.clearTimeout(releaseTimer);
      if (!lockedWidth) {
        lockedWidth = host.clientWidth;
        root.style.setProperty('--layout-height', host.clientHeight + 'px');
        root.style.setProperty('--reading-height', list.clientHeight + 'px');
        // Hiding the shortcut row can otherwise clamp scrollTop near the end of the results.
        root.style.setProperty('--reading-offset', Math.max(0, list.scrollTop) + 'px');
      }
      sync();
    };
    const blur = () => {
      // Blur can precede the keyboard's closing animation.
      releaseTimer = window.setTimeout(() => { release(); sync(); }, 400);
    };
    const resize = new ResizeObserver(sync);
    resize.observe(host);
    list.addEventListener('scroll', resetReadingOffset);
    field.addEventListener('focus', focus);
    field.addEventListener('blur', blur);
    if (field === document.activeElement) focus();
    else sync();
    const targets = [viewport, window];
    for (const target of targets) {
      target.addEventListener('resize', schedule);
      target.addEventListener('scroll', schedule);
      target.addEventListener('scrollend', schedule);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(releaseTimer);
      resize.disconnect();
      list.removeEventListener('scroll', resetReadingOffset);
      root.style.removeProperty('--reading-offset');
      field.removeEventListener('focus', focus);
      field.removeEventListener('blur', blur);
      for (const target of targets) {
        target.removeEventListener('resize', schedule);
        target.removeEventListener('scroll', schedule);
        target.removeEventListener('scrollend', schedule);
      }
      release();
      root.style.removeProperty('--visible-top');
      root.style.removeProperty('--covered-bottom');
    };
  }, [plan, calendar?.open]);

  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = field.scrollHeight + 'px';
    if (field.selectionStart === field.value.length) field.scrollTop = field.scrollHeight;
  }, [query, plan, calendar?.open, pending]);

  function editPlan(value: WorkoutPlan) {
    if (!planning) drafts.current.route = query || result?.request || '';
    setPlan(undefined);
    setProposal(undefined);
    setQuery(value.query);
    setManualMode('plan');
    setError('');
    setResult(undefined);
  }

  function changeMode(mode: 'plan' | 'route') {
    if (planning === (mode === 'plan')) return;
    setPending(undefined);
    drafts.current[planning ? 'plan' : 'route'] = query || activeRequest || '';
    setQuery(drafts.current[mode] || (mode === 'plan' ? result?.request : '') || '');
    setManualMode(mode);
    setBatch(0);
    setError('');
    setProposal(undefined);
    setResult(undefined);
    scroll.current?.scrollTo(0, 0);
  }

  function edit(text: string) {
    setPending(undefined);
    setQuery(text);
    setError('');
    input.current?.focus({ preventScroll: true });
  }

  function openMyPlan() {
    setPending(undefined);
    setCalendar({ open: true });
  }

  function openRoute({ entry, route, modeId }: RouteCard, index: number, source: 'results' | 'recommendations') {
    onRouteClick(entry, route, {
      query, result, mode: manualMode, drafts: drafts.current, batch, calendar,
      scrollTop: scroll.current?.scrollTop, selectedRoute: { source, index, modeId },
    });
  }

  function submit(text: string) {
    const request = text.trim();
    if (!request || pending) return;
    input.current?.blur();
    scroll.current?.scrollTo(0, 0);
    setQuery(request);
    setError('');
    setProposal(undefined);
    setResult(undefined);
    setPending({ request, planning });
  }

  function returnToCalendar() {
    setPlan(undefined);
    setCalendar({ ...calendar, open: true });
  }

  const closeCalendar = () => setCalendar(undefined);
  const activePlan = calendar?.open ? saved : plan;
  if (calendar?.open && !saved) return (
    <EmptyWorkoutPlan notice={notice} backLabel="返回 AI 运动" onBack={closeCalendar}
      onCreate={() => {
        setCalendar({ open: false });
        changeMode('plan');
      }} />
  );

  if (activePlan) return (
    <WorkoutPlanView plan={activePlan} saved={saved}
      initialPosition={calendar?.open ? calendar.position : session.plan === activePlan ? session.planPosition : undefined}
      backLabel="返回 AI 运动"
      onSavedChange={(value, position) => {
        onSavedChange(value);
        setNotice(value ? '' : '已移除计划');
        setProposal(undefined);
        setPlan(undefined);
        setCalendar({ open: true, position: value ? position : undefined });
      }}
      onEdit={() => editPlan(activePlan)}
      onBack={calendar?.open ? closeCalendar : () => {
        setProposal(activePlan);
        setPlan(undefined);
      }}
      onRouteClick={(entry, route, weekIndex, position) =>
        onRouteClick(entry, route, { query, result, plan: activePlan, mode: manualMode, drafts: drafts.current, weekIndex, batch,
          trainingDate: position.date, planPosition: position, calendar: calendar?.open ? { open: true, position } : calendar })} />
  );

  const goBack = pending ? () => setPending(undefined) : result || proposal ? () => {
    setProposal(undefined);
    setResult(undefined);
    scroll.current?.scrollTo(0, 0);
  } : calendar ? returnToCalendar : onBack;
  const submitLabel = planning ? '生成运动计划' : matched ? '重新匹配' : '匹配运动路线';
  const greeting = planning ? '想怎么安排运动？' : '今天想怎么运动？';
  const optionsTitle = result ? '试试其他路线' : planning ? '计划示例' : '灵感推荐';
  const backLabel = activeRequest ? '返回 AI 运动' : calendar ? '返回运动计划' : '返回首页';
  const BackIcon = goBack === onBack ? ChevronDown : ChevronLeft;
  return (
    <main ref={page} className={styles.page}
      aria-labelledby="ai-workout-title" data-answered={!!question || undefined} data-reduced={reduceMotion || undefined}
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) goBack(); }}>
      <header className={styles.header}>
        <button type="button" onClick={goBack} aria-label={backLabel}>
          <BackIcon size={24} aria-hidden="true" />
        </button>
        <h1 ref={heading} id="ai-workout-title" tabIndex={-1}>AI 运动</h1>
        <button type="button" aria-label="我的计划" title="我的计划" data-saved={!!saved || undefined} onClick={openMyPlan}>
          <CalendarDays size={21} aria-hidden="true" />
        </button>
      </header>

      <div ref={scroll} className={styles.scroll}>
        <div className={styles.content}>
          <div className={styles.welcome}>
            {!question && <div className={styles.intro} key={greeting}>
              <h2>{greeting}</h2>
              <p>{planning ? '告诉我目标和空闲时间，安排每周的跑步或步行。' : '说说想去的地方和运动时长，帮你找条路线。'}</p>
            </div>}
            <div className={styles.mode} role="group" aria-label="运动需求类型">
              <button type="button" aria-pressed={!planning} onClick={() => changeMode('route')}><Route size={17} />匹配路线</button>
              <button type="button" aria-pressed={planning} onClick={() => changeMode('plan')}><CalendarDays size={17} />运动计划</button>
            </div>
          </div>
          {question && (
            <div className={styles.answer} key={question}>
              <button type="button" className={styles.question} aria-label={'编辑需求 ' + question}
                onClick={() => edit(question)}>
                {question}<Pencil size={14} aria-hidden="true" />
              </button>
              {pending && !reduceMotion && <AnswerProgress stages={stages} />}
              {preview && <div className={styles.proposal}>
                <div className={styles.thinking} role="status">
                  <Sparkles size={21} aria-hidden="true" />
                  {proposal ? '运动计划已生成' : '运动计划进行中'}
                </div>
                <WorkoutPlanPreview plan={preview} onOpen={proposal ? () => setPlan(proposal) : openMyPlan} />
              </div>}
              {result && <div role="status">
                {matched ? <div className={styles.matchHeading}>
                  <h2>为你匹配</h2><span>{cards.length} 条路线</span>
                </div> : <p>暂时没有匹配的路线，换个地点或运动目标试试。</p>}
              </div>}
              {result && matched && (
                <RouteGrid cards={cards} gridRef={grid} label="匹配路线"
                  onSelect={(card, index) => openRoute(card, index, 'results')} />
              )}
            </div>
          )}
          {!pending && !preview && cards.length <= 3 && (
            <section className={styles.options} aria-label="示例需求">
              <div className={styles.optionHeading}>
                <h2>{optionsTitle}</h2>
                <button type="button" onClick={() => setBatch((batch + 1) % batchCount)}>
                  <RefreshCw key={batch} size={14} aria-hidden="true" />换一组
                </button>
              </div>
              {planning ? (
                <div className={styles.templates} key={batch}>
                  {planExamples[batch % planExamples.length].map(([Icon, title, request]) => (
                    <button key={title} type="button" aria-label={request} onClick={() => submit(request)}>
                      <span className={styles.symbol}><Icon size={22} /></span>
                      <span><strong>{title}</strong><small>{request}</small></span>
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ) : (
                <RouteGrid cards={getRecommendations(batch)} gridRef={suggestions} label={optionsTitle}
                  onSelect={(card, index) => openRoute(card, index, 'recommendations')} />
              )}
            </section>
          )}
        </div>
      </div>

      <footer className={styles.footer}>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {!planning && !query && <div className={styles.shortcuts} role="group" aria-label="快速填写运动需求">
          {routeShortcuts.map(({ icon: Icon, label, text }) => (
            <button type="button" key={label} aria-description={'填入「' + text + '」'} onClick={() => edit(text)}>
              <Icon size={18} aria-hidden="true" />{label}
            </button>
          ))}
        </div>}
        <form className={styles.composer} onSubmit={event => { event.preventDefault(); submit(query); }}>
          <Sparkles size={22} aria-hidden="true" />
          <textarea ref={input} aria-label="运动需求" placeholder={pending ? '正在回答…' : planning ? '说说目标和空闲时间…' : '想跑多久，喜欢什么风景？'} rows={1}
            readOnly={!!pending} value={pending ? '' : query} maxLength={160} enterKeyHint="send" onChange={event => {
              setQuery(event.target.value);
              setError('');
              if (!manualMode && wantsWorkoutPlan(event.target.value)) setResult(undefined);
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                submit(query);
              }
            }} />
          {query && !pending && <button type="button" className={styles.clear} aria-label="清空需求" onClick={() => edit('')}>
            <CircleX size={18} aria-hidden="true" />
          </button>}
          {pending ? <button key="stop" type="button" className={styles.submit} aria-label="停止生成" title="停止生成" onClick={() => setPending(undefined)}>
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </button> : <button key="submit" type="submit" className={styles.submit} disabled={!query.trim()} aria-label={submitLabel} title={submitLabel}>
            <ArrowUp size={21} aria-hidden="true" />
          </button>}
        </form>
      </footer>
    </main>
  );
}
