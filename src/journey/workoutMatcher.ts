import { getJourneyCity } from './data';
import { RUN_SCENE_ROUTE_POOL, RUN_SCENE_SIDEBAR_TAGS } from './runSceneTags';
import { getSceneContentRoute, RUN_SCENES, type RunSceneMode, type SceneContent } from './runScenes';

interface WorkoutMatch {
  entries: SceneContent[];
  minutes: number | null;
  modeId: RunSceneMode['id'] | undefined;
}

// The standalone scene previews have no JourneyCity.
const previewPlaces: Record<string, string[]> = {
  迈阿密: ['美国', 'miami'], 巴厘岛: ['印度尼西亚', 'bali'], 奥克兰: ['新西兰', 'auckland'],
  波德戈里察: ['黑山', 'podgorica'], 费城: ['美国', 'philadelphia'], 阿布扎比王宫: ['阿联酋', 'abudhabi'],
  佛罗伦萨: ['意大利', 'florence'], 布宜诺斯艾利斯: ['阿根廷', 'buenosaires'], 京都: ['日本', 'kyoto'],
};

const incline = /坡度|爬坡|上坡|坡道|缓坡|山坡|山路|山道|爬山|越野|跑坡/;
const scenery = [
  /海边|海岸|海滩|海滨|海岛|海景|海风|海浪|海湾|滨海|沙滩|沿海|看海|大海/,
  /森林|树林|林间|林中|林荫|树荫|绿荫|林径|林道|绿道|大自然|自然风光/,
  /公园|花园|植物园|绿地/,
  /河岸|河畔|河边|水岸|江边|江畔|沿江|沿河|河流/,
  /湖边|湖畔|湖泊|湖岸|环湖|沿湖|湖景|湖面/,
  /街道|街区|巷子|街景|街头|街巷|古城|旧城|老街|小巷|老城/,
  /古迹|建筑|宫殿|王宫|教堂|历史|金字塔/,
  /城市|都市|天际|地标|摩天大楼/,
  incline,
];
const themes = [
  ...scenery,
  /夜跑|夜景|夜晚|晚上|暮色|夜色|黄昏|傍晚|日落/,
  /清晨|早上|晨光|日出|晨跑/,
  /午间|午休|中午/,
];

const modes = {
  'desk-break': /久坐|坐久|坐太久|坐了一.*天|午休|办公|工位|起身|肩颈|肩背|舒展|碎片时间/,
  'weekend-at-home': /周末(?!休息|不)|在家|家里|居家|室内|跑步机|客厅/,
  'incline-training': incline,
};

// Character n-grams let partial names match without a Chinese word tokenizer.
function features(text: string) {
  const terms = new Set<string>();
  for (const word of text.match(/\p{Script=Han}+/gu) ?? []) {
    for (let i = 0; i + 1 < word.length; i++) {
      terms.add(word.slice(i, i + 2));
      if (i + 2 < word.length) terms.add(word.slice(i, i + 3));
    }
  }
  return terms;
}

function buildWorkoutIndex() {
  const routes = RUN_SCENE_ROUTE_POOL.flatMap(entry => {
    const route = getSceneContentRoute(entry);
    if (!route) return [];
    const city = getJourneyCity(route.cityId);
    const scene = RUN_SCENES.find(item => item.entries.includes(entry));
    const region = city ? [city.name, city.englishName.toLowerCase().replace(/\s/g, ''), city.countryName]
      : previewPlaces[entry.title] ?? [];
    const places = [entry.title, ...region, ...route.landmarks];
    const title = [scene?.label, route.name].join(' ');
    const detail = [title, ...route.landmarks, route.description].join(' ');
    return [{ entry, route, title, detail, places, terms: features([detail, ...places].join(' ')) }];
  });

  // Binary TF-IDF nearest neighbours. Common template text contributes little.
  const frequency = new Map<string, number>();
  for (const { terms } of routes) {
    for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }
  function weight(term: string) {
    return Math.log((routes.length + 1) / (1 + (frequency.get(term) ?? 0))) ** 2;
  }
  const index = routes.map(item => ({ ...item, norm: Math.sqrt([...item.terms].reduce((n, term) => n + weight(term), 0)) }));
  return { frequency, weight, index };
}

let workoutIndex: ReturnType<typeof buildWorkoutIndex> | undefined;

export const amount = String.raw`(?:\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百]+)`;
// Keep short units distinct from words such as Kyoto, hiking and 十分喜欢.
const minuteUnit = String.raw`(?:分钟|分(?=$|[\s，。!?、,;；]|左右|以内|慢跑|跑步|快走)|(?:minutes?|mins?)(?![a-z]))`;
const hourUnit = '(?:小时|钟头|(?:hours?|hrs?|h)(?![a-z]))';
const duration = new RegExp(
  String.raw`(?:(${amount})个?(半)?|半个?)\s*${hourUnit}(?:\s*(${amount})\s*${minuteUnit})?|(${amount})\s*(刻钟|${minuteUnit})`, 'g',
);

