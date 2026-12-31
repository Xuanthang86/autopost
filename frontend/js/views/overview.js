import { state, computeStats } from '../state.js';
import { el, fmtDateTimeVN, getPostStatusMeta, icon, AI_LABELS } from '../utils.js';
import { pageHeader, emptyState } from '../components/ui.js';

export function renderOverview({ navigate }) {
  const stats = computeStats();
  const root = el('div');

  root.appendChild(
    pageHeader({
      title: 'Trang chủ',
      subtitle: 'Theo dõi số liệu thực tế về Fanpage, nội dung đã chuẩn bị, lịch đăng và trạng thái kết nối dịch vụ.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn',
          onClick: () => navigate('connect'),
        }, [icon('link', 15), 'Kết nối Fanpage']),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => navigate('composer'),
        }, [icon('plus', 15), 'Soạn bài mới']),
      ],
    })
  );

  // Real KPI Strip (zero fabricated metrics)
  root.appendChild(
    el('div', { className: 'kpi-strip' }, [
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Fanpage đang kết nối' }),
        el('span', { className: 'kpi-value', text: String(stats.pagesConnected) }),
        el('span', { className: 'kpi-hint', text: `Đang chọn ${stats.pagesSelected} trang` }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Tổng bài viết' }),
        el('span', { className: 'kpi-value', text: String(stats.totalPosts) }),
        el('span', { className: 'kpi-hint', text: `${stats.drafts} bản nháp · ${stats.mediaCount} ảnh` }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Chờ gửi / Đã hẹn giờ' }),
        el('span', { className: 'kpi-value warn', text: String(stats.queued + stats.scheduledMeta) }),
        el('span', { className: 'kpi-hint', text: `${stats.scheduledMeta} trên Facebook` }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Đã đăng thành công' }),
        el('span', { className: 'kpi-value ok', text: String(stats.published) }),
        el('span', { className: 'kpi-hint', text: 'Từ phiên lưu cục bộ' }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Đăng thất bại' }),
        el('span', { className: `kpi-value${stats.failed ? ' bad' : ''}`, text: String(stats.failed) }),
        el('span', { className: 'kpi-hint', text: stats.failed ? 'Cần kiểm tra lại' : 'Không có lỗi' }),
      ]),
    ])
  );

  // Quick Actions Panel
  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:12px;' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: 'Thao tác nhanh' }),
          el('p', { className: 'panel-desc', text: 'Chọn nhanh công việc bạn cần thực hiện.' }),
        ]),
      ]),
      el('div', { className: 'row' }, [
        el('button', { type: 'button', className: 'btn', onClick: () => navigate('composer') }, [icon('edit', 15), 'Soạn & tách bài hàng loạt']),
        el('button', { type: 'button', className: 'btn', onClick: () => navigate('flowers') }, [icon('flower', 15), 'Đăng theo danh mục hoa']),
        el('button', { type: 'button', className: 'btn', onClick: () => navigate('ai') }, [icon('spark', 15), 'Biên tập bằng AI']),
        el('button', { type: 'button', className: 'btn', onClick: () => navigate('calendar') }, [icon('calendar', 15), 'Lên lịch đăng bài']),
        el('button', { type: 'button', className: 'btn', onClick: () => navigate('media') }, [icon('image', 15), 'Quản lý thư viện ảnh']),
      ]),
    ])
  );

  // 2-Column Overview Content
  const upcoming = state.posts
    .filter((p) => p.status !== 'canceled' && !p.ref && (p.time || p.now) && (p.status === 'queued' || p.status === 'scheduled_meta'))
    .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
    .slice(0, 6);

  const upcomingPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-head' }, [
      el('h2', { className: 'panel-title', text: 'Lịch đăng sắp tới' }),
      el('button', { type: 'button', className: 'btn btn-sm', text: 'Xem lịch', onClick: () => navigate('calendar') }),
    ]),
    upcoming.length
      ? el(
          'div',
          { className: 'table-wrap' },
          el('table', { className: 'data-table' }, [
            el('thead', {}, el('tr', {}, [
              el('th', { text: 'Nội dung' }),
              el('th', { text: 'Thời gian' }),
              el('th', { text: 'Trạng thái' }),
            ])),
            el(
              'tbody',
              {},
              upcoming.map((p) => {
                const st = getPostStatusMeta(p);
                return el('tr', {}, [
                  el('td', {
                    text: (p.text || '(Chỉ có hình ảnh)').replace(/\s+/g, ' ').slice(0, 70) + ((p.text || '').length > 70 ? '…' : ''),
                  }),
                  el('td', { className: 'mono', text: p.now ? 'Đăng ngay' : fmtDateTimeVN(p.time) || '—' }),
                  el('td', {}, el('span', { className: `status-text ${st.tone}`, text: st.label })),
                ]);
              })
            ),
          ])
        )
      : emptyState({
          title: 'Chưa có bài viết nào được hẹn giờ',
          description: 'Hãy thêm bài viết trong mục Soạn thảo rồi xếp lịch để theo dõi lịch đăng tại đây.',
          actionLabel: 'Mở lịch đăng bài',
          onAction: () => navigate('calendar'),
        }),
  ]);

  const servicePanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-head' }, [
      el('h2', { className: 'panel-title', text: 'Trạng thái dịch vụ' }),
      el('button', { type: 'button', className: 'btn btn-sm', text: 'Cài đặt', onClick: () => navigate('settings') }),
    ]),
    el('div', { className: 'stack' }, [
      el('div', { className: 'row-between', style: 'padding:8px 0;border-bottom:1px solid var(--border);' }, [
        el('div', {}, [
          el('div', { text: 'Facebook Graph API', style: 'font-weight:500;' }),
          el('div', {
            className: 'meta-line',
            text: stats.pagesConnected ? `Đã kết nối ${stats.pagesConnected} Fanpage (phiên hiện tại)` : 'Chưa kết nối Fanpage nào',
          }),
        ]),
        el('span', {
          className: `status-text ${stats.pagesConnected ? 'ok' : 'warn'}`,
          text: stats.pagesConnected ? 'Sẵn sàng' : 'Chưa kết nối',
        }),
      ]),
      ...['gemini', 'openai', 'claude'].map((prov) => {
        const ready = state.aiStatus ? Boolean(state.aiStatus[prov]) : null;
        return el('div', { className: 'row-between', style: 'padding:8px 0;border-bottom:1px solid var(--border);' }, [
          el('div', {}, [
            el('div', { text: AI_LABELS[prov], style: 'font-weight:500;' }),
            el('div', {
              className: 'meta-line',
              text: state.aiModels?.[prov] ? `Mô hình: ${state.aiModels[prov]}` : 'Dịch vụ biên tập AI máy chủ',
            }),
          ]),
          el('span', {
            className: `status-text ${ready === true ? 'ok' : ready === false ? 'mute' : 'info'}`,
            text: ready === true ? 'Đã cấu hình' : ready === false ? 'Chưa đặt khóa' : 'Đang kiểm tra…',
          }),
        ]);
      }),
      el('div', { className: 'row-between', style: 'padding:8px 0;' }, [
        el('div', {}, [
          el('div', { text: 'Lưu trữ cục bộ (trình duyệt)', style: 'font-weight:500;' }),
          el('div', { className: 'meta-line', text: 'Nội dung (localStorage) · Ảnh (IndexedDB)' }),
        ]),
        el('span', { className: 'status-text ok', text: 'Hoạt động' }),
      ]),
    ]),
  ]);

  root.appendChild(el('div', { className: 'grid-2', style: 'margin-bottom:16px;' }, [upcomingPanel, servicePanel]));

  // Recent Activity
  const recent = state.activity.slice(0, 8);
  root.appendChild(
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { className: 'panel-title', text: 'Hoạt động gần đây' }),
        el('button', { type: 'button', className: 'btn btn-sm', text: 'Xem tất cả', onClick: () => navigate('activity') }),
      ]),
      recent.length
        ? el(
            'div',
            { className: 'stack', style: 'gap:0;' },
            recent.map((item) =>
              el('div', { className: 'row-between', style: 'padding:10px 0;border-bottom:1px solid var(--surface-hover);' }, [
                el('div', {}, [
                  el('div', { text: item.title, style: 'font-size:13.5px;font-weight:500;' }),
                  item.detail ? el('div', { text: item.detail, style: 'font-size:12.5px;color:var(--ink-muted);' }) : null,
                ]),
                el('span', { className: 'mono', text: fmtDateTimeVN(item.at), style: 'font-size:12px;color:var(--ink-muted);white-space:nowrap;' }),
              ])
            )
          )
        : el('p', { text: 'Chưa có hoạt động nào được ghi nhận. Mọi thao tác kết nối, biên tập và gửi bài sẽ hiển thị tại đây.', style: 'font-size:13.5px;color:var(--ink-muted);' }),
    ])
  );

  return root;
}
