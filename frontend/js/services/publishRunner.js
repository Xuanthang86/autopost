import { state, getSelectedPages, getMediaFile, savePosts, logActivity, emit } from '../state.js';
import { publishPostToPage } from './facebookService.js';
import { el, fmtDateTimeVN, validateScheduleTime } from '../utils.js';
import { openModal, toast } from '../components/ui.js';

const inFlightPairs = new Set(); // Guard against duplicate submissions per (postId, pageId)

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

export function openSendConfirmation({ postsToSend, navigate }) {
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
      schedCount > 0
        ? el('div', {
            className: 'notice info',
            text: 'Lưu ý: Các bài hẹn giờ được gửi trực tiếp lên máy chủ Meta (Facebook) nên sẽ tự động đăng đúng giờ ngay cả khi bạn đóng trình duyệt.',
          })
        : null,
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
          executePublishBatch(validPosts, targets);
        },
      },
    ],
  });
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
