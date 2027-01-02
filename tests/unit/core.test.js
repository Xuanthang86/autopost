import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitBulkPosts,
  extractPostIndexFromFilename,
  validateScheduleTime,
  validateImageFile,
  inferImageMime,
  getImageFormatLabel,
  needsFanpageConversion,
  getFanpageOutputFormat,
  parseHours,
  parseAiBatchOutput,
  encodeStyled,
  toPlainText,
  toggleBullets,
} from '../../frontend/js/utils.js';
import { validateAiPayload, buildAiPrompt } from '../../backend/services/aiService.js';
import { redactSecrets } from '../../backend/config/env.js';
import { blockSensitiveFiles } from '../../backend/middleware/security.js';
import {
  validateCreateJobPayload,
  createPublishJob,
  authorizeJob,
  attachJobPostMedia,
  runPublishJob,
  serializeJob,
} from '../../backend/services/publishQueueService.js';

test('splitBulkPosts splits Vietnamese numbered posts cleanly', () => {
  const input = `Bài 1: Khuyến mãi cuối tuần\nNội dung 1\n\nBài 2: Ra mắt sản phẩm\nNội dung 2`;
  const result = splitBulkPosts(input);
  assert.equal(result.length, 2);
  assert.match(result[0], /Khuyến mãi cuối tuần/);
  assert.match(result[1], /Ra mắt sản phẩm/);
});

test('splitBulkPosts splits by horizontal divider ---', () => {
  const result = splitBulkPosts('Đoạn một\n---\nĐoạn hai\n---\nĐoạn ba');
  assert.deepEqual(result, ['Đoạn một', 'Đoạn hai', 'Đoạn ba']);
});

test('extractPostIndexFromFilename matches numbered image names', () => {
  assert.equal(extractPostIndexFromFilename('1_a.jpg'), 1);
  assert.equal(extractPostIndexFromFilename('bai02-hero.png'), 2);
  assert.equal(extractPostIndexFromFilename('12.webp'), 12);
  assert.equal(extractPostIndexFromFilename('khong-co-so-dau.jpg'), null);
});

test('validateScheduleTime enforces Meta 10-minute to 29-day window', () => {
  const base = new Date(2026, 0, 1, 8, 0, 0).getTime();
  assert.equal(validateScheduleTime('2026-01-01T08:05', base).valid, false);
  assert.equal(validateScheduleTime('2026-01-01T09:00', base).valid, true);
  assert.equal(validateScheduleTime('2026-02-15T09:00', base).valid, false);
  assert.equal(validateScheduleTime('invalid', base).valid, false);
});

test('validateImageFile accepts all supported image formats/extensions and rejects non-images or oversized files', () => {
  assert.equal(validateImageFile({ name: 'a.jpg', type: 'image/jpeg', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'b.jfif', type: '', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'c.webp', type: 'image/webp', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'd.heic', type: 'application/octet-stream', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'e.avif', type: 'image/avif', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'f.bmp', type: 'image/bmp', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'g.tiff', type: 'image/tiff', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'h.svg', type: 'image/svg+xml', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'i.png', type: 'image/png', size: 15 * 1024 * 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'bad.pdf', type: 'application/pdf', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ name: 'bad.exe', type: '', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ name: 'huge.png', type: 'image/png', size: 26 * 1024 * 1024 }).valid, false);
});

test('parseHours validates and sorts HH:mm strings', () => {
  assert.deepEqual(parseHours('19:30, 8:00, invalid, 08:00', true), ['08:00', '19:30']);
});

test('parseAiBatchOutput parses indexed and unindexed blocks', () => {
  const out = parseAiBatchOutput('```\n[1]\nBài viết mới 1\n---\n[2]\nBài viết mới 2\n```');
  assert.equal(out.length, 2);
  assert.equal(out[0].sourceIndex, 0);
  assert.equal(out[1].sourceIndex, 1);
});

test('Unicode formatting encodes and decodes back to plain text', () => {
  const styled = encodeStyled('Sale', 'bold');
  assert.notEqual(styled, 'Sale');
  assert.equal(toPlainText(styled), 'Sale');
  assert.equal(toggleBullets('Dong 1\nDong 2'), '• Dong 1\n• Dong 2');
  assert.equal(toggleBullets('• Dong 1\n• Dong 2'), 'Dong 1\nDong 2');
});

