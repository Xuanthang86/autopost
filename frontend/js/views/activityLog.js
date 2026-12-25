import { state, emit } from '../state.js';
import { el, fmtDateTimeVN } from '../utils.js';
import { pageHeader, emptyState, confirmDialog, toast } from '../components/ui.js';

let filterCat = 'all';
let searchTerm = '';

const CAT_LABELS = {
  all: 'Tất cả',
  facebook: 'Facebook',
  post: 'Bài viết',
  ai: 'AI',
  media: 'Hình ảnh',
  schedule: 'Lịch đăng',
  system: 'Hệ thống',
};

export function renderActivityLog() {
  const root = el('div');

  root.appendChild(
    pageHeader({
      title: 'Lịch sử hoạt động',
      subtitle: 'Ghi nhận các thao tác kết nối Fanpage, tạo bài, biên tập AI, tải ảnh và kết quả gửi lịch.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          disabled: !state.activity.length,
          text: 'Xóa lịch sử',
          onClick: async () => {
            const ok = await confirmDialog({
              title: 'Xóa toàn bộ lịch sử hoạt động',
              message: 'Các dòng nhật ký trên trình duyệt sẽ bị xóa. Bài viết và ảnh không bị ảnh hưởng.',
              confirmLabel: 'Xóa lịch sử',
              danger: true,
            });
            if (!ok) return;
            state.activity = [];
            try {
              localStorage.removeItem('autopost_activity_v1');
            } catch {}
            toast('Đã xóa lịch sử hoạt động.', 'info');
            emit('activity');
          },
        }),
      ],
    })
  );

  root.appendChild(
    el('div', { className: 'filter-bar' }, [
      el('label', { className: 'filter-field' }, [
        el('span', { className: 'field-label', text: 'Nhóm:' }),
        el(
          'select',
          {
            value: filterCat,
            'aria-label': 'Lọc hoạt động theo nhóm',
            onChange: (e) => {
              filterCat = e.target.value;
              emit('activity');
            },
          },
          Object.entries(CAT_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: filterCat === k, text: lbl })
          )
        ),
      ]),
      el('input', {
        type: 'search',
        className: 'filter-search',
        value: searchTerm,
        placeholder: 'Tìm thao tác…',
        'aria-label': 'Tìm thao tác trong lịch sử',
        onInput: (e) => {
          searchTerm = e.target.value;
          emit('activity');
        },
      }),
    ])
  );

  const q = searchTerm.trim().toLowerCase();
  const rows = state.activity.filter((item) => {
    if (filterCat !== 'all' && item.category !== filterCat) return false;
    if (q && !`${item.title} ${item.detail}`.toLowerCase().includes(q)) return false;
    return true;
  });

  if (!rows.length) {
    root.appendChild(
      el('div', { className: 'panel' },
        emptyState({
          title: 'Chưa có lịch sử phù hợp',
          description: 'Mọi hoạt động thực tế trong quá trình sử dụng Autopost sẽ tự động được ghi lại tại đây.',
        })
      )
    );
    return root;
  }

  root.appendChild(
    el('div', { className: 'panel', style: 'padding:0;overflow:hidden;' },
      el('div', { className: 'table-wrap' },
        el('table', { className: 'data-table' }, [
          el('thead', {}, el('tr', {}, [
            el('th', { text: 'Thời gian' }),
            el('th', { text: 'Nhóm' }),
            el('th', { text: 'Hoạt động' }),
            el('th', { text: 'Trạng thái' }),
          ])),
          el('tbody', {}, rows.map((item) =>
            el('tr', {}, [
              el('td', { className: 'mono', style: 'white-space:nowrap;', text: fmtDateTimeVN(item.at) }),
              el('td', { text: CAT_LABELS[item.category] || item.category }),
              el('td', {}, [
                el('div', { text: item.title, style: 'font-weight:500;' }),
                item.detail ? el('div', { text: item.detail, style: 'font-size:12px;color:var(--ink-muted);margin-top:2px;' }) : null,
              ]),
              el('td', {}, el('span', {
                className: `status-text ${item.tone === 'ok' ? 'ok' : item.tone === 'bad' ? 'bad' : item.tone === 'warn' ? 'warn' : 'info'}`,
                text: item.tone === 'ok' ? 'Thành công' : item.tone === 'bad' ? 'Lỗi' : item.tone === 'warn' ? 'Lưu ý' : 'Thông tin',
              })),
            ])
          )),
        ])
      )
    )
  );

  return root;
}
