import {
  state,
  createPost,
  savePosts,
  saveSettings,
  addMediaFiles,
  enhanceExistingMedia,
  updateMediaMeta,
  deleteMediaItem,
  deleteMediaItems,
  getMediaItem,
  getMediaObjectUrl,
  addFlowerCategory,
  renameFlowerCategory,
  deleteFlowerCategory,
  ensureFlowerCategory,
  setPostCategories,
  saveFlowerCustomDays,
  getFlowerCustomDays,
  logActivity,
  emit,
} from '../state.js';
import {
  el,
  HOUR_PRESETS,
  parseStructuredPosts,
  distributeMediaToPosts,
  distributeMultiCategoryMediaToPosts,
  getRelatedPhotoCategories,
  classifyPostCategories,
  getPostCategories,
  formatPostCategories,
  computeGoldenSchedule,
  addDaysISO,
  collectOccupiedSlots,
  findScheduleConflicts,
  fmtDate,
  fmtDateTimeVN,
  fmtDayVN,
  fmtDMY,
  fmtBytes,
  IMAGE_FILE_ACCEPT,
  getImageFormatLabel,
  needsFanpageConversion,
  getPostStatusMeta,
  parseHours,
  icon,
} from '../utils.js';
import {
  pageHeader,
  emptyState,
  createDateField,
  createFormatBar,
  autoGrowTextarea,
  openModal,
  confirmDialog,
  openLightbox,
  toast,
} from '../components/ui.js';
import {
  openOccupiedScheduleModal,
  resolveScheduleConflicts,
  fitPostsIntoMeta29Days,
  describeSlotConflict,
} from '../components/scheduleConflictModal.js';
import { openSendConfirmation, previewPostModal, isPostEligibleToSend } from '../services/publishRunner.js';
import { requestAiEdit } from '../services/aiClient.js';

let listPage = 0;
const PAGE_SIZE = 20;

const SLOT_LABELS = {
  morning: 'Sáng',
  noon: 'Trưa',
  afternoon: 'Chiều',
  evening: 'Tối',
};

async function readUploadedDocument(file) {
  if (/\.docx$/i.test(file.name)) {
    if (typeof window.mammoth === 'undefined') {
      throw new Error('Thư viện đọc tệp .docx chưa tải xong. Vui lòng thử lại hoặc dùng tệp .txt.');
    }
    const ab = await file.arrayBuffer();
    const res = await window.mammoth.extractRawText({ arrayBuffer: ab });
    return res.value || '';
  }
  return file.text();
}

