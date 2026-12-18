/**
 * Rikkei LMS Session Auto-Bypass — YouTube Embed Helper (MAIN World)
 * Chỉ hoạt động trong iframe https://www.youtube.com/embed/* khi nhúng từ rikkei.edu.vn.
 * Hỗ trợ:
 *  - Tăng tốc độ phát an toàn 2x (fallback khi cần xem video thật).
 *  - Anti-Blur: chặn YouTube tự dừng video khi chuyển tab/cửa sổ.
 */
(function () {
  'use strict';

  if (
    location.hostname !== 'www.youtube.com' ||
    window === window.top ||
    !document.referrer.includes('rikkei.edu.vn')
  ) {
    return;
  }

  if (window.__RIKKEI_YT_HELPER_LOADED__) return;
  window.__RIKKEI_YT_HELPER_LOADED__ = true;

  const SAFE_SPEED = 2;

  // 1. Anti-Blur trong iframe YouTube
  try {
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
  } catch (_) {}

  const blockEvent = (e) => e.stopImmediatePropagation();
  window.addEventListener('blur', blockEvent, true);
  window.addEventListener('visibilitychange', blockEvent, true);
  document.addEventListener('visibilitychange', blockEvent, true);

  // 2. Giữ tốc độ phát an toàn 2x
  const enforceSpeed = () => {
    const video = document.querySelector('video');
    if (!video) return;

    if (video.playbackRate !== SAFE_SPEED) {
      video.playbackRate = SAFE_SPEED;
    }

    if (!video.__rkSpeedBound) {
      video.__rkSpeedBound = true;
      video.addEventListener('ratechange', () => {
        if (video.playbackRate !== SAFE_SPEED) {
          video.playbackRate = SAFE_SPEED;
        }
      });
    }
  };

  setInterval(enforceSpeed, 1000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enforceSpeed);
  } else {
    enforceSpeed();
  }
})();
