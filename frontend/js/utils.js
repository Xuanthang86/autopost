// Pure utility helpers (safe to import in both browser and Node unit tests)

export const AUTO_GOLDEN = ['08:00', '11:30', '19:30', '20:00', '09:00', '17:30', '21:00'];
export const ALL_GOLDEN_SORTED = ['07:30', '08:00', '09:00', '11:30', '12:00', '17:30', '19:30', '20:00', '21:00'];

export const HOUR_PRESETS = [
  ['Sáng & Tối', '08:00, 19:30'],
  ['Sáng - Trưa - Tối', '08:00, 12:00, 20:00'],
  ['Trưa & Tối muộn', '11:30, 20:30'],
  ['Chỉ buổi sáng', '08:00'],
  ['Chỉ buổi trưa', '12:00'],
  ['Chỉ buổi tối', '19:30'],
];

export const OCCASION_GROUPS = [
  ['Theo tuần', ['Đầu tuần', 'Cuối tuần']],
  [
    'Theo dịp lễ trong năm',
    [
      'Tết Dương lịch (1/1)',
      'Tết Nguyên đán',
      'Valentine (14/2)',
      'Quốc tế Phụ nữ (8/3)',
      'Giỗ Tổ Hùng Vương (10/3 ÂL)',
      'Lễ 30/4 - 1/5',
      'Quốc tế Thiếu nhi (1/6)',
      'Vu Lan (Rằm tháng 7 ÂL)',
      'Quốc khánh (2/9)',
      'Trung thu (15/8 ÂL)',
      'Phụ nữ Việt Nam (20/10)',
      'Nhà giáo Việt Nam (20/11)',
      'Black Friday',
      'Ngày đôi (9/9, 10/10, 11/11, 12/12)',
      'Giáng sinh (24-25/12)',
    ],
  ],
];

export const AI_LABELS = {
  gemini: 'Google Gemini',
  openai: 'OpenAI (ChatGPT)',
  claude: 'Anthropic (Claude)',
};

export const AI_ENV_NAMES = {
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  claude: 'ANTHROPIC_API_KEY',
};

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export const pad2 = (n) => String(n).padStart(2, '0');

export const fmtDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const fmtDMY = (iso) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

export const fmtDateTimeVN = (val) => {
  if (!val) return '';
  const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '';
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
};

export const fmtDayVN = (iso) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso || '';
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const wd = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][dt.getDay()];
  return `${wd}, ${m[3]}/${m[2]}/${m[1]}`;
};

export const parseLocalDateTime = (s) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
};

