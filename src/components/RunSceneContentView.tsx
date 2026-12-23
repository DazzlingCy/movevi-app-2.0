import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { ChevronDown, RefreshCw, Route, UsersRound } from 'lucide-react';
import { getDemoRouteRunnerCount, getRouteRunners } from '../data/routeRunners';
import { runSceneCover, runSceneFilm, type RunSceneArtwork } from '../journey/runSceneArtwork';
import { warmSceneImage, warmSceneRouteImages } from '../journey/runSceneMedia';
import { markImageReady } from '../journey/imageLoading';
import { imagePlaceholderStyle, useImagePlaceholder } from '../journey/useImagePlaceholder';
import { getNextRunScenePreviewEntries, RUN_SCENE_SIDEBAR_TAGS } from '../journey/runSceneTags';
import { getSceneContentRoute, runSceneImage, type RunSceneMode, type SceneContent } from '../journey/runScenes';
import type { JourneyRoute } from '../journey/types';
import styles from './DailyRouteRecommendationsView.module.css';

interface Props {
  scene: RunSceneMode;
  reduceMotion: boolean;
  scenePickerOpen: boolean;
  covered: boolean;
  showRefreshGuide: boolean;
  homeControls: ReactNode;
  scrollTop: number;
  onScrollTopChange: (scrollTop: number) => void;
  onOpenRunScenes: () => void;
  onRefreshRoutes: (scene: RunSceneMode, entries: RunSceneMode['entries']) => void;
  onRouteClick: (entry: SceneContent, route: JourneyRoute) => void;
}

interface SceneRouteCard {
  entry: SceneContent;
  route: JourneyRoute;
  runnerLabel?: string;
}

interface RefreshResult {
  previousCards: readonly SceneRouteCard[];
  newCovers: ReadonlySet<string>;
}

const refreshDistance = 64;
const drawerSwipeDistance = 64;
const drawerSwipeAspect = 1.4;
const refreshOffset = 48;
const maxPullOffset = 72;

function SceneFilm({ mode, paused, reduceMotion }: { mode: RunSceneArtwork; paused: boolean; reduceMotion: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [activated, setActivated] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [posterReady, setPosterReady] = useState(false);
  const showStill = reduceMotion || unavailable;
  const film = runSceneFilm(mode);
  const posterPlaceholder = useImagePlaceholder(film.poster, !posterReady);

  useEffect(() => {
    if (showStill) setHasFrame(false);
    if (showStill || paused || activated) return;
    let timer: number | undefined;
    const activate = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      if (posterReady) setActivated(true);
      else timer = window.setTimeout(() => {
        if (!document.hidden) setActivated(true);
      }, 350);
    };
    activate();
    document.addEventListener('visibilitychange', activate);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', activate);
    };
  }, [activated, paused, posterReady, showStill]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activated) return;
    let cancelled = false;
    let frame: number | undefined;
    const reveal = () => {
      if (cancelled) return;
      if (typeof video.requestVideoFrameCallback === 'function') {
        if (frame === undefined) frame = video.requestVideoFrameCallback(() => {
          frame = undefined;
          if (!cancelled) setHasFrame(true);
        });
      } else {
        setHasFrame(true);
      }
    };
    const syncPlayback = () => {
      if (paused || document.hidden) {
        video.pause();
      } else {
        video.muted = true;
        void video.play().catch(error => {
          // Pausing during a mode change can interrupt an outstanding play request.
          if (!cancelled && error.name !== 'AbortError' && video.isConnected) setUnavailable(true);
        });
      }
    };
    video.addEventListener('playing', reveal);
    syncPlayback();
    if (!video.paused && video.readyState >= 2) reveal();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      cancelled = true;
      if (frame !== undefined) video.cancelVideoFrameCallback?.(frame);
      video.removeEventListener('playing', reveal);
      document.removeEventListener('visibilitychange', syncPlayback);
      video.pause();
    };
  }, [activated, paused, showStill]);

  return (
    <div className={styles.scenePhoto} data-mode={mode} aria-hidden="true">
      {!showStill && activated && <video ref={videoRef} src={film.src} poster={film.poster}
        muted loop playsInline preload={paused ? 'none' : 'auto'} disablePictureInPicture
        onError={() => setUnavailable(true)} />}
      <img className={styles.scenePoster} src={film.poster} alt="" draggable={false} loading="eager"
        style={imagePlaceholderStyle(posterPlaceholder)}
        fetchPriority="high" decoding="async" hidden={!showStill && hasFrame}
        onLoad={() => setPosterReady(true)}
        onError={event => {
          const image = event.currentTarget;
          if (image.getAttribute('src') === film.poster) image.src = runSceneCover(mode);
          else setPosterReady(true);
        }} />
    </div>
  );
}

