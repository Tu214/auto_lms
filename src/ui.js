/**
 * Rikkei LMS Session Auto-Bypass — Floating Panel UI (ISOLATED World)
 * Pro DevTools Dark Mode (Linear/Vercel style) + Sakuga VFX (Canvas 60fps overlay)
 * Zero-Emoji Policy: toàn bộ icon dùng inline SVG 14x14 nét mảnh.
 */
(function () {
  'use strict';

  if (window.__RIKKEI_UI_MOUNTED__) return;
  window.__RIKKEI_UI_MOUNTED__ = true;

  const MAIN_SOURCE = 'RIKKEI_LMS_EXT_MAIN';
  const UI_SOURCE = 'RIKKEI_LMS_EXT_UI';

  // ===========================================================================
  // 1. INLINE SVG ICON SET (Lucide / Feather 14x14, stroke-width 1.75)
  // ===========================================================================
  const svgIcon = (paths) =>
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  const ICONS = {
    play: svgIcon('<polygon points="6 3 20 12 6 21 6 3"/>'),
    pause: svgIcon('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'),
    stop: svgIcon('<rect x="5" y="5" width="14" height="14" rx="2"/>'),
    download: svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
    refresh: svgIcon('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>'),
    copy: svgIcon('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    check: svgIcon('<polyline points="20 6 9 17 4 12"/>'),
    trash: svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>'),
    minus: svgIcon('<line x1="5" y1="12" x2="19" y2="12"/>'),
    plus: svgIcon('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    layers: svgIcon('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>'),
    radar: svgIcon('<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/>'),
    key: svgIcon('<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>'),
    cpu: svgIcon('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3"/><path d="M15 1v3"/><path d="M9 20v3"/><path d="M15 20v3"/><path d="M20 9h3"/><path d="M20 14h3"/><path d="M1 9h3"/><path d="M1 14h3"/>'),
    terminal: svgIcon('<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>')
  };

  // ===========================================================================
  // 2. SAKUGA VFX BRIDGE (60fps Canvas overlay, pointer-events: none)
  // ===========================================================================
  const setSakugaTheme = (mode = 'sky') => {
    const fx = window.SakugaFX;
    if (!fx || !fx.P) return null;
    if (mode === 'emerald') {
      fx.P.fill = '#f0fdf4';
      fx.P.shade = '#4ade80';
      fx.P.line = '#16a34a';
      fx.P.accent = '#4ade80';
      fx.P.ink = '#09090b';
    } else if (mode === 'amber') {
      fx.P.fill = '#fffbeb';
      fx.P.shade = '#fbbf24';
      fx.P.line = '#d97706';
      fx.P.accent = '#f59e0b';
      fx.P.ink = '#09090b';
    } else if (mode === 'red') {
      fx.P.fill = '#fef2f2';
      fx.P.shade = '#f87171';
      fx.P.line = '#dc2626';
      fx.P.accent = '#ef4444';
      fx.P.ink = '#09090b';
    } else {
      fx.P.fill = '#f4f4f5';
      fx.P.shade = '#38bdf8';
      fx.P.line = '#0284c7';
      fx.P.accent = '#38bdf8';
      fx.P.ink = '#09090b';
    }
    fx.P.sfx = ['#f4f4f5', '#09090b'];
    return fx;
  };

  // Spring squash & overshoot cho các nút bấm (lấy từ sakuga-vfx-main/core.js)
  const springBindings = [];
  let springRaf = 0;
  let springLast = 0;

  const tickSprings = (ms) => {
    const dt = Math.min(0.034, Math.max(0.001, (ms - springLast) / 1000));
    springLast = ms;
    let active = false;
    for (const item of springBindings) {
      item.sq.step(dt);
      if (item.el.style.transform) active = true;
    }
    if (active) {
      springRaf = requestAnimationFrame(tickSprings);
    } else {
      springRaf = 0;
    }
  };

  const kickSprings = () => {
    if (springRaf) return;
    springLast = performance.now();
    springRaf = requestAnimationFrame(tickSprings);
  };

  const bindSquash = (targetEl, opts = {}) => {
    const fx = window.SakugaFX;
    if (!fx || !fx.squashy || !targetEl) return null;
    const sq = fx.squashy(targetEl, { low: 0.86, k: 540, d: 16, wide: 0.35, ...opts });
    const entry = { el: targetEl, sq };
    springBindings.push(entry);
    targetEl.addEventListener('pointerdown', kickSprings);
    targetEl.addEventListener('pointerup', kickSprings);
    targetEl.addEventListener('pointerleave', kickSprings);
    return sq;
  };

  const vfx = {
    panelEntrance(headerEl) {
      const fx = setSakugaTheme('sky');
      if (!fx || !headerEl) return;
      const left = fx.at(headerEl, 0.08, 0.5);
      const right = fx.at(headerEl, 0.92, 0.5);
      fx.kira(left.x, left.y, { r: 10, life: 0.65, col: '#bae6fd' });
      fx.ticks(left.x, left.y, { n: 4, r: 14, len: 10, dir: -0.7, fan: 0.6, life: 0.42 });
      fx.kira(right.x, right.y, { r: 8, life: 0.55, col: '#e0f2fe' });
    },

    buttonImpact(targetEl, sq) {
      const fx = setSakugaTheme('sky');
      if (!fx || !targetEl) return;
      if (sq) {
        sq.pop.x = 1.12;
        sq.pop.to = 1;
        sq.tilt.x = -2.2;
        sq.tilt.to = 0;
        kickSprings();
      }
      const pos = fx.at(targetEl, 0.5, 0.5);
      const left = fx.at(targetEl, 0.12, 0.5);
      const right = fx.at(targetEl, 0.88, 0.5);
      fx.burst(pos.x, pos.y, { r: 68, spikes: 12, life: 0.4 });
      fx.ring(pos.x, pos.y, { rx: Math.min(95, pos.w * 0.4), ry: 18, life: 0.45, w: 3.5 });
      fx.ticks(pos.x, pos.y - pos.h * 0.55, { n: 5, r: 16, len: 12, dir: -Math.PI / 2, fan: 0.45, life: 0.4 });
      fx.shards(pos.x, pos.y, { n: 10, speed: 195, size: 4.5, life: 0.65, dir: -Math.PI / 2, arc: Math.PI * 1.25 });
      fx.puff(left.x, left.y, { n: 4, size: 9, vx: -34, vy: -14, life: 0.55 });
      fx.puff(right.x, right.y, { n: 4, size: 9, vx: 34, vy: -14, life: 0.55 });
      fx.donut(pos.x + 28, pos.y - 16, { r: 12, vx: 26, vy: -42, life: 0.72 });
    },

    tabSwitch(tabEl) {
      const fx = setSakugaTheme('sky');
      if (!fx || !tabEl) return;
      const pos = fx.at(tabEl, 0.5, 0.5);
      fx.slash(pos.x, pos.y, { len: Math.min(90, pos.w * 0.65), ang: -0.18, life: 0.34, thick: 9 });
      fx.ticks(pos.x, pos.y - 10, { n: 3, r: 12, len: 9, dir: -Math.PI / 2, fan: 0.55, life: 0.34 });
      fx.puff(pos.x, pos.y + 8, { n: 3, size: 6.5, vx: 0, vy: -12, life: 0.42 });
    },

    checkboxSlash(chkEl, checked) {
      const fx = setSakugaTheme(checked ? 'sky' : 'amber');
      if (!fx || !chkEl) return;
      const pos = fx.at(chkEl, 0.5, 0.5);
      if (checked) {
        fx.slash(pos.x, pos.y, { len: 38, ang: -0.55, life: 0.32, thick: 7 });
        fx.shards(pos.x, pos.y, { n: 5, speed: 120, size: 3, life: 0.45, dir: -Math.PI / 2, arc: Math.PI * 1.4 });
        fx.ticks(pos.x, pos.y, { n: 3, r: 10, len: 7, dir: -0.8, fan: 0.6, life: 0.32 });
      } else {
        fx.puff(pos.x, pos.y, { n: 3, size: 5.5, vx: 0, vy: -10, life: 0.38 });
      }
    },

    actionSpark(targetEl, mode = 'sky', sq = null) {
      const fx = setSakugaTheme(mode);
      if (!fx || !targetEl) return;
      if (sq) {
        sq.pop.x = 1.08;
        sq.pop.to = 1;
        kickSprings();
      }
      const pos = fx.at(targetEl, 0.5, 0.5);
      fx.ticks(pos.x, pos.y, { n: 4, r: 13, len: 9, dir: -0.85, fan: 0.55, life: 0.34 });
      fx.kira(pos.x, pos.y, { r: 8, life: 0.45, col: '#f4f4f5' });
      fx.puff(pos.x, pos.y, { n: 3, size: 6.5, vx: 0, vy: -16, life: 0.42 });
    },

    progressTick(barEl) {
      const fx = setSakugaTheme('sky');
      if (!fx || !barEl) return;
      const b = barEl.getBoundingClientRect();
      if (b.width < 6) return;
      const x = b.right + scrollX;
      const y = b.top + scrollY + b.height * 0.5;
      fx.lines(x, y, { n: 6, dir: Math.PI, len: 34, spread: 9, life: 0.3 });
      fx.puff(x, y - 4, { n: 4, size: 7.5, vx: -18, vy: -14, life: 0.48 });
      fx.kira(x, y, { r: 8, life: 0.48, col: '#bae6fd' });
    },

    celebrateComplete(trackEl) {
      const fx = setSakugaTheme('emerald');
      if (!fx || !trackEl) return;
      const pos = fx.at(trackEl, 0.5, 0.5);
      fx.burst(pos.x, pos.y, { r: 64, spikes: 14, life: 0.45 });
      fx.ring(pos.x, pos.y, { rx: 92, ry: 18, life: 0.56, w: 4 });
      fx.shards(pos.x, pos.y, { n: 14, speed: 210, size: 4.5, life: 0.78, dir: -Math.PI / 2, arc: Math.PI * 1.1 });
      fx.donut(pos.x - 36, pos.y - 12, { r: 14, vx: -28, vy: -45, life: 0.85 });
      fx.donut(pos.x + 36, pos.y - 12, { r: 14, vx: 28, vy: -45, life: 0.85 });
      fx.kira(pos.x - pos.w * 0.34, pos.y - 12, { r: 10, life: 0.65, col: '#bbf7d0' });
      fx.kira(pos.x + pos.w * 0.34, pos.y - 10, { r: 11, life: 0.72, col: '#bbf7d0' });
    },

    microSpark(targetEl) {
      this.actionSpark(targetEl, 'sky');
    }
  };

  // ===========================================================================
  // 3. STATE
  // ===========================================================================
  const state = {
    apiBase: location.origin,
    token: '',
    lastQuizId: '',
    courseId: '',
    lessonId: '',
    sessions: [],
    selectedSessionKey: '__current__',
    snifferLogs: [],
    selectedSnifferId: null,
    onlyMutations: true,
    lastProgressPct: 0
  };

  // ===========================================================================
  // 4. HELPERS
  // ===========================================================================
  const getLogoUrl = () => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
        return chrome.runtime.getURL('logo/lms_bypass.png');
      }
    } catch (_) {}
    return '';
  };

  const parseUrlContext = () => {
    const pathname = location.pathname || '';
    const fullMatch = pathname.match(/courses\/([a-zA-Z0-9_-]+)\/lessons\/([a-zA-Z0-9_-]+)/i);
    if (fullMatch) {
      return { courseId: fullMatch[1], lessonId: fullMatch[2] };
    }
    const courseMatch = pathname.match(/courses\/([a-zA-Z0-9_-]+)/i);
    return { courseId: courseMatch ? courseMatch[1] : '', lessonId: '' };
  };

  const formatJson = (raw) => {
    if (!raw) return '';
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return JSON.stringify(parsed, null, 2);
    } catch (_) {
      return String(raw);
    }
  };

  const escapeHtml = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const templatizePath = (path) => {
    let tpl = path || '';
    if (state.courseId) {
      tpl = tpl.replaceAll(state.courseId, '{courseId}');
    }
    if (state.lessonId) {
      tpl = tpl.replaceAll(state.lessonId, '{lessonId}');
    }
    if (state.lastQuizId) {
      tpl = tpl.replaceAll(state.lastQuizId, '{quizId}');
    }
    tpl = tpl
      .replace(/(\/lessons\/)([a-f0-9-]{8,})/gi, '$1{lessonId}')
      .replace(/(\/quizzes\/)([a-f0-9-]{8,})/gi, '$1{quizId}')
      .replace(/(\/courses\/)([a-f0-9-]{8,})/gi, '$1{courseId}');
    return tpl;
  };

  const saveStorage = (patch) => {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        chrome.storage.local.set(patch);
      }
    } catch (_) {}
  };

  const loadStorage = (keys) =>
    new Promise((resolve) => {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          chrome.storage.local.get(keys, (res) => resolve(res || {}));
          return;
        }
      } catch (_) {}
      resolve({});
    });

  // ===========================================================================
  // 5. BUILD PANEL DOM (Zero-Emoji, Inline SVG, Logo from logo/lms_bypass.png)
  // ===========================================================================
  const logoSrc = getLogoUrl();
  const panel = document.createElement('div');
  panel.id = 'rk-panel';
  panel.innerHTML = `
    <div class="rk-header" id="rk-header">
      <div class="rk-header-left">
        ${logoSrc ? `<img class="rk-logo" src="${escapeHtml(logoSrc)}" alt="Rikkei LMS Logo" />` : ''}
        <span class="rk-dot" id="rk-status-dot"></span>
        <span class="rk-title">Rikkei LMS Auto-Bypass</span>
      </div>
      <div class="rk-header-right">
        <span class="rk-ctx-badge" id="rk-ctx-badge">No ID</span>
        <button class="rk-icon-btn" id="rk-btn-collapse" title="Thu gon / Mo rong" aria-label="Thu gon bang">${ICONS.minus}</button>
      </div>
    </div>

    <div class="rk-body">
      <div class="rk-tabs">
        <button class="rk-tab-btn active" data-tab="auto">${ICONS.layers}<span>Auto Session</span></button>
        <button class="rk-tab-btn" data-tab="sniffer">${ICONS.radar}<span>API Sniffer <span id="rk-sniff-count">(0)</span></span></button>
      </div>

      <!-- TAB 1: AUTO SESSION -->
      <div class="rk-tab-pane active" id="rk-pane-auto">
        <div class="rk-section">
          <div>
            <div class="rk-field-label">
              <span class="rk-label-with-icon">${ICONS.key}<span>Bearer Token</span></span>
              <span class="rk-status-pill" id="rk-token-state"><span class="rk-status-dot"></span><span>Chưa có</span></span>
            </div>
            <input class="rk-input rk-mono" id="rk-token-input" type="password" placeholder="Bearer eyJhbGci..." autocomplete="off" />
          </div>

          <div>
            <div class="rk-field-label">
              <label class="rk-checkbox-label">
                <input type="checkbox" id="rk-ai-enabled" checked />
                <span class="rk-label-with-icon">${ICONS.cpu}<span>Google AI (Gemini)</span></span>
              </label>
              <span class="rk-status-pill" id="rk-ai-state"><span class="rk-status-dot"></span><span>Chưa có Key</span></span>
            </div>
            <div class="rk-row">
              <input class="rk-input rk-mono" id="rk-ai-key" type="password" placeholder="Dán Gemini API Key (AIza...)" autocomplete="off" />
              <select class="rk-select rk-mono" id="rk-ai-model" style="width:128px;flex-shrink:0;">
                <option value="gemini-3.5-flash">3.5 Flash</option>
                <option value="gemini-3.5-pro">3.5 Pro</option>
                <option value="gemini-3.8-flash">3.8 Flash</option>
                <option value="gemini-4-neon">4 Neon</option>
              </select>
              <button class="rk-btn rk-btn-secondary rk-btn-icon-only" id="rk-btn-refresh-models" title="Tải danh sách model 3.5+ khả dụng từ API Key" aria-label="Tải lại danh sách model">${ICONS.refresh}</button>
            </div>
          </div>
        </div>

        <div class="rk-section">
          <div class="rk-row">
            <input class="rk-input rk-mono" id="rk-course-input" type="text" placeholder="Course ID (tự nhận diện từ URL)" />
            <button class="rk-btn rk-btn-secondary" id="rk-btn-load">${ICONS.download}<span>Tải Session</span></button>
          </div>

          <div>
            <div class="rk-field-label">
              <span>Chọn Session cần Bypass</span>
              <span class="rk-mono" id="rk-lesson-count">0 bài</span>
            </div>
            <select class="rk-select" id="rk-session-select">
              <option value="__current__">Session hiện tại (chưa tải)</option>
            </select>
          </div>

          <div class="rk-lesson-list" id="rk-lesson-list">
            <div class="rk-lesson-empty">Nhấn "Tải Session" để xem danh sách bài học.</div>
          </div>

          <div class="rk-row" style="justify-content:space-between;">
            <label class="rk-checkbox-label">
              <input type="checkbox" id="rk-skip-completed" checked />
              <span>Bỏ qua bài đã xong</span>
            </label>
            <div class="rk-row" style="gap:5px;">
              <span style="font-size:11px;color:#a1a1aa;">Delay (ms):</span>
              <input class="rk-input rk-input-sm rk-mono" id="rk-delay-input" type="number" min="200" step="100" value="1500" />
            </div>
          </div>
        </div>

        <div class="rk-section">
          <button class="rk-btn rk-btn-primary" id="rk-btn-start">${ICONS.play}<span>Auto Bypass Full Session</span></button>

          <div class="rk-controls-grid">
            <button class="rk-btn rk-btn-warn" id="rk-btn-pause" disabled>${ICONS.pause}<span>Tạm dừng</span></button>
            <button class="rk-btn rk-btn-danger" id="rk-btn-stop" disabled>${ICONS.stop}<span>Dừng hẳn</span></button>
          </div>

          <div class="rk-progress-wrap">
            <div class="rk-progress-text">
              <span class="rk-progress-label" id="rk-progress-label">Sẵn sàng</span>
              <span class="rk-progress-pct" id="rk-progress-pct">0%</span>
            </div>
            <div class="rk-progress-track" id="rk-progress-track">
              <div class="rk-progress-bar" id="rk-progress-bar"></div>
            </div>
          </div>
        </div>

        <div>
          <div class="rk-console-header">
            <span class="rk-label-with-icon">${ICONS.terminal}<span>Live Console Log</span></span>
            <button class="rk-link-btn" id="rk-btn-clear-console">${ICONS.trash}<span>Xóa log</span></button>
          </div>
          <div class="rk-console" id="rk-console"></div>
        </div>
      </div>

      <!-- TAB 2: API SNIFFER -->
      <div class="rk-tab-pane" id="rk-pane-sniffer">
        <div class="rk-row" style="justify-content:space-between;">
          <label class="rk-checkbox-label">
            <input type="checkbox" id="rk-filter-mutations" checked />
            <span>Chỉ POST / PUT / PATCH</span>
          </label>
          <div class="rk-row">
            <button class="rk-btn rk-btn-secondary rk-btn-sm" id="rk-btn-copy-schema" disabled>${ICONS.copy}<span>Copy Schema</span></button>
            <button class="rk-link-btn" id="rk-btn-clear-sniffer">${ICONS.trash}<span>Xóa</span></button>
          </div>
        </div>

        <div class="rk-sniffer-list" id="rk-sniffer-list">
          <div class="rk-lesson-empty">Đang lắng nghe request tới /v1/student/*...</div>
        </div>

        <div>
          <div class="rk-field-label"><span>Request Body</span></div>
          <pre class="rk-code-box" id="rk-sniff-req">Chọn 1 request ở trên để xem chi tiết...</pre>
        </div>

        <div>
          <div class="rk-field-label"><span>Response JSON</span></div>
          <pre class="rk-code-box res" id="rk-sniff-res">...</pre>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(panel);

  // ===========================================================================
  // 6. DOM REFERENCES
  // ===========================================================================
  const el = {
    header: panel.querySelector('#rk-header'),
    statusDot: panel.querySelector('#rk-status-dot'),
    ctxBadge: panel.querySelector('#rk-ctx-badge'),
    btnCollapse: panel.querySelector('#rk-btn-collapse'),
    tabBtns: panel.querySelectorAll('.rk-tab-btn'),
    paneAuto: panel.querySelector('#rk-pane-auto'),
    paneSniffer: panel.querySelector('#rk-pane-sniffer'),
    sniffCount: panel.querySelector('#rk-sniff-count'),
    tokenInput: panel.querySelector('#rk-token-input'),
    tokenState: panel.querySelector('#rk-token-state'),
    aiEnabled: panel.querySelector('#rk-ai-enabled'),
    aiState: panel.querySelector('#rk-ai-state'),
    aiKeyInput: panel.querySelector('#rk-ai-key'),
    aiModelSelect: panel.querySelector('#rk-ai-model'),
    btnRefreshModels: panel.querySelector('#rk-btn-refresh-models'),
    courseInput: panel.querySelector('#rk-course-input'),
    btnLoad: panel.querySelector('#rk-btn-load'),
    sessionSelect: panel.querySelector('#rk-session-select'),
    lessonCount: panel.querySelector('#rk-lesson-count'),
    lessonList: panel.querySelector('#rk-lesson-list'),
    skipCompleted: panel.querySelector('#rk-skip-completed'),
    delayInput: panel.querySelector('#rk-delay-input'),
    btnStart: panel.querySelector('#rk-btn-start'),
    btnPause: panel.querySelector('#rk-btn-pause'),
    btnStop: panel.querySelector('#rk-btn-stop'),
    progressLabel: panel.querySelector('#rk-progress-label'),
    progressPct: panel.querySelector('#rk-progress-pct'),
    progressTrack: panel.querySelector('#rk-progress-track'),
    progressBar: panel.querySelector('#rk-progress-bar'),
    consoleBox: panel.querySelector('#rk-console'),
    btnClearConsole: panel.querySelector('#rk-btn-clear-console'),
    filterMutations: panel.querySelector('#rk-filter-mutations'),
    btnCopySchema: panel.querySelector('#rk-btn-copy-schema'),
    btnClearSniffer: panel.querySelector('#rk-btn-clear-sniffer'),
    snifferList: panel.querySelector('#rk-sniffer-list'),
    sniffReq: panel.querySelector('#rk-sniff-req'),
    sniffRes: panel.querySelector('#rk-sniff-res')
  };

  // ===========================================================================
  // 7. CONSOLE LOG, STATUS PILLS & PROGRESS HELPERS
  // ===========================================================================
  const setStatusPill = (pillEl, mode, label) => {
    pillEl.classList.remove('is-ok', 'is-warn');
    if (mode === 'ok') pillEl.classList.add('is-ok');
    if (mode === 'warn') pillEl.classList.add('is-warn');
    pillEl.innerHTML = `<span class="rk-status-dot"></span><span>${escapeHtml(label)}</span>`;
  };

  const appendConsole = (level, message) => {
    const line = document.createElement('div');
    line.className = 'rk-log-line';
    const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    line.innerHTML = `<span class="rk-log-time">${time}</span><span class="rk-tag-${level}">[${level}]</span> ${escapeHtml(message)}`;
    el.consoleBox.appendChild(line);
    el.consoleBox.scrollTop = el.consoleBox.scrollHeight;
  };

  const updateProgress = (current, total, label) => {
    const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
    const prevPct = state.lastProgressPct;
    state.lastProgressPct = pct;

    el.progressLabel.textContent = label || 'Sẵn sàng';
    el.progressPct.textContent = `${pct}%`;
    el.progressBar.style.width = `${pct}%`;

    const isDone = total > 0 && current >= total && pct === 100;
    el.progressBar.classList.toggle('is-complete', isDone);
    el.progressBar.classList.toggle('is-active', !isDone && pct > 0 && runner.status === 'running');

    if (isDone && prevPct < 100) {
      vfx.celebrateComplete(el.progressTrack);
    } else if (pct > prevPct && pct < 100) {
      vfx.progressTick(el.progressBar);
    }
  };

  const updateTokenUI = (tokenValue) => {
    if (tokenValue) {
      setStatusPill(el.tokenState, 'ok', 'Captured');
    } else {
      setStatusPill(el.tokenState, 'idle', 'Chưa có');
    }
  };

  const updateAiUI = () => {
    const hasKey = Boolean(el.aiKeyInput.value.trim());
    if (hasKey && el.aiEnabled.checked) {
      setStatusPill(el.aiState, 'ok', 'Ready');
    } else if (hasKey) {
      setStatusPill(el.aiState, 'warn', 'Paused');
    } else {
      setStatusPill(el.aiState, 'idle', 'Chưa có Key');
    }
  };

  // ===========================================================================
  // 8. RUNNER INSTANCE
  // ===========================================================================
  const runner = new window.RikkeiBypassRunner({
    getAuth: () => el.tokenInput.value.trim() || state.token,
    getApiBase: () => state.apiBase,
    getAiConfig: () => ({
      enabled: el.aiEnabled.checked,
      apiKey: el.aiKeyInput.value.trim(),
      model: el.aiModelSelect.value || 'gemini-3.5-flash'
    }),
    onLog: appendConsole,
    onProgress: updateProgress,
    onStateChange: (status) => {
      el.statusDot.classList.remove('running', 'paused');
      panel.classList.remove('rk-running', 'rk-paused');

      if (status === 'running') {
        el.statusDot.classList.add('running');
        panel.classList.add('rk-running');
        el.progressBar.classList.add('is-active');
        el.btnStart.disabled = true;
        el.btnLoad.disabled = true;
        el.btnPause.disabled = false;
        el.btnPause.innerHTML = `${ICONS.pause}<span>Tạm dừng</span>`;
        el.btnStop.disabled = false;
      } else if (status === 'paused') {
        el.statusDot.classList.add('paused');
        panel.classList.add('rk-paused');
        el.progressBar.classList.remove('is-active');
        el.btnStart.disabled = true;
        el.btnLoad.disabled = true;
        el.btnPause.disabled = false;
        el.btnPause.innerHTML = `${ICONS.play}<span>Tiếp tục</span>`;
        el.btnStop.disabled = false;
      } else {
        el.progressBar.classList.remove('is-active');
        el.btnStart.disabled = false;
        el.btnLoad.disabled = false;
        el.btnPause.disabled = true;
        el.btnPause.innerHTML = `${ICONS.pause}<span>Tạm dừng</span>`;
        el.btnStop.disabled = true;
      }
    }
  });

  // ===========================================================================
  // 9. DRAG & DROP (CLAMPED TO VIEWPORT)
  // ===========================================================================
  let isDragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  const clampPanelPosition = () => {
    if (panel.style.left === '' && panel.style.top === '') return;
    const maxLeft = Math.max(0, window.innerWidth - panel.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - el.header.offsetHeight);
    const curLeft = parseFloat(panel.style.left) || 0;
    const curTop = parseFloat(panel.style.top) || 0;
    panel.style.left = `${Math.max(0, Math.min(maxLeft, curLeft))}px`;
    panel.style.top = `${Math.max(0, Math.min(maxTop, curTop))}px`;
  };

  el.header.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    isDragging = true;
    const rect = panel.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const maxLeft = Math.max(0, window.innerWidth - panel.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - el.header.offsetHeight);
    const nextLeft = Math.max(0, Math.min(maxLeft, e.clientX - dragOffsetX));
    const nextTop = Math.max(0, Math.min(maxTop, e.clientY - dragOffsetY));
    panel.style.left = `${nextLeft}px`;
    panel.style.top = `${nextTop}px`;
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
  });

  window.addEventListener('resize', clampPanelPosition);

  el.btnCollapse.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('rk-collapsed');
    el.btnCollapse.innerHTML = collapsed ? ICONS.plus : ICONS.minus;
    vfx.microSpark(el.btnCollapse);
  });

  // Bind Sakuga Spring Physics lên các nút tương tác chính
  const sqStart = bindSquash(el.btnStart, { low: 0.84, wide: 0.38 });
  const sqLoad = bindSquash(el.btnLoad);
  const sqPause = bindSquash(el.btnPause);
  const sqStop = bindSquash(el.btnStop);
  const sqCopy = bindSquash(el.btnCopySchema);
  const sqRefresh = bindSquash(el.btnRefreshModels);

  // ===========================================================================
  // 10. TABS
  // ===========================================================================
  el.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      el.tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
      el.paneAuto.classList.toggle('active', target === 'auto');
      el.paneSniffer.classList.toggle('active', target === 'sniffer');
      vfx.tabSwitch(btn);
    });
  });

  // Checkbox Sakuga Slash VFX
  [el.aiEnabled, el.skipCompleted, el.filterMutations].forEach((chk) => {
    if (!chk) return;
    chk.addEventListener('change', () => {
      vfx.checkboxSlash(chk, chk.checked);
    });
  });

  el.lessonList.addEventListener('change', (e) => {
    if (e.target && e.target.classList.contains('rk-lesson-chk')) {
      vfx.checkboxSlash(e.target, e.target.checked);
    }
  });

  // ===========================================================================
  // 11. SESSION & LESSON RENDERING
  // ===========================================================================
  const findCurrentSession = () => {
    if (!state.sessions.length) return null;
    if (state.lessonId) {
      const matched = state.sessions.find((s) =>
        s.lessons.some((l) => l.id === state.lessonId)
      );
      if (matched) return matched;
    }
    const inProgress = state.sessions.find(
      (s) => s.status === 'IN_PROGRESS' && s.lessons.length > 0
    );
    if (inProgress) return inProgress;
    const firstNonEmpty = state.sessions.find((s) => s.lessons.length > 0);
    return firstNonEmpty || state.sessions[0];
  };

  const getSelectedLessons = () => {
    const key = el.sessionSelect.value;
    if (!state.sessions.length) return [];
    if (key === '__all__') {
      return state.sessions.flatMap((s) => s.lessons);
    }
    if (key === '__current__') {
      const cur = findCurrentSession();
      return cur ? cur.lessons : [];
    }
    const found = state.sessions.find((s) => s.id === key);
    return found ? found.lessons : [];
  };

  const renderSessionDropdown = () => {
    if (!state.sessions.length) {
      el.sessionSelect.innerHTML = `<option value="__current__">Session hiện tại (chưa tải)</option>`;
      renderLessonList();
      return;
    }

    const currentSession = findCurrentSession();
    const totalAll = state.sessions.reduce((sum, s) => sum + s.lessons.length, 0);

    const options = [
      `<option value="__current__">[Current] ${currentSession ? escapeHtml(currentSession.title) : 'Session hiện tại'}</option>`,
      `<option value="__all__">[All] Toàn bộ khóa học (${totalAll} bài)</option>`,
      ...state.sessions.map((s, idx) => {
        const done = s.lessons.filter((l) => l.isCompleted).length;
        return `<option value="${escapeHtml(s.id)}">${idx + 1}. ${escapeHtml(s.title)} (${done}/${s.lessons.length})</option>`;
      })
    ];

    el.sessionSelect.innerHTML = options.join('');
    el.sessionSelect.value = state.selectedSessionKey;
    if (!el.sessionSelect.value) {
      el.sessionSelect.value = '__current__';
    }
    renderLessonList();
  };

  const renderLessonList = () => {
    const lessons = getSelectedLessons();
    el.lessonCount.textContent = `${lessons.length} bài`;

    if (!lessons.length) {
      el.lessonList.innerHTML = `<div class="rk-lesson-empty">Không có bài học nào trong lựa chọn này.</div>`;
      return;
    }

    el.lessonList.innerHTML = lessons
      .map((l, idx) => {
        const c = l.components || {};
        const vTag = c.video?.present === false ? '' : c.video?.done ? 'V1' : 'V0';
        const rTag = c.reading?.present === false ? '' : c.reading?.done ? 'R1' : 'R0';
        const qTag = c.quiz?.present === false ? '' : c.quiz?.done ? 'Q1' : 'Q0';
        const compText = [vTag, rTag, qTag].filter(Boolean).join(' ');
        const statusClass = l.isCompleted
          ? 'done'
          : l.status === 'LOCKED'
            ? 'locked'
            : 'pending';
        const statusText = l.isCompleted
          ? 'Done'
          : l.status === 'LOCKED'
            ? 'Locked'
            : compText || 'Pending';

        return `
      <label class="rk-lesson-item" title="${escapeHtml(l.title)} (${escapeHtml(l.id)})">
        <input type="checkbox" class="rk-lesson-chk" data-lesson-id="${escapeHtml(l.id)}" checked />
        <span class="rk-lesson-title">${idx + 1}. ${escapeHtml(l.title)}</span>
        <span class="rk-lesson-status ${statusClass}">${statusText}</span>
      </label>
    `;
      })
      .join('');
  };

  el.sessionSelect.addEventListener('change', () => {
    state.selectedSessionKey = el.sessionSelect.value;
    renderLessonList();
  });

  // ===========================================================================
  // 12. AUTO SESSION ACTIONS
  // ===========================================================================
  el.btnLoad.addEventListener('click', async () => {
    vfx.actionSpark(el.btnLoad, 'sky', sqLoad);
    const courseId = el.courseInput.value.trim() || state.courseId;
    if (!courseId) {
      appendConsole('ERR', 'Chưa có Course ID. Hãy mở trang khóa học hoặc nhập thủ công.');
      return;
    }
    el.btnLoad.disabled = true;
    el.btnLoad.classList.add('is-loading');
    el.btnLoad.innerHTML = `${ICONS.refresh}<span>Đang tải...</span>`;
    try {
      state.sessions = await runner.loadSessions(courseId);
      renderSessionDropdown();
      vfx.actionSpark(el.btnLoad, 'emerald', sqLoad);
    } catch (err) {
      appendConsole('ERR', err.message);
    } finally {
      el.btnLoad.disabled = false;
      el.btnLoad.classList.remove('is-loading');
      el.btnLoad.innerHTML = `${ICONS.download}<span>Tải Session</span>`;
    }
  });

  el.btnStart.addEventListener('click', async () => {
    vfx.buttonImpact(el.btnStart, sqStart);
    const allLessons = getSelectedLessons();
    if (!allLessons.length) {
      appendConsole('ERR', 'Chưa có danh sách bài học. Hãy nhấn "Tải Session" trước.');
      return;
    }

    const checkedIds = new Set(
      Array.from(el.lessonList.querySelectorAll('.rk-lesson-chk:checked')).map(
        (chk) => chk.dataset.lessonId
      )
    );
    const selectedLessons = allLessons.filter((l) => checkedIds.has(l.id));

    if (!selectedLessons.length) {
      appendConsole('ERR', 'Hãy tích chọn ít nhất 1 bài học để chạy.');
      return;
    }

    state.lastProgressPct = 0;

    const delayMs = Math.max(200, Number(el.delayInput.value) || 1500);
    saveStorage({ delayMs });

    await runner.runSession(selectedLessons, {
      courseId: el.courseInput.value.trim() || state.courseId,
      delayMs,
      skipCompleted: el.skipCompleted.checked
    });
  });

  el.btnPause.addEventListener('click', () => {
    vfx.actionSpark(el.btnPause, 'amber', sqPause);
    if (runner.status === 'running') {
      runner.pause();
    } else if (runner.status === 'paused') {
      runner.resume();
    }
  });

  el.btnStop.addEventListener('click', () => {
    vfx.actionSpark(el.btnStop, 'red', sqStop);
    runner.stop();
  });

  el.btnClearConsole.addEventListener('click', () => {
    el.consoleBox.innerHTML = '';
  });

  el.tokenInput.addEventListener('input', () => {
    const val = el.tokenInput.value.trim();
    updateTokenUI(val);
    saveStorage({ manualToken: val });
  });

  el.aiKeyInput.addEventListener('input', () => {
    const val = el.aiKeyInput.value.trim();
    updateAiUI();
    saveStorage({ geminiApiKey: val });
  });

  el.aiModelSelect.addEventListener('change', () => {
    saveStorage({ geminiModel: el.aiModelSelect.value });
  });

  el.aiEnabled.addEventListener('change', () => {
    updateAiUI();
    saveStorage({ geminiEnabled: el.aiEnabled.checked });
  });

  el.btnRefreshModels.addEventListener('click', async () => {
    const apiKey = el.aiKeyInput.value.trim();
    if (!apiKey) {
      appendConsole('ERR', 'Hãy dán Gemini API Key trước khi tải danh sách model.');
      return;
    }
    el.btnRefreshModels.disabled = true;
    el.btnRefreshModels.classList.add('is-loading');
    try {
      const models = await window.RikkeiAISolver.listModels(apiKey);
      if (!models.length) {
        appendConsole('ERR', 'Không tìm thấy model Gemini nào hỗ trợ generateContent.');
        return;
      }
      const prev = el.aiModelSelect.value;
      el.aiModelSelect.innerHTML = models
        .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.id)}</option>`)
        .join('');
      if (models.some((m) => m.id === prev)) {
        el.aiModelSelect.value = prev;
      } else {
        el.aiModelSelect.value = models[0].id;
        saveStorage({ geminiModel: models[0].id });
      }
      vfx.microSpark(el.btnRefreshModels);
      appendConsole('OK', `Đã tải ${models.length} model Gemini (đang chọn: ${el.aiModelSelect.value}).`);
    } catch (err) {
      appendConsole('ERR', err.message);
    } finally {
      el.btnRefreshModels.disabled = false;
      el.btnRefreshModels.classList.remove('is-loading');
    }
  });

  // ===========================================================================
  // 13. API SNIFFER RENDERING & COPY SCHEMA
  // ===========================================================================
  const getFilteredSnifferLogs = () => {
    if (!state.onlyMutations) return state.snifferLogs;
    return state.snifferLogs.filter((l) =>
      ['POST', 'PUT', 'PATCH'].includes(l.method)
    );
  };

  const renderSnifferList = () => {
    const filtered = getFilteredSnifferLogs();
    el.sniffCount.textContent = `(${filtered.length})`;

    if (!filtered.length) {
      el.snifferList.innerHTML = `<div class="rk-lesson-empty">Chưa có request ${state.onlyMutations ? 'POST/PUT/PATCH ' : ''}nào tới /v1/student/*...</div>`;
      el.btnCopySchema.disabled = !state.selectedSnifferId;
      return;
    }

    el.snifferList.innerHTML = filtered
      .map(
        (item) => `
      <div class="rk-sniffer-item ${item.id === state.selectedSnifferId ? 'selected' : ''}" data-id="${escapeHtml(item.id)}">
        <span class="rk-method rk-method-${escapeHtml(item.method)}">${escapeHtml(item.method)}</span>
        <span class="rk-sniffer-path" title="${escapeHtml(item.path)}">${escapeHtml(item.path)}</span>
        <span class="rk-sniffer-status">${item.resStatus || '-'}</span>
      </div>
    `
      )
      .join('');

    el.snifferList.querySelectorAll('.rk-sniffer-item').forEach((node) => {
      node.addEventListener('click', () => {
        const id = node.dataset.id;
        state.selectedSnifferId = id;
        const found = state.snifferLogs.find((x) => x.id === id);
        if (found) {
          el.sniffReq.textContent = formatJson(found.reqBody) || '(Trống)';
          el.sniffRes.textContent = `HTTP ${found.resStatus}\n${formatJson(found.resBody) || '(Trống)'}`;
          el.btnCopySchema.disabled = false;
        }
        renderSnifferList();
      });
    });
  };

  el.filterMutations.addEventListener('change', () => {
    state.onlyMutations = el.filterMutations.checked;
    renderSnifferList();
  });

  el.btnClearSniffer.addEventListener('click', () => {
    state.snifferLogs = [];
    state.selectedSnifferId = null;
    el.sniffReq.textContent = 'Chọn 1 request ở trên để xem chi tiết...';
    el.sniffRes.textContent = '...';
    el.btnCopySchema.disabled = true;
    window.postMessage({ source: UI_SOURCE, type: 'CLEAR_LOGS' }, '*');
    renderSnifferList();
  });

  el.btnCopySchema.addEventListener('click', async () => {
    const found = state.snifferLogs.find((x) => x.id === state.selectedSnifferId);
    if (!found) return;

    const pathTemplate = templatizePath(found.path);
    const parsedReq = formatJson(found.reqBody) || '{}';
    const snippet = [
      `// Sniffed at ${found.time} - HTTP ${found.resStatus}`,
      `// Original URL: ${found.url}`,
      `{`,
      `  enabled: true,`,
      `  method: '${found.method}',`,
      `  pathTemplate: '${pathTemplate}',`,
      `  buildPayload: (ctx) => (${parsedReq.replace(/\n/g, '\n  ')})`,
      `}`
    ].join('\n');

    try {
      await navigator.clipboard.writeText(snippet);
      vfx.microSpark(el.btnCopySchema);
      el.btnCopySchema.innerHTML = `${ICONS.check}<span>Copied</span>`;
      setTimeout(() => {
        el.btnCopySchema.innerHTML = `${ICONS.copy}<span>Copy Schema</span>`;
      }, 1400);
    } catch (_) {
      appendConsole('ERR', 'Không thể copy vào clipboard (trình duyệt chặn).');
    }
  });

  // ===========================================================================
  // 14. BRIDGE WITH MAIN WORLD INTERCEPTOR & URL WATCHER
  // ===========================================================================
  const applyMeta = (meta) => {
    if (!meta) return;
    if (meta.apiBase) state.apiBase = meta.apiBase;
    if (meta.lastQuizId) state.lastQuizId = meta.lastQuizId;
    if (meta.token) {
      state.token = meta.token;
      if (!el.tokenInput.value.trim()) {
        el.tokenInput.value = meta.token;
        updateTokenUI(meta.token);
      }
    }
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source !== MAIN_SOURCE) return;

    const { type, payload } = event.data;
    if (type === 'SYNC_RESPONSE') {
      applyMeta(payload);
      if (Array.isArray(payload.logs)) {
        state.snifferLogs = payload.logs.slice(0, 60);
        renderSnifferList();
      }
    } else if (type === 'META_UPDATE') {
      applyMeta(payload);
    } else if (type === 'API_EVENT' && payload) {
      state.snifferLogs.unshift(payload);
      if (state.snifferLogs.length > 60) state.snifferLogs.pop();
      renderSnifferList();
    }
  });

  const syncUrlContext = () => {
    const { courseId, lessonId } = parseUrlContext();
    if (courseId && courseId !== state.courseId) {
      state.courseId = courseId;
      if (!el.courseInput.value.trim()) {
        el.courseInput.value = courseId;
      }
    }
    if (lessonId !== state.lessonId) {
      state.lessonId = lessonId;
    }

    if (state.lessonId) {
      el.ctxBadge.textContent = `L:${state.lessonId.slice(-6)}`;
    } else if (state.courseId) {
      el.ctxBadge.textContent = `C:${state.courseId.slice(-6)}`;
    } else {
      el.ctxBadge.textContent = 'No ID';
    }
  };

  // Khởi tạo
  (async () => {
    setSakugaTheme('sky');
    setTimeout(() => vfx.panelEntrance(el.header), 260);
    syncUrlContext();
    setInterval(syncUrlContext, 1200);

    const saved = await loadStorage([
      'manualToken',
      'delayMs',
      'geminiApiKey',
      'geminiModel',
      'geminiEnabled'
    ]);
    if (saved.manualToken && !el.tokenInput.value) {
      el.tokenInput.value = saved.manualToken;
      updateTokenUI(saved.manualToken);
    }
    if (saved.delayMs) {
      el.delayInput.value = saved.delayMs;
    }
    if (saved.geminiApiKey) {
      el.aiKeyInput.value = saved.geminiApiKey;
    }
    if (saved.geminiModel) {
      const exists = Array.from(el.aiModelSelect.options).some(
        (o) => o.value === saved.geminiModel
      );
      if (exists) {
        el.aiModelSelect.value = saved.geminiModel;
      } else {
        const verMatch = String(saved.geminiModel).match(/gemini-(\d+)(?:\.(\d+))?/i);
        const ver = verMatch
          ? Number(verMatch[1]) + (verMatch[2] ? Number(verMatch[2]) / 10 : 0)
          : 0;
        if (ver >= 3.5) {
          const opt = document.createElement('option');
          opt.value = saved.geminiModel;
          opt.textContent = saved.geminiModel;
          el.aiModelSelect.appendChild(opt);
          el.aiModelSelect.value = saved.geminiModel;
        }
      }
    }
    if (typeof saved.geminiEnabled === 'boolean') {
      el.aiEnabled.checked = saved.geminiEnabled;
    }
    updateAiUI();

    window.postMessage({ source: UI_SOURCE, type: 'SYNC_REQUEST' }, '*');
    appendConsole('INFO', 'Rikkei LMS Session Auto-Bypass đã sẵn sàng.');
  })();
})();