test('validateAiPayload rejects empty inputs and clamps variants', () => {
  const empty = validateAiPayload({ provider: 'gemini', mode: 'batch', posts: [] });
  assert.ok(empty.error);
  const ok = validateAiPayload({
    provider: 'gemini',
    mode: 'batch',
    action: 'shorten',
    variants: 99,
    posts: [{ idx: 1, text: 'Nội dung gốc' }],
  });
  assert.equal(ok.data.variants, 5);
  assert.equal(ok.data.action, 'shorten');
  const prompt = buildAiPrompt(ok.data);
  assert.match(prompt, /rút gọn/i);
});

test('redactSecrets scrubs Gemini, OpenAI, and Facebook tokens', () => {
  const dirty = 'err AIzaSyD1234567890123456789012345 sk-abcdefghij1234567890 EAA1234567890123456789012345';
  const clean = redactSecrets(dirty);
  assert.doesNotMatch(clean, /AIzaSyD/);
  assert.doesNotMatch(clean, /sk-abcdef/);
  assert.doesNotMatch(clean, /EAA12345/);
});

test('blockSensitiveFiles blocks backend, tests, env, and traversal paths', () => {
  const check = (path) => {
    let status = 200;
    let passed = false;
    blockSensitiveFiles(
      { path },
      { status: (code) => ({ end: () => { status = code; } }) },
      () => { passed = true; }
    );
    return { status, passed };
  };
  assert.equal(check('/server.js').status, 404);
  assert.equal(check('/backend/config/env.js').status, 404);
  assert.equal(check('/tests/unit/core.test.js').status, 404);
  assert.equal(check('/.env').status, 404);
  assert.equal(check('/package.json').status, 404);
  assert.equal(check('/README.md').status, 404);
  assert.equal(check('/..%2Fserver.js').status, 400);
  assert.equal(check('/index.html').passed, true);
  assert.equal(check('/frontend/js/app.js').passed, true);
});

import {
  distributeMediaToPosts,
  parseStructuredPosts,
  computeGoldenSchedule,
} from '../../frontend/js/utils.js';

test('distributeMediaToPosts distributes 3-4 distinct images per post from 50-image pool and supports poolLimit', () => {
  const mediaIds = Array.from({ length: 50 }, (_, i) => `img_${i + 1}`);
  const full = distributeMediaToPosts({
    mediaIds,
    postCount: 20,
    minPerPost: 3,
    maxPerPost: 4,
    poolLimit: 0,
    cycle: true,
    shuffle: true,
    rng: (() => {
      let seed = 42;
      return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
    })(),
  });
  assert.equal(full.assignments.length, 20);
  assert.equal(full.poolUsedCount, 50);
  assert.equal(full.exhaustedPosts, 0);
  for (const list of full.assignments) {
    assert.ok(list.length >= 3 && list.length <= 4);
    assert.equal(new Set(list).size, list.length);
  }
  assert.equal(full.uniqueUsedCount, 50);

  const limited = distributeMediaToPosts({
    mediaIds,
    postCount: 20,
    minPerPost: 3,
    maxPerPost: 4,
    poolLimit: 20,
    cycle: true,
    shuffle: false,
  });
  assert.equal(limited.poolUsedCount, 20);
  assert.ok(limited.uniqueUsedCount <= 20);

  const noCycle = distributeMediaToPosts({
    mediaIds: mediaIds.slice(0, 10),
    postCount: 5,
    minPerPost: 3,
    maxPerPost: 3,
    cycle: false,
    shuffle: false,
  });
  assert.equal(noCycle.assignments[0].length, 3);
  assert.equal(noCycle.assignments[1].length, 3);
  assert.equal(noCycle.assignments[2].length, 3);
  assert.equal(noCycle.assignments[3].length, 1);
  assert.equal(noCycle.assignments[4].length, 0);
  assert.ok(noCycle.exhaustedPosts > 0);
});

