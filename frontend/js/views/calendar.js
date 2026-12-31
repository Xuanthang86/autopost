import { state, savePosts, saveDays, saveSettings, logActivity, emit } from '../state.js';
import {
  el,
  HOUR_PRESETS,
  computeGoldenSchedule,
  collectOccupiedSlots,
  findScheduleConflicts,
  fmtDate,
  fmtDMY,
  addDaysISO,
  fmtDayVN,
  fmtDateTimeVN,
  parseHours,
  parseLocalDateTime,
  getPostStatusMeta,
  icon,
} from '../utils.js';
import { pageHeader, createDateField, emptyState, toast, confirmDialog } from '../components/ui.js';
import { openOccupiedScheduleModal, resolveScheduleConflicts, fitPostsIntoMeta29Days } from '../components/scheduleConflictModal.js';
import { openSendConfirmation, isPostEligibleToSend } from '../services/publishRunner.js';

function applyConsecutiveSchedule(postsPerDay = 1) {
  const startVal = state.settings.startDate || fmtDate(new Date());
  const todo = state.posts.filter((p) => !p.done && !p.now && !p.ref && p.status !== 'canceled');
  if (!todo.length) {
    toast('Chưa có bài viết nào cần xếp lịch.', 'warn');
    return 0;
  }
  const perDay = Number(postsPerDay) === 2 ? 2 : 1;
  const maxDays = Math.max(0, Number.parseInt(state.flower.scheduleDays, 10) || 0);
  const avoidConflicts = state.flower.avoidConflicts !== false;
  const excludeIds = new Set(todo.map((p) => p.id));
  const occupied = avoidConflicts ? collectOccupiedSlots(state.posts, { excludeIds }) : null;
  const plan = computeGoldenSchedule({
    posts: todo,
    startDate: startVal,
    postsPerDay: perDay,
    maxDays,
    occupiedSlots: occupied,
    avoidConflicts,
  });
  let k = 0;
  let skipped = 0;
  todo.forEach((p, idx) => {
    const slot = plan[idx];
    if (!slot || !slot.time) return;
    p.time = slot.time;
    if (slot.skippedConflict) skipped++;
    if (!p.draft) p.status = 'queued';
    k++;
  });
  savePosts();
  logActivity('schedule', `Đã xếp lịch giờ vàng (${perDay} bài/ngày) cho ${k} bài viết`, `Bắt đầu từ ${fmtDMY(startVal)}${maxDays ? ` · ${maxDays} ngày` : ''}${skipped ? ` · né ${skipped} trùng` : ''}`, 'ok');
  toast(`Đã xếp ${k}/${todo.length} bài (${perDay} bài/ngày, tự chọn giờ vàng)${skipped ? ` · né ${skipped} giờ trùng` : ''}.`, k < todo.length ? 'warn' : 'ok');
  emit('posts');
  return k;
}

function applyIntervalSchedule() {
  const startVal = state.settings.startDate || fmtDate(new Date());
  const todo = state.posts.filter((p) => !p.done && !p.now && !p.ref && p.status !== 'canceled');
  if (!todo.length) {
    toast('Chưa có bài viết nào cần xếp lịch.', 'warn');
    return;
  }
  const hours = parseHours(state.settings.defaultHours, true);
  if (!hours.length) {
    toast('Hãy nhập khung giờ đúng định dạng 08:00, 19:30.', 'bad');
    return;
  }
  const gap = Math.max(1, Number.parseInt(state.settings.gapDays, 10) || 1);
  const minMs = Date.now() + 15 * 60_000;
  const avoidConflicts = state.flower.avoidConflicts !== false;
  const taken = avoidConflicts
    ? new Set(collectOccupiedSlots(state.posts, { excludeIds: new Set(todo.map((p) => p.id)) }).keys())
    : new Set();
  const [y, m, d0] = startVal.split('-').map(Number);
  const day = new Date(y, m - 1, d0);
  let k = 0;
  let skipped = 0;
  let guard = 0;

  while (k < todo.length && guard++ < 1000) {
    const iso = fmtDate(day);
    for (const h of hours) {
      const key = `${iso}T${h}`;
      const dt = parseLocalDateTime(key);
      if (dt && dt > minMs && k < todo.length) {
        if (avoidConflicts && taken.has(key)) {
          skipped++;
          continue;
        }
        todo[k].time = key;
        taken.add(key);
        if (!todo[k].draft) todo[k].status = 'queued';
        k++;
      }
    }
    day.setDate(day.getDate() + gap);
  }
  savePosts();
  logActivity('schedule', `Đã xếp lịch định kỳ cho ${k} bài viết`, `Cách nhau ${gap} ngày · ${hours.join(', ')}${skipped ? ` · né ${skipped} trùng` : ''}`, 'ok');
  toast(`Đã xếp ${k} bài theo khung giờ ${hours.join(', ')}${skipped ? ` (đã né ${skipped} giờ trùng)` : ''}.`, 'ok');
  emit('posts');
}

