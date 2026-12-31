import {
  state,
  createPost,
  savePosts,
  addMediaFiles,
  getMediaItem,
  getMediaObjectUrl,
  ensureFlowerCategory,
  setPostCategories,
  logActivity,
  emit,
} from '../state.js';
import {
  el,
  parseStructuredPosts,
  extractPostIndexFromFilename,
  classifyPostCategories,
  distributeMediaToPosts,
  distributeMultiCategoryMediaToPosts,
  getPostCategories,
  formatPostCategories,
  IMAGE_FILE_ACCEPT,
  getImageFormatLabel,
  fmtDateTimeVN,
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
import { describeSlotConflict } from '../components/scheduleConflictModal.js';

export function renderComposer({ navigate }) {
  const root = el('div');

  const eligiblePosts = state.posts.filter((p) => isPostEligibleToSend(p).ok);

  root.appendChild(
    pageHeader({
      title: 'Soạn thảo bài viết',
      subtitle: 'Tạo, tách hàng loạt từ văn bản/DOCX/TXT, gắn ảnh tự động theo số thứ tự và gửi lên Facebook.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn',
          onClick: () => navigate('flowers'),
        }, [icon('flower', 15), 'Danh mục hoa']),
        el('button', {
          type: 'button',
          className: 'btn',
          onClick: () => {
            state.posts.push(createPost());
            savePosts();
            logActivity('post', 'Đã thêm bài viết trống', '', 'info');
            emit('posts');
          },
        }, [icon('plus', 15), 'Thêm bài trống']),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          disabled: state.busySend || !eligiblePosts.length,
          onClick: () => openSendConfirmation({ postsToSend: eligiblePosts, navigate }),
        }, [icon('send', 15), `Gửi ${eligiblePosts.length} bài hợp lệ`]),
      ],
    })
  );

  // Zone 1: Bulk Import & Content Input
  const bulkTa = el('textarea', {
    placeholder: 'Dán nội dung tại đây. Mở đầu mỗi bài bằng "Bài 1:", "Bài 2:" hoặc ngăn cách bằng dòng ---',
    value: state.composer.bulkText,
    style: 'min-height:132px;',
    onInput: (e) => {
      state.composer.bulkText = e.target.value;
    },
  });
  const importMsg = el('p', { className: 'field-help', text: '' });

  const docInput = el('input', {
    type: 'file',
    accept: '.docx,.txt,.md',
    onChange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        let text = '';
        if (/\.docx$/i.test(f.name)) {
          if (typeof window.mammoth === 'undefined') {
            throw new Error('Thư viện đọc DOCX chưa tải xong. Vui lòng thử lại hoặc dán văn bản trực tiếp.');
          }
          const ab = await f.arrayBuffer();
          const res = await window.mammoth.extractRawText({ arrayBuffer: ab });
          text = res.value || '';
        } else {
          text = await f.text();
        }
        bulkTa.value = text;
        state.composer.bulkText = text;
        const previewCount = parseStructuredPosts(text).length;
        importMsg.textContent = `Đã đọc "${f.name}" — phát hiện ${previewCount} bài viết. Bấm "Tách thành các bài" để thêm vào danh sách.`;
        toast(`Đã đọc tệp ${f.name} (${previewCount} bài).`, 'ok');
      } catch (err) {
        importMsg.textContent = err?.message || 'Không đọc được tệp. Hãy sao chép và dán nội dung.';
        toast('Không đọc được tệp đã chọn.', 'bad');
      }
      e.target.value = '';
    },
  });

  const activePostsList = state.posts.filter(
    (p) => p.status !== 'canceled' && !p.done && p.status !== 'published' && p.status !== 'scheduled_meta'
  );

  const autoAssignMediaToPosts = (targets, { onlyMissing = false, preferredPoolIds = [] } = {}) => {
    const validTargets = onlyMissing
      ? targets.filter((p) => !p.fileIds.some((id) => Boolean(getMediaItem(id))))
      : targets;
    if (!validTargets.length || !state.media.length) {
      return { matchedPosts: 0, totalSlots: 0, fallbackPosts: 0, multiCategoryPosts: 0 };
    }

    const mediaByCat = {};
    state.flowerCategories.forEach((c) => {
      mediaByCat[c] = state.media.filter((m) => m.group === c).map((m) => m.id);
    });

    const min = Math.max(1, Number.parseInt(state.flower.minPerPost, 10) || 3);
    const max = Math.max(min, Number.parseInt(state.flower.maxPerPost, 10) || 4);

    // Step 1: Assign from matching flower categories (with shared similar pools enabled)
    const dist = distributeMultiCategoryMediaToPosts({
      posts: validTargets,
      mediaByCategory: mediaByCat,
      minPerPost: min,
      maxPerPost: max,
      cycle: true,
      shuffle: true,
      useSharedCategoryPools: state.flower.shareSimilarPools !== false,
    });

    let matchedPosts = 0;
    let totalSlots = 0;
    const stillMissing = [];
    validTargets.forEach((p, i) => {
      if (dist.assignments[i]?.length) {
        p.fileIds = dist.assignments[i];
        matchedPosts++;
        totalSlots += p.fileIds.length;
      } else {
        stillMissing.push(p);
      }
    });

    // Step 2: Fallback for posts whose category pool is empty (or posts without a category)
    // Prefer newly uploaded/general-group media first, then all available media in library
    let fallbackPosts = 0;
    if (stillMissing.length) {
      const catSet = new Set(state.flowerCategories);
      const generalIds = state.media
        .filter((m) => !catSet.has(m.group) || m.group === 'Chung' || m.group === 'Nhập hàng loạt')
        .map((m) => m.id);
      const fallbackPool = preferredPoolIds.length
        ? preferredPoolIds
        : generalIds.length
          ? generalIds
          : state.media.map((m) => m.id);

      const effMin = Math.min(min, fallbackPool.length);
      const effMax = Math.min(max, fallbackPool.length);
      const fbDist = distributeMediaToPosts({
        mediaIds: fallbackPool,
        postCount: stillMissing.length,
        minPerPost: effMin,
        maxPerPost: effMax,
        cycle: true,
        shuffle: true,
      });

      stillMissing.forEach((p, i) => {
        if (fbDist.assignments[i]?.length) {
          p.fileIds = fbDist.assignments[i];
          matchedPosts++;
          fallbackPosts++;
          totalSlots += p.fileIds.length;
        }
      });
    }

    return {
      matchedPosts,
      totalSlots,
      fallbackPosts,
      multiCategoryPosts: dist.multiCategoryPosts || 0,
    };
  };

  const batchImgInput = el('input', {
    type: 'file',
    accept: IMAGE_FILE_ACCEPT,
    multiple: true,
    onChange: async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      toast(`Đang xử lý & chuẩn hóa định dạng Fanpage cho ${files.length} ảnh…`, 'info', 4500);
      const { added, rejected, enhancedCount, convertedCount } = await addMediaFiles(files, 'Nhập hàng loạt');
      const unmatchedMedia = [];
      let matched = 0;

      for (const media of added) {
        const idx = extractPostIndexFromFilename(media.name);
        const post = idx && idx <= activePostsList.length ? activePostsList[idx - 1] : null;
        if (post && !post.done && post.status !== 'canceled') {
          if (!post.fileIds.includes(media.id)) post.fileIds.push(media.id);
          matched++;
        } else {
          unmatchedMedia.push(media);
        }
      }

      // Auto-distribute unmatched photos across active posts that still have no images
      let autoAttachedPosts = 0;
      let autoAttachedSlots = 0;
      if (unmatchedMedia.length && activePostsList.length) {
        const targetMissing = activePostsList.filter(
          (p) => !p.ref && !p.fileIds.some((id) => Boolean(getMediaItem(id)))
        );
        if (targetMissing.length) {
          const min = Math.max(1, Number.parseInt(state.flower.minPerPost, 10) || 3);
          const max = Math.max(min, Number.parseInt(state.flower.maxPerPost, 10) || 4);
          const poolIds = unmatchedMedia.map((m) => m.id);
          const dist = distributeMediaToPosts({
            mediaIds: poolIds,
            postCount: targetMissing.length,
            minPerPost: Math.min(min, poolIds.length),
            maxPerPost: Math.min(max, poolIds.length),
            cycle: true,
            shuffle: true,
          });
          targetMissing.forEach((p, i) => {
            if (dist.assignments[i]?.length) {
              p.fileIds = dist.assignments[i];
              autoAttachedPosts++;
              autoAttachedSlots += p.fileIds.length;
            }
          });
        }
      }

      savePosts();
      const parts = [];
      if (matched) parts.push(`Đã ghép ${matched} ảnh theo số thứ tự bài.`);
      if (autoAttachedPosts) parts.push(`Đã tự phân phối ${autoAttachedSlots} lượt ảnh vào ${autoAttachedPosts} bài chưa có ảnh.`);
      if (!matched && !autoAttachedPosts && added.length) parts.push(`Đã lưu ${added.length} ảnh vào Thư viện ảnh.`);
      if (convertedCount) parts.push(`Chuẩn hóa ${convertedCount} ảnh sang JPG/PNG.`);
      if (enhancedCount) parts.push(`Tối ưu ${enhancedCount} ảnh.`);
      if (rejected.length) parts.push(`Từ chối ${rejected.length} tệp: ${rejected[0].name} (${rejected[0].reason}).`);
      importMsg.textContent = parts.join(' ');
      toast(parts[0] || `Đã tải lên ${added.length} ảnh.`, rejected.length ? 'warn' : 'ok', 6500);
      e.target.value = '';
      emit('posts');
    },
  });

  const openMultiCategoryModal = (post, displayNum) => {
    const picked = new Set(getPostCategories(post));
    const list = el(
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
      title: `Chọn danh mục cho Bài ${displayNum}`,
      body: [
        el('p', {
          className: 'field-help',
          style: 'margin-bottom:10px;',
          text: 'Bạn có thể chọn 1 hoặc nhiều danh mục (ví dụ: Hoa sinh nhật + Giỏ quà trái cây) để hệ thống lấy ảnh cân bằng từ tất cả các danh mục đã chọn.',
        }),
        list,
      ],
      actions: [
        { label: 'Hủy', className: 'btn' },
        {
          label: 'Lưu danh mục',
          className: 'btn btn-primary',
          onClick: () => {
            setPostCategories(post, [...picked]);
            savePosts();
            toast(`Đã cập nhật danh mục cho Bài ${displayNum}.`, 'ok');
            emit('posts');
          },
        },
      ],
    });
  };

  let importCategory = '__auto__';
  const importCatSel = el(
    'select',
    {
      'aria-label': 'Gắn danh mục hoa khi tách bài',
      onChange: (e) => {
        importCategory = e.target.value;
      },
    },
    [
      el('option', { value: '__auto__', selected: true, text: 'Tự động phân loại theo nội dung (khuyến nghị)' }),
      el('option', { value: '', text: 'Không gắn danh mục' }),
      ...state.flowerCategories.map((c) => el('option', { value: c, text: c })),
    ]
  );

  const summarizeCategories = (postsArr) => {
    const counts = new Map();
    let multiCount = 0;
    postsArr.forEach((p) => {
      const cats = getPostCategories(p);
      if (cats.length >= 2) multiCount++;
      cats.forEach((c) => counts.set(c, (counts.get(c) || 0) + 1));
    });
    const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} (${n})`);
    if (multiCount) parts.push(`Đa danh mục: ${multiCount} bài`);
    return parts.join(', ');
  };

  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'panel-head', style: 'margin-bottom:10px;' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: 'Nhập nội dung & tách bài hàng loạt' }),
          el('p', { className: 'panel-desc', text: 'Hỗ trợ dán văn bản trực tiếp, tệp DOCX/TXT/MD (tự bỏ tiêu đề mở đầu và dòng ghi chú nội bộ) và tự động chia ảnh theo số thứ tự.' }),
        ]),
      ]),
      el('div', {}, [createFormatBar(bulkTa), bulkTa]),
      el('div', { className: 'row', style: 'margin-top:10px;margin-bottom:12px;flex-wrap:wrap;' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          text: 'Tách thành các bài',
          onClick: () => {
            const raw = bulkTa.value.trim();
            if (!raw) {
              toast('Hãy dán nội dung bài viết trước khi tách.', 'warn');
              return;
            }
            const parsed = parseStructuredPosts(raw);
            if (!parsed.length) {
              toast('Không tìm thấy nội dung bài viết hợp lệ.', 'bad');
              return;
            }
            const created = [];
            parsed.forEach((item) => {
              let cats = [];
              if (importCategory === '__auto__') {
                const detected = classifyPostCategories({
                  text: item.text,
                  productHint: item.productHint || '',
                  availableCategories: state.flowerCategories,
                });
                cats = detected.map((c) => ensureFlowerCategory(c)).filter(Boolean);
              } else if (importCategory) {
                cats = [importCategory];
              }
              const postObj = createPost({
                text: item.text,
                category: cats[0] || '',
                categories: cats,
                sourceDate: item.date || '',
                sourceSlot: item.slot || '',
                productHint: item.productHint || '',
              });
              state.posts.push(postObj);
              created.push(postObj);
            });
            bulkTa.value = '';
            state.composer.bulkText = '';
            savePosts();
            const catSummary = importCategory === '__auto__' ? summarizeCategories(created) : importCategory ? `Danh mục: ${importCategory}` : '';
            importMsg.textContent = `Đã thêm ${created.length} bài viết.${catSummary ? ` Phân loại: ${catSummary}.` : ''}`;
            logActivity('post', `Đã tách và thêm ${created.length} bài viết`, catSummary, 'ok');
            toast(`Đã thêm ${created.length} bài viết${catSummary ? ` · ${catSummary}` : ''}.`, 'ok', 6500);
            emit('posts');
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn',
          text: 'Tự phân loại & chia ảnh theo danh mục',
          onClick: () => {
            const targets = activePostsList.filter((p) => !p.ref);
            if (!targets.length) {
              toast('Chưa có bài viết chưa đăng nào để phân loại.', 'warn');
              return;
            }
            targets.forEach((p) => {
              const detected = classifyPostCategories({
                text: p.text,
                productHint: p.productHint || '',
                availableCategories: state.flowerCategories,
              });
              const ensured = detected.map((c) => ensureFlowerCategory(c)).filter(Boolean);
              if (ensured.length) setPostCategories(p, ensured);
            });
            let assignedMsg = '';
            if (state.media.length) {
              const res = autoAssignMediaToPosts(targets, { onlyMissing: false });
              assignedMsg = res.totalSlots
                ? ` Đã phân phối ${res.totalSlots} lượt ảnh cho ${res.matchedPosts}/${targets.length} bài${res.multiCategoryPosts ? ` (cân bằng ${res.multiCategoryPosts} bài đa danh mục)` : ''}${res.fallbackPosts ? ` (lấy từ kho ảnh chung cho ${res.fallbackPosts} bài)` : ''}.`
                : ' Chưa có ảnh khả dụng trong kho để gắn.';
            }
            savePosts();
            const catSummary = summarizeCategories(targets);
            importMsg.textContent = `Đã phân loại ${targets.length} bài: ${catSummary || 'chưa rõ danh mục'}.${assignedMsg}`;
            logActivity('post', `Tự phân loại ${targets.length} bài viết`, `${catSummary}${assignedMsg}`, 'ok');
            toast(`Đã phân loại ${targets.length} bài.${assignedMsg}`, 'ok', 6500);
            emit('posts');
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn',
          text: 'Thu gọn dòng trống',
          onClick: () => {
            let count = 0;
            state.posts.forEach((p) => {
              if (!p.done && p.text && /\n[ \t]*\n/.test(p.text)) {
                p.text = p.text.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
                count++;
              }
            });
            savePosts();
            toast(count ? `Đã thu gọn dòng trống cho ${count} bài.` : 'Không có bài nào thừa dòng trống.', 'info');
            emit('posts');
          },
        }),
      ]),
      el('div', { className: 'grid-3' }, [
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Nhập từ tệp (.docx, .txt, .md)' }),
          docInput,
        ]),
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Gắn danh mục hoa khi tách' }),
          importCatSel,
        ]),
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Tải & ghép ảnh hàng loạt theo số thứ tự' }),
          batchImgInput,
        ]),
      ]),
      importMsg.textContent || true ? el('div', { style: 'margin-top:8px;' }, importMsg) : null,
    ])
  );

  // Zone 2: Posts Toolbar (exclude canceled, published, and already-submitted Meta scheduled posts)
  const query = state.composer.search.trim().toLowerCase();
  const historyHiddenCount = state.posts.filter(
    (p) => p.done || p.status === 'published' || p.status === 'scheduled_meta'
  ).length;
  const visiblePosts = state.posts
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.status !== 'canceled' && !p.done && p.status !== 'published' && p.status !== 'scheduled_meta')
    .filter(({ p }) => (!query ? true : (p.text || '').toLowerCase().includes(query)))
    .map((item, visibleIdx) => ({ ...item, displayNum: visibleIdx + 1, visibleIdx }));

  if (historyHiddenCount > 0) {
    root.appendChild(
      el('div', { className: 'notice info row-between', style: 'margin-bottom:12px;gap:10px;align-items:center;' }, [
        el('span', {
          text: `Đã chuyển ${historyHiddenCount} bài đã đăng / đã lên lịch trên Facebook sang mục Lịch sử đăng bài để gọn danh sách soạn thảo.`,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: 'Xem Lịch sử đăng bài',
          onClick: () => navigate('published'),
        }),
      ])
    );
  }

  const missingImgTargets = state.mediaLoaded
    ? activePostsList.filter((p) => !p.ref && !p.fileIds.some((id) => Boolean(getMediaItem(id))))
    : [];
  if (missingImgTargets.length > 0 && state.media.length > 0) {
    root.appendChild(
      el('div', { className: 'notice warn row-between', style: 'margin-bottom:12px;gap:10px;align-items:center;flex-wrap:wrap;' }, [
        el('span', {
          text: `Hiện có ${missingImgTargets.length} bài viết chưa có ảnh (kho đang có ${state.media.length} ảnh đã tải lên).`,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-primary',
          text: `Tự gắn ảnh cho ${missingImgTargets.length} bài thiếu ảnh`,
          onClick: () => {
            const res = autoAssignMediaToPosts(activePostsList.filter((p) => !p.ref), { onlyMissing: true });
            savePosts();
            logActivity(
              'media',
              `Tự gắn ảnh cho ${res.matchedPosts} bài thiếu ảnh`,
              `Đã phân phối ${res.totalSlots} lượt ảnh${res.fallbackPosts ? ` (kho ảnh chung cho ${res.fallbackPosts} bài)` : ''}.`,
              'ok'
            );
            toast(
              res.matchedPosts
                ? `Đã gắn ảnh cho ${res.matchedPosts} bài (${res.totalSlots} lượt ảnh).`
                : 'Không có ảnh khả dụng để gắn.',
              res.matchedPosts ? 'ok' : 'warn',
              6000
            );
            emit('posts');
          },
        }),
      ])
    );
  }

  const toolbar = el('div', { className: 'filter-bar' }, [
    el('div', { className: 'filter-group' }, [
      el('h2', {
        className: 'panel-title',
        text: `Danh sách bài viết (${visiblePosts.length})`,
      }),
      el('div', { className: 'segmented' }, [
        el('button', {
          type: 'button',
          className: `seg-btn${!state.composer.compact ? ' active' : ''}`,
          text: 'Thẻ đầy đủ',
          onClick: () => {
            state.composer.compact = false;
            emit('posts');
          },
        }),
        el('button', {
          type: 'button',
          className: `seg-btn${state.composer.compact ? ' active' : ''}`,
          text: 'Xem thu gọn',
          onClick: () => {
            state.composer.compact = true;
            emit('posts');
          },
        }),
      ]),
    ]),
    el('input', {
      type: 'search',
      className: 'filter-search',
      value: state.composer.search,
      placeholder: 'Tìm nội dung bài viết…',
      'aria-label': 'Tìm nội dung bài viết',
      onInput: (e) => {
        state.composer.search = e.target.value;
        emit('posts');
      },
    }),
  ]);

  root.appendChild(toolbar);

  if (!visiblePosts.length) {
    root.appendChild(
      el('div', { className: 'panel' },
        emptyState({
          title: state.posts.length ? 'Không tìm thấy bài phù hợp' : 'Chưa có bài viết nào',
          description: state.posts.length
            ? 'Thử xóa từ khóa tìm kiếm để xem toàn bộ danh sách bài viết.'
            : 'Dán nội dung ở khung trên để tách hàng loạt hoặc bấm "Thêm bài trống".',
          actionLabel: 'Thêm bài trống',
          onAction: () => {
            state.posts.push(createPost());
            savePosts();
            emit('posts');
          },
        })
      )
    );
    return root;
  }

  const defHour = parseHours(state.settings.defaultHours, true)[0] || '08:00';

  if (state.composer.compact) {
    root.appendChild(
      el(
        'div',
        { className: 'panel', style: 'padding:0;overflow:hidden;' },
        visiblePosts.map(({ p, displayNum }) => {
          const st = getPostStatusMeta(p);
          const validImgCnt = p.fileIds.filter((id) => Boolean(getMediaItem(id))).length;
          return el('div', { className: 'post-card-compact' }, [
            el('strong', { className: 'mono', text: `Bài ${displayNum}`, style: 'font-size:13px;' }),
            el('div', { className: 'post-excerpt', text: (p.text || '(Chưa có văn bản)').replace(/\s+/g, ' ') }),
            el('span', {
              className: 'mono compact-hide-md',
              text: `${validImgCnt} ảnh`,
              style: `font-size:12px;color:${validImgCnt ? 'var(--ink-muted)' : 'var(--warn)'};`,
            }),
            el('span', { className: 'mono compact-hide-md', text: p.now ? 'Đăng ngay' : fmtDateTimeVN(p.time) || 'Chưa đặt giờ', style: 'font-size:12px;color:var(--ink-muted);' }),
            el('span', { className: `status-text ${st.tone}`, text: st.label, title: st.reason || '' }),
            el('div', { className: 'row', style: 'gap:6px;' }, [
              el('button', { type: 'button', className: 'btn btn-sm', text: 'Xem trước', onClick: () => previewPostModal(p) }),
              el('button', {
                type: 'button',
                className: 'btn btn-sm',
                text: 'Mở rộng',
                onClick: () => {
                  state.composer.compact = false;
                  emit('posts');
                },
              }),
            ]),
          ]);
        })
      )
    );
    return root;
  }

  // Full Card View
  const cards = el('div', { className: 'post-list' });
  visiblePosts.forEach(({ p, idx, displayNum, visibleIdx }) => {
    const st = getPostStatusMeta(p);
    const catLabel = formatPostCategories(p);
    const locked = state.busySend || p.done || p.status === 'sending';
    const ta = el('textarea', {
      value: p.text,
      disabled: locked,
      placeholder: 'Nhập nội dung bài đăng Facebook tại đây…',
      onInput: (e) => {
        p.text = e.target.value;
        p.updatedAt = new Date().toISOString();
        state.dirty = true;
        if (p.variant) p.draft = true;
        autoGrowTextarea(e.target, 110);
        savePosts();
      },
    });
    requestAnimationFrame(() => autoGrowTextarea(ta, 110));

    const dateVal = p.time ? p.time.slice(0, 10) : '';
    const timeVal = p.time && p.time.length >= 16 ? p.time.slice(11, 16) : '';
    const slotConflict = !p.now && p.time ? describeSlotConflict(p.time, p.id) : null;

    const timeInp = el('input', {
      type: 'time',
      value: timeVal,
      disabled: locked || p.now,
      style: 'width:124px;',
      'aria-label': `Giờ đăng bài ${displayNum}`,
      onChange: (e) => {
        const d = dateVal || state.settings.startDate;
        p.time = e.target.value ? `${d}T${e.target.value}` : '';
        if (p.time && !p.done && !p.draft && !p.ref) p.status = 'queued';
        savePosts();
        const clash = describeSlotConflict(p.time, p.id);
        if (clash) toast(`Cảnh báo: ${clash.message}`, 'warn', 5500);
        emit('posts');
      },
    });

    const dateControl = createDateField({
      value: dateVal,
      disabled: locked || p.now,
      ariaLabel: `Ngày đăng bài ${displayNum}`,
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
        emit('posts');
      },
    });

    const thumbs = el(
      'div',
      { className: 'thumbs' },
      p.fileIds.map((fid) => {
        const m = getMediaItem(fid);
        if (!m) return null;
        const url = getMediaObjectUrl(fid);
        const fmtLabel = getImageFormatLabel(m.type, m.name);
        const box = el('div', { className: 'thumb-item' });
        const img = el('img', {
          src: url,
          alt: m.name,
          title: `${m.name}${m.convertedFrom ? ` (${m.convertedFrom})` : ''}`,
          onClick: () => openLightbox(url, m.name),
          onError: () => {
            img.remove();
            box.insertBefore(el('div', { className: 'thumb-broken', text: fmtLabel }), box.firstChild);
          },
        });
        box.appendChild(img);
        if (!locked) {
          box.appendChild(
            el('button', {
              type: 'button',
              className: 'thumb-del',
              text: '×',
              title: 'Gỡ ảnh khỏi bài',
              onClick: () => {
                p.fileIds = p.fileIds.filter((id) => id !== fid);
                savePosts();
                emit('posts');
              },
            })
          );
        }
        return box;
      })
    );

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
            posts: [{ idx: displayNum, text: p.text }],
            variants: 1,
          });
          p.prevText = p.text;
          p.text = data.text;
          p.msg = 'Đã biên tập bằng AI. Bạn có thể bấm "Hoàn tác" nếu muốn khôi phục bản gốc.';
          p.msgTone = 'ok';
          savePosts();
          logActivity('ai', `Biên tập nhanh Bài ${displayNum}`, `Nhà cung cấp: ${state.settings.aiProvider}`, 'ok');
          toast(`Đã biên tập Bài ${displayNum} bằng AI.`, 'ok');
          emit('posts');
        } catch (err) {
          toast(err?.message || 'Chưa biên tập được bằng AI.', 'bad');
        } finally {
          aiQuickBtn.disabled = false;
        }
      },
    }, [icon('spark', 14), 'Biên tập AI']);

    cards.appendChild(
      el('article', { className: 'post-card' }, [
        el('div', { className: 'post-card-head' }, [
          el('div', { className: 'post-card-title' }, [
            el('span', { text: `Bài ${displayNum}` }),
            el('span', { className: 'meta-sep', text: '·' }),
            el('span', { className: `status-text ${st.tone}`, text: st.label, title: st.reason || '' }),
            catLabel ? el('span', { className: 'meta-sep', text: '·' }) : null,
            catLabel ? el('span', { style: 'font-size:12px;color:var(--primary);font-weight:500;', text: catLabel }) : null,
            p.fileIds.length ? el('span', { className: 'meta-sep', text: '·' }) : null,
            p.fileIds.length ? el('span', { className: 'mono', text: `${p.fileIds.length} ảnh`, style: 'font-size:12px;color:var(--ink-muted);' }) : null,
            slotConflict ? el('span', { className: 'status-text bad', style: 'font-size:12px;', text: '· Trùng giờ' }) : null,
          ]),
          el('div', { className: 'row', style: 'gap:6px;' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Xem trước',
              onClick: () => previewPostModal(p),
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              disabled: locked || visibleIdx === 0,
              text: 'Lên trên',
              onClick: () => {
                if (visibleIdx > 0) {
                  const prevIdx = visiblePosts[visibleIdx - 1].idx;
                  [state.posts[prevIdx], state.posts[idx]] = [state.posts[idx], state.posts[prevIdx]];
                  savePosts();
                  emit('posts');
                }
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Nhân bản',
              onClick: () => {
                const clonedCats = getPostCategories(p);
                const clone = createPost({
                  text: p.text,
                  category: clonedCats[0] || '',
                  categories: clonedCats,
                  fileIds: [...p.fileIds],
                  draft: true,
                  status: 'draft',
                });
                state.posts.splice(idx + 1, 0, clone);
                savePosts();
                logActivity('post', `Đã nhân bản Bài ${displayNum}`, '', 'info');
                toast(`Đã nhân bản thành Bài ${displayNum + 1}.`, 'ok');
                emit('posts');
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-sm btn-danger',
              disabled: state.busySend,
              text: 'Xóa',
              onClick: async () => {
                const ok = await confirmDialog({
                  title: `Xóa Bài ${displayNum}`,
                  message: 'Bài viết sẽ bị xóa khỏi danh sách. Bạn vẫn có thể giữ ảnh trong Thư viện ảnh.',
                  confirmLabel: 'Xóa bài',
                  danger: true,
                });
                if (!ok) return;
                state.posts.splice(idx, 1);
                savePosts();
                logActivity('post', `Đã xóa Bài ${displayNum}`, '', 'info');
                emit('posts');
              },
            }),
          ]),
        ]),
        createFormatBar(ta),
        ta,
        thumbs.childNodes.length ? thumbs : null,
        el('div', { className: 'row', style: 'margin-top:10px;justify-content:space-between;' }, [
          el('div', { className: 'row', style: 'gap:14px;' }, [
            p.variant
              ? el('label', { className: 'chk' }, [
                  el('input', {
                    type: 'checkbox',
                    checked: !p.draft,
                    disabled: locked,
                    onChange: (e) => {
                      p.draft = !e.target.checked;
                      if (!p.draft && (p.time || p.now)) p.status = 'queued';
                      else if (p.draft) p.status = 'draft';
                      savePosts();
                      emit('posts');
                    },
                  }),
                  'Đã duyệt bản nháp',
                ])
              : null,
            el('label', { className: 'chk' }, [
              el('input', {
                type: 'checkbox',
                checked: Boolean(p.ref),
                disabled: locked,
                onChange: (e) => {
                  p.ref = e.target.checked;
                  savePosts();
                  emit('posts');
                },
              }),
              'Chỉ làm tư liệu AI',
            ]),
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
                      const { added, rejected, convertedCount } = await addMediaFiles(e.target.files, `Bài ${displayNum}`);
                      added.forEach((m) => p.fileIds.push(m.id));
                      savePosts();
                      if (rejected.length) {
                        toast(`Đã thêm ${added.length} ảnh. Bỏ qua ${rejected.length} tệp: ${rejected[0].name} (${rejected[0].reason})`, 'warn', 7000);
                      } else if (convertedCount) {
                        toast(`Đã thêm ${added.length} ảnh (chuẩn hóa ${convertedCount} ảnh sang JPG/PNG).`, 'ok');
                      }
                      e.target.value = '';
                      emit('posts');
                    },
                  }),
                ])
              : null,
            !locked && state.flowerCategories.length
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  text: catLabel ? `Danh mục: ${catLabel}` : 'Chọn danh mục',
                  title: 'Chọn 1 hoặc nhiều danh mục (ví dụ: Hoa sinh nhật + Giỏ quà trái cây)',
                  onClick: () => openMultiCategoryModal(p, displayNum),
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
                    p.msg = '';
                    savePosts();
                    emit('posts');
                  },
                })
              : null,
          ]),
        ]),
        el('hr', { className: 'divider' }),
        el('div', { className: 'row-between' }, [
          el('div', { className: 'row', style: 'gap:10px;' }, [
            el('div', { style: 'width:154px;' }, dateControl),
            timeInp,
            el('label', { className: 'chk' }, [
              el('input', {
                type: 'checkbox',
                checked: Boolean(p.now),
                disabled: locked,
                onChange: (e) => {
                  p.now = e.target.checked;
                  if (!p.done && !p.draft && !p.ref) p.status = p.now || p.time ? 'queued' : 'draft';
                  savePosts();
                  emit('posts');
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

  root.appendChild(cards);
  return root;
}
