// Pure utility helpers (safe to import in both browser and Node unit tests)

export const AUTO_GOLDEN = ['08:00', '11:30', '19:30', '20:00', '09:00', '17:30', '21:00'];
export const ALL_GOLDEN_SORTED = ['07:30', '08:00', '09:00', '11:30', '12:00', '17:30', '19:30', '20:00', '21:00'];
export const GOLDEN_SLOTS_2 = [
  ['08:00', '19:30'],
  ['08:30', '20:00'],
  ['09:00', '19:30'],
  ['07:30', '20:30'],
  ['11:30', '20:00'],
  ['08:00', '17:30'],
];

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

export const DEFAULT_FLOWER_CATEGORIES = [
  'Hoa cưới & tình yêu',
  'Hoa sinh nhật',
  'Hoa khai trương',
  'Hoa tốt nghiệp',
  'Hoa Tulip',
  'Hoa Lan',
  'Giỏ quà trái cây',
  'Hoa viếng',
];

export const LEGACY_FLOWER_CATEGORY_MAP = {
  'Hoa cưới': 'Hoa cưới & tình yêu',
  'Hoa lan hồ điệp': 'Hoa Lan',
  'Giỏ trái cây': 'Giỏ quà trái cây',
  'Hoa chia buồn': 'Hoa viếng',
};

export const LEGACY_REMOVED_FLOWER_CATEGORIES = new Set([
  'Hoa bó',
  'Hoa giỏ',
  'Hoa lễ & sự kiện',
]);

// Categories with visually similar flower styles that can share the same photo pool
export const SHARED_PHOTO_CATEGORY_GROUPS = [
  ['Hoa cưới & tình yêu', 'Hoa sinh nhật'],
];

/**
 * Returns sibling category names that share photos with the given category.
 */
export function getRelatedPhotoCategories(category) {
  const target = String(category || '').trim();
  if (!target) return [];
  const related = new Set();
  for (const group of SHARED_PHOTO_CATEGORY_GROUPS) {
    if (group.includes(target)) {
      for (const item of group) {
        if (item !== target) related.add(item);
      }
    }
  }
  return [...related];
}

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
  'image/jpg',
  'image/pjpeg',
  'image/jfif',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/avif',
  'image/tiff',
  'image/tif',
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
  'image/svg+xml',
]);

export const EXTENSION_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
};

export const ALLOWED_IMAGE_EXTENSIONS = new Set(Object.keys(EXTENSION_TO_MIME));
export const FANPAGE_NATIVE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif']);
export const IMAGE_FILE_ACCEPT =
  'image/*,.jpg,.jpeg,.jfif,.pjpeg,.pjp,.png,.webp,.gif,.bmp,.avif,.tif,.tiff,.heic,.heif,.svg';
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB input (auto-normalized for Facebook)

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
 * Extracts lowercase file extension without dot.
 */