export function SceneRouteButton({ entry, route, priority, previous, isNew, runnerLabel, onClick }: SceneRouteCard & {
  priority: boolean;
  previous?: SceneRouteCard;
  isNew?: boolean;
  onClick: () => void;
}) {
  const name = route.name.replace(/\s*·\s*/g, ' ');
  return (
    <button className={styles.sceneCard} type="button" aria-label={runnerLabel ? `${name}，${route.distanceKm} 公里，${route.durationMinutes} 分钟，${runnerLabel}` : name}
      aria-description={isNew ? '本次刷新换入的路线' : undefined} onClick={() => {
        void warmSceneImage(runSceneImage(entry), 'high');
        onClick();
      }}>
      <span className={styles.sceneCardFaces}>
        {previous && <SceneRouteCover {...previous} previous />}
        <SceneRouteCover entry={entry} route={route} priority={priority} isNew={isNew} runnerLabel={runnerLabel} />
      </span>
    </button>
  );
}

function SceneRouteCover({ entry, route, priority = false, previous = false, isNew = false, runnerLabel }: SceneRouteCard & {
  priority?: boolean; previous?: boolean; isNew?: boolean;
}) {
  const name = route.name.split('·')[0].trim();
  const src = runSceneImage(entry, 'card');
  const [failedSrc, setFailedSrc] = useState<string>();
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const placeholder = useImagePlaceholder(src, loadedSrc !== src && failedSrc !== src);
  useEffect(() => {
    if (!failedSrc) return;
    const retry = () => setFailedSrc(undefined);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failedSrc]);

  return (
    <span className={styles.sceneCover} data-previous={previous || undefined} aria-hidden={previous || undefined}>
      <Route className={styles.coverPlaceholder} size={28} aria-hidden="true" />
      {failedSrc !== src && (
        <img className={styles.image} src={src} alt="" decoding="async" draggable={false}
          style={imagePlaceholderStyle(placeholder)}
          onLoad={() => { markImageReady(src); setLoadedSrc(src); }}
          onError={() => setFailedSrc(src)} loading={priority || previous ? 'eager' : 'lazy'} fetchPriority={priority ? 'auto' : 'low'} />
      )}
      {runnerLabel && (
        <span className={styles.sceneBadges}>
          <span className={styles.routeRunners}>{runnerLabel}</span>
          {isNew && <span className={styles.sceneNewRouteTag} aria-hidden="true">新</span>}
        </span>
      )}
      <strong className={styles.sceneRouteName} data-long={name.length >= 8 || undefined}>{name}</strong>
      {runnerLabel && (
        <span className={styles.sceneRouteMetrics}>{route.distanceKm} km · {route.durationMinutes} 分钟</span>
      )}
    </span>
  );
}

