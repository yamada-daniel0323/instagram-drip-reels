-- Instagram Drip Fashion ツール データベーススキーマ

-- 収集したメディア
CREATE TABLE IF NOT EXISTS collected_media (
  id TEXT PRIMARY KEY,
  instagram_media_id TEXT UNIQUE,
  media_type TEXT NOT NULL, -- IMAGE, VIDEO, CAROUSEL_ALBUM
  media_url TEXT,
  thumbnail_url TEXT,
  permalink TEXT,
  caption TEXT,
  username TEXT,
  hashtag TEXT,
  collected_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected, used
  local_path TEXT
);

-- 生成したリール
CREATE TABLE IF NOT EXISTS generated_reels (
  id TEXT PRIMARY KEY,
  title TEXT,
  file_path TEXT,
  media_ids TEXT, -- JSON array of collected_media ids
  caption TEXT,
  status TEXT NOT NULL DEFAULT 'ready', -- ready, publishing, published, failed
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 投稿履歴
CREATE TABLE IF NOT EXISTS published_posts (
  id TEXT PRIMARY KEY,
  reel_id TEXT,
  instagram_media_id TEXT,
  permalink TEXT,
  caption TEXT,
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (reel_id) REFERENCES generated_reels(id)
);

-- アプリ設定
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- デフォルト設定の挿入
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('hashtags', 'drip,streetwear,dripfashion,streetstyle,hypebeast,urbanfashion'),
  ('collect_cron', '0 */6 * * *'),
  ('publish_cron', '0 10,18 * * *'),
  ('max_collect_per_run', '50'),
  ('images_per_reel', '5'),
  ('seconds_per_image', '3'),
  ('auto_publish', 'false'),
  ('caption_template', '🔥 Drip Fashion Highlights 🔥\n\n{credits}\n\n#drip #streetwear #fashion #dripfashion #streetstyle #ootd');

-- インデックス
CREATE INDEX IF NOT EXISTS idx_collected_media_status ON collected_media(status);
CREATE INDEX IF NOT EXISTS idx_collected_media_hashtag ON collected_media(hashtag);
CREATE INDEX IF NOT EXISTS idx_generated_reels_status ON generated_reels(status);
