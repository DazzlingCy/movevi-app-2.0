import { periodOpen, weekendPeriod } from '../../journey/weekendRelay';
import { Fragment, lazy, memo, startTransition, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ComponentProps, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight, BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, ClipboardList,
  Clock3, Compass, Flame, Footprints, GalleryHorizontalEnd, Gift, Globe2, Headphones, LayoutGrid, LocateFixed, LockKeyhole, Mail, Map, MapPin,
  Medal, MessageCircleMore, MessageSquare, MonitorSmartphone, Navigation, Pause, Play, RotateCcw, Route,
  Settings, SlidersHorizontal, Sparkles, SquarePen, Target, UserRound, UsersRound, Wallet, Wifi, WifiOff, X
} from 'lucide-react';
import { CITIES, type CityData } from '../../data/cities';
import { getRouteCover } from '../../data/routeCovers';
import { getDemoRouteRunnerCount, getRouteRunners } from '../../data/routeRunners';
import { CITY_PHOTOS } from '../../data/additionalPhotos';
import { getCityRouteSequence } from '../../journey/routeList';
import { getCityRouteReleaseDate, getJourneyCity, getJourneyRoute, hasPublishedCityRoutes, JOURNEY_CITIES as JOURNEY_CITY_SEQUENCE, WORLD_COUNTRY_COUNT } from '../../journey/data';
import {
  createPrototypeJourneyState, getNextCityIds, getCityPlanTotals, getCityStatus, isJourneyCityComplete,
  getCompletedRouteIds, getCountryLevelProgress, getJourneyTotals, getOpenRouteCount, getRouteStatus, journeyReducer
} from '../../journey/state';
import type { JourneyCity, JourneyRoute, JourneyState, RunResult } from '../../journey/types';
import { emptyFirstCityRewards, FIRST_CITY_REWARDS, formatRewardCoins, loadFirstCityRewards, restoreFirstCityJourney } from '../../journey/firstCityRewards';
import { useFirstCityRewards } from '../../journey/useFirstCityRewards';
import { COIN_LOTTERY_NAME } from '../../journey/medalLottery';
import type { CityRouteListItem } from '../CityRoutesView';
import CityImage from '../CityImage';
import CoinRewardBadge from '../CoinRewardBadge';
import LeaderboardView, { defaultLeaderboardRank } from '../LeaderboardView';
import DeviceConnectedPrompt from '../DeviceConnectedPrompt';
import { resolveCityCover, resolveLocalImage, resolveRecommendationCover } from '../../lib/localImages';
import RouteDetailView from '../RouteDetailView';
import RunPlaybackView from '../RunPlaybackView';
import type { MileageChoice } from '../MileageTeamView';
import { findMileageMode, mileageModes } from '../../journey/mileageTeamTargets';
import { mileageGrantId, type MileageTarget } from '../../journey/mileageTeams';
import { useMileageTeam, type MileageRunSession } from '../../journey/useMileageTeam';
import { usePuzzleTeam } from '../../journey/usePuzzleTeam';
import { getPuzzlePreviewMode } from '../../journey/puzzleDemo';
import { getHomeCityAccess, getHomeCityList, publishedCountryCount } from '../../journey/homeCities';
import { getCityRunners } from '../../journey/cityRunners';
import { DailyGoalEditor, RunIcon } from './HomeRunElements';
import WorldMap, { type WorldMapHandle } from './WorldMap';
import type { MapView } from './useMapNavigation';
import { useCityRail } from './useCityRail';
import { useVisibleCityCovers } from './useVisibleCityCovers';
import { useDailyExercise } from '../../journey/useDailyExercise';
import { exerciseDay } from '../../journey/dailyExercise';
import { formatMedalDrawPrize, isCoinRouteComplete, type CoinExerciseEvidence } from '../../journey/coinRewards';
import { useCoinRewards } from '../../journey/useCoinRewards';
import { getDailyRouteRecommendations } from '../../journey/routeRecommendations';
import DailyRouteRecommendationsView from '../DailyRouteRecommendationsView';
import RunSceneView from '../RunSceneView';
import AiWorkoutView, { warmWorkoutSuggestions, type AiWorkoutSession } from '../AiWorkoutView';
import type { WorkoutPlan } from '../../journey/workoutPlan';
import { finishWorkoutDay } from '../../journey/workoutCalendar';
import { CITY_CARD_MODE_LABEL, getSceneContentRoute, runSceneImage, type RunSceneMode, type SceneContent } from '../../journey/runScenes';
import type { RunSpeed } from '../../journey/runSpeed';
import { defaultRunExperience, getRunModeExperience, type RunMusicTrack } from '../../journey/runModeExperience';
import { chooseRunScenePreview, RUN_SCENE_SIDEBAR_TAGS, type RunSceneChoice } from '../../journey/runSceneTags';
import { canSpeculateSceneImages, warmSceneImage, warmScenePoster, warmSceneRouteImages } from '../../journey/runSceneMedia';
import { railCoverMode, type RailCoverMode } from '../../journey/imageLoading';
import { warmImagePreviewPack } from '../../journey/useImagePlaceholder';
import RunSceneContentView from '../RunSceneContentView';
import homeStyles from './WorldHome.module.css';
import { periodParticipation, puzzleComplete, puzzleAllPieces, canRunPuzzleRoute, duoGoalComplete, sharedPuzzleRoute, type PuzzlePiece, type PuzzleRoute } from '../../journey/puzzleTeam';
import { getPuzzleSceneRoute, getPuzzleScenes, isPuzzleScene } from '../../journey/puzzleScenes';
import { deferredScreen } from './deferredScreen';
import Modal from './Modal';

const JourneyGlobe = lazy(() => import('./JourneyGlobe'));
const CityRoutesView = deferredScreen(() => import('../CityRoutesView'));
const CommunityView = deferredScreen(() => import('../CommunityView'));
const EventsTab = deferredScreen(() => import('../EventsTab'));
const HundredCitiesView = deferredScreen(() => import('../HundredCitiesView'));
const JourneyLevelView = deferredScreen(() => import('../JourneyLevelView'));
const MedalLotteryView = deferredScreen(() => import('../MedalLotteryView'));
const OnlineSupportView = deferredScreen(() => import('../OnlineSupportView'));
const MyDevicesView = deferredScreen(() => import('../MyDevicesView'));
const TeamRelayView = deferredScreen(() => import('../TeamRelayView'));
const MileageTeamView = deferredScreen(() => import('../MileageTeamView'));
const FirstCityRewardsView = deferredScreen(() => import('../FirstCityRewardsView'));
const WeekendMedleyView = deferredScreen(() => import('../WeekendMedleyView'));

const ENABLE_AI_WORKOUT = false;
const PUBLISHED_CITY_IDS = JOURNEY_CITY_SEQUENCE.map(city => city.id).filter(hasPublishedCityRoutes);

const CITY_CONTINENT_FILTERS = ['全部', '亚洲', '欧洲', '非洲', '北美洲', '南美洲', '大洋洲', '南极洲'] as const;
type CityContinentFilter = (typeof CITY_CONTINENT_FILTERS)[number];
const OVERVIEW_CONTINENTS = CITY_CONTINENT_FILTERS.filter(name =>
  name === '全部' || JOURNEY_CITY_SEQUENCE.some(city => city.continent === name)
);

const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
};

const cityStyle = (city: JourneyCity) => ({ '--city-accent': city.accent } as CSSProperties);

const JOURNEY_CITY_IMAGES: Record<string, string> = {
  ...Object.fromEntries(Object.entries(CITY_PHOTOS).map(([id, photos]) => [id, photos[0].src])),
  hangzhou: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6b/%E6%9D%AD%E5%B7%9E%E9%92%B1%E6%B1%9F%E6%96%B0%E5%9F%8E_4_%28cropped%29.jpg/1280px-%E6%9D%AD%E5%B7%9E%E9%92%B1%E6%B1%9F%E6%96%B0%E5%9F%8E_4_%28cropped%29.jpg',
  beijing: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Skyline_of_Beijing_CBD_with_B-5906_approaching_%2820211016171955%29_%281%29.jpg/1280px-Skyline_of_Beijing_CBD_with_B-5906_approaching_%2820211016171955%29_%281%29.jpg',
  shanghai: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4c/Huangpu_Park_20124-Shanghai_%2832208802494%29.jpg/1280px-Huangpu_Park_20124-Shanghai_%2832208802494%29.jpg',
  xian: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/City_wall_of_Xi%27an_51550-Xian_%2827959363326%29.jpg/1280px-City_wall_of_Xi%27an_51550-Xian_%2827959363326%29.jpg',
  tokyo: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b2/Skyscrapers_of_Shinjuku_2009_January.jpg/1280px-Skyscrapers_of_Shinjuku_2009_January.jpg',
  paris: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&q=80&w=1200',
  london: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/67/London_Skyline_%28125508655%29.jpeg/1280px-London_Skyline_%28125508655%29.jpeg',
  'new-york': 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?auto=format&fit=crop&q=80&w=1200',
  sydney: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&q=80&w=1200',
  rio: 'https://images.unsplash.com/photo-1483729558449-99ef09a8c325?auto=format&fit=crop&q=80&w=1200',
  cairo: 'https://images.unsplash.com/photo-1539650116574-8efeb43e2750?auto=format&fit=crop&q=80&w=1200',
  bangkok: 'https://images.unsplash.com/photo-1508009603885-50cf7c579365?auto=format&fit=crop&q=80&w=1200',
  mumbai: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/7e/Gateway_of_India_%28cropped%29.jpg/1280px-Gateway_of_India_%28cropped%29.jpg',
  singapore: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&q=80&w=1200',
  moscow: 'https://images.unsplash.com/photo-1513326738677-b964603b136d?auto=format&fit=crop&q=80&w=1200',
  'los-angeles': 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/89/Los_Angeles%2C_Winter_2016.jpg/1280px-Los_Angeles%2C_Winter_2016.jpg',
  rome: 'https://images.unsplash.com/photo-1552832230-c0197dd311b5?auto=format&fit=crop&q=80&w=1200',
  dubai: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&q=80&w=1200',
  berlin: 'https://images.unsplash.com/photo-1560969184-10fe8719e047?auto=format&fit=crop&q=80&w=1200',
  toronto: 'https://images.unsplash.com/photo-1517935706615-2717063c2225?auto=format&fit=crop&q=80&w=1200'
};



const cityImageSource = (city: JourneyCity) => JOURNEY_CITY_IMAGES[city.id]
  ?? CITIES.find(item => item.name === city.name || item.englishName === city.englishName)?.image
  ?? 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&q=80&w=1200';
const cityImageFor = (city: JourneyCity) => resolveLocalImage(cityImageSource(city))!;

const toLegacyCity = (city: JourneyCity, state: JourneyState): CityData => {
  const completed = getCompletedRouteIds(state, city.id).length;
  return {
    id: city.id,
    name: city.name,
    englishName: city.englishName,
    continent: city.continent,
    x: 0,
    y: 0,
    lat: city.latitude,
    lng: city.longitude,
    image: cityImageFor(city),
    routes: city.routes.length,
    spots: city.routes.flatMap(route => route.landmarks).length,
    completed,
    status: completed >= city.routes.length ? 'lit' : completed > 0 ? 'in-progress' : 'unlit',
    completedRouteIndices: city.routes.filter(route => getCompletedRouteIds(state, city.id).includes(route.id)).map(route => route.order),
    description: city.description
  };
};

const getRouteListOpenCount = (state: JourneyState, cityId: string) => {
  const city = getJourneyCity(cityId);
  const completedCount = getCompletedRouteIds(state, cityId).length;
  if (!city) return 0;
  if (completedCount >= city.routes.length || getCityStatus(state, cityId) === 'completed') return city.routes.length;
  if (cityId !== state.currentCityId) return 0;
  return getOpenRouteCount(completedCount);
};

const demoRunnerAvatars = getRouteRunners().avatars;
const toLegacyRouteItem = (route: JourneyRoute, state: JourneyState, fromRecommendation = false): CityRouteListItem => {
  const status = getRouteStatus(state, route.cityId, route.id);
  return {
    title: route.name,
    coverImage: getRouteCover(getJourneyCity(route.cityId)?.name ?? '', route.order)?.src,
    distance: route.distanceKm.toFixed(1),
    duration: `${String(route.durationMinutes).padStart(2, '0')}:00`,
    calories: String(route.calories),
    rating: '4.8',
    runnerCount: getDemoRouteRunnerCount(route.id),
    runnerAvatars: demoRunnerAvatars,
    spots: route.landmarks.join(' — '),
    intro: route.description,
    isCompleted: status === 'completed',
    isUnlocked: fromRecommendation || status !== 'locked'
  };
};

const toSceneRouteItem = (route: JourneyRoute, scene: SceneContent, state: JourneyState): CityRouteListItem => ({
  ...toLegacyRouteItem(route, state, true),
  coverImage: runSceneImage(scene),
  ...(scene.preview ? { rating: '暂无', runnerAvatars: [] } : {}),
});

function TreadmillIcon({ connected = true }: { connected?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="treadmill-icon">
      <path d="M5 17.5h10.4c1.4 0 2.6-.9 3-2.2l1.2-3.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.8 19.5h13.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M8.5 17.5 13 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.2 7.5h5.3c.7 0 1.2.5 1.2 1.2v1.1c0 .7-.5 1.2-1.2 1.2h-6.9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16.1 8.9h.1" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      {connected && <circle cx="20" cy="5" r="2" fill="currentColor" />}
    </svg>
  );
}

function CityArtwork({ city, compact = false }: { city: JourneyCity; compact?: boolean }) {
  return (
    <div className={`city-artwork${compact ? ' city-artwork--compact' : ''}`} style={cityStyle(city)} aria-hidden="true">
      <div className="city-artwork__sun" />
      <div className="city-artwork__contours" />
      <span className="city-artwork__code">{city.latitude.toFixed(1)}°N / {city.longitude.toFixed(1)}°E</span>
      <strong>{city.englishName}</strong>
      <div className="city-artwork__skyline"><i /><i /><i /><i /><i /><i /><i /></div>
    </div>
  );
}

function ProgressSegments({ completed, showRunner = false }: { completed: number; showRunner?: boolean }) {
  const progress = Math.min(10, Math.max(0, completed)) * 10;
  return (
    <div className={`progress-segments${completed >= 10 ? ' is-finished' : ''}${showRunner ? ' has-runner' : ''}`} aria-label={`已完成 ${completed} / 10 条路线`} style={{ '--completed-progress': `${progress}%` } as CSSProperties}>
      {showRunner && completed > 0 && <b className="progress-segments__runner" aria-hidden="true"><Footprints /></b>}
      {Array.from({ length: 10 }, (_, index) => {
        const complete = index < completed;
        const latest = complete && index === completed - 1;
        return <span key={index} className={`${complete ? 'is-complete' : ''}${latest ? ' is-latest' : ''}`} style={{ '--segment-index': index } as CSSProperties} />;
      })}
    </div>
  );
}

interface HomeControlsProps {
  newCityIds: readonly string[];
  deviceConnected: boolean;
  onRunScenes: () => void;
  onAiWorkout: () => void;
  aiActive: boolean;
  aiButtonRef: ComponentProps<'button'>['ref'];
  onWorld: () => void;
  reduceMotion: boolean;
  onDevice: () => void;
  onLegacyFeature: (feature: LegacyFeature) => void;
}

type HomeOverview = { filter: CityContinentFilter; scrollTop?: number };

interface HomePageProps extends HomeControlsProps {
  state: JourneyState;
  mapView: RefObject<MapView | null>;
  covered: boolean;
  city: JourneyCity;
  overview: HomeOverview | null;
  onOverviewChange: (overview: HomeOverview | null) => void;
  onRoutes: (cityId: string) => void;
  onBrowseCity: (cityId: string) => void;
  onChooseNext?: () => void;
}

const PUZZLE_SCENES = getPuzzleScenes();
const MILEAGE_MODE_CHOICES: MileageChoice[] = mileageModes.map(({mode,group})=>({
  kind:'mode', id:mode.id, name:mode.label, group, image:runSceneImage(mode.entries[0]),
  routes:mode.entries.flatMap(entry=>{
    const route=getSceneContentRoute(entry);
    return route?[{ routeId:route.id,title:route.name,image:runSceneImage(entry),distanceKm:route.distanceKm,minutes:route.durationMinutes }]:[];
  }),
}));

