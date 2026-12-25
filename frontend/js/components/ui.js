import { el, fmtDMY, encodeStyled, toggleMark, toggleBullets, toPlainText, icon } from '../utils.js';
import { state } from '../state.js';

let toastHost = null;
let modalHost = null;

export function mountOverlayHosts() {
  if (!toastHost) {
    toastHost = el('div', { className: 'toast-host', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(toastHost);
  }
  if (!modalHost) {
    modalHost = el('div', { id: 'modal-host' });
    document.body.appendChild(modalHost);
  }
}

export function toast(message, tone = 'info', durationMs = 4200) {
  if (!state.settings.toastEnabled && tone === 'info') return;
  mountOverlayHosts();
  const node = el('div', { className: `toast ${tone}` }, [
    el('span', { text: message }),
    el('button', {
      type: 'button',
      'aria-label': 'Đóng thông báo',
      text: '×',
      onClick: () => node.remove(),
    }),
  ]);
  toastHost.appendChild(node);
  if (durationMs > 0) {
    setTimeout(() => node.remove(), durationMs);
  }
}

export function closeModal() {
  if (!modalHost) return;
  modalHost.textContent = '';
}

export function openModal({ title, body, actions = [], large = false }) {
  mountOverlayHosts();
  closeModal();

  const onKey = (e) => {
    if (e.key === 'Escape') {
      document.removeEventListener('keydown', onKey);
      closeModal();
    }
  };
  document.addEventListener('keydown', onKey);

  const dismiss = () => {
    document.removeEventListener('keydown', onKey);
    closeModal();
  };

  const backdrop = el(
    'div',
    {
      className: 'modal-back',
      role: 'dialog',
      'aria-modal': 'true',
      onClick: (e) => {
        if (e.target === backdrop) dismiss();
      },
    },
    el('div', { className: `modal${large ? ' modal-lg' : ''}` }, [
      el('div', { className: 'modal-head' }, [
        el('h3', { text: title }),
        el('button', {
          type: 'button',
          className: 'modal-close',
          'aria-label': 'Đóng',
          text: '×',
          onClick: dismiss,
        }),
      ]),
      el('div', { className: 'modal-body' }, Array.isArray(body) ? body : [body]),
      actions.length
        ? el(
            'div',
            { className: 'modal-foot' },
            actions.map((a) =>
              el('button', {
                type: 'button',
                className: a.className || 'btn',
                text: a.label,
                onClick: () => {
                  const res = a.onClick?.(dismiss);
                  if (res !== false && a.close !== false) dismiss();
                },
              })
            )
          )
        : null,
    ])
  );
  modalHost.appendChild(backdrop);
  return dismiss;
}

export function confirmDialog({ title, message, confirmLabel = 'Xác nhận', danger = false }) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val) => {
      if (resolved) return;
      resolved = true;
      resolve(val);
    };
    openModal({
      title,
      body: el('p', { text: message, style: 'color:var(--ink);line-height:1.6;' }),
      actions: [
        { label: 'Hủy', className: 'btn', onClick: () => finish(false) },
        {
          label: confirmLabel,
          className: danger ? 'btn btn-danger-solid' : 'btn btn-primary',
          onClick: () => finish(true),
        },
      ],
    });
  });
}

export function openLightbox(src, caption = '') {
  openModal({
    title: caption || 'Xem ảnh phóng to',
    large: true,
    body: [
      el('img', { src, alt: caption || 'Ảnh xem trước', className: 'lightbox-img' }),
      caption
        ? el('p', { text: caption, style: 'text-align:center;margin-top:10px;font-size:13px;color:var(--ink-muted);' })
        : null,
    ],
    actions: [{ label: 'Đóng', className: 'btn btn-primary' }],
  });
}

export function emptyState({ title, description, actionLabel, onAction }) {
  return el('div', { className: 'empty-state' }, [
    el('h3', { text: title }),
    el('p', { text: description }),
    actionLabel && onAction
      ? el('button', { type: 'button', className: 'btn btn-primary', text: actionLabel, onClick: onAction })
      : null,
  ]);
}