function applyCustomDaysSchedule() {
  if (!state.customDays.length) {
    toast('Hãy thêm ít nhất 1 ngày rời trước khi xếp lịch.', 'warn');
    return;
  }
  const todo = state.posts.filter((p) => !p.done && !p.now && !p.ref && p.status !== 'canceled');
  if (!todo.length) {
    toast('Chưa có bài viết nào cần xếp lịch.', 'warn');
    return;
  }
  const avoidConflicts = state.flower.avoidConflicts !== false;
  const occupied = avoidConflicts ? collectOccupiedSlots(state.posts, { excludeIds: new Set(todo.map((p) => p.id)) }) : null;
  const plan = computeGoldenSchedule({
    posts: todo,
    customSlots: state.customDays,
    occupiedSlots: occupied,
    avoidConflicts,
  });
  let k = 0;
  todo.forEach((p, idx) => {
    const slot = plan[idx];
    if (!slot || !slot.time) return;
    p.time = slot.time;
    if (!p.draft) p.status = 'queued';
    k++;
  });
  savePosts();
  logActivity('schedule', `Đã xếp lịch ngày rời cho ${k} bài viết`, `${state.customDays.length} ngày đã chọn`, 'ok');
  toast(
    k < todo.length
      ? `Đã xếp ${k}/${todo.length} bài. Thêm ngày hoặc giờ để xếp nốt phần còn lại.`
      : `Đã xếp đủ ${k} bài vào các ngày rời.`,
    k < todo.length ? 'warn' : 'ok'
  );
  emit('posts');
}

