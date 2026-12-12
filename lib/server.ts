import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as catalog from './catalog';
import { dmPermission, isMinor as birthDateIsMinor, pointsRule, splitPoints } from './rules';
import { workspaceDuration, type DemoScope } from './request-access';

type Role = 'listener' | 'artist' | 'admin';
type Artist = { id: string; name: string; scene: string; genre: string; bio: string; image?: string; links?: { label: string; url: string }[] };
type Track = { id: string; artistId: string; title: string; duration: number; fileKey?: string; audio?: string; image?: string; status?: 'pending' | 'approved' | 'held' | 'rejected'; ai?: boolean };
type Recommendation = { id: string; from: string; to: string; reason: string; comment?: string; trackId?: string; createdAt?: string };
type Relation = { id: string; from: string; to: string; kind: string };
type Event = { id: string; title: string; venue: string; date: string; artistIds: string[]; url?: string };
type Post = { id: string; artistId: string; body: string; date: string; visibility?: 'public' | 'followers' };
type User = { id: string; name: string; role: Role; birthDate: string; artistId?: string; email?: string; password?: string; dmFromListeners?: boolean; fundPreference?: 'fund'; showReadReceipts?: boolean };
type Session = { hash: string; userId: string; expires: number };
type Follow = { userId: string; artistId: string };
type Block = { userId: string; targetId: string };
type Rights = { trackId: string; artistId: string; userId: string; submittedAt: string; consent: boolean; directRights: boolean; noExclusiveRights: boolean; notifyOfChanges: boolean; acceptLiability: boolean; ai: boolean; guardianEmail?: string; guardianApproved: boolean };
type Upload = { userId: string; fileKey: string; mime: string; size: number; duration: number };
type Play = { id: string; userId: string; trackId: string; startedAt: number; closedAt?: number; seconds: number; finished: boolean; referral?: string; excluded?: boolean };
type Message = { id: string; userId: string; body: string; date: string };
type Thread = { id: string; requesterId: string; recipientId: string; status: 'pending' | 'accepted' | 'rejected'; messages: Message[]; updatedAt: string };
type Report = { id: string; userId: string; targetType: 'track' | 'message' | 'artist'; targetId: string; reason: string; status: 'pending' | 'resolved'; date: string; minorInvolved: boolean };
type Offer = { id: string; artistId: string; name: string; price: number; description: string };
type Support = { id: string; userId: string; artistId: string; kind: 'tip' | 'membership'; amount: number; date: string; offerId?: string; canceledAt?: string };
type State = {
  users: User[]; sessions: Session[]; artists: Artist[]; tracks: Track[]; recommendations: Recommendation[];
  relations: Relation[]; events: Event[]; posts: Post[]; follows: Follow[]; blocks: Block[]; rights: Rights[];
  uploads: Upload[]; plays: Play[]; threads: Thread[]; reports: Report[]; offers: Offer[]; records: Support[]; personFollows: Block[];
};

const timestamp = () => new Date().toISOString();
const monthOf = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 7);
export const sessionCookie = 'reson_session';
export const sessionDuration = 7 * 24 * 60 * 60;
const databases = new Map<boolean, DatabaseSync>();

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

function initialState(): State {
  const sample = structuredClone({
    artists: catalog.artists, tracks: catalog.tracks as Track[], recommendations: catalog.recommendations,
    relations: catalog.relations, events: catalog.events, posts: catalog.posts,
  });
  const artists = sample.artists ?? [];
  const first = artists[0];
  const second = artists[1];
  return {
    users: [
      { id: 'demo-listener', name: 'デモリスナー', birthDate: '2003-01-01', role: 'listener' },
      { id: 'demo-admin', name: 'デモ運営', birthDate: '2000-01-01', role: 'admin' },
      ...artists.map((artist): User => ({ id: `demo-${artist.id}`, name: artist.name, role: 'artist', artistId: artist.id, birthDate: '2005-01-01' })),
    ],
    sessions: [], artists, tracks: sample.tracks ?? [], recommendations: sample.recommendations ?? [],
    relations: sample.relations ?? [], events: sample.events ?? [], posts: sample.posts ?? [],
    follows: first && second ? [{ userId: `demo-${first.id}`, artistId: second.id }, { userId: `demo-${second.id}`, artistId: first.id }] : [],
    blocks: [], rights: [], uploads: [], plays: [], threads: [], reports: [], records: [], personFollows: [],
    offers: first ? [
      { id: 'demo-offer-free', artistId: first.id, name: '活動をフォローする', price: 0, description: '活動報告やライブのお知らせを受け取れます。' },
      { id: 'demo-offer-paid', artistId: first.id, name: '制作を応援する', price: 300, description: '月額で活動を支援する体験用プランです。' },
    ] : [],
  };
}

function db(shared = false) {
  const existing = databases.get(shared);
  if (existing) return existing;
  const isLocal = process.env.RESON_LOCAL_MODE === '1' || process.env.NODE_ENV !== 'production';
  if (!isLocal) throw new ApiError(503, 'この環境ではローカル体験用データベースが無効です。');
  const dir = process.env.RESON_DATA_DIR || join(process.cwd(), '.reson');
  mkdirSync(dir, { recursive: true });
  const connection = new DatabaseSync(join(dir, shared ? 'shared-demo.sqlite' : 'beta.sqlite'));
  connection.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000');
  if (shared) {
    connection.exec('CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, json TEXT NOT NULL, expires INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS workspace_expiry ON workspaces(expires)');
  } else {
    connection.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)');
    connection.prepare('INSERT OR IGNORE INTO state (id,json) VALUES (1,?)').run(JSON.stringify(initialState()));
  }
  databases.set(shared, connection);
  return connection;
}

