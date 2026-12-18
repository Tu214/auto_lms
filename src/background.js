/**
 * Rikkei LMS Session Auto-Bypass — MV3 Background Service Worker
 * Thực hiện fetch cross-origin (Google Gemini API & S3 reading.html)
 * thay cho content script để tránh lỗi CORS.
 */
'use strict';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'FETCH_TEXT') {
    handleFetchText(message.url)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === 'GEMINI_GENERATE') {
    handleGeminiGenerate(message)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === 'GEMINI_LIST_MODELS') {
    handleGeminiListModels(message.apiKey)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  return false;
});

async function handleFetchText(url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    return { ok: false, error: 'Invalid URL' };
  }
  const res = await fetch(url, { method: 'GET' });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

async function handleGeminiGenerate({ apiKey, model, prompt, temperature = 0.2 }) {
  if (!apiKey) {
    return { ok: false, error: 'Chưa cấu hình Google AI (Gemini) API Key.' };
  }

  const targetModel = (model || 'gemini-3.5-flash').replace(/^models\//, '');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const maxRetries = 3;
  const backoffMs = [3000, 6000, 10000];
  let lastError = 'Gemini API lỗi không xác định.';
  let lastStatus = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }]
            }
          ],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json'
          }
        })
      });

      lastStatus = res.status;
      const rawText = await res.text();
      let json = null;
      try {
        json = JSON.parse(rawText);
      } catch (_) {}

      if (res.ok) {
        const candidateText =
          json?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim() || '';

        if (candidateText) {
          return { ok: true, status: res.status, text: candidateText };
        }
        lastError = 'Gemini trả về nội dung rỗng.';
      } else {
        lastError =
          json?.error?.message || `Gemini API HTTP ${res.status}: ${rawText.slice(0, 200)}`;
      }

      const isTransient =
        res.status === 429 ||
        res.status === 500 ||
        res.status === 503 ||
        /high demand|overloaded|try again|unavailable|resource exhausted/i.test(lastError);

      if (isTransient && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, backoffMs[attempt] || 6000));
        continue;
      }

      return { ok: false, status: lastStatus, error: lastError };
    } catch (err) {
      lastError = err.message || String(err);
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, backoffMs[attempt] || 6000));
        continue;
      }
      return { ok: false, status: lastStatus, error: lastError };
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

async function handleGeminiListModels(apiKey) {
  if (!apiKey) {
    return { ok: false, error: 'Hãy dán Gemini API Key trước khi tải danh sách model.' };
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
    apiKey
  )}&pageSize=100`;
  const res = await fetch(url, { method: 'GET' });
  const rawText = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawText);
  } catch (_) {}

  if (!res.ok) {
    const errMsg = json?.error?.message || `HTTP ${res.status}`;
    return { ok: false, status: res.status, error: errMsg };
  }

  const all = (json?.models || [])
    .filter((m) =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent') &&
      String(m.name || '').includes('gemini-')
    )
    .map((m) => ({
      id: String(m.name).replace(/^models\//, ''),
      displayName: m.displayName || String(m.name).replace(/^models\//, '')
    }));

  // Ưu tiên lọc các model Gemini >= 3.5 (3.5, 3.8, 4.x, ...)
  const parseVer = (id) => {
    const m = id.match(/gemini-(\d+)(?:\.(\d+))?/i);
    if (!m) return 0;
    return Number(m[1]) + (m[2] ? Number(m[2]) / 10 : 0);
  };

  const modern = all
    .filter((m) => parseVer(m.id) >= 3.5)
    .sort((a, b) => parseVer(b.id) - parseVer(a.id));

  return {
    ok: true,
    models: modern.length > 0 ? modern : all.sort((a, b) => parseVer(b.id) - parseVer(a.id))
  };
}

