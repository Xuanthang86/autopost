import { validateScheduleTime } from '../utils.js';

const GRAPH_API = 'https://graph.facebook.com/v26.0/';

/**
 * Translates common Meta Graph API error messages/codes into clear Vietnamese guidance.
 */
function friendlyMetaError(err) {
  const code = err?.code;
  const msg = String(err?.message || 'Lỗi kết nối Facebook.');
  if (code === 190 || /expired|invalid oauth|session has expired/i.test(msg)) {
    return 'Access Token đã hết hạn hoặc không hợp lệ. Vui lòng tạo lại mã mới trên Meta rồi kết nối lại.';
  }
  if (code === 200 || code === 10 || /permissions error|pages_manage_posts|pages_show_list/i.test(msg)) {
    return 'Token chưa đủ quyền. Vui lòng cấp quyền pages_show_list và pages_manage_posts cho token.';
  }
  if (code === 100 && /scheduled_publish_time/i.test(msg)) {
    return 'Thời gian hẹn đăng không hợp lệ. Facebook yêu cầu từ 10 phút đến 29 ngày tới.';
  }
  return msg;
}

/**
 * Calls Meta Graph API via GET using Authorization: Bearer header
 * so tokens never appear in URL query strings or proxy logs.
 */
async function graphGet(path, token) {
  const cleanToken = String(token || '').trim();
  const r = await fetch(GRAPH_API + path, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/json',
    },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    throw new Error(friendlyMetaError(j.error || { message: `HTTP ${r.status}` }));
  }
  return j;
}

/**
 * Calls Meta Graph API via POST using FormData body (supports image uploads cleanly).
 */
