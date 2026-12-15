const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

const REELS_DIR = path.join(__dirname, '..', '..', 'reels');
const MEDIA_DIR = path.join(__dirname, '..', '..', 'media');
const TEMP_DIR = path.join(__dirname, '..', '..', 'temp');

class VideoCreator {
  constructor() {
    for (const dir of [REELS_DIR, TEMP_DIR]) {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
  }

  /**
   * 複数画像からリール動画を生成
   * @param {Array} imagePaths - 画像ファイルパスの配列
   * @param {object} options - 設定
   * @returns {string} 生成された動画ファイルパス
   */
  async createReel(imagePaths, options = {}) {
    const {
      secondsPerImage = 3,
      outputName = `reel_${Date.now()}`,
      width = 1080,
      height = 1920,
      bgmPath = null,
      creditText = '',
    } = options;

    if (!imagePaths || imagePaths.length === 0) {
      throw new Error('画像が指定されていません');
    }

    console.log(`🎬 リール動画生成開始 (${imagePaths.length}枚)`);

    // 1. 画像を統一フォーマットに変換
    const preparedImages = await this._prepareImages(imagePaths, width, height);

    // 2. 連番画像としてコピー（FFmpeg用）
    const seqDir = path.join(TEMP_DIR, `seq_${Date.now()}`);
    fs.mkdirSync(seqDir, { recursive: true });

    // 各画像をsecondPerImage秒分のフレームとして複製（1fps設定時は1枚=1秒）
    let frameIndex = 0;
    for (let i = 0; i < preparedImages.length; i++) {
      for (let f = 0; f < secondsPerImage; f++) {
        const destPath = path.join(seqDir, `frame_${String(frameIndex).padStart(5, '0')}.jpg`);
        fs.copyFileSync(preparedImages[i], destPath);
        frameIndex++;
      }
    }

    const outputPath = path.join(REELS_DIR, `${outputName}.mp4`);
    const totalDuration = imagePaths.length * secondsPerImage;

    // 3. FFmpegで動画生成
    await this._renderVideo(seqDir, outputPath, {
      width,
      height,
      fps: 1,
      totalDuration,
      bgmPath,
      creditText,
    });

    // クリーンアップ
    this._cleanupDir(seqDir);
    for (const img of preparedImages) {
      if (img.includes('_prepared_')) {
        try { fs.unlinkSync(img); } catch (e) { /* ignore */ }
      }
    }

    console.log(`✅ リール動画生成完了: ${outputPath}`);
    return outputPath;
  }

  /**
   * 画像をリール用にリサイズ・統一
   */
  async _prepareImages(imagePaths, width, height) {
    const prepared = [];
    for (let i = 0; i < imagePaths.length; i++) {
      const imgPath = imagePaths[i];
      if (!fs.existsSync(imgPath)) {
        console.warn(`⚠️ 画像が見つかりません: ${imgPath}`);
        continue;
      }

      const outPath = path.join(TEMP_DIR, `_prepared_${i}_${Date.now()}.jpg`);
      try {
        await sharp(imgPath)
          .resize(width, height, { fit: 'cover', position: 'centre' })
          .jpeg({ quality: 92 })
          .toFile(outPath);
        prepared.push(outPath);
      } catch (err) {
        console.warn(`⚠️ 画像処理失敗 (${imgPath}): ${err.message}`);
      }
    }
    return prepared;
  }

  /**
   * FFmpegで動画をレンダリング
   */
  _renderVideo(seqDir, outputPath, options) {
    const { width, height, fps, totalDuration, bgmPath, creditText } = options;

    return new Promise((resolve, reject) => {
      const inputPattern = path.join(seqDir, 'frame_%05d.jpg');

      let command = ffmpeg()
        .input(inputPattern)
        .inputOptions([`-framerate ${fps}`]);

      // BGMがあれば追加
      if (bgmPath && fs.existsSync(bgmPath)) {
        command = command.input(bgmPath);
      }

      // フィルタ: ズーム効果 + クレジットテキスト
      const filters = [];

      // Ken Burns風の微妙なズーム効果
      filters.push(`zoompan=z='min(zoom+0.0008,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${fps * 3}:s=${width}x${height}:fps=${fps}`);

      // クレジットテキスト（動画下部に表示）
      if (creditText) {
        const safeText = creditText.replace(/'/g, "\\'").replace(/\n/g, ' | ');
        filters.push(`drawtext=text='${safeText}':fontsize=24:fontcolor=white:borderw=2:bordercolor=black:x=(w-text_w)/2:y=h-60`);
      }

      const filterStr = filters.join(',');

      command
        .complexFilter(filterStr)
        .outputOptions([
          '-c:v libx264',
          '-preset medium',
          '-crf 23',
          '-pix_fmt yuv420p',
          '-movflags +faststart',
          `-t ${totalDuration}`,
        ]);

      // BGMがある場合のオーディオ設定
      if (bgmPath && fs.existsSync(bgmPath)) {
        command.outputOptions([
          '-c:a aac',
          '-b:a 128k',
          '-shortest',
        ]);
      }

      command
        .output(outputPath)
        .on('start', (cmd) => {
          console.log(`🔧 FFmpeg実行: ${cmd.substring(0, 120)}...`);
        })
        .on('progress', (progress) => {
          if (progress.percent) {
            process.stdout.write(`\r⏳ 進捗: ${Math.round(progress.percent)}%`);
          }
        })
        .on('end', () => {
          console.log('\n✅ FFmpegレンダリング完了');
          resolve(outputPath);
        })
        .on('error', (err) => {
          console.error(`\n❌ FFmpegエラー: ${err.message}`);
          reject(err);
        })
        .run();
    });
  }

  /**
   * ディレクトリを削除
   */
  _cleanupDir(dirPath) {
    try {
      if (fs.existsSync(dirPath)) {
        fs.rmSync(dirPath, { recursive: true, force: true });
      }
    } catch (e) { /* ignore */ }
  }

  /**
   * 利用可能なBGMファイルを取得
   */
  getAvailableBgm() {
    const bgmDir = path.join(__dirname, '..', '..', 'bgm');
    if (!fs.existsSync(bgmDir)) {
      fs.mkdirSync(bgmDir, { recursive: true });
      return [];
    }
    return fs.readdirSync(bgmDir)
      .filter(f => /\.(mp3|wav|aac|m4a)$/i.test(f))
      .map(f => ({
        name: f,
        path: path.join(bgmDir, f),
      }));
  }
}

module.exports = VideoCreator;
