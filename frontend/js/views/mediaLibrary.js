import {
  state,
  addMediaFiles,
  enhanceExistingMedia,
  updateMediaMeta,
  deleteMediaItem,
  deleteMediaItems,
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

function buildPaginationBar({ page, totalPages, pageSize, totalItems, startIdx, endIdx, onPageChange, onPageSizeChange }) {
  const pageBtns = [];
  pageBtns.push(
    el('button', {
      type: 'button',
      className: 'btn btn-sm',
      disabled: page <= 1,
      text: '← Trước',
      onClick: () => onPageChange(page - 1),
    })
  );

  // Compact numbered window (max 7 buttons)
  const startP = Math.max(1, page - 2);
  const endP = Math.min(totalPages, startP + 4);
  const adjStart = Math.max(1, endP - 4);
  for (let p = adjStart; p <= endP; p++) {
    pageBtns.push(
      el('button', {
        type: 'button',
        className: `btn btn-sm${p === page ? ' active' : ''}`,
        text: String(p),
        onClick: () => onPageChange(p),
      })
    );
  }

  pageBtns.push(
    el('button', {
      type: 'button',
      className: 'btn btn-sm',
      disabled: page >= totalPages,
      text: 'Sau →',
      onClick: () => onPageChange(page + 1),
    })
  );

  return el('div', { className: 'pager-bar' }, [
    el('div', { className: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap;' }, [
      el('span', {
        className: 'field-help mono',
        text: `Hiển thị ${startIdx + 1}–${endIdx} / ${totalItems} ảnh (trang ${page}/${totalPages})`,
      }),
      el(
        'select',
        {
          value: String(pageSize),
          'aria-label': 'Số ảnh mỗi trang',
          style: 'min-height:32px;padding:0 8px;font-size:12px;',
          onChange: (e) => onPageSizeChange(Number(e.target.value) || 12),
        },
        [12, 24, 48].map((sz) => el('option', { value: String(sz), selected: pageSize === sz, text: `${sz} ảnh / trang` }))
      ),
    ]),
    el('div', { className: 'pager-btns' }, pageBtns),
  ]);
}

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
      toast(`Đang tối ưu & tự động chuyển ${files.length} ảnh sang JPG chuẩn Fanpage (giữ PNG nếu có nền trong suốt)…`, 'info', 4500);
      const { added, rejected, enhancedCount, convertedCount } = await addMediaFiles(files, uploadGroupInp.value.trim() || 'Chung', {
        autoEnhance: shouldEnhance,
      });
      const details = [];
      if (convertedCount) details.push(`chuyển chuẩn ${convertedCount} ảnh`);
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
      state.mediaFilter.page = 1;
      e.target.value = '';
    },
  });

  const enhanceAllBtn = el('button', {
    type: 'button',
    className: 'btn',
    disabled: enhanceBusy || !unenhancedCount,
    text: unenhancedCount ? `Tối ưu & chuẩn JPG FB (${unenhancedCount})` : 'Tất cả ảnh đã chuẩn FB',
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
            ? `Đã tối ưu ${updated} ảnh${converted ? ` (chuyển chuẩn ${converted} ảnh sang JPG/PNG)` : ''} trong Thư viện.`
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
      subtitle: 'Tự động chuẩn hóa mọi ảnh sang JPG sRGB 2048px tối ưu cho Fanpage (giữ PNG nếu có nền trong suốt), nâng nét & cân sáng trước khi đăng.',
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
                ? `Đã ghép ${matched} ảnh. Còn ${unmatched.length} ảnh chưa khớp số thứ tự (bạn có thể bấm "Gắn bài" thủ công).`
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
                state.mediaFilter.page = 1;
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
            state.mediaFilter.page = 1;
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
        'Tự động tăng chất lượng ảnh & chuyển sang JPG sRGB 2048px chuẩn Fanpage (chỉ giữ PNG khi có nền trong suốt)',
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
          description: 'Hỗ trợ JPG, JPEG, JFIF, PNG, WebP, GIF, BMP, AVIF, TIFF, HEIC, HEIF, SVG (≤ 25 MB) — tự động chuẩn hóa sang JPG sRGB tối ưu cho Fanpage.',
          actionLabel: 'Đi tới Soạn thảo',
          onAction: () => navigate('composer'),
        })
      )
    );
    return root;
  }

  // Pagination & selection state
  const pageSize = Number(state.mediaFilter.pageSize) || 12;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(Math.max(1, Number(state.mediaFilter.page) || 1), totalPages);
  state.mediaFilter.page = currentPage;
  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(filtered.length, startIdx + pageSize);
  const pageItems = filtered.slice(startIdx, endIdx);

  const filteredIdSet = new Set(filtered.map((m) => m.id));
  const selectedSet = new Set((state.mediaFilter.selectedIds || []).filter((id) => filteredIdSet.has(id)));
  state.mediaFilter.selectedIds = [...selectedSet];

  const allPageSelected = pageItems.length > 0 && pageItems.every((m) => selectedSet.has(m.id));
  const allFilteredSelected = filtered.length > 0 && filtered.every((m) => selectedSet.has(m.id));

  // Bulk selection & delete toolbar
  root.appendChild(
    el('div', { className: 'bulk-bar' }, [
      el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center;' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: allPageSelected ? 'Bỏ chọn trang này' : `Chọn trang này (${pageItems.length})`,
          onClick: () => {
            if (allPageSelected) {
              pageItems.forEach((m) => selectedSet.delete(m.id));
            } else {
              pageItems.forEach((m) => selectedSet.add(m.id));
            }
            state.mediaFilter.selectedIds = [...selectedSet];
            emit('media');
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: allFilteredSelected ? 'Bỏ chọn tất cả' : `Chọn tất cả (${filtered.length})`,
          onClick: () => {
            if (allFilteredSelected) {
              selectedSet.clear();
            } else {
              filtered.forEach((m) => selectedSet.add(m.id));
            }
            state.mediaFilter.selectedIds = [...selectedSet];
            emit('media');
          },
        }),
        selectedSet.size > 0
          ? el('span', { className: 'field-help mono', text: `Đã chọn ${selectedSet.size} ảnh` })
          : el('span', { className: 'field-help mono', text: `Tổng ${filtered.length} ảnh` }),
      ]),
      el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-danger',
          disabled: selectedSet.size === 0,
          text: selectedSet.size ? `Xóa đã chọn (${selectedSet.size})` : 'Xóa đã chọn',
          onClick: async () => {
            const count = selectedSet.size;
            const ok = await confirmDialog({
              title: `Xóa ${count} ảnh đã chọn`,
              message: `Toàn bộ ${count} ảnh đã tích sẽ bị xóa vĩnh viễn khỏi Thư viện và gỡ khỏi các bài viết đang dùng ảnh này.`,
              confirmLabel: `Xóa ${count} ảnh`,
              danger: true,
            });
            if (!ok) return;
            const removed = await deleteMediaItems([...selectedSet]);
            toast(`Đã xóa ${removed} ảnh khỏi Thư viện.`, 'ok');
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-danger',
          text: state.mediaFilter.group === 'all' && !q ? `Xóa toàn bộ (${state.media.length})` : `Xóa tất cả đang lọc (${filtered.length})`,
          onClick: async () => {
            const targetIds = filtered.map((m) => m.id);
            const ok = await confirmDialog({
              title: `Xóa toàn bộ ${targetIds.length} ảnh`,
              message: `Bạn sắp xóa ${targetIds.length} ảnh${state.mediaFilter.group !== 'all' ? ` thuộc nhóm "${state.mediaFilter.group}"` : ' trong Thư viện'} và gỡ khỏi mọi bài viết liên quan. Thao tác này không thể hoàn tác.`,
              confirmLabel: `Xóa toàn bộ ${targetIds.length} ảnh`,
              danger: true,
            });
            if (!ok) return;
            const removed = await deleteMediaItems(targetIds);
            state.mediaFilter.page = 1;
            toast(`Đã xóa toàn bộ ${removed} ảnh.`, 'ok');
          },
        }),
      ]),
    ])
  );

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
    const grpInp = el('input', { type: 'text', value: media.group || 'Chung', list: groupDatalistId });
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
      pageItems.map((m) => {
        const url = getMediaObjectUrl(m.id);
        const linkedCount = state.posts.filter((p) => p.fileIds.includes(m.id)).length;
        const fmtLabel = getImageFormatLabel(m.type, m.name);
        const needsConv = needsFanpageConversion(m.type, m.name);
        const isSelected = selectedSet.has(m.id);

        const thumbWrap = el('div', {
          className: 'media-thumb-wrap',
          style: 'position:relative;',
          onClick: () => openLightbox(url, `${m.name}${m.convertedFrom ? ` · ${m.convertedFrom}` : ''}`),
        });

        const chkLabel = el(
          'label',
          {
            className: 'media-select-chk',
            title: 'Chọn ảnh để xóa hàng loạt',
            onClick: (e) => e.stopPropagation(),
          },
          el('input', {
            type: 'checkbox',
            checked: isSelected,
            'aria-label': `Chọn ảnh ${m.name}`,
            onChange: (e) => {
              if (e.target.checked) selectedSet.add(m.id);
              else selectedSet.delete(m.id);
              state.mediaFilter.selectedIds = [...selectedSet];
              emit('media');
            },
          })
        );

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
        thumbWrap.appendChild(chkLabel);
        thumbWrap.appendChild(img);
        thumbWrap.appendChild(
          el('span', {
            className: `thumb-fmt-tag${needsConv ? ' warn' : ''}`,
            text: m.convertedFrom ? m.convertedFrom.replace(/\s+/g, '') : fmtLabel,
          })
        );

        return el('div', { className: `media-card${isSelected ? ' selected' : ''}` }, [
          thumbWrap,
          el('div', { className: 'media-body' }, [
            el('div', { className: 'media-name', text: m.name, title: m.name }),
            el('div', { className: 'media-meta-ellipsis mono' }, `${fmtBytes(m.size)}${m.width ? ` · ${m.width}×${m.height}` : ''}`),
            el(
              'div',
              {
                className: 'media-meta-ellipsis',
                title: `${m.group || 'Chung'} · ${linkedCount ? `Đang gắn ${linkedCount} bài` : 'Chưa gắn bài'}`,
              },
              `${m.group || 'Chung'} · ${linkedCount ? `Đang gắn ${linkedCount} bài` : 'Chưa gắn bài'}`
            ),
            needsConv
              ? el('div', {
                  style: 'font-size:11px;color:var(--warn);font-weight:500;',
                  text: `Cần chuẩn hóa ${fmtLabel} → JPG để đăng Fanpage`,
                })
              : m.enhanced || m.convertedFrom
                ? el('div', {
                    style: 'font-size:11px;color:var(--success);font-weight:500;',
                    text: m.enhanced
                      ? `Đã tối ưu${m.qualityNote ? ` · ${m.qualityNote}` : ''}`
                      : `Chuẩn Fanpage · ${m.convertedFrom}`,
                  })
                : null,
            el('div', { className: 'media-actions' }, [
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

  // Pagination footer
  if (totalPages > 1 || filtered.length > 12) {
    root.appendChild(
      buildPaginationBar({
        page: currentPage,
        totalPages,
        pageSize,
        totalItems: filtered.length,
        startIdx,
        endIdx,
        onPageChange: (nextPage) => {
          state.mediaFilter.page = Math.min(Math.max(1, nextPage), totalPages);
          emit('media');
          window.scrollTo({ top: 0, behavior: 'auto' });
        },
        onPageSizeChange: (nextSize) => {
          state.mediaFilter.pageSize = nextSize;
          state.mediaFilter.page = 1;
          emit('media');
        },
      })
    );
  }

  return root;
}
