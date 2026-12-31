import {
  state,
  createPost,
  savePosts,
  addMediaFiles,
  updateMediaMeta,
  deleteMediaItem,
  getMediaItem,
  getMediaObjectUrl,
  addFlowerCategory,
  renameFlowerCategory,
  deleteFlowerCategory,
  logActivity,
  emit,
} from '../state.js';
import {
  el,
  parseStructuredPosts,
  distributeMediaToPosts,
  computeGoldenSchedule,
  fmtDate,
  fmtDateTimeVN,
  fmtDMY,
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
    ? state.posts.filter((p) => p.category === activeCat && p.status !== 'canceled')
    : [];
  const editablePosts = categoryPosts.filter((p) => !p.done && p.status !== 'sending' && !p.ref);
  const readyPosts = categoryPosts.filter((p) => isPostEligibleToSend(p).ok);
  const categoryMedia = activeCat ? state.media.filter((m) => m.group === activeCat) : [];
  const postsWithFileDates = editablePosts.filter((p) => p.sourceDate).length;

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
        ? el(
            'div',
            { className: 'cat-list' },
            state.flowerCategories.map((cat) => {
              const mCnt = state.media.filter((m) => m.group === cat).length;
              const pCnt = state.posts.filter((p) => p.category === cat && p.status !== 'canceled').length;
              return el('button', {
                type: 'button',
                className: `cat-btn${cat === activeCat ? ' active' : ''}`,
                onClick: () => {
                  state.flower.activeCategory = cat;
                  state.flower.showAllMedia = false;
                  listPage = 0;
                  emit('flower');
                },
              }, [
                el('span', { text: cat }),
                el('span', { className: 'cat-meta', text: `${mCnt} ảnh · ${pCnt} bài` }),
              ]);
            })
          )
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
  const uploadPoolInput = el('input', {
    type: 'file',
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    multiple: true,
    hidden: true,
    onChange: async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      const { added, rejected } = await addMediaFiles(files, activeCat);
      if (rejected.length) {
        toast(`Đã tải ${added.length} ảnh vào "${activeCat}". Bỏ qua ${rejected.length} tệp không hợp lệ.`, 'warn', 6500);
      } else {
        toast(`Đã tải ${added.length} ảnh vào danh mục "${activeCat}".`, 'ok');
      }
      e.target.value = '';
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

  const MAX_POOL_PREVIEW = 18;
  const shownMedia = state.flower.showAllMedia ? categoryMedia : categoryMedia.slice(0, MAX_POOL_PREVIEW);

  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:8px;' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: `2. Kho ảnh danh mục "${activeCat}" (${categoryMedia.length} ảnh)` }),
          el('p', { className: 'panel-desc', text: 'Tải lên hàng loạt ảnh hoa (ví dụ 20 hoặc 50 ảnh). Ảnh được lưu trong trình duyệt (IndexedDB) và không bị mất khi tải lại trang.' }),
        ]),
        el('div', { className: 'row', style: 'gap:8px;' }, [
          el('button', { type: 'button', className: 'btn btn-sm', text: 'Lấy từ Thư viện ảnh', onClick: openPickLibraryMediaModal }),
          el('label', { className: 'btn btn-sm btn-primary', style: 'cursor:pointer;' }, [
            icon('upload', 14),
            'Tải ảnh lên danh mục',
            uploadPoolInput,
          ]),
        ]),
      ]),
      categoryMedia.length
        ? [
            el(
              'div',
              { className: 'pool-grid' },
              shownMedia.map((m) => {
                const url = getMediaObjectUrl(m.id);
                return el('div', { className: 'thumb-item' }, [
                  el('img', { src: url, alt: m.name, loading: 'lazy', onClick: () => openLightbox(url, m.name) }),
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
                  }),
                ]);
              })
            ),
            categoryMedia.length > MAX_POOL_PREVIEW
              ? el('div', { className: 'row', style: 'margin-top:10px;' }, [
                  el('button', {
                    type: 'button',
                    className: 'btn btn-sm',
                    text: state.flower.showAllMedia
                      ? 'Thu gọn danh sách ảnh'
                      : `Xem tất cả ${categoryMedia.length} ảnh`,
                    onClick: () => {
                      state.flower.showAllMedia = !state.flower.showAllMedia;
                      emit('flower');
                    },
                  }),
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
    let withDate = 0;
    parsed.forEach((item) => {
      if (item.date) withDate++;
      state.posts.push(
        createPost({
          text: item.text,
          category: activeCat,
          sourceDate: item.date || '',
          sourceSlot: item.slot || '',
          productHint: item.productHint || '',
        })
      );
    });
    savePosts();
    const detail = withDate ? `Nhận diện ${withDate} bài có sẵn ngày đăng & buổi trong tệp.` : '';
    logActivity('post', `Đã tách ${parsed.length} bài vào danh mục "${activeCat}"`, `${sourceLabel ? `Nguồn: ${sourceLabel}. ` : ''}${detail}`, 'ok');
    const msg = `Đã tách tự động ${parsed.length} bài đăng${sourceLabel ? ` từ "${sourceLabel}"` : ''} vào danh mục "${activeCat}".${withDate ? ` Đã nhận diện ${withDate} bài có ngày/buổi sẵn.` : ''}`;
    importStatusEl.textContent = msg;
    toast(`Đã tách tự động ${parsed.length} bài đăng vào "${activeCat}".`, 'ok', 6000);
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
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.category !== activeCat && p.status !== 'canceled');
    if (!candidates.length) {
      toast('Không có bài viết nào ngoài danh mục này để gán thêm.', 'info');
      return;
    }
    const picked = new Set();
    const wrap = el('div', { className: 'stack', style: 'max-height:360px;overflow-y:auto;gap:6px;' });
    const renderCandidates = () => {
      wrap.textContent = '';
      candidates.forEach(({ p, idx }) => {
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
                text: `Bài ${idx + 1}: ${(p.text || '(Trống)').replace(/\s+/g, ' ').slice(0, 72)}`,
                style: 'font-size:13px;font-weight:500;',
              }),
              el('div', {
                text: p.category ? `Danh mục hiện tại: ${p.category}` : 'Chưa gắn danh mục hoa',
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
          label: 'Gán vào danh mục',
          className: 'btn btn-primary',
          onClick: () => {
            if (!picked.size) {
              toast('Hãy tích chọn ít nhất 1 bài viết.', 'warn');
              return false;
            }
            state.posts.forEach((p) => {
              if (picked.has(p.id)) p.category = activeCat;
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
      el('div', { style: 'margin-bottom:10px;' }, [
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
  const effectivePoolSize = poolLimitNum > 0 ? Math.min(poolLimitNum, categoryMedia.length) : categoryMedia.length;
  const distPreviewText = !categoryMedia.length
    ? 'Chưa có ảnh trong kho để chia. Hãy tải ảnh ở mục 2.'
    : !editablePosts.length
      ? 'Chưa có bài viết chưa đăng nào trong danh mục. Hãy tải file bài đăng ở mục 3.'
      : `Sẵn sàng tự động sắp xếp ảnh từ ${effectivePoolSize}/${categoryMedia.length} ảnh cho ${editablePosts.length} bài viết (mỗi bài ${minVal === maxVal ? minVal : `${minVal}–${maxVal}`} ảnh, không trùng ảnh trong cùng 1 bài).`;

  const applyDistribution = () => {
    if (!categoryMedia.length) {
      toast('Hãy tải ảnh vào danh mục hoa trước khi sắp xếp.', 'warn');
      return;
    }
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

    const res = distributeMediaToPosts({
      mediaIds: categoryMedia.map((m) => m.id),
      postCount: targets.length,
      minPerPost: min,
      maxPerPost: max,
      poolLimit: limit,
      cycle: state.flower.cycle,
      shuffle: state.flower.shuffle,
    });

    targets.forEach((p, i) => {
      p.fileIds = res.assignments[i] || [];
      p.updatedAt = new Date().toISOString();
    });
    savePosts();

    const detail = `Tổng ${res.totalSlots} lượt ảnh từ ${res.uniqueUsedCount}/${res.poolUsedCount} ảnh nguồn${res.exhaustedPosts ? ` (${res.exhaustedPosts} bài chưa đủ ảnh do tắt xoay vòng)` : ''}.`;
    logActivity('media', `Đã tự động chia ảnh cho ${targets.length} bài (${activeCat})`, detail, 'ok');
    toast(`Đã sắp xếp ảnh cho ${targets.length} bài: ${detail}`, res.exhaustedPosts ? 'warn' : 'ok', 6500);
    emit('flower');
  };

  const applyCategoryGoldenSchedule = () => {
    const schedTargets = editablePosts.filter((p) => !p.now);
    if (!schedTargets.length) {
      toast('Chưa có bài viết nào cần xếp lịch (các bài đang để Đăng ngay hoặc đã đăng xong).', 'warn');
      return;
    }
    const perDay = Number(state.flower.postsPerDay) === 2 ? 2 : 1;
    const plan = computeGoldenSchedule({
      posts: schedTargets,
      startDate: state.flower.scheduleStart || fmtDate(new Date()),
      postsPerDay: perDay,
      respectFileDates: state.flower.respectFileDates,
    });

    let count = 0;
    let fileDatesUsed = 0;
    schedTargets.forEach((p, idx) => {
      const slot = plan[idx];
      if (!slot || !slot.time) return;
      p.time = slot.time;
      if (slot.usedFileDate) fileDatesUsed++;
      if (!p.done && !p.draft && !p.ref) p.status = 'queued';
      p.updatedAt = new Date().toISOString();
      count++;
    });
    savePosts();
    const desc = fileDatesUsed
      ? `Giữ ngày từ file cho ${fileDatesUsed} bài & gán giờ vàng ${perDay} bài/ngày.`
      : `Từ ngày ${fmtDMY(state.flower.scheduleStart)} · ${perDay} bài/ngày (giờ vàng).`;
    logActivity('schedule', `Đã xếp lịch giờ vàng cho ${count} bài (${activeCat})`, desc, 'ok');
    toast(`Đã xếp lịch ${count} bài (${perDay} bài/ngày, tự chọn khung giờ vàng). Bạn vẫn sửa riêng ngày/giờ từng bài ở dưới.`, 'ok', 6500);
    emit('flower');
  };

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

      // Auto golden-hour schedule card (1 or 2 posts/day)
      el('div', { className: 'panel' }, [
        el('div', { className: 'panel-head', style: 'margin-bottom:10px;' }, [
          el('div', {}, [
            el('h2', { className: 'panel-title', text: '5. Xếp lịch tự động khung giờ vàng' }),
            el('p', { className: 'panel-desc', text: 'Chọn 1 bài/ngày hoặc 2 bài/ngày (sáng & tối). Bạn vẫn chỉnh sửa ngày giờ riêng ở từng bài.' }),
          ]),
        ]),
        el('div', { className: 'stack', style: 'gap:12px;margin-bottom:12px;' }, [
          el('label', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Tần suất đăng mỗi ngày' }),
            el('div', { className: 'segmented', style: 'width:100%;display:flex;' }, [
              el('button', {
                type: 'button',
                className: `seg-btn${Number(state.flower.postsPerDay) === 1 ? ' active' : ''}`,
                style: 'flex:1;',
                text: '1 bài / ngày (giờ vàng)',
                onClick: () => {
                  state.flower.postsPerDay = 1;
                  emit('flower');
                },
              }),
              el('button', {
                type: 'button',
                className: `seg-btn${Number(state.flower.postsPerDay) === 2 ? ' active' : ''}`,
                style: 'flex:1;',
                text: '2 bài / ngày (sáng & tối)',
                onClick: () => {
                  state.flower.postsPerDay = 2;
                  emit('flower');
                },
              }),
            ]),
          ]),
          el('div', { className: 'field' }, [
            el('span', { className: 'field-label', text: 'Bắt đầu xếp lịch từ ngày' }),
            createDateField({
              value: state.flower.scheduleStart,
              ariaLabel: 'Ngày bắt đầu xếp lịch danh mục hoa',
              onChange: (v) => {
                state.flower.scheduleStart = v || fmtDate(new Date());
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
        ]),
        el('div', {
          className: 'notice info',
          style: 'margin-bottom:12px;font-size:13px;',
          text:
            Number(state.flower.postsPerDay) === 2
              ? 'Hệ thống tự chọn khung giờ vàng sáng & tối cách đều nhau (ví dụ 08:00 & 19:30, 08:30 & 20:00, 09:00 & 19:30…). Lưu ý: Facebook chỉ nhận hẹn lịch tối đa khoảng 29 ngày tới.'
              : 'Hệ thống tự chọn 1 khung giờ vàng tối ưu mỗi ngày (08:00, 19:30, 11:30, 20:00, 09:00, 17:30…). Lưu ý: Facebook chỉ nhận hẹn lịch tối đa khoảng 29 ngày tới.',
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          text: `Tự động xếp lịch (${Number(state.flower.postsPerDay) === 2 ? '2 bài/ngày' : '1 bài/ngày'})`,
          onClick: applyCategoryGoldenSchedule,
        }),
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
      disabled: locked || !categoryMedia.length,
      onClick: () => {
        const min = Math.max(1, Number.parseInt(state.flower.minPerPost, 10) || 1);
        const max = Math.max(min, Number.parseInt(state.flower.maxPerPost, 10) || min);
        const limit = Math.max(0, Number.parseInt(state.flower.poolLimit, 10) || 0);
        const res = distributeMediaToPosts({
          mediaIds: categoryMedia.map((m) => m.id),
          postCount: 1,
          minPerPost: min,
          maxPerPost: max,
          poolLimit: limit,
          cycle: true,
          shuffle: true,
        });
        p.fileIds = res.assignments[0] || [];
        savePosts();
        toast(`Đã đổi sang ${p.fileIds.length} ảnh ngẫu nhiên cho bài #${orderInCat}.`, 'ok');
        emit('flower');
      },
    }, [icon('refresh', 14), 'Đổi bộ ảnh']);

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
            p.sourceSlot && SLOT_LABELS[p.sourceSlot]
              ? el('span', { className: 'meta-sep', text: '·' })
              : null,
            p.sourceSlot && SLOT_LABELS[p.sourceSlot]
              ? el('span', { style: 'font-size:12px;color:var(--ink-muted);font-weight:500;', text: SLOT_LABELS[p.sourceSlot] })
              : null,
            el('span', { className: 'meta-sep', text: '·' }),
            el('span', { className: `status-text ${st.tone}`, text: st.label }),
            el('span', { className: 'meta-sep', text: '·' }),
            el('span', { className: 'mono', text: `${p.fileIds.length} ảnh`, style: 'font-size:12px;color:var(--ink-muted);' }),
            p.sourceDate
              ? el('span', { className: 'mono', text: `· Gợi ý: ${fmtDMY(p.sourceDate)}`, style: 'font-size:12px;color:var(--ink-muted);' })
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
                    accept: 'image/jpeg,image/png,image/webp,image/gif',
                    multiple: true,
                    hidden: true,
                    onChange: async (e) => {
                      const { added, rejected } = await addMediaFiles(e.target.files, activeCat);
                      added.forEach((m) => p.fileIds.push(m.id));
                      savePosts();
                      if (rejected.length) toast(`Bỏ qua ${rejected.length} tệp không hợp lệ.`, 'warn');
                      emit('flower');
                    },
                  }),
                ])
              : null,
            reshuffleOneBtn,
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
