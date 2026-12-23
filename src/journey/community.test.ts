import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCommunityMiddleware } from '../server/communityPlugin';
import {
  applyCommunityCommand, COMMENT_LIMIT, communitySnapshot, followingPosts, localCommunityRequest, PHOTO_LIMIT, POST_LIMIT,
  REPORT_REASONS, seedCommunity, seedCommunityPreview, TITLE_LIMIT, type CommunityCommand, type CommunitySnapshot, type ReportReason,
} from './community';

const now = Date.parse('2026-12-14T11:00:00+08:00');
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==';
const largeJpeg = jpeg.replace('AAD/2Q==', 'AAAA'.repeat(Math.floor((PHOTO_LIMIT - jpeg.length) / 4)) + 'AAD/2Q==');

test('title and JPEG photo are optional, bounded and independent of the required body', () => {
  const state = seedCommunity(now);
  const publish = (title?: string, photo?: string, text = '晨跑') =>
    applyCommunityCommand(state, 'a', { action: 'publish', text, title, photo }, now);
  assert.throws(() => publish('晨跑', jpeg, '  '), /不能为空/);
  assert.throws(() => publish('跑'.repeat(TITLE_LIMIT + 1)), /60/);
  assert.throws(() => publish('', largeJpeg.replace('/9j/', '/9j/AAAA')), /过大/);
  for (const invalid of [jpeg.replace('jpeg', 'png'), jpeg.replace('/9j/', 'AAAA'),
    jpeg.replace('Sk', '!k'), jpeg.slice(0, -1), jpeg.replace('2Q==', 'AQ==')]) {
    assert.throws(() => publish('', invalid), /照片/);
  }
  assert.deepEqual(state, seedCommunity(now));
  publish('   ');
  publish(' ' + '跑'.repeat(TITLE_LIMIT) + ' ', jpeg);
  const [photoPost, plain] = communitySnapshot(state, 'b').posts;
  assert.equal(photoPost.title, '跑'.repeat(TITLE_LIMIT));
  assert.equal(photoPost.photo, jpeg);
  assert.equal(photoPost.image, undefined);
  assert.equal('title' in plain || 'photo' in plain, false);
});

test('posts and replies are ordered, trimmed and attributed for each viewer without exposing private IDs', () => {
  const state = seedCommunity(now);
  const view = (user: string) => communitySnapshot(state, user).posts;
  assert.deepEqual(view('viewer').slice(0, 3).map(post => [post.author, post.image]), [
    ['林小满', 'beach-sydney'], ['许景行', undefined], ['周念', 'break-kyoto'],
  ]);
  const a = 'private-author';
  const b = 'private-reader';
  applyCommunityCommand(state, a, { action: 'publish', text: '  今天跑了三公里！  ' }, now);
  const post = view(a)[0];
  assert.equal(post.text, '今天跑了三公里！');
  assert.equal(post.author, '沐小六');
  assert.equal(post.mine, true);
  const postId = post.id;
  applyCommunityCommand(state, b, { action: 'comment', postId, text: ' 加油！ ' }, now + 1);
  applyCommunityCommand(state, a, { action: 'comment', postId, text: '谢谢！' }, now + 2);
  applyCommunityCommand(state, b, { action: 'like', postId, liked: true }, now + 3);
  const other = view(b)[0];
  assert.equal(other.mine, false);
  assert.notEqual(other.author, '沐小六');
  assert.deepEqual(other.comments.map(reply => [reply.text, reply.author, reply.mine]), [
    ['加油！', '沐小六', true], ['谢谢！', other.author, false],
  ]);
  assert.notEqual(view('visitor')[0].comments[0].author, other.author);
  assert.deepEqual(other.likers, [{ author: '沐小六', mine: true }]);
  assert.deepEqual(view('visitor')[0].likers, [{ author: view('visitor')[0].comments[0].author, mine: false }]);
  assert.doesNotMatch(JSON.stringify(other), /private-|likedBy|owner/);
});

test('following shows official posts and followed runners in time order, never my own posts', () => {
  const state = seedCommunity(now);
  applyCommunityCommand(state, 'lin', { action: 'publish', text: '今天跑了五公里' }, now);
  applyCommunityCommand(state, 'me', { action: 'publish', text: '我也跑完了' }, now + 1);
  const { posts } = communitySnapshot(state, 'me');
  const official = posts.filter(post => post.official);
  assert.ok(official.length > 0);
  const followed = new Set<string>();
  const feed = () => followingPosts(posts, author => followed.has(author));
  assert.deepEqual(feed(), official);
  followed.add('林小满');
  followed.add('沐小六');
  assert.equal(feed().length, official.length + 2);
  assert.deepEqual(feed(), posts.filter(post => post.official || post.author === '林小满'));
  followed.delete('林小满');
  assert.deepEqual(feed(), official);
});

