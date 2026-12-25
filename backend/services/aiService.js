import { GoogleGenAI } from '@google/genai';
import { getProviderKey, getProviderModel, redactSecrets } from '../config/env.js';

export const ALLOWED_PROVIDERS = ['gemini', 'openai', 'claude'];
export const ALLOWED_ACTIONS = ['edit', 'rewrite', 'shorten', 'expand', 'tone', 'create'];
export const ALLOWED_TONES = [
  'Tự nhiên, thân thiện',
  'Chuyên nghiệp, tin cậy',
  'Ngắn gọn, súc tích',
  'Bán hàng nhẹ nhàng',
  'Truyền cảm hứng',
  'Hài hước, gần gũi',
];

function getGeminiClient() {
  const apiKey = getProviderKey('gemini');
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
  const raw = redactSecrets(err?.message || 'Lỗi kết nối Google Gemini.');
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return {
      status: 403,
      message: 'Khóa Google Gemini chưa hợp lệ hoặc chưa được bật. Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Google Gemini đang chạm giới hạn lượt dùng. Vui lòng thử lại sau ít phút hoặc kiểm tra hạn mức khóa API.',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: 'Không tìm thấy mô hình Google Gemini được cấu hình. Vui lòng kiểm tra GEMINI_MODEL.',
    };
  }
  return { status: 502, message: 'Không thể kết nối Google Gemini lúc này. Vui lòng thử lại sau.' };
}

function formatOpenAiError(status, rawMsg) {
  const msg = redactSecrets(rawMsg || '').trim();
  if (status === 401 || /invalid_api_key|Incorrect API key/i.test(msg)) {
    return 'Khóa OPENAI_API_KEY không hợp lệ hoặc đã hết hiệu lực. Vui lòng kiểm tra lại trong Settings > Secrets.';
  }
  if (status === 429 || /insufficient_quota|rate_limit/i.test(msg)) {
    return 'Tài khoản OpenAI đã hết hạn mức (quota) hoặc vượt giới hạn lượt gọi.';
  }
  if (status === 404 || /model_not_found/i.test(msg)) {
    return 'Không tìm thấy mô hình OpenAI được cấu hình. Vui lòng kiểm tra OPENAI_MODEL.';
  }
  return 'Lỗi kết nối OpenAI (ChatGPT). Vui lòng thử lại sau.';
}

function formatClaudeError(status, rawMsg) {
  const msg = redactSecrets(rawMsg || '').trim();
  if (status === 401 || /authentication_error|invalid x-api-key/i.test(msg)) {
    return 'Khóa ANTHROPIC_API_KEY không hợp lệ. Vui lòng kiểm tra lại trong Settings > Secrets.';
  }
  if (status === 429 || /rate_limit|credit balance/i.test(msg)) {
    return 'Tài khoản Anthropic (Claude) hết hạn mức hoặc vượt giới hạn lượt gọi.';
  }
  return 'Lỗi kết nối Anthropic (Claude). Vui lòng thử lại sau.';
}

