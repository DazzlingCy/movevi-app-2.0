export const POST_LIMIT = 500;
export const COMMENT_LIMIT = 200;
export const TITLE_LIMIT = 60;
export const PHOTO_LIMIT = 320_000;
export const REPORT_REASONS = ['广告或垃圾信息', '辱骂或骚扰', '色情或低俗', '虚假信息', '侵犯隐私', '其他'] as const;
export type ReportReason = typeof REPORT_REASONS[number];

type Message = { id: string; text: string; createdAt: number };
export type CommunityAuthor = { author: string; mine: boolean; official?: boolean };
type PublicMessage = Message & CommunityAuthor;
type LikeStatus = { liked: boolean; likes: number };
export type CommunityComment = PublicMessage & LikeStatus & { replyTo?: string };
export type CommunityPostExtras = { title?: string; photo?: string };
export type CommunityPost = PublicMessage & LikeStatus & CommunityPostExtras & {
  image?: string;
  reported: boolean;
  likers: CommunityAuthor[];
  comments: CommunityComment[];
};
export type CommunityMessage = PublicMessage & {
  kind: 'post-like' | 'comment-like' | 'comment' | 'reply';
  postId: string;
  commentId?: string;
  read: boolean;
};
export type CommunityCommand =
  | ({ action: 'publish'; text: string } & CommunityPostExtras)
  | { action: 'read'; messageId?: string }
  | { action: 'report'; postId: string; reason: ReportReason }
  | { action: 'comment'; postId: string; text: string; replyTo?: string }
  | { action: 'like'; postId: string; commentId?: string; liked: boolean };
export type CommunitySnapshot = { posts: CommunityPost[]; messages: CommunityMessage[]; newLike: boolean };

type StoredMessage = Message & { owner: string };
type StoredComment = StoredMessage & { replyTo?: string; initialLikes?: number; likedBy?: string[] };
type StoredPost = StoredMessage & CommunityPostExtras & {
  image?: string;
  initialLikes?: number;
  likedBy: string[];
  reports?: { reporter: string; reason: ReportReason; createdAt: number }[];
  comments: StoredComment[];
};
type StoredNotification = Omit<CommunityMessage, keyof CommunityAuthor> & { sender: string; recipient: string };
export type CommunityState = { authors: Record<string, string>; posts: StoredPost[]; messages?: StoredNotification[] };

const officialOwner = 'movevi';

export function followingPosts(posts: CommunityPost[], isFollowed: (author: string) => boolean) {
  return posts.filter(post => !post.mine && (post.official || isFollowed(post.author)));
}

const sampleRunners = [
  '唐小雨', '陆晨', '方圆', '夏小溪', '许安然', '陶一鸣', '贺星河', '宋禾', '何嘉树',
  '舒晴', '梁川', '张小北', '余乐', '杨帆', '孟可', '程南', '罗语桐', '高原',
];

// Older stores assigned names only on the first post or comment. Resolve existing likes
// before adding or removing anyone, and persist those assignments on the next change.
function authorNames(state: CommunityState, user?: string) {
  const authors = { ...state.authors };
  const names = ['陈子航', '江一帆', '白露', '夏宁', '沈知远', '苏小北', '乔安', '顾南风'];
  const used = new Set(Object.values(authors));
  let index = 0;
  function register(id: string) {
    if (Object.hasOwn(authors, id)) return;
    let name: string;
    do {
      name = names[index % names.length] + (index >= names.length ? Math.floor(index / names.length) + 1 : '');
      index++;
    } while (used.has(name));
    authors[id] = name;
    used.add(name);
  }
  for (const post of state.posts) post.likedBy.forEach(register);
  if (user) register(user);
  return authors;
}