test('publishing with official-looking fields cannot create an official post', () => {
  const state = seedCommunity(now);
  const fake = { action: 'publish', text: '官方公告', official: true, author: 'MOVEVI 官方' } as const;
  applyCommunityCommand(state, 'runner', fake, now);
  const { posts } = communitySnapshot(state, 'viewer');
  assert.equal(posts[0].text, fake.text);
  assert.ok(!posts[0].official);
  assert.ok(!followingPosts(posts, () => false).includes(posts[0]));
});

test('demo counts have matching distinct runners and real posts start without sample likes', () => {
  const state = seedCommunity(now);
  const posts = communitySnapshot(state, 'viewer').posts;
  assert.deepEqual(posts.slice(0, 3).map(post => post.likes), [18, 9, 12]);
  for (const post of posts) {
    assert.equal(post.likers.length, post.likes);
    assert.equal(new Set(post.likers.map(item => item.author)).size, post.likes);
    assert.ok(post.likers.every(item => item.author && !item.mine && item.author !== post.author));
  }
  applyCommunityCommand(state, 'viewer', { action: 'publish', text: '出发' }, now);
  assert.deepEqual(communitySnapshot(state, 'viewer').posts[0].likers, []);
});

test('legacy likes get stable names, newest first, across unlikes, new comments and reloads', () => {
  const state = seedCommunity(now);
  const postId = state.posts[0].id;
  const first = 'private-first', second = 'private-second';
  state.posts[0].likedBy.push(first, second);
  const view = (user = 'viewer') => communitySnapshot(state, user).posts[0];
  const [recent, older] = view().likers;
  assert.ok(recent.author && older.author && recent.author !== older.author);
  assert.equal(view(second).likers[0].mine, true);
  const like = (liked: boolean) => applyCommunityCommand(state, first, { action: 'like', postId, liked }, now);
  assert.equal(like(true), false);
  assert.deepEqual(view().likers.slice(0, 2), [recent, older]);
  like(false);
  assert.equal(view().likers.some(item => item.author === older.author), false);
  applyCommunityCommand(state, second, { action: 'comment', postId, text: '好！' }, now);
  like(true);
  const restored = communitySnapshot(JSON.parse(JSON.stringify(state)), 'viewer').posts[0];
  assert.deepEqual(restored.likers.slice(0, 2), [older, recent]);
  assert.equal(restored.comments.at(-1)!.author, recent.author);
  assert.equal(restored.likes, restored.likers.length);
  assert.doesNotMatch(JSON.stringify(restored), /private-|likedBy|owner/);
});

test('likes on comments are scoped to the post and independent of post likes', () => {
  const state = seedCommunity(now);
  const [post, other] = state.posts;
  post.comments[0].initialLikes = 4;
  const like = (user: string, liked: boolean, commentId = post.comments[0].id) =>
    applyCommunityCommand(state, user, { action: 'like', postId: post.id, commentId, liked }, now);
  const view = (user: string) => communitySnapshot(state, user).posts[0];
  const initial = view('a');
  assert.throws(() => like('a', true, other.comments[0].id), /评论不存在/);
  assert.throws(() => like('a', true, ''), /评论不存在/);
  assert.equal(like('a', true), true);
  assert.equal(like('a', true), false);
  assert.equal(view('b').comments[0].liked, false);
  assert.equal(like('b', true), true);
  assert.equal(view('a').comments[0].likes, 6);
  assert.equal(like('a', false), false);
  assert.equal(like('a', false), false);
  assert.equal(view('a').comments[0].liked, false);
  assert.equal(view('b').comments[0].liked, true);
  assert.equal(view('a').comments[0].likes, 5);
  assert.deepEqual(view('a').likers, initial.likers);
  assert.deepEqual(view('a').comments.slice(1), initial.comments.slice(1));
});