type LegacyFeature = 'onlineSupport' | 'firstCityRewards' | 'leaderboard' | 'level' | 'community' | 'medalLottery' | 'hundredCities' | 'weekendMedley' | 'teamRelay';

type ActivityRouteTarget = {
  source: 'medley';
  cityId: string;
  routeIndex: number;
  image: string;
} | {
  source: 'teamRelay';
  cityId: string;
  routeIndex: number;
  image: string;
  puzzleRoute: PuzzleRoute;
  scene?: SceneContent;
};

function HomeToolbar({ newCityIds, deviceConnected, onRunScenes, onAiWorkout, aiActive, aiButtonRef, reduceMotion, onDevice, onLegacyFeature,
  sceneName, onWorld }: HomeControlsProps & {
  sceneName?: string;
}) {
  const hasNewCity = newCityIds.length > 0;
  const current = aiActive ? 'ai' : sceneName ? 'scene' : 'world';
  return (
    <header className="home-commandbar" data-has-ai={ENABLE_AI_WORKOUT}>
      <div className="home-commandbar-title">
        <nav className="home-destination-actions" aria-label="运动方式">
          <motion.span aria-hidden="true" className="home-mode-highlight"
            style={{ gridColumnStart: current === 'scene' ? 1 : current === 'world' ? 2 : 3 }}
            layout={!reduceMotion} layoutDependency={current} transition={{ duration: .24, ease: [.2, .78, .22, 1] }} />
          <button type="button" className="home-run-mode-entry" aria-haspopup="dialog"
            aria-current={current === 'scene' ? 'page' : undefined}
            aria-label={sceneName ? `随时运动：${sceneName}，切换模式` : '随时运动'} onClick={onRunScenes}>
            <SlidersHorizontal aria-hidden="true" /><span>{sceneName ?? '随时运动'}</span>
          </button>
          <button type="button" className="home-city-list-entry" aria-current={current === 'world' ? 'page' : undefined}
            aria-controls={sceneName ? undefined : 'home-city-list'}
            aria-description={hasNewCity ? '有新开放的城市' : undefined}
            onClick={onWorld}>
            <span>{CITY_CARD_MODE_LABEL}</span>
            {hasNewCity && <i className="home-city-list-entry__new" aria-hidden="true" />}
          </button>
          {ENABLE_AI_WORKOUT && (
            <button type="button" className="home-ai-entry" ref={aiButtonRef}
              aria-current={aiActive ? 'page' : undefined}
              onPointerDown={event => {
                if (!aiActive && event.isPrimary && event.button === 0) warmWorkoutSuggestions();
              }}
              aria-description="匹配运动路线或生成运动计划" onClick={onAiWorkout}>
              <Sparkles aria-hidden="true" /><span>AI 运动</span>
            </button>
          )}
        </nav>
      </div>
      <nav className="home-quick-actions" aria-label="首页快捷入口">
        <button type="button" onClick={() => onLegacyFeature('onlineSupport')} aria-label="打开在线客服" title="在线客服">
          <Headphones aria-hidden="true" />
        </button>
        <button type="button" className="home-reward-chip" onClick={() => onLegacyFeature('firstCityRewards')} aria-label="打开新手任务" title="奖励">
          <Gift aria-hidden="true" />
        </button>
        <button type="button" className="home-lottery-entry" aria-label={COIN_LOTTERY_NAME} title={COIN_LOTTERY_NAME}
          onClick={() => onLegacyFeature('medalLottery')}>
          <img src={`${import.meta.env.BASE_URL}images/welfare/lottery-wheel.svg`} width={23} height={23} alt="" />
        </button>
        <button type="button" className="home-quick-action--device" onClick={onDevice}
          data-online={deviceConnected || undefined} aria-label="我的设备" title="我的设备"
          aria-description={deviceConnected ? '已连接' : '未连接'}>
          <TreadmillIcon connected={deviceConnected} />
        </button>
      </nav>
    </header>
  );
}

function homeCardCover(city: JourneyCity) {
  const landmark = city.id === 'sydney' && getRouteCover(city.name, 1);
  return landmark ? resolveRecommendationCover(landmark.src, 'feature') : resolveCityCover(cityImageSource(city), 'cover');
}

function homeCardPreview(city: JourneyCity) {
  const landmark = city.id === 'sydney' && getRouteCover(city.name, 1);
  return landmark ? resolveRecommendationCover(landmark.src, 'list') : resolveCityCover(cityImageSource(city), 'grid');
}

function cityRegionLabel(city: JourneyCity) {
  return city.countryName === city.name ? city.continent : city.countryName;
}

const JourneyCard = memo(function JourneyCard({ state, city, onRoutes, selected, locked, coverMode, isNew }:
  Pick<HomePageProps, 'state' | 'city' | 'onRoutes'> & {
    key?: string; selected: boolean; locked: boolean; coverMode: RailCoverMode; isNew: boolean;
  }) {
  const [fullLoaded, setFullLoaded] = useState(false);
  const full = homeCardCover(city);
  const preview = homeCardPreview(city);
  const region = cityRegionLabel(city);
  const useFull = coverMode === 'full' || fullLoaded;
  const current = state.currentCityId === city.id;
  const count = getCompletedRouteIds(state, city.id).length;
  const finished = state.completedCityIds.includes(city.id);
  const release = getCityRouteReleaseDate(city.id);
  const showStart = selected && current && !finished && !release;
  const openRoutes = () => onRoutes(city.id);
  const status = release ? '即将开放' : finished ? '已完成' : current ? '当前目的地' : locked ? '未解锁' : '可选下一站';
  const StatusIcon = release ? Clock3 : current ? MapPin : locked ? LockKeyhole : Navigation;
  const runners = getCityRunners(city.id).label;
  const action = release ? '即将开放' : finished ? '查看旅程' : '查看路线';
  const detail = release ? `${release}开放` : current || finished
    ? `${count}/${city.routes.length} 条路线`
    : `${city.routes.length} 条路线`;

  return (
    <div className={homeStyles.card} data-home-city={city.id} data-locked={locked || undefined}
      data-selected={selected || undefined} data-current={current || undefined} data-finished={finished || undefined}
      data-upcoming={!!release || undefined}>
      <button type="button" className={homeStyles.cardLink} disabled={!!release} onClick={openRoutes}
        aria-label={`${city.name}，${region}，${status}，${detail}${release ? '' : '，' + runners + '，' + action}`} />
      {coverMode !== 'none' && <CityImage className={homeStyles.backdrop} src={cityImageFor(city)}
        optimizedSrc={useFull ? full : preview} previewSrc={useFull ? preview : undefined}
        alt="" loading={useFull ? 'eager' : 'lazy'} fetchPriority={selected ? 'high' : 'low'}
        onImageReady={url => { if (url === full) setFullLoaded(true); }} />}
      <span className={homeStyles.status} aria-hidden="true">
        {finished ? '已完成' : <><StatusIcon aria-hidden="true" />{current && '当前目的地'}</>}
      </span>
      {isNew && <span className={homeStyles.new}>NEW</span>}
      <span className={homeStyles.caption} aria-hidden="true">
        <span className={homeStyles.cityName}>
          <strong data-long={city.name.length > 3 || undefined} data-compact={city.name.length >= 6 || undefined}>{city.name}</strong>
          <small>{region}</small>
        </span>
        <span className={homeStyles.meta}>
          <span className={homeStyles.routeCount}>{!release && <Route aria-hidden="true" />}{detail}</span>
          {!release && <span className={homeStyles.runners}><UsersRound aria-hidden="true" />{runners}</span>}
          <span className={homeStyles.neighborCountry}>{region}</span>
        </span>
        {current && !finished && (
          <span className={homeStyles.routeProgress} aria-hidden="true">
            {city.routes.map((route, index) => <i key={route.id} data-done={index < count || undefined} />)}
          </span>
        )}
      </span>
      {showStart ? (
        <button type="button" className={homeStyles.action} onClick={openRoutes}>
          <RunIcon />开始跑步
        </button>
      ) : (
        <span className={homeStyles.action} aria-hidden="true">
          {action}{!release && <ArrowRight aria-hidden="true" />}
        </span>
      )}
    </div>
  );
});

const CityTile = memo(function CityTile({ city, selected, current, finished, locked, choosing, onSelect, loadCover = true }: {
  key?: string; city: JourneyCity; selected: boolean; finished: boolean; locked: boolean; onSelect: (id: string) => void;
  current?: boolean; choosing?: boolean; loadCover?: boolean;
}) {
  const upcoming = !!getCityRouteReleaseDate(city.id);
  const region = cityRegionLabel(city);
  const status = finished ? '已完成' : upcoming ? '即将开放' : locked ? '未解锁' : current ? '当前目的地' : '可选下一站';
  return (
    <button type="button" data-overview-city={city.id} aria-current={!choosing && selected ? true : undefined}
      aria-pressed={choosing ? selected : undefined} disabled={upcoming}
      data-locked={locked || undefined} data-finished={finished || undefined}
      onClick={() => onSelect(city.id)} aria-label={choosing ? `选择${city.name}作为下一站，${region}` : `${city.name}，${region}，${status}${upcoming ? '' : '，查看路线'}`}>
      {loadCover && <CityImage className={homeStyles.overviewPhoto} src={cityImageFor(city)}
        optimizedSrc={resolveCityCover(cityImageSource(city), 'grid')} alt="" loading="lazy" />}
      <span className={homeStyles.overviewCaption} data-compact={city.name.length >= 6 || undefined}>
        {city.name}<small>{region}</small>
      </span>
      {finished && <span className={homeStyles.status}>已完成</span>}
      {current && !finished && <MapPin className={homeStyles.currentPin} aria-hidden="true" />}
      {locked && <LockKeyhole aria-hidden="true" />}
      {upcoming && <Clock3 aria-hidden="true" />}
      {choosing && selected && <Navigation aria-hidden="true" />}
    </button>
  );
});