export class CommunityError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function seedCommunity(now: number): CommunityState {
  const ago = (minutes: number) => now - minutes * 60000;
  return {
    authors: {
      [officialOwner]: '木卫六官方',
      lin: '林小满', xu: '许景行', zhou: '周念', he: '禾苗', lu: '陆小舟', wan: '晚风',
      qi: '小七', wen: '温屿', tang: '一颗糖', peng: '大鹏', mao: '猫不熬夜',
      su: '苏打水', ye: '叶半夏', mu: '木木', ran: '小冉',
    },
    posts: [
      {
        id: 'sydney', owner: 'lin', createdAt: ago(12), image: 'beach-sydney',
        text: '今天沿着悉尼海岸跑了 5 公里，最后一段把音乐关了。你们跑海边路线时喜欢听歌还是听海浪？',
        initialLikes: 18, likedBy: [],
        comments: [
          { id: 'sydney-1', owner: 'zhou', createdAt: ago(8), text: '海边我也会关掉音乐，听浪声特别放松。', initialLikes: 3 },
          { id: 'sydney-2', owner: 'xu', createdAt: ago(3), text: '前半程听歌，后半程留给海浪。' },
        ],
      },
      {
        id: 'pace', owner: 'xu', createdAt: ago(46),
        text: '每次跑 3 公里，第一公里总会跑快，最后一公里就很吃力。大家怎么稳住节奏？',
        initialLikes: 9, likedBy: [],
        comments: [
          { id: 'pace-1', owner: 'lin', createdAt: ago(29), text: '我会先慢跑一首歌的时间，再慢慢提速。' },
        ],
      },
      {
        id: 'kyoto', owner: 'zhou', createdAt: ago(132), image: 'break-kyoto',
        text: '午休在京都的小巷里走了 20 分钟，刚好够回去泡杯茶。你们还跑过哪些适合午休的短路线？',
        initialLikes: 12, likedBy: [], comments: [],
      },
      {
        id: 'auckland', owner: 'he', createdAt: ago(153), image: 'forest-auckland',
        title: '第一次一口气跑完 3 公里',
        text: '跑到林子里这个弯的时候还剩四百米。本来想走两步，结果一拐过去就跑完了！',
        initialLikes: 16, likedBy: [], comments: [
          { id: 'auckland-1', owner: 'xu', createdAt: ago(141), text: '恭喜！我还记得第一次跑完 3 公里，截图发了全家群。', initialLikes: 5 },
          { id: 'auckland-2', owner: 'he', createdAt: ago(135), replyTo: 'auckland-1', text: '哈哈哈，我妈刚给我回了三朵玫瑰。' },
        ],
      },
      {
        id: 'official-greenway', owner: officialOwner, createdAt: ago(175), image: 'forest-philadelphia',
        text: '#路线推荐# 费城绿道这段 3.8 公里，一路有红枫和溪流。你还想在哪座城市跑秋天的路线？',
        initialLikes: 8, likedBy: [], comments: [],
      },
      {
        id: 'podcast', owner: 'lu', createdAt: ago(194),
        text: '有人跑步的时候听相声吗？昨天听到一半笑岔气了，求个没那么好笑的播客。',
        initialLikes: 8, likedBy: [], comments: [
          { id: 'podcast-1', owner: 'mao', createdAt: ago(181), text: '我听历史故事，一集差不多跑半小时。' },
        ],
      },
      {
        id: 'singapore', owner: 'wan', createdAt: ago(238), image: 'break-singapore',
        text: '#下班夜跑# 昨晚开完会已经九点了。选了滨海湾，边跑边看水里的倒影，二十分钟过得真快。',
        initialLikes: 10, likedBy: [], comments: [],
      },
      {
        id: 'bali', owner: 'qi', createdAt: ago(342), image: 'beach-bali',
        text: '巴厘岛这段我截了三次图，终于把太阳和礁石都截进去了。拿去当锁屏了。',
        initialLikes: 13, likedBy: [], comments: [
          { id: 'bali-1', owner: 'zhou', createdAt: ago(310), text: '这张好漂亮！我现在的锁屏还是京都。', initialLikes: 2 },
        ],
      },
      {
        id: 'phone', owner: 'wen', createdAt: ago(455), title: '跑步机上怎么放手机？',
        text: '放面板上刚好挡住时间，揣兜里又一直晃。大家都放哪儿？',
        initialLikes: 2, likedBy: [], comments: [
          { id: 'phone-1', owner: 'mu', createdAt: ago(426), text: '我用的运动腰包，手机放后腰那边。' },
        ],
      },
      {
        id: 'buenos-aires', owner: 'tang', createdAt: ago(660), image: 'break-buenos-aires',
        text: '#午休走一走# 今天跟同事并排走了二十分钟，顺便把这条街的房子分了。她要黄色那栋，我要蓝的。',
        initialLikes: 7, likedBy: [], comments: [],
      },
      {
        id: 'official-team', owner: officialOwner, createdAt: ago(720),
        text: '#跑步搭子# 一个人早跑，一个人夜跑，也能一起攒里程。在「福利」里组队，选好城市或运动模式，达标后两人都能领金币。',
        initialLikes: 11, likedBy: [], comments: [],
      },
      {
        id: 'giza', owner: 'peng', createdAt: ago(891), image: 'architecture-giza',
        text: '女儿问我今天跑去哪儿，我说埃及。现在她每天吃完饭都催我去跑步，想看明天去哪儿。',
        initialLikes: 14, likedBy: [], comments: [
          { id: 'giza-1', owner: 'ran', createdAt: ago(870), text: '下次让小朋友当导游，拿着地球仪选一站。', initialLikes: 6 },
        ],
      },
      {
        id: 'earphones', owner: 'mao', createdAt: ago(1010),
        text: '跑前找耳机找了十五分钟，跑了十二分钟。明天争取反过来。',
        initialLikes: 15, likedBy: [], comments: [
          { id: 'earphones-1', owner: 'lin', createdAt: ago(935), text: '这十五分钟也没少走路。', initialLikes: 4 },
        ],
      },
      {
        id: 'miami', owner: 'su', createdAt: ago(1140), image: 'beach-miami',
        title: '给自己找了个折返点',
        text: '以前在海边晨跑，看见这个粉色救生屋就往回跑。今天在跑步机上又见到它了。',
        initialLikes: 5, likedBy: [], comments: [],
      },
      {
        id: 'florence', owner: 'ye', createdAt: ago(1495), image: 'break-florence',
        text: '一看到佛罗伦萨这个红顶，就想起当年爬完穹顶，第二天下楼梯得扶着墙。今天老老实实走平路。',
        initialLikes: 6, likedBy: [], comments: [],
      },
      {
        id: 'monthly', owner: 'mu', createdAt: ago(1620),
        text: '#跑步打卡# 这个月跑了 41 公里。翻了下记录，最长的一次才 4 公里，零零碎碎也能攒这么多。',
        initialLikes: 11, likedBy: [], comments: [
          { id: 'monthly-1', owner: 'he', createdAt: ago(1347), text: '再跑两公里就超过一个全马了！' },
        ],
      },
      {
        id: 'paris', owner: 'ran', createdAt: ago(1910), image: 'architecture-paris',
        text: '跑到巴黎圣母院，刚好耳机里切到一首法语歌。还有谁会按城市挑歌？',
        initialLikes: 0, likedBy: [], comments: [],
      },
    ],
  };
}

