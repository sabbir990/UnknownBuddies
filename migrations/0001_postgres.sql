-- UnknownBuddy durable schema (Postgres: Neon / Supabase / Vercel Postgres).
-- The app also auto-creates these tables on first use; this file is the
-- reference migration if you prefer to apply it manually.
-- Deliberately NO chat-history table: messages are ephemeral.

CREATE TABLE IF NOT EXISTS identities (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS friendships (
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  met_mode TEXT NOT NULL,
  met_topic TEXT NOT NULL,
  nick_a TEXT,
  nick_b TEXT,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (user_a, user_b)
);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  reported_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  mode TEXT NOT NULL,
  topic TEXT NOT NULL,
  messages JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS wall_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  author_code TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS wall_replies (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES wall_posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_code TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  reply_email TEXT,
  name TEXT,
  buddy_id TEXT,
  buddy_code TEXT,
  context TEXT,
  emailed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
