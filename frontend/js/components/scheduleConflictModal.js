import { state, savePosts, logActivity, emit } from '../state.js';
import {
  el,
  fmtDayVN,
  fmtDMY,
  findScheduleConflicts,
  collectOccupiedSlots,
  computeGoldenSchedule,
  getPostStatusMeta,
  validateScheduleTime,
  getPostCategories,
  formatPostCategories,
  fmtDate,
  icon,
} from '../utils.js';
import { openModal, toast } from './ui.js';

/**
 * Pulls posts that exceed Meta's 29-day scheduling limit (or are too soon/past)
 * into free golden-hour slots strictly inside the valid [10m, 29d] window.
 */
export function fitPostsIntoMeta29Days({ emitReason = 'calendar' } = {}) {
  const nowMs = Date.now();
  const minMs = nowMs + 15 * 60_000;
  const maxMs = nowMs + 28.9 * 86400 * 1000; // Small safety buffer under 29d

  const targets = state.posts.filter((p) => {
    if (!p || p.done || p.now || p.ref || p.status === 'canceled' || p.status === 'sending' || !p.time) return false;
    const v = validateScheduleTime(p.time, nowMs);
    return !v.valid && String(v.reason || '').includes('29 ngày');
  });

  if (!targets.length) {
    toast('Không có bài nào vượt giới hạn 29 ngày của Facebook.', 'ok');
    return 0;
  }

  const targetIds = new Set(targets.map((p) => p.id));
  const occupied = collectOccupiedSlots(state.posts, { excludeIds: targetIds });
  const taken = new Set(occupied.keys());

  const candidateHours = ['07:30', '08:00', '08:30', '09:00', '09:30', '10:30', '11:30', '12:00', '14:00', '16:30', '17:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30'];

  // Collect free slots from latest valid day backward so pushed posts stay close to end of month
  const freeSlots = [];
  const startDay = new Date(nowMs);
  startDay.setHours(0, 0, 0, 0);
  for (let d = 28; d >= 0; d--) {
    const day = new Date(startDay);
    day.setDate(startDay.getDate() + d);
    const iso = fmtDate(day);
    for (let hIdx = candidateHours.length - 1; hIdx >= 0; hIdx--) {
      const h = candidateHours[hIdx];
      const key = `${iso}T${h}`;
      if (taken.has(key)) continue;
      const dt = new Date(`${key}:00`).getTime();
      if (dt >= minMs && dt <= maxMs) {
        freeSlots.push(key);
      }
    }
  }

  let moved = 0;
  const chosen = freeSlots.slice(0, targets.length).sort();
  targets.forEach((p, idx) => {
    const slot = chosen[idx];
    if (!slot) return;
    p.time = slot;
    if (!p.draft) p.status = 'queued';
    p.updatedAt = new Date().toISOString();
    taken.add(slot);
    moved++;
  });

  savePosts();
  logActivity('schedule', `Đã điều chỉnh ${moved}/${targets.length} bài về trong giới hạn 29 ngày Facebook`, '', 'ok');
  toast(
    moved < targets.length
      ? `Đã điều chỉnh ${moved}/${targets.length} bài vào khung 29 ngày hợp lệ. Phần còn lại nên gửi ở đợt tiếp theo.`
      : `Đã điều chỉnh ${moved} bài về khung giờ vàng trống trong giới hạn 29 ngày của Facebook.`,
    moved < targets.length ? 'warn' : 'ok',
    6500
  );
  emit(emitReason);
  return moved;
}

function shortExcerpt(text, max = 56) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '(Chưa có nội dung)';
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/**
 * Automatically shifts later duplicate posts (optionally restricted to one category)
 * to the nearest free golden-hour slot so there are no overlapping timestamps.
 */
export function resolveScheduleConflicts({ category = '', postsPerDay = 2, emitReason = 'flower' } = {}) {
  const conflicts = findScheduleConflicts(state.posts);
  if (!conflicts.duplicateSlots.length) {
    toast('Không có bài đăng nào bị trùng ngày giờ.', 'ok');
    return 0;
  }

  // Keep the first post in each duplicate slot; reschedule the remaining editable ones
  const toShift = [];
  const toShiftIds = new Set();
  for (const { posts } of conflicts.duplicateSlots) {
    const keepIdx = posts.findIndex((p) => p.done || p.status === 'sending' || p.ref);
    const ordered = keepIdx >= 0 ? [posts[keepIdx], ...posts.filter((_, i) => i !== keepIdx)] : posts;
    for (let i = 1; i < ordered.length; i++) {
      const p = ordered[i];
      if (p.done || p.status === 'sending' || p.ref) continue;
      if (category && !getPostCategories(p).includes(category)) continue;
      if (!toShiftIds.has(p.id)) {
        toShiftIds.add(p.id);
        toShift.push(p);
      }
    }
  }

  if (!toShift.length) {
    toast('Các bài trùng giờ hiện đang khóa (đã đăng/đã gửi lịch) hoặc thuộc danh mục khác.', 'warn');
    return 0;
  }

  const occupied = collectOccupiedSlots(state.posts, { excludeIds: toShiftIds });
  const perDay = Number(postsPerDay) === 2 ? 2 : 1;
  let moved = 0;

  // Schedule each conflicting post starting from its original date so it stays as close as possible
  for (const p of toShift) {
    const baseDate = p.time && /^\d{4}-\d{2}-\d{2}/.test(p.time) ? p.time.slice(0, 10) : fmtDate(new Date());
    const [res] = computeGoldenSchedule({
      posts: [p],
      startDate: baseDate,
      postsPerDay: perDay,
      occupiedSlots: occupied,
      avoidConflicts: true,
    });
    if (res && res.time) {
      p.time = res.time;
      if (!p.done && !p.draft && !p.ref) p.status = 'queued';
      p.updatedAt = new Date().toISOString();
      if (!occupied.has(res.time)) occupied.set(res.time, []);
      occupied.get(res.time).push(p);
      moved++;
    }
  }

  if (moved) {
    savePosts();
    logActivity('schedule', `Đã tự động gỡ trùng lịch cho ${moved} bài viết`, category ? `Danh mục: ${category}` : 'Toàn bộ bài viết', 'ok');
    toast(`Đã dời ${moved} bài bị trùng sang khung giờ vàng trống gần nhất.`, 'ok', 5500);
    emit(emitReason);
  }
  return moved;
}

