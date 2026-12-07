// Veritabanı: Node'un yerleşik SQLite'ı (ek paket yok). Tek dosya: data/derinchat.db
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'derinchat.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      pass_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      team_id INTEGER REFERENCES teams(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      invite_code TEXT NOT NULL UNIQUE,
      captain_id INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS todos (
      id INTEGER PRIMARY KEY,
      team_id INTEGER NOT NULL REFERENCES teams(id),
      text TEXT NOT NULL,
      raw_text TEXT,
      source TEXT NOT NULL,              -- ai_chat | team_chat | manual
      created_by INTEGER NOT NULL REFERENCES users(id),
      done INTEGER NOT NULL DEFAULT 0,
      done_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Kişinin DerinAI ile özel sohbeti
    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      team_id INTEGER NOT NULL REFERENCES teams(id),
      role TEXT NOT NULL,                -- user | assistant
      content TEXT NOT NULL,
      meta TEXT,                         -- JSON: eklenen todo id'leri, sağlayıcı
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Takım sohbeti (user_id NULL = DerinAI)
    CREATE TABLE IF NOT EXISTS team_messages (
      id INTEGER PRIMARY KEY,
      team_id INTEGER NOT NULL REFERENCES teams(id),
      user_id INTEGER REFERENCES users(id),
      content TEXT NOT NULL,
      meta TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- AI sağlayıcı hesapları; anahtar şifreli durur, tarayıcıya inmez
    CREATE TABLE IF NOT EXISTS providers (
      id INTEGER PRIMARY KEY,
      team_id INTEGER NOT NULL REFERENCES teams(id),
      kind TEXT NOT NULL,                -- anthropic | openai_compat | demo
      label TEXT NOT NULL,
      base_url TEXT,
      model TEXT NOT NULL,
      api_key_enc TEXT,
      key_hint TEXT,
      is_main INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Hafıza notları: modelden bağımsız, Obsidian benzeri (başlık + gövde + [[bağlantılar]])
    CREATE TABLE IF NOT EXISTS memory_notes (
      id INTEGER PRIMARY KEY,
      team_id INTEGER NOT NULL REFERENCES teams(id),
      user_id INTEGER REFERENCES users(id),   -- NULL = takımın ortak hafızası
      kind TEXT NOT NULL,                     -- core | person | fact | preference | decision | project | summary
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      links TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',  -- active | superseded | forgotten
      supersedes INTEGER REFERENCES memory_notes(id),
      source TEXT,                            -- hangi mesajdan doğdu
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS memory_active ON memory_notes(team_id, status);

    CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(title, body, tags, tokenize = 'unicode61 remove_diacritics 2');
  `);
  return db;
}
