import express from 'express';
import path from 'path';
import { loadLocalEnvFile, ROOT_DIR } from './backend/config/env.js';
import {
  apiOriginGuard,
  blockSensitiveFiles,
  securityHeaders,
} from './backend/middleware/security.js';
import aiRoutes from './backend/routes/aiRoutes.js';
import publishRoutes from './backend/routes/publishRoutes.js';

loadLocalEnvFile();

const app = express();
const PORT = Number.parseInt(process.env.PORT, 10) || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(express.json({ limit: '5mb' }));

// Reject malformed JSON payloads cleanly
app.use((err, _req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Dữ liệu gửi lên không đúng định dạng JSON.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Dung lượng dữ liệu gửi lên vượt quá giới hạn cho phép.' });
  }
  return next(err);
});

app.use('/api', apiOriginGuard, aiRoutes);
app.use('/api', apiOriginGuard, publishRoutes);

app.use(blockSensitiveFiles);
app.use(
  express.static(ROOT_DIR, {
    dotfiles: 'ignore',
    etag: true,
    maxAge: 0,
  })
);

const SPA_ROUTES = new Set([
  '/',
  '/overview',
  '/connect',
  '/pages',
  '/composer',
  '/flowers',
  '/ai',
  '/media',
  '/calendar',
  '/published',
  '/drafts',
  '/activity',
  '/settings',
  '/guide',
]);

// Unknown API routes return JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Không tìm thấy API được yêu cầu.' });
});

// SPA History API fallback: serve index.html for clean routes, trailing slashes, and unknown non-asset paths
app.get('*', (req, res) => {
  const cleanPath = (req.path || '/').replace(/\/+$/, '') || '/';
  const isKnownSpaRoute = SPA_ROUTES.has(cleanPath.toLowerCase());
  const looksLikeFile = /\.[a-z0-9]{1,10}$/i.test(cleanPath);

  if (!isKnownSpaRoute && looksLikeFile) {
    return res.status(404).end();
  }
  return res.sendFile(path.join(ROOT_DIR, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Autopost server running on http://0.0.0.0:${PORT}`);
});