export function renderCalendar({ navigate }) {
  const root = el('div');
  const readyPosts = state.posts.filter((p) => isPostEligibleToSend(p).ok);

  root.appendChild(
    pageHeader({
      title: 'Lịch đăng bài',
      subtitle: 'Xếp lịch hàng loạt theo ngày liền kề, khung giờ hoặc ngày rời. Các bài đã gửi lên Facebook sẽ tự động đăng kể cả khi đóng trình duyệt.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          disabled: state.busySend || !readyPosts.length,
          onClick: () => openSendConfirmation({ postsToSend: readyPosts, navigate }),
        }, [icon('send', 15), `Gửi ${readyPosts.length} bài lên Facebook`]),
      ],
    })
  );

  // Honest explanation banner
  root.appendChild(
    el('div', {
      className: 'notice info',
      style: 'margin-bottom:16px;',
      text: 'Phân biệt rõ trạng thái: Bài ở trạng thái "Chờ gửi lịch lên Meta" mới chỉ lưu trên trình duyệt — bạn cần bấm "Gửi lên Facebook" để máy chủ Meta thực hiện đăng tự động đúng giờ (từ 10 phút đến khoảng 29 ngày tới).',
    })
  );

  // Scheduler Controls Panel
  let pickDayVal = state.settings.startDate || fmtDate(new Date());
  const hoursInput = el('input', {
    type: 'text',
    value: state.settings.defaultHours,
    placeholder: 'Ví dụ: 08:00, 19:30',
    onInput: (e) => {
      state.settings.defaultHours = e.target.value;
      saveSettings();
    },
  });

  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:10px;' }, [
        el('h2', { className: 'panel-title', text: 'Tự động xếp lịch' }),
        el('label', { className: 'chk' }, [
          el('input', {
            type: 'checkbox',
            checked: Boolean(state.settings.consecutive),
            onChange: (e) => {
              state.settings.consecutive = e.target.checked;
              saveSettings();
              emit('calendar');
            },
          }),
          'Đăng các ngày liền kề (tự chọn giờ vàng)',
        ]),
      ]),
      el('div', { className: 'grid-3', style: 'margin-bottom:12px;' }, [
        el('div', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Từ ngày' }),
          createDateField({
            value: state.settings.startDate,
            onChange: (v) => {
              state.settings.startDate = v;
              saveSettings();
            },
          }),
        ]),
        state.settings.consecutive
          ? el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Số bài mỗi ngày (giờ vàng)' }),
              el('select', {
                value: String(state.flower.postsPerDay || 1),
                onChange: (e) => {
                  state.flower.postsPerDay = Number(e.target.value) === 2 ? 2 : 1;
                  emit('calendar');
                },
              }, [
                el('option', { value: '1', selected: Number(state.flower.postsPerDay) !== 2, text: '1 bài / ngày (tự chọn giờ vàng)' }),
                el('option', { value: '2', selected: Number(state.flower.postsPerDay) === 2, text: '2 bài / ngày (sáng & tối giờ vàng)' }),
              ]),
            ])
          : null,
        state.settings.consecutive
          ? el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Số ngày liên tiếp (0 = tự đủ)' }),
              el('input', {
                type: 'number',
                min: 0,
                max: 365,
                value: Math.max(0, Number.parseInt(state.flower.scheduleDays, 10) || 0),
                onChange: (e) => {
                  state.flower.scheduleDays = Math.max(0, Math.min(365, Number.parseInt(e.target.value, 10) || 0));
                  emit('calendar');
                },
              }),
            ])
          : null,
        !state.settings.consecutive
          ? el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Mẫu khung giờ' }),
              el('select', {
                onChange: (e) => {
                  if (!e.target.value) return;
                  state.settings.defaultHours = e.target.value;
                  hoursInput.value = e.target.value;
                  saveSettings();
                },
              }, [
                el('option', { value: '', text: '-- Chọn mẫu nhanh --' }),
                ...HOUR_PRESETS.map(([lbl, val]) => el('option', { value: val, text: `${lbl} (${val})` })),
              ]),
            ])
          : null,
        !state.settings.consecutive
          ? el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Khung giờ (cách bởi dấu phẩy)' }),
              hoursInput,
            ])
          : null,
        !state.settings.consecutive
          ? el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Cách nhau (ngày)' }),
              el('input', {
                type: 'number',
                min: 1,
                value: state.settings.gapDays,
                onChange: (e) => {
                  state.settings.gapDays = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
                  saveSettings();
                },
              }),
            ])
          : null,
      ]),
      el('label', { className: 'chk', style: 'margin-bottom:10px;' }, [
        el('input', {
          type: 'checkbox',
          checked: state.flower.avoidConflicts !== false,
          onChange: (e) => {
            state.flower.avoidConflicts = e.target.checked;
            emit('calendar');
          },
        }),
        'Tránh trùng ngày/giờ với các bài đã có (mọi danh mục & bản nháp)',
      ]),
      (() => {
        const conf = findScheduleConflicts(state.posts);
        const over29Count = state.posts.filter(
          (p) => !p.done && !p.now && !p.ref && p.status !== 'canceled' && p.time && getPostStatusMeta(p).code === 'over_29_days'
        ).length;
        const daysNum = Math.max(0, Number.parseInt(state.flower.scheduleDays, 10) || 0);
        const perDayNum = Number(state.flower.postsPerDay) === 2 ? 2 : 1;
        const endIso = daysNum > 0 ? addDaysISO(state.settings.startDate || fmtDate(new Date()), daysNum - 1) : '';
        return el('div', { className: 'stack', style: 'gap:10px;' }, [
          state.settings.consecutive && daysNum > 0
            ? el('div', {
                className: `notice ${conf.duplicateSlots.length || over29Count ? 'warn' : 'info'}`,
                style: 'font-size:13px;',
                text: `Khoảng xếp lịch: ${fmtDMY(state.settings.startDate)} → ${fmtDMY(endIso)} (${daysNum} ngày × ${perDayNum} bài/ngày = ${daysNum * perDayNum} khung giờ).${conf.duplicateSlots.length ? ` Hiện có ${conf.duplicateSlots.length} khung giờ đang bị trùng.` : ''}${over29Count ? ` Có ${over29Count} bài vượt giới hạn 29 ngày của Facebook.` : ''}`,
              })
            : conf.duplicateSlots.length || over29Count
              ? el('div', {
                  className: 'notice warn',
                  style: 'font-size:13px;',
                  text: [
                    conf.duplicateSlots.length ? `Phát hiện ${conf.duplicateSlots.length} khung giờ đang bị trùng lặp giữa các bài viết.` : '',
                    over29Count ? `Có ${over29Count} bài vượt giới hạn hẹn lịch 29 ngày của Facebook — bạn có thể chờ đến gần ngày đăng hoặc bấm "Xếp gọn trong 29 ngày".` : '',
                  ].filter(Boolean).join(' '),
                })
              : null,
          el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-primary',
              text: state.settings.consecutive
                ? `Xếp lịch ${daysNum > 0 ? `${daysNum} ngày ` : ''}liền kề (${perDayNum} bài/ngày)`
                : 'Xếp lịch theo khung giờ',
              onClick: () => (state.settings.consecutive ? applyConsecutiveSchedule(state.flower.postsPerDay) : applyIntervalSchedule()),
            }),
            el('button', {
              type: 'button',
              className: 'btn',
              onClick: () => openOccupiedScheduleModal({ postsPerDay: perDayNum, emitReason: 'calendar' }),
            }, [icon('calendar', 14), `Kiểm tra lịch đã có (${conf.totalOccupiedSlots})`]),
            conf.duplicateSlots.length
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: `Tự động gỡ ${conf.duplicateSlots.length} giờ trùng`,
                  onClick: () => resolveScheduleConflicts({ postsPerDay: perDayNum, emitReason: 'calendar' }),
                })
              : null,
            over29Count
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: `Xếp gọn ${over29Count} bài trong 29 ngày`,
                  onClick: () => fitPostsIntoMeta29Days({ emitReason: 'calendar' }),
                })
              : null,
          ]),
        ]);
      })(),
      el('hr', { className: 'divider' }),
      el('div', { className: 'row-between', style: 'margin-bottom:8px;' }, [
        el('strong', { text: 'Xếp lịch theo các ngày rời & giờ riêng từng ngày', style: 'font-size:13.5px;' }),
        el('div', { className: 'row' }, [
          el('div', { style: 'width:155px;' }, createDateField({
            value: pickDayVal,
            onChange: (v) => {
              pickDayVal = v;
            },
          })),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: '+ Thêm ngày',
            onClick: () => {
              if (!pickDayVal) return;
              if (state.customDays.some((d) => d.date === pickDayVal)) {
                toast('Ngày này đã có trong danh sách.', 'warn');
                return;
              }
              state.customDays.push({ date: pickDayVal, hours: state.settings.defaultHours || '08:00, 19:30' });
              state.customDays.sort((a, b) => a.date.localeCompare(b.date));
              saveDays();
              emit('calendar');
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-primary',
            text: 'Xếp theo ngày rời',
            onClick: () => applyCustomDaysSchedule(),
          }),
        ]),
      ]),
      state.customDays.length
        ? el(
            'div',
            {},
            state.customDays.map((item, idx) =>
              el('div', { className: 'dayrow' }, [
                el('strong', { text: fmtDayVN(item.date), style: 'font-size:13.5px;' }),
                el('input', {
                  type: 'text',
                  value: item.hours,
                  placeholder: '08:00, 19:30',
                  onInput: (e) => {
                    item.hours = e.target.value;
                    saveDays();
                  },
                }),
                el('select', {
                  onChange: (e) => {
                    if (!e.target.value) return;
                    item.hours = e.target.value;
                    saveDays();
                    emit('calendar');
                  },
                }, [
                  el('option', { value: '', text: 'Mẫu giờ' }),
                  ...HOUR_PRESETS.map(([lbl, val]) => el('option', { value: val, text: lbl })),
                ]),
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm btn-danger',
                  text: 'Bỏ',
                  onClick: () => {
                    state.customDays.splice(idx, 1);
                    saveDays();
                    emit('calendar');
                  },
                }),
              ])
            )
          )
        : el('p', { className: 'field-help', text: 'Chưa thêm ngày rời nào.' }),
    ])
  );

  // View Switcher & Filters
  const cal = state.calendar;
  root.appendChild(
    el('div', { className: 'filter-bar' }, [
      el('div', { className: 'segmented' }, [
        el('button', {
          type: 'button',
          className: `seg-btn${cal.mode === 'list' ? ' active' : ''}`,
          text: 'Danh sách lịch đăng',
          onClick: () => {
            cal.mode = 'list';
            emit('calendar');
          },
        }),
        el('button', {
          type: 'button',
          className: `seg-btn${cal.mode === 'calendar' ? ' active' : ''}`,
          text: 'Lịch tháng (Calendar)',
          onClick: () => {
            cal.mode = 'calendar';
            emit('calendar');
          },
        }),
      ]),
      el('div', { className: 'filter-group' }, [
        el('label', { className: 'filter-field' }, [
          el('select', {
            value: cal.filterStatus,
            'aria-label': 'Lọc lịch đăng theo trạng thái',
            onChange: (e) => {
              cal.filterStatus = e.target.value;
              emit('calendar');
            },
          }, [
            el('option', { value: 'all', selected: cal.filterStatus === 'all', text: 'Mọi trạng thái' }),
            el('option', { value: 'queued', selected: cal.filterStatus === 'queued', text: 'Chờ gửi lên Meta' }),
            el('option', { value: 'scheduled_meta', selected: cal.filterStatus === 'scheduled_meta', text: 'Đã lên lịch Facebook' }),
            el('option', { value: 'published', selected: cal.filterStatus === 'published', text: 'Đã đăng thành công' }),
            el('option', { value: 'failed', selected: cal.filterStatus === 'failed', text: 'Đăng thất bại' }),
            el('option', { value: 'canceled', selected: cal.filterStatus === 'canceled', text: 'Đã hủy' }),
          ]),
        ]),
        el('input', {
          type: 'search',
          className: 'filter-search',
          placeholder: 'Tìm bài viết…',
          'aria-label': 'Tìm bài viết trong lịch đăng',
          value: cal.search,
          onInput: (e) => {
            cal.search = e.target.value;
            emit('calendar');
          },
        }),
      ]),
    ])
  );

  const q = cal.search.trim().toLowerCase();
  const filtered = state.posts.filter((p) => {
    const st = getPostStatusMeta(p);
    if (cal.filterStatus !== 'all' && st.key !== cal.filterStatus) return false;
    if (q && !(p.text || '').toLowerCase().includes(q)) return false;
    if (cal.mode === 'list') return true;
    return Boolean(p.time);
  });

  if (cal.mode === 'list') {
    const sorted = [...filtered].sort((a, b) => String(a.time || '9999').localeCompare(String(b.time || '9999')));
    root.appendChild(
      el('div', { className: 'panel', style: 'padding:0;overflow:hidden;' },
        sorted.length
          ? el('div', { className: 'table-wrap' },
              el('table', { className: 'data-table' }, [
                el('thead', {}, el('tr', {}, [
                  el('th', { text: 'Nội dung' }),
                  el('th', { text: 'Thời gian' }),
                  el('th', { text: 'Trạng thái' }),
                  el('th', { text: 'Thao tác' }),
                ])),
                el('tbody', {}, sorted.map((p) => {
                  const st = getPostStatusMeta(p);
                  return el('tr', {}, [
                    el('td', {}, [
                      el('div', {
                        text: (p.text || '(Chỉ có hình ảnh)').replace(/\s+/g, ' ').slice(0, 76),
                        style: 'font-weight:500;',
                      }),
                      p.msg ? el('div', { text: p.msg, style: 'font-size:12px;color:var(--ink-muted);margin-top:2px;' }) : null,
                    ]),
                    el('td', { className: 'mono', style: 'white-space:nowrap;' }, p.now ? 'Đăng ngay' : fmtDateTimeVN(p.time) || 'Chưa đặt'),
                    el('td', {}, [
                      el('span', { className: `status-text ${st.tone}`, text: st.label, title: st.reason || '' }),
                      st.reason && (st.code === 'over_29_days' || st.code === 'too_soon')
                        ? el('div', {
                            text: st.code === 'over_29_days' ? 'Quá hạn 29 ngày tính từ hôm nay' : 'Cần cách hiện tại ≥ 10 phút',
                            style: 'font-size:11.5px;color:var(--ink-muted);margin-top:2px;',
                          })
                        : null,
                    ]),
                    el('td', {}, el('div', { className: 'row', style: 'gap:6px;flex-wrap:nowrap;' }, [
                      !p.done && p.status !== 'canceled'
                        ? el('button', {
                            type: 'button',
                            className: 'btn btn-sm',
                            text: 'Gửi ngay',
                            onClick: () => openSendConfirmation({ postsToSend: [p], navigate }),
                          })
                        : null,
                      p.status !== 'published' && p.status !== 'scheduled_meta' && p.status !== 'canceled'
                        ? el('button', {
                            type: 'button',
                            className: 'btn btn-sm btn-danger',
                            text: 'Hủy lịch',
                            onClick: async () => {
                              const ok = await confirmDialog({
                                title: 'Hủy lịch bài viết',
                                message: 'Bài viết sẽ chuyển sang trạng thái Đã hủy và không được gửi lên Facebook.',
                                confirmLabel: 'Hủy lịch',
                                danger: true,
                              });
                              if (!ok) return;
                              p.status = 'canceled';
                              p.time = '';
                              savePosts();
                              emit('all');
                            },
                          })
                        : null,
                    ])),
                  ]);
                })),
              ])
            )
          : emptyState({
              title: 'Chưa có bài viết trong lịch',
              description: 'Soạn bài viết hoặc chọn bộ lọc khác để hiển thị lịch đăng.',
              actionLabel: 'Đi tới Soạn thảo',
              onAction: () => navigate('composer'),
            })
      )
    );
  } else {
    // Monthly Calendar Grid
    const year = cal.year;
    const month = cal.month;
    const firstDay = new Date(year, month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Mon = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayIso = fmtDate(new Date());

    const byDate = new Map();
    for (const p of filtered) {
      if (!p.time) continue;
      const d = p.time.slice(0, 10);
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d).push(p);
    }

    const grid = el('div', { className: 'calendar-grid' }, [
      ...['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => el('div', { className: 'cal-dow', text: d })),
    ]);

    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - startWeekday + 1;
      const cellDate = new Date(year, month, dayNum);
      const iso = fmtDate(cellDate);
      const inMonth = dayNum >= 1 && dayNum <= daysInMonth;
      const dayPosts = byDate.get(iso) || [];

      grid.appendChild(
        el('div', { className: `cal-cell${inMonth ? '' : ' other'}${iso === todayIso ? ' today' : ''}` }, [
          el('div', { className: 'cal-day', text: String(cellDate.getDate()) }),
          ...dayPosts.slice(0, 3).map((p) => {
            const st = getPostStatusMeta(p);
            const cls = st.key === 'published' || st.key === 'scheduled_meta' ? 'done' : st.key === 'failed' ? 'failed' : st.tone === 'warn' ? 'warn' : '';
            return el('button', {
              type: 'button',
              className: `cal-item ${cls}`,
              title: `${fmtDateTimeVN(p.time)} — ${p.text}`,
              text: `${p.time.slice(11, 16)} ${(p.text || 'Ảnh').replace(/\s+/g, ' ').slice(0, 20)}`,
              onClick: () => navigate('composer'),
            });
          }),
          dayPosts.length > 3 ? el('div', { className: 'field-help', text: `+${dayPosts.length - 3} bài nữa` }) : null,
        ])
      );
    }

    root.appendChild(
      el('div', { className: 'panel' }, [
        el('div', { className: 'calendar-header' }, [
          el('h2', { className: 'panel-title', text: `Tháng ${month + 1} / ${year}` }),
          el('div', { className: 'row', style: 'gap:6px;' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: '← Tháng trước',
              onClick: () => {
                if (cal.month === 0) {
                  cal.month = 11;
                  cal.year--;
                } else cal.month--;
                emit('calendar');
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Hôm nay',
              onClick: () => {
                const now = new Date();
                cal.year = now.getFullYear();
                cal.month = now.getMonth();
                emit('calendar');
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Tháng sau →',
              onClick: () => {
                if (cal.month === 11) {
                  cal.month = 0;
                  cal.year++;
                } else cal.month++;
                emit('calendar');
              },
            }),
          ]),
        ]),
        grid,
      ])
    );
  }

  return root;
}
