const express = require('express');
const cors = require('cors');
const path = require('path');

function createServer(apiRouter) {
  const app = express();

  // ミドルウェア
  app.use(cors());
  app.use(express.json());

  // 静的ファイル（ダッシュボード）
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // メディアファイル配信（サムネイル表示用）
  app.use('/media', express.static(path.join(__dirname, '..', 'media')));

  // APIルート
  app.use('/api', apiRouter);

  // SPA fallback
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });

  return app;
}

module.exports = createServer;