function readState(connection = db()): State {
  const result = connection.prepare('SELECT json FROM state WHERE id=1').get() as { json: string };
  return JSON.parse(result.json) as State;
}

function readWorkspace(workspace: string, connection = db(true)): State {
  const row = connection.prepare('SELECT json FROM workspaces WHERE id=? AND expires>?').get(digest(workspace), Date.now()) as { json: string } | undefined;
  return row ? JSON.parse(row.json) as State : initialState();
}

function updateState<T>(operation: (state: State) => T, workspace?: string): T {
  const connection = db(!!workspace);
  connection.exec('BEGIN IMMEDIATE');
  try {
    const state = workspace ? readWorkspace(workspace, connection) : readState(connection);
    const result = operation(state);
    const json = JSON.stringify(state);
    if (workspace) {
      const now = Date.now();
      connection.prepare('DELETE FROM workspaces WHERE expires<=?').run(now);
      connection.prepare('INSERT INTO workspaces (id,json,expires) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, expires=excluded.expires')
        .run(digest(workspace), json, now + workspaceDuration * 1000);
    } else {
      connection.prepare('UPDATE state SET json=? WHERE id=1').run(json);
    }
    connection.exec('COMMIT');
    return result;
  } catch (error) {
    connection.exec('ROLLBACK');
    throw error;
  }
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function sessionUser(state: State, token?: string) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return undefined;
  const key = digest(token);
  const session = state.sessions.find((entry) => entry.hash === key && entry.expires > Date.now());
  return state.users.find((user) => user.id === session?.userId);
}

function issueSession(state: State, user: User, previous?: string) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  const oldHash = previous ? digest(previous) : '';
  state.sessions = state.sessions.filter(({ hash, expires }) => hash !== oldHash && expires > now);
  state.sessions.push({ hash: digest(token), userId: user.id, expires: now + sessionDuration * 1_000 });
  return token;
}

function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

const dummyPassword = `${'0'.repeat(32)}:${'0'.repeat(128)}`;
function validPassword(input: string, stored: string = dummyPassword) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(input, salt, 64), Buffer.from(hash, 'hex'));
}

function requiredUser(state: State, token?: string) {
  const user = sessionUser(state, token);
  if (!user) throw new ApiError(401, 'この操作にはログインが必要です。');
  return user;
}

function isMinor(user: User) {
  return birthDateIsMinor(user.birthDate);
}

function ageInYears(user: User, time = Date.now()) {
  const today = new Date(time + 9 * 3600_000).toISOString().slice(0, 10);
  return +today.slice(0, 4) - +user.birthDate.slice(0, 4) - Number(today.slice(5) < user.birthDate.slice(5));
}

function validatedBirthday(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) throw new ApiError(400, '生年月日を入力してください。');
  const date = new Date(input);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input || input < '1900-01-01' || date.getTime() > Date.now()) {
    throw new ApiError(400, '正しい生年月日を入力してください。');
  }
  return input;
}

function visibleTrack(track: Track) {
  return !track.status || track.status === 'approved';
}

function visibleUser(user: User) {
  return { id: user.id, name: user.name, role: user.role, artistId: user.artistId };
}

function blocked(state: State, first: string, second: string) {
  return state.blocks.some(({ userId, targetId }) => (userId === first && targetId === second) || (userId === second && targetId === first));
}

function members(thread: Thread, userId: string) {
  return thread.requesterId === userId || thread.recipientId === userId;
}

function messageHidden(state: State, id: string) {
  return state.reports.some((report) => report.targetType === 'message' && report.targetId === id && report.status === 'pending');
}

function eligiblePlays(state: State, month?: string) {
  const tracks = new Map(state.tracks.map((track) => [track.id, track]));
  const users = new Map(state.users.map((user) => [user.id, user]));
  return state.plays.flatMap((play) => {
    if (!play.finished || play.excluded || (month && monthOf(play.startedAt) !== month) || play.seconds < pointsRule.validPlaySeconds) return [];
    const track = tracks.get(play.trackId);
    const user = users.get(play.userId);
    return track && track.status !== 'rejected' && user && user.artistId !== track.artistId
      ? [{ play, track, seconds: Math.min(track.duration, play.seconds) }] : [];
  });
}

function distribution(state: State, userId: string | undefined, month: string, plays = eligiblePlays(state, month)) {
  const totals = new Map<string, number>();
  const holds = new Map<string, number>();
  for (const { play, track, seconds } of plays) {
    if (play.userId !== userId) continue;
    totals.set(track.artistId, (totals.get(track.artistId) || 0) + seconds);
    if (track.status === 'held') holds.set(track.artistId, (holds.get(track.artistId) || 0) + seconds);
  }
  const budget = userId ? pointsRule.pool : 0;
  const result = splitPoints(Object.fromEntries(totals), budget);
  const lines = result.lines.map((line) => ({ ...line, held: Math.floor(budget * (holds.get(line.artistId) || 0) / result.seconds) }));
  const held = lines.reduce((sum, line) => sum + line.held, 0);
  const total = result.total - result.fund - held;
  return { ...result, total, held, lines, month, unit: 'pt' as const, budget };
}

