import { amount, extractWorkoutDurations, numberOf } from './workoutMatcher';

export interface WorkoutPlanRequest {
  activity?: 'walk' | 'run';
  frequency?: number;
  minutes?: number;
  days?: number;
  time?: string;
  afterArrival?: boolean;
  weekdays?: number[];
  weightLoss?: boolean;
  weightTarget?: string;
  error?: string;
}

const week = '(?:周|星期|礼拜)';
const schedule = new RegExp(`每个?${week}|下${week}(?:开始|起)|每天|每日|每晚|每早|天天|工作日|${amount}个?(?:天|${week}|月)|${week}[一二三四五六日天1-7]`);
const decline = /(?:不要|不想|不用|不需要|取消)(?:制定|安排|做)?(?:运动|训练|跑步)?(?:计划|方案)/;
const weightGoal = new RegExp(`(?:减肥|减脂|减重|减掉|减轻|瘦身|瘦|减|甩掉)(?:目标|大约|大概|掉|个)?(${amount})(公斤|千克|kg|斤)`);
const fitness = /跑|走|散步|步行|徒步|运动|锻炼|训练|健身|有氧|减肥|减脂|减重|瘦身|燃脂|体能|耐力/;
const otherSports = /游泳|篮球|羽毛球|排球|足球|网球|骑行|骑车|单车|自行车|跳绳|拳击|瑜伽|举重|撸铁|力量训练|俯卧撑|深蹲|普拉提/;

function normalize(text: string) {
  // Keep “周五 7:00” and “周5 7:00” as two tokens before removing spaces.
  return text.normalize('NFKC').toLowerCase()
    .replace(/([1-7一二三四五六])\s+(?=[\d零一二两三四五六七八九十]+\s*[:点时])/g, '$1,')
    .replace(/\s+/g, '');
}

// A repeated commute is context, not a request to train every day.
function withoutCommute(text: string) {
  return text.replace(/(?:每天|每日|每晚|每早|工作日|周一[到至]周?五)[^,。;!?]{0,12}?(?:到家|回家|下班|工作|上班)/g, '')
    .replace(/(?:忙|坐|上班|工作)了?一(?:整)?天/g, '');
}

export function wantsWorkoutPlan(text: string): boolean {
  const input = normalize(text);
  if (!input || decline.test(input)) return false;
  if (weightGoal.test(input) || /运动计划|运动方案|训练计划|训练方案|跑步计划|走路计划|减肥计划/.test(input)) return true;
  const request = withoutCommute(input);
  const plan = /计划|方案|课表|日程|时间表/.test(request);
  const supported = fitness.test(request) || otherSports.test(request);
  const scheduleOnly = /分钟|小时|次/.test(request) && !request.replace(
    /[\d\s\p{P}零〇一二两三四五六七八九十百半个每周天日次点早晚请给帮我想要的]|安排|制定|计划|方案|分钟|小时|连续|坚持|持续|星期|左右|大约/gu, '',
  );
  return (plan || schedule.test(request)) && (supported || scheduleOnly);
}