export function numberOf(text = '') {
  if (/^\d/.test(text)) return Number(text);
  let total = 0;
  let digit = 0;
  for (const character of text.replaceAll('两', '二').replaceAll('〇', '零')) {
    if (character === '十' || character === '百') {
      total += (digit || 1) * (character === '十' ? 10 : 100);
      digit = 0;
    } else {
      digit = '零一二三四五六七八九'.indexOf(character);
    }
  }
  return total + digit;
}

const distance = new RegExp(String.raw`(${amount})\s*(?:公里|千米|km?(?![a-z]))(?!\s*/)`);

export function extractWorkoutDurations(normalized: string) {
  const values: number[] = [];
  const text = normalized.replace(duration, (phrase, hours, half, extra, count, unit, offset) => {
    const prefix = normalized.slice(0, offset).trimEnd();
    if (/坐了?$/.test(prefix)) return ' 久坐 ';
    if (/(?:工作|上班|不要|不想)了?$/.test(prefix) || /[零〇一二两三四五六七八九十\d][点时:]$/.test(prefix)) return ' ';
    const value = count ? numberOf(count) * (unit === '刻钟' ? 15 : 1)
      : numberOf(hours) * 60 + (half || phrase.startsWith('半') ? 30 : 0) + numberOf(extra);
    values.push(value);
    return ' ';
  });
  return { text, values };
}

export function matchWorkout(input: string, limit = 6): WorkoutMatch {
  const normalized = input.normalize('NFKC').toLowerCase().replace(/不(?:想|方便)?出门/g, '居家');
  const { text, values } = extractWorkoutDurations(normalized);
  let minutes: number | null = null;
  for (const value of values) {
    if (value > 0 && Number.isFinite(value)) minutes = Math.max(1, Math.round(value));
  }
  const km = numberOf(text.match(distance)?.[1]);
  const negatives: string[] = [];
  const positive = text.replace(/\s+/g, '').replace(/(?:不要|不想|不喜欢|避开|避免|不能|别|不)(?:去|在|跑|练)?[^，。！？、,;；\s想但只]+/g, phrase => {
    negatives.push(phrase);
    return ' ';
  });
  const excluded = negatives.join(' ');
  if (/游泳|篮球|羽毛球|网球|排球|足球|骑行|骑车|单车|自行车|跳绳|拳击|打球|瑜伽|举重/.test(positive) && !/跑|步行|徒步/.test(positive)) {
    return { entries: [], minutes, modeId: undefined };
  }
  const modesFound = RUN_SCENE_SIDEBAR_TAGS.filter(({ cover }) => modes[cover].test(positive) && !modes[cover].test(excluded));
  const mode = modesFound.find(tag => tag.cover === 'incline-training') ?? modesFound[0];
  const modeId = mode?.mode.id;
  const wanted = themes.filter(theme => theme.test(positive));
  const landscapes = wanted.filter(theme => scenery.includes(theme));
  const unwanted = themes.filter(theme => theme.test(excluded));
  const { frequency, weight, index } = workoutIndex ??= buildWorkoutIndex();
  const query = [...features(positive)].filter(term => frequency.has(term));
  const easy = /轻松|放松|散步|慢走|漫步|快走|舒缓|低强度|新手|热身|有点累/.test(positive) || mode?.cover === 'desk-break';
  const hard = /高强度|耐力|挑战|长跑|进阶|冲刺/.test(positive);
  const target = minutes ?? (easy ? 20 : hard ? 50 : 30);
  const goal = mode || easy || hard || km || unwanted.length || (minutes && /走个?(?:$|[。!?,;])/.test(positive)) ||
    /跑|路线|运动|训练|减肥|减脂|锻炼|有氧|健身|燃脂|步行|走路|走走|徒步|散心/.test(positive);
  const timeOnly = minutes && !positive.replace(/[\s\p{P}]|今天|我|大约|现在|只有|有|安排|时间|想|左右|就|空闲|来个|练/gu, '');
  const ranked = index.flatMap(({ entry, route, title, detail, places, terms, norm }) => {
    if (unwanted.some(theme => theme.test(detail)) || places.some(name => excluded.includes(name))) return [];
    const place = places.some(name => positive.includes(name));
    // When scenery is requested, a time-of-day match alone is not enough.
    if (!place && landscapes.length && !landscapes.some(theme => theme.test(detail))) return [];
    const landmark = route.landmarks.findIndex(name => positive.includes(name));
    const locationScore = landmark === 0 ? 9 : landmark > 0 ? 4 : 0;
    const style = wanted.reduce((sum, theme) => sum + (theme.test(title) ? 2 : theme.test(detail) ? 1 : 0), 0);
    const similarity = query.reduce((sum, term) => sum + (terms.has(term) ? weight(term) : 0), 0) / norm;
    if (!goal && !timeOnly && !place && !style && similarity < 0.6) return [];
    const error = (km ? Math.abs(route.distanceKm - km) : 0) + (minutes || !km ? Math.abs(route.durationMinutes - target) / 6 : 0);
    return [{ entry, place, style, score: locationScore + style * 2 + similarity + 3 / (1 + error) }];
  });
  const hasPlace = ranked.some(hit => hit.place);
  const entries = ranked.filter(hit => hasPlace ? hit.place : !wanted.length || hit.style)
    .sort((a, b) => b.score - a.score).slice(0, limit).map(hit => hit.entry);
  return { entries, minutes, modeId };
}