function artistMonthlyReport(state: State, artistId: string, month: string, plays: ReturnType<typeof eligiblePlays>) {
  const artistPlays = plays.filter(({ track }) => track.artistId === artistId);
  const playsByListener = new Map(artistPlays.map(({ play }) => [play.userId, [] as ReturnType<typeof eligiblePlays>]));
  for (const entry of plays) playsByListener.get(entry.play.userId)?.push(entry);
  let points = 0;
  let held = 0;
  for (const [listener, listenerPlays] of playsByListener) {
    const line = distribution(state, listener, month, listenerPlays).lines.find((entry) => entry.artistId === artistId);
    if (line) {
      points += line.amount - line.held;
      held += line.held;
    }
  }
  return {
    month, listeners: playsByListener.size, seconds: artistPlays.reduce((sum, entry) => sum + entry.seconds, 0),
    points, held, version: pointsRule.version,
    tracks: state.tracks.filter((track) => track.artistId === artistId).map(({ id, title }) => {
      const relevant = artistPlays.filter(({ track }) => track.id === id);
      return { trackId: id, title, listeners: new Set(relevant.map(({ play }) => play.userId)).size, seconds: relevant.reduce((sum, entry) => sum + entry.seconds, 0) };
    }),
  };
}

function betaAnalytics(state: State, month: string, monthPlays: ReturnType<typeof eligiblePlays>) {
  const artists = new Map(state.artists.map((entry) => [entry.id, entry]));
  const users = new Map(state.users.map((entry) => [entry.id, entry]));
  const firstSeen = new Set<string>();
  const firstScene = new Map<string, string>();
  const crossScene = new Set<string>();
  let recommendationDiscoveries = 0;
  for (const { play, track } of [...eligiblePlays(state)].sort((a, b) => a.play.startedAt - b.play.startedAt)) {
    const key = `${play.userId}:${track.artistId}`;
    const inMonth = monthOf(play.startedAt) === month;
    if (inMonth && !firstSeen.has(key) && play.referral) recommendationDiscoveries += 1;
    firstSeen.add(key);
    const scene = artists.get(track.artistId)?.scene;
    if (!scene) continue;
    const previous = firstScene.get(play.userId);
    if (!previous) firstScene.set(play.userId, scene);
    if (inMonth && previous && previous !== scene) crossScene.add(play.userId);
  }
  return {
    month,
    monthlyActiveListeners: new Set(monthPlays.map(({ play }) => play.userId)).size,
    recommendationDiscoveries, crossSceneListeners: crossScene.size,
    artistDmPairs: state.threads.filter((thread) => users.get(thread.requesterId)?.role === 'artist'
      && users.get(thread.recipientId)?.role === 'artist' && thread.messages[0]
      && monthOf(Date.parse(thread.messages[0].date)) === month).length,
    artistsRecommending: new Set(state.recommendations.filter((entry) => entry.createdAt && monthOf(Date.parse(entry.createdAt)) === month).map(({ from }) => from)).size,
    registeredArtists: state.artists.length,
  };
}