export function seedCommunityPreview(now: number): CommunityState {
  const state = seedCommunity(now);
  const ago = (minutes: number) => now - minutes * 60_000;
  state.authors = authorNames(state, 'local');
  function myComment(postId: string, text: string, minutes: number) {
    const post = state.posts.find(item => item.id === postId)!;
    const id = `${postId}-preview`;
    post.comments.push({ id, owner: 'local', text, createdAt: ago(minutes) });
    return id;
  }
  const podcast = myComment('podcast', '我听旅行访谈，刚好能跟着路线换城市。', 155);
  const forest = myComment('auckland', '第一个 3 公里值得好好庆祝！', 110);
  const kyoto = myComment('kyoto', '我也爱走京都这条，最喜欢石板小巷那一段。', 95);
  const pace = myComment('pace', '我会先慢跑五分钟，到第二公里再加速。', 24);
  applyCommunityCommand(state, 'mao', { action: 'like', postId: 'podcast', commentId: podcast, liked: true }, ago(83));
  applyCommunityCommand(state, 'he', { action: 'like', postId: 'auckland', commentId: forest, liked: true }, ago(54));
  applyCommunityCommand(state, 'zhou', {
    action: 'comment', postId: 'kyoto', replyTo: kyoto, text: '我也是！那一段我还特意放慢了脚步。',
  }, ago(32));
  applyCommunityCommand(state, 'lin', { action: 'like', postId: 'kyoto', commentId: kyoto, liked: true }, ago(16));
  applyCommunityCommand(state, 'xu', {
    action: 'comment', postId: 'pace', replyTo: pace, text: '今晚就按你这个节奏试试，跑完来报到！',
  }, ago(3));
  return state;
}

