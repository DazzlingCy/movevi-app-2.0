import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import {
  applyCommunityCommand, CommunityError, communitySnapshot, PHOTO_LIMIT, seedCommunity,
  type CommunityCommand, type CommunityState,
} from '../journey/community';

const endpoint = '/api/community';

function identify(req: IncomingMessage, res: ServerResponse) {
  let token = req.headers.cookie?.match(/(?:^|;\s*)movevi_community=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) {
    token = randomBytes(32).toString('hex');
    res.setHeader('Set-Cookie', `movevi_community=${token}; HttpOnly; SameSite=Strict; Path=${endpoint}; Max-Age=31536000`);
    if (req.method === 'POST') throw new CommunityError('请允许使用 Cookie 并刷新社区后重试', 401);
  }
  return createHash('sha256').update(token).digest('hex');
}

async function readCommand(req: IncomingMessage): Promise<CommunityCommand> {
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) throw new CommunityError('请从社区页操作', 403);
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new CommunityError('请求格式无效');
  req.setEncoding('utf8');
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > PHOTO_LIMIT + 8192) throw new CommunityError('请求过大', 413);
  }
  try { return JSON.parse(body); }
  catch { throw new CommunityError('请求格式无效'); }
}

export function createCommunityMiddleware(file: string) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== 'GET' && req.method !== 'POST') throw new CommunityError('请求方法无效', 405);
      const user = identify(req, res);
      const command = req.method === 'POST' ? await readCommand(req) : undefined;
      // Read, validate and commit in one turn so concurrent clients keep each other's updates.
      const now = Date.now();
      let state: CommunityState;
      let fresh = false;
      try { state = JSON.parse(readFileSync(file, 'utf8')); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        state = seedCommunity(now);
        fresh = true;
      }
      const newLike = command !== undefined && applyCommunityCommand(state, user, command, now);
      const snapshot = communitySnapshot(state, user, newLike);
      if (fresh || command) {
        mkdirSync(dirname(file), { recursive: true });
        const pending = `${file}.${process.pid}.tmp`;
        writeFileSync(pending, JSON.stringify(state));
        renameSync(pending, file);
      }
      const body = JSON.stringify(snapshot);
      if (req.method === 'GET') {
        // Revalidate the viewer's feed so unchanged polls need not transfer all the photos.
        const tag = `"${createHash('sha256').update(body).digest('hex')}"`;
        res.setHeader('Cache-Control', 'private, no-cache');
        res.setHeader('ETag', tag);
        if (req.headers['if-none-match'] === tag) {
          res.statusCode = 304;
          return res.end();
        }
      }
      res.end(body);
    } catch (error) {
      res.statusCode = error instanceof CommunityError ? error.status : 500;
      res.end(JSON.stringify({ message: error instanceof CommunityError ? error.message : '社区暂时无法访问，请稍后重试' }));
    }
  };
}

export function communityPlugin(): Plugin {
  const file = resolve(process.env.MOVEVI_COMMUNITY_STATE_PATH ?? 'tmp/community.json');
  // Preserve Vite's default exclusions and keep the store and its pending writes private.
  const deny = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', `${file.replaceAll('\\', '/')}*`];
  return {
    name: 'movevi-community',
    config() { return { server: { fs: { deny } } }; },
    configureServer(server) { server.middlewares.use(endpoint, createCommunityMiddleware(file)); },
    configurePreviewServer(server) { server.middlewares.use(endpoint, createCommunityMiddleware(file)); },
  };
}
