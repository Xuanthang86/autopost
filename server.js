import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  if (/^\/(server\.js|package\.json|bun\.lock|metadata\.json|\.env)/i.test(req.path)) {
    return res.status(404).end();
  }
  next();
});

app.use(express.static(__dirname, { dotfiles: 'ignore' }));

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err) {
  const msg = String(err?.message || 'Lỗi kết nối Google Gemini.');
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
    return {
      status: 403,
      message: 'Khóa Google Gemini chưa hợp lệ hoặc chưa được bật. Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
    return {
      status: 429,
      message: 'Google Gemini đang chạm giới hạn lượt dùng. Vui lòng thử lại sau ít phút hoặc kiểm tra hạn mức khóa API trong Settings > Secrets.',
    };
  }
  return { status: 502, message: msg };
}

app.get('/api/ai/status', (_req, res) => {
  res.json({
    providers: {
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      claude: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    },
  });
});

app.post('/api/ai/edit', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const provider = ['gemini', 'openai', 'claude'].includes(body.provider) ? body.provider : 'gemini';
    const mode = body.mode === 'single' ? 'single' : 'batch';
    const occasion = typeof body.occasion === 'string' ? body.occasion.trim().slice(0, 300) : '';
    const requirements = typeof body.requirements === 'string' ? body.requirements.trim().slice(0, 1000) : '';
    const rawVariants = Number.parseInt(body.variants, 10);
    const variants = Number.isFinite(rawVariants) ? Math.min(5, Math.max(1, rawVariants)) : 1;

    const validPosts = Array.isArray(body.posts)
      ? body.posts
          .slice(0, 30)
          .map((item, index) => ({
            idx: Number.isInteger(item?.idx) && item.idx > 0 ? item.idx : index + 1,
            text: typeof item?.text === 'string' ? item.text.trim().slice(0, 15000) : '',
          }))
          .filter((item) => item.text.length > 0)
      : [];

    let prompt = '';
    if (mode === 'single') {
      if (!validPosts.length) {
        return res.status(400).json({ error: 'Cần có nội dung bài viết trước khi biên tập bằng AI.' });
      }
      prompt =
        `Bạn là biên tập viên Fanpage. Hãy biên tập lại bài viết dưới đây sao cho thu hút, mạch lạc và tự nhiên hơn, ` +
        `phù hợp dịp: ${occasion || 'ngày thường, cuối tuần'}. ` +
        `Yêu cầu thêm: ${requirements || 'không có'}. ` +
        `Giữ đúng sự thật, giá, thông tin liên hệ; không bịa ưu đãi. Tiếng Việt tự nhiên, không viết hoa tùy tiện. ` +
        `Chỉ trả về đúng nội dung bài viết đã biên tập, không thêm tiêu đề mở đầu hay lời giải thích.\n\n${validPosts[0].text}`;
    } else if (validPosts.length > 0) {
      const src = validPosts.map((p) => `[${p.idx}]\n${p.text}`).join('\n---\n');
      prompt =
        `Bạn là biên tập viên Fanpage. Với mỗi bài gốc dưới đây, viết ${variants} bản mới, mỗi bản một góc nhìn, ` +
        `phù hợp các dịp: ${occasion || 'ngày thường, cuối tuần'}. ` +
        `Yêu cầu thêm: ${requirements || 'không có'}. ` +
        `Giữ đúng sự thật, giá, thông tin liên hệ; không bịa ưu đãi. Tiếng Việt tự nhiên, không viết hoa tùy tiện. ` +
        `Chỉ trả về các bài, mỗi bản bắt đầu bằng một dòng [số bài gốc], ngăn cách bằng dòng ---.\n\n${src}`;
    } else if (occasion || requirements) {
      prompt =
        `Bạn là biên tập viên Fanpage. Hãy viết ${variants} bài đăng mới, mỗi bài một góc nhìn khác nhau, ` +
        `phù hợp các dịp: ${occasion || 'ngày thường, cuối tuần'}. ` +
        `Yêu cầu thêm: ${requirements || 'không có'}. ` +
        `Tiếng Việt tự nhiên, thu hút, không viết hoa tùy tiện. ` +
        `Chỉ trả về các bài, mỗi bản bắt đầu bằng một dòng [1], ngăn cách bằng dòng ---.`;
    } else {
      return res.status(400).json({
        error: 'Hãy thêm ít nhất 1 bài gốc hoặc nhập dịp / yêu cầu biên tập trước khi kết nối AI.',
      });
    }

    let text = '';
    let cut = false;

    if (provider === 'gemini') {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Chưa cấu hình GEMINI_API_KEY trong Settings > Secrets của ứng dụng.',
        });
      }
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
        });
        text = (response.text || '').trim();
        cut = response.candidates?.[0]?.finishReason === 'MAX_TOKENS';
      } catch (err) {
        const mapped = formatGeminiError(err);
        return res.status(mapped.status).json({ error: mapped.message });
      }
    } else if (provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        return res.status(503).json({
          error: 'Chưa cấu hình OPENAI_API_KEY trong Settings > Secrets. Vui lòng chọn Google Gemini để biên tập ngay hoặc thêm khóa OpenAI vào máy chủ.',
        });
      }
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        return res.status(r.status >= 400 && r.status < 600 ? r.status : 502).json({
          error: j?.error?.message || 'Lỗi kết nối OpenAI (ChatGPT).',
        });
      }
      text = (j?.choices?.[0]?.message?.content || '').trim();
      cut = j?.choices?.[0]?.finish_reason === 'length';
    } else {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      if (!apiKey) {
        return res.status(503).json({
          error: 'Chưa cấu hình ANTHROPIC_API_KEY trong Settings > Secrets. Vui lòng chọn Google Gemini để biên tập ngay hoặc thêm khóa Claude vào máy chủ.',
        });
      }
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
          max_tokens: 8192,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        return res.status(r.status >= 400 && r.status < 600 ? r.status : 502).json({
          error: j?.error?.message || 'Lỗi kết nối Anthropic (Claude).',
        });
      }
      text = Array.isArray(j?.content)
        ? j.content.filter((c) => c?.type === 'text').map((c) => c.text || '').join('').trim()
        : '';
      cut = j?.stop_reason === 'max_tokens';
    }

    if (!text) {
      return res.status(502).json({ error: 'AI không trả về nội dung.' });
    }

    res.json({ text, cut, provider });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Có lỗi xảy ra khi kết nối AI.' });
  }
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
