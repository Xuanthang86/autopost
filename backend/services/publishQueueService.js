import crypto from 'crypto';
import { redactSecrets } from '../config/env.js';

const GRAPH_API_BASE = 'https://graph.facebook.com/v26.0/';
const ALLOWED_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const PAGE_ID_RE = /^\d{5,25}$/;
const MAX_JOBS = 50;
const MAX_POSTS_PER_JOB = 200;
const MAX_PAGES_PER_JOB = 25;
const MAX_FILES_PER_POST = 10;
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const JOB_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// In-memory store: job secrets (tokens & image buffers) are never persisted to disk
const jobs = new Map();

function safeCompareTokens(provided, expected) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function pruneOldJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (job.status === 'running') continue;
    if (now - job.updatedAtMs > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
  while (jobs.size > MAX_JOBS) {
    const oldest = [...jobs.entries()]
      .filter(([, j]) => j.status !== 'running')
      .sort((a, b) => a[1].updatedAtMs - b[1].updatedAtMs)[0];
    if (!oldest) break;
    jobs.delete(oldest[0]);
  }
}

function sanitizeFileName(rawName, contentType) {
  const ext =
    contentType === 'image/png' ? 'png' : contentType === 'image/gif' ? 'gif' : contentType === 'image/webp' ? 'webp' : 'jpg';
  const cleaned = String(rawName || '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 80);
  if (!cleaned) return `image.${ext}`;
  return cleaned;
}

function parseLocalScheduleUnix(timeStr, nowMs = Date.now()) {
  const m = String(timeStr || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return { valid: false, reason: 'Chưa chọn ngày và giờ đăng hợp lệ.' };
  const dt = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const diffSec = (dt.getTime() - nowMs) / 1000;
  if (diffSec < 600) return { valid: false, reason: 'Facebook yêu cầu hẹn giờ cách hiện tại ít nhất 10 phút.' };
  if (diffSec > 29 * 86400) return { valid: false, reason: 'Facebook chỉ nhận lịch tối đa khoảng 29 ngày tới.' };
  return { valid: true, unix: Math.floor(dt.getTime() / 1000) };
}

function friendlyMetaError(err) {
  const code = err?.code;
  const msg = redactSecrets(String(err?.message || 'Lỗi kết nối Facebook.'));
  if (code === 190 || /expired|invalid oauth|session has expired/i.test(msg)) {
    return 'Access Token đã hết hạn hoặc không hợp lệ. Vui lòng kết nối lại Fanpage.';
  }
  if (code === 200 || code === 10 || /permissions error|pages_manage_posts|pages_show_list/i.test(msg)) {
    return 'Token chưa đủ quyền pages_show_list hoặc pages_manage_posts.';
  }
  if (code === 100 && /scheduled_publish_time/i.test(msg)) {
    return 'Thời gian hẹn đăng không hợp lệ. Facebook yêu cầu từ 10 phút đến 29 ngày tới.';
  }
  return msg;
}

async function metaGraphPost(pathSegment, formFields, accessToken, fetchImpl = fetch) {
  // Always hit the fixed official Meta Graph API host
  const url = new URL(pathSegment, GRAPH_API_BASE);
  if (url.origin !== 'https://graph.facebook.com') {
    throw new Error('Đường dẫn API không hợp lệ.');
  }
  const body = new FormData();
  for (const [k, v] of Object.entries(formFields)) {
    if (v && typeof v === 'object' && Buffer.isBuffer(v.buffer)) {
      const blob = new Blob([v.buffer], { type: v.contentType });
      body.append(k, blob, v.name);
    } else if (v !== undefined && v !== null) {
      body.append(k, String(v));
    }
  }
  body.append('access_token', String(accessToken || '').trim());

  const res = await fetchImpl(url.toString(), {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    throw new Error(friendlyMetaError(json.error || { message: `HTTP ${res.status}` }));
  }
  return json;
}

export function validateCreateJobPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { error: 'Dữ liệu tạo tác vụ đăng bài không hợp lệ.' };
  }
  const rawPosts = Array.isArray(payload.posts) ? payload.posts : [];
  const rawPages = Array.isArray(payload.pages) ? payload.pages : [];

  if (!rawPosts.length) return { error: 'Chưa có bài viết nào trong tác vụ.' };
  if (rawPosts.length > MAX_POSTS_PER_JOB) return { error: `Mỗi tác vụ tối đa ${MAX_POSTS_PER_JOB} bài viết.` };
  if (!rawPages.length) return { error: 'Chưa chọn Fanpage đích nào.' };
  if (rawPages.length > MAX_PAGES_PER_JOB) return { error: `Mỗi tác vụ tối đa ${MAX_PAGES_PER_JOB} Fanpage.` };

  const pages = [];
  for (const pg of rawPages) {
    const id = String(pg?.id || '').trim();
    const name = String(pg?.name || id).trim().slice(0, 120);
    const accessToken = String(pg?.access_token || '').trim();
    if (!PAGE_ID_RE.test(id)) {
      return { error: `Mã Fanpage không hợp lệ (${id || 'trống'}).` };
    }
    if (!accessToken || accessToken.length < 16 || accessToken.length > 2048) {
      return { error: `Thiếu Access Token hợp lệ cho Fanpage "${name}".` };
    }
    pages.push({ id, name, access_token: accessToken });
  }

  const posts = [];
  const seenIds = new Set();
  for (const p of rawPosts) {
    const id = String(p?.id || '').trim();
    if (!id || id.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return { error: 'Mã bài viết không hợp lệ.' };
    }
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const text = String(p?.text || '').slice(0, 63_206);
    const now = Boolean(p?.now);
    const time = String(p?.time || '').trim();
    const scheduledUnix = Number.isFinite(Number(p?.scheduledUnix)) ? Math.floor(Number(p.scheduledUnix)) : 0;
    const expectedFiles = Math.max(0, Math.min(MAX_FILES_PER_POST, Number.parseInt(p?.expectedFiles, 10) || 0));
    const sentIds = Array.isArray(p?.sentIds) ? p.sentIds.filter((x) => PAGE_ID_RE.test(String(x || ''))) : [];

    if (!text.trim() && expectedFiles === 0) {
      return { error: 'Có bài viết chưa có nội dung và chưa có hình ảnh.' };
    }

    if (!now) {
      const unix = scheduledUnix > 0 ? scheduledUnix : parseLocalScheduleUnix(time).unix || 0;
      const diffSec = unix - Math.floor(Date.now() / 1000);
      if (!unix || diffSec < 540 || diffSec > 29 * 86400 + 3600) {
        return { error: 'Có bài hẹn giờ nằm ngoài giới hạn của Facebook (10 phút đến 29 ngày tới).' };
      }
      posts.push({ id, text, now: false, time, scheduledUnix: unix, expectedFiles, sentIds });
    } else {
      posts.push({ id, text, now: true, time: '', scheduledUnix: 0, expectedFiles, sentIds });
    }
  }

  if (!posts.length) return { error: 'Không có bài viết hợp lệ trong tác vụ.' };
  return { data: { posts, pages } };
}

export function createPublishJob({ posts, pages }) {
  pruneOldJobs();
  const id = `job_${crypto.randomBytes(10).toString('hex')}`;
  const jobToken = crypto.randomBytes(24).toString('base64url');
  const nowIso = new Date().toISOString();

  const job = {
    id,
    jobToken,
    status: 'pending_upload', // pending_upload | running | completed | completed_with_errors
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedAtMs: Date.now(),
    pages: pages.map((pg) => ({ id: pg.id, name: pg.name, access_token: pg.access_token })),
    posts: posts.map((p) => ({
      ...p,
      status: 'queued', // queued | sending | published | scheduled_meta | failed
      files: [],
      results: {},
      sentIds: [...p.sentIds],
      error: '',
      msg: '',
      msgTone: 'info',
    })),
    totalOps: posts.length * pages.length,
    completedOps: 0,
    okOps: 0,
    failOps: 0,
  };

  jobs.set(id, job);
  return { jobId: id, jobToken, snapshot: serializeJob(job) };
}

export function authorizeJob(jobId, authHeader) {
  const job = jobs.get(String(jobId || ''));
  if (!job) return { error: 'Không tìm thấy tác vụ đăng bài (có thể máy chủ đã khởi động lại hoặc quá hạn 24 giờ).', status: 404 };
  const raw = String(authHeader || '').trim();
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!safeCompareTokens(token, job.jobToken)) {
    return { error: 'Không có quyền truy cập tác vụ này.', status: 403 };
  }
  return { job };
}

