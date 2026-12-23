import StickyHeroNav from './StickyHeroNav';
import { useId, useRef, useState } from 'react';
import { Play, ChevronLeft, MessageCircle, MapPin, AlignLeft, X, Lock, UserRound, Timer, Navigation } from 'lucide-react';
import { getRouteData } from '../data/cities';
import { resolveRecommendationCover } from '../lib/localImages';
import type { RunSpeed, WorkoutTarget } from '../journey/runSpeed';
import CityImage from './CityImage';
import RouteRunners from './RouteRunners';
import RunSpeedPicker from './RunSpeedPicker';
import Modal from './journey/Modal';
import type { CityRouteListItem } from './CityRoutesView';
import styles from './RouteDetailView.module.css';

interface RouteDetailViewProps {
  cityId: string;
  routeIndex: number;
  image: string;
  previewImage?: string;
  routeOverride?: CityRouteListItem;
  exampleRoute?: boolean;
  collectionIntent?: 'review' | 'collect';
  unselectedCityName?: string;
  currentJourney?: { name: string; image: string; completed: number; total: number };
  onContinueJourney?: () => void;
  onBack: () => void;
  chooseSpeed?: boolean;
  smartSpeedDescription?: string;
  workoutTarget?: WorkoutTarget;
  onStart: (speed?: RunSpeed) => void;
}

interface RouteComment {
  text: string;
  createdAt: string;
}

function renderCommentEntry(comment: RouteComment, index: number) {
  return (
    <article key={index} className={styles.reviewEntry}>
      <div className={styles.reviewAuthor}>
        <span className={styles.reviewAvatar}><UserRound size={20} aria-hidden="true" /></span>
        <div><strong>我</strong><time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString('zh-CN', { hour12: false })}</time></div>
      </div>
      <p>{comment.text}</p>
    </article>
  );
}