// A clock hour cannot absorb a preceding weekday list in “周一三五七点”.
const hourNumber = String.raw`(?:\d+|[一二两三四五六七八九]?十[一二三四五六七八九]?|[零〇一二两三四五六七八九])`;
const clock = new RegExp(`(凌晨|早上|清晨|上午|中午|下午|傍晚|晚上|晚间|晚|早)?(${hourNumber})(?:点钟?|时(?!间)|:)(半|一刻|三刻|(${amount})(?![零〇一二两三四五六七八九十百0-9]|分钟)分?)?`, 'g');
function parseClock(text: string, request: WorkoutPlanRequest) {
  let arrival: number | undefined;
  let start: number | undefined;
  const rest = text.replace(clock, (phrase, period, hour, part, minute, offset) => {
    let h = numberOf(hour);
    const m = part === '半' ? 30 : part === '一刻' ? 15 : part === '三刻' ? 45 : numberOf(minute);
    if (h > 23 || m > 59 || !Number.isInteger(h) || !Number.isInteger(m)) {
      request.error = '请检查运动时间';
      return ' ';
    }
    if ((/下午|晚/.test(period) || (!period && arrival !== undefined && arrival >= 720)) && h < 12) h += 12;
    if (period === '中午' && h < 6) h += 12;
    if ((period === '凌晨' || /晚/.test(period)) && h === 12) h = 0;
    const time = h * 60 + m;
    const suffix = text.slice(offset + phrase.length);
    if (/^(?:左右|多)?(?:才|就)?(?:下班)?(?:回到家|到家|回家)/.test(suffix)) arrival = time;
    else if (start !== undefined && start !== time) request.error = '请指定一个运动开始时间';
    else start = time;
    return ' ';
  });
  if (start === undefined && arrival !== undefined) {
    request.afterArrival = true;
    start = (arrival + 30) % 1440;
  }
  if (start !== undefined) request.time = [Math.floor(start / 60), start % 60].map(n => String(n).padStart(2, '0')).join(':');
  return rest;
}

const weekday = '[一二三四五六日天1-7]';
const weekdayList = new RegExp(`${week}(${weekday}(?:[、,和及与/到至~-]?${week}?${weekday})*)`, 'g');
function parseWeekdays(text: string) {
  const days = new Set<number>();
  if (/工作日/.test(text)) [1, 2, 3, 4, 5].forEach(n => days.add(n));
  if (/周末|双休日/.test(text)) [6, 0].forEach(n => days.add(n));
  for (const [, list] of text.matchAll(weekdayList)) {
    let previous = 0;
    let range = false;
    for (const day of list.replace(/周|星期|礼拜/g, '')) {
      if (/[到至~-]/.test(day)) range = true;
      else if (/[一二三四五六日天1-7]/.test(day)) {
        const next = /日|天/.test(day) ? 0 : numberOf(day) % 7;
        if (range) for (let d = previous; d !== next; d = (d + 1) % 7) days.add(d);
        days.add(next);
        previous = next;
        range = false;
      }
    }
  }
  return [...days];
}

function parseSchedule(text: string, request: WorkoutPlanRequest, weekendsOff: boolean) {
  const counts = new Set<number>();
  const periods = new Set<number>();
  // “一周三次” specifies a frequency, “连续一周” specifies a period.
  const rest = text.replace(/(每天|每日|每晚|每早|天天|各)(跑步|跑|走|步行|散步|运动)?[一1]次/g, '$1$2')
    .replace(new RegExp(`一个?${week}(?=[^,。;!?周星礼]{0,10}${amount}(?:次|回|趟))`, 'g'), (phrase, offset, input) =>
      /(?:未来|接下来|为期|连续|持续|坚持|休假|这)$/.test(input.slice(0, offset)) ? phrase : '每周')
    .replace(new RegExp(`(${amount})(次|回|趟|天|个?${week}|个月)`, 'g'), (phrase, number, unit, offset, input) => {
      const value = numberOf(number);
      const prefix = input.slice(0, offset);
      // In 周一周三周五, a weekday followed by 周 is not a period.
      if (/(?:周|星期|礼拜)$/.test(prefix) && /周|星期|礼拜/.test(unit)) return phrase;
      if (/次|回|趟/.test(unit) || (unit === '天' && /每个?(?:周|星期|礼拜)(?:要|想|希望)?(?:安排|练|跑步|跑|慢跑|快走|走|走路|散步|运动|步行|训练)?$/.test(prefix))) counts.add(value);
      else periods.add(value * (unit === '天' ? 1 : unit === '个月' ? 30 : 7));
      return ' ';
    });
  const weekdays = parseWeekdays(rest);
  if (weekendsOff) {
    const [count = 5] = counts;
    if (weekdays.includes(0) || weekdays.includes(6) || count > 5) return '周末休息时只能安排工作日训练';
    // Only fill unspecified weekdays. Explicit choices such as 一三五 stay intact.
    if (!weekdays.length && Number.isInteger(count)) {
      for (let i = 0; i < count; i++) weekdays.push(1 + Math.round(4 * i / Math.max(1, count - 1)));
    }
  }
  if (weekdays.length) {
    request.weekdays = weekdays;
    counts.add(weekdays.length);
  } else if (/每天|每日|每晚|每早|天天/.test(rest)) counts.add(7);
  else if (!counts.size && /连续/.test(text) && periods.size) counts.add(7);

  if (counts.size > 1) return '每周次数与指定日期冲突，请调整';
  if (periods.size > 1) return '请指定一个计划周期';
  if (counts.size) {
    const [frequency] = counts;
    if (!Number.isInteger(frequency) || frequency < 1 || frequency > 7) return '每周可安排 1–7 次';
    request.frequency = frequency;
  }
  if (periods.size) {
    const [days] = periods;
    if (!Number.isInteger(days) || days < 1 || days > 84) return '计划周期为 1–84 天';
    request.days = days;
  }
}