export function attachJobPostMedia(job, postId, buffer, contentType, rawName) {
  if (job.status !== 'pending_upload') {
    return { error: 'Tác vụ đã bắt đầu chạy, không thể thêm ảnh mới.', status: 409 };
  }
  const post = job.posts.find((p) => p.id === postId);
  if (!post) return { error: 'Không tìm thấy bài viết trong tác vụ.', status: 404 };
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MEDIA_TYPES.has(mime)) {
    return { error: `Định dạng ảnh chưa hỗ trợ cho Fanpage (${mime || 'không rõ'}).`, status: 400 };
  }
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_FILE_BYTES) {
    return { error: 'Dung lượng ảnh không hợp lệ (tối đa 25 MB).', status: 400 };
  }
  if (post.files.length >= MAX_FILES_PER_POST) {
    return { error: `Mỗi bài tối đa ${MAX_FILES_PER_POST} ảnh.`, status: 400 };
  }

  const name = sanitizeFileName(rawName, mime);
  post.files.push({ buffer, contentType: mime, name });
  job.updatedAt = new Date().toISOString();
  job.updatedAtMs = Date.now();
  return { ok: true, count: post.files.length };
}

function wipeJobSecrets(job) {
  for (const pg of job.pages) {
    pg.access_token = '';
  }
  for (const post of job.posts) {
    post.files = [];
  }
}

