const cron = require('node-cron');
const db = require('../database/db');

class CronManager {
  constructor(collectorService, generatorService, publisherService) {
    this.collector = collectorService;
    this.generator = generatorService;
    this.publisher = publisherService;
    this.jobs = {};
  }

  /**
   * すべてのスケジュールジョブを開始
   */
  start() {
    this._startCollectJob();
    this._startPublishJob();
    console.log('⏰ スケジューラを開始しました');
  }

  stop() {
    for (const [name, job] of Object.entries(this.jobs)) {
      job.stop();
      console.log(`⏹️ ジョブ停止: ${name}`);
    }
    this.jobs = {};
  }

  /**
   * 収集ジョブ: 収集 → 自動リール生成まで一貫実行
   */
  _startCollectJob() {
    const schedule = db.getSetting('collect_cron') || '0 */6 * * *';
    if (!cron.validate(schedule)) {
      console.error(`❌ 無効なcron式（収集）: ${schedule}`);
      return;
    }

    this.jobs.collect = cron.schedule(schedule, async () => {
      console.log(`\n${'='.repeat(50)}`);
      console.log(`📅 [${new Date().toLocaleString('ja-JP')}] 自動パイプライン開始`);
      try {
        // Step 1: コンテンツ収集
        console.log('\n--- Step 1: コンテンツ収集 ---');
        await this.collector.collectAll();

        // Step 2: 自動リール生成
        console.log('\n--- Step 2: リール自動生成 ---');
        const reel = await this.generator.autoGenerateReel();
        if (reel) {
          console.log(`🎬 リール生成成功: ${reel.videoPath}`);
        } else {
          console.log('⚠️ リール生成スキップ（画像不足）');
        }
      } catch (error) {
        console.error(`❌ パイプラインエラー: ${error.message}`);
      }
      console.log(`${'='.repeat(50)}\n`);
    });

    console.log(`📅 収集+生成ジョブ設定: ${schedule}`);
  }

  /**
   * 投稿ジョブ: readyリールを自動投稿
   */
  _startPublishJob() {
    const schedule = db.getSetting('publish_cron') || '0 10,18 * * *';
    if (!cron.validate(schedule)) {
      console.error(`❌ 無効なcron式（投稿）: ${schedule}`);
      return;
    }

    this.jobs.publish = cron.schedule(schedule, async () => {
      console.log(`\n${'='.repeat(50)}`);
      console.log(`📅 [${new Date().toLocaleString('ja-JP')}] 自動投稿チェック`);
      try {
        const result = await this.publisher.autoPublish();
        if (result) {
          console.log(`🎉 自動投稿成功！`);
        }
      } catch (error) {
        console.error(`❌ 自動投稿エラー: ${error.message}`);
      }
      console.log(`${'='.repeat(50)}\n`);
    });

    console.log(`📅 投稿ジョブ設定: ${schedule}`);
  }

  reload() {
    console.log('🔄 スケジュールを再読み込み中...');
    this.stop();
    this.start();
  }

  getStatus() {
    const status = {};
    for (const [name, job] of Object.entries(this.jobs)) {
      status[name] = { running: true };
    }
    return status;
  }
}

module.exports = CronManager;
