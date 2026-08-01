-- IQRAVERSE AI — production schema (Postgres)
-- Applied automatically at server startup by src/lib/db.js — no manual
-- migration step needed for this stage of the project. UUIDs are generated
-- application-side (crypto.randomUUID()) for consistency with existing code.

CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  email           TEXT UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  country         TEXT,
  role            TEXT NOT NULL DEFAULT 'parent',
  parent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lets a parent reset their own password without email infrastructure —
-- set once at signup, verified (not shown back) during recovery.
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_phrase_hash TEXT;

CREATE TABLE IF NOT EXISTS profiles (
  id         TEXT PRIMARY KEY,
  parent_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  level      TEXT NOT NULL,
  language   TEXT NOT NULL DEFAULT 'English',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan       TEXT NOT NULL,
  status     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS books (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  author         TEXT NOT NULL,
  language       TEXT NOT NULL,
  level          TEXT NOT NULL,
  subject        TEXT NOT NULL,
  kind           TEXT NOT NULL,
  is_demo        BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per ~1200-character chunk of extracted PDF text, used for naive
-- keyword-match retrieval in lib/pdf.js. Swap for pgvector + embeddings
-- later for real semantic search — the column shape barely changes.
CREATE TABLE IF NOT EXISTS book_chunks (
  id      TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  idx     INT NOT NULL,
  text    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id         TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  topic      TEXT NOT NULL,
  level      TEXT NOT NULL,
  score      INT NOT NULL,
  total      INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS learning_paths (
  id          TEXT PRIMARY KEY,
  profile_id  TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  goal        TEXT NOT NULL,
  stages_json TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plans (
  name          TEXT PRIMARY KEY,
  price         NUMERIC NOT NULL,
  profile_limit INT NOT NULL
);

-- Generic cache for Qur'an API responses (Arabic text, translations,
-- word-by-word, tafsir). Quranic content never changes, so caching
-- indefinitely is safe and avoids repeated calls to the external API.
CREATE TABLE IF NOT EXISTS quran_cache (
  key        TEXT PRIMARY KEY,
  payload    TEXT NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- General subject/topic scaffolding for browsing by grade. Deliberately
-- generic starting content, not verbatim textbook chapters — real
-- accuracy comes from uploading the official textbook PDF via the
-- Library, which the AI Teacher then grounds itself in directly.
CREATE TABLE IF NOT EXISTS curriculum_topics (
  id          TEXT PRIMARY KEY,
  grade       INT NOT NULL,
  subject     TEXT NOT NULL,
  topic       TEXT NOT NULL,
  order_index INT NOT NULL DEFAULT 0
);