function snapshot(state: State, user: User | undefined, month = monthOf(Date.now())) {
  const follows = user ? state.follows.filter((entry) => entry.userId === user.id).map((entry) => entry.artistId) : [];
  const tracks = state.tracks.filter(visibleTrack);
  const threads = user ? state.threads.filter((thread) => members(thread, user.id)
    && !blocked(state, thread.requesterId, thread.recipientId))
    .map((thread) => ({ ...thread, messages: thread.messages.map((message) => messageHidden(state, message.id)
      ? { ...message, body: '', hidden: true } : message) })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [];
  const admins = user?.role === 'admin';
  const monthPlays = user ? eligiblePlays(state, month) : [];
  return {
    user: user ? { ...visibleUser(user), minor: isMinor(user), dmFromListeners: !!user.dmFromListeners, showReadReceipts: !!user.showReadReceipts } : null,
    artists: state.artists, tracks: tracks.map(({ fileKey: _fileKey, ...track }) => track),
    recommendations: state.recommendations, relations: state.relations, events: state.events,
    posts: state.posts.filter((post) => post.visibility !== 'followers' || post.artistId === user?.artistId || follows.includes(post.artistId)),
    follows,
    contacts: user ? state.users.filter((candidate) => candidate.id !== user.id && candidate.role !== 'admin'
      && !blocked(state, user.id, candidate.id) && (candidate.role === 'artist' || candidate.id === 'demo-listener'
        || threads.some((thread) => members(thread, candidate.id))
        || (state.personFollows || []).some(({ userId, targetId }) => targetId === user.id && userId === candidate.id)))
      .map((candidate) => ({ ...visibleUser(candidate), canRequest: canMessage(state, user, candidate), following: (state.personFollows || []).some(({ userId, targetId }) => userId === user.id && targetId === candidate.id) })) : [],
    threads,
    report: distribution(state, user?.id, month, monthPlays),
    artistReport: user?.artistId ? artistMonthlyReport(state, user.artistId, month, monthPlays) : null,
    analytics: admins ? betaAnalytics(state, month, monthPlays) : null,
    reportsAvailable: user ? [...new Set([monthOf(Date.now()), ...state.plays.filter((play) => play.userId === user.id && play.finished)
      .map((play) => monthOf(play.startedAt))])].sort().reverse() : [],
    moderation: {
      reports: admins ? state.reports.map((entry) => ({
        ...entry, body: entry.targetType === 'message' ? state.threads.flatMap((thread) => thread.messages).find(({ id }) => id === entry.targetId)?.body : undefined,
      })).sort((a, b) => Number(b.minorInvolved) - Number(a.minorInvolved) || a.date.localeCompare(b.date)) : [],
      tracks: admins ? state.tracks.filter((track) => state.rights.some(row => row.trackId === track.id) || state.reports.some(({ targetType, targetId }) => targetType === 'track' && targetId === track.id)) : [],
    },
    support: {
      offers: state.offers, memberships: user ? state.records.filter((record) => record.kind === 'membership' && record.userId === user.id && !record.canceledAt) : [],
      records: user ? state.records.filter((record) => record.userId === user.id || record.artistId === user.artistId)
        .map(({ userId: recordUser, ...record }) => ({ ...record, own: recordUser === user.id })) : [],
    },
    library: {
      tracks: user?.artistId ? state.tracks.filter((track) => track.artistId === user.artistId) : [],
      blocks: user ? state.blocks.filter((block) => block.userId === user.id).map(({ targetId }) => targetId) : [],
    },
  };
}

function scopedUser(state: State, token: string | undefined, scope: DemoScope) {
  const user = sessionUser(state, token);
  return scope.mode === 'shared' && !scope.allRoles && user?.role !== 'listener' ? undefined : user;
}

export function getSnapshot(token: string | undefined, requestedMonth: string | undefined, scope: DemoScope) {
  const state = scope.mode === 'shared' ? scope.workspace ? readWorkspace(scope.workspace) : initialState() : readState();
  const month = requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : undefined;
  return { ...snapshot(state, scopedUser(state, token, scope), month), demoAccess: scope.mode, demoAllRoles: !!scope.allRoles };
}

export function getArtistExport(token?: string) {
  const state = readState();
  const artistId = artistIdFor(requiredUser(state, token));
  return {
    exportedAt: timestamp(),
    profile: findArtist(state, artistId),
    tracks: state.tracks.filter((track) => track.artistId === artistId).map(({ fileKey, ...track }) => ({
      ...track,
      download: fileKey ? `/api/media?file=${encodeURIComponent(fileKey)}` : track.audio,
    })),
    posts: state.posts.filter((post) => post.artistId === artistId),
    events: state.events.filter((event) => event.artistIds.includes(artistId)),
    recommendations: state.recommendations.filter((entry) => entry.from === artistId),
    relations: state.relations.filter((entry) => entry.from === artistId),
  };
}

export function registerUpload(token: string | undefined, fileKey: string, mime: string, size: number, duration: number) {
  return updateState((state) => {
    const user = requiredUser(state, token);
    if (user.role !== 'artist' || !user.artistId) throw new ApiError(403, 'アーティストページを作成すると音源を登録できます。');
    if (!Number.isSafeInteger(size) || size <= 0 || !Number.isFinite(duration) || duration <= 0) throw new ApiError(400, '音源の形式を確認してください。');
    if (state.uploads.some((upload) => upload.fileKey === fileKey)) throw new ApiError(409, '同じ音源ファイルが登録されています。');
    state.uploads.push({ fileKey, mime, size, duration: Math.floor(duration), userId: user.id });
    return { fileKey, duration: Math.floor(duration) };
  });
}

export function canReadUpload(token: string | undefined, fileKey: string) {
  const state = readState();
  const user = sessionUser(state, token);
  return !!user && state.uploads.some((upload) => upload.fileKey === fileKey && (upload.userId === user.id || user.role === 'admin'));
}

export function getTrackMedia(trackId: string) {
  const state = readState();
  const track = state.tracks.find(({ id }) => id === trackId);
  if (!track || !visibleTrack(track)) return undefined;
  const upload = state.uploads.find(({ fileKey }) => fileKey === track.fileKey);
  return upload && { fileKey: upload.fileKey, mime: upload.mime };
}

type Input = Record<string, unknown>;

function value(input: Input, key: string, label: string, maximum: number, optional = false) {
  const raw = input[key];
  if (raw === undefined && optional) return '';
  if (typeof raw !== 'string' || raw.trim().length > maximum || (!raw.trim() && !optional)) {
    throw new ApiError(400, `${label}を確認してください。`);
  }
  return raw.trim();
}

function safeUrl(input: Input) {
  const raw = value(input, 'url', 'URL', 300, true);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* The same error covers invalid URLs and unsupported protocols. */ }
  throw new ApiError(400, 'https:// から始まるURLを入力してください。');
}

function emailAddress(input: Input, key: string, label: string) {
  const email = value(input, key, label, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, `${label}を確認してください。`);
  return email;
}

function findArtist(state: State, id: string) {
  const artist = state.artists.find((entry) => entry.id === id);
  if (!artist) throw new ApiError(404, 'アーティストが見つかりません。');
  return artist;
}

function artistIdFor(user: User) {
  if (user.role !== 'artist' || !user.artistId) throw new ApiError(403, '先にアーティストページを作成してください。');
  return user.artistId;
}

