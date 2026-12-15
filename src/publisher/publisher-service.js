const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const InstagramAPI = require('../collector/instagram-api');
const db = require('../database/db');

class PublisherService {
  constructor(accessToken, userId) {
    this.api = new InstagramAPI(accessToken, userId);
    this.accessToken = accessToken;
    this.userId = userId;
  }

  /**
   * リールを投稿（Resumable Upload使用）
   * @param {string} reelId - generated_reels テーブルのID
   */
  async publishReel(reelId) {
    const reel = db.getDb().prepare(
      'SELECT * FROM generated_reels WHERE id = ?'
    ).get(reelId);

    if (!reel) throw new Error(`リール (ID: ${reelId}) が見つかりません`);
    if (!reel.file_path || !fs.existsSync(reel.file_path)) {
      throw new Error(`動画ファイルが見つかりません: ${reel.file_path}`);
    }

    try {
      db.updateReelStatus(reelId, 'publishing');
      console.log(`📤 リール投稿中: ${reel.title || reelId}`);

      // Resumable Upload で動画をアップロード
      const videoData = fs.readFileSync(reel.file_path);
      const fileSize = videoData.length;

      // 1. コンテナ作成（Resumable Upload用）
      console.log('📦 メディアコンテナ作成中...');
      const containerRes = await axios.post(
        `https://graph.facebook.com/v22.0/${this.userId}/media`,
        {
          media_type: 'REELS',
          upload_type: 'resumable',
          caption: reel.caption || '',
          access_token: this.accessToken,
        }
      );
      const containerId = containerRes.data.id;
      const uploadUrl = containerRes.data.uri;
      console.log(`📦 コンテナID: ${containerId}`);

      // 2. 動画データアップロード
      if (uploadUrl) {
        console.log('⬆️ 動画アップロード中...');
        await axios.post(uploadUrl, videoData, {
          headers: {
            Authorization: `OAuth ${this.accessToken}`,
            'Content-Type': 'video/mp4',
            'Content-Length': fileSize.toString(),
          },
        });
        console.log('⬆️ アップロード完了');
      }

      // 3. コンテナ処理完了を待つ
      console.log('⏳ 処理完了を待機中...');
      const maxRetries = 30;
      for (let i = 0; i < maxRetries; i++) {
        await sleep(10000);
        const status = await this.api.checkContainerStatus(containerId);
        console.log(`🔄 ステータス: ${status.status_code}`);

        if (status.status_code === 'FINISHED') {
          // 4. 公開
          console.log('🚀 リール公開中...');
          const result = await this.api.publishMedia(containerId);

          db.updateReelStatus(reelId, 'published');
          db.insertPublishedPost({
            id: uuidv4(),
            reel_id: reelId,
            instagram_media_id: result.id || '',
            permalink: '',
            caption: reel.caption,
          });

          // 使用メディアを更新
          if (reel.media_ids) {
            try {
              const mediaIds = JSON.parse(reel.media_ids);
              for (const mid of mediaIds) {
                db.updateMediaStatus(mid, 'used');
              }
            } catch (e) { /* ignore */ }
          }

          console.log(`🎉 リール投稿完了！ Instagram ID: ${result.id}`);
          return result;
        }

        if (status.status_code === 'ERROR') {
          throw new Error(`コンテナ処理エラー: ${JSON.stringify(status)}`);
        }
      }
      throw new Error('コンテナ処理がタイムアウトしました');
    } catch (error) {
      db.updateReelStatus(reelId, 'failed');
      console.error(`❌ リール投稿失敗: ${error.message}`);
      throw error;
    }
  }

  /**
   * 準備済みリールを自動投稿
   */
  async autoPublish() {
    const autoPublish = db.getSetting('auto_publish');
    if (autoPublish !== 'true') {
      console.log('⏸️ 自動投稿は無効です');
      return null;
    }

    const readyReels = db.getReelsByStatus('ready', 1);
    if (readyReels.length === 0) {
      console.log('📭 投稿可能なリールはありません');
      return null;
    }

    return await this.publishReel(readyReels[0].id);
  }

  /**
   * 投稿統計を取得
   */
  getStats() {
    const published = db.getPublishedCount();
    const mediaCount = db.getMediaCount();
    return {
      totalPublished: published.count,
      media: mediaCount,
    };
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = PublisherService;
