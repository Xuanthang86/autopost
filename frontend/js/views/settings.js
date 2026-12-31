import {
  state,
  saveSettings,
  exportBackupJson,
  importBackupJson,
  clearAllLocalData,
  emit,
} from '../state.js';
import { el, AI_LABELS, AI_ENV_NAMES, icon } from '../utils.js';
import { pageHeader, confirmDialog, toast } from '../components/ui.js';

export function renderSettings({ navigate }) {
  const root = el('div');

  root.appendChild(
    pageHeader({
      title: 'Cài đặt',
      subtitle: 'Tùy chỉnh mặc định cho lịch đăng, giao diện, thông báo, sao lưu dữ liệu và xem trạng thái cấu hình máy chủ.',
    })
  );

  // General & Timing & UI Settings
  root.appendChild(
    el('div', { className: 'grid-2', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { className: 'panel-title', text: 'Thời gian & giao diện' }),
        ]),
        el('div', { className: 'stack' }, [
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Khung giờ mặc định' }),
            el('input', {
              type: 'text',
              value: state.settings.defaultHours,
              onInput: (e) => {
                state.settings.defaultHours = e.target.value;
                saveSettings();
              },
            }),
          ]),
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Mật độ hiển thị giao diện' }),
            el('select', {
              value: state.settings.density,
              onChange: (e) => {
                state.settings.density = e.target.value;
                saveSettings();
                toast('Đã cập nhật mật độ hiển thị.', 'ok');
              },
            }, [
              el('option', { value: 'comfortable', selected: state.settings.density !== 'compact', text: 'Tiêu chuẩn (thoáng dễ đọc)' }),
              el('option', { value: 'compact', selected: state.settings.density === 'compact', text: 'Thu gọn (quản lý nhiều bài)' }),
            ]),
          ]),
          el('label', { className: 'chk' }, [
            el('input', {
              type: 'checkbox',
              checked: state.settings.toastEnabled !== false,
              onChange: (e) => {
                state.settings.toastEnabled = e.target.checked;
                saveSettings();
              },
            }),
            'Hiện thông báo nhanh (toast) ở góc màn hình',
          ]),
        ]),
      ]),

      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { className: 'panel-title', text: 'Cấu hình AI (phía máy chủ)' }),
        ]),
        el('p', {
          className: 'field-help',
          style: 'margin-bottom:12px;',
          text: 'API Key được bảo vệ hoàn toàn trên máy chủ qua biến môi trường (Settings > Secrets). Website không lưu hoặc hiển thị khóa API tại trình duyệt.',
        }),
        el('div', { className: 'stack', style: 'gap:8px;' },
          ['gemini', 'openai', 'claude'].map((p) => {
            const ok = state.aiStatus ? Boolean(state.aiStatus[p]) : null;
            return el('div', { className: 'row-between', style: 'padding:8px 0;border-bottom:1px solid var(--surface-hover);' }, [
              el('div', {}, [
                el('div', { text: AI_LABELS[p], style: 'font-weight:500;' }),
                el('div', { className: 'mono', text: AI_ENV_NAMES[p], style: 'font-size:12px;color:var(--ink-muted);' }),
              ]),
              el('span', {
                className: `status-text ${ok === true ? 'ok' : ok === false ? 'mute' : 'info'}`,
                text: ok === true ? 'Đã cấu hình' : ok === false ? 'Chưa thiết lập' : 'Đang kiểm tra',
              }),
            ]);
          })
        ),
        el('div', { className: 'field', style: 'margin-top:12px;' }, [
          el('span', { className: 'field-label', text: 'Nhà cung cấp AI mặc định' }),
          el('select', {
            value: state.settings.aiProvider,
            onChange: (e) => {
              state.settings.aiProvider = e.target.value;
              saveSettings();
              toast(`Đã đặt mặc định: ${AI_LABELS[e.target.value]}.`, 'ok');
            },
          }, [
            el('option', { value: 'gemini', selected: state.settings.aiProvider === 'gemini', text: 'Google Gemini' }),
            el('option', { value: 'openai', selected: state.settings.aiProvider === 'openai', text: 'OpenAI (ChatGPT)' }),
            el('option', { value: 'claude', selected: state.settings.aiProvider === 'claude', text: 'Anthropic (Claude)' }),
          ]),
        ]),
      ]),
    ])
  );

  // Facebook Config & Backup/Restore
  const q = new URLSearchParams(window.location.search);
  const showAdminShare = q.has('admin');
  const appIdInp = el('input', {
    type: 'text',
    value: state.settings.metaAppId,
    placeholder: 'Meta App ID (từ config.js)',
    onInput: (e) => {
      state.settings.metaAppId = e.target.value.trim();
      saveSettings();
    },
  });
  const cfgIdInp = el('input', {
    type: 'text',
    value: state.settings.metaCfgId,
    placeholder: 'Config ID (tùy chọn)',
    onInput: (e) => {
      state.settings.metaCfgId = e.target.value.trim();
      saveSettings();
    },
  });

  root.appendChild(
    el('div', { className: 'grid-2', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { className: 'panel-title', text: 'Cấu hình Facebook' }),
        ]),
        el('div', { className: 'stack' }, [
          el('div', { className: 'meta-line', style: 'font-size:13.5px;' }, [
            el('span', { text: 'Email hỗ trợ:' }),
            el('strong', { text: window.CAUHINH?.email || 'Chưa cấu hình', style: 'color:var(--ink);' }),
          ]),
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Meta App ID' }),
            appIdInp,
          ]),
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Config ID (Login for Business)' }),
            cfgIdInp,
          ]),
          showAdminShare
            ? el('button', {
                type: 'button',
                className: 'btn',
                text: 'Sao chép đường dẫn chia sẻ',
                onClick: async () => {
                  const params = new URLSearchParams(state.settings.metaCfgId ? { app: state.settings.metaAppId, cfg: state.settings.metaCfgId } : { app: state.settings.metaAppId });
                  const link = `${window.location.origin}${window.location.pathname}?${params}`;
                  try {
                    await navigator.clipboard.writeText(link);
                    toast('Đã sao chép đường dẫn chia sẻ.', 'ok');
                  } catch {
                    toast(link, 'info', 8000);
                  }
                },
              })
            : null,
          el('p', {
            className: 'field-help',
            text: 'Access Token của Fanpage không bao giờ được ghi vào tệp cấu hình, LocalStorage hay tệp sao lưu.',
          }),
        ]),
      ]),

      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head' }, [
          el('h2', { className: 'panel-title', text: 'Sao lưu & quản lý dữ liệu' }),
        ]),
        el('p', {
          className: 'field-help',
          style: 'margin-bottom:12px;',
          text: 'Dữ liệu bài viết và lịch đăng hiện được lưu trên trình duyệt của bạn. Hãy xuất tệp JSON để sao lưu hoặc chuyển sang máy tính khác.',
        }),
        el('div', { className: 'stack' }, [
          el('div', { className: 'row' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-primary',
              onClick: () => {
                const json = exportBackupJson();
                const blob = new Blob([json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `autopost-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                toast('Đã tải xuống tệp sao lưu JSON.', 'ok');
              },
            }, [icon('download', 15), 'Xuất sao lưu JSON']),
            el('label', { className: 'btn', style: 'cursor:pointer;' }, [
              icon('upload', 15),
              'Khôi phục từ JSON',
              el('input', {
                type: 'file',
                accept: 'application/json,.json',
                hidden: true,
                onChange: async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const count = importBackupJson(await f.text());
                    toast(`Đã khôi phục ${count} bài viết từ tệp sao lưu.`, 'ok');
                  } catch (err) {
                    toast(err?.message || 'Tệp sao lưu không hợp lệ.', 'bad');
                  }
                  e.target.value = '';
                },
              }),
            ]),
          ]),
          el('hr', { className: 'divider' }),
          el('div', { className: 'row' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-danger',
              text: 'Xóa toàn bộ dữ liệu trình duyệt',
              onClick: async () => {
                const ok = await confirmDialog({
                  title: 'Xóa toàn bộ dữ liệu cục bộ',
                  message: 'Tất cả bài viết, ảnh trong Thư viện, ngày rời và lịch sử hoạt động sẽ bị xóa khỏi trình duyệt này.',
                  confirmLabel: 'Xóa toàn bộ',
                  danger: true,
                });
                if (!ok) return;
                await clearAllLocalData();
                toast('Đã xóa sạch dữ liệu lưu trên trình duyệt.', 'info');
                emit('all');
              },
            }),
          ]),
        ]),
      ]),
    ])
  );

  // Links to documentation & privacy
  root.appendChild(
    el('div', { className: 'panel' }, [
      el('div', { className: 'row-between' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: 'Tài liệu & Quyền riêng tư' }),
          el('p', { className: 'panel-desc', text: 'Đồng bộ với quy trình bảo mật và hướng dẫn sử dụng chi tiết.' }),
        ]),
        el('div', { className: 'row' }, [
          el('button', { type: 'button', className: 'btn', text: 'Xem hướng dẫn trong ứng dụng', onClick: () => navigate('guide') }),
          el('a', { href: '/huong-dan.html', target: '_blank', rel: 'noopener noreferrer', className: 'btn', text: 'Hướng dẫn minh họa' }),
          el('a', { href: '/privacy.html', target: '_blank', rel: 'noopener noreferrer', className: 'btn', text: 'Chính sách quyền riêng tư' }),
        ]),
      ]),
    ])
  );

  return root;
}
