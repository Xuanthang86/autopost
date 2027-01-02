import { state, getSelectedPages, getMediaFile, savePosts, logActivity, emit } from '../state.js';
import { publishPostToPage } from './facebookService.js';
import { el, fmtDateTimeVN, validateScheduleTime } from '../utils.js';
import { openModal, toast } from '../components/ui.js';

const ACTIVE_JOBS_KEY = 'autopost_active_publish_jobs_v1';
const inFlightPairs = new Set(); // Guard against duplicate submissions per (postId, pageId)
const activePollers = new Set();
let backendProbeCache = { checked: false, available: false, checkedAt: 0 };

export function isPostEligibleToSend(post) {
  if (!post || post.status === 'canceled' || post.status === 'published' || post.status === 'scheduled_meta' || post.status === 'sending') {
    return { ok: false, reason: 'Bài viết đã gửi hoặc đang xử lý.' };
  }
  if (post.ref) return { ok: false, reason: 'Bài viết đang đánh dấu chỉ làm tư liệu cho AI.' };
  if (post.draft) return { ok: false, reason: 'Bản nháp chưa được duyệt.' };
  if (!post.text.trim() && !(post.fileIds && post.fileIds.length)) {
    return { ok: false, reason: 'Bài viết chưa có nội dung hoặc hình ảnh.' };
  }
  if (!post.now) {
    const check = validateScheduleTime(post.time);
    if (!check.valid) return { ok: false, reason: check.reason };
  }
  return { ok: true };
}

function loadSavedJobReceipts() {
  try {
    const raw = localStorage.getItem(ACTIVE_JOBS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => x && x.jobId && x.jobToken) : [];
  } catch {
    return [];
  }
}

function saveJobReceipts(list) {
  try {
    if (!list.length) localStorage.removeItem(ACTIVE_JOBS_KEY);
    else localStorage.setItem(ACTIVE_JOBS_KEY, JSON.stringify(list));
  } catch {}
}

function addJobReceipt(receipt) {
  const list = loadSavedJobReceipts().filter((x) => x.jobId !== receipt.jobId);
  list.push(receipt);
  saveJobReceipts(list);
}

function removeJobReceipt(jobId) {
  const list = loadSavedJobReceipts().filter((x) => x.jobId !== jobId);
  saveJobReceipts(list);
}

async function checkBackgroundBackendAvailable({ force = false } = {}) {
  const now = Date.now();
  if (!force && backendProbeCache.checked && now - backendProbeCache.checkedAt < 60_000) {
    return backendProbeCache.available;
  }
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    const ct = res.headers.get('content-type') || '';
    const ok = res.ok && ct.includes('application/json');
    backendProbeCache = { checked: true, available: ok, checkedAt: now };
    return ok;
  } catch {
    backendProbeCache = { checked: true, available: false, checkedAt: now };
    return false;
  }
}

function applyServerJobSnapshot(jobSnapshot) {
  if (!jobSnapshot || !Array.isArray(jobSnapshot.posts)) return 0;
  let changed = 0;

  for (const remote of jobSnapshot.posts) {
    const local = state.posts.find((p) => p.id === remote.id);
    if (!local) continue;

    local.sentIds = Array.isArray(remote.sentIds) ? [...remote.sentIds] : local.sentIds || [];
    local.results = remote.results && typeof remote.results === 'object' ? { ...local.results, ...remote.results } : local.results || {};

    if (remote.status && local.status !== remote.status) {
      local.status = remote.status;
      changed++;
    }
    if (typeof remote.done === 'boolean' && local.done !== remote.done) {
      local.done = remote.done;
      changed++;
    }
    if (remote.msg) local.msg = remote.msg;
    if (remote.msgTone) local.msgTone = remote.msgTone;
    local.updatedAt = new Date().toISOString();
  }

  if (changed > 0) {
    savePosts();
    emit('posts');
  }
  return changed;
}

function safeHeaderFileName(name) {
  return String(name || 'image.jpg')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80) || 'image.jpg';
}