function linkInMessage(body: string) {
  return /(?:\bhttps?:\/\/|\bwww\.|[a-z0-9-]+\.(?:com|net|org|jp|io|co|link|app)\b)/i.test(body);
}

function canMessage(state: State, from: User, to: User) {
  const followsPerson = (by: User, other: User) => (state.personFollows || []).some(({ userId, targetId }) => userId === by.id && targetId === other.id)
    || (!!other.artistId && state.follows.some(({ userId, artistId }) => userId === by.id && artistId === other.artistId));
  return dmPermission({
    fromRole: from.role, toRole: to.role, fromMinor: isMinor(from), toMinor: isMinor(to),
    mutual: followsPerson(from, to) && followsPerson(to, from),
    listenerAllowed: !!to.dmFromListeners, blocked: blocked(state, from.id, to.id),
  });
}

function addMessage(thread: Thread, userId: string, body: string) {
  const date = timestamp();
  thread.updatedAt = date;
  thread.messages.push({ id: randomUUID(), userId, body, date });
}

function threadFor(state: State, user: User, input: Input) {
  const id = value(input, 'threadId', 'メッセージ', 80);
  const thread = state.threads.find((entry) => entry.id === id && members(entry, user.id));
  if (!thread || blocked(state, thread.requesterId, thread.recipientId)) throw new ApiError(404, '会話が見つかりません。');
  return thread;
}

