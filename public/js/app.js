// ===== State =====
let selectedMediaIds = new Set();
let currentPage = 'dashboard';

// ===== Init =====
document.addEventListener('DOMContentLoaded', () => {
  setupNavigation();
  loadDashboard();
});

// ===== Navigation =====
function setupNavigation() {
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page));
  });
}

function navigateTo(page) {
  currentPage = page;
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === page);
  });
  document.querySelectorAll('.page').forEach(s => {
    s.classList.toggle('active', s.id === `page-${page}`);
  });
  switch (page) {
    case 'dashboard': loadDashboard(); break;
    case 'collected': loadCollected(); break;
    case 'reels': loadReels(); break;
    case 'published': loadPublished(); break;
    case 'settings': loadSettings(); break;
  }
}

// ===== API Helper =====
async function api(endpoint, options = {}) {
  try {
    const config = {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
    };
    if (options.body) config.body = JSON.stringify(options.body);
    const res = await fetch(`/api${endpoint}`, config);
    return await res.json();
  } catch (error) {
    console.error('API Error:', error);
    showToast('API通信エラー', 'error');
    return null;
  }
}

// ===== Dashboard =====
async function loadDashboard() {
  const stats = await api('/stats');
  if (!stats) return;

  document.getElementById('stat-total-value').textContent = stats.media?.total || 0;
  document.getElementById('stat-pending-value').textContent = stats.media?.pending || 0;
  document.getElementById('stat-approved-value').textContent = stats.media?.approved || 0;
  document.getElementById('stat-published-value').textContent = stats.published || 0;

  const badge = document.getElementById('pending-badge');
  const pc = stats.media?.pending || 0;
  badge.textContent = pc;
  badge.style.display = pc > 0 ? 'inline' : 'none';

  const collected = await api('/collected?limit=8');
  if (collected?.data) renderRecentMedia(collected.data);
  renderSchedulerStatus(stats.scheduler);
  testConnection();
}

function renderRecentMedia(media) {
  const grid = document.getElementById('recent-media-grid');
  if (media.length === 0) {
    grid.innerHTML = '<div class="empty-state">まだコンテンツがありません。<br>「今すぐ収集」または「完全自動実行」をクリック！</div>';
    return;
  }
  grid.innerHTML = '<div class="media-grid" style="width:100%">' + media.map(m => mediaCardHtml(m, false)).join('') + '</div>';
}

function renderSchedulerStatus(scheduler) {
  const container = document.getElementById('scheduler-status');
  if (!scheduler || Object.keys(scheduler).length === 0) {
    container.innerHTML = '<div class="empty-state">スケジューラ未起動<br><small>APIトークン設定後に有効になります</small></div>';
    return;
  }
  const labels = { collect: '📥 収集＋動画生成', publish: '📤 自動投稿' };
  container.innerHTML = Object.entries(scheduler).map(([name, info]) => {
    const badge = info.running
      ? '<span class="scheduler-badge active">稼働中</span>'
      : '<span class="scheduler-badge inactive">停止</span>';
    return `<div class="scheduler-item"><span class="scheduler-name">${labels[name] || name}</span>${badge}</div>`;
  }).join('');
}

async function testConnection() {
  const el = document.getElementById('connection-status');
  const result = await api('/test-connection');
  const dot = el.querySelector('.status-dot');
  const text = el.querySelector('.status-text');
  if (result?.success) {
    dot.className = 'status-dot online';
    text.textContent = `@${result.account?.username || '接続済み'}`;
  } else {
    dot.className = 'status-dot offline';
    text.textContent = '未接続';
  }
}

// ===== Collected =====
async function loadCollected() {
  const status = document.getElementById('filter-status').value;
  const endpoint = status ? `/collected?status=${status}&limit=100` : '/collected?limit=100';
  const result = await api(endpoint);
  if (!result?.data) return;

  const grid = document.getElementById('collected-grid');
  if (result.data.length === 0) {
    grid.innerHTML = '<div class="empty-state">コンテンツがありません</div>';
    return;
  }
  selectedMediaIds.clear();
  grid.innerHTML = result.data.map(m => mediaCardHtml(m, true)).join('');
}