function messageText(value: string, limit: number) {
  const text = typeof value === 'string' ? value.trim() : '';
  const label = limit === POST_LIMIT ? '帖子' : '评论';
  if (!text) throw new CommunityError(`${label}内容不能为空`);
  if (text.length > limit) throw new CommunityError(`${label}最多 ${limit} 字`);
  return text;
}

function postExtras({ title, photo }: CommunityPostExtras): CommunityPostExtras {
  const extras: CommunityPostExtras = {};
  if (title !== undefined) {
    if (typeof title !== 'string') throw new CommunityError('标题格式无效');
    const trimmed = title.trim();
    if (trimmed.length > TITLE_LIMIT) throw new CommunityError(`标题最多 ${TITLE_LIMIT} 字`);
    if (trimmed) extras.title = trimmed;
  }
  if (photo !== undefined) {
    const prefix = 'data:image/jpeg;base64,';
    if (typeof photo !== 'string' || !photo.startsWith(prefix)) throw new CommunityError('请选择 JPEG 照片');
    if (photo.length > PHOTO_LIMIT) throw new CommunityError('照片过大，请换一张照片', 413);
    const encoded = photo.slice(prefix.length);
    // Canvas JPEGs begin with FF D8 FF and end with FF D9.
    if (encoded.length % 4 !== 0 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(encoded)
      || !atob(encoded.slice(-8)).endsWith('\xff\xd9')) {
      throw new CommunityError('照片格式无效，请重新选择');
    }
    extras.photo = photo;
  }
  return extras;
}

const newId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');

// Called on a freshly loaded state. Only persist the state after this succeeds.
export function applyCommunityCommand(state: CommunityState, user: string, command: CommunityCommand, now: number): boolean {
  const message = (limit: number, value: string): StoredMessage => {
    const text = messageText(value, limit);
    state.authors = authorNames(state, user);
    return { id: newId(), owner: user, text, createdAt: now };
  };

  if (command?.action === 'read') {
    for (const item of state.messages ?? []) {
      if (item.recipient === user && (command.messageId === undefined || item.id === command.messageId)) item.read = true;
    }
    return false;
  }
  if (command?.action === 'publish') {
    state.posts.unshift({ ...postExtras(command), ...message(POST_LIMIT, command.text), likedBy: [], comments: [] });
    return false;
  }
  if (command?.action !== 'comment' && command?.action !== 'like' && command?.action !== 'report') {
    throw new CommunityError('操作无效');
  }
  const post = state.posts.find(item => item.id === command.postId);
  if (!post) throw new CommunityError('帖子不存在，请刷新后重试', 404);
  const notify = (recipient: string, kind: CommunityMessage['kind'], text: string, commentId?: string) => {
    if (recipient === user) return;
    const messages = state.messages ??= [];
    messages.unshift({
      id: newId(), sender: user, recipient, kind, postId: post.id, ...(commentId && { commentId }),
      text, createdAt: now, read: false,
    });
  };
  if (command.action === 'report') {
    if (!REPORT_REASONS.includes(command.reason)) throw new CommunityError('请选择有效的举报原因');
    const reports = post.reports ??= [];
    if (!reports.some(report => report.reporter === user)) {
      reports.push({ reporter: user, reason: command.reason, createdAt: now });
    }
    return false;
  }
  if (command.action === 'comment') {
    const { replyTo } = command;
    const parent = replyTo === undefined ? undefined : post.comments.find(comment => comment.id === replyTo);
    if (replyTo !== undefined && !parent) throw new CommunityError('要回复的评论不存在，请刷新后重试', 404);
    const comment = { ...message(COMMENT_LIMIT, command.text), ...(replyTo && { replyTo }) };
    post.comments.push(comment);
    notify(parent?.owner ?? post.owner, parent ? 'reply' : 'comment', comment.text, comment.id);
    return false;
  }
  if (typeof command.liked !== 'boolean') throw new CommunityError('点赞状态无效');
  const target = command.commentId === undefined ? post : post.comments.find(item => item.id === command.commentId);
  if (!target) throw new CommunityError('评论不存在，请刷新后重试', 404);
  const index = target.likedBy?.indexOf(user) ?? -1;
  if (command.liked === (index !== -1)) return false;
  state.authors = authorNames(state, user);
  const likedBy = target.likedBy ??= [];
  const kind = command.commentId === undefined ? 'post-like' : 'comment-like';
  if (command.liked) {
    likedBy.push(user);
    notify(target.owner, kind, kind === 'post-like' ? post.title || post.text : target.text, command.commentId);
  } else {
    likedBy.splice(index, 1);
    if (state.messages) {
      state.messages = state.messages.filter(item => !(item.sender === user && item.kind === kind
        && item.postId === post.id && item.commentId === command.commentId));
    }
  }
  return command.liked;
}

