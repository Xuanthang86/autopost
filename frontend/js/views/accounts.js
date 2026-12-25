import { state, logActivity, emit } from '../state.js';
import { connectByToken, loginWithFacebook, verifyPageConnection, loadFacebookSDK } from '../services/facebookService.js';
import { el, fmtDateTimeVN, icon } from '../utils.js';
import { pageHeader, toast, emptyState, confirmDialog } from '../components/ui.js';

function mergeConnectedPages(incoming) {
  const prevSel = new Set(state.pages.filter((p) => p.selected).map((p) => p.id));
  const map = new Map(state.pages.map((p) => [p.id, p]));
  incoming.forEach((pg, idx) => {
    const existing = map.get(pg.id);
    map.set(pg.id, {
      ...existing,
      ...pg,
      selected: prevSel.size ? prevSel.has(pg.id) || pg.selected : idx === 0 || pg.selected,
    });
  });
  state.pages = [...map.values()];
  if (state.pages.length && !state.pages.some((p) => p.selected)) state.pages[0].selected = true;
}

export function renderAccounts({ mode = 'connect', navigate }) {
  const root = el('div');
  const isPagesOnly = mode === 'pages';

  root.appendChild(
    pageHeader({
      title: isPagesOnly ? 'Quản lý Fanpage' : 'Kết nối tài khoản Facebook',
      subtitle: isPagesOnly
        ? 'Chọn Fanpage đích để đăng bài, kiểm tra quyền truy cập hoặc ngắt kết nối an toàn.'
        : 'Quy trình 5 bước đơn giản để kết nối và chọn Fanpage. Access Token chỉ giữ trong bộ nhớ phiên làm việc hiện tại.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn',
          onClick: () => navigate(isPagesOnly ? 'connect' : 'pages'),
        }, isPagesOnly ? 'Thêm kết nối mới' : 'Xem danh sách Fanpage'),
      ],
    })
  );

  // 5-Step Progress Indicator on Connect View
  if (!isPagesOnly) {
    const hasPages = state.pages.length > 0;
    const hasSelected = state.pages.some((p) => p.selected);
    const steps = [
      ['1. Chọn phương thức', 'Facebook Login hoặc Token', true],
      ['2. Kiểm tra quyền', 'pages_show_list, manage_posts', hasPages],
      ['3. Danh sách Fanpage', `${state.pages.length} trang tìm thấy`, hasPages],
      ['4. Chọn Fanpage đích', `${state.pages.filter((p) => p.selected).length} trang đã chọn`, hasSelected],
      ['5. Sẵn sàng đăng', 'Tạo bài & lên lịch', hasSelected],
    ];
    root.appendChild(
      el(
        'div',
        { className: 'steps-bar' },
        steps.map(([title, desc, done], idx) =>
          el('div', { className: `step-cell${done ? ' done' : idx === 0 ? ' active' : ''}` }, [
            el('strong', { text: title }),
            el('span', { text: desc }),
          ])
        )
      )
    );
  }

  // Connection Methods Panel
  if (!isPagesOnly) {
    const statusBox = el('div', { className: 'notice', hidden: true });
    const pidInput = el('input', {
      type: 'text',
      placeholder: 'Page ID (có thể để trống nếu dán Token tài khoản)',
      autocomplete: 'off',
    });
    const tokInput = el('input', {
      type: 'password',
      placeholder: 'Dán Access Token (được ẩn để bảo mật)',
      autocomplete: 'off',
    });
    const connectBtn = el('button', { type: 'button', className: 'btn btn-primary' }, [
      icon('link', 15),
      'Kiểm tra & kết nối',
    ]);

    const showStatus = (msg, tone = 'info') => {
      statusBox.hidden = false;
      statusBox.className = `notice ${tone}`;
      statusBox.textContent = msg;
    };

    connectBtn.addEventListener('click', async () => {
      const token = tokInput.value.trim();
      const pageId = pidInput.value.trim();
      if (!token) {
        showStatus('Vui lòng dán Access Token trước khi bấm Kiểm tra & kết nối.', 'bad');
        return;
      }
      connectBtn.disabled = true;
      showStatus('Đang kiểm tra quyền truy cập và tải danh sách Fanpage…', 'info');
      try {
        const list = await connectByToken({ token, pageId });
        mergeConnectedPages(list);
        tokInput.value = ''; // Clear input immediately so token isn't lingering in DOM
        logActivity('facebook', `Đã kết nối ${list.length} Fanpage`, list.map((x) => x.name).join(', '), 'ok');
        toast(`Đã kết nối ${list.length} Fanpage thành công.`, 'ok');
        emit('pages');
      } catch (err) {
        showStatus(err?.message || 'Chưa kết nối được Facebook.', 'bad');
        logActivity('facebook', 'Kết nối Facebook thất bại', err?.message || '', 'bad');
      } finally {
        connectBtn.disabled = false;
      }
    });

    const fbLoginBtn = el('button', { type: 'button', className: 'btn btn-primary' }, [
      icon('link', 15),
      'Đăng nhập 1 chạm bằng Facebook',
    ]);
    const loginMsg = el('p', { className: 'field-help', text: '' });

    if (state.settings.metaAppId) {
      loadFacebookSDK(state.settings.metaAppId);
    }

    fbLoginBtn.addEventListener('click', async () => {
      fbLoginBtn.disabled = true;
      loginMsg.textContent = 'Đang mở cửa sổ đăng nhập Facebook…';
      try {
        const list = await loginWithFacebook({
          appId: state.settings.metaAppId,
          configId: state.settings.metaCfgId,
        });
        mergeConnectedPages(list);
        logActivity('facebook', `Đăng nhập Facebook thành công (${list.length} Fanpage)`, '', 'ok');
        toast(`Đã kết nối ${list.length} Fanpage từ Facebook Login.`, 'ok');
        emit('pages');
      } catch (err) {
        loginMsg.textContent = err?.message || 'Không đăng nhập được Facebook.';
        toast(err?.message || 'Không đăng nhập được Facebook.', 'bad');
      } finally {
        fbLoginBtn.disabled = false;
      }
    });

    root.appendChild(
      el('div', { className: 'grid-2', style: 'margin-bottom:16px;' }, [
        el('div', { className: 'panel' }, [
          el('div', { className: 'panel-head' }, [
            el('div', {}, [
              el('h2', { className: 'panel-title', text: 'Kết nối bằng Access Token' }),
              el('p', { className: 'panel-desc', text: 'Khuyên dùng System User token hoặc Graph API Explorer.' }),
            ]),
          ]),
          el('div', { className: 'stack' }, [
            el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Page ID (tùy chọn)' }),
              pidInput,
            ]),
            el('label', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Access Token' }),
              tokInput,
              el('span', {
                className: 'field-help',
                text: 'Không lưu token trên máy chủ hay LocalStorage. Cần quyền tối thiểu: pages_show_list, pages_manage_posts.',
              }),
            ]),
            el('div', { className: 'row' }, [
              connectBtn,
              el('a', {
                href: 'https://developers.facebook.com/tools/explorer/',
                target: '_blank',
                rel: 'noopener noreferrer',
                className: 'btn',
                text: 'Mở Graph Explorer',
              }),
            ]),
            statusBox,
          ]),
        ]),
        el('div', { className: 'panel' }, [
          el('div', { className: 'panel-head' }, [
            el('div', {}, [
              el('h2', { className: 'panel-title', text: 'Đăng nhập 1 chạm bằng Facebook' }),
              el('p', { className: 'panel-desc', text: 'Yêu cầu website chạy qua HTTPS và đã gắn Meta App ID.' }),
            ]),
          ]),
          el('div', { className: 'stack' }, [
            el('div', {
              className: 'notice info',
              text: state.settings.metaAppId
                ? `Đã cấu hình Meta App ID: ${state.settings.metaAppId}. Nhấn nút bên dưới để chọn Fanpage trực tiếp.`
                : 'Chưa cấu hình Meta App ID trong config.js. Bạn vẫn có thể dùng ngay kết nối bằng Access Token ở cột bên trái.',
            }),
            el('div', { className: 'row' }, [fbLoginBtn]),
            loginMsg,
            el('p', { className: 'field-help' }, [
              'Xem hướng dẫn tạo System User tại ',
              el('a', {
                href: 'https://business.facebook.com/settings/system-users',
                target: '_blank',
                rel: 'noopener noreferrer',
                text: 'Meta Business Suite',
              }),
              ' để có token dài hạn.',
            ]),
          ]),
        ]),
      ])
    );
  }

  // Connected Fanpages List Panel
  const pagesPanel = el('div', { className: 'panel' }, [
    el('div', { className: 'panel-head' }, [
      el('div', {}, [
        el('h2', {
          className: 'panel-title',
          text: `Danh sách Fanpage đã kết nối (${state.pages.filter((p) => p.selected).length}/${state.pages.length} đã chọn)`,
        }),
        el('p', { className: 'panel-desc', text: 'Access Token luôn được ẩn hoàn toàn. Bạn có thể chọn nhiều trang để đăng cùng lúc.' }),
      ]),
      state.pages.length
        ? el('div', { className: 'row' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Chọn tất cả',
              onClick: () => {
                state.pages.forEach((p) => (p.selected = true));
                emit('pages');
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Bỏ chọn',
              onClick: () => {
                state.pages.forEach((p) => (p.selected = false));
                emit('pages');
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm btn-danger',
              text: 'Ngắt hết kết nối',
              onClick: async () => {
                const ok = await confirmDialog({
                  title: 'Ngắt kết nối toàn bộ Fanpage',
                  message: 'Tất cả Access Token trong phiên làm việc hiện tại sẽ bị xóa khỏi bộ nhớ.',
                  confirmLabel: 'Ngắt kết nối',
                  danger: true,
                });
                if (!ok) return;
                state.pages = [];
                logActivity('facebook', 'Đã ngắt kết nối tất cả Fanpage', '', 'info');
                emit('pages');
              },
            }),
          ])
        : null,
    ]),
    state.pages.length
      ? el(
          'div',
          {},
          state.pages.map((pg) =>
            el('div', { className: 'page-row' }, [
              el('div', { className: 'page-row-info' }, [
                el('label', { className: 'chk' }, [
                  el('input', {
                    type: 'checkbox',
                    checked: Boolean(pg.selected),
                    'aria-label': `Chọn ${pg.name}`,
                    onChange: (e) => {
                      pg.selected = e.target.checked;
                      emit('pages');
                    },
                  }),
                ]),
                pg.picture
                  ? el('img', { src: pg.picture, alt: pg.name, className: 'page-avatar', referrerPolicy: 'no-referrer' })
                  : el('span', { className: 'page-avatar', text: (pg.name || 'F').slice(0, 1).toUpperCase() }),
                el('div', { style: 'min-width:0;' }, [
                  el('div', { text: pg.name, style: 'font-weight:600;color:var(--ink);' }),
                  el('div', { className: 'meta-line' }, [
                    el('span', { className: 'mono', text: `ID: ${pg.id}` }),
                    el('span', { className: 'meta-sep', text: '·' }),
                    el('span', {
                      className: `status-text ${/lỗi|hết hạn/i.test(pg.tokenStatus || '') ? 'bad' : 'ok'}`,
                      text: pg.tokenStatus || 'Đã kết nối',
                    }),
                    pg.connectedAt ? el('span', { className: 'meta-sep', text: '·' }) : null,
                    pg.connectedAt ? el('span', { text: `Kết nối ${fmtDateTimeVN(pg.connectedAt)}` }) : null,
                  ]),
                  el('div', {
                    className: 'meta-line',
                    text: `Quyền: ${(pg.permissions || []).slice(0, 4).join(', ') || 'CREATE_CONTENT'} · Token: ••••••••••`,
                  }),
                ]),
              ]),
              el('div', { className: 'row' }, [
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  onClick: async (e) => {
                    const btn = e.currentTarget;
                    btn.disabled = true;
                    try {
                      const info = await verifyPageConnection(pg);
                      Object.assign(pg, info);
                      toast(`Token của "${pg.name}" đang hoạt động tốt.`, 'ok');
                      emit('pages');
                    } catch (err) {
                      pg.tokenStatus = 'Lỗi / Hết hạn';
                      toast(`${pg.name}: ${err?.message || 'Token không hợp lệ.'}`, 'bad');
                      emit('pages');
                    } finally {
                      btn.disabled = false;
                    }
                  },
                }, [icon('refresh', 14), 'Kiểm tra quyền']),
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm btn-danger',
                  text: 'Ngắt kết nối',
                  onClick: () => {
                    state.pages = state.pages.filter((x) => x.id !== pg.id);
                    logActivity('facebook', `Đã ngắt kết nối "${pg.name}"`, '', 'info');
                    emit('pages');
                  },
                }),
              ]),
            ])
          )
        )
      : emptyState({
          title: 'Chưa có Fanpage nào được kết nối',
          description: 'Kết nối bằng Access Token hoặc Facebook Login để bắt đầu hẹn giờ và đăng bài tự động.',
          actionLabel: isPagesOnly ? 'Đi tới Kết nối tài khoản' : undefined,
          onAction: isPagesOnly ? () => navigate('connect') : undefined,
        }),
  ]);

  root.appendChild(pagesPanel);
  return root;
}