/**
 * Opens a modal inspecting every occupied date/time slot across ALL saved posts/categories,
 * highlighting exact duplicate timestamps clearly.
 */
export function openOccupiedScheduleModal({ activeCategory = '', postsPerDay = 2, emitReason = 'flower' } = {}) {
  const { slotMap, duplicateSlots, totalOccupiedSlots } = findScheduleConflicts(state.posts);

  const byDate = new Map();
  for (const [slot, posts] of [...slotMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const date = slot.slice(0, 10);
    const hour = slot.slice(11, 16);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push({ slot, hour, posts });
  }

  const body = el('div', { className: 'stack', style: 'gap:12px;' });

  body.appendChild(
    el('div', {
      className: `notice ${duplicateSlots.length ? 'warn' : 'ok'}`,
      text: duplicateSlots.length
        ? `Phát hiện ${duplicateSlots.length} khung giờ bị trùng lặp trên tổng ${totalOccupiedSlots} mốc ngày/giờ đang có bài đăng (trên tất cả danh mục và bản nháp).`
        : `Tốt! Không có bài nào bị trùng ngày/giờ. Hiện đang có ${totalOccupiedSlots} mốc ngày/giờ đã xếp lịch trên ${byDate.size} ngày.`,
    })
  );

  if (!byDate.size) {
    body.appendChild(el('p', { className: 'field-help', text: 'Chưa có bài viết nào được gắn ngày giờ đăng.' }));
  } else {
    const list = el('div', { className: 'stack', style: 'gap:10px;max-height:52vh;overflow-y:auto;padding-right:4px;' });
    for (const [date, items] of byDate.entries()) {
      const hasDupInDay = items.some((it) => it.posts.length >= 2);
      const dayBox = el('div', {
        style: `border:1px solid ${hasDupInDay ? 'var(--warning)' : 'var(--border)'};border-radius:var(--radius-md);padding:10px 12px;background:var(--surface);`,
      }, [
        el('div', { className: 'row-between', style: 'margin-bottom:6px;' }, [
          el('strong', { text: fmtDayVN(date), style: 'font-size:13.5px;' }),
          el('span', {
            className: `status-text ${hasDupInDay ? 'warn' : 'muted'}`,
            style: 'font-size:12px;',
            text: `${items.length} mốc giờ${hasDupInDay ? ' · có trùng' : ''}`,
          }),
        ]),
        el(
          'div',
          { className: 'stack', style: 'gap:6px;' },
          items.map(({ hour, posts }) => {
            const isDup = posts.length >= 2;
            return el('div', {
              style: `padding:6px 8px;border-radius:6px;background:${isDup ? 'var(--warning-soft)' : 'var(--surface-muted)'};font-size:12.5px;`,
            }, [
              el('div', { className: 'row', style: 'gap:8px;align-items:center;' }, [
                el('strong', { className: 'mono', text: hour }),
                isDup
                  ? el('span', { className: 'status-text bad', style: 'font-size:11.5px;', text: `Trùng ${posts.length} bài` })
                  : null,
              ]),
              el(
                'div',
                { className: 'stack', style: 'gap:2px;margin-top:3px;' },
                posts.map((p) => {
                  const st = getPostStatusMeta(p);
                  const catLabel = formatPostCategories(p) || 'Soạn thảo chung';
                  const highlight = activeCategory && getPostCategories(p).includes(activeCategory) ? 'font-weight:600;' : '';
                  return el('div', { style: `color:var(--ink-secondary);${highlight}` }, [
                    `${catLabel} · `,
                    el('span', { className: `status-text ${st.tone}`, style: 'font-size:11.5px;', text: st.label }),
                    ` — ${shortExcerpt(p.text)}`,
                  ]);
                })
              ),
            ]);
          })
        ),
      ]);
      list.appendChild(dayBox);
    }
    body.appendChild(list);
  }

  const actions = [{ label: 'Đóng', className: 'btn' }];
  if (duplicateSlots.length) {
    actions.unshift({
      label: 'Tự động gỡ trùng lịch',
      className: 'btn btn-primary',
      onClick: () => {
        resolveScheduleConflicts({ category: '', postsPerDay, emitReason });
      },
    });
  }

  openModal({
    title: 'Kiểm tra lịch ngày/giờ đã có',
    size: 'lg',
    body,
    actions,
  });
}

/**
 * Checks if a specific candidate time string collides with any other post in state.posts.
 */
export function describeSlotConflict(timeStr, excludePostId) {
  const m = String(timeStr || '').trim().match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return null;
  const key = `${m[1]}T${m[2]}`;
  const others = state.posts.filter(
    (p) => p && p.id !== excludePostId && p.status !== 'canceled' && !p.now && String(p.time || '').slice(0, 16) === key
  );
  if (!others.length) return null;
  const first = others[0];
  const cat = formatPostCategories(first) || 'Soạn thảo chung';
  return {
    count: others.length,
    key,
    label: `${fmtDMY(m[1])} ${m[2]}`,
    message: `Trùng giờ với ${others.length} bài khác (${cat} — "${shortExcerpt(first.text, 40)}").`,
  };
}
