import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyCommunityCommand, COMMUNITY_PREVIEW_KEY, CommunityError, communitySnapshot, localCommunityRequest, seedCommunityPreview,
  type CommunityCommand, type CommunityPost, type CommunityPostExtras, type CommunitySnapshot, type ReportReason,
} from './community';

declare const __APP_VERSION__: string;
// A preview lasts for this page load, including navigation out of the community and back.
export const communityPreview = __APP_VERSION__.startsWith('local-') || window.location.hostname.endsWith('.github.io')
  ? { state: seedCommunityPreview(Date.now()), following: [] as string[] } : null;

const sharedKey = 'movevi-community-shared-v1';
let mode: 'shared' | 'local' | undefined;

async function request(command?: CommunityCommand): Promise<CommunitySnapshot> {
  if (communityPreview) {
    const { state } = communityPreview;
    const newLike = !!command && applyCommunityCommand(state, 'local', command, Date.now());
    return communitySnapshot(state, 'local', newLike);
  }
  if (!mode && command) await request();
  if (mode === 'local') return localCommunityRequest(window.localStorage, command);

  const response = await fetch(new URL('api/community', document.baseURI), {
    credentials: 'same-origin', cache: command ? 'no-store' : 'no-cache', signal: AbortSignal.timeout?.(10000),
    ...(command && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) }),
  });
  const type = response.headers.get('Content-Type') ?? '';
  // Only a first read on a static host can select browser storage. Failed writes must never switch stores.
  if (!mode && import.meta.env.PROD && !type.includes('application/json')
    && (response.status === 404 || (response.ok && type.includes('text/html'))) && !localStorage.getItem(sharedKey)) {
    mode = 'local';
    return localCommunityRequest(window.localStorage);
  }
  if (!type.includes('application/json')) throw new CommunityError('社区服务未连接，请稍后重试');
  const payload = await response.json();
  if (!response.ok) throw new CommunityError(payload.message || '社区暂时无法访问，请稍后重试');
  if (!Array.isArray(payload?.posts)) throw new CommunityError('无法读取社区内容，请刷新重试');
  if (!mode) {
    mode = 'shared';
    try { localStorage.setItem(sharedKey, '1'); } catch { /* Shared mode only needs the cookie. */ }
  }
  return payload;
}

// Keep the first cookie handshake, writes and polling in order, including across React remounts.
let pending: Promise<unknown> = Promise.resolve();
function enqueue(command?: CommunityCommand) {
  const run = () => request(command);
  const result = pending.then(() => !communityPreview && mode !== 'shared' && navigator.locks
    ? navigator.locks.request(COMMUNITY_PREVIEW_KEY, run)
    : run());
  pending = result.catch(() => {});
  return result;
}

export function useCommunity(): {
  posts: CommunityPost[];
  messages: CommunitySnapshot['messages'];
  loading: boolean;
  error: string;
  reload(): void;
  publish(text: string, extras?: CommunityPostExtras): Promise<void>;
  comment(postId: string, text: string, replyTo?: string): Promise<void>;
  setLiked(postId: string, liked: boolean, commentId?: string): Promise<boolean>;
  report(postId: string, reason: ReportReason): Promise<void>;
  markRead(messageId?: string): Promise<void>;
} {
  const [data, setData] = useState<CommunitySnapshot>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refreshing = useRef(false);

  const sync = useCallback(async (command?: CommunityCommand) => {
    try {
      const snapshot = await enqueue(command);
      setData(snapshot);
      setError('');
      return snapshot.newLike;
    } catch (reason) {
      if (reason instanceof CommunityError) throw reason;
      throw new Error(mode === 'local' ? '无法读写本地社区，请检查浏览器存储空间' : '无法连接社区，请稍后重试');
    } finally {
      setLoading(false);
    }
  }, []);

  const reload = useCallback(() => {
    if (refreshing.current) return;
    refreshing.current = true;
    void sync().catch(reason => setError(reason.message)).finally(() => { refreshing.current = false; });
  }, [sync]);

  useEffect(() => {
    reload();
    if (communityPreview) return;
    const refreshVisible = () => { if (!document.hidden) reload(); };
    const onStorage = (event: StorageEvent) => { if (event.key === COMMUNITY_PREVIEW_KEY) reload(); };
    const timer = window.setInterval(refreshVisible, 10000);
    window.addEventListener('focus', reload);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [reload]);

  return {
    posts: data?.posts ?? [], messages: data?.messages ?? [], loading, error, reload,
    publish: async (text: string, extras?: CommunityPostExtras) => { await sync({ ...extras, action: 'publish', text }); },
    comment: async (postId: string, text: string, replyTo?: string) => { await sync({ action: 'comment', postId, text, replyTo }); },
    setLiked: (postId, liked, commentId) => sync({ action: 'like', postId, liked, commentId }),
    report: async (postId, reason) => { await sync({ action: 'report', postId, reason }); },
    markRead: async messageId => { await sync({ action: 'read', messageId }); },
  };
}
