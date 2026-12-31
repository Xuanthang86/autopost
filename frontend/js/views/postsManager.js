import { state, createPost, savePosts, logActivity, emit } from '../state.js';
import { el, fmtDateTimeVN, getPostStatusMeta } from '../utils.js';
import { pageHeader, emptyState, toast, confirmDialog } from '../components/ui.js';
import { openSendConfirmation, previewPostModal } from '../services/publishRunner.js';

export function renderPostsManager({ defaultTab = 'all', navigate }) {
  const root = el('div');
  const activeTab = state.manager.tab || defaultTab;

  const isDraftView = defaultTab === 'draft';
  root.appendChild(
    pageHeader({
      title: isDraftView ? 'Bản nháp' : 'Lịch sử đăng bài',
      subtitle: isDraftView
        ? 'Các bài viết nháp chờ duyệt trước khi xếp lịch hoặc gửi lên Facebook.'
        : 'Quản lý toàn bộ bài đã đăng thành công, đã lên lịch trên Facebook, thất bại hoặc đã hủy.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          text: 'Soạn bài mới',
          onClick: () => navigate('composer'),
        }),
      ],
    })
  );

  const tabs = [
    ['all', 'Tất cả'],
    ['draft', 'Bản nháp'],
    ['queued', 'Chờ gửi'],
    ['scheduled_meta', 'Đã lên lịch FB'],
    ['published', 'Đã đăng'],
    ['failed', 'Thất bại'],
    ['canceled', 'Đã hủy'],
  ];

  root.appendChild(
    el('div', { className: 'filter-bar' }, [
      el('label', { className: 'filter-field' }, [
        el('span', { className: 'field-label', text: 'Trạng thái:' }),
        el(
          'select',
          {
            value: activeTab,
            'aria-label': 'Lọc bài viết theo trạng thái',
            onChange: (e) => {
              state.manager.tab = e.target.value;
              emit('manager');
            },
          },
          tabs.map(([key, label]) =>
            el('option', { value: key, selected: activeTab === key, text: label })
          )
        ),
      ]),
      el('input', {
        type: 'search',
        className: 'filter-search',
        value: state.manager.search,
        placeholder: 'Tìm nội dung…',
        'aria-label': 'Tìm nội dung bài viết',
        onInput: (e) => {
          state.manager.search = e.target.value;
          emit('manager');
        },
      }),
    ])
  );

  const q = state.manager.search.trim().toLowerCase();
  const list = state.posts.filter((p) => {
    const st = getPostStatusMeta(p);
    if (activeTab !== 'all' && st.key !== activeTab) return false;
    if (q && !(p.text || '').toLowerCase().includes(q)) return false;
    return true;
  });

  if (!list.length) {
    root.appendChild(
      el('div', { className: 'panel' },
        emptyState({
          title: 'Không có bài viết nào ở trạng thái này',
          description: 'Các bài viết được lưu trên trình duyệt sẽ tự động xuất hiện khi có thay đổi trạng thái.',
          actionLabel: 'Mở Soạn thảo',
          onAction: () => navigate('composer'),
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
            el('th', { text: 'Nội dung' }),
            el('th', { text: 'Ảnh' }),
            el('th', { text: 'Thời gian' }),
            el('th', { text: 'Trạng thái' }),
            el('th', { text: 'Thao tác' }),
          ])),
          el('tbody', {}, list.map((p) => {
            const st = getPostStatusMeta(p);
            return el('tr', {}, [
              el('td', {}, [
                el('div', { text: (p.text || '(Không có chữ)').replace(/\s+/g, ' ').slice(0, 90), style: 'font-weight:500;' }),
                p.msg ? el('div', { text: p.msg, style: 'font-size:12px;color:var(--ink-muted);margin-top:2px;' }) : null,
              ]),
              el('td', { className: 'mono', text: String(p.fileIds?.length || 0) }),
              el('td', { className: 'mono', style: 'white-space:nowrap;' }, p.now ? 'Đăng ngay' : fmtDateTimeVN(p.time) || '—'),
              el('td', {}, el('span', { className: `status-text ${st.tone}`, text: st.label, title: st.reason || '' })),
              el('td', {}, el('div', { className: 'table-actions' }, [
                el('button', { type: 'button', className: 'btn btn-sm', text: 'Xem trước', onClick: () => previewPostModal(p) }),
                st.key === 'failed'
                  ? el('button', {
                      type: 'button',
                      className: 'btn btn-sm btn-primary',
                      text: 'Thử lại',
                      onClick: () => openSendConfirmation({ postsToSend: [p], navigate }),
                    })
                  : null,
                st.key === 'canceled'
                  ? el('button', {
                      type: 'button',
                      className: 'btn btn-sm',
                      text: 'Khôi phục nháp',
                      onClick: () => {
                        p.status = 'draft';
                        p.done = false;
                        savePosts();
                        logActivity('post', 'Đã khôi phục bài viết về bản nháp', '', 'info');
                        emit('all');
                      },
                    })
                  : null,
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: 'Tạo bản sao',
                  onClick: () => {
                    state.posts.push(createPost({ text: p.text, fileIds: [...(p.fileIds || [])], draft: true, status: 'draft' }));
                    savePosts();
                    toast('Đã nhân bản thành bản nháp mới.', 'ok');
                    emit('all');
                  },
                }),
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm btn-danger',
                  text: 'Xóa',
                  onClick: async () => {
                    const ok = await confirmDialog({
                      title: 'Xóa bài viết',
                      message: 'Hành động này sẽ xóa bài viết khỏi bộ nhớ cục bộ.',
                      confirmLabel: 'Xóa',
                      danger: true,
                    });
                    if (!ok) return;
                    state.posts = state.posts.filter((x) => x.id !== p.id);
                    savePosts();
                    emit('all');
                  },
                }),
              ])),
            ]);
          })),
        ])
      )
    )
  );

  return root;
}
