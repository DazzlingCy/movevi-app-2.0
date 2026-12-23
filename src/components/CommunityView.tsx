import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronLeft, Heart, Mail, MessageCircle, Plus, Send, SquarePen, UserRound, X } from 'lucide-react';
import { COMMUNITY_REWARDS, type CommunityAction, type CommunityTasks } from '../journey/coinRewards';
import { COMMENT_LIMIT, followingPosts, type CommunityAuthor, type CommunityComment, type CommunityMessage, type CommunityPost, type ReportReason } from '../journey/community';
import { communityPreview, useCommunity } from '../journey/useCommunity';
import { RUN_SCENES, runSceneImage } from '../journey/runScenes';
import { imagePlaceholderStyle, useImagePlaceholder } from '../journey/useImagePlaceholder';
import { markImageReady } from '../journey/imageLoading';
import CommunityComposer from './CommunityComposer';
import CommunityPostMenu from './CommunityPostMenu';
import Modal from './journey/Modal';
import styles from './CommunityView.module.css';

interface Props {
  tasks: CommunityTasks;
  onComplete: (action: CommunityAction) => Promise<boolean>;
  onClaim: (action: CommunityAction) => Promise<number | null>;
  onBack: () => void;
  onToast: (message: string) => void;
}

type Screen = 'feed' | 'compose' | 'inbox' | { postId: string; replies: boolean; fromInbox?: boolean; commentId?: string };
const feeds = ['关注', '发现'] as const;
type Feed = typeof feeds[number];
const labels = { post: '发帖', like: '点赞', comment: '评论' };
const taskIcons = { post: SquarePen, like: Heart, comment: MessageCircle };
const taskStatus = { incomplete: '未完成', claimable: '可领取', claimed: '已领' };
const actions = Object.keys(COMMUNITY_REWARDS) as CommunityAction[];
// Rows in the local 6 × 6 portrait sheet. Keep identities independent of feed order.
const portraits = [
  '林小满', '许景行', '周念', '禾苗', '陆小舟', '晚风',
  '小七', '温屿', '一颗糖', '大鹏', '猫不熬夜', '苏打水',
  '叶半夏', '木木', '小冉', '唐小雨', '陆晨', '方圆',
  '夏小溪', '许安然', '陶一鸣', '贺星河', '宋禾', '何嘉树',
  '舒晴', '梁川', '张小北', '余乐', '杨帆', '孟可',
  '程南', '罗语桐', '高原', '陈子航', '江一帆', '白露',
];
const scenes = new Map(RUN_SCENES.flatMap(scene => scene.entries.map(entry => [entry.image, entry] as const)));
const fullTime = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function elapsedTime(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  return fullTime.format(at);
}

function useFollowing(onToast: Props['onToast']) {
  const key = 'movevi-community-following';
  const [items, setItems] = useState<string[]>(() => {
    if (communityPreview) return communityPreview.following;
    try {
      const stored = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(stored) ? stored : [];
    } catch { return []; }
  });
  const has = (value: string) => items.includes(value);
  const toggle = (value: string) => {
    const next = has(value) ? items.filter(item => item !== value) : [value, ...items];
    try {
      if (communityPreview) communityPreview.following = next;
      else localStorage.setItem(key, JSON.stringify(next));
      setItems(next);
    } catch { onToast('未能保存，请检查浏览器存储空间'); }
  };
  return { has, toggle };
}

function Avatar({ item }: { item: CommunityAuthor }) {
  const photo = item.official ? 'images/community/official.png' : item.mine ? 'images/journey/mileage-profile-avatar.webp' : null;
  const index = portraits.indexOf(item.author);
  return <span className={styles.avatar} aria-hidden="true">
    {photo ? <img src={import.meta.env.BASE_URL + photo} alt="" />
      : index < 0 ? <UserRound size={18} />
      : <span style={{ backgroundPosition: `${index % 6 * 20}% ${Math.floor(index / 6) * 20}%` }} />}
  </span>;
}