function mediaCardHtml(media, showActions = true) {
  const badges = {
    pending: '<span class="media-card-badge badge-pending">承認待ち</span>',
    approved: '<span class="media-card-badge badge-approved">承認済み</span>',
    rejected: '<span class="media-card-badge badge-rejected">却下</span>',
    used: '<span class="media-card-badge badge-used">使用済み</span>',
  };
  const thumbUrl = media.local_path
    ? `/media/thumbnails/thumb_${media.id}.jpg`
    : (media.thumbnail_url || media.media_url || '');

  const actions = showActions && media.status === 'pending' ? `
    <div class="media-card-actions">
      <button class="btn btn-sm btn-success" onclick="approveMedia('${media.id}')">✅ 承認</button>
      <button class="btn btn-sm btn-danger" onclick="rejectMedia('${media.id}')">❌ 却下</button>
    </div>` : '';

  const selectBox = showActions ? `<div class="media-card-select" id="select-${media.id}" onclick="toggleSelect('${media.id}')"></div>` : '';

  return `
    <div class="media-card" id="card-${media.id}">
      ${selectBox}${badges[media.status] || ''}
      <img class="media-card-image" src="${thumbUrl}" alt="Drip" onerror="this.style.display='none'" loading="lazy">
      <div class="media-card-overlay">
        <div class="media-card-info">
          ${media.username ? `<div class="media-card-username">@${media.username}</div>` : ''}
          <div class="media-card-hashtag">#${media.hashtag || 'drip'}</div>
        </div>
        ${actions}
      </div>
    </div>`;
}

function toggleSelect(id) {
  const el = document.getElementById(`select-${id}`);
  const card = document.getElementById(`card-${id}`);
  if (selectedMediaIds.has(id)) {
    selectedMediaIds.delete(id);
    el.classList.remove('checked');
    card.classList.remove('selected');
  } else {
    selectedMediaIds.add(id);
    el.classList.add('checked');
    card.classList.add('selected');
  }
}

async function approveMedia(id) {
  const r = await api(`/collected/${id}/approve`, { method: 'POST' });
  if (r?.success) { showToast('承認しました', 'success'); loadCollected(); loadDashboard(); }
}

async function rejectMedia(id) {
  const r = await api(`/collected/${id}/reject`, { method: 'POST' });
  if (r?.success) { showToast('却下しました', 'info'); loadCollected(); loadDashboard(); }
}

async function bulkApprove() {
  if (selectedMediaIds.size === 0) { showToast('メディアを選択してください', 'info'); return; }
  const r = await api('/collected/approve-all', { method: 'POST', body: { ids: [...selectedMediaIds] } });
  if (r?.success) { showToast(`${r.count}件を承認`, 'success'); selectedMediaIds.clear(); loadCollected(); loadDashboard(); }
}

async function bulkReject() {
  if (selectedMediaIds.size === 0) { showToast('メディアを選択してください', 'info'); return; }
  const r = await api('/collected/reject-all', { method: 'POST', body: { ids: [...selectedMediaIds] } });
  if (r?.success) { showToast(`${r.count}件を却下`, 'info'); selectedMediaIds.clear(); loadCollected(); loadDashboard(); }
}

// ===== Collect =====
async function runCollect() {
  const btn = document.getElementById('btn-collect-now');
  btn.disabled = true; btn.innerHTML = '<span>⏳</span> 収集中...';
  const r = await api('/collect/run', { method: 'POST' });
  if (r?.success) showToast('コンテンツ収集を開始しました', 'success');
  setTimeout(() => { btn.disabled = false; btn.innerHTML = '<span>🔍</span> 今すぐ収集'; loadDashboard(); }, 5000);
}

// ===== Full Pipeline =====
async function runFullPipeline() {
  const btn = document.getElementById('btn-pipeline');
  btn.disabled = true; btn.innerHTML = '<span>⏳</span> 実行中...';
  const r = await api('/pipeline/run', { method: 'POST' });
  if (r?.success) showToast('完全自動パイプラインを開始しました！', 'success');
  setTimeout(() => { btn.disabled = false; btn.innerHTML = '<span>🔄</span> 完全自動実行'; loadDashboard(); }, 10000);
}

