import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitBulkPosts,
  extractPostIndexFromFilename,
  validateScheduleTime,
  validateImageFile,
  parseHours,
  parseAiBatchOutput,
  encodeStyled,
  toPlainText,
  toggleBullets,
} from '../../frontend/js/utils.js';
import { validateAiPayload, buildAiPrompt } from '../../backend/services/aiService.js';
import { redactSecrets } from '../../backend/config/env.js';
import { blockSensitiveFiles } from '../../backend/middleware/security.js';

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

test('validateImageFile rejects unsupported MIME types and oversized files', () => {
  assert.equal(validateImageFile({ type: 'image/jpeg', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ type: 'image/svg+xml', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ type: 'image/png', size: 15 * 1024 * 1024 }).valid, false);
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