function authorizedAction(state: State, user: User, action: string, input: Input, shared = false): { playId?: string } {
  switch (action) {
    case 'createArtist':
    case 'updateArtist': {
      if (user.role !== 'artist') throw new ApiError(403, 'アーティストアカウントが必要です。');
      const name = value(input, 'name', 'アーティスト名', 70);
      const scene = value(input, 'scene', '活動地域', 80);
      const genre = value(input, 'genre', 'ジャンル', 80);
      const bio = value(input, 'bio', 'プロフィール', 800, true);
      const url = safeUrl(input);
      const links = url ? [{ label: '公式リンク', url }] : [];
      if (action === 'createArtist') {
        if (user.artistId) throw new ApiError(409, 'アーティストページは作成済みです。');
        user.artistId = randomUUID();
        state.artists.push({ id: user.artistId, name, scene, genre, bio, links });
      } else {
        Object.assign(findArtist(state, artistIdFor(user)), { name, scene, genre, bio, links });
      }
      break;
    }
    case 'toggleFollow': {
      const artistId = findArtist(state, value(input, 'artistId', 'アーティスト', 100)).id;
      if (artistId === user.artistId) throw new ApiError(400, '自分のアーティストページはフォローできません。');
      const index = state.follows.findIndex((follow) => follow.userId === user.id && follow.artistId === artistId);
      if (index < 0) state.follows.push({ userId: user.id, artistId });
      else state.follows.splice(index, 1);
      break;
    }
    case 'toggleContactFollow': {
      const targetId = value(input, 'userId', '利用者', 100);
      if (!state.users.some(({ id, role }) => id === targetId && role !== 'admin') || user.id === targetId || blocked(state, user.id, targetId)) throw new ApiError(404, '利用者が見つかりません。');
      state.personFollows ||= [];
      const index = state.personFollows.findIndex((follow) => follow.userId === user.id && follow.targetId === targetId);
      if (index < 0) state.personFollows.push({ userId: user.id, targetId });
      else state.personFollows.splice(index, 1);
      break;
    }
    case 'recommend':
    case 'relate': {
      const from = artistIdFor(user);
      const to = findArtist(state, value(input, 'to', '対象のアーティスト', 100)).id;
      if (from === to) throw new ApiError(400, '別のアーティストを選んでください。');
      if (action === 'recommend') {
        const reason = value(input, 'reason', '推薦の理由', 40);
        if (!['共演した', '影響を受けた', '単純に好き'].includes(reason)) throw new ApiError(400, '推薦の理由を選んでください。');
        const trackId = value(input, 'trackId', 'おすすめ曲', 100, true);
        if (trackId && !state.tracks.some((track) => track.id === trackId && track.artistId === to && visibleTrack(track))) throw new ApiError(400, '推薦するアーティストの公開曲を選んでください。');
        const comment = value(input, 'comment', 'コメント（140文字以内）', 140, true);
        state.recommendations.unshift({ id: randomUUID(), from, to, reason, comment, trackId: trackId || undefined, createdAt: timestamp() });
      } else {
        const kind = value(input, 'kind', '関係の種類', 40);
        if (!['共演した', '影響を受けた', '一緒にやりたい'].includes(kind)) throw new ApiError(400, '関係の種類を選んでください。');
        if (!state.relations.some((entry) => entry.from === from && entry.to === to && entry.kind === kind)) state.relations.unshift({ id: randomUUID(), from, to, kind });
      }
      break;
    }
    case 'post': {
      const artistId = artistIdFor(user);
      const body = value(input, 'body', '活動報告（500文字以内）', 500);
      const visibility = input.visibility === 'public' ? 'public' : 'followers';
      state.posts.unshift({ id: randomUUID(), artistId, body, date: timestamp(), visibility });
      break;
    }
    case 'event': {
      const artistId = artistIdFor(user);
      const title = value(input, 'title', 'ライブ名', 100);
      const venue = value(input, 'venue', '会場', 100);
      const rawDate = value(input, 'date', '開催日時', 40);
      const date = new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawDate) ? `${rawDate}:00+09:00` : rawDate);
      if (!Number.isFinite(date.getTime())) throw new ApiError(400, '開催日時を入力してください。');
      const guests = Array.isArray(input.artistIds) ? input.artistIds : [];
      if (guests.length > 30 || guests.some((guest) => typeof guest !== 'string')) throw new ApiError(400, '共演アーティストを確認してください。');
      const artistIds = [...new Set([artistId, ...guests.map((guest) => findArtist(state, guest).id)])];
      state.events.push({ id: randomUUID(), title, venue, date: date.toISOString(), artistIds, url: safeUrl(input) });
      break;
    }
    case 'submitTrack': {
      const artistId = artistIdFor(user);
      const title = value(input, 'title', '楽曲名', 100);
      const fileKey = shared ? undefined : value(input, 'fileKey', '音源ファイル', 200);
      const upload = fileKey && state.uploads.find((entry) => entry.fileKey === fileKey && entry.userId === user.id);
      const sample = shared ? catalog.tracks.find(track => track.id === input.sampleTrackId) : undefined;
      const source = sample || upload;
      if (!source || source.duration < 1 || (fileKey && state.tracks.some((track) => track.fileKey === fileKey))) {
        throw new ApiError(400, shared ? 'デモ用のサンプル音源を選んでください。' : '新しい音源ファイルをアップロードしてください。');
      }
      const declaration = input.rights && typeof input.rights === 'object' ? input.rights as Input : {};
      const { directRights, noExclusiveRights, consent, notifyOfChanges, acceptLiability } = declaration;
      if (directRights !== true || noExclusiveRights !== true || consent !== true || notifyOfChanges !== true || acceptLiability !== true) {
        throw new ApiError(400, '公開に必要な権利と同意の項目を確認してください。');
      }
      const guardianEmail = isMinor(user) ? emailAddress(input, 'guardianEmail', '保護者のメールアドレス') : undefined;
      const trackId = randomUUID();
      const ai = input.ai === true;
      state.rights.push({ trackId, artistId, userId: user.id, submittedAt: timestamp(), consent, directRights, noExclusiveRights, notifyOfChanges, acceptLiability, ai, guardianEmail, guardianApproved: !guardianEmail });
      state.tracks.push({ id: trackId, artistId, title, duration: source.duration, status: 'pending', fileKey, ai,
        audio: sample ? sample.audio : `/api/media?track=${encodeURIComponent(trackId)}` });
      break;
    }
    case 'reviewTrack': {
      if (user.role !== 'admin') throw new ApiError(403, '運営アカウントが必要です。');
      const id = value(input, 'trackId', '楽曲', 100);
      const track = state.tracks.find((entry) => entry.id === id);
      if (!track) throw new ApiError(404, '楽曲が見つかりません。');
      const decision = value(input, 'decision', '審査結果', 20);
      const rights = state.rights.find(({ trackId }) => trackId === id);
      if (decision === 'approve') {
        if (rights && !rights.guardianApproved) throw new ApiError(409, '保護者の承認を待っています。');
        track.status = 'approved';
      } else if (decision === 'hold') track.status = 'held';
      else if (decision === 'reject') track.status = 'rejected';
      else throw new ApiError(400, '審査結果を選んでください。');
      break;
    }
    case 'startPlay': {
      const trackId = value(input, 'trackId', '楽曲', 100);
      const track = state.tracks.find((entry) => entry.id === trackId && visibleTrack(entry));
      if (!track) throw new ApiError(404, 'この楽曲は再生できません。');
      const referral = value(input, 'recommendationId', '推薦', 100, true);
      const acceptedReferral = state.recommendations.find(({ id, to }) => id === referral && to === track.artistId);
      const now = Date.now();
      const last = state.plays.findLast((play) => play.userId === user.id && play.closedAt === undefined);
      if (last && last.trackId === trackId && !last.finished && now - last.startedAt < 2000) return { playId: last.id };
      if (last) last.closedAt = now;
      const playId = randomUUID();
      state.plays.push({ id: playId, userId: user.id, trackId, startedAt: now, seconds: 0, finished: false, referral: acceptedReferral?.id });
      return { playId };
    }
    case 'finishPlay': {
      const playId = value(input, 'playId', '再生記録', 100);
      const play = state.plays.find((entry) => entry.id === playId && entry.userId === user.id);
      const track = play && state.tracks.find((entry) => entry.id === play.trackId);
      if (!play || !track) throw new ApiError(404, '再生記録が見つかりません。');
      const rawSeconds = input.seconds;
      if (typeof rawSeconds !== 'number' || !Number.isFinite(rawSeconds) || rawSeconds < 0) throw new ApiError(400, '再生時間を確認してください。');
      const end = play.closedAt ?? Date.now();
      const elapsed = Math.max(0, Math.floor((end - play.startedAt) / 1000));
      play.seconds = Math.max(play.seconds, Math.floor(Math.min(rawSeconds, track.duration, elapsed)));
      play.finished = true;
      break;
    }
    case 'setDmPreferences': {
      if (typeof input.dmFromListeners === 'boolean') user.dmFromListeners = input.dmFromListeners;
      if (typeof input.showReadReceipts === 'boolean') user.showReadReceipts = input.showReadReceipts;
      break;
    }
    case 'requestDm': {
      const recipientId = value(input, 'recipientId', '宛先', 100);
      const recipient = state.users.find(({ id }) => id === recipientId);
      if (!recipient || recipient.id === user.id || !canMessage(state, user, recipient)) throw new ApiError(403, 'この相手にはメッセージリクエストを送れません。');
      const duplicate = state.threads.some((thread) => members(thread, user.id) && members(thread, recipientId));
      if (duplicate) throw new ApiError(409, 'この相手との会話はすでに作成されています。');
      const body = value(input, 'body', 'メッセージ', 2000);
      if (linkInMessage(body)) throw new ApiError(400, '外部リンクは相手からの返信後に送れます。');
      const thread: Thread = { id: randomUUID(), requesterId: user.id, recipientId, status: 'pending', messages: [], updatedAt: timestamp() };
      addMessage(thread, user.id, body);
      state.threads.push(thread);
      break;
    }
    case 'respondDm': {
      const thread = threadFor(state, user, input);
      if (thread.recipientId !== user.id || thread.status !== 'pending' || typeof input.accept !== 'boolean') throw new ApiError(403, 'このリクエストは承認できません。');
      const sender = state.users.find(({ id }) => id === thread.requesterId);
      if (input.accept && (!sender || !canMessage(state, sender, user))) throw new ApiError(403, '現在の受信設定では承認できません。');
      thread.status = input.accept ? 'accepted' : 'rejected';
      thread.updatedAt = timestamp();
      break;
    }
    case 'sendDm': {
      const thread = threadFor(state, user, input);
      if (thread.status !== 'accepted') throw new ApiError(403, '承認された会話でメッセージを送れます。');
      const initiator = state.users.find(({ id }) => id === thread.requesterId)!;
      const recipient = state.users.find(({ id }) => id === thread.recipientId)!;
      if (!canMessage(state, initiator, recipient)) throw new ApiError(403, '現在の受信設定ではメッセージを送れません。');
      const body = value(input, 'body', 'メッセージ', 2000);
      if (linkInMessage(body) && !thread.messages.some((message) => message.userId === thread.recipientId)) throw new ApiError(400, '外部リンクは相手からの返信後に送れます。');
      const cutoff = Date.now() - 60_000;
      const sentRecently = state.threads.filter((entry) => members(entry, user.id)).flatMap((entry) => entry.messages)
        .filter((message) => message.userId === user.id && Date.parse(message.date) >= cutoff).length;
      if (sentRecently >= 15) throw new ApiError(429, '送信回数の上限に達しました。1分後に再度お試しください。');
      addMessage(thread, user.id, body);
      break;
    }
    case 'block':
    case 'unblock': {
      const targetId = value(input, 'userId', '利用者', 100);
      const target = state.users.find(({ id }) => id === targetId);
      if (!target || target.id === user.id || target.role === 'admin') throw new ApiError(404, '利用者が見つかりません。');
      const existing = state.blocks.findIndex((entry) => entry.userId === user.id && entry.targetId === targetId);
      if (action === 'block' && existing < 0) state.blocks.push({ userId: user.id, targetId });
      if (action === 'unblock' && existing >= 0) state.blocks.splice(existing, 1);
      break;
    }
    case 'report': {
      const targetType = value(input, 'targetType', '通報対象', 20);
      const targetId = value(input, 'targetId', '通報対象', 100);
      const reason = value(input, 'reason', '通報理由', 500);
      const relevantThread = targetType === 'message' && state.threads.find((entry) => members(entry, user.id)
        && entry.messages.some((message) => message.id === targetId && message.userId !== user.id));
      const available = targetType === 'track' ? state.tracks.some((track) => track.id === targetId && visibleTrack(track))
        : targetType === 'artist' ? state.artists.some(({ id }) => id === targetId) : relevantThread;
      if (!available || (targetType !== 'track' && targetType !== 'artist' && targetType !== 'message')) throw new ApiError(404, '通報できる対象が見つかりません。');
      if (state.reports.some((entry) => entry.userId === user.id && entry.targetType === targetType && entry.targetId === targetId && entry.status === 'pending')) break;
      const participants = relevantThread ? [relevantThread.requesterId, relevantThread.recipientId] : [];
      const minorInvolved = isMinor(user) || state.users.some((entry) => participants.includes(entry.id) && isMinor(entry));
      state.reports.unshift({ id: randomUUID(), userId: user.id, targetType, targetId, reason, status: 'pending', date: timestamp(), minorInvolved });
      break;
    }
    case 'resolveReport': {
      if (user.role !== 'admin') throw new ApiError(403, '運営アカウントが必要です。');
      const reportId = value(input, 'reportId', '通報', 100);
      const entry = state.reports.find(({ id }) => id === reportId);
      if (!entry) throw new ApiError(404, '通報が見つかりません。');
      entry.status = 'resolved';
      break;
    }
    case 'setFundPreference': {
      if (input.preference !== 'fund') throw new ApiError(400, '現在は新人支援基金を選択できます。');
      user.fundPreference = 'fund';
      break;
    }
    case 'createOffer': {
      const artistId = artistIdFor(user);
      const name = value(input, 'name', 'プラン名', 70);
      const description = value(input, 'description', 'プランの説明', 600, true);
      const price = Number(input.price);
      if (!Number.isSafeInteger(price) || price < 0 || (price !== 0 && price < 150) || price > 100_000) throw new ApiError(400, '無料プランは0円、有料プランは150円以上で設定してください。');
      state.offers.push({ id: randomUUID(), artistId, name, price, description });
      break;
    }
    case 'support': {
      const artistId = findArtist(state, value(input, 'artistId', 'アーティスト', 100)).id;
      if (artistId === user.artistId) throw new ApiError(400, '自分のアーティストには支援できません。');
      const kind = value(input, 'kind', '支援の方法', 20);
      const offerId = value(input, 'offerId', 'プラン', 100, true);
      const offer = state.offers.find((entry) => entry.artistId === artistId && entry.id === offerId);
      if (kind !== 'tip' && kind !== 'membership') throw new ApiError(400, '支援の方法を選んでください。');
      if (kind === 'membership' && !offer) throw new ApiError(400, 'メンバーシップのプランを選んでください。');
      if (kind === 'membership' && state.records.some((record) => record.userId === user.id && record.offerId === offerId && !record.canceledAt)) break;
      const amount = offer && kind === 'membership' ? offer.price : Number(input.amount);
      if (!Number.isSafeInteger(amount) || amount > 100_000 || (kind === 'tip' && amount < 100)) throw new ApiError(400, '支援金額を確認してください。');
      if (isMinor(user)) {
        const age = ageInYears(user);
        const limit = age <= 15 ? 5_000 : 10_000;
        const month = monthOf(Date.now());
        const paid = state.records.filter((entry) => entry.userId === user.id && monthOf(Date.parse(entry.date)) === month).reduce((sum, entry) => sum + entry.amount, 0);
        if (paid + amount > limit) throw new ApiError(400, '今月の利用上限を超えています。');
      }
      state.records.unshift({ id: randomUUID(), userId: user.id, artistId, kind, amount, date: timestamp(), offerId: offer?.id });
      break;
    }
    case 'cancelMembership': {
      const recordId = value(input, 'recordId', 'メンバーシップ', 100);
      const record = state.records.find((entry) => entry.id === recordId && entry.userId === user.id && entry.kind === 'membership');
      if (!record) throw new ApiError(404, 'メンバーシップが見つかりません。');
      record.canceledAt ||= timestamp();
      break;
    }
    default:
      throw new ApiError(400, '操作を確認してください。');
  }
  return {};
}