function extractOpenAiText(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

const ACTION_INSTRUCTIONS = {
  edit: 'Hãy biên tập lại nội dung sao cho thu hút, mạch lạc và tự nhiên hơn.',
  rewrite: 'Hãy viết lại bài viết theo góc nhìn và cách diễn đạt mới hoàn toàn nhưng giữ nguyên thông điệp cốt lõi.',
  shorten: 'Hãy rút gọn bài viết ngắn gọn, súc tích, dễ đọc lướt trên Facebook nhưng vẫn giữ đủ ý chính, giá và liên hệ.',
  expand: 'Hãy mở rộng bài viết chi tiết, giàu cảm xúc và thuyết phục hơn mà không thêm thông tin sai sự thật.',
  tone: 'Hãy chuyển đổi giọng văn của bài viết theo đúng phong cách yêu cầu.',
  create: 'Hãy sáng tạo bài đăng Fanpage mới, mở đầu cuốn hút và kết thúc bằng lời kêu gọi tự nhiên.',
};

const SYSTEM_INSTRUCTION =
  'Bạn là biên tập viên Fanpage tiếng Việt chuyên nghiệp. ' +
  'Luôn viết tiếng Việt tự nhiên, không viết hoa tùy tiện. ' +
  'BẮT BUỘC giữ nguyên sự thật, giá cả, số điện thoại, địa chỉ, link và thông tin liên hệ từ bài gốc; không tự ý bịa ưu đãi hoặc cam kết sai sự thật. ' +
  'Chỉ trả về đúng nội dung bài đăng, không thêm lời chào hay lời giải thích thừa.';

export function buildAiPrompt({ mode, action, tone, occasion, requirements, variants, posts }) {
  const safeAction = ALLOWED_ACTIONS.includes(action) ? action : 'edit';
  const taskLine = ACTION_INSTRUCTIONS[safeAction] || ACTION_INSTRUCTIONS.edit;
  const metaParts = [
    tone ? `Giọng văn mong muốn: ${tone}.` : '',
    `Phù hợp dịp: ${occasion || 'ngày thường, cuối tuần'}.`,
    `Yêu cầu thêm: ${requirements || 'không có'}.`,
  ].filter(Boolean);

  if (mode === 'single') {
    return `${taskLine} ${metaParts.join(' ')}\nChỉ trả về đúng 1 bài viết đã hoàn thiện.\n\n${posts[0].text}`;
  }

  if (posts.length > 0 && safeAction !== 'create') {
    const src = posts.map((p) => `[${p.idx}]\n${p.text}`).join('\n---\n');
    return (
      `Với mỗi bài gốc dưới đây, ${taskLine.toLowerCase()} Viết ${variants} bản cho mỗi bài, mỗi bản một góc nhìn khác nhau. ` +
      `${metaParts.join(' ')} ` +
      `Chỉ trả về các bài, mỗi bản bắt đầu bằng một dòng [số bài gốc], ngăn cách nhau bằng dòng ---.\n\n${src}`
    );
  }

  return (
    `${taskLine} Hãy viết ${variants} bài đăng mới, mỗi bài một góc nhìn khác nhau. ` +
    `${metaParts.join(' ')} ` +
    `Chỉ trả về các bài, mỗi bản bắt đầu bằng một dòng [1], ngăn cách nhau bằng dòng ---.`
  );
}

export function validateAiPayload(rawBody) {
  const body = rawBody && typeof rawBody === 'object' ? rawBody : {};
  const provider = ALLOWED_PROVIDERS.includes(body.provider) ? body.provider : 'gemini';
  const mode = body.mode === 'single' ? 'single' : 'batch';
  const action = ALLOWED_ACTIONS.includes(body.action) ? body.action : 'edit';
  const tone = typeof body.tone === 'string' ? body.tone.trim().slice(0, 120) : '';
  const occasion = typeof body.occasion === 'string' ? body.occasion.trim().slice(0, 300) : '';
  const requirements = typeof body.requirements === 'string' ? body.requirements.trim().slice(0, 1200) : '';
  const rawVariants = Number.parseInt(body.variants, 10);
  const variants = Number.isFinite(rawVariants) ? Math.min(5, Math.max(1, rawVariants)) : 1;

  const posts = Array.isArray(body.posts)
    ? body.posts
        .slice(0, 30)
        .map((item, index) => ({
          idx: Number.isInteger(item?.idx) && item.idx > 0 ? item.idx : index + 1,
          text: typeof item?.text === 'string' ? item.text.trim().slice(0, 15000) : '',
        }))
        .filter((item) => item.text.length > 0)
    : [];

  if (mode === 'single' && !posts.length) {
    return { error: 'Cần có nội dung bài viết trước khi biên tập bằng AI.', status: 400 };
  }
  if (mode === 'batch' && !posts.length && !occasion && !requirements) {
    return {
      error: 'Hãy thêm ít nhất 1 bài gốc hoặc nhập dịp / yêu cầu biên tập trước khi gửi tới AI.',
      status: 400,
    };
  }

  return {
    data: { provider, mode, action, tone, occasion, requirements, variants, posts },
  };
}

export async function generateAiContent(payload) {
  const { provider } = payload;
  const prompt = buildAiPrompt(payload);

  if (provider === 'gemini') {
    const ai = getGeminiClient();
    if (!ai) {
      return {
        status: 503,
        error: 'Chưa cấu hình GEMINI_API_KEY trong Settings > Secrets của ứng dụng.',
      };
    }
    try {
      const interaction = await ai.interactions.create({
        model: getProviderModel('gemini'),
        input: prompt,
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
      });
      const text = (interaction?.output_text || '').trim();
      if (!text) {
        return { status: 502, error: 'Google Gemini không trả về nội dung.' };
      }
      const cut = interaction?.status === 'incomplete';
      return { text, cut, provider };
    } catch (err) {
      const mapped = formatGeminiError(err);
      return { status: mapped.status, error: mapped.message };
    }
  }

  if (provider === 'openai') {
    const apiKey = getProviderKey('openai');
    if (!apiKey) {
      const hasGemini = Boolean(getProviderKey('gemini'));
      return {
        status: 503,
        error: hasGemini
          ? 'Chưa cấu hình OPENAI_API_KEY trong Settings > Secrets. Hãy thêm khóa OpenAI hoặc chọn Google Gemini.'
          : 'Chưa cấu hình OPENAI_API_KEY trong Settings > Secrets của ứng dụng.',
      };
    }
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: getProviderModel('openai'),
        messages: [
          { role: 'system', content: SYSTEM_INSTRUCTION },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      return {
        status: r.status >= 400 && r.status < 600 ? r.status : 502,
        error: formatOpenAiError(r.status, j?.error?.message),
      };
    }
    const text = extractOpenAiText(j);
    if (!text) return { status: 502, error: 'OpenAI không trả về nội dung.' };
    return { text, cut: j?.choices?.[0]?.finish_reason === 'length', provider };
  }

  const apiKey = getProviderKey('claude');
  if (!apiKey) {
    const hasGemini = Boolean(getProviderKey('gemini'));
    return {
      status: 503,
      error: hasGemini
        ? 'Chưa cấu hình ANTHROPIC_API_KEY trong Settings > Secrets. Hãy thêm khóa Claude hoặc chọn Google Gemini.'
        : 'Chưa cấu hình ANTHROPIC_API_KEY trong Settings > Secrets của ứng dụng.',
    };
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: getProviderModel('claude'),
      max_tokens: 8192,
      system: SYSTEM_INSTRUCTION,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    return {
      status: r.status >= 400 && r.status < 600 ? r.status : 502,
      error: formatClaudeError(r.status, j?.error?.message),
    };
  }
  const text = Array.isArray(j?.content)
    ? j.content.filter((c) => c?.type === 'text').map((c) => c.text || '').join('').trim()
    : '';
  if (!text) return { status: 502, error: 'Anthropic (Claude) không trả về nội dung.' };
  return { text, cut: j?.stop_reason === 'max_tokens', provider };
}