function pollServerJob(receipt, { silentStart = false } = {}) {
  if (!receipt?.jobId || activePollers.has(receipt.jobId)) return;
  activePollers.add(receipt.jobId);

  const pollOnce = async () => {
    try {
      const res = await fetch(`/api/publish/jobs/${encodeURIComponent(receipt.jobId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${receipt.jobToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 404 || res.status === 403) {
        // Server restarted or job expired; keep any previously synced state and stop polling
        removeJobReceipt(receipt.jobId);
        activePollers.delete(receipt.jobId);
        return;
      }
      if (!res.ok || !data?.job) {
        setTimeout(pollOnce, 4000);
        return;
      }

      const job = data.job;
      applyServerJobSnapshot(job);

      if (job.status === 'completed' || job.status === 'completed_with_errors') {
        removeJobReceipt(receipt.jobId);
        activePollers.delete(receipt.jobId);
        if (job.status === 'completed') {
          const msg = `Tác vụ chạy ngầm đã hoàn tất: ${job.okOps}/${job.totalOps} lượt gửi thành công lên Facebook.`;
          logActivity('schedule', 'Hoàn tất tác vụ đăng nền', msg, 'ok');
          toast(msg, 'ok', 6500);
        } else {
          const msg = `Tác vụ chạy ngầm hoàn tất với lỗi: thành công ${job.okOps}/${job.totalOps}, lỗi ${job.failOps}.`;
          logActivity('schedule', 'Tác vụ đăng nền có lỗi', msg, 'warn');
          toast(msg, 'warn', 7500);
        }
        emit('all');
        return;
      }

      if (!silentStart) {
        silentStart = true;
      }
      setTimeout(pollOnce, 2200);
    } catch {
      setTimeout(pollOnce, 5000);
    }
  };

  setTimeout(pollOnce, 1200);
}

/**
 * Called automatically when the web app loads or reloads to sync progress/results
 * of any background publish jobs that kept running while the browser was closed.
 */
export async function resumePendingBackgroundJobs() {
  const receipts = loadSavedJobReceipts();
  if (!receipts.length) return;
  const backendOk = await checkBackgroundBackendAvailable();
  if (!backendOk) return;
  receipts.forEach((receipt) => pollServerJob(receipt, { silentStart: true }));
}

export async function openSendConfirmation({ postsToSend, navigate }) {
  if (state.busySend) {
    toast('Hệ thống đang gửi một đợt bài khác. Vui lòng đợi hoàn tất.', 'warn');
    return;
  }

  const targets = getSelectedPages();
  if (!targets.length) {
    toast('Vui lòng kết nối và tích chọn ít nhất 1 Fanpage trước khi gửi.', 'bad');
    navigate?.('connect');
    return;
  }

  const validPosts = postsToSend.filter((p) => isPostEligibleToSend(p).ok);
  if (!validPosts.length) {
    toast('Chưa có bài hợp lệ để gửi. Kiểm tra nội dung, giờ đăng và trạng thái duyệt bản nháp.', 'bad');
    return;
  }

  const nowCount = validPosts.filter((p) => p.now).length;
  const schedCount = validPosts.length - nowCount;
  const canUseBgQueue = await checkBackgroundBackendAvailable();

  openModal({
    title: 'Xác nhận gửi lên Facebook',
    body: [
      el('p', {
        text: `Bạn chuẩn bị gửi ${validPosts.length} bài viết (${schedCount} bài hẹn giờ trên Meta, ${nowCount} bài đăng ngay) tới ${targets.length} Fanpage:`,
        style: 'color:var(--ink);margin-bottom:10px;',
      }),
      el(
        'ul',
        { style: 'margin:0 0 12px;padding-left:20px;color:var(--ink);' },
        targets.map((pg) => el('li', { text: `${pg.name} (ID: ${pg.id})` }))
      ),
      canUseBgQueue
        ? el('div', {
            className: 'notice ok',
            text: 'Chế độ chạy ngầm trên máy chủ đã sẵn sàng: sau khi hệ thống tiếp nhận xong dữ liệu (vài giây), bạn có thể tắt trình duyệt mà bài vẫn tiếp tục tải lên Fanpage đến khi hoàn tất.',
          })
        : el('div', {
            className: 'notice warn',
            text: 'Môi trường hiện tại chưa có máy chủ nền Node.js nên sẽ gửi trực tiếp từ trình duyệt. Vui lòng giữ mở trang đến khi tải xong; sau khi gửi xong, các bài hẹn giờ sẽ tự động đăng từ máy chủ Facebook ngay cả khi bạn tắt trình duyệt.',
          }),
      targets.length > 1
        ? el('p', {
            text: `Tổng số lượt đăng/hẹn lịch: ${validPosts.length * targets.length} lượt.`,
            style: 'margin-top:10px;font-weight:600;color:var(--ink);',
          })
        : null,
    ],
    actions: [
      { label: 'Hủy', className: 'btn' },
      {
        label: 'Xác nhận gửi',
        className: 'btn btn-primary',
        onClick: () => {
          if (canUseBgQueue) {
            executeBackgroundPublishBatch(validPosts, targets);
          } else {
            executePublishBatch(validPosts, targets);
          }
        },
      },
    ],
  });
}

async function executeBackgroundPublishBatch(postsToSend, targets) {
  if (state.busySend) return;
  state.busySend = true;
  emit('send');

  try {
    toast(`Đang chuyển ${postsToSend.length} bài lên hàng đợi nền của máy chủ…`, 'info', 4500);

    const payload = {
      pages: targets.map((pg) => ({
        id: String(pg.id),
        name: pg.name || String(pg.id),
        access_token: pg.access_token,
      })),
      posts: postsToSend.map((p) => {
        const check = p.now ? { valid: true, unix: 0 } : validateScheduleTime(p.time);
        const files = (p.fileIds || []).map((id) => getMediaFile(id)).filter(Boolean);
        return {
          id: p.id,
          text: p.text || '',
          now: Boolean(p.now),
          time: p.time || '',
          scheduledUnix: check.unix || 0,
          expectedFiles: files.length,
          sentIds: Array.isArray(p.sentIds) ? p.sentIds : [],
        };
      }),
    };

    const createRes = await fetch('/api/publish/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });

    const ct = createRes.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      // Static host fallback
      state.busySend = false;
      emit('send');
      toast('Máy chủ nền không khả dụng, chuyển sang gửi trực tiếp từ trình duyệt.', 'warn', 4500);
      await executePublishBatch(postsToSend, targets);
      return;
    }

    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created.jobId || !created.jobToken) {
      throw new Error(created.error || 'Không tạo được tác vụ đăng nền trên máy chủ.');
    }

    // Upload normalized image files for each post before starting background execution
    for (const post of postsToSend) {
      const files = (post.fileIds || []).map((id) => getMediaFile(id)).filter(Boolean);
      for (const file of files) {
        const mime = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(String(file.type || '').toLowerCase())
          ? String(file.type).toLowerCase()
          : 'image/jpeg';
        const upRes = await fetch(
          `/api/publish/jobs/${encodeURIComponent(created.jobId)}/posts/${encodeURIComponent(post.id)}/media`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${created.jobToken}`,
              'Content-Type': mime,
              'X-File-Name': safeHeaderFileName(file.name),
            },
            body: file,
          }
        );
        if (!upRes.ok) {
          const errJson = await upRes.json().catch(() => ({}));
          throw new Error(errJson.error || `Không chuyển được ảnh "${file.name}" lên máy chủ nền.`);
        }
      }
    }

    // Start background execution on server
    const startRes = await fetch(`/api/publish/jobs/${encodeURIComponent(created.jobId)}/start`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.jobToken}`,
        Accept: 'application/json',
      },
    });
    const started = await startRes.json().catch(() => ({}));
    if (!startRes.ok) {
      throw new Error(started.error || 'Không khởi động được tác vụ đăng nền.');
    }

    // Mark local posts as sending and persist ONLY the job receipt (never the Facebook token)
    postsToSend.forEach((p) => {
      p.status = 'sending';
      p.msgTone = 'info';
      p.msg = 'Đang tải ngầm trên máy chủ — bạn có thể đóng trình duyệt, hệ thống vẫn tiếp tục đăng đến khi hoàn tất.';
      p.targetPageIds = targets.map((t) => t.id);
      p.updatedAt = new Date().toISOString();
    });
    savePosts();

    const receipt = {
      jobId: created.jobId,
      jobToken: created.jobToken,
      createdAt: new Date().toISOString(),
      postIds: postsToSend.map((p) => p.id),
    };
    addJobReceipt(receipt);

    // Release beforeunload lock immediately: server now owns the upload!
    state.busySend = false;
    emit('send');
    emit('posts');

    logActivity(
      'schedule',
      `Đã bắt đầu tác vụ đăng nền (${postsToSend.length} bài)`,
      `Gửi tới ${targets.map((t) => t.name).join(', ')}. Có thể đóng trình duyệt an toàn.`,
      'info'
    );
    toast('Đã chuyển sang chạy ngầm trên máy chủ! Bạn có thể đóng trình duyệt bất cứ lúc nào.', 'ok', 7500);
    pollServerJob(receipt);
  } catch (err) {
    state.busySend = false;
    emit('send');
    toast(err?.message || 'Chưa khởi tạo được tác vụ chạy ngầm.', 'bad', 7000);
  }
}

async function executePublishBatch(postsToSend, targets) {
  if (state.busySend) return;
  state.busySend = true;
  emit('send');

  let totalOps = 0;
  let okOps = 0;
  let failOps = 0;

  for (const post of postsToSend) {
    post.status = 'sending';
    post.sentIds = Array.isArray(post.sentIds) ? post.sentIds : [];
    post.results = post.results && typeof post.results === 'object' ? post.results : {};
    post.targetPageIds = targets.map((t) => t.id);

    const files = post.fileIds.map((id) => getMediaFile(id)).filter(Boolean);
    const okNames = [];
    const errNames = [];

    emit('posts');

    for (const pg of targets) {
      totalOps++;
      const lockKey = `${post.id}:${pg.id}`;
      if (post.sentIds.includes(pg.id)) {
        okOps++;
        okNames.push(pg.name);
        continue;
      }
      if (inFlightPairs.has(lockKey)) continue;
      inFlightPairs.add(lockKey);

      try {
        const res = await publishPostToPage({ post, page: pg, files });
        post.sentIds.push(pg.id);
        post.results[pg.id] = { ok: true, ...res, pageName: pg.name };
        okOps++;
        okNames.push(pg.name);
      } catch (err) {
        const message = err?.message || 'Lỗi không xác định.';
        post.results[pg.id] = { ok: false, error: message, at: new Date().toISOString(), pageName: pg.name };
        failOps++;
        errNames.push(`${pg.name}: ${message}`);
      } finally {
        inFlightPairs.delete(lockKey);
      }
      savePosts();
    }

    const allDone = targets.every((pg) => post.sentIds.includes(pg.id));
    if (allDone) {
      post.done = true;
      post.status = post.now ? 'published' : 'scheduled_meta';
      post.msgTone = 'ok';
      post.msg = post.now
        ? `Đã đăng thành công lên ${okNames.join(', ')}.`
        : `Đã lên lịch trên Facebook (${fmtDateTimeVN(post.time)}) cho ${okNames.join(', ')}.`;
      logActivity('schedule', post.now ? 'Đã đăng bài lên Fanpage' : 'Đã gửi lịch lên Facebook', post.msg, 'ok');
    } else {
      post.done = false;
      post.status = 'failed';
      post.msgTone = 'bad';
      post.msg = `${okNames.length ? `Đã gửi: ${okNames.join(', ')}. ` : ''}Lỗi: ${errNames.join('; ')}.`;
      logActivity('schedule', 'Đăng bài thất bại', post.msg, 'bad');
    }
    post.updatedAt = new Date().toISOString();
    savePosts();
    emit('posts');
  }

  state.busySend = false;
  emit('send');
  emit('all');

  if (failOps === 0) {
    toast(`Hoàn tất ${okOps}/${totalOps} lượt gửi thành công lên Facebook.`, 'ok');
  } else {
    toast(`Hoàn tất với lỗi: thành công ${okOps}/${totalOps}, thất bại ${failOps}. Xem chi tiết ở từng bài.`, 'warn', 6500);
  }
}

export function previewPostModal(post) {
  const target = getSelectedPages()[0] || { name: 'Fanpage của bạn', picture: '' };
  const urls = (post.fileIds || [])
    .map((id) => ({ id, url: getMediaFile(id) }))
    .filter((x) => x.url)
    .map((x) => URL.createObjectURL(x.url));

  const mediaWrap = urls.length
    ? el(
        'div',
        { className: `fb-preview-media${urls.length > 1 ? ' cols-2' : ''}` },
        urls.slice(0, 4).map((u) => el('img', { src: u, alt: 'Ảnh bài đăng' }))
      )
    : null;

  openModal({
    title: 'Xem trước bài đăng Facebook',
    body: el('div', { className: 'fb-preview' }, [
      el('div', { className: 'fb-preview-head' }, [
        target.picture
          ? el('img', { src: target.picture, alt: target.name, className: 'page-avatar' })
          : el('span', { className: 'page-avatar', text: (target.name || 'F').slice(0, 1).toUpperCase() }),
        el('div', {}, [
          el('div', { text: target.name, style: 'font-weight:600;font-size:14px;' }),
          el('div', {
            text: post.now ? 'Đăng ngay' : post.time ? `Dự kiến: ${fmtDateTimeVN(post.time)}` : 'Bản nháp chưa đặt giờ',
            style: 'font-size:12px;color:var(--ink-muted);font-family:var(--font-mono);',
          }),
        ]),
      ]),
      el('div', { className: 'fb-preview-body', text: post.text || '(Chưa có nội dung văn bản)' }),
      mediaWrap,
    ]),
    actions: [
      {
        label: 'Đóng',
        className: 'btn btn-primary',
        onClick: () => urls.forEach((u) => URL.revokeObjectURL(u)),
      },
    ],
  });
}