function Author({ item, detailed = false }: { item: CommunityAuthor & { createdAt?: number }; detailed?: boolean }) {
  return <div className={styles.author}>
    <Avatar item={item} />
    <strong>{item.author}</strong>
    {item.createdAt !== undefined && <time dateTime={new Date(item.createdAt).toISOString()}>{detailed ? fullTime.format(item.createdAt) : elapsedTime(item.createdAt)}</time>}
  </div>;
}

const messageTypes = { 'post-like': '赞了你的帖子', 'comment-like': '赞了你的评论', comment: '评论了你的帖子', reply: '回复了你' };
const filters = ['全部', '评论与回复', '赞'] as const;

function Inbox({ messages, hidden, onBack, onOpen, onReadAll }: {
  messages: CommunityMessage[];
  hidden: boolean;
  onBack: () => void;
  onOpen: (message: CommunityMessage) => void;
  onReadAll: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<typeof filters[number]>('全部');
  const [reading, setReading] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const visible = messages.filter(({ kind }) => filter === '全部' ||
    (filter === '赞' ? kind === 'post-like' || kind === 'comment-like' : kind === 'comment' || kind === 'reply'));
  return <section className={styles.inbox} hidden={hidden}>
    <header className={styles.bar}>
      <button type="button" aria-label="返回社区" onClick={onBack}><ChevronLeft /></button>
      <h1>消息</h1>
      <button type="button" className={styles.readAll} disabled={reading || !messages.some(item => !item.read)}
        onClick={async () => {
          setReading(true);
          try { await onReadAll(); } finally { setReading(false); }
        }}>全部已读</button>
    </header>
    <nav className={styles.filters} aria-label="消息类型">
      {filters.map(name => <button key={name} type="button" aria-pressed={filter === name}
        onClick={() => { setFilter(name); list.current?.scrollTo(0, 0); }}>{name}</button>)}
    </nav>
    <div className={styles.scroll} ref={list}>
      {!visible.length && <p className={styles.empty}>暂无消息</p>}
      {visible.map(message => <button key={message.id} className={styles.message} type="button"
        onClick={() => onOpen(message)} data-unread={!message.read}>
        {!message.read && <span className="sr-only">未读</span>}
        <Avatar item={message} />
        <span className={styles.messageText}>
          <span><strong>{message.author}</strong><time dateTime={new Date(message.createdAt).toISOString()}>{elapsedTime(message.createdAt)}</time></span>
          <span className={styles.event}>
            {message.kind.endsWith('-like') ? <Heart size={14} fill="currentColor" /> : <MessageCircle size={14} />}
            {messageTypes[message.kind]}
          </span>
          <span>{message.text}</span>
        </span>
      </button>)}
    </div>
  </section>;
}

function DailyRewards({ tasks, onClaim, onToast }: Pick<Props, 'tasks' | 'onClaim' | 'onToast'>) {
  const [pending, setPending] = useState<CommunityAction>();
  const [receipt, setReceipt] = useState<{ coins: number; replay: boolean }>();
  const completed = actions.filter(action => tasks[action] !== 'incomplete').length;

  useEffect(() => {
    if (!receipt) return;
    const timer = window.setTimeout(() => setReceipt(undefined), communityPreview ? 2000 : 1800);
    return () => window.clearTimeout(timer);
  }, [receipt]);

  async function claim(action: CommunityAction) {
    if (pending || tasks[action] !== 'claimable') return;
    setPending(action);
    try {
      const coins = await onClaim(action);
      if (coins === null) return onToast('任务已刷新');
      if (coins === 0 && !communityPreview) return onToast('今日已领');
      onToast('');
      setReceipt({ coins: coins || COMMUNITY_REWARDS[action], replay: coins === 0 });
    } catch {
      onToast('领取失败，请重试');
    } finally {
      setPending(undefined);
    }
  }

  return <section className={styles.rewards} aria-label="社区金币奖励">
    <h2>互动赚金币
      <span>今日完成 {completed}/{actions.length}</span>
    </h2>
    <div className={styles.nodes}>
      {actions.map(action => {
        const Icon = taskIcons[action];
        const status = tasks[action];
        const amount = COMMUNITY_REWARDS[action].toLocaleString('zh-CN');
        const state = pending === action ? '领取中' : taskStatus[status];
        return <button type="button" key={action} data-status={status}
          aria-label={`${labels[action]}奖励，${amount} 金币，${state}`}
          aria-busy={pending === action}
          disabled={status !== 'claimable' || !!pending} onClick={() => claim(action)}>
          <span className={styles.taskIcon} aria-hidden="true"><Icon size={18} /></span>
          <strong>{amount} <small>金币</small></strong>
          <span className={styles.nodeState}>
            {status !== 'claimable' && labels[action]}
            {status !== 'incomplete' && <span>{state}</span>}
          </span>
        </button>;
      })}
    </div>
    {receipt && <Modal className={styles.receipt} backdropClassName={styles.receiptBackdrop}
      labelId="community-receipt" onClose={() => setReceipt(undefined)}>
      <button type="button" aria-label="关闭奖励提示" onClick={() => setReceipt(undefined)}>
        <span className={styles.receiptArt} aria-hidden="true">
          <img src={import.meta.env.BASE_URL + 'images/community/energy-coin.webp'} alt="" width="80" height="80" />
        </span>
        <span id="community-receipt" className={styles.receiptText}>
          <span><Check size={16} aria-hidden="true" />领取成功</span>
          <strong>{!receipt.replay && '+'}{receipt.coins.toLocaleString('zh-CN')} <small>金币</small></strong>
        </span>
      </button>
    </Modal>}
  </section>;
}

function PostContent({ post, preview = false }: { post: CommunityPost; preview?: boolean }) {
  const scene = post.image ? scenes.get(post.image) : undefined;
  const photo = post.photo ?? (scene && runSceneImage(scene, preview ? 'card' : 'cover'));
  const [loadedPhoto, setLoadedPhoto] = useState<string>();
  const placeholder = useImagePlaceholder(photo, !!scene && !post.photo && loadedPhoto !== photo);
  return <>
    {post.title && <strong className={styles.title}>{post.title}</strong>}
    <span className={styles.text}>
      {post.text.split(/(#[^#\n]+#|#[^#\s]+)/g).map((part, index) => index % 2 ? <span className={styles.topic} key={index}>{part}</span> : part)}
    </span>
    {photo && <img className={styles.photo} data-upload={!!post.photo} src={photo} loading={preview ? 'lazy' : 'eager'} decoding="async"
      style={imagePlaceholderStyle(placeholder)}
      onLoad={() => { if (scene && !post.photo) markImageReady(photo); setLoadedPhoto(photo); }}
      alt={scene?.title ?? '帖子配图'} />}
  </>;
}

interface PostActions {
  post: CommunityPost;
  onLike: (post: CommunityPost, comment?: CommunityComment) => Promise<void>;
}

function LikeButton({ post, onLike, comment, iconOnly }: PostActions & { comment?: CommunityComment; iconOnly?: boolean }) {
  const [pending, setPending] = useState(false);
  const { liked, likes } = comment ?? post;
  return <button type="button" className={styles.like} aria-pressed={liked} disabled={pending}
    aria-label={`${liked ? '取消点赞' : '点赞'}${comment ? '评论' : ''}，${likes} 个赞`}
    onClick={async () => {
      setPending(true);
      try { await onLike(post, comment); } finally { setPending(false); }
    }}>
    <Heart size={comment ? 18 : 20} fill={liked ? 'currentColor' : 'none'} aria-hidden="true" />
    {!iconOnly && (likes || (comment ? null : '点赞'))}
  </button>;
}

function Actions({ post, onLike, onDiscuss }: PostActions & { onDiscuss: () => void }) {
  return <div className={styles.actions}>
    <LikeButton post={post} onLike={onLike} />
    <button type="button" aria-label={`评论，${post.comments.length} 条`} onClick={onDiscuss}>
      <MessageCircle size={20} aria-hidden="true" />{post.comments.length || '回复'}
    </button>
  </div>;
}

function PostDetail({ post, onLike, following, onBack, fromInbox, showReplies, commentId, onComment, onReport }: PostActions & {
  following: ReturnType<typeof useFollowing>;
  onBack: () => void;
  showReplies: boolean;
  fromInbox?: boolean;
  commentId?: string;
  onComment: (text: string, replyTo?: string) => Promise<void>;
  onReport: (reason: ReportReason) => Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [section, setSection] = useState<'post' | 'replies' | 'likes'>(showReplies ? 'replies' : 'post');
  const showLikes = section === 'likes';
  const [target, setTarget] = useState<CommunityComment | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const interactions = useRef<HTMLElement>(null);
  const linkedComment = useRef<HTMLElement>(null);
  const followed = following.has(post.author);
  const authors = new Map(post.comments.map(comment => [comment.id, comment.author]));

  useLayoutEffect(() => {
    if (section === 'replies' && linkedComment.current) linkedComment.current.scrollIntoView({ block: 'center' });
    else if (section !== 'post') interactions.current?.scrollIntoView({ block: 'start' });
  }, [section]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await onComment(draft.trim(), target?.id);
      setDraft('');
      setTarget(null);
      setSection('replies');
      requestAnimationFrame(() => list.current?.scrollTo(0, list.current.scrollHeight));
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请重试');
    } finally { setSaving(false); }
  }

  return <section className={styles.detail}>
    <header className={styles.bar}>
      <button type="button" aria-label={fromInbox ? '返回消息' : '返回社区'} onClick={onBack}><ChevronLeft /></button>
      <h1>帖子详情</h1>
      <CommunityPostMenu reported={post.reported} onReport={onReport} />
    </header>
    <div className={styles.scroll} ref={list}>
      <article className={styles.story}>
        <header>
          <Author item={post} detailed />
          {!post.mine && !post.official && <button type="button" className={styles.follow} aria-pressed={followed}
            onClick={() => following.toggle(post.author)}>
            <span>{followed ? '已关注' : <><Plus size={14} aria-hidden="true" />关注</>}</span>
          </button>}
        </header>
        <PostContent post={post} />
      </article>
      <section className={styles.interactions} ref={interactions} aria-label="帖子互动">
        <div className={styles.interactionBar}>
          <nav className={styles.tabs} aria-label="互动详情">
            <button type="button" aria-pressed={!showLikes} onClick={() => setSection('replies')}>
              回复 <span>{post.comments.length}</span>
            </button>
            <button type="button" aria-pressed={showLikes} onClick={() => setSection('likes')}>
              赞 <span>{post.likes}</span>
            </button>
          </nav>
          <LikeButton post={post} onLike={onLike} iconOnly />
        </div>
        {showLikes ? <ul className={styles.likers} aria-label="点赞详情">
          {!post.likes && <li className={styles.empty}>还没有人点赞</li>}
          {post.likers.map(person => <li key={person.author}>
            <Author item={person} />
            <Heart size={16} fill="currentColor" aria-hidden="true" />
          </li>)}
        </ul> : <section className={styles.replies} aria-label="全部回复">
          {!post.comments.length && <p className={styles.empty}>还没有回复，来聊聊吧</p>}
          {post.comments.map(comment => <article key={comment.id} ref={comment.id === commentId ? linkedComment : undefined}
            className={comment.id === commentId ? styles.linkedComment : undefined}>
            <Author item={comment} />
            <p>{comment.replyTo && authors.has(comment.replyTo) && <span>回复 {authors.get(comment.replyTo)} </span>}{comment.text}</p>
            <footer>
              <button type="button" disabled={saving} aria-label={`回复${comment.author}`}
                onClick={() => { setTarget(comment); input.current?.focus({ preventScroll: true }); }}>回复</button>
              <LikeButton post={post} comment={comment} onLike={onLike} />
            </footer>
          </article>)}
        </section>}
      </section>
    </div>
    <form className={styles.comment} onSubmit={submit}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {target && <div className={styles.target}>
        <span>回复 {target.author}</span>
        <button type="button" aria-label="取消回复" disabled={saving} onClick={() => setTarget(null)}><X size={16} /></button>
      </div>}
      <div className={styles.inputRow}>
        <textarea ref={input} aria-label="评论内容" placeholder="写回复…" rows={1} maxLength={COMMENT_LIMIT}
          value={draft} readOnly={saving} onChange={event => setDraft(event.target.value)} />
        <button type="submit" disabled={saving || !draft.trim()}>
          <span>{saving ? '发送中' : <><Send size={16} aria-hidden="true" />发送</>}</span>
        </button>
      </div>
    </form>
  </section>;
}

export default function CommunityView({ tasks, onComplete, onClaim, onBack, onToast }: Props) {
  const { posts, messages, loading, error, reload, publish, comment, setLiked, report, markRead } = useCommunity();
  const unread = messages.filter(message => !message.read).length;
  const [screen, setScreen] = useState<Screen>('feed');
  const [tab, setTab] = useState<Feed>('发现');
  const following = useFollowing(onToast);
  const page = useRef<HTMLElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const thread = typeof screen === 'object' && posts.find(post => post.id === screen.postId);
  const inFeed = screen === 'feed' || (typeof screen === 'object' && !thread);
  const inInbox = screen === 'inbox' || (typeof screen === 'object' && screen.fromInbox);

  async function readMessages(id?: string) {
    try {
      await markRead(id);
      if (!id) onToast('全部已读');
    } catch { onToast('未能更新已读状态，请重试'); }
  }

  // The keyboard can both pan the visual viewport and scroll the document on iOS.
  // Inset the contents of the full-height page so the header stays at the visible top.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const root = page.current;
    if (inFeed || !viewport || !root) return;
    let frame = 0;
    let layoutWidth = 0;
    const sync = () => {
      frame = 0;
      const bounds = root.getBoundingClientRect();
      // Some webviews shrink the layout viewport itself. Keep the post photo
      // at its reading size while typing, but allow rotation to reflow it.
      if (layoutWidth !== window.innerWidth || !root.querySelector('textarea:focus')) {
        layoutWidth = window.innerWidth;
        root.style.setProperty('--story-viewport-height', `${window.innerHeight}px`);
      }
      const zoomed = Math.abs(viewport.scale - 1) > .01;
      const top = zoomed ? 0 : Math.max(0, viewport.offsetTop - bounds.top);
      const bottom = zoomed ? 0 : Math.max(0, bounds.bottom - viewport.offsetTop - viewport.height);
      root.style.paddingTop = top > .5 ? `${top}px` : '';
      root.style.paddingBottom = bottom > .5 ? `${bottom}px` : '';
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    sync();
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      root.style.paddingTop = '';
      root.style.paddingBottom = '';
      root.style.removeProperty('--story-viewport-height');
    };
  }, [inFeed]);

  async function completeTask(action: CommunityAction) {
    try {
      if (await onComplete(action)) onToast(`${labels[action]}奖励可领`);
      else if (action === 'post') onToast('发布成功');
    } catch {
      onToast(`${labels[action]}成功，任务进度未能保存`);
    }
  }

  async function toggleLike(post: CommunityPost, comment?: CommunityComment) {
    try {
      if (await setLiked(post.id, !(comment ?? post).liked, comment?.id)) await completeTask('like');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '点赞失败，请重试');
    }
  }

  function selectFeed(next: Feed) {
    setTab(next);
    // Publishing also switches back from the editor, where the feed is hidden.
    requestAnimationFrame(() => feed.current?.scrollTo(0, 0));
  }
  // Only other runners' interactions contribute to ranking, so a like doesn't move a post under the finger.
  const popularity = (post: CommunityPost) => post.likes - Number(post.liked)
    + post.comments.filter(reply => !reply.mine).length;
  // Keep a just-published post visible when returning from the composer.
  const priority = (post: CommunityPost) => post.mine && post === posts[0] ? 2 : Number(following.has(post.author));
  const visiblePosts = tab === '关注' ? followingPosts(posts, following.has)
    : [...posts].sort((a, b) => priority(b) - priority(a) || popularity(b) - popularity(a));

  return <main ref={page} className={styles.page} id="main-content">
    <section className={styles.timeline} hidden={!inFeed}>
      <header className={styles.bar}>
        <button type="button" onClick={onBack} aria-label="返回世界"><ChevronLeft /></button>
        <h1>社区</h1>
        <button type="button" className={styles.mail} aria-label={unread ? `消息，${unread} 条未读` : '消息'}
          onClick={() => setScreen('inbox')}>
          <Mail aria-hidden="true" />
          {unread > 0 && <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
        </button>
      </header>
      <nav className={styles.tabs} aria-label="社区内容">
        {feeds.map(name => <button type="button" key={name} aria-pressed={name === tab}
          onClick={() => selectFeed(name)}>{name}</button>)}
      </nav>
      <div ref={feed} className={styles.scroll}>
        <DailyRewards tasks={tasks} onClaim={onClaim} onToast={onToast} />
        {loading && !posts.length && <p className={styles.empty} role="status">正在加载…</p>}
        {error && <div className={styles.error} role="alert">{error}<button type="button" onClick={reload}>重试</button></div>}
        {!error && !loading && !visiblePosts.length && <p className={styles.empty}>
          {tab === '关注' ? '暂无新内容' : '还没有帖子，来发第一条吧'}
        </p>}
        {visiblePosts.map(post => (
          <article key={post.id} className={styles.post} aria-label={`${post.author}的帖子`}>
            <Author item={post} />
            <button type="button" className={styles.openPost} onClick={() => setScreen({ postId: post.id, replies: false })}>
              <PostContent post={post} preview />
            </button>
            <Actions post={post} onLike={toggleLike} onDiscuss={() => setScreen({ postId: post.id, replies: true })} />
          </article>
        ))}
      </div>
      <button className={styles.pen} type="button" onClick={() => setScreen('compose')} aria-label="发帖">
        <SquarePen aria-hidden="true" />
      </button>
    </section>
    {inInbox && <Inbox messages={messages} hidden={screen !== 'inbox'} onBack={() => setScreen('feed')}
      onReadAll={() => readMessages()} onOpen={message => {
        if (!message.read) void readMessages(message.id);
        if (!posts.some(post => post.id === message.postId)) return onToast('帖子已不存在');
        setScreen({ postId: message.postId, fromInbox: true, replies: !!message.commentId, commentId: message.commentId });
      }} />}
    {screen === 'compose' && <CommunityComposer onClose={() => setScreen('feed')} onPublish={async (text, extras) => {
      await publish(text, extras);
      selectFeed('发现');
      setScreen('feed');
      await completeTask('post');
    }} />}
    {thread && typeof screen === 'object' && <PostDetail post={thread} showReplies={screen.replies}
      fromInbox={screen.fromInbox} commentId={screen.commentId}
      onReport={async reason => {
        await report(thread.id, reason);
        onToast(communityPreview ? '已记录举报' : '举报已提交');
      }}
      following={following} onLike={toggleLike} onBack={() => setScreen(screen.fromInbox ? 'inbox' : 'feed')} onComment={async (text, replyTo) => {
        await comment(thread.id, text, replyTo);
        await completeTask('comment');
      }} />}
  </main>;
}