test('parseStructuredPosts skips preamble and splits 60 T Flora posts cleanly', () => {
  const blocks = Array.from({ length: 60 }, (_, idx) => {
    const n = String(idx + 1).padStart(2, '0');
    const day = String(Math.floor(idx / 2) + 1).padStart(2, '0');
    const slotLabel = idx % 2 === 0 ? 'Bài sáng' : 'Bài tối';
    return [
      `BÀI ${n} | NGÀY ${day}/01/2027 | ${slotLabel}`,
      '',
      `MỞ ĐẦU NĂM MỚI BẰNG MỘT BÓ HOA TƯƠI #${n}`,
      '',
      'Sản phẩm: Hoa tươi tổng hợp | Đối tượng/dịp: Chúc mừng năm mới, tặng người thân và bạn bè',
      '',
      `Nội dung bài ${n} dành cho khách hàng T Flora.`,
      '',
      '#TFlora #HoaTuoi #QuaTangYNgia #Danang',
      '',
      'Độ dài nội dung: 396 từ, không tính hashtag.',
    ].join('\n');
  });

  const doc = [
    '60 BÀI ĐĂNG FANPAGE T FLORA',
    'Lịch nội dung 30 ngày | 01/01/2027 - 30/01/2027',
    'Mỗi ngày gồm 02 bài. Nội dung được phân loại theo sản phẩm: hoa tươi, giỏ quà trái cây.',
    '',
    ...blocks,
  ].join('\n\n');

  const parsed = parseStructuredPosts(doc, { stripInternalMeta: true });
  assert.equal(parsed.length, 60);
  assert.equal(parsed[0].index, 1);
  assert.equal(parsed[0].date, '2027-01-01');
  assert.equal(parsed[0].slot, 'morning');
  assert.equal(parsed[0].productHint, 'Hoa tươi tổng hợp');
  assert.doesNotMatch(parsed[0].text, /60 BÀI ĐĂNG FANPAGE/);
  assert.doesNotMatch(parsed[0].text, /Sản phẩm:/);
  assert.doesNotMatch(parsed[0].text, /Độ dài nội dung:/);
  assert.match(parsed[0].text, /#TFlora #HoaTuoi/);
  assert.equal(parsed[1].date, '2027-01-01');
  assert.equal(parsed[1].slot, 'evening');
  assert.equal(parsed[59].date, '2027-01-30');
  assert.equal(parsed[59].slot, 'evening');

  // Multi-line header variant ("BÀI 01" on its own line, "NGÀY ..." on next line)
  const multiLine = parseStructuredPosts(
    'BÀI 01\nNGÀY 05/01/2027 | Bài sáng\nTiêu đề hoa\nNội dung\n\nBÀI 02\nNGÀY 05/01/2027 | Bài tối\nTiêu đề 2\nNội dung 2'
  );
  assert.equal(multiLine.length, 2);
  assert.equal(multiLine[0].date, '2027-01-05');
  assert.equal(multiLine[0].slot, 'morning');
  assert.equal(multiLine[1].slot, 'evening');
});

test('computeGoldenSchedule handles 1/day, 2/day, and respectFileDates', () => {
  const posts = [
    { sourceDate: '2027-01-01', sourceSlot: 'morning' },
    { sourceDate: '2027-01-01', sourceSlot: 'evening' },
    { sourceDate: '2027-01-02', sourceSlot: 'morning' },
    { sourceDate: '2027-01-02', sourceSlot: 'evening' },
  ];
  const minMs = new Date(2026, 11, 1, 0, 0, 0).getTime();

  const onePerDay = computeGoldenSchedule({
    posts,
    startDate: '2027-01-10',
    postsPerDay: 1,
    respectFileDates: false,
    minMs,
  });
  assert.equal(onePerDay.length, 4);
  assert.equal(onePerDay[0].date, '2027-01-10');
  assert.equal(onePerDay[1].date, '2027-01-11');
  assert.equal(onePerDay[2].date, '2027-01-12');
  assert.equal(onePerDay[3].date, '2027-01-13');

  const twoPerDay = computeGoldenSchedule({
    posts,
    startDate: '2027-01-10',
    postsPerDay: 2,
    respectFileDates: false,
    minMs,
  });
  assert.equal(twoPerDay[0].date, '2027-01-10');
  assert.equal(twoPerDay[1].date, '2027-01-10');
  assert.notEqual(twoPerDay[0].hour, twoPerDay[1].hour);
  assert.equal(twoPerDay[2].date, '2027-01-11');
  assert.equal(twoPerDay[3].date, '2027-01-11');

  const fromFile = computeGoldenSchedule({
    posts,
    startDate: '2027-01-10',
    postsPerDay: 2,
    respectFileDates: true,
    minMs,
  });
  assert.equal(fromFile[0].date, '2027-01-01');
  assert.equal(fromFile[0].usedFileDate, true);
  assert.equal(fromFile[1].date, '2027-01-01');
  assert.equal(fromFile[2].date, '2027-01-02');
  assert.ok(fromFile[0].hour < '12:00');
  assert.ok(fromFile[1].hour >= '19:00');
});

import {
  collectOccupiedSlots,
  findScheduleConflicts,
  addDaysISO,
} from '../../frontend/js/utils.js';

test('computeGoldenSchedule schedules 60 posts across 30 consecutive days (2/day) without duplicates', () => {
  const posts = Array.from({ length: 60 }, (_, i) => ({ id: `p_${i}` }));
  const minMs = new Date(2026, 11, 1, 0, 0, 0).getTime();
  const plan = computeGoldenSchedule({
    posts,
    startDate: '2027-01-01',
    postsPerDay: 2,
    maxDays: 30,
    avoidConflicts: true,
    minMs,
  });

  assert.equal(plan.length, 60);
  const times = plan.map((x) => x.time);
  assert.ok(times.every(Boolean));
  assert.equal(new Set(times).size, 60);
  assert.equal(plan[0].date, '2027-01-01');
  assert.equal(plan[1].date, '2027-01-01');
  assert.equal(plan[58].date, '2027-01-30');
  assert.equal(plan[59].date, '2027-01-30');
  assert.equal(addDaysISO('2027-01-01', 29), '2027-01-30');
});

test('collectOccupiedSlots and findScheduleConflicts detect duplicates and avoidConflicts skips them', () => {
  const existing = [
    { id: 'a', time: '2027-01-10T08:00', category: 'Hoa bó', status: 'queued' },
    { id: 'b', time: '2027-01-10T08:00', category: 'Hoa giỏ', status: 'draft' },
    { id: 'c', time: '2027-01-10T19:30', category: 'Hoa cưới', status: 'queued' },
    { id: 'd', time: '2027-01-10T08:00', category: 'Hoa bó', status: 'canceled' },
  ];

  const conflicts = findScheduleConflicts(existing);
  assert.equal(conflicts.totalOccupiedSlots, 2);
  assert.equal(conflicts.duplicateSlots.length, 1);
  assert.equal(conflicts.duplicateSlots[0].slot, '2027-01-10T08:00');
  assert.equal(conflicts.duplicateSlots[0].posts.length, 2);
  assert.ok(conflicts.conflictingPostIds.has('a'));
  assert.ok(conflicts.conflictingPostIds.has('b'));
  assert.ok(!conflicts.conflictingPostIds.has('d'));

  const occupied = collectOccupiedSlots(existing);
  const minMs = new Date(2026, 11, 1, 0, 0, 0).getTime();
  const plan = computeGoldenSchedule({
    posts: [{ id: 'new_1' }, { id: 'new_2' }],
    startDate: '2027-01-10',
    postsPerDay: 2,
    occupiedSlots: occupied,
    avoidConflicts: true,
    minMs,
  });
  assert.notEqual(plan[0].time, '2027-01-10T08:00');
  assert.notEqual(plan[0].time, '2027-01-10T19:30');
  assert.notEqual(plan[1].time, '2027-01-10T08:00');
  assert.notEqual(plan[1].time, '2027-01-10T19:30');
  assert.notEqual(plan[0].time, plan[1].time);
  assert.equal(plan[0].skippedConflict, true);

  // Custom discrete multi-date slots for 1 flower category
  const customPlan = computeGoldenSchedule({
    posts: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }],
    customSlots: [
      { date: '2027-01-10', hours: '08:00, 19:30, 21:00' },
      { date: '2027-01-12', hours: '09:00, 20:00' },
    ],
    occupiedSlots: occupied,
    avoidConflicts: true,
    minMs,
  });
  assert.deepEqual(
    customPlan.map((x) => x.time),
    ['2027-01-10T21:00', '2027-01-12T09:00', '2027-01-12T20:00']
  );
});