export default function RouteDetailView({ cityId, routeIndex, image, previewImage, routeOverride, exampleRoute = false, collectionIntent, unselectedCityName, currentJourney, onContinueJourney, onBack, chooseSpeed = false, smartSpeedDescription, workoutTarget, onStart }: RouteDetailViewProps) {
  const activity = workoutTarget?.activity === 'walk' ? '步行' : '跑步';
  const routeData = routeOverride ?? getRouteData(cityId, routeIndex);
  const isLocked = routeOverride?.isUnlocked === false && !routeOverride?.isCompleted;
  const gradientId = useId();
  const commentTitleId = useId();
  const commentInputId = useId();
  const cityUnlockTitleId = useId();
  const [showComments, setShowComments] = useState(false);
  const [showCityUnlock, setShowCityUnlock] = useState(false);
  const [showSpeedPicker, setShowSpeedPicker] = useState(false);
  const startActionRef = useRef<HTMLButtonElement>(null);
  const cityUnlockOpen = showCityUnlock && !!unselectedCityName;
  const dialogOpen = showComments || cityUnlockOpen || showSpeedPicker;
  const journeyComplete = !!currentJourney && currentJourney.total > 0 && currentJourney.completed >= currentJourney.total;
  const selectDestination = journeyComplete && unselectedCityName ? onContinueJourney : undefined;
  const journeyRemaining = currentJourney ? Math.max(0, currentJourney.total - currentJourney.completed) : 0;
  const closeCityUnlock = () => {
    setShowCityUnlock(false);
    window.requestAnimationFrame(() => startActionRef.current?.focus({ preventScroll:true }));
  };
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, RouteComment[]>>({});
  const routeKey = cityId + ':' + routeIndex;
  const draft = drafts[routeKey] ?? '';
  const routeComments = comments[routeKey] ?? [];
  const landmarks = routeData.spots.split(/\s*[—→]\s*/).filter(Boolean);
  const stats = [
    { value: routeData.distance, label: workoutTarget ? '全程里程' : '预计里程', unit: 'km' },
    { value: currentJourney ? routeData.duration.replace(/:00$/, '') : routeData.duration, label: workoutTarget ? '全程用时' : '预计时长', unit: 'min' },
    { value: routeData.calories, label: workoutTarget ? '全程消耗' : '预计消耗', unit: 'kcal' },
    { value: routeData.rating, label: '路线评分', unit: exampleRoute ? undefined : '分' },
  ];

  return (
    <div className={styles.page} data-journey={!!currentJourney || undefined}>
      <main className={styles.scrollArea} inert={dialogOpen || undefined}>
        <StickyHeroNav transparent>
          <button type="button" onClick={onBack} className={styles.back} aria-label="返回">
            <ChevronLeft size={22} />
          </button>
        </StickyHeroNav>
        <header className={styles.hero}>
          <CityImage src={routeOverride?.coverImage || image} optimizedSrc={resolveRecommendationCover(routeOverride?.coverImage, 'feature')}
            previewSrc={previewImage ?? resolveRecommendationCover(routeOverride?.coverImage, 'list')}
            alt="" fallbackLabel={routeData.title} className={styles.heroImage} loading="eager" fetchPriority="high" />
          <div className={styles.heroShade} />
          <div className={styles.heroContent}>
            {workoutTarget && (
              <p className={styles.workoutTarget}>
                <Timer size={15} aria-hidden="true" />本次{activity} {workoutTarget.minutes} 分钟
              </p>
            )}
            <h1>{routeData.title}</h1>
            <RouteRunners count={routeOverride?.runnerCount} avatars={routeOverride?.runnerAvatars} />
          </div>
        </header>

        <div className={styles.content}>
          <section className={styles.summary} aria-label="路线数据">
            <dl className={styles.stats}>
              {stats.map((stat, index) => (
                <div key={stat.label} className={index === 3 ? styles.rating : undefined}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}{stat.unit && <span>{stat.unit}</span>}</dd>
                </div>
              ))}
            </dl>
            {/* Preserve the original illustrative curve; it is not measured elevation data. */}
            {!currentJourney && <div className={styles.chart} aria-hidden="true">
              <svg viewBox="0 0 400 100" preserveAspectRatio="none">
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#74d8b6" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#74d8b6" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M 0 80 Q 50 20 100 50 T 200 40 T 300 60 T 400 10 L 400 100 L 0 100 Z" fill={'url(#' + gradientId + ')'} />
                <path d="M 0 80 Q 50 20 100 50 T 200 40 T 300 60 T 400 10" fill="none" stroke="#74d8b6" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>}
          </section>

          <section className={styles.section} aria-labelledby="route-spots-title">
            <h2 id="route-spots-title"><MapPin size={18} aria-hidden="true" />路线景点</h2>
            <p className={styles.spots}>{landmarks.join(' → ')}</p>
          </section>
          <section className={styles.section} aria-labelledby="route-intro-title">
            <h2 id="route-intro-title"><AlignLeft size={18} aria-hidden="true" />路线简介</h2>
            <p>{routeData.intro}</p>
          </section>
          <section className={styles.section} aria-labelledby="route-reviews-title">
            <div className={styles.reviewsHeading}>
              <h2 id="route-reviews-title"><MessageCircle size={18} aria-hidden="true" />路线评论<span className={styles.reviewCount}>{routeComments.length}</span></h2>
            </div>
            {routeComments.length ? (
              <div>
                {routeComments.map(renderCommentEntry)}
                <p className={styles.reviewsEnd}>没有更多了</p>
              </div>
            ) : <div className={styles.reviewsEmpty}><MessageCircle size={26} aria-hidden="true" /><p>暂无评论，分享你的路线感受吧</p></div>}
          </section>
        </div>
      </main>

      <footer className={styles.actions} inert={dialogOpen || undefined}>
        <button type="button" className={styles.commentButton} onClick={() => setShowComments(true)} aria-haspopup="dialog">
          <MessageCircle size={21} aria-hidden="true" /><span>评论</span>
        </button>
        <button ref={startActionRef} type="button" disabled={isLocked && !unselectedCityName} data-unselected-city={!!unselectedCityName}
          aria-haspopup={!selectDestination && (unselectedCityName || chooseSpeed) ? 'dialog' : undefined}
          onClick={() => {
            if (selectDestination) selectDestination();
            else if (unselectedCityName) setShowCityUnlock(true);
            else if (!isLocked && chooseSpeed) setShowSpeedPicker(true);
            else if (!isLocked) onStart();
          }}
          className={styles.startButton}>
          {selectDestination ? <><Navigation size={18} aria-hidden="true" />选择下一站</> : unselectedCityName || isLocked
            ? <><Lock size={18} aria-hidden="true" />{unselectedCityName ? '查看解锁条件' : '完成前序路线后解锁'}</>
            : <><Play size={18} fill="currentColor" aria-hidden="true" />{collectionIntent === 'collect' ? '开始收集' : collectionIntent === 'review' ? '再跑一次' : `开始${activity}`}</>}
        </button>
      </footer>

      {showSpeedPicker && <RunSpeedPicker walking={workoutTarget?.activity === 'walk'} smartSpeedDescription={smartSpeedDescription} onClose={() => {
        setShowSpeedPicker(false);
        window.requestAnimationFrame(() => startActionRef.current?.focus({ preventScroll: true }));
      }} onConfirm={speed => {
        setShowSpeedPicker(false);
        onStart(speed);
      }} />}

      {cityUnlockOpen && <div className={styles.modalLayer}>
        <Modal labelId={cityUnlockTitleId} onClose={closeCityUnlock} className={styles.cityUnlockSheet} backdropClassName={styles.cityUnlockBackdrop}>
          <div className={styles.cityUnlockCard}>
            <div className={styles.cityUnlockHeader}>
              <h2 id={cityUnlockTitleId}>
                {journeyComplete ? '当前城市已完成' : `如何解锁${unselectedCityName}？`}
              </h2>
              <button type="button" className={styles.cityUnlockClose} onClick={closeCityUnlock} aria-label="关闭提示"><X size={19} aria-hidden="true" /></button>
            </div>
            <p>{journeyComplete
              ? `现在可以选择${unselectedCityName}作为下一站。`
              : `完成${currentJourney?.name ?? '当前城市'}的全部路线后，即可选择${unselectedCityName}作为下一站。`}</p>
            {currentJourney && <section className={styles.currentJourney} aria-label="当前城市进度">
              <CityImage src={currentJourney.image} alt="" className={styles.currentJourneyImage} loading="eager" />
              <div className={styles.currentJourneyInfo}>
                <div><strong>{currentJourney.name}</strong><span>{Math.min(currentJourney.completed, currentJourney.total)}<small>/{currentJourney.total}</small></span></div>
                <div className={styles.currentJourneyProgress} role="progressbar" aria-label={`${currentJourney.name}路线完成进度`} aria-valuemin={0} aria-valuemax={currentJourney.total} aria-valuenow={Math.min(currentJourney.completed, currentJourney.total)}><i style={{ width:`${currentJourney.total ? Math.min(100, currentJourney.completed / currentJourney.total * 100) : 0}%` }} /></div>
                <small>{journeyComplete ? '全部路线已完成' : `还剩 ${journeyRemaining} 条路线`}</small>
              </div>
            </section>}
            {onContinueJourney && <button className={styles.cityUnlockContinue} type="button" onClick={() => { setShowCityUnlock(false); onContinueJourney(); }}>{journeyComplete ? '选择下一站' : `继续探索${currentJourney?.name ?? '当前城市'}`}</button>}
            <button className={styles.cityUnlockBrowse} type="button" onClick={closeCityUnlock}>{onContinueJourney ? '继续浏览' : '知道了'}</button>
          </div>
        </Modal>
      </div>}

      {showComments && (
        <div className={styles.modalLayer}>
          <Modal labelId={commentTitleId} onClose={() => setShowComments(false)} className={styles.commentSheet}>
            <div className={styles.commentHeader}>
              <h2 id={commentTitleId}>路线评论</h2>
              <button type="button" onClick={() => setShowComments(false)} aria-label="关闭评论"><X size={20} /></button>
            </div>
            <p className={styles.commentRoute}>{routeData.title}</p>
            <div className={styles.commentList} aria-live="polite">
              {routeComments.length ? routeComments.map(renderCommentEntry) : <div className={styles.empty}><MessageCircle size={28} aria-hidden="true" /><p>暂无评论，分享你的路线感受吧</p></div>}
            </div>
            <form onSubmit={event => {
              event.preventDefault();
              const text = draft.trim();
              if (!text) return;
              const comment = { text, createdAt: new Date().toISOString() };
              setComments(previous => ({ ...previous, [routeKey]: [...(previous[routeKey] ?? []), comment] }));
              setDrafts(previous => ({ ...previous, [routeKey]: '' }));
            }}>
              <label htmlFor={commentInputId}>写评论</label>
              <textarea id={commentInputId} tabIndex={0} value={draft} onChange={event => setDrafts(previous => ({ ...previous, [routeKey]: event.target.value }))} maxLength={500} rows={3} placeholder="这条路线给你留下了什么印象？" />
              <div className={styles.commentSubmit}><span>{draft.length}/500 · 仅本次预览可见</span><button type="submit" disabled={!draft.trim()}>发布（演示）</button></div>
            </form>
          </Modal>
        </div>
      )}
    </div>
  );
}
