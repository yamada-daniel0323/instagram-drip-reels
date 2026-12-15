const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'instagram_drip.db');

let db = null;

/**
 * データベース接続を取得
 */
function getDb() {
  if (db) return db;

  // dataディレクトリ作成
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  return db;
}

/**
 * スキーマ適用（マイグレーション）
 */
function initializeDatabase() {
  const database = getDb();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');

  database.exec(schema);
  console.log('✅ データベース初期化完了');
  return database;
}

/**
 * データベースを閉じる
 */
function closeDb() {
  if (db) {
    db.close();
    db = null;
    console.log('🔒 データベース接続を閉じました');
  }
}

// ===== 収集メディア操作 =====

function insertMedia(media) {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT OR IGNORE INTO collected_media
      (id, instagram_media_id, media_type, media_url, thumbnail_url, permalink, caption, username, hashtag, local_path)
    VALUES
      (@id, @instagram_media_id, @media_type, @media_url, @thumbnail_url, @permalink, @caption, @username, @hashtag, @local_path)
  `);
  return stmt.run(media);
}

function getMediaByStatus(status, limit = 50) {
  const database = getDb();
  return database.prepare(
    'SELECT * FROM collected_media WHERE status = ? ORDER BY collected_at DESC LIMIT ?'
  ).all(status, limit);
}

function getAllMedia(limit = 100, offset = 0) {
  const database = getDb();
  return database.prepare(
    'SELECT * FROM collected_media ORDER BY collected_at DESC LIMIT ? OFFSET ?'
  ).all(limit, offset);
}

function updateMediaStatus(id, status) {
  const database = getDb();
  return database.prepare(
    'UPDATE collected_media SET status = ? WHERE id = ?'
  ).run(status, id);
}

function getMediaCount() {
  const database = getDb();
  return database.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected,
      SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) as used
    FROM collected_media
  `).get();
}

// ===== リール操作 =====

function insertReel(reel) {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO generated_reels (id, title, file_path, media_ids, caption, status)
    VALUES (@id, @title, @file_path, @media_ids, @caption, @status)
  `);
  return stmt.run(reel);
}

function getReelsByStatus(status, limit = 20) {
  const database = getDb();
  return database.prepare(
    'SELECT * FROM generated_reels WHERE status = ? ORDER BY created_at DESC LIMIT ?'
  ).all(status, limit);
}

function getAllReels(limit = 50, offset = 0) {
  const database = getDb();
  return database.prepare(
    'SELECT * FROM generated_reels ORDER BY created_at DESC LIMIT ? OFFSET ?'
  ).all(limit, offset);
}

function updateReelStatus(id, status) {
  const database = getDb();
  return database.prepare(
    'UPDATE generated_reels SET status = ? WHERE id = ?'
  ).run(status, id);
}

// ===== 投稿履歴操作 =====

function insertPublishedPost(post) {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO published_posts (id, reel_id, instagram_media_id, permalink, caption)
    VALUES (@id, @reel_id, @instagram_media_id, @permalink, @caption)
  `);
  return stmt.run(post);
}

function getPublishedPosts(limit = 50, offset = 0) {
  const database = getDb();
  return database.prepare(
    'SELECT * FROM published_posts ORDER BY published_at DESC LIMIT ? OFFSET ?'
  ).all(limit, offset);
}

function getPublishedCount() {
  const database = getDb();
  return database.prepare('SELECT COUNT(*) as count FROM published_posts').get();
}

// ===== 設定操作 =====

function getSetting(key) {
  const database = getDb();
  const row = database.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  const database = getDb();
  return database.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, value);
}

function getAllSettings() {
  const database = getDb();
  const rows = database.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  for (const row of rows) {
    settings[row.key] = row.value;
  }
  return settings;
}

module.exports = {
  getDb,
  initializeDatabase,
  closeDb,
  // メディア
  insertMedia,
  getMediaByStatus,
  getAllMedia,
  updateMediaStatus,
  getMediaCount,
  // リール
  insertReel,
  getReelsByStatus,
  getAllReels,
  updateReelStatus,
  // 投稿
  insertPublishedPost,
  getPublishedPosts,
  getPublishedCount,
  // 設定
  getSetting,
  setSetting,
  getAllSettings,
};
