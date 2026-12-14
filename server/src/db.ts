import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

export interface UserRow {
  id: number;
  first_name: string;
  last_name: string | null;
  username: string | null;
  photo_url: string | null;
  bot_started_at: string | null;
  updated_at: string;
}

export interface RoomRow {
  id: string;
  code: string;
  title: string;
  description: string | null;
  budget: string | null;
  exchange_date: string | null;
  owner_id: number;
  status: 'lobby' | 'drawn';
  created_at: string;
  drawn_at: string | null;
}

export interface WishlistLink {
  title: string;
  url: string;
}

export interface ParticipantRow {
  room_id: string;
  user_id: number;
  joined_at: string;
  wishlist_want: string;
  wishlist_avoid: string;
  wishlist_links: string; // JSON string of WishlistLink[]
  revealed_at: string | null;
}

export interface ExclusionRow {
  id: number;
  room_id: string;
  giver_id: number;
  receiver_id: number;
}

export interface AssignmentRow {
  room_id: string;
  giver_id: number;
  receiver_id: number;
}

export interface MessageRow {
  id: number;
  room_id: string;
  giver_id: number;
  receiver_id: number;
  sender_role: 'santa' | 'recipient';
  body: string;
  created_at: string;
}

export interface RoomMessageRow {
  id: number;
  room_id: string;
  user_id: number;
  body: string;
  created_at: string;
}

export interface RoomDateOptionRow {
  id: number;
  room_id: string;
  label: string;
  sort_order: number;
  created_at: string;
}

export interface RoomDateVoteRow {
  option_id: number;
  room_id: string;
  user_id: number;
  created_at: string;
}

let dbInstance: Database.Database | null = null;

export function getDb(customPath?: string): Database.Database {
  if (dbInstance && !customPath) return dbInstance;

  const dbPath = customPath ?? config.databasePath;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT,
      username TEXT,
      photo_url TEXT,
      bot_started_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT,
      budget TEXT,
      exchange_date TEXT,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'drawn')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      drawn_at TEXT
    );

    CREATE TABLE IF NOT EXISTS participants (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      wishlist_want TEXT NOT NULL DEFAULT '',
      wishlist_avoid TEXT NOT NULL DEFAULT '',
      wishlist_links TEXT NOT NULL DEFAULT '[]',
      revealed_at TEXT,
      PRIMARY KEY (room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS exclusions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      giver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (room_id, giver_id, receiver_id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      giver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (room_id, giver_id),
      UNIQUE (room_id, receiver_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      giver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('santa', 'recipient')),
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_pair
      ON messages (room_id, giver_id, receiver_id, id);

    CREATE TABLE IF NOT EXISTS room_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_room_messages_room
      ON room_messages (room_id, id);

    CREATE TABLE IF NOT EXISTS room_date_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_room_date_options_room
      ON room_date_options (room_id, sort_order, id);

    CREATE TABLE IF NOT EXISTS room_date_votes (
      option_id INTEGER NOT NULL REFERENCES room_date_options(id) ON DELETE CASCADE,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (option_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_room_date_votes_room
      ON room_date_votes (room_id, option_id);
  `);

  try {
    db.exec('ALTER TABLE users ADD COLUMN bot_started_at TEXT');
  } catch {
    // Column already exists
  }

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function upsertUser(
  db: Database.Database,
  user: {
    id: number;
    first_name: string;
    last_name?: string | null;
    username?: string | null;
    photo_url?: string | null;
  }
): UserRow {
  db.prepare(`
    INSERT INTO users (id, first_name, last_name, username, photo_url, updated_at)
    VALUES (@id, @first_name, @last_name, @username, @photo_url, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      first_name = excluded.first_name,
      last_name = excluded.last_name,
      username = excluded.username,
      photo_url = COALESCE(excluded.photo_url, users.photo_url),
      updated_at = datetime('now')
  `).run({
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name ?? null,
    username: user.username ?? null,
    photo_url: user.photo_url ?? null,
  });

  return db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as UserRow;
}

export function markBotStarted(
  db: Database.Database,
  user: {
    id: number;
    first_name: string;
    last_name?: string | null;
    username?: string | null;
    photo_url?: string | null;
  }
): void {
  upsertUser(db, user);
  db.prepare("UPDATE users SET bot_started_at = datetime('now') WHERE id = ?").run(user.id);
}

export function parseWishlistLinks(raw: string | null | undefined): WishlistLink[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is WishlistLink =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.title === 'string' &&
        typeof item.url === 'string'
    );
  } catch {
    return [];
  }
}
