/**
 * リール生成サービス（完全自動化版）
 * 収集→承認→動画生成→投稿の全フローを自動実行
 */

const { v4: uuidv4 } = require('uuid');
const path = require('path');
const db = require('../database/db');
const VideoCreator = require('./video-creator');

class GeneratorService {
  constructor() {
    this.videoCreator = new VideoCreator();
  }

  /**
   * 承認済みメディアからリール動画を生成
   * @returns {object|null} 生成結果
   */
  async generateReel() {
    const imagesPerReel = parseInt(db.getSetting('images_per_reel') || '5');
    const secondsPerImage = parseInt(db.getSetting('seconds_per_image') || '3');

    // 承認済みの画像を取得
    const approvedMedia = db.getMediaByStatus('approved', imagesPerReel);

    if (approvedMedia.length < 2) {
      console.log('⚠️ リール生成に十分な承認済み画像がありません（最低2枚必要）');
      return null;
    }

    const mediaIds = approvedMedia.map(m => m.id);

    // クレジット生成
    const credits = approvedMedia
      .filter(m => m.username)
      .map(m => `📸 @${m.username}`)
      .join('\n');

    // キャプション生成
    const template = db.getSetting('caption_template') ||
      '🔥 Drip Fashion Highlights 🔥\n\n{credits}\n\n#drip #streetwear #fashion #dripfashion #streetstyle #ootd';
    const caption = template.replace('{credits}', credits);

    // 画像パスを収集
    const imagePaths = approvedMedia
      .map(m => m.local_path)
      .filter(p => p && p.length > 0);

    if (imagePaths.length < 2) {
      console.log('⚠️ ローカルに保存された画像が不足しています');
      return null;
    }

    const reelId = uuidv4();
    const outputName = `drip_${Date.now()}`;

    // BGMを選択（あれば）
    const bgmList = this.videoCreator.getAvailableBgm();
    const bgmPath = bgmList.length > 0
      ? bgmList[Math.floor(Math.random() * bgmList.length)].path
      : null;

    console.log(`🎬 リール生成中... (${imagePaths.length}枚, ${secondsPerImage}秒/枚)`);

    try {
      // FFmpegで動画生成
      const videoPath = await this.videoCreator.createReel(imagePaths, {
        secondsPerImage,
        outputName,
        bgmPath,
        creditText: credits.replace(/\n/g, ' | '),
      });

      // DBにリール情報を登録
      db.insertReel({
        id: reelId,
        title: `Drip Reel ${new Date().toLocaleDateString('ja-JP')}`,
        file_path: videoPath,
        media_ids: JSON.stringify(mediaIds),
        caption,
        status: 'ready',
      });

      // 使用した画像のステータスを 'used' に更新
      for (const mediaId of mediaIds) {
        db.updateMediaStatus(mediaId, 'used');
      }

      console.log(`✅ リール生成完了 (ID: ${reelId})`);

      return {
        id: reelId,
        videoPath,
        mediaCount: imagePaths.length,
        caption,
      };
    } catch (error) {
      console.error(`❌ リール生成失敗: ${error.message}`);
      return null;
    }
  }

  /**
   * 完全自動パイプライン:
   * pending→自動承認→動画生成→ready状態に
   */
  async autoGenerateReel() {
    const imagesPerReel = parseInt(db.getSetting('images_per_reel') || '5');

    // 承認済みが足りなければ、pendingから自動承認
    const approved = db.getMediaByStatus('approved', 1000);
    if (approved.length < imagesPerReel) {
      const pendingMedia = db.getMediaByStatus('pending', imagesPerReel);
      console.log(`🔄 ${pendingMedia.length}件を自動承認します`);
      for (const m of pendingMedia) {
        db.updateMediaStatus(m.id, 'approved');
      }
    }

    return await this.generateReel();
  }

  /**
   * リール生成に使用可能な承認済みメディアの数を取得
   */
  getAvailableMediaCount() {
    const approved = db.getMediaByStatus('approved', 1000);
    return approved.length;
  }
}

module.exports = GeneratorService;
