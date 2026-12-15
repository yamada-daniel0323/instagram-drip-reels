const { v4: uuidv4 } = require('uuid');
const InstagramAPI = require('./instagram-api');
const MediaDownloader = require('./media-downloader');
const db = require('../database/db');

class CollectorService {
  constructor(accessToken, userId) {
    this.api = new InstagramAPI(accessToken, userId);
    this.downloader = new MediaDownloader();
  }

  /**
   * 指定ハッシュタグでコンテンツを収集
   */
  async collectByHashtag(hashtagName, limit = 50) {
    console.log(`🔍 ハッシュタグ「#${hashtagName}」を検索中...`);

    try {
      const hashtagId = await this.api.getHashtagId(hashtagName);
      console.log(`📌 ハッシュタグID: ${hashtagId}`);

      // トップメディアと最新メディアを取得
      const [topMedia, recentMedia] = await Promise.all([
        this.api.getTopMedia(hashtagId, Math.ceil(limit / 2)),
        this.api.getRecentMedia(hashtagId, Math.ceil(limit / 2)),
      ]);

      // 重複を排除してマージ
      const allMedia = this._deduplicateMedia([...topMedia, ...recentMedia]);
      console.log(`📊 ${allMedia.length}件のメディア取得`);

      let savedCount = 0;

      for (const media of allMedia) {
        try {
          // 画像のみ処理（VIDEOとCARROUSEL_ALBUMはスキップ）
          if (media.media_type !== 'IMAGE') continue;

          // 既にDBに存在するかチェック
          const existing = db.getDb().prepare(
            'SELECT id FROM collected_media WHERE instagram_media_id = ?'
          ).get(media.id);
          if (existing) continue;

          // ユーザー名を取得（可能であれば）
          let username = '';
          try {
            const details = await this.api.getMediaDetails(media.id);
            username = details.username || '';
          } catch (e) {
            // ユーザー名取得に失敗しても続行
          }

          const id = uuidv4();

          // メディアダウンロード
          const localPath = await this.downloader.download(
            media.media_url,
            media.media_type,
            id
          );

          // DB登録
          db.insertMedia({
            id,
            instagram_media_id: media.id,
            media_type: media.media_type,
            media_url: media.media_url || '',
            thumbnail_url: media.thumbnail_url || '',
            permalink: media.permalink || '',
            caption: (media.caption || '').substring(0, 500),
            username,
            hashtag: hashtagName,
            local_path: localPath || '',
          });

          savedCount++;
        } catch (error) {
          console.error(`⚠️ メディア処理エラー (${media.id}): ${error.message}`);
        }
      }

      console.log(`✅ #${hashtagName}: ${savedCount}件を新規保存`);
      return savedCount;
    } catch (error) {
      console.error(`❌ ハッシュタグ収集エラー (#${hashtagName}): ${error.message}`);
      return 0;
    }
  }

  /**
   * 設定されたすべてのハッシュタグで収集を実行
   */
  async collectAll() {
    const hashtagsStr = db.getSetting('hashtags') || 'drip,streetwear';
    const hashtags = hashtagsStr.split(',').map(h => h.trim()).filter(Boolean);
    const maxPerRun = parseInt(db.getSetting('max_collect_per_run') || '50');

    console.log('🚀 コンテンツ収集を開始...');
    console.log(`📋 対象ハッシュタグ: ${hashtags.join(', ')}`);

    let totalSaved = 0;
    const perHashtagLimit = Math.ceil(maxPerRun / hashtags.length);

    for (const hashtag of hashtags) {
      const saved = await this.collectByHashtag(hashtag, perHashtagLimit);
      totalSaved += saved;

      // レート制限対策: ハッシュタグ間で2秒待機
      await sleep(2000);
    }

    console.log(`🎉 収集完了！合計 ${totalSaved}件を新規保存`);
    return totalSaved;
  }

  /**
   * API接続テスト
   */
  async testConnection() {
    try {
      const info = await this.api.getAccountInfo();
      console.log(`✅ Instagram接続成功: @${info.username}`);
      return { success: true, account: info };
    } catch (error) {
      console.error(`❌ Instagram接続失敗: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * メディアの重複排除
   */
  _deduplicateMedia(mediaList) {
    const seen = new Set();
    return mediaList.filter(m => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = CollectorService;
