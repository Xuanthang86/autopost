import express from 'express';
import { getAiProvidersStatus, getProviderModel } from '../config/env.js';
import { createRateLimiter } from '../middleware/security.js';
import { generateAiContent, validateAiPayload } from '../services/aiService.js';

const router = express.Router();
const aiEditLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });

router.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

router.get('/ai/status', (_req, res) => {
  const providers = getAiProvidersStatus();
  res.json({
    providers,
    models: {
      gemini: getProviderModel('gemini'),
      openai: getProviderModel('openai'),
      claude: getProviderModel('claude'),
    },
  });
});

router.post('/ai/edit', aiEditLimiter, async (req, res) => {
  const validated = validateAiPayload(req.body);
  if (validated.error) {
    return res.status(validated.status || 400).json({ error: validated.error });
  }

  try {
    const result = await generateAiContent(validated.data);
    if (result.error) {
      return res.status(result.status || 502).json({ error: result.error });
    }
    return res.json({
      text: result.text,
      cut: Boolean(result.cut),
      provider: result.provider,
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return res.status(504).json({
        error: 'Kết nối tới máy chủ AI quá thời gian chờ. Vui lòng thử lại.',
      });
    }
    return res.status(500).json({
      error: 'Có lỗi nội bộ khi kết nối dịch vụ AI. Vui lòng thử lại sau.',
    });
  }
});

export default router;