export async function runPublishJob(job, { fetchImpl = fetch } = {}) {
  for (const post of job.posts) {
    post.status = 'sending';
    job.updatedAt = new Date().toISOString();
    job.updatedAtMs = Date.now();

    const okNames = [];
    const errNames = [];

    for (const pg of job.pages) {
      if (post.sentIds.includes(pg.id)) {
        job.completedOps++;
        job.okOps++;
        okNames.push(pg.name);
        continue;
      }

      try {
        const feedData = { message: post.text };
        for (let i = 0; i < post.files.length; i++) {
          const mediaFile = post.files[i];
          const uploadRes = await metaGraphPost(
            `${pg.id}/photos`,
            {
              source: mediaFile,
              published: 'false',
              ...(post.now ? {} : { temporary: 'true' }),
            },
            pg.access_token,
            fetchImpl
          );
          feedData[`attached_media[${i}]`] = JSON.stringify({ media_fbid: uploadRes.id });
        }

        if (!post.now) {
          feedData.published = 'false';
          feedData.unpublished_content_type = 'SCHEDULED';
          feedData.scheduled_publish_time = String(post.scheduledUnix);
        }

        const result = await metaGraphPost(`${pg.id}/feed`, feedData, pg.access_token, fetchImpl);
        post.sentIds.push(pg.id);
        post.results[pg.id] = {
          ok: true,
          remotePostId: result?.id || '',
          scheduled: !post.now,
          at: new Date().toISOString(),
          pageName: pg.name,
        };
        job.okOps++;
        okNames.push(pg.name);
      } catch (err) {
        const message = redactSecrets(err?.message || 'Lỗi không xác định.');
        post.results[pg.id] = {
          ok: false,
          error: message,
          at: new Date().toISOString(),
          pageName: pg.name,
        };
        job.failOps++;
        errNames.push(`${pg.name}: ${message}`);
      }
      job.completedOps++;
      job.updatedAt = new Date().toISOString();
      job.updatedAtMs = Date.now();
    }

    // Release uploaded image buffers immediately once this post finishes
    post.files = [];

    const allDone = job.pages.every((pg) => post.sentIds.includes(pg.id));
    if (allDone) {
      post.status = post.now ? 'published' : 'scheduled_meta';
      post.msgTone = 'ok';
      post.msg = post.now
        ? `Đã đăng thành công lên ${okNames.join(', ')}.`
        : `Đã lên lịch trên Facebook cho ${okNames.join(', ')}.`;
    } else {
      post.status = 'failed';
      post.msgTone = 'bad';
      post.msg = `${okNames.length ? `Đã gửi: ${okNames.join(', ')}. ` : ''}Lỗi: ${errNames.join('; ')}.`;
      post.error = errNames.join('; ');
    }
    job.updatedAt = new Date().toISOString();
    job.updatedAtMs = Date.now();
  }

  // Always scrub access tokens from RAM once job completes
  wipeJobSecrets(job);
  job.status = job.failOps === 0 ? 'completed' : 'completed_with_errors';
  job.updatedAt = new Date().toISOString();
  job.updatedAtMs = Date.now();
  return serializeJob(job);
}

export function startPublishJob(job) {
  if (job.status !== 'pending_upload') {
    return { alreadyStarted: true, snapshot: serializeJob(job) };
  }
  job.status = 'running';
  job.updatedAt = new Date().toISOString();
  job.updatedAtMs = Date.now();

  // Fire-and-forget on server: continues even after the browser tab closes
  setImmediate(() => {
    runPublishJob(job).catch(() => {
      wipeJobSecrets(job);
      job.status = 'completed_with_errors';
      job.updatedAt = new Date().toISOString();
      job.updatedAtMs = Date.now();
    });
  });

  return { alreadyStarted: false, snapshot: serializeJob(job) };
}

export function serializeJob(job) {
  return {
    id: job.id,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    totalOps: job.totalOps,
    completedOps: job.completedOps,
    okOps: job.okOps,
    failOps: job.failOps,
    pages: job.pages.map((pg) => ({ id: pg.id, name: pg.name })),
    posts: job.posts.map((p) => ({
      id: p.id,
      now: p.now,
      time: p.time,
      status: p.status,
      sentIds: [...p.sentIds],
      results: p.results,
      msg: p.msg,
      msgTone: p.msgTone,
      done: p.status === 'published' || p.status === 'scheduled_meta',
    })),
  };
}
