/**
 * Rikkei LMS Session Auto-Bypass — Queue Runner Engine (ISOLATED World)
 * Thực hiện duyệt tuần tự các Lesson trong Session qua 3 chặng:
 *   Open Lesson → Video → Bài đọc → Trắc nghiệm
 * Hỗ trợ delay chống rate-limit, retry tự động, Pause/Resume và Stop tức thì.
 */
(function () {
  'use strict';

  class RikkeiBypassRunner {
    constructor(options = {}) {
      this.config = window.RIKKEI_ENDPOINTS_CONFIG;
      this.getAuth = options.getAuth || (() => '');
      this.getApiBase = options.getApiBase || (() => location.origin);
      this.getAiConfig =
        options.getAiConfig ||
        (() => ({ enabled: false, apiKey: '', model: 'gemini-3.5-flash' }));
      this.onLog = options.onLog || (() => {});
      this.onProgress = options.onProgress || (() => {});
      this.onStateChange = options.onStateChange || (() => {});

      this.status = 'idle'; // 'idle' | 'running' | 'paused' | 'stopping'
      this.abortController = null;
      this._pauseResolvers = [];
    }

    isRunning() {
      return this.status === 'running' || this.status === 'paused';
    }

    setStatus(nextStatus) {
      this.status = nextStatus;
      this.onStateChange(nextStatus);
    }

    pause() {
      if (this.status !== 'running') return;
      this.setStatus('paused');
      this.onLog('INFO', 'Đã tạm dừng hàng đợi. Nhấn "Tiếp tục" để chạy tiếp.');
    }

    resume() {
      if (this.status !== 'paused') return;
      this.setStatus('running');
      this.onLog('INFO', 'Tiếp tục chạy hàng đợi...');
      const resolvers = this._pauseResolvers.splice(0);
      resolvers.forEach((fn) => fn());
    }

    stop() {
      if (!this.isRunning()) return;
      this.setStatus('stopping');
      if (this.abortController) {
        try {
          this.abortController.abort();
        } catch (_) {}
      }
      const resolvers = this._pauseResolvers.splice(0);
      resolvers.forEach((fn) => fn());
      this.onLog('ERR', 'Đã nhận lệnh DỪNG HẲN từ người dùng.');
    }

    async waitIfPaused() {
      if (this.status === 'stopping') {
        throw new Error('RUNNER_STOPPED');
      }
      if (this.status === 'paused') {
        await new Promise((resolve) => {
          this._pauseResolvers.push(resolve);
        });
      }
      if (this.status === 'stopping') {
        throw new Error('RUNNER_STOPPED');
      }
    }

    async delay(ms) {
      const total = Math.max(0, Number(ms) || 0);
      if (total === 0) return;

      const step = 150;
      let elapsed = 0;
      while (elapsed < total) {
        await this.waitIfPaused();
        const chunk = Math.min(step, total - elapsed);
        await new Promise((resolve) => setTimeout(resolve, chunk));
        elapsed += chunk;
      }
      await this.waitIfPaused();
    }

    buildHeaders() {
      const headers = {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      };
      const auth = this.getAuth();
      if (auth) {
        headers.Authorization = auth.toLowerCase().startsWith('bearer ')
          ? auth
          : `Bearer ${auth}`;
      }
      return headers;
    }

    /**
     * Gọi API có hỗ trợ retry (429 / 5xx / lỗi mạng) và AbortController để dừng ngay lập tức.
     */
    async fetchApi(method, pathOrUrl, body = null, opts = {}) {
      const maxRetries = opts.maxRetries ?? this.config.defaults.maxRetries;
      const retryDelayMs = opts.retryDelayMs ?? this.config.defaults.retryDelayMs;
      const apiBase = (this.getApiBase() || location.origin).replace(/\/+$/, '');
      const url = /^https?:\/\//i.test(pathOrUrl)
        ? pathOrUrl
        : `${apiBase}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;

      let lastErr = null;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (this.status === 'stopping') {
          throw new Error('RUNNER_STOPPED');
        }

        const controller = new AbortController();
        this.abortController = controller;
        const timeoutId = setTimeout(
          () => controller.abort(),
          this.config.defaults.timeoutMs
        );

        try {
          const fetchOpts = {
            method: method.toUpperCase(),
            headers: this.buildHeaders(),
            signal: controller.signal
          };

          if (method.toUpperCase() !== 'GET' && body !== null && body !== undefined) {
            fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
          }

          const res = await fetch(url, fetchOpts);
          clearTimeout(timeoutId);

          const rawText = await res.text();
          let data = null;
          try {
            data = rawText ? JSON.parse(rawText) : null;
          } catch (_) {
            data = rawText;
          }

          if (res.ok) {
            return { ok: true, status: res.status, data, rawText, url };
          }

          // Retry khi gặp rate-limit (429) hoặc lỗi server (5xx)
          if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
            this.onLog(
              'INFO',
              `HTTP ${res.status} — thử lại lần ${attempt + 1}/${maxRetries}...`
            );
            await this.delay(retryDelayMs * (attempt + 1));
            continue;
          }

          return { ok: false, status: res.status, data, rawText, url };
        } catch (err) {
          clearTimeout(timeoutId);
          if (this.status === 'stopping') {
            throw new Error('RUNNER_STOPPED');
          }
          lastErr = err;
          if (attempt < maxRetries) {
            this.onLog(
              'INFO',
              `Lỗi mạng (${err.message}) — thử lại lần ${attempt + 1}/${maxRetries}...`
            );
            await this.delay(retryDelayMs * (attempt + 1));
            continue;
          }
        }
      }

      throw lastErr || new Error('Request failed');
    }

    /**
     * Tải danh sách Session & Progress chi tiết của khóa học
     */
    async loadSessions(courseId) {
      if (!courseId) {
        throw new Error('Không tìm thấy courseId. Hãy mở một khóa học trên Rikkei LMS.');
      }

      this.onLog('INFO', `Đang tải danh sách Session của khóa ${courseId}...`);

      const sessionsPath = this.config.known.getCourseSessions(courseId);
      const detailPath = this.config.known.getCourseProgressDetail(courseId);

      const detailRequest = this.fetchApi('GET', detailPath, null, { maxRetries: 1 }).catch(() => ({
        ok: false,
        status: 0,
        data: null
      }));
      const sessionsRequest = this.fetchApi('GET', sessionsPath, null, { maxRetries: 1 }).catch(() => ({
        ok: false,
        status: 0,
        data: null
      }));

      const detailRes = await detailRequest;
      let sessions = detailRes.ok
        ? this.config.normalizeSessions(detailRes.data)
        : [];
      const hasLessonsInDetail = sessions.some((s) => s.lessons.length > 0);

      // Không đợi endpoint dự phòng khi endpoint chi tiết đã có bài học.
      let sessionsRes = null;
      if (!detailRes.ok || !sessions.length || !hasLessonsInDetail) {
        sessionsRes = await sessionsRequest;
      }

      if (!detailRes.ok && !sessionsRes?.ok) {
        throw new Error(
          `Không thể tải sessions (HTTP ${detailRes.status || sessionsRes?.status}). Hãy kiểm tra Bearer Token.`
        );
      }

      // Ưu tiên /progress/courses/{courseId}/detail vì API này trả về đầy đủ sessions + lessons + components
      if ((!sessions.length || !hasLessonsInDetail) && sessionsRes?.ok) {
        const fallbackSessions = this.config.normalizeSessions(sessionsRes.data);
        if (fallbackSessions.some((s) => s.lessons.length > 0) || !sessions.length) {
          sessions = fallbackSessions;
        }
      }

      const progressMap = detailRes?.ok
        ? this.config.extractProgressMap(detailRes.data)
        : new Map();

      let totalLessons = 0;
      for (const session of sessions) {
        for (const lesson of session.lessons) {
          totalLessons++;
          const prog = progressMap.get(lesson.id);
          if (prog) {
            lesson.isCompleted = lesson.isCompleted || prog.isCompleted;
            lesson.videoCompleted = lesson.videoCompleted || prog.videoCompleted;
            lesson.readingCompleted = lesson.readingCompleted || prog.readingCompleted;
            lesson.quizCompleted = lesson.quizCompleted || prog.quizCompleted;
            if (!lesson.quizId && prog.quizId) {
              lesson.quizId = prog.quizId;
            }
          }
        }
      }

      this.onLog(
        'OK',
        `Đã tải ${sessions.length} Session (${totalLessons} bài học).`
      );
      return sessions;
    }

    /**
     * Chạy Auto Bypass tuần tự cho danh sách lessons
     */
    async runSession(lessons, options = {}) {
      if (this.isRunning()) {
        this.onLog('INFO', 'Runner đang chạy rồi.');
        return;
      }

      const courseId = options.courseId || '';
      const delayMs = Number(options.delayMs ?? this.config.defaults.delayMs);
      const skipCompleted = Boolean(options.skipCompleted);

      if (!Array.isArray(lessons) || lessons.length === 0) {
        this.onLog('ERR', 'Không có bài học nào để chạy.');
        return;
      }

      this.setStatus('running');
      const total = lessons.length;
      let doneCount = 0;
      let okLessons = 0;
      let skippedLessons = 0;
      let errorLessons = 0;

      this.onLog(
        'INFO',
        `Bắt đầu Auto Bypass ${total} bài học (delay: ${delayMs}ms)...`
      );
      this.onProgress(0, total, `Chuẩn bị chạy ${total} bài học...`);

      try {
        for (let i = 0; i < lessons.length; i++) {
          await this.waitIfPaused();

          const lesson = lessons[i];
          const indexLabel = `${i + 1}/${total}`;
          const shortTitle = lesson.title || `Lesson ${lesson.id.slice(-6)}`;

          this.onProgress(
            i,
            total,
            `Lesson ${indexLabel} - Đang xử lý: ${shortTitle}`
          );

          if (skipCompleted && lesson.isCompleted) {
            skippedLessons++;
            doneCount++;
            this.onLog('SKIP', `[${indexLabel}] "${shortTitle}" đã hoàn thành — bỏ qua.`);
            this.onProgress(doneCount, total, `Lesson ${indexLabel} - Đã bỏ qua`);
            continue;
          }

          this.onLog('INFO', `--- [${indexLabel}] ${shortTitle} (${lesson.id}) ---`);

          const ctx = {
            courseId,
            sessionId: lesson.sessionId || '',
            lessonId: lesson.id,
            quizId: lesson.quizId || '',
            videoDuration: lesson.videoDuration || 0,
            lessonProgress: null,
            answers: []
          };

          let lessonHadError = false;

          // -------------------------------------------------------------------
          // BƯỚC 0: Kiểm tra tiến độ bài học để lấy thêm quizId / duration / metadata
          // -------------------------------------------------------------------
          try {
            const progRes = await this.fetchApi(
              'GET',
              this.config.known.getLessonProgress(lesson.id)
            );
            if (progRes.ok && progRes.data) {
              ctx.lessonProgress = progRes.data;
              const meta = this.config.extractLessonMetaFromProgress(progRes.data);
              if (meta.quizId && !ctx.quizId) {
                ctx.quizId = meta.quizId;
              }
              if (meta.videoDuration && !ctx.videoDuration) {
                ctx.videoDuration = meta.videoDuration;
              }
            }
          } catch (e) {
            if (e.message === 'RUNNER_STOPPED') throw e;
          }

          // -------------------------------------------------------------------
          // BƯỚC 1: Mở bài học (POST /v1/student/progress/lessons/{lessonId}/open)
          // -------------------------------------------------------------------
          try {
            const openRes = await this.fetchApi(
              'POST',
              this.config.known.openLesson(lesson.id),
              {}
            );
            if (openRes.ok) {
              this.onLog('OK', `Bước 1 (Open Lesson): HTTP ${openRes.status}`);
            } else {
              lessonHadError = true;
              this.onLog('ERR', `Bước 1 (Open Lesson): HTTP ${openRes.status}`);
            }
          } catch (e) {
            if (e.message === 'RUNNER_STOPPED') throw e;
            lessonHadError = true;
            this.onLog('ERR', `Bước 1 (Open Lesson): ${e.message}`);
          }

          await this.delay(delayMs);

          // -------------------------------------------------------------------
          // BƯỚC 2: Video (POST /v1/student/progress/lessons/{lessonId}/video)
          // Tự động gửi watchPercent: 100 và dò đáp án cho các câu hỏi trong video (tối đa 4 lượt)
          // -------------------------------------------------------------------
          const videoCfg = this.config.bypass.videoComplete;
          if (!videoCfg || !videoCfg.enabled || !videoCfg.pathTemplate) {
            this.onLog(
              'SKIP',
              'Bước 2 (Video): Chưa bật/cấu hình schema trong endpoints.config.js — bỏ qua.'
            );
          } else {
            try {
              const lessonObj = ctx.lessonProgress?.data?.lesson || {};
              const progVideo = ctx.lessonProgress?.data?.progress?.components?.video || {};
              const videoQuestions = Array.isArray(lessonObj.video?.questions)
                ? lessonObj.video.questions
                : [];
              const videoUrl = this.config.buildUrl(
                this.getApiBase(),
                videoCfg.pathTemplate,
                ctx
              );

              if (progVideo.done) {
                this.onLog('SKIP', 'Bước 2 (Video): Đã hoàn thành từ trước.');
              } else if (videoQuestions.length === 0) {
                ctx.videoAnswers = [];
                const payload = videoCfg.buildPayload(ctx);
                const videoRes = await this.fetchApi(
                  videoCfg.method || 'POST',
                  videoUrl,
                  payload
                );
                if (videoRes.ok) {
                  this.onLog('OK', `Bước 2 (Video): watchPercent=100 (HTTP ${videoRes.status})`);
                } else {
                  lessonHadError = true;
                  this.onLog('ERR', `Bước 2 (Video): HTTP ${videoRes.status}`);
                }
              } else {
                const correctSet = new Set(
                  Array.isArray(progVideo.correctQuestionIds)
                    ? progVideo.correctQuestionIds.map(String)
                    : []
                );
                const maxOpts = Math.max(
                  1,
                  ...videoQuestions.map((q) => (Array.isArray(q.options) ? q.options.length : 0))
                );

                let videoDone = false;
                for (let optIdx = 0; optIdx < maxOpts; optIdx++) {
                  const batchAnswers = [];
                  for (const q of videoQuestions) {
                    const qid = String(q._id || q.id || '');
                    if (!qid || correctSet.has(qid)) continue;
                    const opts = Array.isArray(q.options) ? q.options : [];
                    const chosen = opts[optIdx];
                    if (chosen) {
                      batchAnswers.push({
                        questionId: qid,
                        selectedOptionIds: [String(chosen._id || chosen.id)]
                      });
                    }
                  }

                  // Nếu tất cả câu hỏi đã đúng nhưng watchPercent chưa đủ 100
                  ctx.videoAnswers = batchAnswers;
                  const payload = videoCfg.buildPayload(ctx);
                  const videoRes = await this.fetchApi(
                    videoCfg.method || 'POST',
                    videoUrl,
                    payload
                  );

                  if (!videoRes.ok) {
                    lessonHadError = true;
                    const errMsg = Array.isArray(videoRes.data?.message)
                      ? videoRes.data.message.join('; ')
                      : videoRes.data?.message || '';
                    this.onLog(
                      'ERR',
                      `Bước 2 (Video lượt ${optIdx + 1}): HTTP ${videoRes.status}${errMsg ? ` — ${errMsg}` : ''}`
                    );
                    break;
                  }

                  const resVideo =
                    videoRes.data?.data?.components?.video ||
                    videoRes.data?.data?.progress?.components?.video ||
                    videoRes.data?.components?.video ||
                    {};
                  if (Array.isArray(resVideo.correctQuestionIds)) {
                    resVideo.correctQuestionIds.forEach((id) => correctSet.add(String(id)));
                  }

                  videoDone = Boolean(resVideo.done) || correctSet.size >= videoQuestions.length;
                  if (videoDone) {
                    this.onLog(
                      'OK',
                      `Bước 2 (Video): Hoàn tất 100% + đúng ${correctSet.size}/${videoQuestions.length} câu (lượt ${optIdx + 1}).`
                    );
                    break;
                  }

                  await this.delay(Math.min(delayMs, 700));
                }

                if (!videoDone && !lessonHadError) {
                  this.onLog(
                    'INFO',
                    `Bước 2 (Video): Đã gửi watchPercent=100, đúng ${correctSet.size}/${videoQuestions.length} câu.`
                  );
                }
              }
            } catch (e) {
              if (e.message === 'RUNNER_STOPPED') throw e;
              lessonHadError = true;
              this.onLog('ERR', `Bước 2 (Video): ${e.message}`);
            }
            await this.delay(delayMs);
          }

          // -------------------------------------------------------------------
          // BƯỚC 3: Bài đọc (POST /v1/student/progress/lessons/{lessonId}/reading)
          // -------------------------------------------------------------------
          const aiCfg = this.getAiConfig();
          const readingCfg = this.config.bypass.readingComplete;
          let readingPassed = Boolean(
            ctx.lessonProgress?.data?.progress?.components?.reading?.done
          );
          if (!readingCfg || !readingCfg.enabled || !readingCfg.pathTemplate) {
            this.onLog(
              'SKIP',
              'Bước 3 (Bài đọc): Chưa bật/cấu hình schema trong endpoints.config.js — bỏ qua.'
            );
          } else {
            try {
              const lessonObj = ctx.lessonProgress?.data?.lesson || {};
              const progReading = ctx.lessonProgress?.data?.progress?.components?.reading || {};
              const readingQuestions = Array.isArray(lessonObj.reading?.questions)
                ? lessonObj.reading.questions
                : [];

              if (progReading.done) {
                readingPassed = true;
                this.onLog('SKIP', 'Bước 3 (Bài đọc): Đã hoàn thành từ trước.');
              } else if (readingQuestions.length > 0 && (!aiCfg.enabled || !aiCfg.apiKey)) {
                this.onLog(
                  'SKIP',
                  `Bước 3 (Bài đọc): Có ${readingQuestions.length} câu hỏi tự luận (AI chấm điểm) — hãy nhập Google AI API Key để tự giải.`
                );
              } else {
                if (readingQuestions.length > 0 && window.RikkeiAISolver) {
                  this.onLog(
                    'INFO',
                    `Bước 3 (Bài đọc): Đang đọc tài liệu & nhờ Gemini (${aiCfg.model}) giải ${readingQuestions.length} câu...`
                  );
                  if (lessonObj.reading?.htmlUrl && !ctx.readingText) {
                    ctx.readingText = await window.RikkeiAISolver.fetchReadingText(
                      lessonObj.reading.htmlUrl
                    );
                  }
                  ctx.readingAnswers = await window.RikkeiAISolver.solveReading({
                    apiKey: aiCfg.apiKey,
                    model: aiCfg.model,
                    lessonTitle: shortTitle,
                    readingText: ctx.readingText || '',
                    questions: readingQuestions
                  });
                } else {
                  ctx.readingAnswers = [];
                }

                const readingUrl = this.config.buildUrl(
                  this.getApiBase(),
                  readingCfg.pathTemplate,
                  ctx
                );
                const payload =
                  typeof readingCfg.buildPayload === 'function'
                    ? readingCfg.buildPayload(ctx)
                    : {};
                const readingRes = await this.fetchApi(
                  readingCfg.method || 'POST',
                  readingUrl,
                  payload
                );
                if (readingRes.ok) {
                  const resReading =
                    readingRes.data?.data?.progress?.components?.reading ||
                    readingRes.data?.data?.components?.reading ||
                    readingRes.data?.components?.reading ||
                    {};
                  readingPassed = Boolean(resReading.done);
                  const scoreInfo =
                    resReading.aiAverageScore !== undefined
                      ? `, aiScore=${resReading.aiAverageScore}`
                      : '';
                  this.onLog(
                    'OK',
                    `Bước 3 (Bài đọc): HTTP ${readingRes.status} (${ctx.readingAnswers.length} câu, done=${readingPassed}${scoreInfo})`
                  );
                } else {
                  lessonHadError = true;
                  const errMsg = Array.isArray(readingRes.data?.message)
                    ? readingRes.data.message.join('; ')
                    : readingRes.data?.message || '';
                  this.onLog(
                    'ERR',
                    `Bước 3 (Bài đọc): HTTP ${readingRes.status}${errMsg ? ` — ${errMsg}` : ''}`
                  );
                }
              }
            } catch (e) {
              if (e.message === 'RUNNER_STOPPED') throw e;
              lessonHadError = true;
              this.onLog('ERR', `Bước 3 (Bài đọc): ${e.message}`);
            }
            await this.delay(delayMs);
          }

          // -------------------------------------------------------------------
          // BƯỚC 4: Trắc nghiệm (GET /v1/student/quizzes/{quizId} -> POST /progress/lessons/{lessonId}/quiz)
          // -------------------------------------------------------------------
          const progQuiz = ctx.lessonProgress?.data?.progress?.components?.quiz || {};
          const readingRequired = Boolean(
            ctx.lessonProgress?.data?.lesson?.completionSettings?.reading?.isRequired
          );
          if (progQuiz.done) {
            this.onLog(
              'SKIP',
              `Bước 4 (Trắc nghiệm): Đã hoàn thành từ trước (bestScore=${progQuiz.bestScore ?? 100}).`
            );
          } else if (readingRequired && !readingPassed) {
            this.onLog(
              'SKIP',
              'Bước 4 (Trắc nghiệm): Bỏ qua gọi Gemini vì Bài đọc chưa đạt (tránh lỗi 403).'
            );
          } else if (!ctx.quizId) {
            this.onLog('SKIP', 'Bước 4 (Trắc nghiệm): Bài học không có quizId.');
          } else {
            try {
              const quizRes = await this.fetchApi(
                'GET',
                this.config.known.getQuiz(ctx.quizId)
              );

              if (!quizRes.ok) {
                lessonHadError = true;
                this.onLog(
                  'ERR',
                  `Bước 4 (GET Quiz ${ctx.quizId}): HTTP ${quizRes.status}`
                );
              } else {
                const quizData = quizRes.data?.data ?? quizRes.data ?? {};
                const parsed = this.config.extractQuizAnswers(quizRes.data);
                ctx.answers = parsed.answers;

                if (parsed.foundAnswersCount === 0) {
                  if (aiCfg.enabled && aiCfg.apiKey && window.RikkeiAISolver) {
                    const lessonObj = ctx.lessonProgress?.data?.lesson || {};
                    if (lessonObj.reading?.htmlUrl && !ctx.readingText) {
                      ctx.readingText = await window.RikkeiAISolver.fetchReadingText(
                        lessonObj.reading.htmlUrl
                      );
                    }
                    this.onLog(
                      'INFO',
                      `Bước 4 (Quiz): Đang nhờ Gemini (${aiCfg.model}) giải ${parsed.totalQuestions} câu trắc nghiệm...`
                    );
                    ctx.answers = await window.RikkeiAISolver.solveQuiz({
                      apiKey: aiCfg.apiKey,
                      model: aiCfg.model,
                      lessonTitle: shortTitle,
                      readingText: ctx.readingText || '',
                      questions: quizData.questions || []
                    });
                    this.onLog(
                      'OK',
                      `Bước 4 (Quiz): Gemini đã chọn đáp án cho ${ctx.answers.length}/${parsed.totalQuestions} câu.`
                    );
                  } else {
                    const maxAttempts = quizData.maxAttempts ?? '?';
                    const passThreshold = quizData.passThreshold ?? '?';
                    this.onLog(
                      'SKIP',
                      `Bước 4 (Quiz ${ctx.quizId}): Server ẩn đáp án (${parsed.totalQuestions} câu, pass=${passThreshold}%, maxAttempts=${maxAttempts}) — hãy nhập Google AI API Key để tự giải.`
                    );
                  }
                } else {
                  this.onLog(
                    'OK',
                    `Bước 4 (Quiz ${ctx.quizId}): Đã dò được ${parsed.foundAnswersCount}/${parsed.totalQuestions} đáp án.`
                  );
                }

                if (ctx.answers && ctx.answers.length > 0) {
                  const quizCfg = this.config.bypass.quizSubmit;
                  if (!quizCfg || !quizCfg.enabled || !quizCfg.pathTemplate) {
                    this.onLog(
                      'SKIP',
                      'Bước 4 (Submit Quiz): Chưa bật schema quizSubmit trong endpoints.config.js — bỏ qua nộp bài.'
                    );
                  } else {
                    await this.delay(Math.min(delayMs, 800));
                    const submitUrl = this.config.buildUrl(
                      this.getApiBase(),
                      quizCfg.pathTemplate,
                      ctx
                    );
                    const payload =
                      typeof quizCfg.buildPayload === 'function'
                        ? quizCfg.buildPayload(ctx)
                        : {};
                    const submitRes = await this.fetchApi(
                      quizCfg.method || 'POST',
                      submitUrl,
                      payload
                    );
                    if (submitRes.ok) {
                      const resQuiz =
                        submitRes.data?.data?.progress?.components?.quiz ||
                        submitRes.data?.data?.components?.quiz ||
                        submitRes.data?.data ||
                        {};
                      const score = resQuiz.score ?? resQuiz.bestScore ?? '?';
                      const done = resQuiz.done ?? resQuiz.passed ?? '?';
                      this.onLog(
                        'OK',
                        `Bước 4 (Submit Quiz): HTTP ${submitRes.status} (score=${score}, done=${done})`
                      );
                    } else {
                      lessonHadError = true;
                      const errMsg = Array.isArray(submitRes.data?.message)
                        ? submitRes.data.message.join('; ')
                        : submitRes.data?.message || '';
                      this.onLog(
                        'ERR',
                        `Bước 4 (Submit Quiz): HTTP ${submitRes.status}${errMsg ? ` — ${errMsg}` : ''}`
                      );
                    }
                  }
                }
              }
            } catch (e) {
              if (e.message === 'RUNNER_STOPPED') throw e;
              lessonHadError = true;
              this.onLog('ERR', `Bước 4 (Trắc nghiệm): ${e.message}`);
            }
          }

          doneCount++;
          if (lessonHadError) {
            errorLessons++;
          } else {
            okLessons++;
          }

          this.onProgress(
            doneCount,
            total,
            `Hoàn tất Lesson ${indexLabel} (${doneCount}/${total})`
          );

          if (i < lessons.length - 1) {
            await this.delay(delayMs);
          }
        }

        this.onLog(
          'OK',
          `Hoàn tất hàng đợi! Thành công: ${okLessons} | Bỏ qua: ${skippedLessons} | Lỗi: ${errorLessons}`
        );
        this.onProgress(total, total, `Hoàn tất ${total}/${total} bài học`);
      } catch (err) {
        if (err.message === 'RUNNER_STOPPED') {
          this.onProgress(doneCount, total, `Đã dừng tại ${doneCount}/${total}`);
        } else {
          this.onLog('ERR', `Lỗi Runner: ${err.message}`);
        }
      } finally {
        this.abortController = null;
        this.setStatus('idle');
      }
    }
  }

  window.RikkeiBypassRunner = RikkeiBypassRunner;
})();