const sharedActions = new Set(['demo', 'logout', 'toggleFollow', 'startPlay', 'finishPlay', 'support', 'cancelMembership', 'setFundPreference']);

export function performAction(input: Input, token: string | undefined, scope: DemoScope) {
  const action = value(input, 'action', '操作', 50);
  const shared = scope.mode === 'shared';
  if (scope.mode === 'none' || (shared && (action === 'register' || action === 'login' || (!scope.allRoles && !sharedActions.has(action))))) {
    throw new ApiError(403, 'この操作は現在の共有デモでは利用できません。');
  }
  if (shared && !scope.workspace) throw new ApiError(401, 'デモアカウントでログインしてください。');
  return updateState((state) => {
    let user = scopedUser(state, token, scope);
    let nextToken: string | null | undefined;
    let extra: { playId?: string } = {};
    switch (action) {
      case 'demo': {
        const role = input.role || 'listener';
        if (shared && !scope.allRoles && role !== 'listener') throw new ApiError(403, '共有デモで体験できるのはリスナーです。');
        const id = role === 'artist' ? `demo-${input.artistId || state.artists[0]?.id}` : `demo-${role}`;
        user = state.users.find((entry) => entry.role === role && entry.id === id);
        if (!user) throw new ApiError(400, '利用できるデモアカウントを選んでください。');
        nextToken = issueSession(state, user, token);
        break;
      }
      case 'register': {
        const name = value(input, 'name', '表示名', 60);
        const email = emailAddress(input, 'email', 'メールアドレス');
        const password = value(input, 'password', 'パスワード', 128);
        if (password.length < 8) throw new ApiError(400, 'パスワードは8文字以上で設定してください。');
        const birthDate = validatedBirthday(value(input, 'birthDate', '生年月日', 10));
        const role = input.role === 'artist' ? 'artist' : 'listener';
        if (state.users.some((entry) => entry.email === email)) throw new ApiError(409, 'このメールアドレスは登録済みです。');
        user = { id: randomUUID(), name, email, password: passwordHash(password), birthDate, role };
        state.users.push(user);
        nextToken = issueSession(state, user, token);
        break;
      }
      case 'login': {
        const email = emailAddress(input, 'email', 'メールアドレス');
        const password = value(input, 'password', 'パスワード', 128);
        user = state.users.find((entry) => entry.email === email);
        if (!validPassword(password, user?.password) || !user) throw new ApiError(401, 'メールアドレスまたはパスワードを確認してください。');
        nextToken = issueSession(state, user, token);
        break;
      }
      case 'logout':
        state.sessions = state.sessions.filter((entry) => !token || entry.hash !== digest(token));
        user = undefined;
        nextToken = null;
        break;
      default:
        if (!user) throw new ApiError(401, 'この操作にはログインが必要です。');
        extra = authorizedAction(state, user, action, input, shared);
    }
    return { body: { ...snapshot(state, user), ...extra, demoAccess: scope.mode, demoAllRoles: !!scope.allRoles }, token: nextToken };
  }, scope.workspace);
}