import { computeImageEnhancePlan } from '../../frontend/js/services/imageEnhancer.js';
import { getPostStatusMeta } from '../../frontend/js/utils.js';

test('computeImageEnhancePlan upscales small photos, caps huge photos, adjusts dark/flat exposure, and skips GIF', () => {
  const gifPlan = computeImageEnhancePlan({ width: 500, height: 500, type: 'image/gif' });
  assert.equal(gifPlan.skip, true);

  const smallDark = computeImageEnhancePlan({ width: 600, height: 450, type: 'image/jpeg', avgLuma: 80, contrastSpread: 55 });
  assert.equal(smallDark.skip, false);
  assert.equal(smallDark.targetWidth, 1200);
  assert.equal(smallDark.targetHeight, 900);
  assert.ok(smallDark.brightness > 1.05);
  assert.ok(smallDark.contrast > 1.1);
  assert.ok(smallDark.sharpen > 0.25);

  const huge = computeImageEnhancePlan({ width: 4000, height: 3000, type: 'image/png', avgLuma: 130, contrastSpread: 110 });
  assert.equal(huge.targetWidth, 2048);
  assert.equal(huge.targetHeight, 1536);
  assert.equal(huge.resized, true);
});

test('getPostStatusMeta clearly identifies over-29-day Meta scheduling limit and too-soon times', () => {
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

  const far = new Date(Date.now() + 31 * 86400 * 1000);
  const farMeta = getPostStatusMeta({ time: fmt(far), status: 'queued', now: false });
  assert.equal(farMeta.code, 'over_29_days');
  assert.match(farMeta.label, /29 ngày/);

  const past = new Date(Date.now() - 3600 * 1000);
  const pastMeta = getPostStatusMeta({ time: fmt(past), status: 'queued', now: false });
  assert.equal(pastMeta.code, 'too_soon');
  assert.match(pastMeta.label, /đã qua|quá gần/);
});