function HomePage({ state, city, covered, mapView, overview, onOverviewChange, onRoutes, onBrowseCity, onChooseNext, ...controls }: HomePageProps) {
  const cards = useMemo(() => getHomeCityList(state), [state]);
  const { currentCityId, completedCityIds } = state;
  const access = useMemo(() => getHomeCityAccess({ currentCityId, completedCityIds }), [currentCityId, completedCityIds]);
  const [gridSnapshot, setGridSnapshot] = useState<(HomeOverview & { cityId: string }) | null>(null);
  const [gridReady, setGridReady] = useState(false);
  const overviewFilter = overview?.filter ?? gridSnapshot?.filter ?? '全部';
  const showGrid = overview !== null;
  const visibleCards = useMemo(() => overviewFilter !== '全部'
    ? cards.filter(item => item.continent === overviewFilter)
    : cards, [cards, overviewFilter]);
  const index = cards.findIndex(item => item.id === city.id);
  const { locate, railProps, gridRef } = useCityRail(currentCityId, city.id, onBrowseCity, controls.reduceMotion, overview);
  const gridCovers = useVisibleCityCovers(gridRef, showGrid, visibleCards.map(item => item.id).join('|'));
  const lastRailIndex = useRef(index);
  useEffect(() => { if (!showGrid) lastRailIndex.current = index; }, [showGrid, index]);
  const coverIndex = showGrid ? lastRailIndex.current : index;
  const mapRef = useRef<WorldMapHandle>(null);
  const headingRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const locateCity = useCallback((id: string) => {
    if (showGrid && !visibleCards.some(item => item.id === id)) {
      // The map always covers the world. Reveal an out-of-filter pin before scrolling to it.
      onOverviewChange({ filter: '全部' });
      onBrowseCity(id);
    } else {
      locate(id);
    }
    // Short landscape views can scroll the map away to fit the entire card.
    const body = bodyRef.current;
    if (body && body.scrollHeight > body.clientHeight) {
      body.scrollTo({ top: body.scrollHeight, behavior: controls.reduceMotion ? 'instant' : 'smooth' });
    }
  }, [showGrid, visibleCards, onOverviewChange, onBrowseCity, locate, controls.reduceMotion]);

  // Prepare the tile layout in idle time. Keep image requests gated on user intent.
  useEffect(() => {
    if (covered || gridReady || showGrid || gridSnapshot || !window.requestIdleCallback) return;
    const idle = window.requestIdleCallback(() => startTransition(() => setGridReady(true)));
    return () => window.cancelIdleCallback(idle);
  }, [covered, gridReady, showGrid, gridSnapshot]);

  const prepareGrid = () => {
    void warmImagePreviewPack('__cities');
    if (!overview && !gridSnapshot) {
      setGridReady(true);
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      if (canSpeculateSceneImages(connection)) {
        const row = Math.floor(index / 3) * 3;
        for (const item of cards.slice(row, row + 3)) void warmSceneImage(resolveCityCover(cityImageSource(item), 'grid'));
      }
    }
  };
  const toggleView = () => {
    if (overview) {
      setGridSnapshot({ filter: overview.filter, cityId: city.id, scrollTop: gridRef.current?.scrollTop });
      onOverviewChange(null);
    } else if (gridSnapshot?.cityId === city.id) {
      onOverviewChange({ filter: gridSnapshot.filter, scrollTop: gridSnapshot.scrollTop });
    } else {
      onOverviewChange({ filter: overviewFilter === city.continent ? overviewFilter : '全部' });
    }
  };

  const openRoutes = useCallback((id: string) => {
    onBrowseCity(id);
    onRoutes(id);
  }, [onBrowseCity, onRoutes]);
  const openGridRoutes = useCallback((id: string) => {
    onOverviewChange({ filter: overviewFilter, scrollTop: gridRef.current?.scrollTop });
    openRoutes(id);
  }, [overviewFilter, onOverviewChange, gridRef, openRoutes]);

  return (
    <div className={`page page--home ${homeStyles.world}`} role={covered ? undefined : 'main'} id={covered ? undefined : 'main-content'}>
      <HomeToolbar {...controls} onWorld={controls.aiActive ? controls.onWorld : () => mapRef.current?.recenter()} />
      <div className={homeStyles.body} ref={bodyRef} inert={covered}>
        <WorldMap ref={mapRef} savedView={mapView} gridHeading={showGrid ? headingRef : undefined}
          state={state} access={access} selectedId={city.id} onLocate={locateCity} reduceMotion={controls.reduceMotion} />
        <section className={homeStyles.sheet} aria-labelledby="home-city-title" aria-roledescription={showGrid ? undefined : '轮播'}
          data-grid={showGrid || undefined} data-reduced-motion={controls.reduceMotion || undefined}>
          <header ref={headingRef} className={homeStyles.heading}>
            <div className={homeStyles.cityHeading}>
              <h1 id="home-city-title">全球城市</h1>
              <span className={homeStyles.countryCount}>
                <span className="sr-only">已上线国家</span>
                <strong>{publishedCountryCount}</strong>/{WORLD_COUNTRY_COUNT}
              </span>
            </div>
            {onChooseNext && (
              <button type="button" className={homeStyles.chooseNext} onClick={onChooseNext}>选择下一站<ChevronRight aria-hidden="true" /></button>
            )}
            <div className={homeStyles.cityTools}>
              <button type="button" className={homeStyles.recenter} aria-label="定位到当前城市" aria-controls="home-city-list"
                onClick={() => mapRef.current?.recenter()}><LocateFixed aria-hidden="true" /></button>
              <button type="button" className={homeStyles.overviewButton} aria-controls="home-city-list"
                onPointerDown={prepareGrid} onFocus={prepareGrid} onClick={toggleView}>
                {showGrid ? <><GalleryHorizontalEnd aria-hidden="true" />卡片</> : <><LayoutGrid aria-hidden="true" />全览</>}
              </button>
            </div>
          </header>
          <nav className={homeStyles.continents} aria-label="按大洲筛选城市" inert={!showGrid}>
            {OVERVIEW_CONTINENTS.map(name => (
              <button key={name} type="button" aria-pressed={overviewFilter === name}
                aria-controls="home-city-list" onClick={() => onOverviewChange({ filter: name })}>{name}</button>
            ))}
          </nav>
          <div className={homeStyles.cityViews}>
            <div id={showGrid ? undefined : 'home-city-list'} role="group" inert={showGrid}
              className={homeStyles.rail} {...railProps} tabIndex={0}
              aria-label={`城市卡片，左右滑动切换。第 ${index + 1} 座，共 ${cards.length} 座，${city.name}`}>
              {cards.map((item, i) => (
                <JourneyCard key={item.id} state={state} city={item} selected={i === index} locked={!onChooseNext && access.lockedCities.has(item.id)} isNew={controls.newCityIds.includes(item.id)}
                  coverMode={railCoverMode(i, coverIndex)} onRoutes={openRoutes} />
              ))}
            </div>
            <div id={showGrid ? 'home-city-list' : undefined} role="group" inert={!showGrid}
              className={homeStyles.overviewList} ref={gridRef}
              aria-label={`城市全览，上下滑动查看${overviewFilter} ${visibleCards.length} 座城市`}>
              {(gridReady || showGrid || gridSnapshot) && visibleCards.map(item => (
                <CityTile key={item.id} city={item} selected={item.id === city.id} current={item.id === currentCityId} finished={completedCityIds.includes(item.id)}
                  locked={!onChooseNext && access.lockedCities.has(item.id)} loadCover={gridCovers.has(item.id)} onSelect={openGridRoutes} />
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function CityListSheet({ state, selectedCityId, onSelect, onClose }: { state: JourneyState; selectedCityId: string; onSelect: (cityId: string) => void; onClose: () => void }) {
  const [activeContinent, setActiveContinent] = useState<CityContinentFilter>('全部');
  const title = '全球城市收藏手册';
  const statusText = { current: '正在探索', candidate: '可选下一站', locked: '未解锁', upcoming: '尚未开放' } as const;
  const canChooseNext = isJourneyCityComplete(state);
  const filteredCities = JOURNEY_CITY_SEQUENCE
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => activeContinent === '全部' || item.continent === activeContinent);
  const visibleCities = [
    ...filteredCities.filter(({ item }) => hasPublishedCityRoutes(item.id)),
    ...filteredCities.filter(({ item }) => !hasPublishedCityRoutes(item.id))
  ];

  return (
    <Modal labelId="city-list-title" onClose={onClose} className="city-list-sheet">
      <header className="sheet-header">
        <div><h2 id="city-list-title">{title}</h2></div>
        <button className="icon-button icon-button--paper" type="button" onClick={onClose} aria-label={`关闭${title}`}><X /></button>
      </header>
      <nav className="city-continent-filter" aria-label="按大洲筛选城市">
        {CITY_CONTINENT_FILTERS.map(continent => {
          const active = activeContinent === continent;
          return (
            <button
              className={active ? 'is-active' : ''}
              type="button"
              key={continent}
              aria-pressed={active}
              onClick={() => setActiveContinent(continent)}
            >
              <span>{continent}</span>
            </button>
          );
        })}
      </nav>
      <div className="city-list-grid">
        {visibleCities.map(({ item, index }) => {
          const journeyStatus = getCityStatus(state, item.id);
          const releaseDate = getCityRouteReleaseDate(item.id);
          const status = !hasPublishedCityRoutes(item.id)
            ? 'upcoming'
            : journeyStatus === 'candidate' && !canChooseNext ? 'locked' : journeyStatus;
          const completed = getCompletedRouteIds(state, item.id).length;
          const StatusIcon = status === 'current' ? MapPin : status === 'candidate' ? Navigation : status === 'locked' ? LockKeyhole : status === 'upcoming' ? Clock3 : null;
          const statusLabel = status === 'completed' ? '已完成' : statusText[status];
          const isSelected = status !== 'locked' && status !== 'upcoming' && selectedCityId === item.id;
          return (
            <button className={`city-list-card city-list-card--${status}${isSelected ? ' is-selected' : ''}`} type="button" key={item.id} onClick={() => { onSelect(item.id); onClose(); }} aria-label={`${String(index + 1).padStart(2, '0')} ${item.name} ${item.englishName}，${statusLabel}${releaseDate ? `，预计${releaseDate}开放` : '，查看城市路线'}`} aria-pressed={isSelected} disabled={status === 'upcoming'} style={cityStyle(item)}>
              <CityImage className="city-list-card__photo" src={cityImageFor(item)} optimizedSrc={resolveCityCover(cityImageSource(item), 'grid')} alt="" />
              <span className="city-list-card__veil" aria-hidden="true" />
              <span className="city-list-card__number">{String(index + 1).padStart(2, '0')}</span>
              {StatusIcon && <span className="city-list-card__status"><StatusIcon />{statusText[status]}</span>}
              {status === 'completed' && <span className="city-list-card__stamp" aria-hidden="true"><b>已完成</b><small>COMPLETED</small></span>}
              {status === 'locked' && <span className="city-list-card__fog-lock" aria-hidden="true"><LockKeyhole /></span>}
              <strong>{item.name}</strong><small>{item.englishName}</small>
              {status === 'upcoming' && releaseDate && <span className="city-list-card__release"><CalendarDays />预计 {releaseDate}</span>}
              {status !== 'upcoming' && <i><span style={{ width: `${completed * 10}%` }} /></i>}
            </button>
          );
        })}
      </div>
      {visibleCities.length === 0 && (
        <div className="city-list-empty" role="status">
          <Globe2 />
          <strong>南极洲旅程筹备中</strong>
          <span>新的目的地将在未来逐步开放</span>
        </div>
      )}
    </Modal>
  );
}

function MapPage({ state, totals, onOpenCity, onCities, onCommunity, onCountryLevel }: { state: JourneyState; totals: ReturnType<typeof getJourneyTotals>; onOpenCity: (cityId: string) => void; onCities: () => void; onCommunity: () => void; onCountryLevel: () => void }) {
  const cityGoal = JOURNEY_CITY_SEQUENCE.length;
  const routeGoal = JOURNEY_CITY_SEQUENCE.reduce((total, city) => total + city.routes.length, 0);
  const cityProgress = Math.min(100, (totals.completedCities / cityGoal) * 100);
  const routeProgress = Math.min(100, (totals.completedRoutes / routeGoal) * 100);
  const countryLevel = getCountryLevelProgress(state);
  const exerciseTotals = Object.entries(state.completedRouteIdsByCity).reduce((summary, [cityId, routeIds]) => {
    routeIds.forEach(routeId => {
      const route = getJourneyRoute(cityId, routeId);
      if (!route) return;
      summary.distance += route.distanceKm;
      summary.duration += route.durationMinutes;
      summary.calories += route.calories;
    });
    return summary;
  }, { distance: 0, duration: 0, calories: 0 });
  return (
    <main className="page page--map page--world" id="main-content">
      <section className="world-hero" aria-labelledby="world-page-title">
        <header className="world-header">
          <h1 className="world-header__eyebrow" id="world-page-title"><Sparkles aria-hidden="true" />跑步版 Google Earth</h1>
        </header>
        <div className="world-globe-panel">
          <Suspense fallback={<div className="globe-loading" role="status"><Globe2 /><span>正在加载你的世界</span></div>}>
            <JourneyGlobe state={state} onOpenCity={onOpenCity} />
          </Suspense>
        </div>
      </section>

      <div className="world-journey-content">
        <div className="world-globe-actions">
          <button className="world-globe-action world-level-entry" type="button" onClick={onCountryLevel} aria-label={`查看环球等级，当前 LV.${countryLevel.level}`}>
            <i aria-hidden="true"><Medal /></i>
            <span><strong>环球等级</strong><small>LV.{countryLevel.level}</small></span>
            <ChevronRight aria-hidden="true" />
          </button>
          <button className="world-globe-action world-community-entry" type="button" onClick={onCommunity}
            aria-label="社区" aria-describedby="world-community-reward">
            <i aria-hidden="true"><MessageCircleMore /></i>
            <span>
              <strong>社区</strong>
              <small id="world-community-reward">互动赚金币</small>
            </span>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <section className="world-goal-card" aria-labelledby="world-progress-title">
          <header>
            <div><Target aria-hidden="true" /><strong id="world-progress-title">探索进度</strong></div>
            <span>已发现 {totals.discoveredSpots} 处景点</span>
          </header>
          <div className="world-goal-card__items">
            <div className="world-goal-item">
              <div className="world-goal-item__topline"><span>城市探索</span><strong>{totals.completedCities}<small>/{cityGoal}</small></strong></div>
              <i role="progressbar" aria-label="城市探索进度" aria-valuemin={0} aria-valuemax={cityGoal} aria-valuenow={totals.completedCities}><span style={{ width: `${cityProgress}%` }} /></i>
            </div>
            <div className="world-goal-item">
              <div className="world-goal-item__topline"><span>路线完成</span><strong>{totals.completedRoutes}<small>/{routeGoal}</small></strong></div>
              <i role="progressbar" aria-label="路线完成进度" aria-valuemin={0} aria-valuemax={routeGoal} aria-valuenow={totals.completedRoutes}><span style={{ width: `${routeProgress}%` }} /></i>
            </div>
          </div>
          <div className="world-sport-stats" aria-label="累计运动数据">
            <div className="world-sport-stat">
              <i aria-hidden="true"><Footprints /></i>
              <span><small>累计里程</small><strong>{exerciseTotals.distance.toFixed(1)}<b>km</b></strong></span>
            </div>
            <div className="world-sport-stat">
              <i aria-hidden="true"><Clock3 /></i>
              <span><small>运动时长</small><strong>{(exerciseTotals.duration / 60).toFixed(1)}<b>h</b></strong></span>
            </div>
            <div className="world-sport-stat">
              <i aria-hidden="true"><Flame /></i>
              <span><small>累计消耗</small><strong>{Math.round(exerciseTotals.calories).toLocaleString('zh-CN')}<b>kcal</b></strong></span>
            </div>
          </div>
        </section>
        <button className="world-cities-button" type="button" onClick={onCities} aria-label="展开全球城市收藏手册">
          <span><BookOpen aria-hidden="true" /><b>全球城市收藏手册</b></span>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </main>
  );
}

interface RouteSheetProps {
  city: JourneyCity;
  state: JourneyState;
  selectedRouteId: string | null;
  deviceConnected: boolean;
  onClose: () => void;
  onSelectRoute: (route: JourneyRoute) => void;
  onBackToList: () => void;
  onStart: (route: JourneyRoute) => void;
}

function RouteSheet({ city, state, selectedRouteId, deviceConnected, onClose, onSelectRoute, onBackToList, onStart }: RouteSheetProps) {
  const completed = getCompletedRouteIds(state, city.id).length;
  const selectedRoute = selectedRouteId ? getJourneyRoute(city.id, selectedRouteId) : undefined;
  return (
    <Modal labelId="route-sheet-title" onClose={onClose} className="route-sheet">
      {selectedRoute ? (
        <div className="route-detail">
          <header className="sheet-header">
            <button className="icon-button icon-button--paper" type="button" onClick={onBackToList} aria-label="返回路线列表"><ChevronLeft /></button>
            <div><span>路线 {String(selectedRoute.order).padStart(2, '0')}</span><h2 id="route-sheet-title">{selectedRoute.name}</h2></div>
            <button className="icon-button icon-button--paper" type="button" onClick={onClose} aria-label="关闭路线详情"><X /></button>
          </header>
          <CityArtwork city={city} compact />
          <div className="route-detail__stats">
            <div><Route /><strong>{selectedRoute.distanceKm.toFixed(1)}</strong><span>公里</span></div>
            <div><Clock3 /><strong>{selectedRoute.durationMinutes}</strong><span>分钟</span></div>
            <div><Footprints /><strong>{selectedRoute.calories}</strong><span>千卡</span></div>
          </div>
          <section className="route-story"><p className="eyebrow">途经地标</p><h3>{selectedRoute.landmarks.join(' → ')}</h3><p>{selectedRoute.description}</p></section>
          <div className={`device-inline ${deviceConnected ? 'is-online' : ''}`}>
            {deviceConnected ? <Wifi /> : <WifiOff />}
            <span><strong>{deviceConnected ? '跑步机已连接' : '跑步机未连接'}</strong><small>{deviceConnected ? '已准备好开始这段旅程' : '开始时将自动连接设备'}</small></span>
          </div>
          <button className="primary-button" type="button" onClick={() => onStart(selectedRoute)}>
            {getRouteStatus(state, city.id, selectedRoute.id) === 'completed' ? '再跑一次' : deviceConnected ? '开始这段旅程' : '连接跑步机并开始'} <ArrowRight />
          </button>
        </div>
      ) : (
        <div className="route-list">
          <header className="sheet-header">
            <div><span>{city.englishName}</span><h2 id="route-sheet-title">{city.name}旅程</h2></div>
            <button className="icon-button icon-button--paper" type="button" onClick={onClose} aria-label="关闭路线列表"><X /></button>
          </header>
          <div className="route-list__progress"><ProgressSegments completed={completed} /><span>{completed}/10</span></div>
          <p className="route-stage-copy">{completed < 3 ? '完成 3 条路线，开启下一章节' : completed < 6 ? '第二章节已开启，完成 6 条继续前行' : completed < 10 ? '终章已开启，完成剩余旅程' : '这座城市的十段旅程已全部完成'}</p>
          <div className="route-grid">
            {city.routes.map(route => {
              const status = getRouteStatus(state, city.id, route.id);
              const discoverable = status === 'discoverable';
              const locked = status === 'locked';
              return (
                <button className={`route-card route-card--${status}`} type="button" key={route.id} disabled={locked} onClick={() => onSelectRoute(route)} aria-label={locked ? `路线 ${route.order}，未开放` : discoverable ? `揭晓未知路线 ${route.order}` : `${route.name}，${status === 'completed' ? '已完成' : '已揭晓'}`}>
                  <span className="route-card__number">{String(route.order).padStart(2, '0')}</span>
                  <span className="route-card__icon">{status === 'completed' ? <Check /> : locked ? <LockKeyhole /> : discoverable ? <Sparkles /> : <Route />}</span>
                  <strong>{discoverable ? '未知路线' : locked ? '等待开放' : route.name}</strong>
                  <small>{discoverable ? '点击揭晓' : locked ? `完成 ${getOpenRouteCount(completed)} 条后开放` : `${route.distanceKm.toFixed(1)} km · ${route.landmarks[0]}`}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

function RunPage({ city, route, reduceMotion, onCancel, onComplete }: { city: JourneyCity; route: JourneyRoute; reduceMotion: boolean; onCancel: () => void; onComplete: (result: RunResult) => void }) {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [confirmExit, setConfirmExit] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setElapsed(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [playing]);
  const demoProgress = Math.min(1, elapsed / 60);
  const distance = route.distanceKm * demoProgress;
  const calories = Math.round(route.calories * demoProgress);
  const finish = () => onComplete({ distanceKm: route.distanceKm, durationSeconds: route.durationMinutes * 60, calories: route.calories });
  return (
    <main className="run-page" id="main-content" style={cityStyle(city)}>
      <div className="run-page__scene" aria-hidden="true"><CityArtwork city={city} /></div><div className="run-page__veil" />
      <header className="run-topbar">
        <button className="icon-button icon-button--dark" type="button" onClick={() => setConfirmExit(true)} aria-label="退出跑步"><ChevronLeft /></button>
        <div><strong>{route.name}</strong><span>{city.name} · 路线 {route.order}</span></div><span className="run-online"><Wifi /> 在线</span>
      </header>
      <section className="run-metric" aria-live="polite">
        <motion.div className="run-metric__ring" animate={reduceMotion || !playing ? undefined : { scale: [1, 1.025, 1] }} transition={{ duration: 2.4, repeat: Infinity }}>
          <span>已跑距离</span><strong>{distance.toFixed(2)}</strong><small>公里</small>
        </motion.div>
      </section>
      <section className="run-controls">
        <div className="run-stats">
          <div><span>时间</span><strong>{formatDuration(elapsed)}</strong></div>
          <div><span>当前配速</span><strong>{elapsed > 0 && distance > 0 ? "7'30\"" : '--'}</strong></div>
          <div><span>消耗</span><strong>{calories} <small>kcal</small></strong></div>
        </div>
        <button className="primary-button primary-button--run" type="button" onClick={() => setPlaying(value => !value)}>{playing ? <><Pause /> 暂停跑步</> : <><Play /> 继续跑步</>}</button>
        <button className="finish-run-button" type="button" onClick={finish}>演示：完成本次跑步</button>
      </section>
      <AnimatePresence>{confirmExit && (
        <motion.div className="run-confirm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div role="dialog" aria-modal="true" aria-labelledby="exit-run-title"><h2 id="exit-run-title">结束这次跑步？</h2><p>本次演示数据不会保存，你可以返回路线详情重新开始。</p><button className="primary-button primary-button--danger" type="button" onClick={onCancel}>结束并返回</button><button className="text-button" type="button" onClick={() => setConfirmExit(false)}>继续跑步</button></div>
        </motion.div>
      )}</AnimatePresence>
    </main>
  );
}

function RouteCompletePage({ city, route, completed, result, firstCompletion, onNext, onMap }: { city: JourneyCity; route: JourneyRoute; completed: number; result: RunResult; firstCompletion: boolean; onNext: () => void; onMap: () => void }) {
  return (
    <main className="page completion-page" id="main-content">
      <div className="completion-mark"><Check /></div><p className="eyebrow">Route complete</p><h1>路线完成</h1><p className="completion-subtitle">{city.name} · {route.name}</p>
      <section className="result-ticket"><div className="result-ticket__notch result-ticket__notch--left" /><div className="result-ticket__notch result-ticket__notch--right" /><div><strong>{result.distanceKm.toFixed(1)}</strong><span>公里</span></div><div><strong>{Math.round(result.durationSeconds / 60)}</strong><span>分钟</span></div><div><strong>{result.calories}</strong><span>千卡</span></div></section>
      <section className="new-progress"><div><span>{firstCompletion ? '城市新进度' : '再次完成'}</span><strong>{completed}<small>/10</small></strong></div><ProgressSegments completed={completed} /><p>{firstCompletion ? `下一段${city.name}旅程已开启` : '本次运动记录已保存，城市进度保持不变'}</p></section>
      <div className="completion-actions"><button className="primary-button" type="button" onClick={onNext}>发现下一段旅程 <ArrowRight /></button><button className="secondary-button" type="button" onClick={onMap}><Globe2 /> 查看我的世界</button></div>
    </main>
  );
}

function CityCompletePage({ city, completedCount, candidates, initialId, onLater, onTravel }: {
  city: JourneyCity; completedCount: number; candidates: JourneyCity[]; initialId: string;
  onLater: () => void; onTravel: (cityId: string) => void;
}) {
  const [continent, setContinent] = useState<CityContinentFilter>('全部');
  const [choice, setChoice] = useState(initialId);
  const list = useRef<HTMLDivElement>(null);
  const selected = candidates.find(item => item.id === choice);
  const visible = continent === '全部' ? candidates : candidates.filter(item => item.continent === continent);
  const gridCovers = useVisibleCityCovers(list, true, visible.map(item => item.id).join('|'));
  const filters = CITY_CONTINENT_FILTERS.filter(name => name === '全部' || candidates.some(item => item.continent === name));
  const finished = !candidates.length;

  useEffect(() => {
    const grid = list.current;
    if (!grid) return;
    const target = grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (target) target.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [continent]);

  return (
    <main className={homeStyles.picker} id="main-content" aria-labelledby="next-title">
      <header className={homeStyles.recap}>
        <CityImage src={homeCardCover(city)} alt="" loading="eager" />
        <div>
          <strong><Medal aria-hidden="true" />{city.name}已完成</strong>
          <p>跑完 {city.routes.length} 条路线 · 累计点亮 {completedCount} 座城市</p>
        </div>
        {!finished && <button type="button" onClick={onLater}>稍后再选</button>}
      </header>
      {finished ? (
        <section className={homeStyles.allDone}>
          <Globe2 aria-hidden="true" />
          <h1 id="next-title">已跑完全部开放城市</h1>
          <p>可以回到地图，重温喜欢的路线。</p>
        </section>
      ) : (
        <>
          <div className={homeStyles.heading}>
            <h1 id="next-title">选择下一站</h1>
            <span className={homeStyles.cityCount} aria-live="polite">{visible.length} 座可选</span>
          </div>
          {filters.length > 2 && <nav className={homeStyles.continents} aria-label="按大洲筛选下一站">
            {filters.map(name => (
              <button type="button" key={name} aria-pressed={continent === name} onClick={event => {
                setContinent(name);
                if (name !== '全部' && selected?.continent !== name) setChoice('');
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}>{name}</button>
            ))}
          </nav>}
          <div key={continent} ref={list} className={homeStyles.overviewList} role="group" aria-labelledby="next-title" data-next-station>
            {visible.map(item => (
              <CityTile key={item.id} city={item} selected={item.id === choice}
                finished={false} locked={false} choosing loadCover={gridCovers.has(item.id)} onSelect={setChoice} />
            ))}
          </div>
        </>
      )}
      <footer>
        <button type="button" disabled={!finished && !selected} onClick={() => {
          if (finished) onLater();
          else if (selected) onTravel(selected.id);
        }}>
          {finished ? '返回首页' : selected ? <><Navigation aria-hidden="true" />前往{selected.name}</> : '请选择城市'}
        </button>
      </footer>
    </main>
  );
}

function TravelPage({ from, to, reduceMotion }: { from: JourneyCity; to: JourneyCity; reduceMotion: boolean }) {
  return (
    <main className="travel-page" id="main-content" style={cityStyle(to)}>
      <div className="travel-grid" aria-hidden="true" />
      <div className="travel-copy">
        <p className="eyebrow">下一站 · {to.countryName}</p>
        <h1>{to.name}</h1>
        <p>{from.englishName} → {to.englishName}</p>
      </div>
      <svg className="travel-route" viewBox="0 0 360 280" aria-hidden="true"><path className="travel-route__base" d="M42 214 Q178 30 320 98" /><motion.path className="travel-route__active" d="M42 214 Q178 30 320 98" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reduceMotion ? 0 : 1.35, ease: 'easeInOut' }} /><circle cx="42" cy="214" r="7" className="travel-route__origin" /><motion.g initial={{ offsetDistance: '0%' }} animate={{ offsetDistance: '100%' }} transition={{ duration: reduceMotion ? 0 : 1.35, ease: 'easeInOut' }} style={{ offsetPath: "path('M42 214 Q178 30 320 98')" }}><Navigation x="-10" y="-10" width="20" height="20" className="travel-plane" /></motion.g><circle cx="320" cy="98" r="10" className="travel-route__destination" /></svg>
      <motion.div className="passport-stamp passport-stamp--arrival" initial={{ opacity: 0, scale: 1.6, rotate: -20 }} animate={{ opacity: 1, scale: 1, rotate: -8 }} transition={{ delay: reduceMotion ? 0 : 1.15, type: 'spring', stiffness: 240, damping: 16 }}>
        <span>Arriving</span>
        <b style={{ fontSize: Math.min(30, 112 / to.name.length) }}>{to.name}</b>
        <small>{to.englishName}</small>
      </motion.div>
    </main>
  );
}

function ProfilePage({
  totals,
  countryLevel,
  onDevice,
  onLevel,
  onSettings,
  onFeature
}: {
  totals: ReturnType<typeof getJourneyTotals>;
  countryLevel: ReturnType<typeof getCountryLevelProgress>;
  onDevice: () => void;
  onLevel: () => void;
  onSettings: () => void;
  onFeature: (label: string) => void;
}) {
  const profileStats = [
    { label: '完成城市', value: totals.completedCities },
    { label: '完成路线', value: totals.completedRoutes },
    { label: '运动里程', value: '62.0', unit: 'km' },
    { label: '运动时长', value: '12.0', unit: 'h' }
  ];
  const menuItems = [
    { icon: ClipboardList, label: '运动记录', action: () => onFeature('运动记录') },
    { icon: MonitorSmartphone, label: '我的设备', action: onDevice },
    { icon: Wallet, label: '我的钱包', action: () => onFeature('我的钱包') },
    { icon: MessageSquare, label: '问题反馈', action: () => onFeature('问题反馈') },
    { icon: Headphones, label: '添加企微', action: () => onFeature('添加企微') },
    { icon: BookOpen, label: '使用说明', action: () => onFeature('使用说明') },
    { icon: Settings, label: '设置', action: onSettings }
  ];
  return (
    <main className="page profile-page profile-page--legacy" id="main-content">
      <section className="legacy-profile-card">
        <div className="legacy-profile-card__identity">
          <button type="button" className="legacy-avatar" onClick={() => onFeature('编辑资料')} aria-label="查看或编辑资料">
            <img src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200&h=200" alt="沐小六的头像" />
          </button>
          <div><h1>沐小六</h1><button className="legacy-profile-level" type="button" onClick={onLevel} aria-label={`查看环球等级，当前 LV.${countryLevel.level}，最高 LV.${countryLevel.maxLevel}`}><span>LV.{countryLevel.level}</span><strong>/ {countryLevel.maxLevel}</strong><ChevronRight /></button></div>
          <div className="legacy-profile-actions" aria-label="个人资料操作">
            <button type="button" onClick={() => onFeature('消息')} aria-label="消息"><Mail /></button>
            <button type="button" onClick={() => onFeature('编辑资料')} aria-label="编辑资料"><SquarePen /></button>
          </div>
        </div>
        <div className="legacy-profile-stats">
          {profileStats.map(item => <div key={item.label}><strong>{item.value}{item.unit && <small>{item.unit}</small>}</strong><span>{item.label}</span></div>)}
        </div>
      </section>
      <section className="legacy-collection-actions" aria-label="城市收藏">
        <button className="legacy-collection-action legacy-collection-action--cards" type="button" onClick={() => onFeature('城市卡片')}>
          <span className="legacy-collection-action__icon" aria-hidden="true"><Map /></span>
          <span className="legacy-collection-action__copy"><strong>城市卡片</strong><b>收藏跑过的城市</b></span>
          <ChevronRight aria-hidden="true" />
        </button>
        <button className="legacy-collection-action legacy-collection-action--medals" type="button" onClick={() => onFeature('景点勋章')}>
          <span className="legacy-collection-action__icon" aria-hidden="true"><Medal /></span>
          <span className="legacy-collection-action__copy"><strong>景点勋章</strong><b>记录发现的景点</b></span>
          <ChevronRight aria-hidden="true" />
        </button>
      </section>
      <section className="legacy-menu" aria-label="个人功能">
        {menuItems.map(item => {
          const Icon = item.icon;
          return <button type="button" key={item.label} onClick={item.action}><span className="legacy-menu__icon"><Icon /></span><strong>{item.label}</strong><ChevronRight /></button>;
        })}
      </section>
    </main>
  );
}

function FirstCitySelectionPage({ selectedId, onSelect, onContinue }: { selectedId: string | null; onSelect: (cityId: string | null) => void; onContinue: () => void }) {
  const selectableCities = JOURNEY_CITY_SEQUENCE.filter(city => hasPublishedCityRoutes(city.id));
  const batchSize = 6;
  const batchCount = Math.ceil(selectableCities.length / batchSize);
  const [batchIndex, setBatchIndex] = useState(0);
  const batchStart = batchIndex * batchSize;
  const starterCities = Array.from({ length: Math.min(batchSize, selectableCities.length) }, (_, offset) => selectableCities[(batchStart + offset) % selectableCities.length]);
  const selectedCity = selectedId ? getJourneyCity(selectedId) : undefined;
  const showNextBatch = () => {
    setBatchIndex(index => (index + 1) % batchCount);
    onSelect(null);
  };
  return (
    <main className="first-city-page" id="main-content">
      <header className="first-city-hero">
        <span><Compass />首次启程</span>
        <h1>从哪座城市出发？</h1>
        <p>选择你的第一站，城市路线将从第 1 段开始依次解锁。</p>
      </header>
      <section className="first-city-picker" aria-labelledby="first-city-title">
        <div className="first-city-picker__heading">
          <div><h2 id="first-city-title">选择第一站</h2><p>之后可在世界页继续探索其他城市</p></div>
          <div className="first-city-picker__actions">
            <button type="button" onClick={showNextBatch} aria-label="换一批推荐城市"><RotateCcw />换一批</button>
          </div>
        </div>
        <div className="first-city-grid">
          {starterCities.map((item, index) => {
            const selected = item.id === selectedId;
            const totals = getCityPlanTotals(item.id);
            return (
              <button
                className={`first-city-card${selected ? ' is-selected' : ''}`}
                type="button"
                key={item.id}
                aria-pressed={selected}
                onClick={() => onSelect(item.id)}
                style={{ ...cityStyle(item), '--city-choice-index': index } as CSSProperties}
              >
                <img src={resolveCityCover(cityImageSource(item), 'grid')} alt="" aria-hidden="true" decoding="async"
                  loading={index < 4 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'auto'} />
                <span className="first-city-card__shade" aria-hidden="true" />
                <span className="first-city-card__number">{String(index + 1).padStart(2, '0')}</span>
                {selected && <span className="first-city-card__check" aria-hidden="true"><Check /></span>}
                <span className="first-city-card__copy">
                  <strong>{item.name}</strong>
                  <small>{item.englishName}</small>
                  <b><Route />10 段路线 · {totals.distanceKm.toFixed(1)} km</b>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <footer className="first-city-footer">
        <button className="primary-button" type="button" disabled={!selectedCity} onClick={onContinue}>
          {selectedCity ? `从${selectedCity.name}出发` : '请选择一座城市'} <ArrowRight />
        </button>
      </footer>
    </main>
  );
}

function FirstJourneyIntroPage({ onStart }: { onStart: () => void }) {
  const previewCities = ['tokyo', 'paris', 'new-york']
    .map(cityId => getJourneyCity(cityId))
    .filter((city): city is JourneyCity => Boolean(city));

  return (
    <main className="first-journey-intro" id="main-content">
      <div className="first-journey-intro__glow" aria-hidden="true" />
      <header className="first-journey-intro__header">
        <span className="first-journey-intro__brand">
          <span className="first-journey-intro__brand-mark"><i aria-hidden="true" />MV</span>
          <span className="first-journey-intro__wordmark"><strong>木卫六</strong><small>MOVEVI</small></span>
        </span>
      </header>

      <section className="first-journey-intro__visual" aria-label="在运动中探索世界城市">
        <div className="first-journey-intro__orbit" aria-hidden="true">
          <span /><i /><b><Globe2 /></b>
        </div>
        <div className="first-journey-intro__city-stack" aria-hidden="true">
          {previewCities.map((city, index) => (
            <figure key={city.id} style={{ '--intro-city-index': index } as CSSProperties}>
              <img src={cityImageFor(city)} alt="" decoding="async" loading="eager"
                fetchPriority={index === 0 ? 'high' : 'auto'} />
              <figcaption><MapPin />{city.name}</figcaption>
            </figure>
          ))}
        </div>
        <span className="first-journey-intro__route-dot first-journey-intro__route-dot--one" aria-hidden="true" />
        <span className="first-journey-intro__route-dot first-journey-intro__route-dot--two" aria-hidden="true" />
      </section>

      <section className="first-journey-intro__copy">
        <p><Sparkles />你的环球运动旅程</p>
        <h1>让你足不出户<br />跑遍全球</h1>
        <span>选择一座城市作为起点，在运动中解锁路线、探索景点，留下属于你的城市足迹。</span>
      </section>

      <div className="first-journey-intro__features" aria-label="旅程特色">
        <span><Route /><b>城市路线</b></span>
        <span><MapPin /><b>沿途景点</b></span>
        <span><Footprints /><b>运动记录</b></span>
      </div>

      <footer className="first-journey-intro__footer">
        <button className="primary-button" type="button" onClick={onStart}>
          开启运动之旅 <ArrowRight />
        </button>
      </footer>
    </main>
  );
}

function CurrentJourneyDialog({ city, completedRoutes, onContinue, onReselect }: { city: JourneyCity; completedRoutes: number; onContinue: () => void; onReselect: () => void }) {
  const progress = Math.min(10, Math.max(0, completedRoutes));

  return (
    <motion.div
      className="current-journey-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="current-journey-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.section
        className="current-journey-dialog__panel"
        initial={{ opacity: 0, y: 28, scale: .97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: .98 }}
        transition={{ type: 'spring', damping: 26, stiffness: 320 }}
      >
        <header className="current-journey-dialog__header">
          <span><Navigation />继续旅程</span>
          <h2 id="current-journey-title">你有一座城市正在探索</h2>
          <p>已为你选中上次的运动城市，可以从当前进度继续。</p>
        </header>

        <div className="current-journey-card is-selected" style={cityStyle(city)}>
          <img src={cityImageFor(city)} alt="" aria-hidden="true" decoding="async" fetchPriority="high" />
          <span className="current-journey-card__shade" aria-hidden="true" />
          <span className="current-journey-card__selected"><Check />已选择</span>
          <div className="current-journey-card__copy">
            <span>正在探索</span>
            <strong>{city.name}</strong>
            <small>{city.countryName} · {city.englishName}</small>
          </div>
          <div className="current-journey-card__progress">
            <span><b>{progress}</b>/10 路线</span>
            <i aria-hidden="true"><b style={{ width: `${progress * 10}%` }} /></i>
          </div>
        </div>

        <div className="current-journey-dialog__actions">
          <button className="primary-button" type="button" onClick={onContinue} autoFocus>
            继续当前城市 <ArrowRight />
          </button>
          <button className="current-journey-dialog__reselect" type="button" onClick={onReselect}>
            <RotateCcw />重新选择城市
          </button>
        </div>
      </motion.section>
    </motion.div>
  );
}

function FirstJourneyExperience({ selectedId, currentCity, currentCityCompletedRoutes, hasExistingJourney, onSelect, onContinue, onResume }: {
  selectedId: string | null;
  currentCity: JourneyCity;
  currentCityCompletedRoutes: number;
  hasExistingJourney: boolean;
  onSelect: (cityId: string | null) => void;
  onContinue: () => void;
  onResume: () => void;
}) {
  const [stage, setStage] = useState<'intro' | 'resume' | 'choose'>('intro');
  const isChoosingCity = stage === 'choose';
  const startJourney = () => setStage(hasExistingJourney ? 'resume' : 'choose');
  const reselectCity = () => {
    onSelect(null);
    setStage('choose');
  };

  return (
    <div className="first-journey-stage">
      <div className={`first-journey-flip${isChoosingCity ? ' is-flipped' : ''}`}>
        <div className="first-journey-face first-journey-face--front" aria-hidden={stage !== 'intro'}>
          <FirstJourneyIntroPage onStart={startJourney} />
        </div>
        <div className="first-journey-face first-journey-face--back" aria-hidden={!isChoosingCity}>
          <FirstCitySelectionPage selectedId={selectedId} onSelect={onSelect} onContinue={onContinue} />
        </div>
      </div>
      <AnimatePresence>
        {stage === 'resume' && (
          <CurrentJourneyDialog city={currentCity} completedRoutes={currentCityCompletedRoutes} onContinue={onResume} onReselect={reselectCity} />
        )}
      </AnimatePresence>
    </div>
  );
}

type PrimaryTab = 'home' | 'world' | 'activity' | 'profile';

function BottomNavigation({ active, onChange }: { active: PrimaryTab; onChange: (tab: PrimaryTab) => void }) {
  const items = [
    { id: 'home' as const, label: '首页', icon: Compass },
    { id: 'world' as const, label: '世界', icon: Globe2 },
    { id: 'activity' as const, label: '福利', icon: CalendarDays },
    { id: 'profile' as const, label: '我的', icon: UserRound }
  ];
  const gesture = useRef<{ id: number; x: number; getPosition: (x: number) => number } | null>(null);
  const suppressClick = useRef(false);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const position = dragPosition ?? items.findIndex(item => item.id === active);

  function startSlide(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (!event.isPrimary || event.button !== 0) return;
    const button = event.currentTarget;
    const { width } = button.getBoundingClientRect();
    const x = event.clientX;
    button.setPointerCapture(event.pointerId);
    suppressClick.current = false;
    gesture.current = {
      id: event.pointerId, x,
      getPosition: clientX => Math.max(0, Math.min(items.length - 1, index + (clientX - x) / width))
    };
  }

  function slide(event: PointerEvent<HTMLElement>) {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId || !event.buttons) return;
    if (!suppressClick.current && Math.abs(event.clientX - start.x) < 6) return;
    suppressClick.current = true;
    setDragPosition(start.getPosition(event.clientX));
  }

  function finishSlide(event: PointerEvent<HTMLElement>) {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    gesture.current = null;
    setDragPosition(null);
    if (event.type !== 'pointerup' || !suppressClick.current) return;
    const { top, bottom } = event.currentTarget.getBoundingClientRect();
    const next = items[Math.round(start.getPosition(event.clientX))].id;
    if (event.clientY >= top - 24 && event.clientY <= bottom + 24 && next !== active) onChange(next);
  }

  return (
    <nav
      className={`bottom-nav${active === 'activity' ? ' bottom-nav--benefits' : ''}`}
      aria-label="主要导航"
      data-sliding={dragPosition !== null || undefined}
      onPointerMove={slide}
      onPointerUp={finishSlide}
      onPointerCancel={finishSlide}
      onLostPointerCapture={finishSlide}
    >
      <span className="bottom-nav__lens" aria-hidden="true" style={{ translate: `${position * 100}%` }} />
      {items.map((item, index) => {
        const Icon = item.icon;
        const selected = active === item.id;
        const showRewardBadge = item.id === 'activity' && !selected;
        return (
          <button
            key={item.id}
            type="button"
            className={Math.round(position) === index ? 'is-active' : ''}
            aria-current={selected ? 'page' : undefined}
            onPointerDown={event => startSlide(event, index)}
            onClick={event => {
              // A captured drag also clicks its starting button. Keep keyboard activation independent.
              if (!event.detail || !suppressClick.current) onChange(item.id);
            }}
          >
            <span><Icon aria-hidden="true" />{showRewardBadge && <b className="bottom-nav__reward-badge" aria-hidden="true">领奖励</b>}</span><small>{item.label}</small>
          </button>
        );
      })}
    </nav>
  );
}

function UtilityPanel({ mode, deviceConnected, manualReducedMotion, onToggleDevice, onToggleMotion, onReset, onClose }: { mode: 'device' | 'profile'; deviceConnected: boolean; manualReducedMotion: boolean; onToggleDevice: () => void; onToggleMotion: () => void; onReset: () => void; onClose: () => void }) {
  return (
    <Modal labelId="utility-title" onClose={onClose} className="utility-panel">
      <header className="sheet-header"><div><span>{mode === 'device' ? 'Device' : 'Account'}</span><h2 id="utility-title">{mode === 'device' ? '我的设备' : '个人与设置'}</h2></div><button className="icon-button icon-button--paper" type="button" onClick={onClose} aria-label="关闭面板"><X /></button></header>
      {mode === 'device' ? <><section className={`device-card ${deviceConnected ? 'is-online' : ''}`}><div className="device-card__icon"><TreadmillIcon connected={deviceConnected} /></div><div><strong>MOVEVI Runner S1</strong><span>{deviceConnected ? '已连接 · 信号良好' : '当前未连接'}</span></div><i /></section><button className="secondary-button" type="button" onClick={onToggleDevice}>{deviceConnected ? '断开设备' : '连接设备'}</button><div className="help-note"><CircleHelp /><p><strong>连接遇到问题？</strong><span>确认跑步机已开机，并让手机靠近设备。</span></p></div></> : <><section className="account-card"><span className="account-avatar">沐</span><div><strong>沐小六</strong><small>MOVEVI ID · MV-3026</small></div></section><div className="settings-list"><div><Settings /><span><strong>减少动效</strong><small>直接呈现旅程结果</small></span><button className={`switch ${manualReducedMotion ? 'is-on' : ''}`} type="button" onClick={onToggleMotion} aria-pressed={manualReducedMotion}><i /></button></div><div><Headphones /><span><strong>帮助与反馈</strong><small>设备连接、跑步与账号问题</small></span><ArrowRight /></div><button type="button" onClick={onReset}><RotateCcw /><span><strong>恢复演示状态</strong><small>重置城市进度与新手任务</small></span><ArrowRight /></button></div></>}
    </Modal>
  );
}

export default function JourneyApp() {
  const runMusicRef = useRef<HTMLAudioElement>(null);
  const startRunMedia = (track = defaultRunExperience.track) => {
    const audio = runMusicRef.current;
    if (audio && track) {
      const source = `${import.meta.env.BASE_URL}audio/${track.file}`;
      if (audio.getAttribute('src') === source) audio.currentTime = 0;
      else audio.src = source;
      void audio.play().catch(() => {
        // The playback screen can retry music if autoplay is blocked.
      });
    }
  };
  const {enabled:puzzleDemo,openOnLoad:puzzleDeepLink}=getPuzzlePreviewMode(window.location.search);
  const coinRewards = useCoinRewards(new URLSearchParams(window.location.search).get('coinDemo') === '1');
  const [coinReceipt, setCoinReceipt] = useState<{ id: string; coins: number } | null>(null);
  useEffect(() => {
    if (!coinReceipt) return;
    const timer = window.setTimeout(() => setCoinReceipt(null), 2800);
    return () => window.clearTimeout(timer);
  }, [coinReceipt]);
  const dailyExercise = useDailyExercise(puzzleDemo);
  const [dailyGoalOpen, setDailyGoalOpen] = useState(false);
  const persistFirstCityRewards = import.meta.env.DEV;
  const [firstCityInitial] = useState(() => {
    if (!persistFirstCityRewards) return emptyFirstCityRewards();
    const saved = loadFirstCityRewards();
    return { ...saved, achievedTaskIds:saved.achievedTaskIds.filter(id => id === 'firstCity') };
  });
  const firstCityReturnRef = useRef(false);
  const firstCityPreviewTaskRef = useRef<'activation' | 'firstRoute' | null>(null);
  const exerciseSessionId = useRef<string | null>(null);
  const recordCompletedExercise = (result: RunResult) => {
    const id = exerciseSessionId.current;
    if (!id) return;
    exerciseSessionId.current = null;
    dailyExercise.record(id, result);
  };
  const [state, dispatch] = useReducer(journeyReducer, firstCityInitial, restoreFirstCityJourney);
  // Keep onboarding available in code while the preview opens directly on home.
  const [isFirstUse, setIsFirstUse] = useState(false);
  const [firstCityChoiceId, setFirstCityChoiceId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PrimaryTab>('home');
  const [homeCityId, setHomeCityId] = useState(state.currentCityId);
  const homeMapView = useRef<MapView | null>(null);
  const [homeOverview, setHomeOverview] = useState<HomeOverview | null>(null);
  const [cityListOpen, setCityListOpen] = useState(false);
  const [routeCityId, setRouteCityId] = useState<string | null>(null);
  const [recommendationsOpen, setRecommendationsOpen] = useState(false);
  const [scenePickerOpen, setScenePickerOpen] = useState(false);
  const aiButtonRef = useRef<HTMLButtonElement>(null);
  const [aiSession, setAiWorkout] = useState<AiWorkoutSession | null>(null);
  const aiWorkout = ENABLE_AI_WORKOUT ? aiSession : null;
  const [savedWorkoutPlan, setSavedWorkoutPlan] = useState<WorkoutPlan>();
  const [selectedScene, setSelectedScene] = useState<RunSceneMode | null>(null);
  const sceneModeId = aiWorkout ? aiWorkout.plan?.modeId ?? aiWorkout.selectedRoute?.modeId : selectedScene?.id;
  const workoutTarget = aiWorkout?.plan?.weeks[aiWorkout.weekIndex ?? 0]?.target;
  const [showSceneRefreshGuide, setShowSceneRefreshGuide] = useState(true);
  useEffect(() => {
    if (!selectedScene || !showSceneRefreshGuide) return;
    const timer = window.setTimeout(() => setShowSceneRefreshGuide(false), 4200);
    return () => window.clearTimeout(timer);
  }, [selectedScene, showSceneRefreshGuide]);
  const [sceneRoute, setSceneRoute] = useState<{ entry: SceneContent; route: JourneyRoute } | null>(null);
  const [mileageRoute, setMileageRoute] = useState<{ route: JourneyRoute; image: string; entry?: SceneContent; modeId?: string } | null>(null);
  const mileageScroll = useRef<{ teamId?: string; top: number }>();
  const recommendationScrollTop = useRef(0);
  const sceneScrollTop = useRef(0);
  const lastPreviewLead = useRef<string | undefined>(undefined);
  const recommendationDay = exerciseDay();
  const recommendations = getDailyRouteRecommendations(recommendationDay);
  const [newCityIds, setNewCityIds] = useState(() => PUBLISHED_CITY_IDS.slice(-1));
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [runningRoute, setRunningRoute] = useState<{ route: JourneyRoute; countsForJourney: boolean; scene?: SceneContent; categoryLabel?: string; musicTrack?: RunMusicTrack; speed?: RunSpeed; teamRun?: MileageRunSession } | null>(null);
  const [utilityMode, setUtilityMode] = useState<'device' | 'profile' | null>(null);
  const [deviceConnected, setDeviceConnected] = useState(false);
  const [startupConnectionSucceeded, setStartupConnectionSucceeded] = useState(false);
  const [deviceConnectionAcknowledged, setDeviceConnectionAcknowledged] = useState(false);
  const [manualReducedMotion, setManualReducedMotion] = useState(false);
  const [notice, setToastNotice] = useState<{ message: string; placement?: 'centered' | 'above-nav' } | null>(null);
  const setNotice = (message: string, placement?: 'centered' | 'above-nav') => {
    setToastNotice(message ? { message, placement } : null);
  };
  const showBenefitsToast = (message: string) => setNotice(message, 'above-nav');
  const [legacyFeature, setLegacyFeature] = useState<LegacyFeature | null>(puzzleDeepLink?'teamRelay':null);
  const mileageTeam = useMileageTeam(puzzleDemo&&legacyFeature==='teamRelay');
  useEffect(()=>{
    const grants=mileageTeam.snapshot?.grants;
    if(grants?.some(grant=>!coinRewards.ledger.some(entry=>entry.id===mileageGrantId(grant.teamId)))){
      void coinRewards.syncMileageGrants(grants);
    }
  },[mileageTeam.snapshot?.grants,coinRewards.ledger]);
  const [activityRoute, setActivityRoute] = useState<ActivityRouteTarget | null>(null);
  const [runningActivityRoute, setRunningActivityRoute] = useState<ActivityRouteTarget | null>(null);
  const [medleySelectedRouteIds, setMedleySelectedRouteIds] = useState<string[]>([]);
  const [medleyCompletedRouteIds, setMedleyCompletedRouteIds] = useState<string[]>([]);
  const [medleyLotteryChances, setMedleyLotteryChances] = useState(5);
  const [medleyDrawHistory, setMedleyDrawHistory] = useState<number[]>([]);
  const [medleyShareBonusClaimed, setMedleyShareBonusClaimed] = useState(false);
  const [medleyActivityStarted, setMedleyActivityStarted] = useState(false);
  const [medleyCompletionRewardClaimed, setMedleyCompletionRewardClaimed] = useState(false);
  const puzzleSession = useRef<{ id: string; teamId: string; startedAt: number; slot: number; route: PuzzleRoute } | null>(null);
  const relayCities = [...new Set([state.currentCityId, ...state.completedCityIds])].map(getJourneyCity)
    .filter((c): c is JourneyCity => !!c && hasPublishedCityRoutes(c.id)).map(c => ({id:c.id,name:c.name,image:cityImageFor(c)}));
  const cityRelayRoutes: PuzzleRoute[] = relayCities.flatMap(c => getJourneyCity(c.id)!.routes
    .filter(r => getRouteStatus(state,c.id,r.id) !== 'locked').map(r => ({ ...c, routeId:r.id, routeIndex:r.order,
      title:r.name, image:getRouteCover(c.name,r.order)?.src || c.image, distanceKm:r.distanceKm, minutes:r.durationMinutes })));
  const puzzleCities = [...relayCities, ...PUZZLE_SCENES.cities];
  const puzzleRoutes = [...cityRelayRoutes, ...PUZZLE_SCENES.routes];
  const mileageChoices: MileageChoice[] = [...MILEAGE_MODE_CHOICES, ...relayCities.flatMap(city=>{
    const routes=cityRelayRoutes.filter(route=>route.id===city.id);
    return routes.length?[{ ...city,kind:'city' as const,routes }]:[];
  })];
  const puzzle = usePuzzleTeam(puzzleDemo,puzzleCities.filter(c=>puzzleRoutes.some(r=>r.id===c.id)));
  const firstCityRewards = useFirstCityRewards(firstCityInitial, state, deviceConnected, !isFirstUse, persistFirstCityRewards, coinRewards);
  const rewardCity = getJourneyCity(firstCityRewards.state.firstCityId ?? state.currentCityId)!;
  const systemReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(systemReducedMotion || manualReducedMotion);
  const currentCity = getJourneyCity(state.currentCityId)!;
  const currentCityCompletedRoutes = getCompletedRouteIds(state, state.currentCityId).length;
  const hasExistingJourney = currentCityCompletedRoutes > 0 || state.completedCityIds.length > 0;
  const homeCity = getJourneyCity(homeCityId) ?? currentCity;
  const totals = getJourneyTotals(state);
  const countryLevel = getCountryLevelProgress(state);
  const candidateCities = useMemo(() => getNextCityIds(state).map(id => getJourneyCity(id)!), [state]);
  const canChooseNext = candidateCities.length > 0;

  const connectPreviewDevice = ({ silent = false } = {}) => {
    setDeviceConnected(true);
    setStartupConnectionSucceeded(true);
    setDeviceConnectionAcknowledged(silent);
  };

  useEffect(() => {
    if (state.currentPage !== 'travel' || !state.pendingNextCityId) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'ARRIVE_NEXT_CITY' });
      setActiveTab('home');
    }, reduceMotion ? 250 : 2200);
    return () => window.clearTimeout(timer);
  }, [reduceMotion, state.currentPage, state.pendingNextCityId]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setToastNotice(null), 1800);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    homeMapView.current = null;
    setHomeCityId(state.currentCityId);
    setHomeOverview(null);
  }, [state.currentCityId]);
  useEffect(() => {
    if (!routeCityId) return;
    setNewCityIds(ids => ids.includes(routeCityId) ? ids.filter(id => id !== routeCityId) : ids);
  }, [routeCityId]);

  const openCity = useCallback((cityId: string) => {
    void CityRoutesView.preload();
    const destination = getJourneyCity(cityId);
    if (destination) {
      void warmImagePreviewPack(cityId);
      void warmSceneImage(resolveCityCover(cityImageSource(destination), 'cover'), 'high');
      // Warm only the routes the user is about to see, not the whole city.
      for (const route of getCityRouteSequence(destination).slice(0, 2)) {
        const cover = resolveRecommendationCover(getRouteCover(destination.name, route.order)?.src, 'list');
        if (cover) void warmSceneImage(cover, 'low');
      }
    }
    setRecommendationsOpen(false);
    setSelectedRouteId(null); setRouteCityId(cityId);
  }, []);
  const continueCurrentJourney = () => {
    setRecommendationsOpen(false);
    setSelectedScene(null);
    setSelectedRouteId(null);
    if (isJourneyCityComplete(state)) {
      setRouteCityId(null);
      setActiveTab('home');
      setHomeCityId(routeCityId ?? state.currentCityId);
      dispatch({ type: 'NAVIGATE', page: 'cityComplete' });
    } else {
      setRouteCityId(state.currentCityId);
    }
  };
  const openRecommendations = () => {
    const featured = recommendations[0];
    const featuredCover = featured && resolveRecommendationCover(getRouteCover(featured.city.name, featured.route.order)?.src, 'feature');
    if (featuredCover) {
      const preload = new Image();
      preload.fetchPriority = 'high';
      preload.referrerPolicy = 'no-referrer';
      preload.src = featuredCover;
    }
    recommendationScrollTop.current = 0;
    setRouteCityId(null);
    setSelectedRouteId(null);
    setRecommendationsOpen(true);
  };
  const openRecommendedRoute = (route: JourneyRoute, position: number) => {
    const { cityId, id:routeId } = route;
    const cover = resolveRecommendationCover(getRouteCover(getJourneyCity(cityId)?.name ?? '', route.order)?.src, 'feature');
    if (cover) void warmSceneImage(cover, 'high');
    recommendationScrollTop.current = position;
    const cityStatus = getCityStatus(state, cityId);
    if ((cityStatus === 'current' || cityStatus === 'completed') && getRouteStatus(state, cityId, routeId) === 'discoverable') {
      dispatch({ type:'REVEAL_ROUTE', cityId, routeId });
    }
    setRecommendationsOpen(true);
    setRouteCityId(cityId);
    setSelectedRouteId(routeId);
  };
  const openRunScenes = () => {
    void warmImagePreviewPack('__scenes');
    setScenePickerOpen(true);
  };
  const closeRunScenes = () => setScenePickerOpen(false);
  const selectRunScene = (choice: RunSceneChoice | null) => {
    let scene: RunSceneMode | null = null;
    if (choice) {
      if ('entries' in choice) {
        scene = choice;
      } else {
        scene = chooseRunScenePreview(choice, lastPreviewLead.current);
        if (scene) lastPreviewLead.current = scene.entries[0].image;
      }
    }
    if (scene?.id !== selectedScene?.id || scene?.entries !== selectedScene?.entries) {
      sceneScrollTop.current = 0;
    }
    if (scene) {
      const cover = RUN_SCENE_SIDEBAR_TAGS.find(tag => tag.mode.id === scene.id)?.cover;
      if (cover) void warmScenePoster(cover, 'high');
      void Promise.allSettled(warmSceneRouteImages(scene.entries.slice(0, 3)));
    }
    setAiWorkout(null);
    setSelectedScene(scene);
    closeRunScenes();
  };
  const refreshSceneRoutes = useCallback((scene: RunSceneMode, entries: RunSceneMode['entries']) => {
    setShowSceneRefreshGuide(false);
    setSelectedScene(current => current === scene ? { ...current, entries } : current);
  }, []);
  const openCityRoutesFromList = (cityId: string) => {
    setCityListOpen(false);
    openCity(cityId);
  };
  const openLegacyRoute = (routeIndex: number) => {
    const cityForRoutes = routeCityId ? getJourneyCity(routeCityId) : undefined;
    if (!cityForRoutes) return;
    const route = cityForRoutes.routes[routeIndex - 1];
    if (!route) return;
    const cover = resolveRecommendationCover(getRouteCover(cityForRoutes.name, routeIndex)?.src, 'feature');
    if (cover) void warmSceneImage(cover, 'high');
    const status = getRouteStatus(state, cityForRoutes.id, route.id);
    if (status === 'discoverable' && ['current', 'completed'].includes(getCityStatus(state, cityForRoutes.id))) {
      dispatch({ type: 'REVEAL_ROUTE', cityId: cityForRoutes.id, routeId: route.id });
    }
    setSelectedRouteId(route.id);
  };
  const handleRouteSelect = (route: JourneyRoute) => {
    const status = getRouteStatus(state, route.cityId, route.id);
    if (status === 'discoverable') { dispatch({ type: 'REVEAL_ROUTE', cityId: route.cityId, routeId: route.id }); setNotice(`${route.name}，已揭晓`); return; }
    if (status === 'revealed' || status === 'completed') setSelectedRouteId(route.id);
  };
  const startRun = (route: JourneyRoute, {
    fromRecommendation = false, scene, modeId = scene ? sceneModeId : undefined, speed,
  }: { fromRecommendation?: boolean; scene?: SceneContent; modeId?: string; speed?: RunSpeed } = {}) => {
    const cityStatus = getCityStatus(state, route.cityId);
    const routeStatus = getRouteStatus(state, route.cityId, route.id);
    const countsForJourney = (cityStatus === 'current' || cityStatus === 'completed')
      && routeStatus !== 'locked';
    if (!countsForJourney && !scene?.preview && !((fromRecommendation || scene) && hasPublishedCityRoutes(route.cityId))) return;
    if (countsForJourney && routeStatus === 'discoverable') dispatch({ type: 'REVEAL_ROUTE', cityId: route.cityId, routeId: route.id });
    exerciseSessionId.current = `run-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
    const teamRun=puzzleDemo?mileageTeam.startRun({cityId:route.cityId,routeId:route.id,modeId}):undefined;
    const { track, smartSpeed } = getRunModeExperience(modeId);
    const runningSpeed: RunSpeed | undefined = speed?.mode === 'smart' && !speed.profile && smartSpeed ? { ...speed, profile: smartSpeed.profile } : speed;
    startRunMedia(track);
    // Don't interrupt the route result with a delayed connection prompt upon returning home.
    if (!deviceConnected) connectPreviewDevice({ silent: !scene && !fromRecommendation && !mileageRoute });
    const categoryLabel = modeId ? (selectedScene?.id === modeId ? selectedScene.label : findMileageMode(modeId)?.label) : undefined;
    setRunningRoute({ route, countsForJourney, scene, categoryLabel, musicTrack: track, speed: runningSpeed, teamRun });
    setSceneRoute(null);
    setRouteCityId(null);
  };
  const startSelectedRoute = () => {
    if (!routeCityId || !selectedRouteId) return;
    const route = getJourneyRoute(routeCityId, selectedRouteId);
    if (!route) return;
    startRun(route, { fromRecommendation: recommendationsOpen });
  };
  const coinWorkoutFor = (route: JourneyRoute | undefined, evidence: CoinExerciseEvidence, mileageOnly = false) => {
    if (!route || !exerciseSessionId.current) return;
    return {
      ...evidence, id: exerciseSessionId.current, cityId: route.cityId, routeId: route.id,
      routeName: route.name, plannedMeters: mileageOnly ? 0 : Math.round(route.distanceKm * 1000),
    };
  };
  const saveRunCoins = (route?: JourneyRoute, evidence?: CoinExerciseEvidence, mileageOnly = false) => {
    const workout = evidence && coinWorkoutFor(route, evidence, mileageOnly);
    if (!workout) return;
    const entry = coinRewards.record(workout);
    if (entry) {
      const coins = entry.reward.mileage + entry.reward.route;
      if (coins > 0) setCoinReceipt({ id: entry.id, coins });
    }
    return { workout, saved: !!entry };
  };
  const runCoinRewards = (route?: JourneyRoute) => ({
    demo: coinRewards.demo,
    tracking: !!route && coinRewards.trackWorkouts,
  });
  const completeRun = (result: RunResult, evidence?: CoinExerciseEvidence, routeCompleted?: boolean) => {
    if (!runningRoute || !exerciseSessionId.current) return;
    const { route, scene, teamRun } = runningRoute;
    const fromMileageTeam = !!mileageRoute;
    setMileageRoute(null);
    const plan = aiWorkout?.plan;
    if (plan && aiWorkout.trainingDate) {
      const updated = finishWorkoutDay(plan, aiWorkout.trainingDate, result.durationSeconds);
      if (updated !== plan) {
        setAiWorkout({ ...aiWorkout, plan: updated });
        setSavedWorkoutPlan(saved => saved?.createdAt === plan.createdAt ? updated : saved);
      }
    } else setAiWorkout(null);
    if(teamRun&&evidence?.source==='playback'&&evidence.teamMeters)void mileageTeam.finishRun(teamRun,evidence.teamMeters);
    const coinResult = saveRunCoins(route, evidence, !!scene?.preview);
    recordCompletedExercise(result);
    if (plan && (!routeCompleted || !runningRoute.countsForJourney)) {
      setRunningRoute(null);
      setSelectedRouteId(null);
      return;
    }
    if (coinResult && evidence?.source !== 'playback' && !isCoinRouteComplete(coinResult.workout)) {
      setRunningRoute(null);
      setSelectedRouteId(null);
      setRouteCityId(recommendationsOpen || scene || fromMileageTeam ? null : route.cityId);
      setNotice(coinResult.saved ? '运动已结算，金币进度已更新' : '运动已结算，金币记录保存失败');
      return;
    }
    if (!runningRoute.countsForJourney) {
      setRunningRoute(null);
      setSelectedRouteId(null);
      setNotice('运动已完成，已计入今日运动');
      return;
    }
    firstCityRewards.completeRoute(route.cityId, route.id);
    const completedRoutes = getCompletedRouteIds(state, route.cityId);
    const alreadyCompleted = completedRoutes.includes(route.id);
    const completedAfterRun = completedRoutes.length + (alreadyCompleted ? 0 : 1);
    const willCompleteCurrentCity = route.cityId === currentCity.id && !alreadyCompleted && !isJourneyCityComplete(state)
      && currentCity.routes.every(item => item.id === route.id || completedRoutes.includes(item.id));
    const completedCityId = route.cityId;
    dispatch({ type: 'COMPLETE_ROUTE', cityId: route.cityId, routeId: route.id, result });
    setRunningRoute(null);
    setSelectedRouteId(null);
    if (firstCityReturnRef.current) {
      firstCityReturnRef.current = false;
      firstCityPreviewTaskRef.current = null;
      setRouteCityId(null);
      setLegacyFeature('firstCityRewards');
      dispatch({ type:'NAVIGATE', page:'home' });
      setNotice(willCompleteCurrentCity ? `首座城市已完成，可领取 ${formatRewardCoins(FIRST_CITY_REWARDS.firstCity)}` : '路线已完成，首城进度已更新');
      return;
    }
    if (willCompleteCurrentCity) {
      // COMPLETE_ROUTE takes us directly to the picker. Keep the completed city
      // active until the user explicitly confirms a new destination.
      if (fromMileageTeam) setLegacyFeature(null);
      setRecommendationsOpen(false);
      setRouteCityId(null);
      setSelectedScene(null);
      setAiWorkout(null);
      setActiveTab('home');
      setHomeCityId(state.currentCityId);
      setDeviceConnectionAcknowledged(true);
      setToastNotice(null);
    } else {
      dispatch({ type: 'NAVIGATE', page: 'home' });
      setRouteCityId(recommendationsOpen || scene || fromMileageTeam ? null : completedCityId);
      if (!alreadyCompleted && completedAfterRun < currentCity.routes.length) setNotice(`路线 ${String(completedAfterRun + 1).padStart(2, '0')} 已解锁`);
    }
  };
  const resetDemo = () => {
    setSavedWorkoutPlan(undefined);
    setAiWorkout(null);
    setSceneRoute(null);
    firstCityReturnRef.current = false; firstCityRewards.reset(); firstCityPreviewTaskRef.current = null;
    setDeviceConnected(false); setStartupConnectionSucceeded(false); setDeviceConnectionAcknowledged(false);
    setLegacyFeature(null); dispatch({ type: 'RESET_DEMO' }); setActiveTab('home'); setHomeCityId('tokyo');
    setCityListOpen(false); setUtilityMode(null); setRouteCityId(null); setSelectedRouteId(null); setRunningRoute(null);
    setRecommendationsOpen(false); setSelectedScene(null); setNotice('演示状态已恢复');
  };
  const startFirstJourney = () => {
    if (!firstCityChoiceId || !getJourneyCity(firstCityChoiceId)) return;
    if (firstCityRewards.state.firstCityId && firstCityRewards.state.firstCityId !== firstCityChoiceId && !firstCityRewards.state.achievedTaskIds.includes('firstCity')) {
      setIsFirstUse(false);
      setNotice(`请先完成${rewardCity.name}，再选择下一座城市`);
      return;
    }
    const initialJourney = createPrototypeJourneyState(firstCityChoiceId);
    firstCityRewards.bind(firstCityChoiceId, getCompletedRouteIds(initialJourney, firstCityChoiceId));
    dispatch({ type: 'START_JOURNEY', cityId: firstCityChoiceId });
    setHomeCityId(firstCityChoiceId);
    setActiveTab('home');
    setIsFirstUse(false);
    setNotice(`${getJourneyCity(firstCityChoiceId)?.name ?? '第一站'}，旅程从这里开始`);
  };
  const resumeCurrentJourney = () => {
    firstCityRewards.bind(state.currentCityId, getCompletedRouteIds(state, state.currentCityId));
    setHomeCityId(state.currentCityId);
    setActiveTab('home');
    dispatch({ type: 'NAVIGATE', page: 'home' });
    setIsFirstUse(false);
    setNotice(`继续${currentCity.name}旅程`);
  };
  const selectPrimaryTab = (tab: PrimaryTab) => {
    if (tab === 'activity') void EventsTab.preload();
    if (tab !== 'home') setHomeOverview(null);
    setActiveTab(tab);
    dispatch({ type: 'NAVIGATE', page: tab === 'world' ? 'map' : 'home' });
  };
  const openMileageTarget=(target:MileageTarget)=>{
    setLegacyFeature(null);
    selectPrimaryTab('home');
    if(target.kind==='city'){
      selectRunScene(null);
      openCity(target.id);
    }else{
      const mode=findMileageMode(target.id);
      if(mode){setRouteCityId(null);setSelectedRouteId(null);selectRunScene(mode);}
    }
  };
  const openMileageRoute = (target: MileageTarget, routeId: string, scrollTop: number) => {
    const card = mileageChoices.find(choice => choice.kind === target.kind && choice.id === target.id)
      ?.routes.find(item => item.routeId === routeId);
    if (!card) return;

    const mode = target.kind === 'mode' ? findMileageMode(target.id) : undefined;
    const entry = mode?.entries.find(item => getSceneContentRoute(item)?.id === routeId);
    const route = target.kind === 'city' ? getJourneyRoute(target.id, routeId) : entry && getSceneContentRoute(entry);
    if (!route) return;

    mileageScroll.current = { teamId: mileageTeam.snapshot?.current?.id, top: scrollTop };
    setMileageRoute({ route, image: card.image, entry, modeId: mode?.id });
  };
  const openLegacyFeature = (feature: LegacyFeature) => {
    // Download during the previous screen's exit, before AnimatePresence mounts the next one.
    const screen = {
      community: CommunityView, level: JourneyLevelView, onlineSupport: OnlineSupportView,
      firstCityRewards: FirstCityRewardsView, hundredCities: HundredCitiesView,
      medalLottery: MedalLotteryView, weekendMedley: WeekendMedleyView,
      teamRelay: puzzleDemo ? MileageTeamView : TeamRelayView, leaderboard: null,
    }[feature];
    void screen?.preload();
    firstCityReturnRef.current = false;
    firstCityPreviewTaskRef.current = null;
    setLegacyFeature(feature);
    if (feature === 'teamRelay') mileageScroll.current = undefined;
    setRouteCityId(null);
    setSelectedRouteId(null);
  };
  const drawMedalLottery: ComponentProps<typeof MedalLotteryView>['onDraw'] = async () => {
    const draw = await coinRewards.drawMedalLottery();
    if ('message' in draw) return { success: false, message: draw.message };
    return { success: true, amount: formatMedalDrawPrize(draw), prizeIndex: draw.prizeIndex };
  };
  const openMedleyRoute = (cityId: string, routeIndex: number, image: string) => {
    setActivityRoute({ source: 'medley', cityId, routeIndex, image });
  };
  const finishRelayTrial = (teamId: string, piece: PuzzlePiece) => {
    const updated = puzzle.finish(teamId, piece).teams.find(team => team.id === teamId);
    return !!updated && puzzleAllPieces(updated).some(run => run.id === piece.id);
  };
  const openTeamRelayRoute = (route: PuzzleRoute) => {
    const available = puzzleRoutes.find(r => r.id === route.id && r.routeId === route.routeId);
    if (!available) return;
    const scene = getPuzzleSceneRoute(available);
    const target: ActivityRouteTarget = {
      source: 'teamRelay', cityId: scene?.route.cityId ?? available.id, routeIndex: available.routeIndex,
      image: available.image, puzzleRoute: available, scene: scene?.entry,
    };
    startTeamRelayRun(target);
  };
  const startTeamRelayRun = (target: Extract<ActivityRouteTarget, {source:'teamRelay'}>) => {
    const now = puzzle.now();
    const team = periodParticipation(puzzle.state, weekendPeriod(now).id);
    const available = puzzleRoutes.find(route => route.id === target.puzzleRoute.id && route.routeId === target.puzzleRoute.routeId);
    if (!team || !available || !canRunPuzzleRoute(team,available,now)) { setNotice('路线状态已更新，请返回活动页重新选择。'); return; }
    exerciseSessionId.current = crypto.randomUUID();
    puzzleSession.current = {id:crypto.randomUUID(),teamId:team.id,startedAt:now,slot:team.pieces.length,route:available};
    if (!target.scene) dispatch({ type:'REVEAL_ROUTE',cityId:available.id,routeId:available.routeId });
    setActivityRoute(null);
    if (puzzleDemo && team.mode !== 'duo') {
      const source=activityJourneyRoute(target);
      completeActivityRoute(target,{distance:available.distanceKm,duration:available.minutes*60,calories:source?.calories??0});
      return;
    }
    startRunMedia();
    setRunningActivityRoute(target);
  };
  const activityJourneyRoute = (target: ActivityRouteTarget) =>
    target.source === 'teamRelay' && target.scene ? getSceneContentRoute(target.scene)
      : getJourneyCity(target.cityId)?.routes.find(route => route.order === target.routeIndex);
  const teamRouteItem = (target: ActivityRouteTarget) => {
    if (target.source !== 'teamRelay') return;
    const route = activityJourneyRoute(target);
    if (route) return target.scene ? toSceneRouteItem(route, target.scene, state) : toLegacyRouteItem(route, state);
  };
  const completeActivityRoute = (target: ActivityRouteTarget, stats?: {distance:number;duration:number;calories:number}, evidence?: CoinExerciseEvidence) => {
    if (evidence) saveRunCoins(activityJourneyRoute(target), evidence, target.source === 'teamRelay' && !!target.scene?.preview);
    if (stats) recordCompletedExercise({ distanceKm:stats.distance, durationSeconds:stats.duration, calories:stats.calories });
    setRunningActivityRoute(null);
    if (target.source === 'medley') {
      const routeId = `${target.cityId}-${target.routeIndex}`;
      setMedleyCompletedRouteIds(completed => {
        if (completed.includes(routeId)) return completed;
        const next = [...completed, routeId];
        if (next.length === 3 && !medleyCompletionRewardClaimed) {
          setMedleyLotteryChances(chances => chances + 5);
          setMedleyCompletionRewardClaimed(true);
        }
        return next;
      });
      setLegacyFeature('weekendMedley');
      return;
    }
    const record = puzzleSession.current; puzzleSession.current = null;
    if (record && stats) {
      const next = puzzle.finish(record.teamId, {...record, memberId:'self', finishedAt:puzzle.now(), distanceKm:stats.distance});
      const team = next.teams.find(item => item.id === record.teamId);
      const earned = team && puzzleAllPieces(team).some(piece => piece.id === record.id);
      if(earned && !isPuzzleScene(record.route.id)) {
        firstCityRewards.completeRoute(record.route.id, record.route.routeId);
        dispatch({type:'COMPLETE_ROUTE',cityId:record.route.id,routeId:record.route.routeId,background:true,result:{distanceKm:stats.distance,durationSeconds:stats.duration,calories:stats.calories}});
      }
      if (!puzzleDemo || !earned) {
        setNotice(!earned || !team ? '请在活动时间内完整跑完目标路线'
          : duoGoalComplete(team) ? '双倍金币已解锁'
          : sharedPuzzleRoute(team) ? '同路挑战已完成，可领取额外金币'
          : puzzleComplete(team) ? '小队已完成 3 条路线，可以去抽奖了'
          : '路线已完成，小队进度已更新');
      }
    }
    setLegacyFeature('teamRelay');
  };
  const continueFirstCityTask = (task: 'firstRoute' | 'firstCity') => {
    firstCityReturnRef.current = true;
    firstCityPreviewTaskRef.current = task === 'firstRoute' ? 'firstRoute' : null;
    setLegacyFeature(null);
    setRouteCityId(rewardCity.id);
    setSelectedRouteId(null);
  };
  const openFirstCityActivation = () => {
    firstCityPreviewTaskRef.current = 'activation';
    setUtilityMode('device');
  };
  const closeDevicePage = () => {
    if (firstCityPreviewTaskRef.current === 'activation') {
      firstCityPreviewTaskRef.current = null;
      connectPreviewDevice();
      setNotice('激活成功，可领取金币');
    }
    setUtilityMode(null);
  };
  const closeCityRoutes = () => {
    setRouteCityId(null);
    setSelectedRouteId(null);
    if (!firstCityReturnRef.current) return;
    if (firstCityPreviewTaskRef.current === 'firstRoute') {
      const routes = getCityRouteSequence(rewardCity);
      const nextRoute = routes.find(route => {
        const status = getRouteStatus(state, rewardCity.id, route.id);
        return status === 'discoverable' || status === 'revealed';
      });
      if (nextRoute) {
        dispatch({ type:'REVEAL_ROUTE', cityId:rewardCity.id, routeId:nextRoute.id });
        dispatch({type:'COMPLETE_ROUTE',cityId:rewardCity.id,routeId:nextRoute.id,background:true,result:{distanceKm:nextRoute.distanceKm,durationSeconds:nextRoute.durationMinutes * 60,calories:nextRoute.calories}});
      }
      const previewRoute = nextRoute ?? routes.find(route => getRouteStatus(state, rewardCity.id, route.id) === 'completed');
      if (previewRoute) {
        firstCityRewards.completeRoute(rewardCity.id, previewRoute.id);
        setNotice('首条路线已完成，可领取金币');
      }
    }
    firstCityReturnRef.current = false;
    firstCityPreviewTaskRef.current = null;
    setLegacyFeature('firstCityRewards');
  };

  const runningRouteData = runningRoute?.route;
  const runningCity = runningRouteData && getJourneyCity(runningRouteData.cityId);
  const routeSheetCity = routeCityId ? getJourneyCity(routeCityId) : undefined;
  const selectedRouteData = routeSheetCity && selectedRouteId ? getJourneyRoute(routeSheetCity.id, selectedRouteId) : undefined;
  const closeRouteDetail = () => {
    setSelectedRouteId(null);
    if (recommendationsOpen) setRouteCityId(null);
  };
  const lastRunCity = state.lastRun ? getJourneyCity(state.lastRun.cityId) : undefined;
  const lastRunRoute = state.lastRun ? getJourneyRoute(state.lastRun.cityId, state.lastRun.routeId) : undefined;
  const pendingCity = state.pendingNextCityId ? getJourneyCity(state.pendingNextCityId) : undefined;
  const lotteryOpen = legacyFeature === 'medalLottery';
  const homeCovered = !!aiWorkout || lotteryOpen;
  const homeControls: HomeControlsProps = {
    newCityIds, deviceConnected, aiButtonRef, aiActive: !!aiWorkout, reduceMotion,
    onRunScenes: openRunScenes,
    onAiWorkout: () => setAiWorkout(current => current ?? { query: '' }),
    onWorld: () => selectRunScene(null),
    onDevice: () => setUtilityMode('device'),
    onLegacyFeature: openLegacyFeature,
  };
  const showDeviceConnectedPrompt = startupConnectionSucceeded && deviceConnected && !deviceConnectionAcknowledged
    && !isFirstUse && activeTab === 'home' && state.currentPage === 'home'
    && !routeSheetCity && !recommendationsOpen && !scenePickerOpen && !aiWorkout && !sceneRoute && !runningRoute && !activityRoute && !runningActivityRoute
    && !legacyFeature && !cityListOpen && !utilityMode;

  return (
    <div className="app-stage">
      <audio ref={runMusicRef} preload="none" loop hidden />
      <a className="skip-link" href={scenePickerOpen ? '#run-scene-content' : '#main-content'}>跳到主要内容</a><div className="phone-shell" data-reduced-motion={reduceMotion}><div className="paper-grain" aria-hidden="true" />
      <AnimatePresence mode="wait" initial={false}>
        {isFirstUse ? <motion.div className="screen-layer" key="first-city" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -12 }}><FirstJourneyExperience selectedId={firstCityChoiceId} currentCity={currentCity} currentCityCompletedRoutes={currentCityCompletedRoutes} hasExistingJourney={hasExistingJourney} onSelect={setFirstCityChoiceId} onContinue={startFirstJourney} onResume={resumeCurrentJourney} /></motion.div>
        : runningActivityRoute ? <motion.div className="screen-layer" key="running-activity" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <RunPlaybackView
            musicRef={runMusicRef}
            musicTrack={defaultRunExperience.track}
            cityId={runningActivityRoute.cityId}
            cityName={runningActivityRoute.source === 'teamRelay' ? getJourneyCity(runningActivityRoute.cityId)?.name ?? runningActivityRoute.scene?.title : undefined}
            categoryLabel={runningActivityRoute.source === 'teamRelay' && runningActivityRoute.scene ? runningActivityRoute.puzzleRoute.name : undefined}
            routeIndex={runningActivityRoute.routeIndex}
            routeOverride={teamRouteItem(runningActivityRoute)}
            requireFullRoute={runningActivityRoute.source === 'teamRelay'}
            coinRewards={runCoinRewards(activityJourneyRoute(runningActivityRoute))}
            onExit={() => { puzzleSession.current=null; setActivityRoute(runningActivityRoute); setRunningActivityRoute(null); }}
            onComplete={(stats, evidence) => completeActivityRoute(runningActivityRoute,stats,evidence)}
          />
        </motion.div>
        : activityRoute ? <motion.div className="screen-layer" key="activity-route-detail" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          <RouteDetailView cityId={activityRoute.cityId} routeIndex={activityRoute.routeIndex} image={activityRoute.image}
            routeOverride={teamRouteItem(activityRoute)} onBack={() => setActivityRoute(null)} onStart={() => {
              if (activityRoute.source === 'teamRelay') { startTeamRelayRun(activityRoute); return; }
              exerciseSessionId.current = crypto.randomUUID(); startRunMedia(); setRunningActivityRoute(activityRoute); setActivityRoute(null);
            }}
          />
        </motion.div>
        : legacyFeature === 'community' ? (
          <motion.div className="screen-layer" key="community" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <CommunityView onBack={() => setLegacyFeature(null)} onToast={showBenefitsToast}
              tasks={coinRewards.communityTasks} onComplete={coinRewards.completeCommunity} onClaim={coinRewards.claimCommunity} />
          </motion.div>
        )
        : legacyFeature === 'level' ? <motion.div className="screen-layer" key="journey-level" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><JourneyLevelView state={state} rank={defaultLeaderboardRank} onLeaderboard={() => setLegacyFeature('leaderboard')} onBack={() => setLegacyFeature(null)} /></motion.div>
        : legacyFeature === 'leaderboard' ? <motion.div className="screen-layer" key="leaderboard" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><LeaderboardView currentLevel={countryLevel.level} onBack={() => setLegacyFeature('level')} /></motion.div>
        : legacyFeature === 'onlineSupport' ? <motion.div className="screen-layer" key="online-support" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><OnlineSupportView onBack={() => setLegacyFeature(null)} /></motion.div>
        : legacyFeature === 'hundredCities' ? (
          <motion.div className="screen-layer" key="hundred-cities" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <HundredCitiesView cities={JOURNEY_CITY_SEQUENCE.map(city => ({ id: city.id, name: city.name, image: resolveCityCover(cityImageSource(city), 'grid') }))}
              onBack={() => setLegacyFeature(null)}
              onStart={() => { setLegacyFeature(null); selectPrimaryTab('home'); }}
              onExploreCity={cityId => { setLegacyFeature(null); selectPrimaryTab('home'); openCity(cityId); }} />
          </motion.div>
        )
        : legacyFeature === 'weekendMedley' ? <motion.div className="screen-layer" key="weekend-medley" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><WeekendMedleyView onBack={() => setLegacyFeature(null)} selectedRouteIds={medleySelectedRouteIds} completedRouteIds={medleyCompletedRouteIds} lotteryChances={medleyLotteryChances} drawHistory={medleyDrawHistory} shareBonusClaimed={medleyShareBonusClaimed} activityStarted={medleyActivityStarted} onUpdateState={(next) => { if (next.selectedRouteIds !== undefined) setMedleySelectedRouteIds(next.selectedRouteIds); if (next.completedRouteIds !== undefined) setMedleyCompletedRouteIds(next.completedRouteIds); if (next.lotteryChances !== undefined) setMedleyLotteryChances(next.lotteryChances); if (next.drawHistory !== undefined) setMedleyDrawHistory(next.drawHistory); if (next.shareBonusClaimed !== undefined) setMedleyShareBonusClaimed(next.shareBonusClaimed); if (next.activityStarted !== undefined) setMedleyActivityStarted(next.activityStarted); }} onNavigateToRouteDetail={openMedleyRoute} /></motion.div>
        : mileageRoute && !runningRoute ? <motion.div className="screen-layer" key="mileage-route-detail" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          <RouteDetailView cityId={mileageRoute.route.cityId} routeIndex={mileageRoute.route.order} image={mileageRoute.image}
            routeOverride={mileageRoute.entry ? toSceneRouteItem(mileageRoute.route, mileageRoute.entry, state) : toLegacyRouteItem(mileageRoute.route, state)}
            exampleRoute={!!mileageRoute.entry?.preview} onBack={() => setMileageRoute(null)}
            onStart={() => startRun(mileageRoute.route, { scene: mileageRoute.entry, modeId: mileageRoute.modeId })} />
        </motion.div>
        : legacyFeature === 'teamRelay' && !runningRoute ? <motion.div className="screen-layer" key="team-relay" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          {puzzleDemo ? <MileageTeamView choices={mileageChoices} snapshot={mileageTeam.snapshot} error={mileageTeam.error} reduceMotion={reduceMotion}
            initialScrollTop={mileageScroll.current?.teamId === mileageTeam.snapshot?.current?.id ? mileageScroll.current?.top ?? 0 : 0}
            onCommand={mileageTeam.perform} onRetry={mileageTeam.refresh} onRun={openMileageTarget} onOpenRoute={openMileageRoute}
            oldClaims={new Set(coinRewards.cityRelayClaims.map(entry=>entry.id))} onOldClaim={coinRewards.claimCityRelayReward}
            onBack={() => { setLegacyFeature(null); selectPrimaryTab('activity'); }} /> :
          <TeamRelayView preview={puzzleDemo} state={puzzle.state} cities={puzzleCities} routes={puzzleRoutes} storageFailed={puzzle.storageFailed}
            onBack={() => setLegacyFeature(null)} onCreate={puzzle.create} onJoin={puzzle.join} onDraw={puzzle.draw} now={puzzle.now()}
            onRun={openTeamRelayRoute} onChooseSharedRoute={puzzle.chooseRoute}
            previewActions={puzzleDemo ? { now:puzzle.now, join:puzzle.demoJoin, finish:finishRelayTrial, finishPartner:puzzle.demoFinishPartner } : undefined}
            coinBalance={coinRewards.balance} claimedCoinPeriods={coinRewards.claimedTeamPeriods}
            onClaimCoins={team => coinRewards.claimTeamRouteReward(team,puzzle.now())} onGoCoins={() => { setLegacyFeature(null); selectPrimaryTab('activity'); }} />}
        </motion.div>
        : legacyFeature === 'firstCityRewards' ? <motion.div className="screen-layer" key="first-city-rewards" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><FirstCityRewardsView state={firstCityRewards.state} city={{ name:rewardCity.name, image:cityImageFor(rewardCity), total:rewardCity.routes.length }} storageFailed={firstCityRewards.storageFailed} onBack={() => setLegacyFeature(null)} onDevice={openFirstCityActivation} onContinue={continueFirstCityTask} onClaim={id => { setNotice(''); return firstCityRewards.claim(id); }} /></motion.div>
        : runningRoute && runningRouteData ? (
          <motion.div className="screen-layer" key="running" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <RunPlaybackView
              musicRef={runMusicRef}
              musicTrack={runningRoute.musicTrack}
              trackTeamMileage={!!runningRoute.teamRun}
              initialSpeed={runningRoute.speed}
              workoutTarget={workoutTarget}
              categoryLabel={runningRoute.categoryLabel}
              useActualStats={!!runningRoute.scene?.preview}
              cityId={runningRouteData.cityId} cityName={runningCity?.name ?? runningRoute.scene?.title}
              routeIndex={runningRouteData.order}
              routeOverride={runningRoute.scene
                ? toSceneRouteItem(runningRouteData, runningRoute.scene, state)
                : toLegacyRouteItem(runningRouteData, state, recommendationsOpen)}
              coinRewards={runCoinRewards(runningRouteData)}
              onExit={() => {
                exerciseSessionId.current = null;
                setRunningRoute(null);
                if (mileageRoute) return;
                if (runningRoute.scene) setSceneRoute({ entry: runningRoute.scene, route: runningRouteData });
                else { setRouteCityId(runningRouteData.cityId); setSelectedRouteId(runningRouteData.id); }
              }}
              onComplete={(stats, evidence) => completeRun({ distanceKm: stats.distance, durationSeconds: stats.duration, calories: stats.calories }, evidence, stats.routeCompleted)}
            />
          </motion.div>
        )
        : state.currentPage === 'routeComplete' && state.lastRun && lastRunCity && lastRunRoute ? <motion.div className="screen-layer" key="route-complete" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><RouteCompletePage city={lastRunCity} route={lastRunRoute} completed={getCompletedRouteIds(state, lastRunCity.id).length} result={state.lastRun} firstCompletion={state.lastRun.isFirstCompletion} onNext={() => { setActiveTab('home'); dispatch({ type: 'NAVIGATE', page: 'home' }); window.setTimeout(() => openCity(state.currentCityId), 0); }} onMap={() => selectPrimaryTab('world')} /></motion.div>
        : state.currentPage === 'cityComplete' ? (
          <motion.div className="screen-layer" key="city-complete" initial={{ opacity: 0, y: reduceMotion ? 0 : 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <CityCompletePage city={currentCity} completedCount={totals.completedCities}
              candidates={candidateCities} initialId={homeCityId}
              onLater={() => { setHomeCityId(currentCity.id); dispatch({ type: 'NAVIGATE', page: 'home' }); }}
              onTravel={cityId => dispatch({ type: 'SELECT_NEXT_CITY', cityId })} />
          </motion.div>
        )
        : state.currentPage === 'travel' && pendingCity ? <motion.div className="screen-layer" key="travel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><TravelPage from={currentCity} to={pendingCity} reduceMotion={reduceMotion} /></motion.div>
        : sceneRoute ? (
          <motion.div className="screen-layer" key="scene-route-preview" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <RouteDetailView cityId={sceneRoute.route.cityId} routeIndex={sceneRoute.route.order}
              image={runSceneImage(sceneRoute.entry)} routeOverride={toSceneRouteItem(sceneRoute.route, sceneRoute.entry, state)}
              previewImage={runSceneImage(sceneRoute.entry, 'card')}
              exampleRoute={!!sceneRoute.entry.preview} onBack={() => setSceneRoute(null)} chooseSpeed
              workoutTarget={workoutTarget}
              smartSpeedDescription={workoutTarget ? '按计划热身、慢跑和放松' : getRunModeExperience(sceneModeId).smartSpeed?.description}
              onStart={speed => startRun(sceneRoute.route, { scene: sceneRoute.entry, modeId: sceneModeId, speed })} />
          </motion.div>
        )
        : routeSheetCity && selectedRouteData ? <motion.div className="screen-layer" key="legacy-route-detail" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><RouteDetailView cityId={routeSheetCity.id} routeIndex={selectedRouteData.order} image={cityImageFor(routeSheetCity)} routeOverride={toLegacyRouteItem(selectedRouteData, state, recommendationsOpen)} currentJourney={{ name:currentCity.name, image:cityImageFor(currentCity), completed:currentCityCompletedRoutes, total:currentCity.routes.length }} onContinueJourney={continueCurrentJourney} unselectedCityName={!recommendationsOpen && !['current', 'completed'].includes(getCityStatus(state, routeSheetCity.id)) ? routeSheetCity.name : undefined} onBack={closeRouteDetail} onStart={startSelectedRoute} /></motion.div>
        : recommendationsOpen ? (
          <motion.div className="screen-layer" key="daily-recommendations" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <DailyRouteRecommendationsView
              cityImageFor={cityImageFor}
              day={recommendationDay}
              recommendations={recommendations}
              scrollTop={recommendationScrollTop.current}
              onBack={() => setRecommendationsOpen(false)}
              onRouteClick={(route, scrollTop) => openRecommendedRoute(route, scrollTop)}
            />
          </motion.div>
        )
        : routeSheetCity ? <motion.div className="screen-layer" key="legacy-route-list" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><CityRoutesView city={toLegacyCity(routeSheetCity, state)} cityCover={resolveCityCover(cityImageSource(routeSheetCity), 'cover')} routeItems={routeSheetCity.routes.map(route => toLegacyRouteItem(route, state))} completedRouteIndices={routeSheetCity.routes.filter(route => getCompletedRouteIds(state, routeSheetCity.id).includes(route.id)).map(route => route.order)} openRouteCount={getRouteListOpenCount(state, routeSheetCity.id)} onBack={closeCityRoutes} onRouteClick={openLegacyRoute} /></motion.div>
        : activeTab === 'profile' ? <motion.div className="screen-layer" key="profile" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><ProfilePage totals={totals} countryLevel={countryLevel} onDevice={() => setUtilityMode('device')} onLevel={() => openLegacyFeature('level')} onSettings={() => setUtilityMode('profile')} onFeature={label => setNotice(`${label} · 演示入口`)} /></motion.div>
        : activeTab === 'activity' ? <motion.div className="screen-layer" key="activity" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><EventsTab rewards={coinRewards} covered={lotteryOpen} cityRelayPreview={puzzleDemo} onRun={() => selectPrimaryTab('home')} onToast={showBenefitsToast} onSelectMedalLottery={() => openLegacyFeature('medalLottery')} onSelectTeamRelay={() => openLegacyFeature('teamRelay')} onSelectHundredCities={() => openLegacyFeature('hundredCities')} /></motion.div>
        : activeTab === 'world' ? <motion.div className="screen-layer" key="world" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}><MapPage state={state} totals={totals} onOpenCity={openCity} onCities={() => setCityListOpen(true)} onCommunity={() => openLegacyFeature('community')} onCountryLevel={() => openLegacyFeature('level')} /></motion.div>
        : <motion.div className="screen-layer" key="home" inert={lotteryOpen} initial={aiWorkout ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          <div className="screen-layer" inert={scenePickerOpen}>
            {selectedScene ? (
              <Fragment key={`${selectedScene.id}:${lastPreviewLead.current ?? ''}`}>
                <RunSceneContentView
                  scene={selectedScene}
                  reduceMotion={reduceMotion}
                  covered={homeCovered}
                  scenePickerOpen={scenePickerOpen}
                  showRefreshGuide={showSceneRefreshGuide}
                  homeControls={<HomeToolbar {...homeControls} sceneName={selectedScene.label} />}
                  scrollTop={sceneScrollTop.current}
                  onScrollTopChange={position => { sceneScrollTop.current = position; }}
                  onOpenRunScenes={openRunScenes}
                  onRefreshRoutes={refreshSceneRoutes}
                  onRouteClick={(entry, route) => setSceneRoute({ entry, route })}
                />
              </Fragment>
            ) : (
              <HomePage {...homeControls} covered={homeCovered} state={state} mapView={homeMapView} city={homeCity} onRoutes={openCity} onBrowseCity={setHomeCityId}
                overview={homeOverview} onOverviewChange={setHomeOverview}
                onChooseNext={canChooseNext ? () => dispatch({ type: 'NAVIGATE', page: 'cityComplete' }) : undefined} />
            )}
            <div className="home-ai-viewport" id={aiWorkout && !lotteryOpen ? 'main-content' : undefined} inert={!aiWorkout}>
              <AnimatePresence initial={false}>
                {ENABLE_AI_WORKOUT && aiWorkout && (
                  <motion.div key="ai-workout" className="home-ai-sheet"
                    initial={{ y: reduceMotion ? 0 : '100%' }} animate={{ y: 0 }}
                    transition={{ duration: reduceMotion ? 0 : .36, ease: [.22, .78, .22, 1] }}
                    exit={{ y: reduceMotion ? 0 : '100%', transition: { duration: reduceMotion ? 0 : .24, ease: [.4, 0, .8, .42] } }}>
                    <AiWorkoutView session={aiWorkout} saved={savedWorkoutPlan} onSavedChange={setSavedWorkoutPlan} reduceMotion={reduceMotion}
                      onBack={() => {
                        setAiWorkout(null);
                        aiButtonRef.current?.focus({ preventScroll: true });
                      }}
                      onRouteClick={(entry, route, session) => {
                        setAiWorkout(session);
                        setSceneRoute({ entry, route });
                      }} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
          <AnimatePresence>
            {scenePickerOpen && (
              <motion.div className="screen-layer run-scene-layer" key="run-scenes" initial={{ x: reduceMotion ? 0 : '-100%' }} animate={{ x: 0, pointerEvents: 'auto' }} exit={{ x: reduceMotion ? 0 : '-100%', pointerEvents: 'none' }} transition={{ duration: reduceMotion ? 0 : .28, ease: [0.22, 0.7, 0.2, 1] }}>
                <RunSceneView selection={selectedScene} cityAccent={homeCity.accent} onSelect={selectRunScene} onClose={closeRunScenes} />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>}
      </AnimatePresence>
      <AnimatePresence>
        {/* Keep the originating map or benefits list mounted at its scroll position. */}
        {lotteryOpen && (
          <motion.div className="overlay-layer" key="medal-lottery" initial={{ opacity: 0, x: reduceMotion ? 0 : 12 }}
            animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
            <MedalLotteryView
              backLabel={activeTab === 'home' ? '返回首页' : '返回福利'}
              balance={coinRewards.balance}
              wins={coinRewards.medalDraws}
              stock={coinRewards.medalLotteryStock}
              availableMedals={coinRewards.availableMedals}
              exchangedMedals={coinRewards.exchangedMedals}
              onExchange={coinRewards.exchangeMedals}
              onBack={() => setLegacyFeature(null)}
              onGoRun={() => { setLegacyFeature(null); setAiWorkout(null); setActiveTab('home'); }}
              onDraw={drawMedalLottery}
              renderEarnings={onBack => <EventsTab rewards={coinRewards} onToast={showBenefitsToast} onBackToLottery={onBack} />}
            />
          </motion.div>
        )}
        {cityListOpen && !runningRoute && <motion.div className="overlay-layer" key="city-list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><CityListSheet state={state} selectedCityId={homeCity.id} onSelect={openCityRoutesFromList} onClose={() => setCityListOpen(false)} /></motion.div>}
        {utilityMode && <motion.div className="overlay-layer" key="utility" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{utilityMode === 'device' ? <MyDevicesView connected={deviceConnected} onBack={closeDevicePage} onAdd={() => { if (deviceConnected) { setNotice('当前设备已连接'); return; } connectPreviewDevice(); setNotice('设备已连接'); }} onScan={() => setNotice('扫码绑定暂未接入，当前为页面预览')} /> : <UtilityPanel mode={utilityMode} deviceConnected={deviceConnected} manualReducedMotion={manualReducedMotion} onToggleDevice={() => setDeviceConnected(value => !value)} onToggleMotion={() => setManualReducedMotion(value => !value)} onReset={resetDemo} onClose={() => setUtilityMode(null)} />}</motion.div>}
        {showDeviceConnectedPrompt && <motion.div className="overlay-layer" key="device-connected" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18 }}><DeviceConnectedPrompt onDismiss={() => setDeviceConnectionAcknowledged(true)} onViewDevice={() => { setDeviceConnectionAcknowledged(true); setUtilityMode('device'); }} /></motion.div>}
      </AnimatePresence>
      {dailyGoalOpen && <DailyGoalEditor goalKm={dailyExercise.goalKm} onClose={() => setDailyGoalOpen(false)} onSave={value => { if (dailyExercise.setGoalKm(value)) { setDailyGoalOpen(false); setNotice(`今日目标已设为 ${value} 公里`); } }} />}
      {!isFirstUse && utilityMode !== 'device' && !runningRoute && !runningActivityRoute && !activityRoute && !legacyFeature && !routeSheetCity && !recommendationsOpen && !scenePickerOpen && !aiWorkout && !sceneRoute && (state.currentPage === 'home' || state.currentPage === 'map') && <BottomNavigation active={activeTab} onChange={selectPrimaryTab} />}
      <div className={`toast${notice ? ' is-visible' : ''}${notice?.placement ? ` toast--${notice.placement}` : ''}${notice?.placement === 'above-nav' ? ' toast--dark' : ''}`} role="status" aria-live="polite">{notice?.message}</div>
      {coinReceipt && !runningRoute && !runningActivityRoute && <CoinRewardBadge key={coinReceipt.id} {...coinReceipt} fraction={1} variant="receipt" />}
    </div></div>
  );
}