test('replies reference an existing comment in the same post and stay in one chronological list', () => {
  const state = seedCommunity(now);
  const [post, other] = state.posts;
  const reply = (replyTo: string, time = now) => applyCommunityCommand(state, 'a', {
    action: 'comment', postId: post.id, text: '我也喜欢听海浪。', replyTo,
  }, time);
  for (const target of [other.comments[0].id, 'missing', '']) {
    assert.throws(() => reply(target), /评论不存在/);
  }
  assert.deepEqual(state, seedCommunity(now));
  const target = post.comments[0].id;
  reply(target);
  const firstReply = post.comments.at(-1)!.id;
  reply(firstReply, now + 1);
  const restored = communitySnapshot(JSON.parse(JSON.stringify(state)), 'b').posts[0];
  assert.deepEqual(restored.comments.map(item => item.replyTo), [undefined, undefined, target, firstReply]);
});

test('only a transition to liked returns true and counts are independent by user', () => {
  const state = seedCommunity(now);
  const initial = communitySnapshot(state, 'a').posts[0];
  const like = (user: string, liked: boolean) =>
    applyCommunityCommand(state, user, { action: 'like', postId: initial.id, liked }, now);
  assert.equal(like('a', true), true);
  assert.equal(like('a', true), false);
  assert.equal(like('b', true), true);
  assert.equal(like('a', false), false);
  assert.equal(like('a', false), false);
  assert.equal(communitySnapshot(state, 'a').posts[0].liked, false);
  assert.equal(communitySnapshot(state, 'b').posts[0].liked, true);
  assert.equal(communitySnapshot(state, 'a').posts[0].likes, initial.likes + 1);
});

test('post reports are private, validated, and recorded only once per viewer and post', () => {
  const state = seedCommunity(now);
  const [post, other] = state.posts;
  const reporter = 'private-reporter';
  const report = (user: string, postId: string, reason: ReportReason, time = now) =>
    applyCommunityCommand(state, user, { action: 'report', postId, reason }, time);
  assert.throws(() => report(reporter, 'missing', REPORT_REASONS[0]), /帖子不存在/);
  assert.throws(() => report(reporter, post.id, '无效' as ReportReason), /举报原因/);
  assert.deepEqual(state, seedCommunity(now));
  const before = communitySnapshot(state, reporter).posts[0];
  assert.equal(before.reported, false);
  assert.equal(report(reporter, post.id, REPORT_REASONS[0]), false);
  assert.equal(report(reporter, post.id, REPORT_REASONS[1], now + 1), false);
  assert.deepEqual(post.reports, [{ reporter, reason: REPORT_REASONS[0], createdAt: now }]);
  assert.deepEqual(communitySnapshot(state, reporter).posts[0], { ...before, reported: true });
  assert.deepEqual(communitySnapshot(state, 'other').posts[0], before);
  assert.equal(communitySnapshot(state, post.owner).posts[0].reported, false);
  report(post.owner, post.id, REPORT_REASONS[2]);
  report(reporter, other.id, REPORT_REASONS[3]);
  assert.equal(post.reports?.length, 2);
  const restored = JSON.parse(JSON.stringify(state));
  assert.equal(communitySnapshot(restored, post.owner).posts[0].reported, true);
  assert.equal(communitySnapshot(restored, reporter).posts[1].reported, true);
  assert.doesNotMatch(JSON.stringify(communitySnapshot(restored, post.owner)), /reports|private-reporter|色情或低俗/);
});

test('only temporary previews have five unread messages linked to actual comments and replies', () => {
  const shared = communitySnapshot(seedCommunity(now), 'local');
  assert.deepEqual(shared.messages, []);
  const state = seedCommunityPreview(now);
  const { messages, posts } = communitySnapshot(state, 'local');
  assert.equal(posts.filter(post => !post.official).length, 15);
  assert.deepEqual(posts[0], shared.posts[0]);
  assert.deepEqual(messages.map(item => item.kind), ['reply', 'comment-like', 'reply', 'comment-like', 'comment-like']);
  assert.equal(new Set(messages.map(item => item.id)).size, 5);
  assert.equal(new Set(messages.map(item => !!posts.find(post => post.id === item.postId)?.image)).size, 2);
  for (const [index, item] of messages.entries()) {
    assert.ok(!item.read && item.author && item.author !== '沐小六');
    assert.ok(item.createdAt < (messages[index - 1]?.createdAt ?? now));
    const post = posts.find(post => post.id === item.postId)!;
    const comment = post.comments.find(comment => comment.id === item.commentId)!;
    assert.equal(item.text, comment.text);
    if (item.kind === 'reply') {
      assert.equal(item.author, comment.author);
      assert.ok(post.comments.find(parent => parent.id === comment.replyTo)?.mine);
    } else {
      assert.ok(comment.mine && comment.likes > 0);
      const source = state.posts.find(post => post.id === item.postId)!.comments.find(c => c.id === comment.id)!;
      assert.ok(source.likedBy?.some(id => state.authors[id] === item.author));
    }
  }
  const read = { action: 'read', messageId: messages[1].id } as const;
  assert.equal(applyCommunityCommand(state, 'local', read, now), false);
  const restored = communitySnapshot(JSON.parse(JSON.stringify(state)), 'local');
  assert.deepEqual(restored.messages.map(item => item.read), [false, true, false, false, false]);
});

