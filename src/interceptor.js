/**
 * Rikkei LMS Session Auto-Bypass — Network Interceptor & Anti-Blur (MAIN World)
 * Chạy tại document_start trong MAIN world để hook window.fetch & XMLHttpRequest,
 * tự động bắt Bearer Token, API Base, Quiz ID và log toàn bộ request /v1/student/*.
 * Giao tiếp với ISOLATED world (ui.js) qua window.postMessage.
 */
(function () {
  'use strict';

  if (window.__RIKKEI_INTERCEPTOR_LOADED__) return;
  window.__RIKKEI_INTERCEPTOR_LOADED__ = true;

  const MSG_SOURCE = 'RIKKEI_LMS_EXT_MAIN';
  const UI_SOURCE = 'RIKKEI_LMS_EXT_UI';
  const MAX_BUFFER = 60;

  // ===========================================================================
  // 1. ANTI-BLUR TRÊN TRANG LMS
  // ===========================================================================
  try {
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
  } catch (_) {}

  const blockVisibilityEvent = (e) => {
    e.stopImmediatePropagation();
  };
  window.addEventListener('blur', blockVisibilityEvent, true);
  window.addEventListener('visibilitychange', blockVisibilityEvent, true);
  document.addEventListener('visibilitychange', blockVisibilityEvent, true);

  // ===========================================================================
  // 2. STATE BUFFER & POSTMESSAGE BRIDGE
  // ===========================================================================
  const buffer = {
    apiBase: location.origin,
    token: '',
    lastQuizId: '',
    logs: []
  };

  const postToUI = (type, payload) => {
    try {
      window.postMessage({ source: MSG_SOURCE, type, payload }, '*');
    } catch (_) {}
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source !== UI_SOURCE) return;

    if (event.data.type === 'SYNC_REQUEST') {
      postToUI('SYNC_RESPONSE', {
        apiBase: buffer.apiBase,
        token: buffer.token,
        lastQuizId: buffer.lastQuizId,
        logs: buffer.logs
      });
    } else if (event.data.type === 'CLEAR_LOGS') {
      buffer.logs = [];
    }
  });

  // ===========================================================================
  // 3. HELPERS
  // ===========================================================================
  const extractAuthHeader = (headers) => {
    if (!headers) return '';
    try {
      if (headers instanceof Headers) {
        return headers.get('Authorization') || headers.get('authorization') || '';
      }
      if (Array.isArray(headers)) {
        for (const pair of headers) {
          if (Array.isArray(pair) && String(pair[0]).toLowerCase() === 'authorization') {
            return String(pair[1] || '');
          }
        }
        return '';
      }
      if (typeof headers === 'object') {
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'authorization') {
            return String(headers[key] || '');
          }
        }
      }
    } catch (_) {}
    return '';
  };

  const serializeBody = (body) => {
    if (body === undefined || body === null) return '';
    if (typeof body === 'string') return body;
    if (body instanceof URLSearchParams) return body.toString();
    if (body instanceof FormData) {
      const obj = {};
      body.forEach((v, k) => {
        obj[k] = typeof v === 'string' ? v : `[File: ${v.name || 'blob'}]`;
      });
      return JSON.stringify(obj);
    }
    try {
      return JSON.stringify(body);
    } catch (_) {
      return String(body);
    }
  };

  const captureMeta = (rawUrl, authHeader) => {
    let metaChanged = false;
    try {
      const u = new URL(rawUrl, location.origin);
      if (u.pathname.includes('/v1/student/') && buffer.apiBase !== u.origin) {
        buffer.apiBase = u.origin;
        metaChanged = true;
      }
      const qm = u.pathname.match(/\/quizzes\/([a-zA-Z0-9_-]+)/i);
      if (qm && qm[1] && buffer.lastQuizId !== qm[1]) {
        buffer.lastQuizId = qm[1];
        metaChanged = true;
      }
    } catch (_) {}

    if (authHeader && authHeader.toLowerCase().startsWith('bearer ') && buffer.token !== authHeader) {
      buffer.token = authHeader;
      metaChanged = true;
    }

    if (metaChanged) {
      postToUI('META_UPDATE', {
        apiBase: buffer.apiBase,
        token: buffer.token,
        lastQuizId: buffer.lastQuizId
      });
    }
  };

  const recordLog = (method, rawUrl, reqBody, resStatus, resBody) => {
    if (!rawUrl || !rawUrl.includes('/v1/student/')) return;

    let path = rawUrl;
    try {
      const u = new URL(rawUrl, location.origin);
      path = u.pathname + u.search;
    } catch (_) {}

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      method: (method || 'GET').toUpperCase(),
      url: rawUrl,
      path,
      reqBody: serializeBody(reqBody),
      resStatus: Number(resStatus) || 0,
      resBody: typeof resBody === 'string' ? resBody : serializeBody(resBody),
      time: new Date().toLocaleTimeString('vi-VN', { hour12: false })
    };

    buffer.logs.unshift(entry);
    if (buffer.logs.length > MAX_BUFFER) {
      buffer.logs.pop();
    }

    postToUI('API_EVENT', entry);
  };

  // ===========================================================================
  // 4. HOOK window.fetch
  // ===========================================================================
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const [resource, config = {}] = args;
    const isRequestObj = typeof Request !== 'undefined' && resource instanceof Request;
    const url = typeof resource === 'string' ? resource : resource?.url || '';
    const method = (config.method || (isRequestObj ? resource.method : 'GET') || 'GET').toUpperCase();

    const auth =
      extractAuthHeader(config.headers) ||
      (isRequestObj ? extractAuthHeader(resource.headers) : '');

    captureMeta(url, auth);

    const reqBody = config.body !== undefined ? config.body : null;

    const response = await origFetch.apply(this, args);

    if (url.includes('/v1/student/')) {
      try {
        response
          .clone()
          .text()
          .then((txt) => recordLog(method, url, reqBody, response.status, txt))
          .catch(() => {});
      } catch (_) {}
    }

    return response;
  };

  // ===========================================================================
  // 5. HOOK XMLHttpRequest
  // ===========================================================================
  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__rkMethod = (method || 'GET').toUpperCase();
    this.__rkUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (key, value) {
    if (typeof key === 'string' && key.toLowerCase() === 'authorization') {
      captureMeta(this.__rkUrl || '', String(value || ''));
    }
    return origSetHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const url = this.__rkUrl || '';
    if (url.includes('/v1/student/')) {
      captureMeta(url, '');
      const method = this.__rkMethod || 'GET';
      this.addEventListener('load', () => {
        let resText = '';
        try {
          resText =
            this.responseType === '' || this.responseType === 'text'
              ? this.responseText
              : serializeBody(this.response);
        } catch (_) {}
        recordLog(method, url, body, this.status, resText);
      });
    }
    return origSend.apply(this, arguments);
  };
})();