import {
  DEFAULT_FLOWER_CATEGORIES,
  classifyPostCategories,
  distributeMultiCategoryMediaToPosts,
  getPostCategories,
  formatPostCategories,
} from '../../frontend/js/utils.js';

test('DEFAULT_FLOWER_CATEGORIES matches exact unified 8 categories and order', () => {
  assert.deepEqual(DEFAULT_FLOWER_CATEGORIES, [
    'Hoa cưới & tình yêu',
    'Hoa sinh nhật',
    'Hoa khai trương',
    'Hoa tốt nghiệp',
    'Hoa Tulip',
    'Hoa Lan',
    'Giỏ quà trái cây',
    'Hoa viếng',
  ]);
});

test('getPostStatusMeta distinguishes scheduled_meta from published when done is true', () => {
  const sched = getPostStatusMeta({ done: true, now: false, status: 'scheduled_meta', time: '2026-12-15T11:30' });
  assert.equal(sched.key, 'scheduled_meta');
  assert.equal(sched.label, 'Đã lên lịch trên Facebook');

  const pub = getPostStatusMeta({ done: true, now: true, status: 'published' });
  assert.equal(pub.key, 'published');
  assert.equal(pub.label, 'Đã đăng thành công');
});

test('classifyPostCategories maps posts into the unified 8 categories including multi-category combos', () => {
  const fruitOnly = classifyPostCategories({
    text: 'Giỏ quà trái cây nhập khẩu tươi ngon cho ngày sum họp.',
    productHint: 'Giỏ quà trái cây',
  });
  assert.deepEqual(fruitOnly, ['Giỏ quà trái cây']);

  const combo = classifyPostCategories({
    text: 'Combo hoa tươi rực rỡ kết hợp giỏ quà trái cây sang trọng gửi tặng đối tác.',
    productHint: 'Hoa tươi và giỏ quà trái cây',
  });
  assert.ok(combo.includes('Giỏ quà trái cây'));
  assert.ok(combo.length >= 2);

  const birthdayFruit = classifyPostCategories({
    text: 'Chúc mừng sinh nhật ngọt ngào với bó hoa sinh nhật và giỏ trái cây tươi.',
    productHint: 'Hoa sinh nhật & giỏ trái cây',
  });
  assert.ok(birthdayFruit.includes('Hoa sinh nhật'));
  assert.ok(birthdayFruit.includes('Giỏ quà trái cây'));

  assert.deepEqual(
    classifyPostCategories({ text: 'Bó hoa cưới cầm tay cô dâu lãng mạn cho lễ cưới.' }),
    ['Hoa cưới & tình yêu']
  );
  assert.deepEqual(
    classifyPostCategories({ text: 'Kệ hoa khai trương hồng phát rực rỡ mừng khai trương cửa hàng mới.' }),
    ['Hoa khai trương']
  );
  assert.deepEqual(
    classifyPostCategories({ text: 'Hoa tốt nghiệp tươi rực rỡ mừng lễ tốt nghiệp cử nhân.' }),
    ['Hoa tốt nghiệp']
  );
  assert.deepEqual(
    classifyPostCategories({ text: 'Bó hoa Tulip nhập khẩu thanh lịch và tinh tế.' }),
    ['Hoa Tulip']
  );
  assert.deepEqual(
    classifyPostCategories({ text: 'Chậu lan hồ điệp sang trọng tặng sếp.' }),
    ['Hoa Lan']
  );
  assert.deepEqual(
    classifyPostCategories({ text: 'Vòng hoa viếng trang trọng thành kính phân ưu.' }),
    ['Hoa viếng']
  );

  const customCat = classifyPostCategories({
    text: 'Bó hoa hồng sáp thơm lâu giữ trọn kỷ niệm.',
    availableCategories: [...DEFAULT_FLOWER_CATEGORIES, 'Hoa hồng sáp'],
  });
  assert.ok(customCat.includes('Hoa hồng sáp'));

  assert.deepEqual(
    getPostCategories({ category: 'Hoa sinh nhật', categories: ['Hoa sinh nhật', 'Giỏ quà trái cây', 'Hoa sinh nhật'] }),
    ['Hoa sinh nhật', 'Giỏ quà trái cây']
  );
  assert.equal(formatPostCategories({ categories: ['Hoa sinh nhật', 'Giỏ quà trái cây'] }), 'Hoa sinh nhật + Giỏ quà trái cây');
});