test('notifications go to direct recipients, isolate reads and remove only the matching cancelled like', () => {
  const state = seedCommunity(now);
  const author = 'private-author', reader = 'private-reader', peer = 'private-peer';
  const view = (user: string) => communitySnapshot(state, user);
  let time = now;
  const act = (user: string, command: CommunityCommand) => applyCommunityCommand(state, user, command, ++time);
  act(author, { action: 'publish', title: '海边晨跑', text: '今天跑了三公里。' });
  const postId = view(author).posts[0].id;
  const like = { action: 'like', postId, liked: true } as const;
  act(author, like);
  act(author, { action: 'comment', postId, text: '附上配速' });
  assert.deepEqual(view(author).messages, []);
  act(reader, like);
  act(reader, like);
  act(reader, { action: 'comment', postId, text: '几点出发的？' });
  const commentId = view(author).posts[0].comments.at(-1)!.id;
  const [comment, postLike] = view(author).messages;
  assert.equal(comment.commentId, commentId);
  assert.equal(comment.text, '几点出发的？');
  assert.equal(postLike.text, '海边晨跑');
  assert.equal(postLike.commentId, undefined);
  act(reader, { ...like, commentId });
  assert.deepEqual(view(reader).messages, []);
  act(peer, { ...like, commentId });
  act(peer, { ...like, commentId });
  act(peer, { action: 'comment', postId, replyTo: commentId, text: '我也想知道！' });
  const [reply, commentLike] = view(reader).messages;
  assert.equal(reply.commentId, view(reader).posts[0].comments.at(-1)!.id);
  assert.equal(reply.text, '我也想知道！');
  assert.equal(commentLike.commentId, commentId);
  assert.equal(commentLike.text, comment.text);
  assert.deepEqual(view(reader).messages.map(item => item.kind), ['reply', 'comment-like']);
  assert.deepEqual(view(author).messages.map(item => item.kind), ['comment', 'post-like']);
  assert.doesNotMatch(JSON.stringify(view(reader)), /private-|recipient|sender/);
  act(reader, { action: 'read', messageId: comment.id });
  act(reader, { action: 'read' });
  assert.ok(view(reader).messages.every(item => item.read));
  assert.ok(view(author).messages.every(item => !item.read));
  act(peer, { ...like, commentId, liked: false });
  assert.deepEqual(view(reader).messages.map(item => item.id), [reply.id]);
  act(reader, { ...like, liked: false });
  assert.deepEqual(view(author).messages, [comment]);
  act(peer, { ...like, commentId });
  assert.deepEqual(view(reader).messages.map(item => item.read), [false, true]);
  assert.deepEqual(view(peer).messages, []);
});

test('invalid actions, missing posts, blank and overlong text do not modify the feed', () => {
  const state = seedCommunity(now);
  const act = (command: CommunityCommand) => applyCommunityCommand(state, 'a', command, now);
  const postId = state.posts[0].id;
  assert.throws(() => act({ action: 'publish', text: ' \n\t' }), /不能为空/);
  assert.throws(() => act({ action: 'publish', text: '跑'.repeat(POST_LIMIT + 1) }), /500/);
  assert.throws(() => act({ action: 'comment', postId, text: '  ' }), /不能为空/);
  assert.throws(() => act({ action: 'comment', postId, text: '跑'.repeat(COMMENT_LIMIT + 1) }), /200/);
  assert.throws(() => act({ action: 'comment', postId: 'missing', text: '加油' }), /帖子不存在/);
  assert.throws(() => act({ action: 'like', postId, liked: 'yes' } as unknown as CommunityCommand), /状态无效/);
  assert.throws(() => act({ action: 'other' } as unknown as CommunityCommand), /操作无效/);
  assert.deepEqual(state, seedCommunity(now));
  act({ action: 'comment', postId, text: '跑'.repeat(COMMENT_LIMIT) });
  act({ action: 'publish', text: '跑'.repeat(POST_LIMIT) });
});

