export async function fetchAiStatus() {
  const r = await fetch('/api/ai/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!r.ok) throw new Error('Không kiểm tra được trạng thái AI.');
  return r.json();
}

export async function requestAiEdit(payload) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 55000) : null;
  try {
    const r = await fetch('/api/ai/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw new Error(j.error || 'Không thể kết nối máy chủ AI.');
    }
    return j;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Kết nối tới dịch vụ AI quá thời gian chờ. Vui lòng thử lại.');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