test('distributeMultiCategoryMediaToPosts balances photos across all assigned categories without duplicates', () => {
  const mediaByCategory = {
    'Hoa sinh nhật': ['h1', 'h2', 'h3', 'h4'],
    'Giỏ quà trái cây': ['f1', 'f2', 'f3', 'f4'],
    'Hoa khai trương': ['k1', 'k2', 'k3'],
  };
  const posts = [
    { categories: ['Hoa sinh nhật', 'Giỏ quà trái cây'] },
    { categories: ['Hoa khai trương'] },
    { categories: ['Hoa sinh nhật', 'Giỏ quà trái cây'] },
  ];
  const res = distributeMultiCategoryMediaToPosts({
    posts,
    mediaByCategory,
    minPerPost: 4,
    maxPerPost: 4,
    cycle: true,
    shuffle: false,
  });

  assert.equal(res.multiCategoryPosts, 2);
  assert.equal(res.exhaustedPosts, 0);

  // First multi-category post should get 2 flower + 2 fruit photos
  const p0 = res.assignments[0];
  assert.equal(p0.length, 4);
  assert.equal(new Set(p0).size, 4);
  assert.equal(p0.filter((id) => id.startsWith('h')).length, 2);
  assert.equal(p0.filter((id) => id.startsWith('f')).length, 2);

  // Second post should only get Hoa khai trương photos
  const p1 = res.assignments[1];
  assert.ok(p1.length >= 3);
  assert.ok(p1.every((id) => id.startsWith('k')));

  // Third multi-category post gets the remaining 2 flower + 2 fruit photos
  const p2 = res.assignments[2];
  assert.equal(p2.length, 4);
  assert.equal(p2.filter((id) => id.startsWith('h')).length, 2);
  assert.equal(p2.filter((id) => id.startsWith('f')).length, 2);
});

import { getRelatedPhotoCategories } from '../../frontend/js/utils.js';