export function communitySnapshot(state: CommunityState, user: string, newLike = false): CommunitySnapshot {
  const authors = authorNames(state);
  function profile(owner: string): CommunityAuthor {
    return { mine: owner === user, author: owner === user ? '沐小六' : authors[owner], ...(owner === officialOwner && { official: true }) };
  }
  function visible({ id, text, createdAt, owner }: StoredMessage): PublicMessage {
    return { id, text, createdAt, ...profile(owner) };
  }
  const posts = state.posts.map(post => {
    const likers = post.likedBy.map(profile).reverse();
    if (post.initialLikes) {
      const runners = sampleRunners.filter(name => name !== authors[post.owner]).slice(-post.initialLikes);
      for (const author of runners) likers.push({ author, mine: false });
    }
    return {
      ...visible(post),
      ...(post.title && { title: post.title }),
      ...(post.photo && { photo: post.photo }),
      image: post.image,
      reported: post.reports?.some(report => report.reporter === user) ?? false,
      liked: likers.some(person => person.mine),
      likes: likers.length,
      likers,
      comments: post.comments.map(comment => ({
        ...visible(comment), ...(comment.replyTo && { replyTo: comment.replyTo }),
        liked: comment.likedBy?.includes(user) ?? false,
        likes: (comment.initialLikes ?? 0) + (comment.likedBy?.length ?? 0),
      })).sort((a, b) => a.createdAt - b.createdAt),
    };
  }).sort((a, b) => b.createdAt - a.createdAt);
  const messages = (state.messages ?? []).filter(item => item.recipient === user)
    .map(({ sender, recipient, ...item }) => ({ ...item, ...profile(sender) }))
    .sort((a, b) => b.createdAt - a.createdAt);
  return { posts, messages, newLike };
}

export const COMMUNITY_PREVIEW_KEY = 'movevi-community-preview-v1';

export function localCommunityRequest(storage: Pick<Storage, 'getItem' | 'setItem'>, command?: CommunityCommand) {
  const raw = storage.getItem(COMMUNITY_PREVIEW_KEY);
  const state: CommunityState = raw === null ? seedCommunity(Date.now()) : JSON.parse(raw);
  const newLike = command !== undefined && applyCommunityCommand(state, 'local', command, Date.now());
  const snapshot = communitySnapshot(state, 'local', newLike);
  if (raw === null || command) storage.setItem(COMMUNITY_PREVIEW_KEY, JSON.stringify(state));
  return snapshot;
}
