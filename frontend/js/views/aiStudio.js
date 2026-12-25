import { state, createPost, savePosts, logActivity, emit } from '../state.js';
import { requestAiEdit } from '../services/aiClient.js';
import { el, AI_LABELS, AI_ENV_NAMES, OCCASION_GROUPS, parseAiBatchOutput, icon } from '../utils.js';
import { pageHeader, createFormatBar, autoGrowTextarea, toast, confirmDialog } from '../components/ui.js';

const ACTIONS = [
  ['edit', 'Biên tập tự nhiên'],
  ['rewrite', 'Viết lại góc nhìn mới'],
  ['shorten', 'Rút gọn súc tích'],
  ['expand', 'Mở rộng thuyết phục'],
  ['tone', 'Đổi giọng văn'],
  ['create', 'Viết bài mới'],
];

const TONES = [
  'Tự nhiên, thân thiện',
  'Chuyên nghiệp, tin cậy',
  'Ngắn gọn, súc tích',
  'Bán hàng nhẹ nhàng',
  'Truyền cảm hứng',
  'Hài hước, gần gũi',
];

export function renderAiStudio({ navigate }) {
  const root = el('div');
  const st = state.aiStudio;
  const currentProv = state.settings.aiProvider || 'gemini';

  root.appendChild(
    pageHeader({
      title: 'Biên tập bằng AI',
      subtitle: 'Tạo bài mới, biên tập hàng loạt, rút gọn, mở rộng hoặc đổi giọng văn. Giữ nguyên giá cả và thông tin liên hệ gốc.',
      actions: [
        el('button', {
          type: 'button',
          className: 'btn',
          text: 'Về danh sách bài',
          onClick: () => navigate('composer'),
        }),
      ],
    })
  );

  // Provider Status Strip (never asks for API keys in UI)
  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'row-between' }, [
        el('div', { className: 'row', style: 'gap:20px;' },
          ['gemini', 'openai', 'claude'].map((p) => {
            const configured = state.aiStatus ? Boolean(state.aiStatus[p]) : null;
            return el('div', { className: 'meta-line', style: 'font-size:13.5px;' }, [
              el('strong', { text: AI_LABELS[p], style: 'color:var(--ink);' }),
              el('span', { className: 'meta-sep', text: '·' }),
              el('span', {
                className: `status-text ${configured === true ? 'ok' : configured === false ? 'mute' : 'info'}`,
                text: configured === true ? 'Sẵn sàng' : configured === false ? `Chưa cấu hình ${AI_ENV_NAMES[p]}` : 'Đang kiểm tra',
              }),
            ]);
          })
        ),
        el('span', { className: 'field-help', text: 'Khóa API được quản lý an toàn phía máy chủ (Settings > Secrets).' }),
      ]),
    ])
  );

  // Controls Panel
  const occInput = el('input', {
    type: 'text',
    value: st.occasion,
    placeholder: 'Chọn gợi ý hoặc tự nhập dịp (ví dụ: cuối tuần, 8/3, Giáng sinh...)',
    onInput: (e) => {
      st.occasion = e.target.value;
    },
  });

  const occMenu = el('div', { className: 'combo-menu', hidden: true });
  const buildOccMenu = () => {
    occMenu.textContent = '';
    const activeSet = new Set(
      st.occasion
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean)
    );
    OCCASION_GROUPS.forEach(([grp, items]) => {
      occMenu.appendChild(el('div', { className: 'combo-grp', text: grp }));
      items.forEach((label) => {
        const on = activeSet.has(label.toLowerCase());
        occMenu.appendChild(
          el('button', {
            type: 'button',
            className: `combo-opt${on ? ' on' : ''}`,
            onClick: () => {
              const list = st.occasion
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean);
              const idx = list.findIndex((x) => x.toLowerCase() === label.toLowerCase());
              if (idx >= 0) list.splice(idx, 1);
              else list.push(label);
              st.occasion = list.join(', ');
              occInput.value = st.occasion;
              buildOccMenu();
            },
          }, [el('span', { text: label }), el('span', { text: on ? '✓' : '' })])
        );
      });
    });
  };

  occInput.addEventListener('focus', () => {
    buildOccMenu();
    occMenu.hidden = false;
  });
  const comboWrap = el('div', { className: 'combo' }, [occInput, occMenu]);
  comboWrap.addEventListener('focusout', (e) => {
    setTimeout(() => {
      if (!comboWrap.contains(document.activeElement)) occMenu.hidden = true;
    }, 120);
  });

  const sourcePosts = state.posts
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.status !== 'canceled' && p.text.trim() && !p.variant);

  const sourceSelect = el('select', {
    value: st.sourcePostId,
    onChange: (e) => {
      st.sourcePostId = e.target.value;
      const hit = state.posts.find((x) => x.id === st.sourcePostId);
      st.originalSnapshot = hit ? hit.text : '';
      emit('ai');
    },
  }, [
    el('option', { value: '', text: `Tất cả bài gốc (${sourcePosts.length} bài)` }),
    ...sourcePosts.map(({ p, idx }) =>
      el('option', {
        value: p.id,
        selected: st.sourcePostId === p.id,
        text: `Bài ${idx + 1}: ${p.text.replace(/\s+/g, ' ').slice(0, 52)}`,
      })
    ),
  ]);

  const runBtn = el('button', { type: 'button', className: 'btn btn-primary', disabled: st.busy }, [
    icon('spark', 15),
    st.busy ? 'Đang xử lý…' : `Chạy AI (${AI_LABELS[currentProv]})`,
  ]);

  runBtn.addEventListener('click', async () => {
    occMenu.hidden = true;
    let targetPosts = [];
    let mode = 'batch';

    if (st.action !== 'create') {
      if (st.sourcePostId) {
        const hit = state.posts.find((x) => x.id === st.sourcePostId);
        if (hit && hit.text.trim()) {
          targetPosts = [{ idx: state.posts.indexOf(hit) + 1, text: hit.text }];
          st.originalSnapshot = hit.text;
          mode = st.variants === 1 ? 'single' : 'batch';
        }
      } else {
        targetPosts = sourcePosts.map(({ p, idx }) => ({ idx: idx + 1, text: p.text }));
        st.originalSnapshot = targetPosts.map((t) => `[${t.idx}]\n${t.text}`).join('\n---\n');
      }
    }

    if (st.action !== 'create' && !targetPosts.length && !st.occasion.trim() && !st.requirements.trim()) {
      st.message = 'Hãy thêm ít nhất 1 bài gốc trong mục Soạn thảo hoặc chuyển sang chế độ "Viết bài mới".';
      st.toneClass = 'bad';
      emit('ai');
      return;
    }

    st.busy = true;
    st.message = `Đang gửi yêu cầu tới ${AI_LABELS[currentProv]}…`;
    st.toneClass = 'info';
    emit('ai');

    try {
      const res = await requestAiEdit({
        provider: currentProv,
        mode,
        action: st.action,
        tone: st.tone,
        occasion: st.occasion,
        requirements: st.requirements,
        variants: st.variants,
        posts: targetPosts,
      });
      st.resultText = res.text || '';
      st.cut = Boolean(res.cut);
      st.message = res.cut
        ? 'Kết quả bị cắt ngắn do giới hạn độ dài. Hãy giảm số phiên bản rồi thử lại.'
        : 'Đã nhận kết quả từ AI. Hãy kiểm tra, so sánh và chỉnh sửa trước khi áp dụng.';
      st.toneClass = res.cut ? 'warn' : 'ok';
      logActivity('ai', `Biên tập thành công (${AI_LABELS[currentProv]})`, `Tác vụ: ${st.action}`, 'ok');
    } catch (err) {
      st.message = err?.message || 'Chưa kết nối được dịch vụ AI.';
      st.toneClass = 'bad';
      logActivity('ai', 'Lỗi gọi AI', st.message, 'bad');
    } finally {
      st.busy = false;
      emit('ai');
    }
  });

  root.appendChild(
    el('div', { className: 'panel', style: 'margin-bottom:16px;' }, [
      el('div', { className: 'grid-3', style: 'margin-bottom:12px;' }, [
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Nhà cung cấp AI' }),
          el('select', {
            value: currentProv,
            onChange: (e) => {
              state.settings.aiProvider = e.target.value;
              emit('ai');
            },
          }, [
            el('option', { value: 'gemini', text: 'Google Gemini' }),
            el('option', { value: 'openai', text: 'OpenAI (ChatGPT)' }),
            el('option', { value: 'claude', text: 'Anthropic (Claude)' }),
          ]),
        ]),
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Chế độ biên tập' }),
          el('select', {
            value: st.action,
            onChange: (e) => {
              st.action = e.target.value;
              emit('ai');
            },
          }, ACTIONS.map(([val, lbl]) => el('option', { value: val, selected: st.action === val, text: lbl }))),
        ]),
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Giọng văn' }),
          el('select', {
            value: st.tone,
            onChange: (e) => {
              st.tone = e.target.value;
            },
          }, TONES.map((t) => el('option', { value: t, selected: st.tone === t, text: t }))),
        ]),
      ]),
      el('div', { className: 'grid-3', style: 'margin-bottom:12px;' }, [
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Bài gốc cần xử lý' }),
          sourceSelect,
        ]),
        el('div', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Dịp cần đăng' }),
          comboWrap,
        ]),
        el('label', { className: 'field' }, [
          el('span', { className: 'field-label', text: 'Số phiên bản mỗi bài' }),
          el('input', {
            type: 'number',
            min: 1,
            max: 5,
            value: st.variants,
            onChange: (e) => {
              st.variants = Math.min(5, Math.max(1, Number.parseInt(e.target.value, 10) || 1));
            },
          }),
        ]),
      ]),
      el('label', { className: 'field', style: 'margin-bottom:14px;' }, [
        el('span', { className: 'field-label', text: 'Yêu cầu bổ sung' }),
        el('input', {
          type: 'text',
          value: st.requirements,
          placeholder: 'Ví dụ: giữ nguyên bảng giá, thêm lời mời nhắn tin tư vấn, khoảng 120 chữ…',
          onInput: (e) => {
            st.requirements = e.target.value;
          },
        }),
      ]),
      el('div', { className: 'row' }, [runBtn]),
      st.message ? el('div', { className: `notice ${st.toneClass}`, style: 'margin-top:12px;', text: st.message }) : null,
    ])
  );

  // Side-by-Side Comparison & Edit Panel
  const resultTa = el('textarea', {
    value: st.resultText,
    placeholder: 'Nội dung AI trả về sẽ hiển thị ở đây để bạn chỉnh sửa trước khi áp dụng…',
    style: 'min-height:190px;',
    onInput: (e) => {
      st.resultText = e.target.value;
      autoGrowTextarea(e.target, 190);
    },
  });
  requestAnimationFrame(() => autoGrowTextarea(resultTa, 190));

  root.appendChild(
    el('div', { className: 'panel' }, [
      el('div', { className: 'panel-head' }, [
        el('div', {}, [
          el('h2', { className: 'panel-title', text: 'So sánh & chỉnh sửa kết quả' }),
          el('p', { className: 'panel-desc', text: 'Nội dung gốc không bao giờ bị ghi đè khi chưa có xác nhận của bạn.' }),
        ]),
      ]),
      el('div', { className: 'diff-grid' }, [
        el('div', { className: 'diff-pane' }, [
          el('span', { className: 'field-label', text: 'Nội dung gốc' }),
          el('div', {
            className: 'diff-box',
            text: st.originalSnapshot || 'Chưa chọn bài gốc hoặc đang ở chế độ viết bài mới.',
          }),
        ]),
        el('div', { className: 'diff-pane' }, [
          el('span', { className: 'field-label', text: 'Kết quả AI (có thể sửa trực tiếp)' }),
          el('div', {}, [createFormatBar(resultTa), resultTa]),
        ]),
      ]),
      el('div', { className: 'row', style: 'margin-top:14px;' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          disabled: !st.resultText.trim(),
          text: 'Thêm thành bản nháp mới',
          onClick: () => {
            const items = parseAiBatchOutput(st.resultText);
            if (!items.length) {
              toast('Chưa có nội dung kết quả hợp lệ.', 'warn');
              return;
            }
            items.forEach(({ sourceIndex, text }) => {
              const src = sourceIndex !== null ? state.posts[sourceIndex] : null;
              state.posts.push(
                createPost({
                  text,
                  fileIds: src ? [...src.fileIds] : [],
                  variant: true,
                  draft: true,
                  status: 'draft',
                })
              );
            });
            savePosts();
            logActivity('ai', `Đã thêm ${items.length} bản nháp từ AI`, 'Tự động giữ ảnh của bài gốc tương ứng.', 'ok');
            toast(`Đã thêm ${items.length} bản nháp mới vào danh sách.`, 'ok');
            st.resultText = '';
            emit('all');
          },
        }),
        st.sourcePostId
          ? el('button', {
              type: 'button',
              className: 'btn',
              disabled: !st.resultText.trim(),
              text: 'Cập nhật bài gốc (có xác nhận)',
              onClick: async () => {
                const target = state.posts.find((x) => x.id === st.sourcePostId);
                if (!target) return;
                const ok = await confirmDialog({
                  title: 'Xác nhận thay thế nội dung gốc',
                  message: 'Hệ thống sẽ lưu lại bản cũ vào lịch sử hoàn tác trước khi áp dụng nội dung AI.',
                  confirmLabel: 'Áp dụng',
                });
                if (!ok) return;
                target.prevText = target.text;
                target.text = st.resultText.trim();
                target.updatedAt = new Date().toISOString();
                savePosts();
                toast('Đã cập nhật bài viết (có thể hoàn tác tại màn Soạn thảo).', 'ok');
                emit('all');
              },
            })
          : null,
        st.originalSnapshot
          ? el('button', {
              type: 'button',
              className: 'btn',
              text: 'Khôi phục bản gốc vào ô sửa',
              onClick: () => {
                st.resultText = st.originalSnapshot;
                resultTa.value = st.originalSnapshot;
                toast('Đã khôi phục nội dung gốc vào ô chỉnh sửa.', 'info');
              },
            })
          : null,
      ]),
    ])
  );

  return root;
}
