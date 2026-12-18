-- Captures module (audio-input branch): folders + captures.
-- Additive and idempotent. Run in the Neon SQL editor BEFORE deploying
-- code that reads these tables (see CONTEXT.md §3, Migrations).

CREATE TABLE IF NOT EXISTS folders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(64) NOT NULL,
  color VARCHAR(7) NOT NULL DEFAULT '#6366f1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS captures (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
  title VARCHAR(512) NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  kind VARCHAR(32) NOT NULL DEFAULT 'note',
  source VARCHAR(64) NOT NULL DEFAULT 'manual',
  tag_ids VARCHAR(1024) NOT NULL DEFAULT '[]',
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  deleted_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS folders_user_id_idx ON folders (user_id);
CREATE INDEX IF NOT EXISTS captures_user_id_idx ON captures (user_id);
CREATE INDEX IF NOT EXISTS captures_folder_id_idx ON captures (folder_id);
CREATE INDEX IF NOT EXISTS captures_created_at_idx ON captures (created_at);
