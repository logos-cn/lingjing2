CREATE TABLE users (
  id UUID PRIMARY KEY,
  username VARCHAR(50) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'user',
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);

CREATE TABLE novels (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'drafting',
  word_count_target INTEGER NOT NULL DEFAULT 5000,
  preset_name TEXT NOT NULL DEFAULT '默认预设',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);

CREATE TABLE chapters (
  id UUID PRIMARY KEY,
  novel_id UUID NOT NULL REFERENCES novels(id),
  order_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  plot_directive TEXT NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'outline',
  word_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);

CREATE TABLE snapshots (
  id UUID PRIMARY KEY,
  chapter_id UUID NOT NULL REFERENCES chapters(id),
  content TEXT NOT NULL,
  trigger_type VARCHAR(32) NOT NULL,
  created_at TIMESTAMP NOT NULL
);