export default function RunSceneContentView({ scene, reduceMotion, scenePickerOpen, covered, showRefreshGuide, homeControls, scrollTop, onScrollTopChange, onOpenRunScenes, onRefreshRoutes, onRouteClick }: Props) {
  const scrollRegion = useRef<HTMLDivElement>(null);
  const initialScrollTop = useRef(scrollTop);
  const gesture = useRef<{ id: number; x: number; y: number; action: 'refresh' | 'drawer' | null } | null>(null);
  const blockClick = useRef(false);
  const focusAfterRefresh = useRef<number | null>(null);
  const seenImages = useRef(new Set<string>());
  const [pullDistance, setPullDistance] = useState(0);
  const [pendingEntries, setPendingEntries] = useState<RunSceneMode['entries'] | null>(null);
  const [refreshResult, setRefreshResult] = useState<RefreshResult | null>(null);
  const refreshing = pendingEntries !== null;
  const newCovers = refreshResult?.newCovers;
  const artwork = RUN_SCENE_SIDEBAR_TAGS.find(({ mode }) => mode.id === scene.id);
  const backdropStyle = { '--scene-background-hue': artwork?.hue ?? scene.backdropHue } as CSSProperties;
  const pullOffset = maxPullOffset * (1 - Math.exp(-pullDistance / maxPullOffset));
  const pullStyle = {
    '--scene-pull-offset': `${refreshing ? refreshOffset : pullOffset}px`,
    '--scene-pull-progress': Math.min(1, pullDistance / refreshDistance),
  } as CSSProperties;
  const routes = useMemo(() => scene.entries.flatMap(entry => {
    const route = getSceneContentRoute(entry);
    return route ? [{ entry, route, runnerLabel: getRouteRunners(getDemoRouteRunnerCount(route.id)).label }] : [];
  }), [scene.entries]);

  useLayoutEffect(() => {
    if (scrollRegion.current) scrollRegion.current.scrollTop = initialScrollTop.current;
  }, []);

  useLayoutEffect(() => {
    const index = focusAfterRefresh.current;
    if (index === null) return;
    scrollRegion.current?.querySelectorAll('li button')[index]?.focus({ preventScroll: true });
    focusAfterRefresh.current = null;
  }, [scene.entries]);

  useEffect(() => {
    if (!pendingEntries) return;
    const started = performance.now();
    const currentCovers = new Set(scene.entries.map(entry => entry.image));
    const newEntries = pendingEntries.filter(entry => !currentCovers.has(entry.image));
    let active = true;
    const finish = () => {
      active = false;
      for (const entry of scene.entries) seenImages.current.add(entry.image);
      onRefreshRoutes(scene, pendingEntries);
      setPendingEntries(null);
      setRefreshResult({ previousCards: routes, newCovers: new Set(newEntries.map(entry => entry.image)) });
    };
    let timer = window.setTimeout(finish, 1200);
    const firstRow = newEntries.slice(0, 3);
    const rest = newEntries.slice(3);
    const firstRowReady = warmSceneRouteImages(firstRow);
    void Promise.allSettled(warmSceneRouteImages(rest, 'low'));
    // Reveal as soon as the visible row is ready, rather than waiting for
    // every offscreen image plus an artificial loading animation.
    void Promise.allSettled(firstRowReady).then(() => {
      if (!active) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(finish, Math.max(0, 180 - (performance.now() - started)));
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [onRefreshRoutes, pendingEntries, routes, scene]);

  useEffect(() => {
    if (!refreshResult) return;
    const timer = window.setTimeout(() => setRefreshResult(null), 2400);
    return () => window.clearTimeout(timer);
  }, [refreshResult]);

  const refreshRoutes = () => {
    if (refreshing) return;
    gesture.current = null;
    setPullDistance(0);
    setRefreshResult(null);
    setPendingEntries(getNextRunScenePreviewEntries(scene.entries, seenImages.current));
  };

  const moveGesture = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (!start.action) {
      if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 8) return;
      blockClick.current = true;
      if (deltaX > Math.abs(deltaY) * drawerSwipeAspect) {
        start.action = 'drawer';
      } else if (deltaY > Math.abs(deltaX) && (scrollRegion.current?.scrollTop ?? 0) <= 1) {
        start.action = 'refresh';
        setRefreshResult(null);
      }
      if (start.action) event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (start.action === 'refresh') setPullDistance(Math.max(0, deltaY));
  };

  const finishGesture = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    gesture.current = null;
    setPullDistance(0);
    if (event.type !== 'pointerup') return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (start.action === 'drawer' && deltaX >= drawerSwipeDistance && deltaX > Math.abs(deltaY) * drawerSwipeAspect) {
      onOpenRunScenes();
    } else if (start.action === 'refresh' && deltaY >= refreshDistance) {
      refreshRoutes();
    }
  };

  return (
    <div className={styles.page + ' ' + styles.sceneHome} style={backdropStyle} role={covered ? undefined : 'main'} id={covered ? undefined : 'main-content'}>
      {homeControls}
      <div className={styles.content} style={pullStyle} inert={covered}
        data-pulling={pullDistance > 0 || undefined} data-refreshing={refreshing || undefined}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0 || refreshing) return;
          blockClick.current = false;
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, action: null };
        }}
        onPointerMove={moveGesture} onPointerUp={finishGesture} onPointerCancel={finishGesture}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) finishGesture(event); }}
        onClickCapture={event => { if (refreshing || (event.detail > 0 && blockClick.current)) event.stopPropagation(); }}>
        <span className="sr-only" role="status">{refreshing ? '正在更新路线' : refreshResult && '路线已更新'}</span>
        <div className={styles.sceneLayout}>
          <div className={styles.sceneHero} key={scene.id}>
            <div className={styles.sceneIntro}>
              <h1>{scene.label}</h1>
              {artwork && <>
                <p>{artwork.description}</p>
                <span className={styles.runnerTotal}>
                  <UsersRound aria-hidden="true" />{getRouteRunners(artwork.demoRunnerCount).label}
                </span>
              </>}
            </div>
            {artwork && <SceneFilm mode={artwork.cover} paused={scenePickerOpen || covered} reduceMotion={reduceMotion} />}
          </div>
          <div ref={scrollRegion} className={styles.sceneRoutes}
            onScroll={event => {
              const { scrollTop } = event.currentTarget;
              event.currentTarget.toggleAttribute('data-scrolled', scrollTop > 1);
              onScrollTopChange(scrollTop);
            }}>
            <div className={styles.scenePullStatus} aria-hidden="true">
              {(pullDistance > 0 || refreshing) && <>
                <RefreshCw size={15} />
                {refreshing ? '正在更新路线' : pullDistance >= refreshDistance ? '松开刷新' : '下拉刷新'}
              </>}
            </div>
            <div className={styles.sceneRouteList}>
              {routes.length > 0 ? (
                <ul className={styles.sceneGrid} role="list" aria-label="路线" aria-busy={refreshing} aria-keyshortcuts="R" aria-description="下拉或按 R 键刷新路线"
                  onKeyDown={event => {
                    if (event.key.toLowerCase() !== 'r' || event.altKey || event.ctrlKey || event.metaKey || event.repeat || refreshing) return;
                    event.preventDefault();
                    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
                    focusAfterRefresh.current = buttons.findIndex(button => button === event.target);
                    refreshRoutes();
                  }}>
                  {routes.map(({ entry, route, runnerLabel }, index) => {
                    const before = refreshResult?.previousCards[index];
                    const flipping = !!before && before.entry.image !== entry.image;
                    const isNew = newCovers?.has(entry.image);
                    const revealDelay = Math.floor(index / 3) * 96 + (index % 3) * 38;
                    return (
                      <li key={entry.image} data-flipping={flipping || undefined} data-new-route={isNew || undefined}
                        style={flipping ? { '--reveal-delay': `${revealDelay}ms` } as CSSProperties : undefined}>
                        <SceneRouteButton entry={entry} route={route} previous={flipping ? before : undefined} runnerLabel={runnerLabel}
                          priority={index < 3} isNew={isNew} onClick={() => {
                            onScrollTopChange(scrollRegion.current?.scrollTop ?? 0);
                            onRouteClick(entry, route);
                          }} />
                      </li>
                    );
                  })}
                </ul>
              ) : <p className={styles.empty}>暂无可用路线</p>}
              {routes.length > 0 && (
                <div className={styles.sceneRefreshHint} data-guide={showRefreshGuide || undefined} aria-hidden="true">
                  <span><ChevronDown size={14} />下拉刷新路线</span>
                  <svg width="24" height="8" viewBox="0 0 24 8" fill="none">
                    <path d="M2 2L11 5Q12 5.35 13 5L22 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