test('Hoa cưới & tình yêu and Hoa sinh nhật share photo pools when enabled', () => {
  assert.deepEqual(getRelatedPhotoCategories('Hoa cưới & tình yêu'), ['Hoa sinh nhật']);
  assert.deepEqual(getRelatedPhotoCategories('Hoa sinh nhật'), ['Hoa cưới & tình yêu']);
  assert.deepEqual(getRelatedPhotoCategories('Hoa khai trương'), []);

  const mediaByCategory = {
    'Hoa cưới & tình yêu': ['w1', 'w2'],
    'Hoa sinh nhật': ['b1', 'b2'],
    'Giỏ quà trái cây': ['f1', 'f2'],
    'Hoa viếng': ['v1', 'v2'],
  };

  // Single-category Hoa sinh nhật draws from BOTH Hoa sinh nhật & Hoa cưới & tình yêu (4 total)
  const sharedRes = distributeMultiCategoryMediaToPosts({
    posts: [{ categories: ['Hoa sinh nhật'] }],
    mediaByCategory,
    minPerPost: 4,
    maxPerPost: 4,
    cycle: false,
    shuffle: false,
    useSharedCategoryPools: true,
  });
  assert.equal(sharedRes.assignments[0].length, 4);
  assert.ok(sharedRes.assignments[0].includes('w1'));
  assert.ok(sharedRes.assignments[0].includes('b1'));
  assert.ok(!sharedRes.assignments[0].includes('v1'));

  // When disabled, it only draws from Hoa sinh nhật (2 total)
  const isolatedRes = distributeMultiCategoryMediaToPosts({
    posts: [{ categories: ['Hoa sinh nhật'] }],
    mediaByCategory,
    minPerPost: 4,
    maxPerPost: 4,
    cycle: false,
    shuffle: false,
    useSharedCategoryPools: false,
  });
  assert.deepEqual(isolatedRes.assignments[0], ['b1', 'b2']);

  // Combined multi-category post ['Hoa cưới & tình yêu', 'Giỏ quà trái cây'] balances shared flower pool + fruit
  const comboRes = distributeMultiCategoryMediaToPosts({
    posts: [{ categories: ['Hoa cưới & tình yêu', 'Giỏ quà trái cây'] }],
    mediaByCategory,
    minPerPost: 4,
    maxPerPost: 4,
    cycle: false,
    shuffle: false,
    useSharedCategoryPools: true,
  });
  assert.equal(comboRes.assignments[0].length, 4);
  assert.equal(comboRes.assignments[0].filter((id) => id.startsWith('f')).length, 2);
  assert.equal(comboRes.assignments[0].filter((id) => id.startsWith('w') || id.startsWith('b')).length, 2);

  // If post lists BOTH sibling categories, it treats them as ONE merged pool (no double-draw bias)
  const bothSiblings = distributeMultiCategoryMediaToPosts({
    posts: [{ categories: ['Hoa cưới & tình yêu', 'Hoa sinh nhật'] }],
    mediaByCategory: {
      'Hoa cưới & tình yêu': ['w1', 'w2'],
      'Hoa sinh nhật': ['b1'],
    },
    minPerPost: 3,
    maxPerPost: 3,
    cycle: false,
    shuffle: false,
    useSharedCategoryPools: true,
  });
  assert.equal(bothSiblings.missingCategoryPosts, 0);
  assert.equal(bothSiblings.assignments[0].length, 3);
  assert.equal(new Set(bothSiblings.assignments[0]).size, 3);
});