export function getFileExtension(name) {
  const s = String(name || '').trim().toLowerCase();
  const m = s.match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

/**
 * Infers normalized image MIME type from file.type or filename extension.
 */
export function inferImageMime(file) {
  const rawType = String(file?.type || '').trim().toLowerCase();
  const ext = getFileExtension(file?.name);
  if (rawType === 'image/jpg' || rawType === 'image/pjpeg' || rawType === 'image/jfif') return 'image/jpeg';
  if (rawType === 'image/x-ms-bmp') return 'image/bmp';
  if (rawType === 'image/tif') return 'image/tiff';
  if (rawType === 'image/heic-sequence') return 'image/heic';
  if (rawType === 'image/heif-sequence') return 'image/heif';
  if (rawType && rawType !== 'application/octet-stream' && ALLOWED_IMAGE_TYPES.has(rawType)) {
    return rawType;
  }
  if (ext && EXTENSION_TO_MIME[ext]) {
    return EXTENSION_TO_MIME[ext];
  }
  return rawType;
}

/**
 * Returns a short uppercase format label for display (JPG, PNG, WEBP, GIF, HEIC, ...).
 */
export function getImageFormatLabel(mime, name = '') {
  const ext = getFileExtension(name);
  const m = inferImageMime({ type: mime, name });
  if (m === 'image/jpeg') return ext === 'jfif' ? 'JFIF' : 'JPG';
  if (m === 'image/png') return 'PNG';
  if (m === 'image/gif') return 'GIF';
  if (m === 'image/webp') return 'WEBP';
  if (m === 'image/avif') return 'AVIF';
  if (m === 'image/bmp') return 'BMP';
  if (m === 'image/tiff') return 'TIFF';
  if (m === 'image/heic' || m === 'image/heif') return ext === 'heif' ? 'HEIF' : 'HEIC';
  if (m === 'image/svg+xml') return 'SVG';
  return ext ? ext.toUpperCase() : 'IMG';
}

/**
 * Returns true if the image MIME or extension should be normalized into a Fanpage-safe format (JPG/PNG/GIF).
 */
export function needsFanpageConversion(mime, name = '') {
  const resolved = inferImageMime({ type: mime, name });
  if (!FANPAGE_NATIVE_IMAGE_TYPES.has(resolved)) return true;
  const ext = getFileExtension(name);
  if (resolved === 'image/jpeg' && ext && !['jpg', 'jpeg'].includes(ext)) return true;
  if (resolved === 'image/png' && ext && ext !== 'png') return true;
  if (resolved === 'image/gif' && ext && ext !== 'gif') return true;
  return false;
}

/**
 * Picks the Facebook Fanpage Graph API–safe output MIME type and extension.
 */
export function getFanpageOutputFormat({ inputMime = 'image/jpeg', hasAlpha = false } = {}) {
  const m = String(inputMime || '').toLowerCase();
  if (m === 'image/gif') return { type: 'image/gif', ext: 'gif' };
  if (hasAlpha) return { type: 'image/png', ext: 'png' };
  return { type: 'image/jpeg', ext: 'jpg' };
}

/**
 * Validates uploaded image files against supported MIME types/extensions and size limits.
 */
export function validateImageFile(file) {
  if (!file) return { valid: false, reason: 'Tệp không hợp lệ.' };
  const resolved = inferImageMime(file);
  const ext = getFileExtension(file.name);
  const supported =
    ALLOWED_IMAGE_TYPES.has(resolved) ||
    (ext && ALLOWED_IMAGE_EXTENSIONS.has(ext));
  if (!supported) {
    return {
      valid: false,
      reason: `Định dạng không hỗ trợ (${resolved || ext || 'không rõ'}). Hỗ trợ JPG, JPEG, JFIF, PNG, WebP, GIF, BMP, AVIF, TIFF, HEIC, HEIF, SVG.`,
    };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { valid: false, reason: `Dung lượng ${fmtBytes(file.size)} vượt giới hạn 25 MB.` };
  }
  return { valid: true, mime: resolved };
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

function shuffleArray(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Automatically distributes a pool of media IDs across N posts with min..max images per post.
 * Guarantees no duplicate image inside the same post. Supports optional pool limit, cycling/reuse,
 * and random shuffling.
 */
export function distributeMediaToPosts({
  mediaIds = [],
  postCount = 0,
  minPerPost = 3,
  maxPerPost = 4,
  poolLimit = 0,
  cycle = true,
  shuffle = true,
  rng = Math.random,
} = {}) {
  const uniqueIds = [...new Set((mediaIds || []).filter((id) => typeof id === 'string' && id.trim()))];
  const nPosts = Math.max(0, Number.parseInt(postCount, 10) || 0);
  if (!uniqueIds.length || !nPosts) {
    return {
      assignments: Array.from({ length: nPosts }, () => []),
      poolUsedCount: 0,
      totalSlots: 0,
      uniqueUsedCount: 0,
      exhaustedPosts: nPosts,
    };
  }

  const min = Math.max(1, Number.parseInt(minPerPost, 10) || 1);
  const max = Math.max(min, Number.parseInt(maxPerPost, 10) || min);
  const limit = Number.parseInt(poolLimit, 10) || 0;

  let pool = shuffle ? shuffleArray(uniqueIds, rng) : [...uniqueIds];
  if (limit > 0 && limit < pool.length) {
    pool = pool.slice(0, limit);
  }

  let bag = shuffle ? shuffleArray(pool, rng) : [...pool];
  const usedUnique = new Set();
  const assignments = [];
  let totalSlots = 0;
  let exhaustedPosts = 0;

  for (let i = 0; i < nPosts; i++) {
    const rawTarget = min === max ? min : min + Math.floor(rng() * (max - min + 1));
    const target = Math.min(rawTarget, pool.length);
    const picked = [];
    const pickedSet = new Set();

    while (picked.length < target) {
      if (!bag.length) {
        if (!cycle) break;
        const fresh = shuffle ? shuffleArray(pool, rng) : [...pool];
        // Put items not already in this post at the front so we draw distinct images first.
        const notInPost = fresh.filter((id) => !pickedSet.has(id));
        const inPost = fresh.filter((id) => pickedSet.has(id));
        bag = [...notInPost, ...inPost];
      }

      const nextIdx = bag.findIndex((id) => !pickedSet.has(id));
      if (nextIdx === -1) {
        if (!cycle) break;
        // All remaining items in bag are already in this post; stop if we've reached pool size.
        break;
      }
      const [chosen] = bag.splice(nextIdx, 1);
      picked.push(chosen);
      pickedSet.add(chosen);
      usedUnique.add(chosen);
    }

    if (picked.length === 0) exhaustedPosts++;
    totalSlots += picked.length;
    assignments.push(picked);
  }

  return {
    assignments,
    poolUsedCount: pool.length,
    totalSlots,
    uniqueUsedCount: usedUnique.size,
    exhaustedPosts,
  };
}

/**
 * Returns the deduplicated array of categories assigned to a post.
 * Keeps backward compatibility with legacy single `post.category`.
 */
export function getPostCategories(post) {
  if (!post || typeof post !== 'object') return [];
  const raw = Array.isArray(post.categories) ? post.categories : [];
  const list = raw.map((x) => String(x || '').trim()).filter(Boolean);
  if (post.category && typeof post.category === 'string') {
    const primary = post.category.trim();
    if (primary && !list.includes(primary)) list.unshift(primary);
  }
  return [...new Set(list)];
}

export function formatPostCategories(post) {
  return getPostCategories(post).join(' + ');
}

function stripDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

const FRUIT_CATEGORY_NAME = 'Giỏ quà trái cây';

const CATEGORY_RULES = [
  {
    name: 'Hoa cưới & tình yêu',
    strong: [
      'hoa cuoi',
      'bo hoa cuoi',
      'hoa cam tay co dau',
      'cong hoa cuoi',
      'xe hoa',
      'dam cuoi',
      'le cuoi',
      'hoa tinh yeu',
      'valentine',
      '14/2',
      'cau hon',
      'ky niem ngay cuoi',
      'nguoi yeu',
      'tinh yeu',
      'lang man',
    ],
    weak: ['co dau', 'tiec cuoi', 'ky niem', 'hen ho', 'hoa hong do', 'yeu thuong'],
  },
  {
    name: 'Hoa sinh nhật',
    strong: ['hoa sinh nhat', 'qua sinh nhat', 'chuc mung sinh nhat', 'happy birthday', 'sinh nhat'],
    weak: ['mung tuoi', 'tuoi moi'],
  },
  {
    name: 'Hoa khai trương',
    strong: [
      'hoa khai truong',
      'ke hoa khai truong',
      'lang hoa khai truong',
      'chuc mung khai truong',
      'khai truong',
    ],
    weak: ['khanh thanh', 'dong tho', 'hong phat', 'tan gia', 'ke hoa', 'doi tac', 'khai xuan'],
  },
  {
    name: 'Hoa tốt nghiệp',
    strong: ['hoa tot nghiep', 'le tot nghiep', 'chuc mung tot nghiep', 'tot nghiep', 'cu nhan'],
    weak: ['ra truong', 'hoa huong duong', 'hoc sinh', 'sinh vien'],
  },
  {
    name: 'Hoa Tulip',
    strong: ['hoa tulip', 'bo hoa tulip', 'tulip'],
    weak: [],
  },
  {
    name: 'Hoa Lan',
    strong: ['hoa lan', 'lan ho diep', 'chau lan ho diep', 'chau lan', 'lan ho diep trang', 'lan vang'],
    weak: ['ho diep'],
  },
  {
    name: 'Giỏ quà trái cây',
    strong: [
      'gio qua trai cay',
      'gio trai cay',
      'gio hoa qua',
      'trai cay nhap khau',
      'combo trai cay',
      'qua tang trai cay',
      'set trai cay',
      'trai cay tuoi',
    ],
    weak: ['trai cay', 'hoa qua', 'gio qua'],
  },
  {
    name: 'Hoa viếng',
    strong: [
      'hoa vieng',
      'vong hoa vieng',
      'hoa chia buon',
      'vong hoa chia buon',
      'tang le',
      'phung dieu',
      'thanh kinh phan uu',
      'dam tang',
      'chia buon',
    ],
    weak: ['tien biet', 'vieng'],
  },
];

function matchTerm(haystack, term) {
  if (!term) return false;
  if (term.includes('/')) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^\\d])${escaped}(?:$|[^\\d])`).test(haystack);
  }
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(haystack);
}

/**
 * Automatically inspects a post's content (and optional productHint line) and maps it
 * to 1 or more matching categories from the unified 8-category list (supports multi-category
 * posts such as both a floral category AND "Giỏ quà trái cây").
 */
export function classifyPostCategories({
  text = '',
  productHint = '',
  availableCategories = DEFAULT_FLOWER_CATEGORIES,
  maxCategories = 3,
} = {}) {
  const pool = [...new Set((availableCategories || []).map((c) => String(c || '').trim()).filter(Boolean))];
  const searchList = pool.includes(FRUIT_CATEGORY_NAME) ? pool : [...pool, FRUIT_CATEGORY_NAME];

  const hintNorm = stripDiacritics(productHint);
  const bodyNorm = stripDiacritics(text);

  const hasFruitPhrase =
    /trai cay|hoa qua|gio\s+(?:qua\s+)?trai\s+cay/.test(hintNorm) ||
    /gio\s+(?:qua\s+)?trai\s+cay|gio\s+hoa\s+qua|trai\s+cay\s+nhap\s+khau|combo\s+trai\s+cay|qua\s+tang\s+trai\s+cay|trai\s+cay\s+tuoi/.test(bodyNorm) ||
    /\btrai cay\b/.test(bodyNorm);

  const scores = new Map();
  const addScore = (catName, pts) => {
    if (!pts) return;
    scores.set(catName, (scores.get(catName) || 0) + pts);
  };

  const findCanonicalName = (ruleName) => {
    const targetNorm = stripDiacritics(ruleName);
    return searchList.find((c) => stripDiacritics(c) === targetNorm) || null;
  };

  const ruleNamesNorm = new Set(CATEGORY_RULES.map((r) => stripDiacritics(r.name)));

  for (const rule of CATEGORY_RULES) {
    const matchedCat = findCanonicalName(rule.name);
    if (!matchedCat) continue;

    let hintPts = 0;
    let bodyPts = 0;
    for (const term of rule.strong) {
      if (matchTerm(hintNorm, term)) hintPts = Math.max(hintPts, 10);
      if (matchTerm(bodyNorm, term)) bodyPts = Math.max(bodyPts, 5);
    }
    for (const term of rule.weak) {
      if (matchTerm(hintNorm, term)) hintPts = Math.max(hintPts, 6);
      if (matchTerm(bodyNorm, term)) bodyPts = Math.max(bodyPts, 3);
    }
    if (rule.name === FRUIT_CATEGORY_NAME && hasFruitPhrase && !hintPts && !bodyPts) {
      bodyPts = 5;
    }
    addScore(matchedCat, hintPts + bodyPts);
  }

  // Also check any custom user-created categories not covered by built-in rules
  for (const cat of pool) {
    const normCat = stripDiacritics(cat);
    if (ruleNamesNorm.has(normCat)) continue;
    if (normCat.length < 3) continue;
    if (matchTerm(hintNorm, normCat)) addScore(cat, 11);
    else if (matchTerm(bodyNorm, normCat)) addScore(cat, 6);
    else {
      const core = normCat.replace(/^hoa\s+/, '').trim();
      if (core.length >= 4) {
        if (matchTerm(hintNorm, core)) addScore(cat, 8);
        else if (matchTerm(bodyNorm, core)) addScore(cat, 4);
      }
    }
  }

  const ranked = [...scores.entries()]
    .filter(([, pts]) => pts > 0)
    .sort((a, b) => b[1] - a[1]);

  if (!ranked.length) {
    if (hasFruitPhrase) return [FRUIT_CATEGORY_NAME];
    // Generic floral fallback: pick "Hoa sinh nhật" only if clearly a gift, else "Hoa cưới & tình yêu" if romantic, otherwise empty
    if (/\bhoa\s+tuoi\b|\bbo\s+hoa\b|\bgio\s+hoa\b|\bthiet\s+ke\s+hoa\b|\bhoa\s+dep\b/.test(`${hintNorm} ${bodyNorm}`)) {
      const fallback = findCanonicalName('Hoa sinh nhật') || pool[0];
      return fallback ? [fallback] : [];
    }
    return [];
  }

  const chosen = [];
  const topScore = ranked[0][1];
  chosen.push(ranked[0][0]);

  const fruitCat = findCanonicalName(FRUIT_CATEGORY_NAME);
  const flowerPicks = ranked.filter(([name]) => name !== fruitCat);

  for (let i = 1; i < ranked.length && chosen.length < maxCategories; i++) {
    const [catName, pts] = ranked[i];
    if (catName === fruitCat && pts >= 5) {
      chosen.push(catName);
      continue;
    }
    if (ranked[0][0] === fruitCat && flowerPicks.length && catName === flowerPicks[0][0]) {
      if (pts >= 3) {
        chosen.push(catName);
        continue;
      }
    }
    if (catName !== fruitCat && ranked[0][0] !== fruitCat) {
      if (pts >= 5 && pts >= topScore * 0.45) {
        chosen.push(catName);
      }
    }
  }

  if (fruitCat && hasFruitPhrase && !chosen.includes(fruitCat) && chosen.length < maxCategories) {
    chosen.push(fruitCat);
  }

  // If post explicitly pairs "hoa tuoi" + "gio qua trai cay" without a specific floral occasion
  const explicitGenericFlower =
    /\bhoa\s+tuoi\b|\bbo\s+hoa\b|\bgio\s+hoa\b|\bket\s+hop\s+ca\s+hai\b/.test(`${hintNorm} ${bodyNorm}`);
  if (
    chosen.length === 1 &&
    chosen[0] === fruitCat &&
    explicitGenericFlower &&
    !chosen.some((c) => c !== fruitCat)
  ) {
    const flowerDefault = findCanonicalName('Hoa sinh nhật') || pool.find((c) => c !== fruitCat);
    if (flowerDefault) chosen.unshift(flowerDefault);
  }

  return [...new Set(chosen)].slice(0, maxCategories);
}

/**
 * Distributes images across posts respecting single AND multi-category assignments.
 * For a multi-category post (e.g. ['Hoa bó', 'Giỏ trái cây']), balances photos round-robin
 * across ALL assigned categories that have images, with zero duplicates inside the same post.
 */
export function distributeMultiCategoryMediaToPosts({
  posts = [],
  mediaByCategory = {},
  fallbackMediaIds = [],
  minPerPost = 3,
  maxPerPost = 4,
  poolLimit = 0,
  cycle = true,
  shuffle = true,
  useSharedCategoryPools = true,
  rng = Math.random,
} = {}) {
  const min = Math.max(1, Number.parseInt(minPerPost, 10) || 1);
  const max = Math.max(min, Number.parseInt(maxPerPost, 10) || min);
  const limit = Number.parseInt(poolLimit, 10) || 0;

  const preparePool = (ids) => {
    const unique = [...new Set((ids || []).filter((id) => typeof id === 'string' && id.trim()))];
    if (!unique.length) return [];
    const ordered = shuffle ? shuffleArray(unique, rng) : [...unique];
    return limit > 0 && limit < ordered.length ? ordered.slice(0, limit) : ordered;
  };

  const pools = new Map();
  const bags = new Map();
  const getPool = (key, rawIds) => {
    if (!pools.has(key)) {
      const p = preparePool(rawIds);
      pools.set(key, p);
      bags.set(key, shuffle ? shuffleArray(p, rng) : [...p]);
    }
    return pools.get(key);
  };

  const drawFrom = (key, pickedSet) => {
    const pool = pools.get(key) || [];
    if (!pool.length) return null;
    let bag = bags.get(key) || [];
    if (!bag.length) {
      if (!cycle) return null;
      const fresh = shuffle ? shuffleArray(pool, rng) : [...pool];
      const notInPost = fresh.filter((id) => !pickedSet.has(id));
      const inPost = fresh.filter((id) => pickedSet.has(id));
      bag = [...notInPost, ...inPost];
      bags.set(key, bag);
    }
    const nextIdx = bag.findIndex((id) => !pickedSet.has(id));
    if (nextIdx === -1) return null;
    const [chosen] = bag.splice(nextIdx, 1);
    return chosen;
  };

  const getRawIds = (cat) => {
    if (mediaByCategory instanceof Map) return mediaByCategory.get(cat) || [];
    return mediaByCategory[cat] || [];
  };

  // Resolves a category's pool key & IDs, optionally merging sibling shared categories
  // (e.g. "Hoa cưới & tình yêu" <-> "Hoa sinh nhật") into one shared pool without double-counting.
  const resolvePoolDescriptor = (cat) => {
    if (!useSharedCategoryPools) {
      return { key: cat, label: cat, ids: getRawIds(cat) };
    }
    const siblings = getRelatedPhotoCategories(cat);
    if (!siblings.length) {
      return { key: cat, label: cat, ids: getRawIds(cat) };
    }
    const groupMembers = [cat, ...siblings].sort();
    const groupKey = `shared:${groupMembers.join('|')}`;
    const combinedIds = [];
    for (const member of groupMembers) {
      for (const id of getRawIds(member)) {
        if (!combinedIds.includes(id)) combinedIds.push(id);
      }
    }
    return { key: groupKey, label: groupMembers.join(' / '), ids: combinedIds };
  };

  const usedUnique = new Set();
  const assignments = [];
  const usedCatsByPost = [];
  let totalSlots = 0;
  let exhaustedPosts = 0;
  let multiCategoryPosts = 0;
  let missingCategoryPosts = 0;

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i] || {};
    const cats = getPostCategories(post);
    const activePools = [];
    const seenPoolKeys = new Set();

    for (const cat of cats) {
      const desc = resolvePoolDescriptor(cat);
      if (seenPoolKeys.has(desc.key)) continue;
      seenPoolKeys.add(desc.key);
      const pool = getPool(desc.key, desc.ids);
      if (pool.length) activePools.push(desc);
    }

    if (cats.length >= 2) multiCategoryPosts++;
    const distinctPoolKeys = new Set(cats.map((c) => resolvePoolDescriptor(c).key)).size;
    if (cats.length && activePools.length < distinctPoolKeys) missingCategoryPosts++;

    const rawTarget = min === max ? min : min + Math.floor(rng() * (max - min + 1));
    const picked = [];
    const pickedSet = new Set();
    const postCatsUsed = new Set();

    if (activePools.length) {
      // Balance round-robin across all categories of this post (e.g. 2 from Hoa bó + 2 from Giỏ trái cây)
      let stall = 0;
      let cursor = 0;
      while (picked.length < rawTarget && stall < activePools.length) {
        const desc = activePools[cursor % activePools.length];
        cursor++;
        const id = drawFrom(desc.key, pickedSet);
        if (id) {
          picked.push(id);
          pickedSet.add(id);
          usedUnique.add(id);
          postCatsUsed.add(desc.label);
          stall = 0;
        } else {
          stall++;
        }
      }
    } else if (fallbackMediaIds && fallbackMediaIds.length) {
      const fbKey = '__fallback__';
      getPool(fbKey, fallbackMediaIds);
      while (picked.length < rawTarget) {
        const id = drawFrom(fbKey, pickedSet);
        if (!id) break;
        picked.push(id);
        pickedSet.add(id);
        usedUnique.add(id);
        postCatsUsed.add('Thư viện chung');
      }
    }

    if (!picked.length) exhaustedPosts++;
    totalSlots += picked.length;
    assignments.push(picked);
    usedCatsByPost.push([...postCatsUsed]);
  }

  return {
    assignments,
    usedCatsByPost,
    totalSlots,
    uniqueUsedCount: usedUnique.size,
    exhaustedPosts,
    multiCategoryPosts,
    missingCategoryPosts,
  };
}

/**
 * Parses a structured Vietnamese post document (e.g. DOCX/TXT with 60 posts like
 * "BÀI 01 | NGÀY 01/01/2027 | Bài sáng"), skips cover/intro preamble, extracts
 * optional date/slot/product hints, and optionally strips internal notes.
 */
export function parseStructuredPosts(raw, { stripInternalMeta = true } = {}) {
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

  const extractMetaFromLine = (line) => {
    const rest = String(line || '').trim();
    const dateMatch = rest.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
    let date = '';
    if (dateMatch) {
      const dd = pad2(Number(dateMatch[1]));
      const mm = pad2(Number(dateMatch[2]));
      const yyyy = dateMatch[3];
      date = `${yyyy}-${mm}-${dd}`;
    }
    let slot = '';
    if (/\b(?:bài\s+)?sáng\b/i.test(rest)) slot = 'morning';
    else if (/\b(?:bài\s+)?trưa\b/i.test(rest)) slot = 'noon';
    else if (/\b(?:bài\s+)?chiều\b/i.test(rest)) slot = 'afternoon';
    else if (/\b(?:bài\s+)?(?:tối|đêm)\b/i.test(rest)) slot = 'evening';

    const looksMeta =
      !rest ||
      /^[\s|:.,\-–—\]]+$/.test(rest) ||
      /\bng[àa]y\s+\d{1,2}\/\d{1,2}\/\d{4}\b/i.test(rest) ||
      /^\|\s*/.test(rest) ||
      /^[-–—|•·\s]*(?:bài\s+)?(?:sáng|trưa|chiều|tối|đêm)\b/i.test(rest) ||
      /^(?:chủ[ \t]+đề|dịp|ng[àa]y)\b/i.test(rest);

    return { date, slot, looksMeta };
  };

  const cleanBody = (rawBody) => {
    let body = cleanEdge(rawBody);
    let productHint = '';
    const prodMatch = body.match(/^[ \t]*[*_]*Sản\s*phẩm\s*:\s*([^|\n*_]+)/im);
    if (prodMatch) productHint = prodMatch[1].trim();

    if (stripInternalMeta) {
      body = body
        .replace(/^[ \t]*[*_]*Sản\s*phẩm\s*:[^|\n]*\|[^\n]*(?:Đối\s*tượng|Dịp|Mục\s*tiêu|Ghi\s*chú)[^\n]*(?:\n|$)/gim, '')
        .replace(/^[ \t]*[*_]*Độ\s*dài(?:\s+nội\s+dung)?\s*:[^\n]*(?:\n|$)/gim, '');
    }
    body = cleanEdge(body);
    return { text: body, productHint };
  };

  const buildFromHits = (hits) => {
    const out = [];
    const firstNum = Number.parseInt(hits[0]?.[1] || '0', 10) || 0;
    const preamble = cleanEdge(s.slice(0, hits[0].index));
    const preambleLooksDocHeader =
      /\d+\s*bài\s*(?:đăng|viết)/i.test(preamble) ||
      /lịch\s+nội\s+dung/i.test(preamble) ||
      /mỗi\s+ngày\s+gồm/i.test(preamble) ||
      /tổng\s+hợp\s+bài/i.test(preamble) ||
      (firstNum === 1 && hits.length >= 2);

    if (preamble && !preambleLooksDocHeader) {
      const cleaned = cleanBody(preamble);
      if (cleaned.text) out.push({ index: 0, text: cleaned.text, date: '', slot: '', productHint: cleaned.productHint });
    }

    hits.forEach((m, i) => {
      const postNum = Number.parseInt(m[1], 10) || i + 1;
      const lineEnd = s.indexOf('\n', m.index);
      const nextHitIdx = i + 1 < hits.length ? hits[i + 1].index : s.length;
      const headerTailEnd = lineEnd === -1 || lineEnd > nextHitIdx ? nextHitIdx : lineEnd;
      const headerTail = s.slice(m.index + m[0].length, headerTailEnd);
      const meta = extractMetaFromLine(headerTail);

      const bodyStart = meta.looksMeta ? headerTailEnd : m.index + m[0].length;
      let rawBody = s.slice(bodyStart, nextHitIdx);
      let date = meta.date;
      let slot = meta.slot;

      if (!date && meta.looksMeta) {
        const leadingMatch = rawBody.match(/^[ \t\n]*([^\n]+)(\n|$)/);
        if (leadingMatch && /\bng[àa]y\s+\d{1,2}\/\d{1,2}\/\d{4}\b/i.test(leadingMatch[1])) {
          const nextMeta = extractMetaFromLine(leadingMatch[1]);
          if (nextMeta.date) {
            date = nextMeta.date;
            if (!slot && nextMeta.slot) slot = nextMeta.slot;
            rawBody = rawBody.slice(leadingMatch[0].length);
          }
        }
      }

      const cleaned = cleanBody(rawBody);
      if (cleaned.text) {
        out.push({
          index: postNum,
          text: cleaned.text,
          date,
          slot,
          productHint: cleaned.productHint,
        });
      }
    });
    return out;
  };

  const strictPrefixRe =
    /^[ \t]*(?:[*_#>\-•📌👉🔹🔸✅▪▫]+[ \t]*)?bài(?:[ \t]+(?:viết|đăng))?(?:[ \t]+số)?[ \t]*(\d+)[ \t]*[*_]*(?:[:.),\-–—|\]]+[*_]*[ \t]*|(?=[ \t]*(?:$|\n|[ \t]+(?:ngày|chủ[ \t]+đề|mẫu)\b)))/gim;
  const strictHits = [...s.matchAll(strictPrefixRe)];
  if (strictHits.length > 1) return buildFromHits(strictHits);

  const loosePrefixRe =
    /^[ \t]*(?:[*_#>\-•📌👉🔹🔸✅▪▫]+[ \t]*)?bài(?:[ \t]+(?:viết|đăng))?(?:[ \t]+số)?[ \t]*(\d+)[ \t]*[*_]*(?:[:.),\-–—|\]]+[*_]*[ \t]*|[ \t]+|(?=[ \t]*(?:$|\n)))/gim;
  const looseHits = [...s.matchAll(loosePrefixRe)];
  if (looseHits.length >= 2) return buildFromHits(looseHits);
  if (strictHits.length === 1) return buildFromHits(strictHits);

  const parts = /^[ \t]*-{3,}[ \t]*$/m.test(s) ? s.split(/^[ \t]*-{3,}[ \t]*$/m) : [s];
  return parts
    .map((x, idx) => {
      const cleaned = cleanBody(x);
      return cleaned.text ? { index: idx + 1, text: cleaned.text, date: '', slot: '', productHint: cleaned.productHint } : null;
    })
    .filter(Boolean);
}

/**
 * Splits bulk pasted text into individual posts using Vietnamese headings or "---" dividers.
 */
export function splitBulkPosts(raw) {
  return parseStructuredPosts(raw).map((p) => p.text);
}

const SLOT_DEFAULT_HOURS = {
  morning: ['08:00', '08:30', '09:00'],
  noon: ['11:30', '12:00'],
  afternoon: ['17:30', '17:00'],
  evening: ['19:30', '20:00', '20:30'],
};

export const addDaysISO = (isoDate, deltaDays = 0) => {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : fmtDate(new Date());
  const [y, m, d] = base.split('-').map(Number);
  return fmtDate(new Date(y, m - 1, d + Number(deltaDays || 0)));
};

export const normalizeSlotKey = (timeStr) => {
  const m = String(timeStr || '').trim().match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[1]}T${m[2]}` : '';
};

/**
 * Collects all occupied YYYY-MM-DDTHH:mm slots from existing non-canceled posts.
 * Returns a Map<slotKey, Post[]>.
 */
export function collectOccupiedSlots(allPosts = [], { excludeIds = [] } = {}) {
  const excluded = new Set(excludeIds instanceof Set ? excludeIds : excludeIds || []);
  const map = new Map();
  for (const p of allPosts || []) {
    if (!p || p.status === 'canceled' || p.now) continue;
    if (p.id && excluded.has(p.id)) continue;
    const key = normalizeSlotKey(p.time);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(p);
  }
  return map;
}

/**
 * Finds exact duplicate scheduled date/time slots across all non-canceled posts.
 */
export function findScheduleConflicts(allPosts = []) {
  const slotMap = collectOccupiedSlots(allPosts);
  const duplicateSlots = [];
  const conflictingPostIds = new Set();

  for (const [slot, posts] of [...slotMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (posts.length >= 2) {
      duplicateSlots.push({ slot, posts });
      posts.forEach((p) => {
        if (p.id) conflictingPostIds.add(p.id);
      });
    }
  }

  return {
    slotMap,
    duplicateSlots,
    conflictingPostIds,
    totalOccupiedSlots: slotMap.size,
  };
}

/**
 * Computes golden-hour schedule timestamps for posts with:
 * - Consecutive days mode (1 or 2 posts/day, optional fixed customHours, optional maxDays window)
 * - Custom discrete days mode (customSlots: [{ date: 'YYYY-MM-DD', hours: '08:00, 19:30' }])
 * - Optional respectFileDates (keeps sourceDate and matches morning/noon/afternoon/evening)
 * - Optional conflict avoidance against occupiedSlots (Map or Set of YYYY-MM-DDTHH:mm)
 */
export function computeGoldenSchedule({
  posts = [],
  startDate = '',
  postsPerDay = 1,
  maxDays = 0,
  respectFileDates = false,
  customHours = [],
  customSlots = null,
  occupiedSlots = null,
  avoidConflicts = false,
  minMs = Date.now() + 15 * 60_000,
} = {}) {
  const perDay = Number(postsPerDay) === 2 ? 2 : 1;
  const maxDaysNum = Math.max(0, Number.parseInt(maxDays, 10) || 0);
  const baseDateStr = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : fmtDate(new Date());
  const [y, m, d0] = baseDateStr.split('-').map(Number);

  const taken = new Set();
  if (avoidConflicts && occupiedSlots) {
    if (occupiedSlots instanceof Map) {
      for (const k of occupiedSlots.keys()) taken.add(normalizeSlotKey(k));
    } else if (occupiedSlots instanceof Set || Array.isArray(occupiedSlots)) {
      for (const k of occupiedSlots) {
        const nk = normalizeSlotKey(k);
        if (nk) taken.add(nk);
      }
    }
  }

  const fixedHours = Array.isArray(customHours)
    ? [...new Set(customHours.filter((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)))].sort()
    : [];

  const candidateFallbackHours = () => {
    const base = [...fixedHours, ...ALL_GOLDEN_SORTED, '08:30', '09:30', '10:00', '10:30', '11:00', '12:30', '14:00', '15:00', '16:00', '16:30', '18:00', '18:30', '19:00', '20:30', '21:30'];
    return [...new Set(base)];
  };
  const fallbackHours = candidateFallbackHours();

  const isSlotValid = (iso, hour) => {
    const key = `${iso}T${hour}`;
    const dt = parseLocalDateTime(key);
    if (!dt || dt <= minMs) return false;
    if (avoidConflicts && taken.has(key)) return false;
    return true;
  };

  // Mode 1: Explicit custom discrete days/hours
  if (Array.isArray(customSlots)) {
    const expanded = [];
    const sorted = [...customSlots]
      .filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
      .sort((a, b) => a.date.localeCompare(b.date));

    for (const entry of sorted) {
      const hs = Array.isArray(entry.hours) ? entry.hours : parseHours(entry.hours, true);
      for (const h of hs) {
        const key = `${entry.date}T${h}`;
        const dt = parseLocalDateTime(key);
        if (!dt || dt <= minMs) continue;
        if (avoidConflicts && taken.has(key)) continue;
        expanded.push({ date: entry.date, hour: h, time: key });
      }
    }

    const out = [];
    let cursor = 0;
    for (let i = 0; i < posts.length; i++) {
      let chosen = null;
      while (cursor < expanded.length) {
        const cand = expanded[cursor++];
        if (!avoidConflicts || !taken.has(cand.time)) {
          chosen = { time: cand.time, date: cand.date, hour: cand.hour, usedFileDate: false, skippedConflict: false };
          taken.add(cand.time);
          break;
        }
      }
      out.push(chosen || { time: '', date: '', hour: '', usedFileDate: false, skippedConflict: false });
    }
    return out;
  }

  // Mode 2: Consecutive days (with optional respectFileDates, maxDays, customHours, avoidConflicts)
  const results = [];
  let dayOffset = 0;
  let daySlotIdx = 0;
  let seqDayIdx = 0;
  const slotCounter = {};

  for (let i = 0; i < posts.length; i++) {
    const p = posts[i] || {};
    if (respectFileDates && p.sourceDate && /^\d{4}-\d{2}-\d{2}$/.test(p.sourceDate)) {
      const slotKey = SLOT_DEFAULT_HOURS[p.sourceSlot]
        ? p.sourceSlot
        : perDay === 2
          ? i % 2 === 0
            ? 'morning'
            : 'evening'
          : 'morning';
      const usedKey = `${p.sourceDate}:${slotKey}`;
      const usedCount = slotCounter[usedKey] || 0;
      slotCounter[usedKey] = usedCount + 1;
      const choices = SLOT_DEFAULT_HOURS[slotKey];
      let chosenHour = '';
      let skippedConflict = false;

      // Try preferred slot choices first, then fallback hours on the same file date
      for (let off = 0; off < choices.length; off++) {
        const cand = choices[(usedCount + off) % choices.length];
        const key = `${p.sourceDate}T${cand}`;
        if (!avoidConflicts || !taken.has(key)) {
          chosenHour = cand;
          if (off > 0) skippedConflict = true;
          break;
        }
      }
      if (!chosenHour) {
        const alt = fallbackHours.find((h) => !taken.has(`${p.sourceDate}T${h}`));
        if (alt) {
          chosenHour = alt;
          skippedConflict = true;
        }
      }
      if (chosenHour) {
        const timeKey = `${p.sourceDate}T${chosenHour}`;
        taken.add(timeKey);
        results.push({ time: timeKey, date: p.sourceDate, hour: chosenHour, usedFileDate: true, skippedConflict });
        continue;
      }
      // If entire file date is completely full, fall through to consecutive free slot finder
    }

    let assigned = null;
    let guard = 0;
    while (!assigned && guard++ < 1500) {
      if (maxDaysNum > 0 && dayOffset >= maxDaysNum) break;
      const day = new Date(y, m - 1, d0 + dayOffset);
      const iso = fmtDate(day);

      const dayHours =
        fixedHours.length >= perDay
          ? fixedHours.slice(0, perDay)
          : perDay === 1
            ? [AUTO_GOLDEN[seqDayIdx % AUTO_GOLDEN.length]]
            : GOLDEN_SLOTS_2[seqDayIdx % GOLDEN_SLOTS_2.length];

      let hadConflict = false;
      while (daySlotIdx < dayHours.length) {
        const preferred = dayHours[daySlotIdx];
        const key = `${iso}T${preferred}`;
        daySlotIdx++;

        if (isSlotValid(iso, preferred)) {
          taken.add(key);
          assigned = { time: key, date: iso, hour: preferred, usedFileDate: false, skippedConflict: hadConflict };
          break;
        }
        // Only treat as conflict-skip if time itself is in the future but already taken
        const dt = parseLocalDateTime(key);
        if (dt && dt > minMs && avoidConflicts && taken.has(key)) {
          hadConflict = true;
          // Try a nearby free golden hour on the same day before abandoning the slot
          const alt = fallbackHours.find((h) => {
            const altKey = `${iso}T${h}`;
            const altDt = parseLocalDateTime(altKey);
            return altDt && altDt > minMs && !taken.has(altKey);
          });
          if (alt) {
            const altKey = `${iso}T${alt}`;
            taken.add(altKey);
            assigned = { time: altKey, date: iso, hour: alt, usedFileDate: false, skippedConflict: true };
            break;
          }
        }
      }

      if (!assigned) {
        dayOffset++;
        seqDayIdx++;
        daySlotIdx = 0;
      } else if (daySlotIdx >= dayHours.length) {
        dayOffset++;
        seqDayIdx++;
        daySlotIdx = 0;
      }
    }

    results.push(assigned || { time: '', date: '', hour: '', usedFileDate: false, skippedConflict: false });
  }
  return results;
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
    flower: [
      'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
      'M12 9.5C12 6.5 14 4 12 4s0 2.5 0 5.5',
      'M12 14.5c0 3 2 5.5 0 5.5s0-2.5 0-5.5',
      'M12 9.5C9.5 6.8 9 3.5 12 2.5c3 1 2.5 4.3 0 7z',
      'M14.5 12c2.7-2.5 6-3 7 0-1 3-4.3 2.5-7 0z',
      'M12 14.5c2.5 2.7 3 6 0 7-3-1-2.5-4.3 0-7z',
      'M9.5 12c-2.7 2.5-6 3-7 0 1-3 4.3-2.5 7 0z',
    ],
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
  if (post.status === 'scheduled_meta' || (post.done && !post.now && post.status !== 'published')) {
    return { key: 'scheduled_meta', label: 'Đã lên lịch trên Facebook', tone: 'ok' };
  }
  if (post.done || post.status === 'published') return { key: 'published', label: 'Đã đăng thành công', tone: 'ok' };
  if (post.status === 'failed') return { key: 'failed', label: 'Đăng thất bại', tone: 'bad' };
  if (post.ref) return { key: 'ref', label: 'Tư liệu cho AI', tone: 'mute' };
  if (post.draft || post.variant) {
    if (post.draft) return { key: 'draft', label: 'Bản nháp chờ duyệt', tone: 'warn' };
  }
  if (post.now) return { key: 'queued', label: 'Sẵn sàng đăng ngay', tone: 'info' };
  if (post.time) {
    const v = validateScheduleTime(post.time);
    if (v.valid) {
      return { key: 'queued', label: 'Chờ gửi lịch lên Meta', tone: 'info' };
    }
    if (String(v.reason || '').includes('29 ngày')) {
      return {
        key: 'draft',
        code: 'over_29_days',
        label: 'Vượt giới hạn 29 ngày FB',
        reason: v.reason,
        tone: 'warn',
      };
    }
    if (String(v.reason || '').includes('10 phút')) {
      return {
        key: 'draft',
        code: 'too_soon',
        label: 'Giờ đăng đã qua / quá gần',
        reason: v.reason,
        tone: 'warn',
      };
    }
    return { key: 'draft', code: 'invalid_time', label: 'Giờ đăng cần điều chỉnh', reason: v.reason, tone: 'warn' };
  }
  return { key: 'draft', label: 'Bản nháp', tone: 'mute' };
}
