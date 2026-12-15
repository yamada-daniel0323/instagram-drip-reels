const axios = require('axios');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const MEDIA_DIR = path.join(__dirname, '..', '..', 'media');

class MediaDownloader {
  constructor() {
    // メディア保存ディレクトリを作成
    const dirs = ['images', 'videos', 'thumbnails'];
    for (const dir of dirs) {
      const fullPath = path.join(MEDIA_DIR, dir);
      if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
      }
    }
  }

  /**
   * 画像をダウンロードしてリサイズ（9:16対応）
   */
  async downloadImage(url, fileName) {
    const filePath = path.join(MEDIA_DIR, 'images', fileName);

    try {
      const response = await axios.get(url, { responseType: 'arraybuffer' });
      const buffer = Buffer.from(response.data);

      // 9:16にリサイズ/クロップ（1080x1920）
      await sharp(buffer)
        .resize(1080, 1920, {
          fit: 'cover',
          position: 'centre',
        })
        .jpeg({ quality: 90 })
        .toFile(filePath);

      console.log(`📥 画像ダウンロード完了: ${fileName}`);
      return filePath;
    } catch (error) {
      console.error(`❌ 画像ダウンロード失敗: ${url} - ${error.message}`);
      return null;
    }
  }

  /**
   * 動画をダウンロード
   */
  async downloadVideo(url, fileName) {
    const filePath = path.join(MEDIA_DIR, 'videos', fileName);

    try {
      const response = await axios.get(url, { responseType: 'arraybuffer' });
      fs.writeFileSync(filePath, Buffer.from(response.data));

      console.log(`📥 動画ダウンロード完了: ${fileName}`);
      return filePath;
    } catch (error) {
      console.error(`❌ 動画ダウンロード失敗: ${url} - ${error.message}`);
      return null;
    }
  }

  /**
   * サムネイル生成
   */
  async createThumbnail(imagePath, fileName) {
    const thumbPath = path.join(MEDIA_DIR, 'thumbnails', fileName);

    try {
      await sharp(imagePath)
        .resize(320, 568, {
          fit: 'cover',
          position: 'centre',
        })
        .jpeg({ quality: 70 })
        .toFile(thumbPath);

      return thumbPath;
    } catch (error) {
      console.error(`❌ サムネイル生成失敗: ${error.message}`);
      return null;
    }
  }

  /**
   * メディアタイプに応じてダウンロード
   */
  async download(url, mediaType, id) {
    if (!url) return null;

    const ext = mediaType === 'VIDEO' ? '.mp4' : '.jpg';
    const fileName = `${id}${ext}`;

    if (mediaType === 'VIDEO') {
      return await this.downloadVideo(url, fileName);
    } else {
      const imgPath = await this.downloadImage(url, fileName);
      if (imgPath) {
        await this.createThumbnail(imgPath, `thumb_${id}.jpg`);
      }
      return imgPath;
    }
  }

  /**
   * ファイルが既にダウンロード済みかチェック
   */
  isDownloaded(id, mediaType) {
    const ext = mediaType === 'VIDEO' ? '.mp4' : '.jpg';
    const dir = mediaType === 'VIDEO' ? 'videos' : 'images';
    const filePath = path.join(MEDIA_DIR, dir, `${id}${ext}`);
    return fs.existsSync(filePath);
  }

  /**
   * サムネイルのパスを取得
   */
  getThumbnailPath(id) {
    return path.join(MEDIA_DIR, 'thumbnails', `thumb_${id}.jpg`);
  }
}

module.exports = MediaDownloader;