export function pageHeader({ title, subtitle, actions = [] }) {
  return el('div', { className: 'page-header' }, [
    el('div', {}, [
      el('h1', { className: 'page-title', text: title }),
      subtitle ? el('p', { className: 'page-subtitle', text: subtitle }) : null,
    ]),
    actions.length ? el('div', { className: 'page-actions' }, actions) : null,
  ]);
}

/**
 * Enhances a date input into a consistent DD/MM/YYYY visual box across browsers.
 */
export function createDateField({ value = '', disabled = false, ariaLabel = 'Chọn ngày', onChange }) {
  const txt = el('span', { className: `date-txt${value ? '' : ' empty'}`, text: fmtDMY(value) || 'dd/mm/yyyy' });
  const inp = el('input', {
    type: 'date',
    value,
    disabled,
    'aria-label': ariaLabel,
    onChange: (e) => {
      const v = e.target.value;
      txt.textContent = fmtDMY(v) || 'dd/mm/yyyy';
      txt.classList.toggle('empty', !v);
      onChange?.(v);
    },
  });
  return el('span', { className: `date-box${disabled ? ' dis' : ''}` }, [
    txt,
    icon('calendar', 15),
    inp,
  ]);
}

/**
 * Creates a Unicode rich-text formatting bar bound to a textarea.
 */
export function createFormatBar(textarea) {
  const hint = el('span', { className: 'fmt-hint', text: 'Bôi đen chữ để định dạng' });
  const apply = (style) => {
    if (!textarea || textarea.disabled) return;
    const val = textarea.value;
    let start = textarea.selectionStart ?? 0;
    let end = textarea.selectionEnd ?? 0;
    if (start === end) {
      if (style === 'bullet') {
        start = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        const nextNl = val.indexOf('\n', end);
        end = nextNl === -1 ? val.length : nextNl;
      } else {
        let a = start;
        let b = end;
        while (a > 0 && !/\s/.test(val[a - 1])) a--;
        while (b < val.length && !/\s/.test(val[b])) b++;
        if (a < b) {
          start = a;
          end = b;
        } else {
          hint.textContent = 'Hãy bôi đen đoạn chữ trước';
          textarea.focus();
          return;
        }
      }
    }
    const chunk = val.slice(start, end);
    let next = chunk;
    if (style === 'bold' || style === 'italic' || style === 'bolditalic') next = encodeStyled(chunk, style);
    else if (style === 'underline') next = toggleMark(chunk, '\u0332');
    else if (style === 'strike') next = toggleMark(chunk, '\u0336');
    else if (style === 'bullet') next = toggleBullets(chunk);
    else if (style === 'plain') next = toPlainText(chunk);

    textarea.value = val.slice(0, start) + next + val.slice(end);
    textarea.focus();
    textarea.setSelectionRange(start, start + next.length);
    hint.textContent = 'Bôi đen chữ để định dạng';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const defs = [
    ['bold', 'B', 'In đậm (Ctrl+B)', 'font-weight:700'],
    ['italic', 'I', 'In nghiêng (Ctrl+I)', 'font-style:italic'],
    ['bolditalic', 'BI', 'Đậm & nghiêng', 'font-weight:700;font-style:italic'],
    ['underline', 'U', 'Gạch chân', 'text-decoration:underline'],
    ['strike', 'S', 'Gạch ngang', 'text-decoration:line-through'],
    ['bullet', '•', 'Gạch đầu dòng', 'font-weight:700'],
    ['plain', 'Tx', 'Xóa định dạng', 'font-size:12px'],
  ];

  textarea.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'b') {
      e.preventDefault();
      apply('bold');
    } else if (k === 'i') {
      e.preventDefault();
      apply('italic');
    }
  });

  return el('div', { className: 'fmt-bar' }, [
    ...defs.map(([cmd, lbl, ttl, style]) =>
      el('button', {
        type: 'button',
        className: 'fmt-btn',
        text: lbl,
        title: ttl,
        style,
        'aria-label': ttl,
        onMousedown: (e) => e.preventDefault(),
        onClick: () => apply(cmd),
      })
    ),
    hint,
  ]);
}

export function autoGrowTextarea(ta, minH = 112) {
  if (!ta) return;
  ta.style.height = '0px';
  ta.style.height = `${Math.max(minH, ta.scrollHeight + 2)}px`;
}
