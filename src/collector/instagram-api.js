const axios = require('axios');

const BASE_URL = 'https://graph.facebook.com/v22.0';

class InstagramAPI {
  constructor(accessToken, userId) {
    this.accessToken = accessToken;
    this.userId = userId;
  }

  /**
   * APIリクエスト共通メソッド
   */
  async request(endpoint, params = {}) {
    try {
      const response = await axios.get(`${BASE_URL}${endpoint}`, {
        params: {
          access_token: this.accessToken,
          ...params,
        },
      });
      return response.data;
    } catch (error) {
      const msg = error.response?.data?.error?.message || error.message;
      console.error(`❌ Instagram API エラー: ${msg}`);
      throw new Error(`Instagram API: ${msg}`);
    }
  }

  /**
   * POSTリクエスト共通メソッド
   */
  async postRequest(endpoint, data = {}) {
    try {
      const response = await axios.post(`${BASE_URL}${endpoint}`, {
        access_token: this.accessToken,
        ...data,
      });
      return response.data;
    } catch (error) {
      const msg = error.response?.data?.error?.message || error.message;
      console.error(`❌ Instagram API POSTエラー: ${msg}`);
      throw new Error(`Instagram API POST: ${msg}`);
    }
  }

  // ===== コンテンツ収集 =====

  /**
   * ハッシュタグIDを取得
   */
  async getHashtagId(hashtagName) {
    const data = await this.request('/ig_hashtag_search', {
      user_id: this.userId,
      q: hashtagName,
    });
    if (!data.data || data.data.length === 0) {
      throw new Error(`ハッシュタグ "${hashtagName}" が見つかりません`);
    }
    return data.data[0].id;
  }

  /**
   * ハッシュタグのトップメディアを取得
   */
  async getTopMedia(hashtagId, limit = 50) {
    const data = await this.request(`/${hashtagId}/top_media`, {
      user_id: this.userId,
      fields: 'id,caption,media_type,media_url,permalink,timestamp,children{media_url,media_type}',
      limit,
    });
    return data.data || [];
  }

  /**
   * ハッシュタグの最新メディアを取得
   */
  async getRecentMedia(hashtagId, limit = 50) {
    const data = await this.request(`/${hashtagId}/recent_media`, {
      user_id: this.userId,
      fields: 'id,caption,media_type,media_url,permalink,timestamp,children{media_url,media_type}',
      limit,
    });
    return data.data || [];
  }

  /**
   * メディアの詳細を取得
   */
  async getMediaDetails(mediaId) {
    const data = await this.request(`/${mediaId}`, {
      fields: 'id,caption,media_type,media_url,permalink,timestamp,username,thumbnail_url',
    });
    return data;
  }

  // ===== コンテンツ投稿 =====

  /**
   * リール用のメディアコンテナを作成
   */
  async createReelContainer(videoUrl, caption) {
    const data = await this.postRequest(`/${this.userId}/media`, {
      media_type: 'REELS',
      video_url: videoUrl,
      caption,
    });
    return data.id; // container ID
  }

  /**
   * Resumable Upload セッションを開始
   */
  async initResumableUpload(fileSize) {
    try {
      const response = await axios.post(
        `https://rupload.facebook.com/ig-api/${this.userId}/media`,
        null,
        {
          headers: {
            Authorization: `OAuth ${this.accessToken}`,
            'Content-Type': 'application/octet-stream',
            'X-Instagram-Rupload-Params': JSON.stringify({
              media_type: 'REELS',
              upload_id: Date.now().toString(),
            }),
            'X-Entity-Length': fileSize.toString(),
            'X-Entity-Name': `reel_${Date.now()}.mp4`,
            'Offset': '0',
          },
        }
      );
      return response.data;
    } catch (error) {
      const msg = error.response?.data?.error?.message || error.message;
      console.error(`❌ Resumable Upload 初期化エラー: ${msg}`);
      throw new Error(`Resumable Upload: ${msg}`);
    }
  }

  /**
   * メディアコンテナのステータスを確認
   */
  async checkContainerStatus(containerId) {
    const data = await this.request(`/${containerId}`, {
      fields: 'status_code,status',
    });
    return data;
  }

  /**
   * メディアを公開
   */
  async publishMedia(containerId) {
    const data = await this.postRequest(`/${this.userId}/media_publish`, {
      creation_id: containerId,
    });
    return data;
  }

  /**
   * コンテナ作成〜公開までのフロー
   * ステータスがFINISHEDになるまでポーリング
   */
  async publishReel(videoUrl, caption, maxRetries = 30, retryInterval = 10000) {
    console.log('📤 リールコンテナを作成中...');
    const containerId = await this.createReelContainer(videoUrl, caption);
    console.log(`📦 コンテナID: ${containerId}`);

    // ステータスポーリング
    for (let i = 0; i < maxRetries; i++) {
      await sleep(retryInterval);
      const status = await this.checkContainerStatus(containerId);
      console.log(`🔄 ステータス: ${status.status_code}`);

      if (status.status_code === 'FINISHED') {
        console.log('✅ コンテナ処理完了。公開中...');
        const result = await this.publishMedia(containerId);
        console.log(`🎉 リール公開完了！ ID: ${result.id}`);
        return result;
      }

      if (status.status_code === 'ERROR') {
        throw new Error(`コンテナ処理エラー: ${JSON.stringify(status)}`);
      }
    }
    throw new Error('コンテナ処理がタイムアウトしました');
  }

  /**
   * アカウント情報を取得（接続テスト用）
   */
  async getAccountInfo() {
    const data = await this.request(`/${this.userId}`, {
      fields: 'id,username,name,profile_picture_url,followers_count,media_count',
    });
    return data;
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = InstagramAPI;
