-- bible-web-post schema
-- Run as the bibleuser (or postgres) against the bibleweb database

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    username      TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_notes (
    id         SERIAL PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book       TEXT NOT NULL,
    chapter    INTEGER NOT NULL,
    verse      TEXT NOT NULL,
    liked      BOOLEAN DEFAULT FALSE,
    unliked    BOOLEAN DEFAULT FALSE,
    notes      JSONB DEFAULT '[]',
    ref        TEXT,
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (user_id, book, chapter, verse)
);

CREATE INDEX IF NOT EXISTS idx_user_notes_updated
    ON user_notes (user_id, updated_at DESC);
