require('dotenv').config();

const db = require('./database/db');
const createServer = require('./server');
const createApiRouter = require('./routes/api');
const CollectorService = require('./collector/collector-service');
const GeneratorService = require('./reel-generator/generator-service');
const PublisherService = require('./publisher/publisher-service');
const CronManager = require('./scheduler/cron-manager');

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║   Instagram Drip Fashion 自動投稿ツール      ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log('');

  // データベース初期化
  db.initializeDatabase();

  // 環境変数チェック
  const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const userId = process.env.INSTAGRAM_USER_ID;

  if (!accessToken || accessToken === 'your_access_token_here') {
    console.log('⚠️  Instagram APIのアクセストークンが未設定です');
    console.log('   .env ファイルに INSTAGRAM_ACCESS_TOKEN を設定してください');
    console.log('   ダッシュボードは起動しますが、収集・投稿機能は無効です');
    console.log('');
  }

  // サービス初期化
  const collectorService = new CollectorService(accessToken || '', userId || '');
  const generatorService = new GeneratorService();
  const publisherService = new PublisherService(accessToken || '', userId || '');

  // スケジューラ初期化
  const cronManager = new CronManager(collectorService, generatorService, publisherService);

  // APIルート作成
  const apiRouter = createApiRouter(collectorService, generatorService, publisherService, cronManager);

  // サーバー作成
  const app = createServer(apiRouter);

  // スケジューラ開始
  if (accessToken && accessToken !== 'your_access_token_here') {
    cronManager.start();
  }

  // サーバー起動
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`🌐 ダッシュボード: http://localhost:${PORT}`);
    console.log(`📡 API: http://localhost:${PORT}/api`);
    console.log('');
    console.log('Ctrl+C で終了');
  });

  // グレースフルシャットダウン
  process.on('SIGINT', () => {
    console.log('\n🛑 シャットダウン中...');
    cronManager.stop();
    db.closeDb();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    cronManager.stop();
    db.closeDb();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('💥 起動エラー:', err);
  process.exit(1);
});