test('static preview rereads current browser data and never reports unsaved changes as successful', () => {
  let raw: string | null = null;
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
  const published = localCommunityRequest(storage, { action: 'publish', title: ' 出发 ', text: '晨跑', photo: jpeg });
  const postId = published.posts[0].id;
  localCommunityRequest(storage, { action: 'comment', postId, text: '夜跑' });
  const like = { action: 'like', postId, liked: true } as const;
  assert.equal(localCommunityRequest(storage, like).newLike, true);
  assert.equal(localCommunityRequest(storage, like).newLike, false);
  const post = localCommunityRequest(storage).posts[0];
  assert.deepEqual(post.likers, [{ author: '沐小六', mine: true }]);
  const commentLike = { ...like, commentId: post.comments[0].id };
  assert.equal(localCommunityRequest(storage, commentLike).newLike, true);
  assert.equal(localCommunityRequest(storage, commentLike).newLike, false);
  assert.equal(localCommunityRequest(storage).posts[0].comments[0].liked, true);
  assert.equal(post.mine, true);
  assert.equal(post.title, '出发');
  assert.equal(post.photo, jpeg);
  assert.equal(post.comments[0].text, '夜跑');
  assert.equal(post.likes, 1);
  const full = { ...storage, setItem() { throw new Error('quota'); } };
  assert.throws(() => localCommunityRequest(full, { action: 'publish', text: '未保存' }), /quota/);
  assert.equal(localCommunityRequest(storage).posts[0].id, postId);
});

test('preview HTTP clients share posts and concurrent comments with independent likes saved to disk', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'movevi-community-'));
  const file = join(folder, 'state.json');
  const server = createServer(createCommunityMiddleware(file));
  t.after(async () => {
    await new Promise<void>(done => server.close(() => done()));
    if (existsSync(file)) unlinkSync(file);
    rmdirSync(folder);
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  const endpoint = `http://127.0.0.1:${port}/api/community`;
  const client = async () => {
    const first = await fetch(endpoint);
    const cookie = first.headers.get('set-cookie')!.split(';')[0];
    await first.json();
    return async (command?: CommunityCommand): Promise<CommunitySnapshot> => {
      const response = await fetch(endpoint, {
        headers: { cookie, 'Content-Type': 'application/json' },
        ...(command && { method: 'POST', body: JSON.stringify(command) }),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
  };
  const [a, b] = await Promise.all([client(), client()]);
  const { posts } = await a({ action: 'publish', text: '今天跑几公里？', title: '周末计划', photo: largeJpeg });
  const postId = posts[0].id;
  const shared = (await b()).posts[0];
  assert.equal(shared.mine, false);
  assert.equal(shared.title, '周末计划');
  assert.equal(shared.photo, largeJpeg);
  const initial = await fetch(endpoint);
  const headers = { cookie: initial.headers.get('set-cookie')!.split(';')[0], 'If-None-Match': initial.headers.get('etag')! };
  await initial.json();
  assert.equal((await fetch(endpoint, { headers })).status, 304);
  const like = { action: 'like', postId, liked: true } as const;
  const results = await Promise.all([b(like), b(like), a({ action: 'comment', postId, text: '三公里' }),
    b({ action: 'comment', postId, text: '五公里' })]);
  assert.equal(results.filter(result => result.newLike).length, 1);
  const changed = await fetch(endpoint, { headers });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).posts[0].likes, 1);
  assert.equal((await a()).posts[0].liked, false);
  const updated = (await b()).posts[0];
  assert.equal(updated.liked, true);
  assert.equal(updated.likes, 1);
  assert.deepEqual(updated.comments.map(item => item.text).sort(), ['三公里', '五公里']);
  const replyTo = updated.comments.find(item => item.mine)!.id;
  await a({ action: 'comment', postId, replyTo, text: '下次一起！' });
  const inbox = await b();
  const reply = inbox.posts[0].comments.at(-1)!;
  assert.equal(reply.replyTo, replyTo);
  assert.deepEqual(inbox.messages.map(message => [message.kind, message.commentId, message.read]), [['reply', reply.id, false]]);
  await b({ action: 'read', messageId: inbox.messages[0].id });
  assert.equal((await b()).messages[0].read, true);
  const original = (await a()).messages;
  assert.deepEqual(original.map(message => message.kind).sort(), ['comment', 'post-like']);
  assert.ok(original.every(message => !message.read));
});