export function parseWorkoutPlanRequest(text: string): WorkoutPlanRequest {
  const input = normalize(text);
  const request: WorkoutPlanRequest = {};
  if (new RegExp(`(?:-|负)${amount}(?:分钟|次|周|天|斤|公斤)`).test(input)) return { error: '请填写正数' };
  const activeDays = input.replace(/(?:周末|双休日)(?:休息|不(?:锻炼|运动|训练|跑步|跑|走路|走))|(?:避开|不要|不想)(?:安排在|在)?(?:周末|双休日)/g, '');
  const preference = activeDays.replace(new RegExp(`(?:不要|不想|不能|不喜欢|避免|不|别)(?:再|去)?(?:${otherSports.source})`, 'g'), '')
    .replace(/(?:不想|不要|避免)(?:每天|天天|每日)/g, '');
  const positive = preference.replace(/(?:不想|不要|不能|不喜欢|避免|不|别)(?:再|去)?(?:跑步|慢跑|步行|散步|快走|走路|减肥|减脂|运动|训练|跑|走)/g, '');
  if (decline.test(input) || otherSports.test(positive)) return { error: '目前支持跑步和步行计划' };
  const run = /跑(?!步机)/.test(positive);
  const walk = /走|散步|步行|徒步/.test(positive);
  if (run && walk) return { error: '请选择跑步或步行中的一种' };
  if (run || walk) request.activity = run ? 'run' : 'walk';
  if (preference !== positive && !request.activity) {
    return { error: '请说明想做的运动' };
  }

  const target = positive.match(weightGoal);
  if (target || /减肥|减脂|减重|瘦身|燃脂/.test(positive)) request.weightLoss = true;
  if (target) {
    const weight = numberOf(target[1]);
    if (!(weight > 0 && Number.isFinite(weight))) return { error: '请检查目标重量' };
    request.weightTarget = `${weight} ${target[2]}`;
  }
  if (!fitness.test(positive) && !request.weightLoss && !wantsWorkoutPlan(positive)) {
    return { error: '请描述想要的跑步或步行计划' };
  }

  // Read the clock before durations so 19点30分 never counts as a workout.
  const rest = parseClock(positive, request);
  if (request.error) return { error: request.error };
  const { values, text: scheduleText } = extractWorkoutDurations(rest);
  if (new Set(values).size > 1) return { error: '请指定一个单次运动时长' };
  if (values.length) {
    const [minutes] = values;
    if (minutes < 5 || minutes > 120 || !Number.isInteger(minutes)) return { error: '每次时长为 5–120 分钟' };
    request.minutes = minutes;
  }
  const error = parseSchedule(withoutCommute(scheduleText), request, activeDays !== input);
  return error ? { error } : request;
}