async function graphPost(path, data, token) {
  const body = new FormData();
  Object.entries({ ...data, access_token: String(token || '').trim() }).forEach(([k, v]) => {
    body.append(k, v);
  });
  const r = await fetch(GRAPH_API + path, { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    throw new Error(friendlyMetaError(j.error || { message: `HTTP ${r.status}` }));
  }
  return j;
}

/**
 * Connects using either a Page ID + Page token OR a User / System User token
 * (automatically listing manageable Fanpages).
 */
export async function connectByToken({ token, pageId = '' }) {
  const cleanToken = String(token || '').trim();
  const cleanPid = String(pageId || '').trim();
  if (!cleanToken) throw new Error('Vui lòng dán Access Token trước khi kiểm tra.');

  const nowIso = new Date().toISOString();

  if (cleanPid) {
    const info = await graphGet(
      `${encodeURIComponent(cleanPid)}?fields=id,name,picture{url},tasks`,
      cleanToken
    );
    return [
      {
        id: String(info.id || cleanPid),
        name: info.name || cleanPid,
        picture: info.picture?.data?.url || '',
        access_token: cleanToken,
        permissions: Array.isArray(info.tasks) ? info.tasks : ['MANAGE_POSTS'],
        tokenStatus: 'Hợp lệ (phiên hiện tại)',
        connectedAt: nowIso,
        source: 'token',
        selected: true,
      },
    ];
  }

  // Try user token -> /me/accounts
  try {
    const res = await graphGet('me/accounts?fields=id,name,access_token,picture{url},tasks&limit=100', cleanToken);
    if (Array.isArray(res.data) && res.data.length > 0) {
      return res.data.map((p, idx) => ({
        id: String(p.id),
        name: p.name || String(p.id),
        picture: p.picture?.data?.url || '',
        access_token: p.access_token || cleanToken,
        permissions: Array.isArray(p.tasks) ? p.tasks : ['CREATE_CONTENT'],
        tokenStatus: 'Hợp lệ (phiên hiện tại)',
        connectedAt: nowIso,
        source: 'token',
        selected: idx === 0,
      }));
    }
  } catch (err) {
    // Fall back to checking if token is directly a Page token
    const msg = String(err?.message || '');
    if (/hết hạn|không hợp lệ/i.test(msg)) throw err;
  }

  const me = await graphGet('me?fields=id,name,category,picture{url}', cleanToken);
  if (me.id && me.category) {
    return [
      {
        id: String(me.id),
        name: me.name || String(me.id),
        picture: me.picture?.data?.url || '',
        access_token: cleanToken,
        permissions: ['CREATE_CONTENT'],
        tokenStatus: 'Hợp lệ (Page token)',
        connectedAt: nowIso,
        source: 'token',
        selected: true,
      },
    ];
  }

  throw new Error('Không tìm thấy Fanpage nào. Hãy cấp quyền pages_show_list và pages_manage_posts cho token.');
}

/**
 * Verifies an existing connected page token without exposing the token string.
 */
export async function verifyPageConnection(page) {
  const info = await graphGet(
    `${encodeURIComponent(page.id)}?fields=id,name,picture{url},tasks`,
    page.access_token
  );
  return {
    name: info.name || page.name,
    picture: info.picture?.data?.url || page.picture || '',
    permissions: Array.isArray(info.tasks) ? info.tasks : page.permissions || [],
    tokenStatus: 'Hoạt động tốt',
    verifiedAt: new Date().toISOString(),
  };
}

/**
 * Loads the Facebook JS SDK when a Meta App ID is configured.
 */
export function loadFacebookSDK(appId) {
  const cleanId = String(appId || '').trim();
  if (!cleanId || !/^\d+$/.test(cleanId)) return;
  if (window.FB) {
    window.FB.init({ appId: cleanId, version: 'v26.0' });
    return;
  }
  window.fbAsyncInit = () => window.FB.init({ appId: cleanId, version: 'v26.0' });
  if (document.getElementById('fb-sdk')) return;
  const s = document.createElement('script');
  s.id = 'fb-sdk';
  s.async = true;
  s.defer = true;
  s.src = 'https://connect.facebook.net/vi_VN/sdk.js';
  document.body.appendChild(s);
}

/**
 * Performs 1-click Facebook Login and returns connected Fanpages.
 */
export function loginWithFacebook({ appId, configId }) {
  return new Promise((resolve, reject) => {
    if (window.location.protocol !== 'https:') {
      return reject(new Error('Cần mở website bằng đường dẫn HTTPS để đăng nhập bằng Facebook.'));
    }
    if (!appId || !/^\d+$/.test(appId)) {
      return reject(
        new Error('Chưa cấu hình ID ứng dụng Meta trong config.js. Bạn có thể dùng mục Kết nối bằng Access Token.')
      );
    }
    if (!window.FB) {
      return reject(new Error('Đang tải Facebook SDK hoặc trình duyệt đang chặn. Vui lòng thử lại sau vài giây.'));
    }
    const opts = configId
      ? { config_id: configId }
      : { scope: 'pages_show_list,pages_manage_posts' };

    window.FB.login((res) => {
      if (!res?.authResponse) {
        return reject(new Error('Bạn chưa hoàn tất đăng nhập Facebook.'));
      }
      window.FB.api('/me/accounts', { fields: 'id,name,access_token,picture{url},tasks', limit: 100 }, (acc) => {
        if (!acc || acc.error) {
          return reject(new Error(friendlyMetaError(acc?.error || { message: 'Không lấy được danh sách Fanpage.' })));
        }
        if (!Array.isArray(acc.data) || !acc.data.length) {
          return reject(new Error('Không thấy Fanpage nào. Hãy đăng nhập lại và cấp quyền cho trang bạn quản lý.'));
        }
        const nowIso = new Date().toISOString();
        resolve(
          acc.data.map((p, idx) => ({
            id: String(p.id),
            name: p.name || String(p.id),
            picture: p.picture?.data?.url || '',
            access_token: p.access_token,
            permissions: Array.isArray(p.tasks) ? p.tasks : ['CREATE_CONTENT'],
            tokenStatus: 'Hợp lệ (Facebook Login)',
            connectedAt: nowIso,
            source: 'login',
            selected: idx === 0,
          }))
        );
      });
    }, opts);
  });
}

/**
 * Publishes immediately or schedules natively on Meta servers (runs even when website is closed).
 */
export async function publishPostToPage({ post, page, files }) {
  if (!post.text.trim() && !files.length) {
    throw new Error('Bài viết chưa có nội dung hoặc hình ảnh.');
  }
  if (!post.now) {
    const check = validateScheduleTime(post.time);
    if (!check.valid) throw new Error(check.reason);
  }

  const data = { message: post.text };
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const uploadRes = await graphPost(
      `${encodeURIComponent(page.id)}/photos`,
      {
        source: file,
        published: 'false',
        ...(post.now ? {} : { temporary: 'true' }),
      },
      page.access_token
    );
    data[`attached_media[${i}]`] = JSON.stringify({ media_fbid: uploadRes.id });
  }

  if (!post.now) {
    const check = validateScheduleTime(post.time);
    Object.assign(data, {
      published: 'false',
      unpublished_content_type: 'SCHEDULED',
      scheduled_publish_time: String(check.unix),
    });
  }

  const result = await graphPost(`${encodeURIComponent(page.id)}/feed`, data, page.access_token);
  return {
    remotePostId: result?.id || '',
    scheduled: !post.now,
    at: new Date().toISOString(),
  };
}