export function renderFlowers({ navigate }) {
  const root = el('div');

  if (state.flowerCategories.length && !state.flowerCategories.includes(state.flower.activeCategory)) {
    state.flower.activeCategory = state.flowerCategories[0];
  }
  const activeCat = state.flower.activeCategory || '';

  const categoryPosts = activeCat
    ? state.posts.filter((p) => getPostCategories(p).includes(activeCat) && p.status !== 'canceled')
    : [];
  const editablePosts = categoryPosts.filter((p) => !p.done && p.status !== 'sending' && !p.ref);
  const readyPosts = categoryPosts.filter((p) => isPostEligibleToSend(p).ok);
  const categoryMedia = activeCat ? state.media.filter((m) => m.group === activeCat) : [];
  const sharedSiblings = activeCat
    ? getRelatedPhotoCategories(activeCat).filter((c) => state.flowerCategories.includes(c))
    : [];
  const sharedSiblingMedia = sharedSiblings.length
    ? state.media.filter((m) => sharedSiblings.includes(m.group))
    : [];
  const shareEnabled = state.flower.shareSimilarPools !== false;
  const availablePoolCount =
    shareEnabled && sharedSiblings.length ? categoryMedia.length + sharedSiblingMedia.length : categoryMedia.length;
  const postsWithFileDates = editablePosts.filter((p) => p.sourceDate).length;
  const multiCatPostsInView = editablePosts.filter((p) => getPostCategories(p).length >= 2).length;

  root.appendChild(
    pageHeader({
      title: 'Đăng bài theo danh mục hoa',
      subtitle:
        'Tải lên file nội dung (tự tách 20, 60… bài đăng), tải kho ảnh theo danh mục hoa để hệ thống tự chia 3–4 ảnh/bài và xếp lịch giờ vàng 1–2 bài/ngày.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn',
          disabled: !activeCat,
          onClick: () => {
            state.posts.push(createPost({ category: activeCat }));
            savePosts();
            logActivity('post', `Đã thêm bài trống vào danh mục "${activeCat}"`, '', 'info');
            emit('flower');
          },
        }, [icon('plus', 15), 'Thêm bài trống']),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          disabled: state.busySend || !readyPosts.length,
          onClick: () => openSendConfirmation({ postsToSend: readyPosts, navigate }),
        }, [icon('send', 15), `Gửi ${readyPosts.length} bài hợp lệ`]),
      ],
    })
  );

  // Category modal helpers
  const openAddCategoryModal = () => {
    const inp = el('input', { type: 'text', placeholder: 'Ví dụ: Hoa hướng dương, Hoa hồng sáp…' });
    openModal({
      title: 'Thêm danh mục hoa mới',
      body: el('label', { className: 'field' }, [
        el('span', { className: 'field-label', text: 'Tên danh mục hoa' }),
        inp,
      ]),
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Thêm danh mục',
          className: 'btn btn-primary',
          onClick: () => {
            const res = addFlowerCategory(inp.value);
            if (!res.ok) {
              toast(res.reason, 'bad');
              return false;
            }
            listPage = 0;
            toast(`Đã tạo danh mục "${res.name}".`, 'ok');
          },
        },
      ],
    });
    setTimeout(() => inp.focus(), 40);
  };

  const openRenameCategoryModal = () => {
    if (!activeCat) return;
    const inp = el('input', { type: 'text', value: activeCat });
    openModal({
      title: 'Đổi tên danh mục hoa',
      body: el('label', { className: 'field' }, [
        el('span', { className: 'field-label', text: 'Tên danh mục mới' }),
        inp,
        el('span', { className: 'field-help', text: 'Toàn bộ bài viết và ảnh thuộc danh mục này sẽ tự động cập nhật theo tên mới.' }),
      ]),
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Lưu tên mới',
          className: 'btn btn-primary',
          onClick: async () => {
            const res = await renameFlowerCategory(activeCat, inp.value);
            if (!res.ok) {
              toast(res.reason, 'bad');
              return false;
            }
            toast(`Đã đổi tên thành "${res.name}".`, 'ok');
          },
        },
      ],
    });
    setTimeout(() => inp.focus(), 40);
  };

  // Panel 1: Category Selector
  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:12px;' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: '1. Chọn danh mục hoa' }),
          el('p', { className: 'panel-desc', text: 'Mỗi danh mục quản lý kho ảnh và danh sách bài viết riêng để tự động ghép ảnh chuẩn xác.' }),
        ]),
        el('div', { className: 'row', style: 'gap:6px;' }, [
          el('button', { type: 'button', className: 'btn btn-sm btn-primary', onClick: openAddCategoryModal }, [icon('plus', 14), 'Thêm danh mục']),
          activeCat
            ? el('button', { type: 'button', className: 'btn btn-sm', text: 'Đổi tên', onClick: openRenameCategoryModal })
            : null,
          activeCat
            ? el('button', {
                type: 'button',
                className: 'btn btn-sm btn-danger',
                text: 'Xóa',
                onClick: async () => {
                  const ok = await confirmDialog({
                    title: `Xóa danh mục "${activeCat}"`,
                    message: 'Danh mục sẽ bị gỡ bỏ, nhưng các bài viết và hình ảnh bên trong vẫn được giữ nguyên (không bị xóa mất).',
                    confirmLabel: 'Xóa danh mục',
                    danger: true,
                  });
                  if (ok) {
                    deleteFlowerCategory(activeCat);
                    listPage = 0;
                    toast(`Đã xóa danh mục "${activeCat}".`, 'info');
                  }
                },
              })
            : null,
        ]),
      ]),
      state.flowerCategories.length
        ? el('div', { className: 'cat-dropdown-row' }, [
            el(
              'select',
              {
                className: 'cat-select',
                value: activeCat,
                'aria-label': 'Chọn danh mục hoa',
                onChange: (e) => {
                  state.flower.activeCategory = e.target.value;
                  state.flower.showAllMedia = false;
                  state.flower.mediaPage = 1;
                  state.flower.selectedMediaIds = [];
                  listPage = 0;
                  emit('flower');
                },
              },
              state.flowerCategories.map((cat) => {
                const mCnt = state.media.filter((m) => m.group === cat).length;
                const pCnt = state.posts.filter((p) => getPostCategories(p).includes(cat) && p.status !== 'canceled').length;
                return el('option', {
                  value: cat,
                  selected: cat === activeCat,
                  text: `${cat} (${mCnt} ảnh · ${pCnt} bài)`,
                });
              })
            ),
            el('span', {
              className: 'field-help mono',
              text: `${categoryMedia.length} ảnh · ${categoryPosts.length} bài${multiCatPostsInView ? ` · ${multiCatPostsInView} bài đa danh mục` : ''}`,
            }),
          ])
        : emptyState({
            title: 'Chưa có danh mục hoa nào',
            description: 'Bấm "Thêm danh mục" để bắt đầu tạo nhóm ảnh và bài đăng theo loại hoa.',
            actionLabel: 'Thêm danh mục',
            onAction: openAddCategoryModal,
          }),
    ])
  );

  if (!activeCat) return root;

  // Compact KPI summary for selected category
  const minVal = Math.max(1, Number.parseInt(state.flower.minPerPost, 10) || 1);
  const maxVal = Math.max(minVal, Number.parseInt(state.flower.maxPerPost, 10) || minVal);
  const expectedMin = editablePosts.length * minVal;
  const expectedMax = editablePosts.length * maxVal;

  root.appendChild(
    el('div', { className: 'kpi-strip kpi-4', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Ảnh trong danh mục' }),
        el('span', { className: 'kpi-value', text: String(categoryMedia.length) }),
        el('span', { className: 'kpi-hint', text: activeCat }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Bài viết trong danh mục' }),
        el('span', { className: 'kpi-value', text: String(categoryPosts.length) }),
        el('span', { className: 'kpi-hint', text: `${editablePosts.length} bài chưa đăng` }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Bài sẵn sàng gửi' }),
        el('span', { className: 'kpi-value ok', text: String(readyPosts.length) }),
        el('span', { className: 'kpi-hint', text: postsWithFileDates ? `${postsWithFileDates} bài có ngày từ file` : 'Đã đủ giờ đăng hợp lệ' }),
      ]),
      el('div', { className: 'kpi-cell' }, [
        el('span', { className: 'kpi-label', text: 'Lượt ảnh dự kiến' }),
        el('span', { className: 'kpi-value', text: editablePosts.length ? (expectedMin === expectedMax ? String(expectedMin) : `${expectedMin}–${expectedMax}`) : '0' }),
        el('span', { className: 'kpi-hint', text: `${minVal === maxVal ? minVal : `${minVal}–${maxVal}`} ảnh / bài` }),
      ]),
    ])
  );

  // Panel 2: Upload & Manage Category Media Pool
  const unenhancedCatMedia = categoryMedia.filter((m) => {
    const mime = String(m.type || '').toLowerCase();
    if (mime === 'image/gif') return false;
    return !m.enhanced || needsFanpageConversion(m.type, m.name);
  });
  const uploadPoolInput = el('input', {
    type: 'file',
    accept: IMAGE_FILE_ACCEPT,
    multiple: true,
    hidden: true,
    onChange: async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      const shouldEnhance = state.settings.autoEnhanceImages !== false;
      toast(`Đang xử lý & chuẩn hóa định dạng Fanpage cho ${files.length} ảnh…`, 'info', 4500);
      const { added, rejected, enhancedCount, convertedCount } = await addMediaFiles(files, activeCat, {
        autoEnhance: shouldEnhance,
      });
      const details = [];
      if (convertedCount) details.push(`chuẩn hóa ${convertedCount} ảnh sang JPG/PNG`);
      if (enhancedCount) details.push(`tối ưu ${enhancedCount} ảnh`);
      const detailText = details.length ? ` (${details.join(', ')})` : '';
      if (rejected.length) {
        toast(
          `Đã tải ${added.length} ảnh${detailText} vào "${activeCat}". Từ chối ${rejected.length} tệp: ${rejected[0].name} (${rejected[0].reason})`,
          'warn',
          8000
        );
      } else {
        toast(`Đã tải ${added.length} ảnh${detailText} vào danh mục "${activeCat}".`, 'ok', 6000);
      }
      e.target.value = '';
    },
  });

  const enhanceCatBtn = el('button', {
    type: 'button',
    className: 'btn btn-sm',
    disabled: !unenhancedCatMedia.length,
    text: unenhancedCatMedia.length ? `Tối ưu & chuẩn hóa FB (${unenhancedCatMedia.length})` : 'Ảnh đã chuẩn FB',
    onClick: async () => {
      enhanceCatBtn.disabled = true;
      enhanceCatBtn.textContent = 'Đang xử lý…';
      try {
        const { updated, converted } = await enhanceExistingMedia(unenhancedCatMedia.map((m) => m.id), {
          onProgress: (cur, total) => {
            enhanceCatBtn.textContent = `Đang xử lý ${cur}/${total}…`;
          },
        });
        toast(
          updated
            ? `Đã tối ưu ${updated} ảnh${converted ? ` (chuẩn hóa ${converted} ảnh sang JPG/PNG)` : ''} trong "${activeCat}".`
            : 'Không có ảnh nào cần xử lý.',
          updated ? 'ok' : 'info',
          6000
        );
      } finally {
        emit('flower');
      }
    },
  });

  const openPickLibraryMediaModal = () => {
    const others = state.media.filter((m) => m.group !== activeCat);
    if (!others.length) {
      toast('Tất cả ảnh trong Thư viện đều đã nằm trong danh mục này (hoặc Thư viện đang trống).', 'info');
      return;
    }
    const selectedIds = new Set();
    const listWrap = el('div', { className: 'stack', style: 'max-height:360px;overflow-y:auto;gap:6px;' });

    const renderList = () => {
      listWrap.textContent = '';
      others.forEach((m) => {
        const url = getMediaObjectUrl(m.id);
        const cb = el('input', {
          type: 'checkbox',
          checked: selectedIds.has(m.id),
          onChange: (e) => {
            if (e.target.checked) selectedIds.add(m.id);
            else selectedIds.delete(m.id);
          },
        });
        listWrap.appendChild(
          el('label', {
            className: 'chk',
            style: 'padding:6px 8px;border:1px solid var(--border);border-radius:8px;justify-content:flex-start;',
          }, [
            cb,
            el('img', { src: url, alt: m.name, style: 'width:40px;height:40px;object-fit:cover;border-radius:6px;flex-shrink:0;' }),
            el('div', { style: 'min-width:0;' }, [
              el('div', { text: m.name, style: 'font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' }),
              el('div', { text: `Nhóm hiện tại: ${m.group || 'Chung'}`, style: 'font-size:11.5px;color:var(--ink-muted);' }),
            ]),
          ])
        );
      });
    };
    renderList();

    openModal({
      title: `Chuyển ảnh từ Thư viện vào "${activeCat}"`,
      body: [
        el('div', { className: 'row', style: 'margin-bottom:10px;gap:8px;' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: `Chọn tất cả (${others.length})`,
            onClick: () => {
              others.forEach((m) => selectedIds.add(m.id));
              renderList();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: 'Bỏ chọn',
            onClick: () => {
              selectedIds.clear();
              renderList();
            },
          }),
        ]),
        listWrap,
      ],
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Chuyển vào danh mục',
          className: 'btn btn-primary',
          onClick: async () => {
            if (!selectedIds.size) {
              toast('Hãy tích chọn ít nhất 1 ảnh.', 'warn');
              return false;
            }
            for (const id of selectedIds) {
              await updateMediaMeta(id, { group: activeCat });
            }
            toast(`Đã chuyển ${selectedIds.size} ảnh vào "${activeCat}".`, 'ok');
          },
        },
      ],
    });
  };

  const catPageSize = Number(state.flower.mediaPageSize) || 12;
  const catTotalPages = Math.max(1, Math.ceil(categoryMedia.length / catPageSize));
  const catPage = Math.min(Math.max(1, Number(state.flower.mediaPage) || 1), catTotalPages);
  state.flower.mediaPage = catPage;
  const catStartIdx = (catPage - 1) * catPageSize;
  const catEndIdx = Math.min(categoryMedia.length, catStartIdx + catPageSize);
  const shownMedia = categoryMedia.slice(catStartIdx, catEndIdx);

  const catMediaIdSet = new Set(categoryMedia.map((m) => m.id));
  const catSelectedSet = new Set((state.flower.selectedMediaIds || []).filter((id) => catMediaIdSet.has(id)));
  state.flower.selectedMediaIds = [...catSelectedSet];
  const catPageAllSelected = shownMedia.length > 0 && shownMedia.every((m) => catSelectedSet.has(m.id));
  const catAllSelected = categoryMedia.length > 0 && categoryMedia.every((m) => catSelectedSet.has(m.id));

  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:8px;' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: `2. Kho ảnh danh mục "${activeCat}" (${categoryMedia.length} ảnh)` }),
          el('p', { className: 'panel-desc', text: 'Tự động chuẩn hóa sang JPG sRGB 2048px tối ưu cho Fanpage (giữ PNG nếu có nền trong suốt). Hỗ trợ chọn xóa nhiều ảnh, xóa toàn bộ và phân trang gọn gàng.' }),
        ]),
        el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;' }, [
          enhanceCatBtn,
          el('button', { type: 'button', className: 'btn btn-sm', text: 'Lấy từ Thư viện ảnh', onClick: openPickLibraryMediaModal }),
          el('label', { className: 'btn btn-sm btn-primary', style: 'cursor:pointer;' }, [
            icon('upload', 14),
            'Tải ảnh lên danh mục',
            uploadPoolInput,
          ]),
        ]),
      ]),
      el('label', { className: 'chk', style: 'margin-bottom:8px;' }, [
        el('input', {
          type: 'checkbox',
          checked: state.settings.autoEnhanceImages !== false,
          onChange: (e) => {
            state.settings.autoEnhanceImages = e.target.checked;
            saveSettings();
            emit('flower');
          },
        }),
        'Tự động tăng chất lượng ảnh & chuyển sang JPG sRGB 2048px chuẩn Fanpage (giữ PNG khi có nền trong suốt)',
      ]),
      sharedSiblings.length
        ? el('div', {
            className: 'notice info',
            style: 'margin-bottom:8px;font-size:13px;',
            text: shareEnabled
              ? `Đang dùng chung kho ảnh với "${sharedSiblings.join(', ')}" (${sharedSiblingMedia.length} ảnh bổ sung · tổng ${availablePoolCount} ảnh khả dụng).`
              : `Có thể bật dùng chung ${sharedSiblingMedia.length} ảnh từ "${sharedSiblings.join(', ')}" ở mục 4.`,
          })
        : null,
      categoryMedia.length
        ? [
            el('div', { className: 'bulk-bar' }, [
              el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center;' }, [
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: catPageAllSelected ? 'Bỏ chọn trang này' : `Chọn trang này (${shownMedia.length})`,
                  onClick: () => {
                    if (catPageAllSelected) shownMedia.forEach((m) => catSelectedSet.delete(m.id));
                    else shownMedia.forEach((m) => catSelectedSet.add(m.id));
                    state.flower.selectedMediaIds = [...catSelectedSet];
                    emit('flower');
                  },
                }),
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: catAllSelected ? 'Bỏ chọn tất cả' : `Chọn tất cả (${categoryMedia.length})`,
                  onClick: () => {
                    if (catAllSelected) catSelectedSet.clear();
                    else categoryMedia.forEach((m) => catSelectedSet.add(m.id));
                    state.flower.selectedMediaIds = [...catSelectedSet];
                    emit('flower');
                  },
                }),
                catSelectedSet.size > 0
                  ? el('span', { className: 'field-help mono', text: `Đã chọn ${catSelectedSet.size} ảnh` })
                  : null,
              ]),
              el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;' }, [
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm btn-danger',
                  disabled: catSelectedSet.size === 0,
                  text: catSelectedSet.size ? `Xóa đã chọn (${catSelectedSet.size})` : 'Xóa đã chọn',
                  onClick: async () => {
                    const count = catSelectedSet.size;
                    const ok = await confirmDialog({
                      title: `Xóa ${count} ảnh đã chọn`,
                      message: `Xóa vĩnh viễn ${count} ảnh đã tích khỏi danh mục "${activeCat}" và gỡ khỏi các bài viết liên quan.`,
                      confirmLabel: `Xóa ${count} ảnh`,
                      danger: true,
                    });
                    if (!ok) return;
                    const removed = await deleteMediaItems([...catSelectedSet]);
                    toast(`Đã xóa ${removed} ảnh khỏi "${activeCat}".`, 'ok');
                  },
                }),
                el('button', {
                  type: 'button',
                  className: 'btn btn-sm btn-danger',
                  text: `Xóa toàn bộ (${categoryMedia.length})`,
                  onClick: async () => {
                    const ids = categoryMedia.map((m) => m.id);
                    const ok = await confirmDialog({
                      title: `Xóa toàn bộ ảnh trong "${activeCat}"`,
                      message: `Toàn bộ ${ids.length} ảnh trong danh mục "${activeCat}" sẽ bị xóa khỏi Thư viện và gỡ khỏi các bài viết liên quan.`,
                      confirmLabel: `Xóa toàn bộ ${ids.length} ảnh`,
                      danger: true,
                    });
                    if (!ok) return;
                    const removed = await deleteMediaItems(ids);
                    state.flower.mediaPage = 1;
                    toast(`Đã xóa toàn bộ ${removed} ảnh khỏi "${activeCat}".`, 'ok');
                  },
                }),
              ]),
            ]),
            el(
              'div',
              { className: 'pool-grid' },
              shownMedia.map((m) => {
                const url = getMediaObjectUrl(m.id);
                const fmtLabel = getImageFormatLabel(m.type, m.name);
                const needsConv = needsFanpageConversion(m.type, m.name);
                const isSelected = catSelectedSet.has(m.id);
                const thumbBox = el('div', { className: 'thumb-item', style: isSelected ? 'border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,0.16);' : '' });
                const chkLabel = el(
                  'label',
                  {
                    className: 'media-select-chk',
                    title: 'Chọn ảnh',
                    onClick: (e) => e.stopPropagation(),
                  },
                  el('input', {
                    type: 'checkbox',
                    checked: isSelected,
                    'aria-label': `Chọn ảnh ${m.name}`,
                    onChange: (e) => {
                      if (e.target.checked) catSelectedSet.add(m.id);
                      else catSelectedSet.delete(m.id);
                      state.flower.selectedMediaIds = [...catSelectedSet];
                      emit('flower');
                    },
                  })
                );
                const img = el('img', {
                  src: url,
                  alt: m.name,
                  loading: 'lazy',
                  title: `${m.name}${m.convertedFrom ? ` (${m.convertedFrom})` : ''}${m.width ? ` · ${m.width}×${m.height}` : ''}`,
                  onClick: () => openLightbox(url, `${m.name}${m.convertedFrom ? ` · ${m.convertedFrom}` : ''}${m.width ? ` · ${m.width}×${m.height}px` : ''}`),
                  onError: () => {
                    img.remove();
                    thumbBox.insertBefore(
                      el('div', { className: 'thumb-broken', text: `Không xem được (${fmtLabel})` }),
                      thumbBox.firstChild
                    );
                  },
                });
                thumbBox.appendChild(chkLabel);
                thumbBox.appendChild(img);
                thumbBox.appendChild(
                  el('span', {
                    className: `thumb-fmt-tag${needsConv ? ' warn' : ''}`,
                    text: m.convertedFrom ? m.convertedFrom.replace(/\s+/g, '') : fmtLabel,
                    title: needsConv ? 'Cần bấm "Tối ưu & chuẩn hóa FB" để chuyển sang JPG' : 'Định dạng tương thích Fanpage',
                  })
                );
                thumbBox.appendChild(
                  el('button', {
                    type: 'button',
                    className: 'thumb-del',
                    text: '×',
                    title: 'Xóa ảnh khỏi kho',
                    'aria-label': `Xóa ảnh ${m.name}`,
                    onClick: async () => {
                      const ok = await confirmDialog({
                        title: 'Xóa ảnh khỏi danh mục',
                        message: `Ảnh "${m.name}" sẽ bị xóa khỏi Thư viện và gỡ khỏi các bài viết đang dùng ảnh này.`,
                        confirmLabel: 'Xóa ảnh',
                        danger: true,
                      });
                      if (ok) await deleteMediaItem(m.id);
                    },
                  })
                );

                return el('div', { className: 'pool-card' }, [
                  thumbBox,
                  el('div', { className: 'pool-card-name', text: m.name, title: m.name }),
                  el('div', {
                    className: 'pool-card-meta mono',
                    text: m.width ? `${m.width}×${m.height} · ${fmtBytes(m.size)}` : fmtBytes(m.size),
                    title: m.qualityNote || (needsConv ? 'Nên chuẩn hóa sang JPG' : 'Chuẩn Fanpage'),
                  }),
                ]);
              })
            ),
            catTotalPages > 1 || categoryMedia.length > 12
              ? el('div', { className: 'pager-bar' }, [
                  el('div', { className: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap;' }, [
                    el('span', {
                      className: 'field-help mono',
                      text: `Hiển thị ${catStartIdx + 1}–${catEndIdx} / ${categoryMedia.length} ảnh (trang ${catPage}/${catTotalPages})`,
                    }),
                    el(
                      'select',
                      {
                        value: String(catPageSize),
                        'aria-label': 'Số ảnh mỗi trang trong danh mục',
                        style: 'min-height:32px;padding:0 8px;font-size:12px;',
                        onChange: (e) => {
                          state.flower.mediaPageSize = Number(e.target.value) || 12;
                          state.flower.mediaPage = 1;
                          emit('flower');
                        },
                      },
                      [12, 24, 48].map((sz) => el('option', { value: String(sz), selected: catPageSize === sz, text: `${sz} ảnh / trang` }))
                    ),
                  ]),
                  el('div', { className: 'pager-btns' }, [
                    el('button', {
                      type: 'button',
                      className: 'btn btn-sm',
                      disabled: catPage <= 1,
                      text: '← Trước',
                      onClick: () => {
                        state.flower.mediaPage = Math.max(1, catPage - 1);
                        emit('flower');
                      },
                    }),
                    ...(() => {
                      const btns = [];
                      const sP = Math.max(1, catPage - 2);
                      const eP = Math.min(catTotalPages, sP + 4);
                      const aS = Math.max(1, eP - 4);
                      for (let pNum = aS; pNum <= eP; pNum++) {
                        btns.push(
                          el('button', {
                            type: 'button',
                            className: `btn btn-sm${pNum === catPage ? ' active' : ''}`,
                            text: String(pNum),
                            onClick: () => {
                              state.flower.mediaPage = pNum;
                              emit('flower');
                            },
                          })
                        );
                      }
                      return btns;
                    })(),
                    el('button', {
                      type: 'button',
                      className: 'btn btn-sm',
                      disabled: catPage >= catTotalPages,
                      text: 'Sau →',
                      onClick: () => {
                        state.flower.mediaPage = Math.min(catTotalPages, catPage + 1);
                        emit('flower');
                      },
                    }),
                  ]),
                ])
              : null,
          ]
        : el('div', {
            className: 'notice',
            text: 'Chưa có ảnh nào trong danh mục này. Bấm "Tải ảnh lên danh mục" để tải lên bộ ảnh hoa của bạn.',
          }),
    ])
  );

  // Panel 3: Upload DOCX/TXT File or Paste Posts (auto-split into this category!)
  const bulkTa = el('textarea', {
    placeholder: 'Hoặc dán trực tiếp nội dung nhiều bài (ví dụ: BÀI 01 | NGÀY 01/01/2027 | Bài sáng ... BÀI 02 ...)',
    value: state.flower.bulkText,
    style: 'min-height:110px;',
    onInput: (e) => {
      state.flower.bulkText = e.target.value;
    },
  });

  const importStatusEl = el('p', { className: 'field-help', text: '' });

  const importParsedText = (rawText, sourceLabel = '') => {
    const parsed = parseStructuredPosts(rawText, { stripInternalMeta: state.flower.stripInternalMeta });
    if (!parsed.length) {
      toast('Không tìm thấy nội dung bài viết hợp lệ để tách.', 'bad');
      return 0;
    }
    const autoClassify = state.flower.autoClassifyOnImport !== false;
    let withDate = 0;
    let multiCount = 0;
    const catCounts = new Map();
    let lastPrimaryCat = activeCat;

    parsed.forEach((item) => {
      if (item.date) withDate++;
      let assignedCats = [activeCat];
      if (autoClassify) {
        const detected = classifyPostCategories({
          text: item.text,
          productHint: item.productHint || '',
          availableCategories: state.flowerCategories,
        });
        if (detected.length) {
          assignedCats = detected.map((c) => ensureFlowerCategory(c)).filter(Boolean);
        }
      }
      if (!assignedCats.length && activeCat) assignedCats = [activeCat];
      if (assignedCats.length >= 2) multiCount++;
      assignedCats.forEach((c) => catCounts.set(c, (catCounts.get(c) || 0) + 1));
      if (assignedCats[0]) lastPrimaryCat = assignedCats[0];

      state.posts.push(
        createPost({
          text: item.text,
          category: assignedCats[0] || '',
          categories: assignedCats,
          sourceDate: item.date || '',
          sourceSlot: item.slot || '',
          productHint: item.productHint || '',
        })
      );
    });
    savePosts();

    const breakdown = [...catCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([c, n]) => `${c} (${n})`)
      .join(', ');
    const detailParts = [];
    if (sourceLabel) detailParts.push(`Nguồn: ${sourceLabel}.`);
    if (autoClassify && breakdown) detailParts.push(`Phân loại: ${breakdown}${multiCount ? ` (${multiCount} bài đa danh mục)` : ''}.`);
    if (withDate) detailParts.push(`Nhận diện ${withDate} bài có sẵn ngày đăng & buổi trong tệp.`);
    const detail = detailParts.join(' ');

    // Keep user on a category that actually has imported posts if current category received 0
    if (autoClassify && !catCounts.has(activeCat) && lastPrimaryCat) {
      state.flower.activeCategory = lastPrimaryCat;
    }

    logActivity('post', `Đã tách ${parsed.length} bài${autoClassify ? ' & tự phân loại danh mục' : ` vào "${activeCat}"`}`, detail, 'ok');
    const msg = `Đã tách tự động ${parsed.length} bài đăng${sourceLabel ? ` từ "${sourceLabel}"` : ''}. ${detail}`;
    importStatusEl.textContent = msg;
    toast(`Đã tách ${parsed.length} bài${autoClassify && multiCount ? ` · ${multiCount} bài đa danh mục` : ''}.`, 'ok', 6500);
    listPage = 0;
    emit('flower');
    return parsed.length;
  };

  const docInput = el('input', {
    type: 'file',
    accept: '.docx,.txt,.md',
    hidden: true,
    onChange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const raw = await readUploadedDocument(f);
        importParsedText(raw, f.name);
      } catch (err) {
        toast(err?.message || 'Không đọc được tệp nội dung.', 'bad', 6000);
      }
      e.target.value = '';
    },
  });

  const openAssignExistingPostsModal = () => {
    const candidates = state.posts
      .filter((p) => p.status !== 'canceled' && !p.done && p.status !== 'published' && p.status !== 'scheduled_meta')
      .map((p, displayIdx) => ({ p, displayIdx }))
      .filter(({ p }) => !getPostCategories(p).includes(activeCat));
    if (!candidates.length) {
      toast('Không có bài viết nào ngoài danh mục này để gán thêm.', 'info');
      return;
    }
    const picked = new Set();
    const wrap = el('div', { className: 'stack', style: 'max-height:360px;overflow-y:auto;gap:6px;' });
    const renderCandidates = () => {
      wrap.textContent = '';
      candidates.forEach(({ p, displayIdx }) => {
        const curCats = formatPostCategories(p);
        wrap.appendChild(
          el('label', { className: 'chk', style: 'padding:8px 10px;border:1px solid var(--border);border-radius:8px;align-items:flex-start;' }, [
            el('input', {
              type: 'checkbox',
              checked: picked.has(p.id),
              style: 'margin-top:3px;',
              onChange: (e) => {
                if (e.target.checked) picked.add(p.id);
                else picked.delete(p.id);
              },
            }),
            el('div', { style: 'min-width:0;' }, [
              el('div', {
                text: `Bài ${displayIdx + 1}: ${(p.text || '(Trống)').replace(/\s+/g, ' ').slice(0, 72)}`,
                style: 'font-size:13px;font-weight:500;',
              }),
              el('div', {
                text: curCats ? `Danh mục hiện tại: ${curCats}` : 'Chưa gắn danh mục hoa',
                style: 'font-size:11.5px;color:var(--ink-muted);',
              }),
            ]),
          ])
        );
      });
    };
    renderCandidates();

    openModal({
      title: `Gán bài viết có sẵn vào "${activeCat}"`,
      body: [
        el('p', {
          className: 'field-help',
          style: 'margin-bottom:8px;',
          text: 'Các bài đã có danh mục khác sẽ được gán thêm (đa danh mục) để tự động lấy ảnh từ cả hai nhóm.',
        }),
        el('div', { className: 'row', style: 'margin-bottom:10px;gap:8px;' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: `Chọn tất cả (${candidates.length})`,
            onClick: () => {
              candidates.forEach(({ p }) => picked.add(p.id));
              renderCandidates();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            text: 'Bỏ chọn',
            onClick: () => {
              picked.clear();
              renderCandidates();
            },
          }),
        ]),
        wrap,
      ],
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Gán thêm vào danh mục',
          className: 'btn btn-primary',
          onClick: () => {
            if (!picked.size) {
              toast('Hãy tích chọn ít nhất 1 bài viết.', 'warn');
              return false;
            }
            state.posts.forEach((p) => {
              if (picked.has(p.id)) {
                setPostCategories(p, [...getPostCategories(p), activeCat]);
              }
            });
            savePosts();
            toast(`Đã gán ${picked.size} bài viết vào "${activeCat}".`, 'ok');
            listPage = 0;
            emit('flower');
          },
        },
      ],
    });
  };

  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:10px;' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: `3. Tải file nội dung & tách bài vào "${activeCat}"` }),
          el('p', {
            className: 'panel-desc',
            text: 'Hỗ trợ tải tệp .docx, .txt, .md (ví dụ file 60 bài "BÀI 01 | NGÀY 01/01/2027 | Bài sáng"). Hệ thống tự bỏ phần tiêu đề mở đầu và tách toàn bộ vào danh mục này.',
          }),
        ]),
        el('div', { className: 'row', style: 'gap:8px;' }, [
          el('button', { type: 'button', className: 'btn btn-sm', text: 'Gán bài có sẵn', onClick: openAssignExistingPostsModal }),
          el('label', { className: 'btn btn-sm btn-primary', style: 'cursor:pointer;' }, [
            icon('upload', 14),
            'Tải file bài đăng (.docx, .txt, .md)',
            docInput,
          ]),
        ]),
      ]),
      el('div', { className: 'stack', style: 'margin-bottom:10px;gap:6px;' }, [
        el('label', { className: 'chk' }, [
          el('input', {
            type: 'checkbox',
            checked: state.flower.autoClassifyOnImport !== false,
            onChange: (e) => {
              state.flower.autoClassifyOnImport = e.target.checked;
            },
          }),
          'Tự động đọc nội dung & xếp đúng danh mục phù hợp (hỗ trợ đa danh mục, ví dụ: Hoa sinh nhật + Giỏ quà trái cây)',
        ]),
        el('label', { className: 'chk' }, [
          el('input', {
            type: 'checkbox',
            checked: Boolean(state.flower.stripInternalMeta),
            onChange: (e) => {
              state.flower.stripInternalMeta = e.target.checked;
            },
          }),
          'Tự động loại bỏ dòng ghi chú nội bộ ("Sản phẩm: ... | Đối tượng/dịp: ...", "Độ dài nội dung: ... từ") khi tách file',
        ]),
      ]),
      el('div', {}, [createFormatBar(bulkTa), bulkTa]),
      el('div', { className: 'row', style: 'margin-top:10px;justify-content:space-between;' }, [
        el('button', {
          type: 'button',
          className: 'btn',
          text: 'Tách nội dung đã dán vào danh mục',
          onClick: () => {
            const raw = bulkTa.value.trim();
            if (!raw) {
              toast('Hãy dán nội dung bài viết hoặc tải file .docx / .txt ở trên.', 'warn');
              return;
            }
            if (importParsedText(raw)) {
              bulkTa.value = '';
              state.flower.bulkText = '';
            }
          },
        }),
        importStatusEl,
      ]),
    ])
  );

  // Panel 4: Auto Distribute Images + Auto Schedule (1 or 2 posts/day with golden hours)
  const poolLimitNum = Math.max(0, Number.parseInt(state.flower.poolLimit, 10) || 0);
  const effectivePoolSize = poolLimitNum > 0 ? Math.min(poolLimitNum, availablePoolCount) : availablePoolCount;
  const distPreviewText = !availablePoolCount
    ? 'Chưa có ảnh trong kho để chia. Hãy tải ảnh ở mục 2.'
    : !editablePosts.length
      ? 'Chưa có bài viết chưa đăng nào trong danh mục. Hãy tải file bài đăng ở mục 3.'
      : `Sẵn sàng tự động sắp xếp ảnh từ ${effectivePoolSize}/${availablePoolCount} ảnh${shareEnabled && sharedSiblings.length && sharedSiblingMedia.length ? ` (gồm ${categoryMedia.length} ảnh "${activeCat}" + ${sharedSiblingMedia.length} ảnh "${sharedSiblings.join(', ')}")` : ''} cho ${editablePosts.length} bài viết (mỗi bài ${minVal === maxVal ? minVal : `${minVal}–${maxVal}`} ảnh, không trùng ảnh trong cùng 1 bài).`;

  const applyDistribution = () => {
    if (!editablePosts.length) {
      toast('Chưa có bài viết nào chưa đăng trong danh mục để gắn ảnh.', 'warn');
      return;
    }
    const min = Math.max(1, Number.parseInt(state.flower.minPerPost, 10) || 1);
    const max = Math.max(min, Number.parseInt(state.flower.maxPerPost, 10) || min);
    const limit = Math.max(0, Number.parseInt(state.flower.poolLimit, 10) || 0);

    const targets = state.flower.replaceExisting
      ? editablePosts
      : editablePosts.filter((p) => !p.fileIds.length);

    if (!targets.length) {
      toast('Tất cả bài chưa đăng đều đã có ảnh. Bật "Thay thế ảnh cũ" nếu muốn chia lại.', 'info');
      return;
    }

    const mediaByCat = {};
    state.flowerCategories.forEach((c) => {
      mediaByCat[c] = state.media.filter((m) => m.group === c).map((m) => m.id);
    });
    const hasAnyRelevantMedia = targets.some((p) =>
      getPostCategories(p).some((c) => {
        if ((mediaByCat[c] || []).length > 0) return true;
        if (shareEnabled) {
          return getRelatedPhotoCategories(c).some((sib) => (mediaByCat[sib] || []).length > 0);
        }
        return false;
      })
    );
    if (!hasAnyRelevantMedia && !availablePoolCount) {
      toast('Hãy tải ảnh vào danh mục hoa (và danh mục liên quan như Giỏ quà trái cây) trước khi sắp xếp.', 'warn');
      return;
    }

    const res = distributeMultiCategoryMediaToPosts({
      posts: targets,
      mediaByCategory: mediaByCat,
      minPerPost: min,
      maxPerPost: max,
      poolLimit: limit,
      cycle: state.flower.cycle,
      shuffle: state.flower.shuffle,
      useSharedCategoryPools: shareEnabled,
    });

    targets.forEach((p, i) => {
      p.fileIds = res.assignments[i] || [];
      p.updatedAt = new Date().toISOString();
    });
    savePosts();

    const parts = [`Tổng ${res.totalSlots} lượt ảnh từ ${res.uniqueUsedCount} ảnh nguồn`];
    if (res.multiCategoryPosts) parts.push(`đã cân bằng ảnh cho ${res.multiCategoryPosts} bài đa danh mục`);
    if (res.missingCategoryPosts) parts.push(`${res.missingCategoryPosts} bài có danh mục phụ chưa có ảnh`);
    if (res.exhaustedPosts) parts.push(`${res.exhaustedPosts} bài chưa đủ ảnh`);
    const detail = `${parts.join(' · ')}.`;
    logActivity('media', `Đã tự động chia ảnh cho ${targets.length} bài (${activeCat})`, detail, 'ok');
    toast(`Đã sắp xếp ảnh cho ${targets.length} bài: ${detail}`, res.exhaustedPosts || res.missingCategoryPosts ? 'warn' : 'ok', 6500);
    emit('flower');
  };

  const allConflicts = findScheduleConflicts(state.posts);
  const catCustomDays = getFlowerCustomDays(activeCat);
  const schedMode = state.flower.scheduleMode === 'custom_days' ? 'custom_days' : 'consecutive';
  const perDay = Number(state.flower.postsPerDay) === 2 ? 2 : 1;
  const schedDays = Math.max(0, Number.parseInt(state.flower.scheduleDays, 10) || 0);
  const avoidConflicts = state.flower.avoidConflicts !== false;
  const fixedHours = parseHours(state.flower.customHoursText, true);

  const countCustomDaySlots = () => {
    const excludeIds = new Set(editablePosts.filter((p) => !p.now).map((p) => p.id));
    const taken = avoidConflicts ? collectOccupiedSlots(state.posts, { excludeIds }) : null;
    const minMs = Date.now() + 15 * 60_000;
    let total = 0;
    let free = 0;
    for (const entry of catCustomDays) {
      const hs = parseHours(entry.hours, true);
      for (const h of hs) {
        const key = `${entry.date}T${h}`;
        const dt = new Date(`${key}:00`);
        if (Number.isNaN(dt.getTime()) || dt.getTime() <= minMs) continue;
        total++;
        if (!taken || !taken.has(key)) free++;
      }
    }
    return { total, free };
  };

  const applyCategoryGoldenSchedule = () => {
    const schedTargets = editablePosts.filter((p) => !p.now);
    if (!schedTargets.length) {
      toast('Chưa có bài viết nào cần xếp lịch (các bài đang để Đăng ngay hoặc đã đăng xong).', 'warn');
      return;
    }

    if (schedMode === 'custom_days' && !catCustomDays.length) {
      toast('Hãy thêm ít nhất 1 ngày tùy chọn cho danh mục hoa này trước khi xếp lịch.', 'warn');
      return;
    }

    const excludeIds = new Set(schedTargets.map((p) => p.id));
    const occupied = avoidConflicts ? collectOccupiedSlots(state.posts, { excludeIds }) : null;
    const startVal = state.flower.scheduleStart || fmtDate(new Date());

    const plan = computeGoldenSchedule({
      posts: schedTargets,
      startDate: startVal,
      postsPerDay: perDay,
      maxDays: schedMode === 'consecutive' ? schedDays : 0,
      respectFileDates: schedMode === 'consecutive' && state.flower.respectFileDates,
      customHours: schedMode === 'consecutive' && fixedHours.length >= perDay ? fixedHours : [],
      customSlots: schedMode === 'custom_days' ? catCustomDays : null,
      occupiedSlots: occupied,
      avoidConflicts,
    });

    let count = 0;
    let fileDatesUsed = 0;
    let skippedConflicts = 0;
    let unassigned = 0;
    schedTargets.forEach((p, idx) => {
      const slot = plan[idx];
      if (!slot || !slot.time) {
        unassigned++;
        return;
      }
      p.time = slot.time;
      if (slot.usedFileDate) fileDatesUsed++;
      if (slot.skippedConflict) skippedConflicts++;
      if (!p.done && !p.draft && !p.ref) p.status = 'queued';
      p.updatedAt = new Date().toISOString();
      count++;
    });
    savePosts();

    const parts = [];
    if (schedMode === 'custom_days') {
      parts.push(`Theo ${catCustomDays.length} ngày tùy chọn của "${activeCat}".`);
    } else if (fileDatesUsed) {
      parts.push(`Giữ ngày từ file cho ${fileDatesUsed} bài & gán giờ vàng ${perDay} bài/ngày.`);
    } else {
      parts.push(`Từ ngày ${fmtDMY(startVal)}${schedDays ? ` (${schedDays} ngày liên tiếp)` : ''} · ${perDay} bài/ngày.`);
    }
    if (skippedConflicts) parts.push(`Đã tự né ${skippedConflicts} mốc giờ bị trùng.`);
    if (unassigned) parts.push(`Còn ${unassigned} bài chưa đủ khung giờ trống — hãy tăng số ngày hoặc thêm giờ.`);

    const desc = parts.join(' ');
    logActivity('schedule', `Đã xếp lịch cho ${count}/${schedTargets.length} bài (${activeCat})`, desc, unassigned ? 'warn' : 'ok');
    toast(`Đã xếp lịch ${count}/${schedTargets.length} bài. ${skippedConflicts ? `Đã tự né ${skippedConflicts} giờ trùng. ` : ''}${unassigned ? `Còn ${unassigned} bài chưa đủ khung giờ.` : 'Bạn vẫn sửa riêng ngày/giờ từng bài ở dưới.'}`, unassigned ? 'warn' : 'ok', 7000);
    emit('flower');
  };

  let pickCustomDayVal = state.flower.scheduleStart || fmtDate(new Date());
  const customHoursPresetDefault = state.settings.defaultHours || '08:00, 19:30';
  const customSlotStats = schedMode === 'custom_days' ? countCustomDaySlots() : null;
  const effectiveEndDate =
    schedDays > 0
      ? addDaysISO(state.flower.scheduleStart || fmtDate(new Date()), schedDays - 1)
      : editablePosts.length
        ? addDaysISO(state.flower.scheduleStart || fmtDate(new Date()), Math.max(0, Math.ceil(editablePosts.length / perDay) - 1))
        : state.flower.scheduleStart || fmtDate(new Date());
  const capacitySlots = schedDays > 0 ? schedDays * perDay : editablePosts.length;
  const conflictCount = allConflicts.duplicateSlots.length;
  const otherOccupiedCount = Math.max(0, allConflicts.totalOccupiedSlots - editablePosts.filter((p) => !p.now && p.time).length);

  root.appendChild(
    el('div', { className: 'grid-2', style: 'margin-bottom:16px;' }, [
      // Auto image distribution card
      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head', style: 'margin-bottom:10px;' }, [
          el('div', {}, [
            el('h2', { className: 'panel-title', text: '4. Tự động sắp xếp hình ảnh vào bài' }),
            el('p', { className: 'panel-desc', text: 'Chọn số ảnh mỗi bài (ví dụ 3–4 ảnh) từ kho ảnh danh mục hoa.' }),
          ]),
        ]),
        el('div', { className: 'grid-2', style: 'margin-bottom:10px;' }, [
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Tối thiểu ảnh / bài' }),
            el('input', {
              type: 'number',
              min: 1,
              max: 10,
              value: state.flower.minPerPost,
              onChange: (e) => {
                const v = Math.max(1, Math.min(10, Number.parseInt(e.target.value, 10) || 1));
                state.flower.minPerPost = v;
                if (state.flower.maxPerPost < v) state.flower.maxPerPost = v;
                emit('flower');
              },
            }),
          ]),
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Tối đa ảnh / bài' }),
            el('input', {
              type: 'number',
              min: 1,
              max: 10,
              value: state.flower.maxPerPost,
              onChange: (e) => {
                const v = Math.max(state.flower.minPerPost, Math.min(10, Number.parseInt(e.target.value, 10) || state.flower.minPerPost));
                state.flower.maxPerPost = v;
                emit('flower');
              },
            }),
          ]),
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Lấy từ số ảnh (0 = tất cả)' }),
            el('input', {
              type: 'number',
              min: 0,
              max: 9999,
              value: state.flower.poolLimit,
              onChange: (e) => {
                state.flower.poolLimit = Math.max(0, Number.parseInt(e.target.value, 10) || 0);
                emit('flower');
              },
            }),
          ]),
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Khi hết ảnh chưa dùng' }),
            el('select', {
              value: state.flower.cycle ? 'cycle' : 'once',
              onChange: (e) => {
                state.flower.cycle = e.target.value === 'cycle';
                emit('flower');
              },
            }, [
              el('option', { value: 'cycle', selected: state.flower.cycle, text: 'Xoay vòng để đủ bài' }),
              el('option', { value: 'once', selected: !state.flower.cycle, text: 'Dừng, không lặp lại ảnh' }),
            ]),
          ]),
        ]),
        el('div', { className: 'stack', style: 'gap:6px;margin-bottom:10px;' }, [
          el('label', { className: 'chk' }, [
            el('input', {
              type: 'checkbox',
              checked: state.flower.shuffle,
              onChange: (e) => {
                state.flower.shuffle = e.target.checked;
              },
            }),
            'Xáo trộn ngẫu nhiên thứ tự ảnh trước khi chia',
          ]),
          el('label', { className: 'chk' }, [
            el('input', {
              type: 'checkbox',
              checked: state.flower.replaceExisting,
              onChange: (e) => {
                state.flower.replaceExisting = e.target.checked;
              },
            }),
            'Thay thế ảnh cũ của các bài chưa đăng',
          ]),
          el('label', { className: 'chk' }, [
            el('input', {
              type: 'checkbox',
              checked: shareEnabled,
              onChange: (e) => {
                state.flower.shareSimilarPools = e.target.checked;
                emit('flower');
              },
            }),
            'Dùng chung kho ảnh giữa "Hoa cưới & tình yêu" và "Hoa sinh nhật"',
          ]),
        ]),
        el('div', { className: 'notice info', style: 'margin-bottom:12px;font-size:13px;', text: distPreviewText }),
        el('div', { className: 'row', style: 'gap:8px;' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            text: 'Tự động sắp xếp ảnh',
            onClick: applyDistribution,
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-danger',
            disabled: !editablePosts.some((p) => p.fileIds.length),
            text: 'Gỡ hết ảnh các bài',
            onClick: async () => {
              const ok = await confirmDialog({
                title: 'Gỡ ảnh khỏi các bài chưa đăng',
                message: `Ảnh sẽ được gỡ khỏi ${editablePosts.length} bài chưa đăng trong "${activeCat}" (ảnh gốc vẫn giữ nguyên trong kho ảnh).`,
                confirmLabel: 'Gỡ ảnh',
                danger: true,
              });
              if (!ok) return;
              editablePosts.forEach((p) => {
                p.fileIds = [];
              });
              savePosts();
              toast('Đã gỡ ảnh khỏi các bài chưa đăng.', 'info');
              emit('flower');
            },
          }),
        ]),
      ]),

      // Auto golden-hour + custom multi-date schedule + conflict checker card
      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head', style: 'margin-bottom:10px;' }, [
          el('div', {}, [
            el('h2', { className: 'panel-title', text: '5. Xếp lịch đăng & chống trùng lặp' }),
            el('p', {
              className: 'panel-desc',
              text: 'Hỗ trợ đăng liên tiếp 30 ngày (1–2 bài/ngày giờ vàng) hoặc chọn nhiều ngày/giờ khác nhau cho danh mục hoa này.',
            }),
          ]),
        ]),
        el('div', { className: 'stack', style: 'gap:12px;margin-bottom:12px;' }, [
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Chế độ xếp lịch' }),
            el('div', { className: 'segmented', style: 'width:100%;display:flex;' }, [
              el('button', {
                type: 'button',
                className: `seg-btn${schedMode === 'consecutive' ? ' active' : ''}`,
                style: 'flex:1;',
                text: 'Ngày liên tiếp (giờ vàng)',
                onClick: () => {
                  state.flower.scheduleMode = 'consecutive';
                  emit('flower');
                },
              }),
              el('button', {
                type: 'button',
                className: `seg-btn${schedMode === 'custom_days' ? ' active' : ''}`,
                style: 'flex:1;',
                text: 'Nhiều ngày giờ tùy chọn',
                onClick: () => {
                  state.flower.scheduleMode = 'custom_days';
                  emit('flower');
                },
              }),
            ]),
          ]),

          // Consecutive days mode controls
          ...(schedMode === 'consecutive'
            ? [
                el('label', { className: 'field' }, [
                  el('span', { className: 'field-label', text: 'Tần suất đăng mỗi ngày' }),
                  el('div', { className: 'segmented', style: 'width:100%;display:flex;' }, [
                    el('button', {
                      type: 'button',
                      className: `seg-btn${perDay === 1 ? ' active' : ''}`,
                      style: 'flex:1;',
                      text: '1 bài / ngày (giờ vàng)',
                      onClick: () => {
                        state.flower.postsPerDay = 1;
                        emit('flower');
                      },
                    }),
                    el('button', {
                      type: 'button',
                      className: `seg-btn${perDay === 2 ? ' active' : ''}`,
                      style: 'flex:1;',
                      text: '2 bài / ngày (sáng & tối)',
                      onClick: () => {
                        state.flower.postsPerDay = 2;
                        emit('flower');
                      },
                    }),
                  ]),
                ]),
                el('div', { className: 'grid-2' }, [
                  el('div', { className: 'field' }, [
                    el('span', { className: 'field-label', text: 'Bắt đầu từ ngày' }),
                    createDateField({
                      value: state.flower.scheduleStart,
                      ariaLabel: 'Ngày bắt đầu xếp lịch danh mục hoa',
                      onChange: (v) => {
                        state.flower.scheduleStart = v || fmtDate(new Date());
                        emit('flower');
                      },
                    }),
                  ]),
                  el('label', { className: 'field' }, [
                    el('span', { className: 'field-label', text: 'Số ngày liên tiếp (0 = tự đủ)' }),
                    el('input', {
                      type: 'number',
                      min: 0,
                      max: 365,
                      value: schedDays,
                      onChange: (e) => {
                        state.flower.scheduleDays = Math.max(0, Math.min(365, Number.parseInt(e.target.value, 10) || 0));
                        emit('flower');
                      },
                    }),
                  ]),
                ]),
                el('label', { className: 'field' }, [
                  el('span', { className: 'field-label', text: 'Cố định giờ đăng mỗi ngày (tùy chọn — bỏ trống để tự xoay giờ vàng)' }),
                  el('input', {
                    type: 'text',
                    value: state.flower.customHoursText || '',
                    placeholder: perDay === 2 ? 'Ví dụ: 08:00, 19:30' : 'Ví dụ: 09:00',
                    onChange: (e) => {
                      state.flower.customHoursText = e.target.value;
                    },
                  }),
                ]),
                postsWithFileDates > 0
                  ? el('label', { className: 'chk' }, [
                      el('input', {
                        type: 'checkbox',
                        checked: Boolean(state.flower.respectFileDates),
                        onChange: (e) => {
                          state.flower.respectFileDates = e.target.checked;
                          emit('flower');
                        },
                      }),
                      `Giữ ngày có sẵn trong file (${postsWithFileDates} bài) & tự chọn giờ vàng sáng/tối`,
                    ])
                  : null,
              ]
            : [
                // Custom discrete dates & hours mode for ONE flower category
                el('div', { className: 'row', style: 'gap:8px;align-items:flex-end;' }, [
                  el('div', { className: 'field', style: 'flex:1;min-width:140px;' }, [
                    el('span', { className: 'field-label', text: 'Chọn ngày cần đăng' }),
                    createDateField({
                      value: pickCustomDayVal,
                      ariaLabel: 'Chọn ngày tùy chọn cho danh mục hoa',
                      onChange: (v) => {
                        pickCustomDayVal = v;
                      },
                    }),
                  ]),
                  el('button', {
                    type: 'button',
                    className: 'btn btn-sm',
                    text: '+ Thêm ngày',
                    onClick: () => {
                      if (!pickCustomDayVal) return;
                      if (catCustomDays.some((d) => d.date === pickCustomDayVal)) {
                        toast('Ngày này đã có trong danh sách của danh mục.', 'warn');
                        return;
                      }
                      catCustomDays.push({ date: pickCustomDayVal, hours: customHoursPresetDefault });
                      catCustomDays.sort((a, b) => a.date.localeCompare(b.date));
                      saveFlowerCustomDays();
                      emit('flower');
                    },
                  }),
                  el('button', {
                    type: 'button',
                    className: 'btn btn-sm',
                    text: '+ Thêm 5 ngày tiếp',
                    title: 'Tự động thêm 5 ngày liên tiếp tính từ ngày đang chọn hoặc ngày cuối cùng',
                    onClick: () => {
                      const lastDate = catCustomDays.length
                        ? addDaysISO(catCustomDays[catCustomDays.length - 1].date, 1)
                        : pickCustomDayVal || state.flower.scheduleStart || fmtDate(new Date());
                      let added = 0;
                      for (let i = 0; i < 5; i++) {
                        const d = addDaysISO(lastDate, i);
                        if (!catCustomDays.some((x) => x.date === d)) {
                          catCustomDays.push({ date: d, hours: customHoursPresetDefault });
                          added++;
                        }
                      }
                      catCustomDays.sort((a, b) => a.date.localeCompare(b.date));
                      saveFlowerCustomDays();
                      toast(`Đã thêm ${added} ngày cho "${activeCat}".`, 'ok');
                      emit('flower');
                    },
                  }),
                ]),
                catCustomDays.length
                  ? el(
                      'div',
                      { className: 'stack', style: 'gap:6px;max-height:200px;overflow-y:auto;padding-right:4px;' },
                      catCustomDays.map((item, idx) =>
                        el('div', { className: 'dayrow', style: 'grid-template-columns:minmax(130px, 1fr) minmax(110px, 1fr) auto auto;' }, [
                          el('strong', { text: fmtDayVN(item.date), style: 'font-size:12.5px;' }),
                          el('input', {
                            type: 'text',
                            value: item.hours,
                            placeholder: '08:00, 19:30',
                            onInput: (e) => {
                              item.hours = e.target.value;
                              saveFlowerCustomDays();
                            },
                          }),
                          el('select', {
                            style: 'width:116px;',
                            onChange: (e) => {
                              if (!e.target.value) return;
                              item.hours = e.target.value;
                              saveFlowerCustomDays();
                              emit('flower');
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
                              catCustomDays.splice(idx, 1);
                              saveFlowerCustomDays();
                              emit('flower');
                            },
                          }),
                        ])
                      )
                    )
                  : el('p', {
                      className: 'field-help',
                      text: `Chưa có ngày tùy chọn nào cho "${activeCat}". Hãy chọn ngày rồi bấm "+ Thêm ngày" để đăng nhiều bài ở nhiều ngày/giờ khác nhau.`,
                    }),
                catCustomDays.length
                  ? el('div', { className: 'row-between' }, [
                      el('span', {
                        className: 'field-help mono',
                        text: `${catCustomDays.length} ngày · ${customSlotStats.free}/${customSlotStats.total} khung giờ trống · ${editablePosts.length} bài chờ`,
                      }),
                      el('button', {
                        type: 'button',
                        className: 'btn btn-sm',
                        text: 'Xóa hết ngày đã chọn',
                        onClick: () => {
                          catCustomDays.splice(0, catCustomDays.length);
                          saveFlowerCustomDays();
                          emit('flower');
                        },
                      }),
                    ])
                  : null,
              ]),

          el('label', { className: 'chk' }, [
            el('input', {
              type: 'checkbox',
              checked: avoidConflicts,
              onChange: (e) => {
                state.flower.avoidConflicts = e.target.checked;
                emit('flower');
              },
            }),
            'Tránh trùng ngày/giờ với các bài đã có (tất cả danh mục & bản nháp)',
          ]),
        ]),

        (() => {
          const over29Count = state.posts.filter(
            (p) => !p.done && !p.now && !p.ref && p.status !== 'canceled' && p.time && getPostStatusMeta(p).code === 'over_29_days'
          ).length;
          return [
            el('div', {
              className: `notice ${conflictCount > 0 || over29Count > 0 ? 'warn' : 'info'}`,
              style: 'margin-bottom:12px;font-size:13px;',
              text: [
                schedMode === 'consecutive'
                  ? `Dự kiến: ${fmtDMY(state.flower.scheduleStart)} → ${fmtDMY(effectiveEndDate)} (${schedDays > 0 ? `${schedDays} ngày × ${perDay} bài/ngày = ${capacitySlots} khung giờ` : `tự xếp đủ ${editablePosts.length} bài · ${perDay} bài/ngày`}).`
                  : `Chế độ nhiều ngày tùy chọn cho "${activeCat}": tự phân bổ lần lượt vào các mốc giờ bạn đã chọn.`,
                otherOccupiedCount > 0 ? ` Đang có ${otherOccupiedCount} mốc giờ từ bài khác.` : '',
                conflictCount > 0 ? ` Cảnh báo: phát hiện ${conflictCount} khung giờ đang bị trùng lặp!` : '',
                over29Count > 0 ? ` Có ${over29Count} bài vượt giới hạn hẹn lịch 29 ngày của Facebook.` : '',
                ' (Facebook chỉ nhận hẹn lịch trực tiếp tối đa ~29 ngày tới.)',
              ].join(''),
            }),
            el('div', { className: 'row', style: 'gap:8px;flex-wrap:wrap;' }, [
              el('button', {
                type: 'button',
                className: 'btn btn-primary',
                text:
                  schedMode === 'custom_days'
                    ? `Xếp lịch theo ngày tùy chọn (${catCustomDays.length} ngày)`
                    : schedDays > 0
                      ? `Tự động xếp lịch ${schedDays} ngày (${perDay} bài/ngày)`
                      : `Tự động xếp lịch (${perDay} bài/ngày)`,
                onClick: applyCategoryGoldenSchedule,
              }),
              el('button', {
                type: 'button',
                className: 'btn',
                onClick: () => openOccupiedScheduleModal({ activeCategory: activeCat, postsPerDay: perDay, emitReason: 'flower' }),
              }, [icon('calendar', 14), `Kiểm tra lịch đã có (${allConflicts.totalOccupiedSlots})`]),
              conflictCount > 0
                ? el('button', {
                    type: 'button',
                    className: 'btn btn-sm',
                    text: `Tự động gỡ ${conflictCount} giờ trùng`,
                    onClick: () => resolveScheduleConflicts({ category: '', postsPerDay: perDay, emitReason: 'flower' }),
                  })
                : null,
              over29Count > 0
                ? el('button', {
                    type: 'button',
                    className: 'btn btn-sm',
                    text: `Xếp gọn ${over29Count} bài trong 29 ngày`,
                    onClick: () => fitPostsIntoMeta29Days({ emitReason: 'flower' }),
                  })
                : null,
            ]),
          ];
        })(),
      ]),
    ])
  );

  // Panel 6: Post List with individual Date & Time pickers per post
  const q = state.flower.search.trim().toLowerCase();
  const filteredPosts = categoryPosts.filter((p) => !q || (p.text || '').toLowerCase().includes(q));
  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / PAGE_SIZE));
  if (listPage >= totalPages) listPage = totalPages - 1;
  if (listPage < 0) listPage = 0;
  const pagePosts = filteredPosts.slice(listPage * PAGE_SIZE, (listPage + 1) * PAGE_SIZE);

  root.appendChild(
    el('div', { className: 'filter-bar' }, [
      el('div', { className: 'filter-group' }, [
        el('h2', { className: 'panel-title', text: `Danh sách bài viết — ${activeCat} (${filteredPosts.length})` }),
        totalPages > 1
          ? el('span', { className: 'field-help mono', text: `Trang ${listPage + 1}/${totalPages}` })
          : null,
      ]),
      el('input', {
        type: 'search',
        className: 'filter-search',
        value: state.flower.search,
        placeholder: 'Tìm bài trong danh mục…',
        'aria-label': 'Tìm bài trong danh mục hoa',
        onInput: (e) => {
          state.flower.search = e.target.value;
          listPage = 0;
          emit('flower');
        },
      }),
    ])
  );

  if (!filteredPosts.length) {
    root.appendChild(
      el('div', { className: 'panel' },
        emptyState({
          title: `Chưa có bài viết nào trong danh mục "${activeCat}"`,
          description: 'Tải lên file .docx / .txt ở mục 3 (tự động tách thành toàn bộ danh sách bài đăng), gán bài có sẵn, hoặc thêm bài trống.',
          actionLabel: 'Thêm bài trống',
          onAction: () => {
            state.posts.push(createPost({ category: activeCat }));
            savePosts();
            emit('flower');
          },
        })
      )
    );
    return root;
  }

  const defHour = parseHours(state.settings.defaultHours, true)[0] || '08:00';
  const listWrap = el('div', { className: 'post-list' });

  pagePosts.forEach((p, localIdx) => {
    const orderInCat = listPage * PAGE_SIZE + localIdx + 1;
    const globalIdx = state.posts.indexOf(p);
    const st = getPostStatusMeta(p);
    const locked = state.busySend || p.done || p.status === 'sending';

    const ta = el('textarea', {
      value: p.text,
      disabled: locked,
      placeholder: 'Nhập nội dung bài đăng Facebook…',
      onInput: (e) => {
        p.text = e.target.value;
        p.updatedAt = new Date().toISOString();
        state.dirty = true;
        autoGrowTextarea(e.target, 108);
        savePosts();
      },
    });
    requestAnimationFrame(() => autoGrowTextarea(ta, 108));

    const dateVal = p.time ? p.time.slice(0, 10) : '';
    const timeVal = p.time && p.time.length >= 16 ? p.time.slice(11, 16) : '';

    const slotConflict = !p.now && p.time ? describeSlotConflict(p.time, p.id) : null;

    const timeInp = el('input', {
      type: 'time',
      value: timeVal,
      disabled: locked || p.now,
      style: 'width:128px;',
      'aria-label': `Giờ đăng bài hoa ${orderInCat}`,
      onChange: (e) => {
        const d = dateVal || state.flower.scheduleStart || state.settings.startDate;
        p.time = e.target.value ? `${d}T${e.target.value}` : '';
        if (p.time && !p.done && !p.draft && !p.ref) p.status = 'queued';
        savePosts();
        const clash = describeSlotConflict(p.time, p.id);
        if (clash) toast(`Cảnh báo: ${clash.message}`, 'warn', 5500);
        emit('flower');
      },
    });

    const dateControl = createDateField({
      value: dateVal,
      disabled: locked || p.now,
      ariaLabel: `Ngày đăng bài hoa ${orderInCat}`,
      onChange: (d) => {
        if (!d) {
          p.time = '';
        } else {
          p.time = `${d}T${timeVal || defHour}`;
          if (!p.done && !p.draft && !p.ref) p.status = 'queued';
        }
        savePosts();
        const clash = describeSlotConflict(p.time, p.id);
        if (clash) toast(`Cảnh báo: ${clash.message}`, 'warn', 5500);
        emit('flower');
      },
    });

    const thumbs = el(
      'div',
      { className: 'thumbs' },
      p.fileIds.map((fid) => {
        const m = getMediaItem(fid);
        if (!m) return null;
        const url = getMediaObjectUrl(fid);
        return el('div', { className: 'thumb-item' }, [
          el('img', { src: url, alt: m.name, onClick: () => openLightbox(url, m.name) }),
          !locked
            ? el('button', {
                type: 'button',
                className: 'thumb-del',
                text: '×',
                title: 'Gỡ ảnh khỏi bài',
                onClick: () => {
                  p.fileIds = p.fileIds.filter((id) => id !== fid);
                  savePosts();
                  emit('flower');
                },
              })
            : null,
        ]);
      })
    );

    const reshuffleOneBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      disabled: locked || !state.media.length,
      onClick: () => {
        const min = Math.max(1, Number.parseInt(state.flower.minPerPost, 10) || 1);
        const max = Math.max(min, Number.parseInt(state.flower.maxPerPost, 10) || min);
        const limit = Math.max(0, Number.parseInt(state.flower.poolLimit, 10) || 0);
        const mediaByCat = {};
        state.flowerCategories.forEach((c) => {
          mediaByCat[c] = state.media.filter((m) => m.group === c).map((m) => m.id);
        });
        const res = distributeMultiCategoryMediaToPosts({
          posts: [p],
          mediaByCategory: mediaByCat,
          fallbackMediaIds: categoryMedia.map((m) => m.id),
          minPerPost: min,
          maxPerPost: max,
          poolLimit: limit,
          cycle: true,
          shuffle: true,
          useSharedCategoryPools: shareEnabled,
        });
        p.fileIds = res.assignments[0] || [];
        const usedCats = (res.usedCatsByPost[0] || []).join(' + ');
        savePosts();
        toast(`Đã đổi sang ${p.fileIds.length} ảnh${usedCats ? ` (${usedCats})` : ''} cho bài #${orderInCat}.`, 'ok');
        emit('flower');
      },
    }, [icon('refresh', 14), 'Đổi bộ ảnh']);

    const openEditPostCatsModal = () => {
      const picked = new Set(getPostCategories(p));
      const wrap = el(
        'div',
        { className: 'stack', style: 'gap:6px;max-height:340px;overflow-y:auto;' },
        state.flowerCategories.map((cat) => {
          const mCnt = state.media.filter((m) => m.group === cat).length;
          return el('label', {
            className: 'chk',
            style: 'padding:8px 10px;border:1px solid var(--border);border-radius:8px;justify-content:space-between;',
          }, [
            el('div', { className: 'row', style: 'gap:8px;' }, [
              el('input', {
                type: 'checkbox',
                checked: picked.has(cat),
                onChange: (e) => {
                  if (e.target.checked) picked.add(cat);
                  else picked.delete(cat);
                },
              }),
              el('span', { text: cat, style: 'font-weight:500;' }),
            ]),
            el('span', { className: 'mono', text: `${mCnt} ảnh`, style: 'font-size:12px;color:var(--ink-muted);' }),
          ]);
        })
      );
      openModal({
        title: `Danh mục cho Bài #${orderInCat}`,
        body: [
          el('p', {
            className: 'field-help',
            style: 'margin-bottom:10px;',
            text: 'Chọn 1 hoặc nhiều danh mục (ví dụ: Hoa sinh nhật + Giỏ quà trái cây) để tự động lấy ảnh cân bằng từ tất cả các nhóm đã chọn.',
          }),
          wrap,
        ],
        actions: [
          { label: 'Hủy', className: 'btn' },
          {
            label: 'Lưu danh mục',
            className: 'btn btn-primary',
            onClick: () => {
              setPostCategories(p, [...picked]);
              savePosts();
              toast(`Đã cập nhật danh mục cho Bài #${orderInCat}.`, 'ok');
              emit('flower');
            },
          },
        ],
      });
    };

    const aiQuickBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      disabled: locked,
      onClick: async () => {
        if (!p.text.trim()) {
          toast('Hãy nhập nội dung trước khi biên tập bằng AI.', 'warn');
          return;
        }
        aiQuickBtn.disabled = true;
        try {
          const data = await requestAiEdit({
            provider: state.settings.aiProvider,
            mode: 'single',
            action: 'edit',
            posts: [{ idx: orderInCat, text: p.text }],
            variants: 1,
          });
          p.prevText = p.text;
          p.text = data.text;
          savePosts();
          logActivity('ai', `Biên tập AI bài #${orderInCat} (${activeCat})`, '', 'ok');
          toast(`Đã biên tập bài #${orderInCat} bằng AI.`, 'ok');
          emit('flower');
        } catch (err) {
          toast(err?.message || 'Chưa biên tập được bằng AI.', 'bad');
        } finally {
          aiQuickBtn.disabled = false;
        }
      },
    }, [icon('spark', 14), 'Biên tập AI']);

    listWrap.appendChild(
      el('article', { className: 'post-card' }, [
        el('div', { className: 'post-card-head' }, [
          el('div', { className: 'post-card-title' }, [
            el('span', { text: `Bài #${orderInCat}` }),
            getPostCategories(p).length > 1
              ? el('span', { className: 'meta-sep', text: '·' })
              : null,
            getPostCategories(p).length > 1
              ? el('span', {
                  style: 'font-size:12px;color:var(--primary);font-weight:500;',
                  text: formatPostCategories(p),
                })
              : null,
            p.sourceSlot && SLOT_LABELS[p.sourceSlot]
              ? el('span', { className: 'meta-sep', text: '·' })
              : null,
            p.sourceSlot && SLOT_LABELS[p.sourceSlot]
              ? el('span', { style: 'font-size:12px;color:var(--ink-muted);font-weight:500;', text: SLOT_LABELS[p.sourceSlot] })
              : null,
            el('span', { className: 'meta-sep', text: '·' }),
            el('span', { className: `status-text ${st.tone}`, text: st.label, title: st.reason || '' }),
            el('span', { className: 'meta-sep', text: '·' }),
            el('span', { className: 'mono', text: `${p.fileIds.length} ảnh`, style: 'font-size:12px;color:var(--ink-muted);' }),
            p.sourceDate
              ? el('span', { className: 'mono', text: `· Gợi ý: ${fmtDMY(p.sourceDate)}`, style: 'font-size:12px;color:var(--ink-muted);' })
              : null,
            slotConflict
              ? el('span', { className: 'status-text bad', style: 'font-size:12px;', text: '· Trùng giờ' })
              : null,
          ]),
          el('div', { className: 'row', style: 'gap:6px;' }, [
            el('button', { type: 'button', className: 'btn btn-sm', text: 'Xem trước', onClick: () => previewPostModal(p) }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm btn-danger',
              disabled: state.busySend,
              text: 'Xóa',
              onClick: async () => {
                const ok = await confirmDialog({
                  title: `Xóa Bài #${orderInCat}`,
                  message: 'Bài viết sẽ bị xóa khỏi danh sách. Ảnh trong kho vẫn được giữ nguyên.',
                  confirmLabel: 'Xóa bài',
                  danger: true,
                });
                if (!ok) return;
                if (globalIdx >= 0) state.posts.splice(globalIdx, 1);
                savePosts();
                emit('flower');
              },
            }),
          ]),
        ]),
        createFormatBar(ta),
        ta,
        thumbs.childNodes.length ? thumbs : null,
        el('div', { className: 'row', style: 'margin-top:10px;justify-content:space-between;' }, [
          el('div', { className: 'row', style: 'gap:8px;' }, [
            !locked
              ? el('label', { className: 'btn btn-sm', style: 'cursor:pointer;' }, [
                  icon('image', 14),
                  'Thêm ảnh',
                  el('input', {
                    type: 'file',
                    accept: IMAGE_FILE_ACCEPT,
                    multiple: true,
                    hidden: true,
                    onChange: async (e) => {
                      const { added, rejected, convertedCount } = await addMediaFiles(e.target.files, activeCat);
                      added.forEach((m) => p.fileIds.push(m.id));
                      savePosts();
                      if (rejected.length) {
                        toast(`Đã thêm ${added.length} ảnh. Bỏ qua ${rejected.length} tệp: ${rejected[0].name} (${rejected[0].reason})`, 'warn', 7000);
                      } else if (convertedCount) {
                        toast(`Đã thêm ${added.length} ảnh (chuẩn hóa ${convertedCount} ảnh sang JPG/PNG).`, 'ok');
                      }
                      e.target.value = '';
                      emit('flower');
                    },
                  }),
                ])
              : null,
            reshuffleOneBtn,
            !locked
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: getPostCategories(p).length > 1 ? `Đa danh mục (${getPostCategories(p).length})` : '+ Đa danh mục',
                  title: 'Thêm hoặc bớt danh mục để lấy ảnh từ nhiều nhóm (ví dụ: Hoa sinh nhật + Giỏ quà trái cây)',
                  onClick: openEditPostCatsModal,
                })
              : null,
          ]),
          el('div', { className: 'row', style: 'gap:8px;' }, [
            aiQuickBtn,
            p.prevText
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  disabled: locked,
                  text: 'Hoàn tác',
                  onClick: () => {
                    p.text = p.prevText;
                    p.prevText = '';
                    savePosts();
                    emit('flower');
                  },
                })
              : null,
          ]),
        ]),
        el('hr', { className: 'divider' }),
        el('div', { className: 'row-between', style: 'align-items:flex-end;' }, [
          el('div', { className: 'post-schedule-box' }, [
            el('div', { className: 'field' }, [
              el('span', { className: 'field-label', text: 'Ngày đăng' }),
              dateControl,
            ]),
            el('label', { className: 'field', style: 'min-width:128px;' }, [
              el('span', { className: 'field-label', text: 'Giờ đăng' }),
              timeInp,
            ]),
            el('label', { className: 'chk', style: 'min-height:38px;' }, [
              el('input', {
                type: 'checkbox',
                checked: Boolean(p.now),
                disabled: locked,
                onChange: (e) => {
                  p.now = e.target.checked;
                  if (!p.done && !p.draft && !p.ref) p.status = p.now || p.time ? 'queued' : 'draft';
                  savePosts();
                  emit('flower');
                },
              }),
              'Đăng ngay',
            ]),
          ]),
          !p.done && p.status !== 'canceled'
            ? el('button', {
                type: 'button',
                className: 'btn btn-sm btn-primary',
                disabled: state.busySend,
                text: p.now ? 'Đăng ngay bài này' : 'Gửi lịch bài này',
                onClick: () => openSendConfirmation({ postsToSend: [p], navigate }),
              })
            : null,
        ]),
        slotConflict
          ? el('div', {
              className: 'notice warn',
              style: 'margin-top:10px;font-size:12.5px;',
              text: slotConflict.message,
            })
          : null,
        p.msg
          ? el('div', {
              className: `notice ${p.msgTone === 'ok' ? 'ok' : p.msgTone === 'bad' ? 'bad' : 'info'}`,
              style: 'margin-top:10px;',
              text: p.msg,
            })
          : null,
      ])
    );
  });

  root.appendChild(listWrap);

  if (totalPages > 1) {
    root.appendChild(
      el('div', { className: 'row-between', style: 'margin-top:16px;' }, [
        el('span', {
          className: 'field-help',
          text: `Đang hiển thị bài ${listPage * PAGE_SIZE + 1}–${Math.min((listPage + 1) * PAGE_SIZE, filteredPosts.length)} trong tổng ${filteredPosts.length} bài.`,
        }),
        el('div', { className: 'row', style: 'gap:8px;' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            disabled: listPage === 0,
            text: '← Trang trước',
            onClick: () => {
              listPage = Math.max(0, listPage - 1);
              emit('flower');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            disabled: listPage >= totalPages - 1,
            text: 'Trang sau →',
            onClick: () => {
              listPage = Math.min(totalPages - 1, listPage + 1);
              emit('flower');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            },
          }),
        ]),
      ])
    );
  }

  return root;
}