test('inferImageMime, needsFanpageConversion, and getFanpageOutputFormat normalize extensions for Facebook Fanpage', () => {
  assert.equal(inferImageMime({ name: 'photo.jfif', type: '' }), 'image/jpeg');
  assert.equal(inferImageMime({ name: 'IMG_1001.HEIC', type: 'application/octet-stream' }), 'image/heic');
  assert.equal(inferImageMime({ name: 'flower.tif', type: '' }), 'image/tiff');
  assert.equal(inferImageMime({ name: 'pic.webp', type: 'image/webp' }), 'image/webp');
  assert.equal(getImageFormatLabel('image/jpeg', 'a.jfif'), 'JFIF');
  assert.equal(getImageFormatLabel('image/heic', 'a.heic'), 'HEIC');

  assert.equal(needsFanpageConversion('image/jpeg', 'a.jpg'), false);
  assert.equal(needsFanpageConversion('image/png', 'a.png'), false);
  assert.equal(needsFanpageConversion('image/gif', 'a.gif'), false);
  assert.equal(needsFanpageConversion('image/jpeg', 'a.jfif'), true);
  assert.equal(needsFanpageConversion('image/webp', 'a.webp'), true);
  assert.equal(needsFanpageConversion('image/avif', 'a.avif'), true);
  assert.equal(needsFanpageConversion('image/bmp', 'a.bmp'), true);
  assert.equal(needsFanpageConversion('image/heic', 'a.heic'), true);
  assert.equal(needsFanpageConversion('image/svg+xml', 'a.svg'), true);

  assert.deepEqual(getFanpageOutputFormat({ inputMime: 'image/webp', hasAlpha: false }), { type: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(getFanpageOutputFormat({ inputMime: 'image/webp', hasAlpha: true }), { type: 'image/png', ext: 'png' });
  assert.deepEqual(getFanpageOutputFormat({ inputMime: 'image/heic', hasAlpha: false }), { type: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(getFanpageOutputFormat({ inputMime: 'image/svg+xml', hasAlpha: true }), { type: 'image/png', ext: 'png' });
  assert.deepEqual(getFanpageOutputFormat({ inputMime: 'image/gif', hasAlpha: true }), { type: 'image/gif', ext: 'gif' });
});

test('blockSensitiveFiles blocks _redirects, _headers, wrangler.jsonc, and .assetsignore', () => {
  const check = (path) => {
    let status = 200;
    let passed = false;
    blockSensitiveFiles(
      { path },
      { status(code) { status = code; return { end() {} }; } },
      () => { passed = true; }
    );
    return { status, passed };
  };
  assert.equal(check('/_redirects').status, 404);
  assert.equal(check('/_headers').status, 404);
  assert.equal(check('/wrangler.jsonc').status, 404);
  assert.equal(check('/.assetsignore').status, 404);
  assert.equal(check('/composer').passed, true);
});

test('publishQueueService validates payloads, enforces jobToken auth, runs jobs, and wipes tokens', async () => {
  const futureUnix = Math.floor(Date.now() / 1000) + 3600;
  const badPage = validateCreateJobPayload({
    pages: [{ id: 'abc/../../me', name: 'Bad', access_token: 'EAA12345678901234567890' }],
    posts: [{ id: 'p_1', text: 'Hello', now: true, expectedFiles: 0 }],
  });
  assert.ok(badPage.error);

  const valid = validateCreateJobPayload({
    pages: [{ id: '12345678901', name: 'T Flora', access_token: 'EAA12345678901234567890_SECRET' }],
    posts: [
      { id: 'p_now', text: 'Bài đăng ngay', now: true, expectedFiles: 1 },
      { id: 'p_sched', text: 'Bài hẹn giờ', now: false, time: '2027-01-05T08:00', scheduledUnix: futureUnix, expectedFiles: 0 },
    ],
  });
  assert.ok(valid.data);

  const { jobId, jobToken, snapshot } = createPublishJob(valid.data);
  assert.equal(snapshot.totalOps, 2);
  assert.equal(JSON.stringify(snapshot).includes('EAA12345678901234567890_SECRET'), false);

  // Wrong token denied, right token allowed
  assert.equal(authorizeJob(jobId, 'Bearer wrong-token').status, 403);
  const auth = authorizeJob(jobId, `Bearer ${jobToken}`);
  assert.ok(auth.job);

  // Attach image buffer to first post
  const mediaRes = attachJobPostMedia(auth.job, 'p_now', Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg', 'hoa.jpg');
  assert.equal(mediaRes.ok, true);

  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, method: init.method });
    return {
      ok: true,
      json: async () => ({ id: url.endsWith('/photos') ? 'photo_99' : 'post_88' }),
    };
  };

  const doneSnap = await runPublishJob(auth.job, { fetchImpl: fakeFetch });
  assert.equal(doneSnap.status, 'completed');
  assert.equal(doneSnap.okOps, 2);
  assert.equal(doneSnap.posts[0].status, 'published');
  assert.equal(doneSnap.posts[1].status, 'scheduled_meta');
  assert.equal(calls.some((c) => c.url.includes('/12345678901/photos')), true);
  assert.equal(calls.filter((c) => c.url.includes('/12345678901/feed')).length, 2);

  // Verify access tokens and uploaded file buffers are wiped from RAM after completion
  assert.equal(auth.job.pages[0].access_token, '');
  assert.equal(auth.job.posts[0].files.length, 0);
  assert.equal(JSON.stringify(serializeJob(auth.job)).includes('SECRET'), false);
});