// ===== Reels =====
async function loadReels() {
  const result = await api('/reels');
  if (!result?.data) return;

  const list = document.getElementById('reels-list');
  if (result.data.length === 0) {
    list.innerHTML = '<div class="empty-state">まだリールがありません。<br>承認済みコンテンツからリールを生成してください。</div>';
    return;
  }

  const statusLabels = { ready: '準備完了', publishing: '投稿中', published: '投稿済み', failed: '失敗' };
  list.innerHTML = result.data.map(reel => {
    const ids = reel.media_ids ? JSON.parse(reel.media_ids) : [];
    const publishBtn = reel.status === 'ready'
      ? `<button class="btn btn-sm btn-primary" onclick="publishReel('${reel.id}')">📤 投稿</button>`
      : '';
    return `
      <div class="reel-item">
        <div class="reel-info">
          <div class="reel-title">${reel.title || 'Untitled'}</div>
          <div class="reel-meta">
            <span>📸 ${ids.length}枚</span>
            <span>📅 ${formatDate(reel.created_at)}</span>
            ${reel.file_path ? '<span>🎬 動画あり</span>' : '<span>⚠️ 動画なし</span>'}
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="reel-status status-${reel.status}">${statusLabels[reel.status] || reel.status}</span>
          ${publishBtn}
        </div>
      </div>`;
  }).join('');
}

async function generateReel() {
  showToast('リール生成中...', 'info');
  const r = await api('/reels/generate', { method: 'POST' });
  if (r?.success) { showToast(`リール生成完了！(${r.reel.mediaCount}枚)`, 'success'); loadReels(); }
  else showToast(r?.error || '生成失敗', 'error');
}

async function autoGenerateReel() {
  showToast('自動リール生成中...', 'info');
  const r = await api('/reels/auto-generate', { method: 'POST' });
  if (r?.success) { showToast(`リール生成完了！(${r.reel.mediaCount}枚)`, 'success'); loadReels(); }
  else showToast(r?.error || '生成失敗', 'error');
}

async function publishReel(id) {
  if (!confirm('このリールをInstagramに投稿しますか？')) return;
  showToast('投稿中...', 'info');
  const r = await api(`/reels/${id}/publish`, { method: 'POST' });
  if (r?.success) { showToast('リール投稿完了！', 'success'); loadReels(); loadDashboard(); }
  else showToast(r?.error || '投稿失敗', 'error');
}

// ===== Published =====
async function loadPublished() {
  const result = await api('/published');
  if (!result?.data) return;
  const list = document.getElementById('published-list');
  if (result.data.length === 0) { list.innerHTML = '<div class="empty-state">まだ投稿がありません</div>'; return; }
  list.innerHTML = result.data.map(p => `
    <div class="published-item">
      <div class="published-info">
        <div class="published-title">${(p.caption || 'Reel').substring(0, 60)}</div>
        <div class="published-meta">
          <span>📅 ${formatDate(p.published_at)}</span>
          ${p.permalink ? `<a href="${p.permalink}" target="_blank" style="color:var(--accent-secondary)">🔗 Instagram</a>` : ''}
        </div>
      </div>
    </div>`).join('');
}

// ===== Settings =====
async function loadSettings() {
  const result = await api('/settings');
  if (!result?.data) return;
  const s = result.data;
  document.getElementById('setting-hashtags').value = s.hashtags || '';
  document.getElementById('setting-collect-cron').value = s.collect_cron || '';
  document.getElementById('setting-max-collect').value = s.max_collect_per_run || '';
  document.getElementById('setting-images-per-reel').value = s.images_per_reel || '';
  document.getElementById('setting-seconds-per-image').value = s.seconds_per_image || '';
  document.getElementById('setting-publish-cron').value = s.publish_cron || '';
  document.getElementById('setting-auto-publish').checked = s.auto_publish === 'true';
  document.getElementById('setting-caption').value = s.caption_template || '';
}

async function saveSettings() {
  const settings = {
    hashtags: document.getElementById('setting-hashtags').value,
    collect_cron: document.getElementById('setting-collect-cron').value,
    max_collect_per_run: document.getElementById('setting-max-collect').value,
    images_per_reel: document.getElementById('setting-images-per-reel').value,
    seconds_per_image: document.getElementById('setting-seconds-per-image').value,
    publish_cron: document.getElementById('setting-publish-cron').value,
    auto_publish: document.getElementById('setting-auto-publish').checked ? 'true' : 'false',
    caption_template: document.getElementById('setting-caption').value,
  };
  const r = await api('/settings', { method: 'PUT', body: settings });
  if (r?.success) showToast('設定を保存しました', 'success');
}

// ===== Toast =====
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
