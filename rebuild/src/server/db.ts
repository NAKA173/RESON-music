import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { seedDatabase } from './seed';

type Row = Record<string, unknown>;
const connections = new Map<string, DatabaseSync>();

/** Storage is deliberately confined to this app's .data directory. */
export function dataDirectory(): string {
  const root = path.resolve(process.cwd(), '.data');
  const requested = path.resolve(process.env.RESON_DATA_DIR || root);
  if (requested !== root && !requested.startsWith(root + path.sep)) {
    throw new Error('RESON_DATA_DIR must stay inside rebuild/.data');
  }
  for (const part of [root, requested]) {
    if (existsSync(part) && lstatSync(part).isSymbolicLink()) throw new Error('Symbolic storage directories are not allowed');
    mkdirSync(part, { recursive: true, mode: 0o700 });
  }
  const realRoot = realpathSync(root);
  const realRequested = realpathSync(requested);
  if (realRequested !== realRoot && !realRequested.startsWith(realRoot + path.sep)) throw new Error('Storage escaped .data');
  return realRequested;
}

export function storageFile(directory: 'audio' | 'uploads', filename: string): string {
  if (!/^[A-Za-z0-9_-]+\.(wav|mp3|ogg|flac)$/.test(filename)) throw new Error('Invalid storage filename');
  const root = dataDirectory();
  const folder = path.join(root, directory);
  if (existsSync(folder) && lstatSync(folder).isSymbolicLink()) throw new Error('Symbolic storage directories are not allowed');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return path.join(folder, filename);
}

