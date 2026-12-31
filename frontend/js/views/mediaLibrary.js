import {
  state,
  addMediaFiles,
  enhanceExistingMedia,
  updateMediaMeta,
  deleteMediaItem,
  getMediaObjectUrl,
  savePosts,
  saveSettings,
  logActivity,
  emit,
} from '../state.js';
import {
  el,
  fmtBytes,
  extractPostIndexFromFilename,
  IMAGE_FILE_ACCEPT,
  getImageFormatLabel,
  needsFanpageConversion,
  icon,
} from '../utils.js';
import { pageHeader, emptyState, openLightbox, openModal, confirmDialog, toast } from '../components/ui.js';

export function renderMediaLibrary({ navigate }) {
  const root = el('div');

  const groupDatalistId = 'media-group-cat-list';
  const groupDatalist = el(
    'datalist',
    { id: groupDatalistId },
    ['Chung', ...state.flowerCategories].map((c) => el('option', { value: c }))
  );

  const uploadGroupInp = el('input', {
    type: 'text',
    value: 'Chung',
    list: groupDatalistId,
    placeholder: 'Chọn hoặc nhập nhóm ảnh (VD: Hoa sinh nhật, Giỏ quà trái cây)',
    'aria-label': 'Nhóm tải lên',
  });

  let enhanceBusy = false;
  const unenhancedCount = state.media.filter((m) => {
    const mime = String(m.type || '').toLowerCase();
    if (mime === 'image/gif') return false;
    return !m.enhanced || needsFanpageConversion(m.type, m.name);
  }).length;

  const fileInput = el('input', {
    type: 'file',
    accept: IMAGE_FILE_ACCEPT,
    multiple: true,
    hidden: true,
    onChange: async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      const shouldEnhance = state.settings.autoEnhanceImages !== false;
      toast(`Đang xử lý & chuẩn hóa định dạng Fanpage cho ${files.length} ảnh…`, 'info', 4500);
      const { added, rejected, enhancedCount, convertedCount } = await addMediaFiles(files, uploadGroupInp.value.trim() || 'Chung', {
        autoEnhance: shouldEnhance,
      });
      const details = [];
      if (convertedCount) details.push(`chuẩn hóa ${convertedCount} ảnh sang JPG/PNG`);
      if (enhancedCount) details.push(`tối ưu ${enhancedCount} ảnh`);
      const detailText = details.length ? ` (${details.join(', ')})` : '';
      if (rejected.length) {
        toast(
          `Đã thêm ${added.length} ảnh${detailText}. Từ chối ${rejected.length} tệp: ${rejected[0].name} (${rejected[0].reason})`,
          'warn',
          8000
        );
      } else {
        toast(`Đã tải lên ${added.length} ảnh${detailText}.`, 'ok', 6000);
      }
      e.target.value = '';
    },
  });

  const enhanceAllBtn = el('button', {
    type: 'button',
    className: 'btn',
    disabled: enhanceBusy || !unenhancedCount,
    text: unenhancedCount ? `Tối ưu & chuẩn hóa FB (${unenhancedCount})` : 'Tất cả ảnh đã chuẩn FB',
    onClick: async () => {
      if (enhanceBusy) return;
      enhanceBusy = true;
      enhanceAllBtn.disabled = true;
      enhanceAllBtn.textContent = 'Đang xử lý…';
      try {
        const { updated, converted } = await enhanceExistingMedia([], {
          onProgress: (cur, total) => {
            enhanceAllBtn.textContent = `Đang xử lý ${cur}/${total}…`;
          },
        });
        toast(
          updated
            ? `Đã tối ưu ${updated} ảnh${converted ? ` (chuẩn hóa ${converted} ảnh sang JPG/PNG)` : ''} trong Thư viện.`
            : 'Không có ảnh mới cần xử lý.',
          updated ? 'ok' : 'info',
          6000
        );
      } finally {
        enhanceBusy = false;
        emit('media');
      }
    },
  });

  root.appendChild(
    pageHeader({
      title: 'Thư viện hình ảnh',
      subtitle: 'Tải ảnh hàng loạt — hệ thống tự động nâng độ nét, cân sáng & tối ưu chuẩn Facebook trước khi phân phối vào bài đăng.',
      actions: [
        enhanceAllBtn,
        el('button', {
          type: 'button',
          className: 'btn',
          disabled: !state.media.length || !state.posts.length,
          text: 'Ghép tự động theo số bài',
          onClick: () => {
            let matched = 0;
            const unmatched = [];
            for (const m of state.media) {
              const idx = extractPostIndexFromFilename(m.name);
              const post = idx ? state.posts[idx - 1] : null;
              if (post && !post.done && post.status !== 'canceled') {
                if (!post.fileIds.includes(m.id)) {
                  post.fileIds.push(m.id);
                  matched++;
                }
              } else {
                unmatched.push(m.name);
              }
            }
            savePosts();
            logActivity('media', `Ghép tự động ${matched} ảnh`, unmatched.length ? `${unmatched.length} ảnh chưa khớp số bài.` : '', 'ok');
            toast(
              unmatched.length
                ? `Đã ghép ${matched} ảnh. Còn ${unmatched.length} ảnh chưa khớp số thứ tự (bạn có thể bấm "Gắn vào bài" thủ công).`
                : `Đã ghép thành công ${matched} ảnh vào bài viết.`,
              unmatched.length ? 'warn' : 'ok',
              6000
            );
            emit('all');
          },
        }),
        el('label', { className: 'btn btn-primary', style: 'cursor:pointer;' }, [
          icon('upload', 15),
          'Tải ảnh lên',
          fileInput,
        ]),
      ],
    })
  );

  // Filter & Group Toolbar
  const groups = ['all', ...new Set(state.media.map((m) => m.group || 'Chung'))];
  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'filter-bar', style: 'margin-bottom:0;' }, [
        el('div', { className: 'filter-group' }, [
          el('div', { className: 'filter-field' }, [
            el('span', { className: 'field-label', text: 'Nhóm tải lên:' }),
            uploadGroupInp,
            groupDatalist,
          ]),
          el('label', { className: 'filter-field' }, [
            el('select', {
              value: state.mediaFilter.group,
              'aria-label': 'Lọc theo nhóm ảnh',
              onChange: (e) => {
                state.mediaFilter.group = e.target.value;
                emit('media');
              },
            }, groups.map((g) => el('option', { value: g, selected: state.mediaFilter.group === g, text: g === 'all' ? 'Tất cả nhóm' : g }))),
          ]),
        ]),
        el('input', {
          type: 'search',
          className: 'filter-search',
          value: state.mediaFilter.search,
          placeholder: 'Tìm tên ảnh…',
          'aria-label': 'Tìm tên ảnh',
          onInput: (e) => {
            state.mediaFilter.search = e.target.value;
            emit('media');
          },
        }),
      ]),
      el('label', { className: 'chk', style: 'margin-top:10px;' }, [
        el('input', {
          type: 'checkbox',
          checked: state.settings.autoEnhanceImages !== false,
          onChange: (e) => {
            state.settings.autoEnhanceImages = e.target.checked;
            saveSettings();
            emit('media');
          },
        }),
        'Tự động tăng chất lượng ảnh khi tải lên (cân sáng, tăng độ nét & chuẩn hóa kích thước Facebook)',
      ]),
    ])
  );

  const q = state.mediaFilter.search.trim().toLowerCase();
  const filtered = state.media.filter((m) => {
    if (state.mediaFilter.group !== 'all' && (m.group || 'Chung') !== state.mediaFilter.group) return false;
    if (q && !m.name.toLowerCase().includes(q)) return false;
    return true;
  });

  if (!filtered.length) {
    root.appendChild(
      el('div', { className: 'panel' },
        emptyState({
          title: state.media.length ? 'Không có ảnh khớp bộ lọc' : 'Thư viện ảnh đang trống',
          description: 'Hỗ trợ JPG, JPEG, JFIF, PNG, WebP, GIF, BMP, AVIF, TIFF, HEIC, HEIF, SVG (≤ 25 MB) — tự động chuẩn hóa sang định dạng Fanpage. Đặt tên dạng 1_a.jpg, 2_b.png để ghép theo số bài.',
          actionLabel: 'Đi tới Soạn thảo',
          onAction: () => navigate('composer'),
        })
      )
    );
    return root;
  }

  const openAttachModal = (media) => {
    const editablePosts = state.posts.filter(
      (p) => !p.done && p.status !== 'canceled' && p.status !== 'published' && p.status !== 'scheduled_meta'
    );

    if (!editablePosts.length) {
      toast('Chưa có bài viết nào để gắn ảnh. Hãy tạo bài trong mục Soạn thảo trước.', 'warn');
      return;
    }

    const sel = el(
      'select',
      {},
      editablePosts.map((p, displayIdx) =>
        el('option', {
          value: p.id,
          text: `Bài ${displayIdx + 1}: ${(p.text || '(Bài trống)').replace(/\s+/g, ' ').slice(0, 54)}`,
        })
      )
    );

    openModal({
      title: `Gắn ảnh "${media.name}" vào bài viết`,
      body: el('label', { className: 'field' }, [
        el('span', { className: 'field-label', text: 'Chọn bài viết đích' }),
        sel,
      ]),
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Gắn ảnh',
          className: 'btn btn-primary',
          onClick: () => {
            const target = state.posts.find((x) => x.id === sel.value);
            if (!target) return;
            if (!target.fileIds.includes(media.id)) target.fileIds.push(media.id);
            savePosts();
            toast(`Đã gắn "${media.name}" vào bài viết.`, 'ok');
            emit('all');
          },
        },
      ],
    });
  };

  const openEditMetaModal = (media) => {
    const nameInp = el('input', { type: 'text', value: media.name });
    const grpInp = el('input', { type: 'text', value: media.group || 'Chung' });
    openModal({
      title: 'Cập nhật thông tin ảnh',
      body: el('div', { className: 'stack' }, [
        el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'Tên hiển thị' }), nameInp]),
        el('label', { className: 'field' }, [el('span', { className: 'field-label', text: 'Nhóm ảnh' }), grpInp]),
      ]),
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Lưu thay đổi',
          className: 'btn btn-primary',
          onClick: async () => {
            await updateMediaMeta(media.id, { name: nameInp.value, group: grpInp.value });
            toast('Đã cập nhật thông tin ảnh.', 'ok');
          },
        },
      ],
    });
  };

  root.appendChild(
    el(
      'div',
      { className: 'media-grid' },
      filtered.map((m) => {
        const url = getMediaObjectUrl(m.id);
        const linkedCount = state.posts.filter((p) => p.fileIds.includes(m.id)).length;
        const fmtLabel = getImageFormatLabel(m.type, m.name);
        const needsConv = needsFanpageConversion(m.type, m.name);
        const thumbWrap = el('div', {
          className: 'media-thumb-wrap',
          style: 'position:relative;',
          onClick: () => openLightbox(url, `${m.name}${m.convertedFrom ? ` · ${m.convertedFrom}` : ''}`),
        });
        const img = el('img', {
          src: url,
          alt: m.name,
          loading: 'lazy',
          onError: () => {
            img.remove();
            thumbWrap.insertBefore(
              el('div', { className: 'thumb-broken', text: `Không xem được (${fmtLabel})` }),
              thumbWrap.firstChild
            );
          },
        });
        thumbWrap.appendChild(img);
        thumbWrap.appendChild(
          el('span', {
            className: `thumb-fmt-tag${needsConv ? ' warn' : ''}`,
            text: m.convertedFrom ? m.convertedFrom.replace(/\s+/g, '') : fmtLabel,
          })
        );
        return el('div', { className: 'media-card' }, [
          thumbWrap,
          el('div', { className: 'media-body' }, [
            el('div', { className: 'media-name', text: m.name, title: m.name }),
            el('div', { className: 'meta-line', style: 'font-size:11.5px;' }, [
              el('span', { className: 'mono', text: fmtBytes(m.size) }),
              m.width ? el('span', { className: 'meta-sep', text: '·' }) : null,
              m.width ? el('span', { className: 'mono', text: `${m.width}×${m.height}` }) : null,
            ]),
            el('div', { className: 'meta-line', style: 'font-size:11.5px;' }, [
              el('span', { text: m.group || 'Chung' }),
              el('span', { className: 'meta-sep', text: '·' }),
              el('span', { text: linkedCount ? `Đang gắn ${linkedCount} bài` : 'Chưa gắn bài' }),
            ]),
            needsConv
              ? el('div', {
                  style: 'font-size:11px;color:var(--warn);font-weight:500;',
                  text: `Cần chuẩn hóa ${fmtLabel} → JPG/PNG để đăng Fanpage`,
                })
              : m.enhanced || m.convertedFrom
                ? el('div', {
                    style: 'font-size:11px;color:var(--success);font-weight:500;',
                    text: m.enhanced
                      ? `Đã tối ưu${m.qualityNote ? ` · ${m.qualityNote}` : ''}`
                      : `Chuẩn Fanpage · ${m.convertedFrom}`,
                  })
                : null,
            el('div', { className: 'row', style: 'gap:6px;margin-top:4px;' }, [
              el('button', { type: 'button', className: 'btn btn-sm', text: 'Gắn bài', onClick: () => openAttachModal(m) }),
              el('button', { type: 'button', className: 'btn btn-sm', text: 'Đổi tên', onClick: () => openEditMetaModal(m) }),
              el('button', {
                type: 'button',
                className: 'btn btn-sm btn-danger',
                text: 'Xóa',
                onClick: async () => {
                  const ok = await confirmDialog({
                    title: 'Xóa ảnh khỏi Thư viện',
                    message: `Ảnh "${m.name}" sẽ bị xóa khỏi IndexedDB và gỡ khỏi các bài viết đang dùng ảnh này.`,
                    confirmLabel: 'Xóa ảnh',
                    danger: true,
                  });
                  if (ok) await deleteMediaItem(m.id);
                },
              }),
            ]),
          ]),
        ]);
      })
    )
  );

  return root;
}
