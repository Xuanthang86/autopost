import {
  uid,
  fmtDate,
  validateImageFile,
  needsFanpageConversion,
  DEFAULT_FLOWER_CATEGORIES,
  LEGACY_FLOWER_CATEGORY_MAP,
  LEGACY_REMOVED_FLOWER_CATEGORIES,
} from './utils.js';
import { enhanceImageFile } from './services/imageEnhancer.js';

const STORAGE_KEYS = {
  posts: 'fp', // Preserve existing key for seamless migration
  days: 'fp_days',
  consec: 'fp_consec',
  aiProvider: 'fp_ai_prov',
  settings: 'autopost_settings_v1',
  activity: 'autopost_activity_v1',
  flowerCategories: 'autopost_flower_categories_v1',
  flowerCatsVersion: 'autopost_flower_cats_version',
  flowerCustomDays: 'autopost_flower_custom_days_v1',
  appId: 'fp_app',
  cfgId: 'fp_cfg',
};

const MEDIA_DB_NAME = 'fp_media';
const MEDIA_STORE = 'files';

let mediaDbPromise = null;
const mediaBlobUrlCache = new Map();
const listeners = new Set();

export const state = {
  route: 'overview',
  posts: [],
  media: [], // [{ id, name, type, size, width, height, group, lastModified, blob }]
  mediaLoaded: false,
  pages: [], // In-memory only: NEVER persisted to localStorage (tokens stay volatile)
  customDays: [],
  activity: [],
  aiStatus: null, // { gemini: bool, openai: bool, claude: bool }
  aiModels: null,
  aiStudio: {
    action: 'edit',
    tone: 'Tự nhiên, thân thiện',
    occasion: '',
    requirements: '',
    variants: 1,
    sourcePostId: '',
    originalSnapshot: '',
    resultText: '',
    busy: false,
    message: '',
    toneClass: '',
    cut: false,
  },
  composer: {
    compact: false,
    bulkText: '',
    search: '',
  },
  calendar: {
    mode: 'list', // 'list' | 'calendar'
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
    filterPageId: 'all',
    filterStatus: 'all',
    search: '',
  },
  manager: {
    tab: 'all', // 'all' | 'draft' | 'queued' | 'scheduled_meta' | 'published' | 'failed' | 'canceled'
    search: '',
  },
  mediaFilter: {
    group: 'all',
    search: '',
    page: 1,
    pageSize: 12,
    selectedIds: [],
  },
  flowerCategories: [...DEFAULT_FLOWER_CATEGORIES],
  flower: {
    activeCategory: DEFAULT_FLOWER_CATEGORIES[0],
    bulkText: '',
    minPerPost: 3,
    maxPerPost: 4,
    poolLimit: 0,
    cycle: true,
    shuffle: true,
    replaceExisting: true,
    stripInternalMeta: true,
    autoClassifyOnImport: true,
    shareSimilarPools: true,
    scheduleMode: 'consecutive', // 'consecutive' | 'custom_days'
    scheduleDays: 30,
    postsPerDay: 2,
    customHoursText: '',
    avoidConflicts: true,
    respectFileDates: false,
    scheduleStart: fmtDate(new Date()),
    customDaysByCategory: {}, // { [category]: [{ date: 'YYYY-MM-DD', hours: '08:00, 19:30' }] }
    search: '',
    showAllMedia: false,
    mediaPage: 1,
    mediaPageSize: 12,
    selectedMediaIds: [],
  },
  settings: {
    defaultHours: '08:00, 19:30',
    consecutive: false,
    startDate: fmtDate(new Date()),
    gapDays: 1,
    aiProvider: 'gemini',
    density: 'comfortable',
    toastEnabled: true,
    autoEnhanceImages: true,
    metaAppId: '',
    metaCfgId: '',
  },
  busySend: false,
  dirty: false,
  notificationsSeenCount: 0,
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit(reason = 'change') {
  listeners.forEach((fn) => {
    try {
      fn(reason);
    } catch (e) {
      console.error('State listener error:', e);
    }
  });
}

export function applyDensity() {
  document.documentElement.dataset.density = state.settings.density === 'compact' ? 'compact' : 'comfortable';
}

export function createPost(overrides = {}) {
  const nowIso = new Date().toISOString();
  return {
    id: uid('post'),
    text: '',
    category: '',
    categories: [],
    sourceDate: '',
    sourceSlot: '',
    productHint: '',
    time: '',
    now: false,
    fileIds: [],
    done: false,
    status: 'draft', // draft | queued | sending | scheduled_meta | published | failed | canceled
    draft: false,
    variant: false,
    ref: false,
    msg: '',
    msgTone: '',
    sentIds: [],
    targetPageIds: [],
    results: {}, // { [pageId]: { ok, at, postId, error, scheduled } }
    prevText: '',
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

function normalizePost(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = typeof raw.text === 'string' ? raw.text : '';
  const fileIds = Array.isArray(raw.fileIds) ? raw.fileIds.filter((x) => typeof x === 'string') : [];
  if (!text.trim() && !fileIds.length && raw.status !== 'canceled') return null;

  let status = raw.status;
  if (!status) {
    if (raw.done) status = raw.now ? 'published' : 'scheduled_meta';
    else if (raw.msgTone === 'bad' && raw.msg) status = 'failed';
    else if (raw.draft) status = 'draft';
    else if (raw.now || raw.time) status = 'queued';
    else status = 'draft';
  }
  if (status === 'sending') status = 'queued'; // Recover cleanly after refresh

  const rawCats = Array.isArray(raw.categories) ? raw.categories.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const primaryCat = typeof raw.category === 'string' ? raw.category.trim() : '';
  const categories = [...new Set(primaryCat && !rawCats.includes(primaryCat) ? [primaryCat, ...rawCats] : rawCats)];

  return createPost({
    ...raw,
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('post'),
    text,
    category: categories[0] || '',
    categories,
    sourceDate: typeof raw.sourceDate === 'string' ? raw.sourceDate : '',
    sourceSlot: typeof raw.sourceSlot === 'string' ? raw.sourceSlot : '',
    productHint: typeof raw.productHint === 'string' ? raw.productHint : '',
    fileIds,
    status,
    sentIds: Array.isArray(raw.sentIds) ? raw.sentIds : [],
    targetPageIds: Array.isArray(raw.targetPageIds) ? raw.targetPageIds : [],
    results: raw.results && typeof raw.results === 'object' ? raw.results : {},
  });
}

export function logActivity(category, title, detail = '', tone = 'info') {
  const entry = {
    id: uid('act'),
    at: new Date().toISOString(),
    category, // 'facebook' | 'post' | 'ai' | 'media' | 'schedule' | 'system'
    title: String(title || '').slice(0, 140),
    detail: String(detail || '').slice(0, 320),
    tone, // 'ok' | 'warn' | 'bad' | 'info'
  };
  state.activity.unshift(entry);
  if (state.activity.length > 200) state.activity.length = 200;
  saveActivity();
}

function saveActivity() {
  try {
    localStorage.setItem(STORAGE_KEYS.activity, JSON.stringify(state.activity));
  } catch {
    // Ignore storage quota errors
  }
}

export function savePosts() {
  try {
    const serialized = state.posts.map((p) => {
      const cats = Array.isArray(p.categories) ? [...new Set(p.categories.map((x) => String(x || '').trim()).filter(Boolean))] : [];
      if (p.category && !cats.includes(p.category)) cats.unshift(p.category);
      return {
        id: p.id,
        text: p.text,
        category: cats[0] || '',
        categories: cats,
        sourceDate: p.sourceDate || '',
        sourceSlot: p.sourceSlot || '',
        productHint: p.productHint || '',
        time: p.time,
        now: p.now,
        fileIds: p.fileIds,
        done: p.done,
        status: p.status,
        draft: p.draft,
        variant: p.variant,
        ref: p.ref,
        msg: p.msg,
        msgTone: p.msgTone,
        sentIds: p.sentIds,
        targetPageIds: p.targetPageIds,
        results: p.results,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
    });
    localStorage.setItem(STORAGE_KEYS.posts, JSON.stringify(serialized));
    state.dirty = false;
  } catch {
    // Ignore storage quota errors
  }
}

export function saveDays() {
  try {
    localStorage.setItem(STORAGE_KEYS.days, JSON.stringify(state.customDays));
  } catch {}
}

export function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    localStorage.setItem(STORAGE_KEYS.consec, state.settings.consecutive ? '1' : '0');
    localStorage.setItem(STORAGE_KEYS.aiProvider, state.settings.aiProvider);
    if (state.settings.metaAppId) localStorage.setItem(STORAGE_KEYS.appId, state.settings.metaAppId);
    if (state.settings.metaCfgId) localStorage.setItem(STORAGE_KEYS.cfgId, state.settings.metaCfgId);
    applyDensity();
  } catch {}
}

export function saveFlowerCategories() {
  try {
    localStorage.setItem(STORAGE_KEYS.flowerCategories, JSON.stringify(state.flowerCategories));
  } catch {}
}

export function addFlowerCategory(rawName) {
  const name = String(rawName || '').trim();
  if (!name) return { ok: false, reason: 'Tên danh mục không được để trống.' };
  if (state.flowerCategories.some((c) => c.toLowerCase() === name.toLowerCase())) {
    return { ok: false, reason: `Danh mục "${name}" đã tồn tại.` };
  }
  state.flowerCategories.push(name);
  saveFlowerCategories();
  state.flower.activeCategory = name;
  logActivity('system', `Đã thêm danh mục hoa "${name}"`, '', 'ok');
  emit('flower');
  return { ok: true, name };
}

export async function renameFlowerCategory(oldName, rawNewName) {
  const next = String(rawNewName || '').trim();
  if (!next) return { ok: false, reason: 'Tên danh mục mới không được để trống.' };
  const idx = state.flowerCategories.indexOf(oldName);
  if (idx === -1) return { ok: false, reason: 'Không tìm thấy danh mục.' };
  if (next.toLowerCase() !== oldName.toLowerCase() && state.flowerCategories.some((c) => c.toLowerCase() === next.toLowerCase())) {
    return { ok: false, reason: `Danh mục "${next}" đã tồn tại.` };
  }
  state.flowerCategories[idx] = next;
  saveFlowerCategories();
  let postChanged = false;
  state.posts.forEach((p) => {
    const cats = Array.isArray(p.categories) ? [...p.categories] : p.category ? [p.category] : [];
    let updated = false;
    const nextCats = [...new Set(cats.map((c) => {
      if (c === oldName) {
        updated = true;
        return next;
      }
      return c;
    }))];
    if (updated || p.category === oldName) {
      p.categories = nextCats;
      p.category = nextCats[0] || '';
      postChanged = true;
    }
  });
  if (postChanged) savePosts();

  const mediaToUpdate = state.media.filter((m) => m.group === oldName);
  if (mediaToUpdate.length) {
    const db = await openMediaDB();
    for (const item of mediaToUpdate) {
      item.group = next;
      if (db) {
        await new Promise((resolve) => {
          try {
            const tx = db.transaction(MEDIA_STORE, 'readwrite');
            tx.objectStore(MEDIA_STORE).put(item);
            tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
          } catch {
            resolve();
          }
        });
      }
    }
  }

  if (state.flower.customDaysByCategory && state.flower.customDaysByCategory[oldName]) {
    state.flower.customDaysByCategory[next] = state.flower.customDaysByCategory[oldName];
    delete state.flower.customDaysByCategory[oldName];
    saveFlowerCustomDays();
  }
  if (state.flower.activeCategory === oldName) state.flower.activeCategory = next;
  logActivity('system', `Đã đổi tên danh mục "${oldName}" → "${next}"`, '', 'info');
  emit('all');
  return { ok: true, name: next };
}

export function deleteFlowerCategory(name) {
  const idx = state.flowerCategories.indexOf(name);
  if (idx === -1) return false;
  state.flowerCategories.splice(idx, 1);
  saveFlowerCategories();
  let postChanged = false;
  state.posts.forEach((p) => {
    const cats = Array.isArray(p.categories) ? p.categories : p.category ? [p.category] : [];
    if (cats.includes(name) || p.category === name) {
      const nextCats = cats.filter((c) => c !== name);
      p.categories = nextCats;
      p.category = nextCats[0] || '';
      postChanged = true;
    }
  });
  if (postChanged) savePosts();
  if (state.flower.activeCategory === name) {
    state.flower.activeCategory = state.flowerCategories[0] || '';
  }
  logActivity('system', `Đã xóa danh mục hoa "${name}"`, 'Các bài viết và ảnh vẫn được giữ nguyên.', 'info');
  emit('all');
  return true;
}

export function ensureFlowerCategory(rawName) {
  const name = String(rawName || '').trim();
  if (!name) return '';
  const existing = state.flowerCategories.find((c) => c.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  state.flowerCategories.push(name);
  saveFlowerCategories();
  return name;
}

export function setPostCategories(post, rawList) {
  if (!post) return [];
  const cleaned = [...new Set((Array.isArray(rawList) ? rawList : [rawList]).map((x) => String(x || '').trim()).filter(Boolean))];
  post.categories = cleaned;
  post.category = cleaned[0] || '';
  return cleaned;
}

export function saveFlowerCustomDays() {
  try {
    localStorage.setItem(STORAGE_KEYS.flowerCustomDays, JSON.stringify(state.flower.customDaysByCategory || {}));
  } catch {}
}

export function getFlowerCustomDays(category) {
  const map = state.flower.customDaysByCategory || (state.flower.customDaysByCategory = {});
  if (!category) return [];
  if (!Array.isArray(map[category])) map[category] = [];
  return map[category];
}

export function loadStateFromStorage() {
  try {
    const rawPosts = JSON.parse(localStorage.getItem(STORAGE_KEYS.posts) || '[]');
    if (Array.isArray(rawPosts)) {
      state.posts = rawPosts.map(normalizePost).filter(Boolean);
    }
  } catch {
    state.posts = [];
  }

  try {
    const rawDays = JSON.parse(localStorage.getItem(STORAGE_KEYS.days) || '[]');
    if (Array.isArray(rawDays)) {
      state.customDays = rawDays.filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date));
    }
  } catch {
    state.customDays = [];
  }

  try {
    const rawAct = JSON.parse(localStorage.getItem(STORAGE_KEYS.activity) || '[]');
    if (Array.isArray(rawAct)) state.activity = rawAct.slice(0, 200);
  } catch {
    state.activity = [];
  }

  try {
    const rawSettings = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || '{}');
    if (rawSettings && typeof rawSettings === 'object') {
      state.settings = { ...state.settings, ...rawSettings };
    }
    if (localStorage.getItem(STORAGE_KEYS.consec) === '1') state.settings.consecutive = true;
    const savedProv = localStorage.getItem(STORAGE_KEYS.aiProvider);
    if (savedProv && ['gemini', 'openai', 'claude'].includes(savedProv)) {
      state.settings.aiProvider = savedProv;
    }
  } catch {}

  try {
    const rawCats = JSON.parse(localStorage.getItem(STORAGE_KEYS.flowerCategories) || 'null');
    const catsVersion = localStorage.getItem(STORAGE_KEYS.flowerCatsVersion);
    if (catsVersion !== '2') {
      // One-time migration to the unified 8-category list in exact order, keeping truly custom categories appended
      const customExtras = Array.isArray(rawCats)
        ? rawCats
            .map((x) => String(x || '').trim())
            .filter(
              (c) =>
                c &&
                !DEFAULT_FLOWER_CATEGORIES.includes(c) &&
                !LEGACY_FLOWER_CATEGORY_MAP[c] &&
                !LEGACY_REMOVED_FLOWER_CATEGORIES.has(c)
            )
        : [];
      state.flowerCategories = [...DEFAULT_FLOWER_CATEGORIES, ...new Set(customExtras)];
      saveFlowerCategories();

      // Migrate post categories to the new unified names
      let postsMigrated = false;
      state.posts.forEach((p) => {
        const curCats = Array.isArray(p.categories) ? p.categories : p.category ? [p.category] : [];
        const mapped = [];
        for (const c of curCats) {
          const nextName = LEGACY_FLOWER_CATEGORY_MAP[c] || c;
          if (!LEGACY_REMOVED_FLOWER_CATEGORIES.has(nextName) && !mapped.includes(nextName)) {
            mapped.push(nextName);
          }
        }
        if (JSON.stringify(mapped) !== JSON.stringify(curCats) || p.category !== (mapped[0] || '')) {
          p.categories = mapped;
          p.category = mapped[0] || '';
          postsMigrated = true;
        }
      });
      if (postsMigrated) savePosts();

      state.flower.activeCategory = state.flowerCategories[0] || '';
      localStorage.setItem(STORAGE_KEYS.flowerCatsVersion, '2');
    } else if (Array.isArray(rawCats)) {
      const cleaned = [...new Set(rawCats.map((x) => String(x || '').trim()).filter(Boolean))];
      state.flowerCategories = cleaned;
      if (cleaned.length && !cleaned.includes(state.flower.activeCategory)) {
        state.flower.activeCategory = cleaned[0];
      } else if (!cleaned.length) {
        state.flower.activeCategory = '';
      }
    }
  } catch {}

  try {
    const rawCatDays = JSON.parse(localStorage.getItem(STORAGE_KEYS.flowerCustomDays) || '{}');
    if (rawCatDays && typeof rawCatDays === 'object' && !Array.isArray(rawCatDays)) {
      const cleanedMap = {};
      for (const [cat, list] of Object.entries(rawCatDays)) {
        if (!Array.isArray(list)) continue;
        const mappedCat = LEGACY_FLOWER_CATEGORY_MAP[cat] || cat;
        if (LEGACY_REMOVED_FLOWER_CATEGORIES.has(mappedCat)) continue;
        cleanedMap[mappedCat] = list.filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date));
      }
      state.flower.customDaysByCategory = cleanedMap;
    }
  } catch {}

  const q = new URLSearchParams(window.location.search);
  const appFromQuery = q.get('app') || window.CAUHINH?.app || '';
  const cfgFromQuery = q.get('cfg') || window.CAUHINH?.cfg || '';
  if (!state.settings.metaAppId) {
    state.settings.metaAppId = appFromQuery || localStorage.getItem(STORAGE_KEYS.appId) || '';
  } else if (q.get('app')) {
    state.settings.metaAppId = q.get('app');
  }
  if (!state.settings.metaCfgId) {
    state.settings.metaCfgId = cfgFromQuery || localStorage.getItem(STORAGE_KEYS.cfgId) || '';
  } else if (q.get('cfg')) {
    state.settings.metaCfgId = q.get('cfg');
  }
  if (!state.settings.startDate) state.settings.startDate = fmtDate(new Date());
  applyDensity();
}