const schema = `
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT,
 display_name TEXT NOT NULL, handle TEXT NOT NULL UNIQUE, role TEXT NOT NULL DEFAULT 'listener',
 plan TEXT NOT NULL DEFAULT 'free', scheduled_plan TEXT, scheduled_at TEXT,
 bio TEXT NOT NULL DEFAULT '', music_tags TEXT NOT NULL DEFAULT '[]', avatar TEXT NOT NULL DEFAULT '#d9e5dc',
 verified INTEGER NOT NULL DEFAULT 0, student_verified INTEGER NOT NULL DEFAULT 0, is_demo INTEGER NOT NULL DEFAULT 0,
 hide_ai INTEGER NOT NULL DEFAULT 0, invite_code TEXT NOT NULL UNIQUE, invited_by TEXT REFERENCES users(id),
 visibility TEXT NOT NULL DEFAULT 'public', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active'
);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS verification_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL, used_at TEXT);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS artists (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id), name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
 bio TEXT NOT NULL, location TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', cover TEXT NOT NULL, avatar TEXT NOT NULL,
 verified INTEGER NOT NULL DEFAULT 0, founding INTEGER NOT NULL DEFAULT 0, founding_until TEXT,
 base_followers INTEGER NOT NULL DEFAULT 0, base_plays INTEGER NOT NULL DEFAULT 0, base_listeners INTEGER NOT NULL DEFAULT 0,
 visibility TEXT NOT NULL DEFAULT 'public', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active'
);
CREATE TABLE IF NOT EXISTS tracks (
 id TEXT PRIMARY KEY, artist_id TEXT NOT NULL REFERENCES artists(id), title TEXT NOT NULL, album TEXT NOT NULL DEFAULT '', duration REAL NOT NULL,
 genre TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', cover TEXT NOT NULL, color TEXT NOT NULL, is_ai INTEGER NOT NULL DEFAULT 0,
 base_plays INTEGER NOT NULL DEFAULT 0, base_supports INTEGER NOT NULL DEFAULT 0, base_boosts INTEGER NOT NULL DEFAULT 0,
 base_completion REAL NOT NULL DEFAULT 0, release_date TEXT NOT NULL, file_name TEXT, file_type TEXT,
 is_seed INTEGER NOT NULL DEFAULT 0, visibility TEXT NOT NULL DEFAULT 'public', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 deleted_at TEXT, status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS likes (user_id TEXT NOT NULL REFERENCES users(id), track_id TEXT NOT NULL REFERENCES tracks(id), visibility TEXT NOT NULL DEFAULT 'private', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active', PRIMARY KEY(user_id, track_id));
CREATE TABLE IF NOT EXISTS follows (user_id TEXT NOT NULL REFERENCES users(id), target_user_id TEXT NOT NULL REFERENCES users(id), visibility TEXT NOT NULL DEFAULT 'public', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active', PRIMARY KEY(user_id, target_user_id));
CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), content TEXT NOT NULL, track_id TEXT REFERENCES tracks(id), visibility TEXT NOT NULL DEFAULT 'public', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS post_likes (user_id TEXT NOT NULL REFERENCES users(id), post_id TEXT NOT NULL REFERENCES posts(id), visibility TEXT NOT NULL DEFAULT 'private', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active', PRIMARY KEY(user_id, post_id));
CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), post_id TEXT NOT NULL REFERENCES posts(id), content TEXT NOT NULL, visibility TEXT NOT NULL DEFAULT 'public', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS playlists (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL DEFAULT 'private', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS playlist_tracks (playlist_id TEXT NOT NULL REFERENCES playlists(id), track_id TEXT NOT NULL REFERENCES tracks(id), position INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(playlist_id, track_id));
CREATE TABLE IF NOT EXISTS supports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), artist_id TEXT NOT NULL REFERENCES artists(id), track_id TEXT REFERENCES tracks(id), kind TEXT NOT NULL, amount INTEGER NOT NULL, artist_amount INTEGER NOT NULL, fee INTEGER NOT NULL DEFAULT 0, plan TEXT NOT NULL, simulated INTEGER NOT NULL DEFAULT 1, currency TEXT NOT NULL DEFAULT 'JPY', idempotency_key TEXT, visibility TEXT NOT NULL DEFAULT 'private', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active', UNIQUE(user_id, idempotency_key));
CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), content TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, visibility TEXT NOT NULL DEFAULT 'private', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS blocks (user_id TEXT NOT NULL REFERENCES users(id), target_user_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, PRIMARY KEY(user_id, target_user_id));
CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), target_id TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS artist_applications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, bio TEXT NOT NULL, location TEXT NOT NULL, rights_accepted INTEGER NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS student_applications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), email TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending_connection');
CREATE TABLE IF NOT EXISTS payout_requests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), artist_id TEXT NOT NULL REFERENCES artists(id), amount INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'JPY', idempotency_key TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending_connection', UNIQUE(user_id, idempotency_key));
CREATE TABLE IF NOT EXISTS playback_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), track_id TEXT NOT NULL REFERENCES tracks(id), plan TEXT NOT NULL, started_ms INTEGER NOT NULL, last_ping_ms INTEGER NOT NULL, accepted_seconds REAL NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0, closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS listening_events (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES playback_sessions(id), user_id TEXT NOT NULL REFERENCES users(id), track_id TEXT NOT NULL REFERENCES tracks(id), delta_seconds REAL NOT NULL, total_seconds REAL NOT NULL, completed INTEGER NOT NULL DEFAULT 0, plan TEXT NOT NULL, visibility TEXT NOT NULL DEFAULT 'private', created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active');
CREATE INDEX IF NOT EXISTS listening_month ON listening_events(user_id, created_at);
CREATE INDEX IF NOT EXISTS listening_track ON listening_events(track_id, created_at);
CREATE TABLE IF NOT EXISTS payment_events (id TEXT PRIMARY KEY, type TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL);
`;

export function db(): DatabaseSync {
  const filename = path.join(dataDirectory(), 'reson.sqlite');
  const existing = connections.get(filename);
  if (existing) return existing;
  const connection = new DatabaseSync(filename);
  connection.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  connection.exec(schema);
  seedDatabase(connection);
  connections.set(filename, connection);
  return connection;
}

export function all<T = Row>(sql: string, ...params: SQLInputValue[]): T[] { return db().prepare(sql).all(...params) as T[]; }
export function one<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined { return db().prepare(sql).get(...params) as T | undefined; }
export function run(sql: string, ...params: SQLInputValue[]) { return db().prepare(sql).run(...params); }
export function transaction<T>(callback: () => T): T {
  db().exec('BEGIN IMMEDIATE');
  try { const result = callback(); db().exec('COMMIT'); return result; }
  catch (error) { db().exec('ROLLBACK'); throw error; }
}

export function closeDatabases() { for (const connection of connections.values()) connection.close(); connections.clear(); }
