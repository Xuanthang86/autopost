import { getAllowedOrigins } from '../config/env.js';

/**
 * Applies defensive HTTP headers compatible with iframe preview environments.
 */
export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  next();
}

/**
 * Blocks direct HTTP access to server source, backend modules, tests, docs,
 * dotfiles, lockfiles, and manifest files via express.static.
 */
export function blockSensitiveFiles(req, res, next) {
  let decodedPath = req.path || '';
  try {
    decodedPath = decodeURIComponent(decodedPath);
  } catch {
    return res.status(400).end();
  }

  const normalized = decodedPath.replace(/\\/g, '/');
  if (normalized.includes('..') || normalized.includes('\0')) {
    return res.status(400).end();
  }

  const blockedPatterns = [
    /^\/(server\.js|package\.json|package-lock\.json|bun\.lock|bun\.lockb|yarn\.lock|pnpm-lock\.yaml|metadata\.json|wrangler\.jsonc|wrangler\.toml|README\.md|walkthrough\.md|_redirects|_headers|\.gitignore|\.env)/i,
    /^\/(backend|tests|node_modules)(\/|$)/i,
    /\/\.[^/]+/,
  ];

  if (blockedPatterns.some((re) => re.test(normalized))) {
    return res.status(404).end();
  }

  next();
}

/**
 * Same-origin and optional allowlist CORS guard for API routes.
 */
export function apiOriginGuard(req, res, next) {
  const origin = req.headers.origin;
  if (!origin) return next();

  const normalizedOrigin = String(origin).replace(/\/+$/, '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();

  let sameOrigin = false;
  if (host) {
    try {
      const originHost = new URL(normalizedOrigin).host;
      sameOrigin = originHost.toLowerCase() === host.toLowerCase();
    } catch {
      sameOrigin = false;
    }
  }

  const allowed = getAllowedOrigins();
  if (sameOrigin || allowed.includes(normalizedOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-File-Name');
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  }

  if (req.method === 'OPTIONS') return res.status(403).end();
  return res.status(403).json({ error: 'Yêu cầu từ nguồn không được phép.' });
}

/**
 * Simple sliding-window in-memory rate limiter for AI endpoints.
 */
export function createRateLimiter({ windowMs = 60_000, max = 20 } = {}) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (now - entry.start > windowMs) buckets.delete(key);
    }
  }, windowMs);
  if (typeof cleanup.unref === 'function') cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = forwarded || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();

    let entry = buckets.get(ip);
    if (!entry || now - entry.start > windowMs) {
      entry = { start: now, count: 0 };
      buckets.set(ip, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      const retrySec = Math.max(1, Math.ceil((entry.start + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: `Bạn đang gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${retrySec} giây.`,
      });
    }

    next();
  };
}
