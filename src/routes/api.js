const express = require('express');
const db = require('../database/db');

function createApiRouter(collectorService, generatorService, publisherService, cronManager) {
  const router = express.Router();

  // ===== 接続テスト =====
  router.get('/test-connection', async (req, res) => {
    try {
      const result = await collectorService.testConnection();
      res.json(result);
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // ===== 完全自動パイプライン =====
  router.post('/pipeline/run', async (req, res) => {
    res.json({ success: true, message: '完全自動パイプラインを開始しました' });
    try {
      // Step 1: 収集
      console.log('\n🚀 === 完全自動パイプライン開始 ===');
      console.log('--- Step 1: コンテンツ収集 ---');
      await collectorService.collectAll();

      // Step 2: 自動リール生成
      console.log('--- Step 2: リール生成 ---');
      const reel = await generatorService.autoGenerateReel();

      // Step 3: 自動投稿（有効なら）
      if (reel && db.getSetting('auto_publish') === 'true') {
        console.log('--- Step 3: リール投稿 ---');
        await publisherService.publishReel(reel.id);
      }
      console.log('=== パイプライン完了 ===\n');
    } catch (error) {
      console.error('❌ パイプラインエラー:', error.message);
    }
  });

  // ===== 収集メディア =====
  router.get('/collected', (req, res) => {
    try {
      const limit = parseInt(req.query.limit) || 100;
      const offset = parseInt(req.query.offset) || 0;
      const status = req.query.status;

      let media;
      if (status) {
        media = db.getMediaByStatus(status, limit);
      } else {
        media = db.getAllMedia(limit, offset);
      }
      const count = db.getMediaCount();
      res.json({ data: media, count });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/collected/:id/approve', (req, res) => {
    try {
      db.updateMediaStatus(req.params.id, 'approved');
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/collected/:id/reject', (req, res) => {
    try {
      db.updateMediaStatus(req.params.id, 'rejected');
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/collected/approve-all', (req, res) => {
    try {
      const { ids } = req.body;
      if (!ids || !Array.isArray(ids)) {
        return res.status(400).json({ error: 'IDの配列が必要です' });
      }
      for (const id of ids) db.updateMediaStatus(id, 'approved');
      res.json({ success: true, count: ids.length });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/collected/reject-all', (req, res) => {
    try {
      const { ids } = req.body;
      if (!ids || !Array.isArray(ids)) {
        return res.status(400).json({ error: 'IDの配列が必要です' });
      }
      for (const id of ids) db.updateMediaStatus(id, 'rejected');
      res.json({ success: true, count: ids.length });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ===== 手動収集 =====
  router.post('/collect/run', async (req, res) => {
    res.json({ success: true, message: '収集を開始しました' });
    collectorService.collectAll().catch(err =>
      console.error('収集エラー:', err.message)
    );
  });

  // ===== リール =====
  router.get('/reels', (req, res) => {
    try {
      const limit = parseInt(req.query.limit) || 50;
      const offset = parseInt(req.query.offset) || 0;
      const reels = db.getAllReels(limit, offset);
      res.json({ data: reels });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/reels/generate', async (req, res) => {
    try {
      const result = await generatorService.generateReel();
      if (!result) {
        return res.status(400).json({ error: '承認済みの画像が不足しています（最低2枚必要）' });
      }
      res.json({ success: true, reel: result });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/reels/auto-generate', async (req, res) => {
    try {
      const result = await generatorService.autoGenerateReel();
      if (!result) {
        return res.status(400).json({ error: '画像が不足しています' });
      }
      res.json({ success: true, reel: result });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post('/reels/:id/publish', async (req, res) => {
    try {
      const result = await publisherService.publishReel(req.params.id);
      res.json({ success: true, result });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ===== 投稿履歴 =====
  router.get('/published', (req, res) => {
    try {
      const limit = parseInt(req.query.limit) || 50;
      const offset = parseInt(req.query.offset) || 0;
      const posts = db.getPublishedPosts(limit, offset);
      res.json({ data: posts });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ===== 統計 =====
  router.get('/stats', (req, res) => {
    try {
      const mediaCount = db.getMediaCount();
      const publishedCount = db.getPublishedCount();
      const reels = db.getAllReels(1000, 0);
      const cronStatus = cronManager.getStatus();

      res.json({
        media: mediaCount,
        published: publishedCount.count,
        reels: {
          total: reels.length,
          ready: reels.filter(r => r.status === 'ready').length,
          published: reels.filter(r => r.status === 'published').length,
          failed: reels.filter(r => r.status === 'failed').length,
        },
        scheduler: cronStatus,
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ===== 設定 =====
  router.get('/settings', (req, res) => {
    try {
      const settings = db.getAllSettings();
      res.json({ data: settings });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  router.put('/settings', (req, res) => {
    try {
      const settings = req.body;
      for (const [key, value] of Object.entries(settings)) {
        db.setSetting(key, value);
      }
      cronManager.reload();
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  return router;
}

module.exports = createApiRouter;