// IndexedDB Media Library
export function openMediaDB() {
  if (mediaDbPromise) return mediaDbPromise;
  if (typeof indexedDB === 'undefined') {
    mediaDbPromise = Promise.resolve(null);
    return mediaDbPromise;
  }
  mediaDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return mediaDbPromise;
}

function readImageDimensions(blob) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const dims = { width: img.naturalWidth || 0, height: img.naturalHeight || 0 };
        URL.revokeObjectURL(url);
        resolve(dims);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 0, height: 0 });
      };
      img.src = url;
    } catch {
      resolve({ width: 0, height: 0 });
    }
  });
}

export async function loadAllMedia() {
  const db = await openMediaDB();
  if (!db) {
    state.mediaLoaded = true;
    emit('media');
    return [];
  }
  const records = await new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE, 'readonly');
      const st = tx.objectStore(MEDIA_STORE);
      const req = st.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });

  state.media = records
    .filter((r) => r && r.id && r.blob)
    .map((r) => ({
      id: r.id,
      name: r.name || 'image.jpg',
      type: r.type || r.blob.type || 'image/jpeg',
      size: r.size || r.blob.size || 0,
      width: r.width || 0,
      height: r.height || 0,
      group: LEGACY_FLOWER_CATEGORY_MAP[r.group] || r.group || 'Chung',
      enhanced: Boolean(r.enhanced),
      convertedFrom: r.convertedFrom || '',
      originalType: r.originalType || '',
      qualityNote: r.qualityNote || '',
      originalWidth: r.originalWidth || 0,
      originalHeight: r.originalHeight || 0,
      originalSize: r.originalSize || 0,
      lastModified: r.lastModified || Date.now(),
      blob: r.blob,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

  state.mediaLoaded = true;
  emit('media');
  return state.media;
}

export function getMediaItem(id) {
  return state.media.find((m) => m.id === id) || null;
}

export function getMediaObjectUrl(id) {
  if (mediaBlobUrlCache.has(id)) return mediaBlobUrlCache.get(id);
  const item = getMediaItem(id);
  if (!item || !item.blob) return '';
  const url = URL.createObjectURL(item.blob);
  mediaBlobUrlCache.set(id, url);
  return url;
}

export function getMediaFile(id) {
  const item = getMediaItem(id);
  if (!item || !item.blob) return null;
  if (item.blob instanceof File) return item.blob;
  return new File([item.blob], item.name || 'image.jpg', {
    type: item.type || 'image/jpeg',
    lastModified: item.lastModified || Date.now(),
  });
}

export async function addMediaFiles(fileList, group = 'Chung', { autoEnhance, onProgress } = {}) {
  const files = [...(fileList || [])];
  const added = [];
  const rejected = [];
  let enhancedCount = 0;
  let convertedCount = 0;
  const shouldEnhance = autoEnhance !== undefined ? Boolean(autoEnhance) : state.settings.autoEnhanceImages !== false;
  const db = await openMediaDB();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const check = validateImageFile(file);
    if (!check.valid) {
      rejected.push({ name: file?.name || 'tệp', reason: check.reason });
      continue;
    }

    if (typeof onProgress === 'function') onProgress(i + 1, files.length, file.name || 'ảnh');

    const enh = await enhanceImageFile(file, { enhance: shouldEnhance });
    if (enh.failedDecode) {
      rejected.push({ name: file?.name || 'tệp', reason: enh.error || 'Không đọc được định dạng ảnh này.' });
      continue;
    }

    const id = uid('m');
    const finalBlob = enh.blob || file;
    const finalName = enh.file?.name || file.name || 'image.jpg';
    const finalType = enh.type || check.mime || file.type || 'image/jpeg';
    const finalSize = enh.size || finalBlob.size || file.size || 0;
    const width = enh.width || 0;
    const height = enh.height || 0;
    const enhanced = Boolean(enh.enhanced);
    const convertedFrom = enh.convertedFrom || '';
    const originalType = check.mime || file.type || '';
    const qualityNote = enh.qualityNote || '';
    const originalWidth = enh.originalWidth || width;
    const originalHeight = enh.originalHeight || height;
    const originalSize = enh.originalSize || file.size || 0;

    if (enhanced) enhancedCount++;
    if (enh.converted) convertedCount++;

    const record = {
      id,
      name: finalName,
      type: finalType,
      size: finalSize,
      width,
      height,
      group: String(group || 'Chung').trim() || 'Chung',
      enhanced,
      convertedFrom,
      originalType,
      qualityNote,
      originalWidth,
      originalHeight,
      originalSize,
      lastModified: file.lastModified || Date.now(),
      blob: finalBlob,
    };

    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          tx.objectStore(MEDIA_STORE).put(record);
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    state.media.push(record);
    added.push(record);
  }

  state.media.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
  if (added.length) {
    const parts = [];
    if (convertedCount) parts.push(`Đã chuẩn hóa ${convertedCount} ảnh sang định dạng Fanpage.`);
    if (enhancedCount) parts.push(`Đã tối ưu chất lượng ${enhancedCount} ảnh.`);
    if (rejected.length) parts.push(`Bỏ qua ${rejected.length} tệp không hợp lệ.`);
    logActivity('media', `Đã tải lên ${added.length} ảnh`, parts.join(' '), 'ok');
  }
  emit('media');
  return { added, rejected, enhancedCount, convertedCount };
}

export async function enhanceExistingMedia(ids = [], { onProgress } = {}) {
  const targets = state.media.filter((m) => {
    if (ids.length && !ids.includes(m.id)) return false;
    const mime = String(m.type || '').toLowerCase();
    if (mime === 'image/gif') return false;
    return !m.enhanced || needsFanpageConversion(m.type, m.name);
  });
  if (!targets.length) return { updated: 0, converted: 0 };

  const db = await openMediaDB();
  let updated = 0;
  let converted = 0;

  for (let i = 0; i < targets.length; i++) {
    const item = targets[i];
    if (typeof onProgress === 'function') onProgress(i + 1, targets.length, item.name || 'ảnh');
    const file = getMediaFile(item.id);
    if (!file) continue;
    const enh = await enhanceImageFile(file, { enhance: true });
    if (enh.failedDecode || (!enh.enhanced && !enh.converted)) continue;

    item.blob = enh.blob;
    item.name = enh.file?.name || item.name;
    item.type = enh.type;
    item.size = enh.size;
    item.width = enh.width || item.width;
    item.height = enh.height || item.height;
    item.enhanced = Boolean(enh.enhanced || item.enhanced);
    item.convertedFrom = enh.convertedFrom || item.convertedFrom || '';
    item.qualityNote = enh.qualityNote || 'Đã tối ưu';
    item.originalWidth = item.originalWidth || enh.originalWidth || item.width;
    item.originalHeight = item.originalHeight || enh.originalHeight || item.height;
    item.originalSize = item.originalSize || enh.originalSize || item.size;

    if (enh.converted) converted++;

    if (mediaBlobUrlCache.has(item.id)) {
      URL.revokeObjectURL(mediaBlobUrlCache.get(item.id));
      mediaBlobUrlCache.delete(item.id);
    }

    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          tx.objectStore(MEDIA_STORE).put(item);
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    updated++;
  }

  if (updated) {
    const detail = converted ? `Trong đó ${converted} ảnh được chuẩn hóa định dạng Fanpage.` : '';
    logActivity('media', `Đã tối ưu & chuẩn hóa ${updated} ảnh có sẵn`, detail, 'ok');
    emit('media');
  }
  return { updated, converted };
}

export async function updateMediaMeta(id, patch) {
  const item = getMediaItem(id);
  if (!item) return false;
  if (typeof patch.name === 'string' && patch.name.trim()) item.name = patch.name.trim();
  if (typeof patch.group === 'string') item.group = patch.group.trim() || 'Chung';

  const db = await openMediaDB();
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        tx.objectStore(MEDIA_STORE).put(item);
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  emit('media');
  return true;
}

export async function deleteMediaItem(id) {
  const idx = state.media.findIndex((m) => m.id === id);
  if (idx === -1) return false;
  const [removed] = state.media.splice(idx, 1);
  if (mediaBlobUrlCache.has(id)) {
    URL.revokeObjectURL(mediaBlobUrlCache.get(id));
    mediaBlobUrlCache.delete(id);
  }
  // Detach from any posts referencing this media ID
  let touched = false;
  state.posts.forEach((p) => {
    if (p.fileIds.includes(id)) {
      p.fileIds = p.fileIds.filter((fid) => fid !== id);
      touched = true;
    }
  });
  if (touched) savePosts();

  const db = await openMediaDB();
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        tx.objectStore(MEDIA_STORE).delete(id);
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  logActivity('media', `Đã xóa ảnh "${removed.name}"`, '', 'info');
  emit('media');
  return true;
}

export async function deleteMediaItems(ids = []) {
  const idSet = new Set((ids || []).filter(Boolean));
  if (!idSet.size) return 0;

  const beforeLen = state.media.length;
  state.media = state.media.filter((m) => !idSet.has(m.id));
  const deletedCount = beforeLen - state.media.length;
  if (!deletedCount) return 0;

  for (const id of idSet) {
    if (mediaBlobUrlCache.has(id)) {
      URL.revokeObjectURL(mediaBlobUrlCache.get(id));
      mediaBlobUrlCache.delete(id);
    }
  }

  let touched = false;
  state.posts.forEach((p) => {
    const next = p.fileIds.filter((fid) => !idSet.has(fid));
    if (next.length !== p.fileIds.length) {
      p.fileIds = next;
      touched = true;
    }
  });
  if (touched) savePosts();

  state.mediaFilter.selectedIds = (state.mediaFilter.selectedIds || []).filter((id) => !idSet.has(id));
  state.flower.selectedMediaIds = (state.flower.selectedMediaIds || []).filter((id) => !idSet.has(id));

  const db = await openMediaDB();
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        const store = tx.objectStore(MEDIA_STORE);
        for (const id of idSet) {
          store.delete(id);
        }
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  logActivity('media', `Đã xóa ${deletedCount} ảnh`, '', 'info');
  emit('media');
  return deletedCount;
}

export async function clearAllLocalData() {
  state.posts = [];
  state.customDays = [];
  state.activity = [];
  state.media = [];
  state.flower.customDaysByCategory = {};
  for (const url of mediaBlobUrlCache.values()) URL.revokeObjectURL(url);
  mediaBlobUrlCache.clear();
  try {
    Object.values(STORAGE_KEYS).forEach((k) => {
      if (k !== STORAGE_KEYS.appId && k !== STORAGE_KEYS.cfgId) localStorage.removeItem(k);
    });
  } catch {}
  const db = await openMediaDB();
  if (db) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        tx.objectStore(MEDIA_STORE).clear();
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  emit('all');
}

export function exportBackupJson() {
  return JSON.stringify(
    {
      app: 'Autopost',
      version: 1,
      exportedAt: new Date().toISOString(),
      note: 'Tệp sao lưu không bao gồm Facebook Access Token hoặc API Key.',
      posts: state.posts.map(({ prevText, ...p }) => p),
      customDays: state.customDays,
      flowerCategories: state.flowerCategories,
      settings: {
        defaultHours: state.settings.defaultHours,
        consecutive: state.settings.consecutive,
        startDate: state.settings.startDate,
        gapDays: state.settings.gapDays,
        aiProvider: state.settings.aiProvider,
        density: state.settings.density,
        toastEnabled: state.settings.toastEnabled,
      },
      activity: state.activity.slice(0, 100),
    },
    null,
    2
  );
}

export function importBackupJson(rawJson) {
  const parsed = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.posts)) {
    throw new Error('Tệp sao lưu không đúng định dạng Autopost.');
  }
  const importedPosts = parsed.posts.map(normalizePost).filter(Boolean);
  state.posts = importedPosts;
  if (Array.isArray(parsed.customDays)) {
    state.customDays = parsed.customDays.filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date));
    saveDays();
  }
  if (Array.isArray(parsed.flowerCategories)) {
    state.flowerCategories = [...new Set(parsed.flowerCategories.map((x) => String(x || '').trim()).filter(Boolean))];
    saveFlowerCategories();
    state.flower.activeCategory = state.flowerCategories[0] || '';
  }
  if (parsed.settings && typeof parsed.settings === 'object') {
    state.settings = {
      ...state.settings,
      defaultHours: typeof parsed.settings.defaultHours === 'string' ? parsed.settings.defaultHours : state.settings.defaultHours,
      consecutive: Boolean(parsed.settings.consecutive),
      startDate: typeof parsed.settings.startDate === 'string' ? parsed.settings.startDate : state.settings.startDate,
      gapDays: Math.max(1, Number.parseInt(parsed.settings.gapDays, 10) || 1),
      aiProvider: ['gemini', 'openai', 'claude'].includes(parsed.settings.aiProvider) ? parsed.settings.aiProvider : state.settings.aiProvider,
      density: parsed.settings.density === 'compact' ? 'compact' : 'comfortable',
      toastEnabled: parsed.settings.toastEnabled !== false,
    };
    saveSettings();
  }
  if (Array.isArray(parsed.activity)) {
    state.activity = parsed.activity.slice(0, 200);
    saveActivity();
  }
  savePosts();
  logActivity('system', `Đã khôi phục sao lưu (${importedPosts.length} bài viết)`, 'Lưu ý: tệp ảnh gốc cần tải lại nếu chuyển thiết bị.', 'ok');
  emit('all');
  return importedPosts.length;
}

export function getSelectedPages() {
  return state.pages.filter((p) => p.selected);
}

export function computeStats() {
  const counts = {
    pagesConnected: state.pages.length,
    pagesSelected: state.pages.filter((p) => p.selected).length,
    totalPosts: state.posts.length,
    composerActive: 0,
    historyTotal: 0,
    drafts: 0,
    queued: 0,
    scheduledMeta: 0,
    published: 0,
    failed: 0,
    canceled: 0,
    mediaCount: state.media.length,
  };
  for (const p of state.posts) {
    const isPublished = p.status === 'published' || (p.done && p.now);
    const isScheduledMeta = p.status === 'scheduled_meta' || (p.done && !p.now);
    if (p.status === 'canceled') counts.canceled++;
    else if (p.status === 'failed') counts.failed++;
    else if (isPublished) counts.published++;
    else if (isScheduledMeta) counts.scheduledMeta++;
    else if (p.status === 'queued' || p.status === 'sending') counts.queued++;
    else counts.drafts++;

    if (p.status !== 'canceled' && !isPublished && !isScheduledMeta && !p.done) {
      counts.composerActive++;
    }
    if (isPublished || isScheduledMeta) {
      counts.historyTotal++;
    }
  }
  return counts;
}