export const parseHours = (s, sort = false) => {
  const list = String(s || '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(x))
    .map((x) => x.padStart(5, '0'));
  return sort ? [...new Set(list)].sort() : list;
};

export const fmtBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Validates whether a schedule string fits Meta Graph API scheduling rules
 * (between ~10 minutes and ~29 days in the future).
 */
export function validateScheduleTime(timeStr, nowMs = Date.now()) {
  const dt = parseLocalDateTime(timeStr);
  if (!dt) return { valid: false, reason: 'Chưa chọn ngày và giờ đăng hợp lệ.' };
  const diffSec = (dt.getTime() - nowMs) / 1000;
  if (diffSec < 600) return { valid: false, reason: 'Facebook yêu cầu hẹn giờ cách hiện tại ít nhất 10 phút.' };
  if (diffSec > 29 * 86400) return { valid: false, reason: 'Facebook chỉ nhận lịch tối đa khoảng 29 ngày tới.' };
  return { valid: true, diffSec, unix: Math.floor(dt.getTime() / 1000) };
}

/**
 * Validates uploaded image files against MIME type and size limits.
 */
export function validateImageFile(file) {
  if (!file) return { valid: false, reason: 'Tệp không hợp lệ.' };
  const type = String(file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(type)) {
    return { valid: false, reason: `Định dạng không hỗ trợ (${type || 'không rõ'}). Chỉ nhận JPG, PNG, WebP, GIF.` };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { valid: false, reason: `Dung lượng ${fmtBytes(file.size)} vượt giới hạn 10 MB.` };
  }
  return { valid: true };
}

/**
 * Extracts post index (1-based) from image filename such as "1_a.jpg", "bai2.png", "03-sp.webp".
 */
export function extractPostIndexFromFilename(name) {
  const s = String(name || '');
  if (!/^\D{0,8}\d+/.test(s)) return null;
  const m = s.match(/\d+/);
  if (!m) return null;
  const idx = Number.parseInt(m[0], 10);
  return Number.isFinite(idx) && idx > 0 ? idx : null;
}

/**
 * Splits bulk pasted text into individual posts using Vietnamese headings or "---" dividers.
 */
export function splitBulkPosts(raw) {
  const s = String(raw || '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n');

  const cleanEdge = (x) =>
    x
      .replace(/^(?:[ \t]*[-–—]{3,}[ \t]*(?:\n|$))+|(?:(?:\n|^)[ \t]*[-–—]{3,}[ \t]*)+$/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const splitByHead = (re) => {
    const hits = [...s.matchAll(re)];
    if (!hits.length) return null;
    const out = [];
    if (hits[0].index > 0) out.push(s.slice(0, hits[0].index));
    hits.forEach((m, i) => {
      const from = m.index + m[0].length;
      const to = i + 1 < hits.length ? hits[i + 1].index : s.length;
      out.push(s.slice(from, to));
    });
    return out.map(cleanEdge).filter(Boolean);
  };

  const strictRe =
    /^[ \t]*(?:[*_#>\-•📌👉🔹🔸✅▪▫]+[ \t]*)?bài(?:[ \t]+(?:viết|đăng))?(?:[ \t]+số)?[ \t]*\d+[ \t]*[*_]*(?:[:.),\-–—|\]]+[*_]*[ \t]*|[ \t]*$|[ \t]+(?:ngày|chủ[ \t]+đề|mẫu)\b)/gim;
  const strict = splitByHead(strictRe);
  if (strict && strict.length > 1) return strict;

  const looseRe =
    /^[ \t]*(?:[*_#>\-•📌👉🔹🔸✅▪▫]+[ \t]*)?bài(?:[ \t]+(?:viết|đăng))?(?:[ \t]+số)?[ \t]*\d+[ \t]*[*_]*(?:[:.),\-–—|\]]+[*_]*[ \t]*|[ \t]+|[ \t]*$)/gim;
  if ([...s.matchAll(looseRe)].length >= 2) return splitByHead(looseRe);
  if (strict && strict.length === 1) return strict;

  const parts = /^[ \t]*-{3,}[ \t]*$/m.test(s) ? s.split(/^[ \t]*-{3,}[ \t]*$/m) : [s];
  return parts.map((x) => x.trim()).filter(Boolean);
}

/**
 * Parses AI batch response separated by "---" and optional "[index]" headers.
 */
export function parseAiBatchOutput(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```[\w-]*\n|\n```$/g, '')
    .trim();
  if (!cleaned) return [];
  const blocks = cleaned
    .split(/^\s*-{3,}\s*$/m)
    .map((x) => x.trim())
    .filter(Boolean);

  const parsed = [];
  for (const block of blocks) {
    const m =
      block.match(/^(?:#+\s*)?\*{0,2}\[(\d+)\]\*{0,2}\s*([\s\S]+)/) ||
      block.match(/^(?:#+\s*)?\*{0,2}bài(?:\s+số)?\s*(\d+)\*{0,2}[:.)\-–—]*\s*([\s\S]+)/i);
    if (m) {
      parsed.push({ sourceIndex: Number.parseInt(m[1], 10) - 1, text: m[2].trim() });
    } else {
      parsed.push({ sourceIndex: null, text: block });
    }
  }
  return parsed;
}

// Unicode text formatting (bold, italic, underline, strikethrough, bullets)
const UNI_STYLES = {
  bold: { U: 0x1d5d4, L: 0x1d5ee, D: 0x1d7ec },
  italic: { U: 0x1d608, L: 0x1d622, D: 0 },
  bolditalic: { U: 0x1d63c, L: 0x1d656, D: 0x1d7ec },
};

const GRAPHEME_SEG =
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter('vi', { granularity: 'grapheme' })
    : null;

function splitGraphemes(str) {
  if (GRAPHEME_SEG) return [...GRAPHEME_SEG.segment(str)].map((s) => s.segment);
  return str.match(/\P{M}\p{M}*|[\s\S]/gu) || [];
}

function decodeStyledChar(ch) {
  const cp = ch.codePointAt(0);
  for (const s of Object.values(UNI_STYLES)) {
    if (cp >= s.U && cp <= s.U + 25) return String.fromCharCode(65 + cp - s.U);
    if (cp >= s.L && cp <= s.L + 25) return String.fromCharCode(97 + cp - s.L);
    if (s.D && cp >= s.D && cp <= s.D + 9) return String.fromCharCode(48 + cp - s.D);
  }
  return ch;
}

export function toPlainText(str) {
  let out = '';
  for (const ch of String(str || '')) {
    if (ch === '\u0332' || ch === '\u0336') continue;
    out += decodeStyledChar(ch);
  }
  return out.normalize('NFC');
}

function hasStyleRange(str, style) {
  const s = UNI_STYLES[style];
  if (!s) return false;
  let styled = 0;
  let plain = 0;
  for (const ch of String(str || '')) {
    const cp = ch.codePointAt(0);
    if ((cp >= s.U && cp <= s.U + 25) || (cp >= s.L && cp <= s.L + 25)) styled++;
    else if ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)) plain++;
  }
  return styled > 0 && plain === 0;
}

export function encodeStyled(str, style) {
  const s = UNI_STYLES[style];
  if (!s) return str;
  const plain = toPlainText(str);
  if (hasStyleRange(str, style)) return plain;
  let out = '';
  for (const ch of plain.normalize('NFD')) {
    const c = ch.charCodeAt(0);
    if (c >= 65 && c <= 90) out += String.fromCodePoint(s.U + c - 65);
    else if (c >= 97 && c <= 122) out += String.fromCodePoint(s.L + c - 97);
    else if (s.D && c >= 48 && c <= 57) out += String.fromCodePoint(s.D + c - 48);
    else out += ch;
  }
  return out;
}

export function toggleMark(str, mark) {
  const has = str.includes(mark);
  const cleaned = str.replaceAll(mark, '');
  if (has) return cleaned;
  return splitGraphemes(cleaned.normalize('NFC'))
    .map((g) => (/\S/.test(g) ? g + mark : g))
    .join('');
}

export function toggleBullets(str) {
  const lines = str.split('\n');
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  const allBulleted = nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*(?:•|-)\s+/.test(l));
  return lines
    .map((l) => {
      if (!l.trim()) return l;
      if (allBulleted) return l.replace(/^(\s*)(?:•|-)\s+/, '$1');
      return /^\s*•\s+/.test(l) ? l : l.replace(/^(\s*)/, '$1• ');
    })
    .join('\n');
}

export function safeUrl(raw) {
  if (!raw) return '';
  try {
    const u = new URL(String(raw), window.location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'blob:') {
      return u.href;
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Safe DOM element builder — avoids raw HTML string injection everywhere.
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'dataset' && typeof v === 'object') {
      Object.entries(v).forEach(([dk, dv]) => {
        if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
      });
    } else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden' || k === 'open' || k === 'multiple' || k === 'required') {
      node[k] = Boolean(v);
    } else if (k === 'value') {
      node.value = v;
    } else if (k === 'href' || k === 'src') {
      const safe = safeUrl(v);
      if (safe) node.setAttribute(k, safe);
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const pendingSelectValue =
    tag.toLowerCase() === 'select' && props && Object.prototype.hasOwnProperty.call(props, 'value')
      ? props.value
      : undefined;
  const kids = Array.isArray(children) ? children : [children];
  for (const child of kids) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  if (pendingSelectValue !== undefined && pendingSelectValue !== null) {
    node.value = pendingSelectValue;
  }
  return node;
}

/**
 * Creates a clean inline SVG icon from standard Lucide-style path strings.
 */
export function icon(name, size = 16) {
  const paths = {
    home: ['M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
    link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
    pages: ['M4 4h16v16H4z', 'M4 9h16', 'M9 20V9'],
    edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z'],
    spark: ['M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2Z'],
    image: ['M3 5h18v14H3z', 'M8.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 15l-5-5L5 21'],
    calendar: ['M3 5h18v16H3z', 'M16 3v4', 'M8 3v4', 'M3 10h18'],
    check: ['M20 6 9 17l-5-5'],
    file: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6'],
    clock: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 6v6l4 2'],
    settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
    book: ['M4 19.5A2.5 2.5 0 0 1 6.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'],
    bell: ['M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.73 21a2 2 0 0 1-3.46 0'],
    menu: ['M3 6h18', 'M3 12h18', 'M3 18h18'],
    plus: ['M12 5v14', 'M5 12h14'],
    help: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
    send: ['M22 2 11 13', 'M22 2l-7 20-4-9-9-4z'],
    trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
    eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    copy: ['M9 9h11v11H9z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
    upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
    refresh: ['M21 12a9 9 0 1 1-2.64-6.36L21 8', 'M21 3v5h-5'],
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  (paths[name] || paths.file).forEach((d) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  });
  return svg;
}

/**
 * Post status metadata helper (never relies on color alone).
 */
export function getPostStatusMeta(post) {
  if (post.status === 'sending') return { key: 'sending', label: 'Đang gửi lên Meta', tone: 'info' };
  if (post.status === 'canceled') return { key: 'canceled', label: 'Đã hủy', tone: 'mute' };
  if (post.done || post.status === 'published') return { key: 'published', label: 'Đã đăng thành công', tone: 'ok' };
  if (post.status === 'scheduled_meta') return { key: 'scheduled_meta', label: 'Đã lên lịch trên Facebook', tone: 'ok' };
  if (post.status === 'failed') return { key: 'failed', label: 'Đăng thất bại', tone: 'bad' };
  if (post.ref) return { key: 'ref', label: 'Tư liệu cho AI', tone: 'mute' };
  if (post.draft || post.variant) {
    if (post.draft) return { key: 'draft', label: 'Bản nháp chờ duyệt', tone: 'warn' };
  }
  if (post.now) return { key: 'queued', label: 'Sẵn sàng đăng ngay', tone: 'info' };
  if (post.time) {
    const v = validateScheduleTime(post.time);
    return v.valid
      ? { key: 'queued', label: 'Chờ gửi lịch lên Meta', tone: 'info' }
      : { key: 'draft', label: 'Giờ đăng cần điều chỉnh', tone: 'warn' };
  }
  return { key: 'draft', label: 'Bản nháp', tone: 'mute' };
}
