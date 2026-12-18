/**
 * Rikkei LMS Session Auto-Bypass — Centralized API Endpoints & Payload Config
 *
 * HƯỚNG DẪN CẬP NHẬT SAU KHI SNIFF:
 * 1. Mở tab [API Sniffer] trên Floating Panel trong trang Rikkei LMS.
 * 2. Thực hiện thao tác thật 1 lần cho Video / Bài đọc / Trắc nghiệm.
 * 3. Bấm "Copy Schema" trên request POST/PUT/PATCH vừa bắt được.
 * 4. Dán `method`, `pathTemplate` và `buildPayload` vào 3 mục trong `bypass` bên dưới,
 *    sau đó đổi `enabled: true` rồi Reload Extension tại chrome://extensions.
 */
(function () {
  'use strict';

  const interpolate = (template, params) => {
    if (!template) return '';
    return template.replace(/\{(\w+)\}/g, (_, key) => {
      const val = params[key];
      return val !== undefined && val !== null ? encodeURIComponent(String(val)) : '';
    });
  };

  window.RIKKEI_ENDPOINTS_CONFIG = {
    // Cấu hình mặc định cho Queue Runner
    defaults: {
      delayMs: 1500,
      maxRetries: 2,
      retryDelayMs: 1200,
      timeoutMs: 15000
    },

    // =========================================================================
    // 1. KNOWN READ / OPEN ENDPOINTS (Đã xác định trên Rikkei LMS)
    // =========================================================================
    known: {
      getCourseSessions: (courseId) => `/v1/student/sessions/course/${encodeURIComponent(courseId)}`,
      getCourseProgressDetail: (courseId) => `/v1/student/progress/courses/${encodeURIComponent(courseId)}/detail`,
      getLessonProgress: (lessonId) => `/v1/student/progress/lessons/${encodeURIComponent(lessonId)}`,
      openLesson: (lessonId) => `/v1/student/progress/lessons/${encodeURIComponent(lessonId)}/open`,
      getQuiz: (quizId) => `/v1/student/quizzes/${encodeURIComponent(quizId)}`
    },

    // =========================================================================
    // 2. BYPASS ACTION ENDPOINTS (Điền schema thật sau khi sniff)
    //    Biến hỗ trợ trong pathTemplate: {courseId}, {sessionId}, {lessonId}, {quizId}, {contentId}
    // =========================================================================
    bypass: {
      /**
       * CHẶNG 1: HOÀN THÀNH VIDEO (Đã xác nhận từ API Sniffer)
       * Endpoint: POST /v1/student/progress/lessons/{lessonId}/video
       * Payload:  { watchPercent: 100, answers: [{ questionId, selectedOptionIds: [optId] }] }
       * Lưu ý: Backend yêu cầu trường `answers` luôn là mảng (kể cả rỗng `[]`).
       */
      videoComplete: {
        enabled: true,
        method: 'POST',
        pathTemplate: '/v1/student/progress/lessons/{lessonId}/video',
        buildPayload: (ctx) => ({
          watchPercent: 100,
          answers: Array.isArray(ctx.videoAnswers) ? ctx.videoAnswers : []
        })
      },

      /**
       * CHẶNG 2: HOÀN THÀNH BÀI ĐỌC (Đã xác nhận từ API Sniffer)
       * Endpoint: POST /v1/student/progress/lessons/{lessonId}/reading
       * Payload:  { answers: [{ questionId, textAnswer }] }
       */
      readingComplete: {
        enabled: true,
        method: 'POST',
        pathTemplate: '/v1/student/progress/lessons/{lessonId}/reading',
        buildPayload: (ctx) => ({
          answers: Array.isArray(ctx.readingAnswers) ? ctx.readingAnswers : []
        })
      },

      /**
       * CHẶNG 3: NỘP BÀI TRẮC NGHIỆM (Đã xác nhận từ API Sniffer)
       * Endpoint: POST /v1/student/progress/lessons/{lessonId}/quiz
       * Payload:  { answers: [{ questionId, selectedOptionIds: [optId] }] }
       */
      quizSubmit: {
        enabled: true,
        method: 'POST',
        pathTemplate: '/v1/student/progress/lessons/{lessonId}/quiz',
        buildPayload: (ctx) => ({
          answers: (ctx.answers || []).map((a) => ({
            questionId: a.questionId,
            selectedOptionIds:
              Array.isArray(a.answerIds) && a.answerIds.length > 0
                ? a.answerIds
                : a.answerId
                  ? [a.answerId]
                  : []
          }))
        })
      }
    },

    // Helper thay thế tham số vào pathTemplate
    buildUrl(apiBase, pathTemplate, params) {
      const base = (apiBase || location.origin).replace(/\/+$/, '');
      const path = interpolate(pathTemplate, params);
      if (!path) return '';
      if (/^https?:\/\//i.test(path)) return path;
      return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
    },

    // =========================================================================
    // 3. DATA NORMALIZERS (Xử lý linh hoạt nhiều schema trả về từ API)
    // =========================================================================

    /**
     * Chuẩn hóa danh sách Session & Lesson từ GET /v1/student/sessions/course/{courseId}
     */
    normalizeSessions(rawResponse) {
      const root = rawResponse?.data ?? rawResponse;
      const list = Array.isArray(root)
        ? root
        : root?.sessions || root?.items || root?.content || root?.records || [];

      if (!Array.isArray(list)) return [];

      return list.map((s, sIdx) => {
        const sessionId = String(s.id ?? s._id ?? s.sessionId ?? `session-${sIdx + 1}`);
        const sessionTitle =
          s.title || s.name || s.sessionName || `Session ${s.order ?? sIdx + 1}`;
        const rawLessons =
          s.lessons || s.items || s.lessonList || s.contents || s.units || [];

        const lessons = Array.isArray(rawLessons)
          ? rawLessons.map((l, lIdx) => {
              const lessonId = String(l.id ?? l._id ?? l.lessonId ?? '');
              const title = l.title || l.name || l.lessonName || `Lesson ${lIdx + 1}`;
              const quizId =
                l.quizId ||
                l.quiz?.id ||
                l.quiz?._id ||
                l.quizzes?.[0]?.id ||
                l.quizzes?.[0]?._id ||
                '';
              const isCompleted = Boolean(
                l.isCompleted ||
                  l.completed ||
                  l.status === 'COMPLETED' ||
                  l.status === 'DONE' ||
                  l.progress === 100 ||
                  l.progressPercent === 100
              );

              const comp = l.components || {};
              const videoDone = Boolean(comp.video?.done ?? l.videoCompleted);
              const readingDone = Boolean(comp.reading?.done ?? l.readingCompleted);
              const quizDone = Boolean(comp.quiz?.done ?? l.quizCompleted);

              return {
                id: lessonId,
                sessionId,
                title,
                status: l.status || '',
                quizId: quizId ? String(quizId) : '',
                videoDuration: Number(l.videoDuration || l.duration || l.video?.durationTime || 0),
                isCompleted,
                components: {
                  video: {
                    present: comp.video?.present ?? true,
                    required: comp.video?.required ?? true,
                    done: videoDone
                  },
                  reading: {
                    present: comp.reading?.present ?? true,
                    required: comp.reading?.required ?? true,
                    done: readingDone
                  },
                  quiz: {
                    present: comp.quiz?.present ?? true,
                    required: comp.quiz?.required ?? true,
                    done: quizDone
                  }
                },
                videoCompleted: videoDone,
                readingCompleted: readingDone,
                quizCompleted: quizDone,
                raw: l
              };
            }).filter((l) => Boolean(l.id))
          : [];

        return {
          id: sessionId,
          title: sessionTitle,
          status: s.status || '',
          completedLessonCount: Number(s.completedLessonCount ?? lessons.filter((l) => l.isCompleted).length),
          totalLessons: Number(s.totalLessons ?? lessons.length),
          lessons,
          raw: s
        };
      });
    },

    /**
     * Tạo map trạng thái tiến độ từ GET /v1/student/progress/courses/{courseId}/detail
     */
    extractProgressMap(rawDetail) {
      const map = new Map();
      const visit = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        const lid = node.lessonId || (node.videoCompleted !== undefined || node.readingCompleted !== undefined || node.quizCompleted !== undefined ? node.id || node._id : null);
        if (lid) {
          const isCompleted = Boolean(
            node.isCompleted ||
              node.completed ||
              node.status === 'COMPLETED' ||
              node.status === 'DONE' ||
              node.progress === 100 ||
              node.progressPercent === 100
          );
          map.set(String(lid), {
            isCompleted,
            videoCompleted: Boolean(node.videoCompleted ?? node.isVideoCompleted),
            readingCompleted: Boolean(node.readingCompleted ?? node.isReadingCompleted),
            quizCompleted: Boolean(node.quizCompleted ?? node.isQuizCompleted),
            quizId: node.quizId ? String(node.quizId) : '',
            raw: node
          });
        }
        Object.values(node).forEach((val) => {
          if (val && typeof val === 'object') visit(val);
        });
      };
      visit(rawDetail?.data ?? rawDetail);
      return map;
    },

    /**
     * Trích xuất quizId & metadata từ response của GET /v1/student/progress/lessons/{lessonId}
     */
    extractLessonMetaFromProgress(rawProgress) {
      const data = rawProgress?.data ?? rawProgress;
      if (!data || typeof data !== 'object') {
        return { quizId: '', videoDuration: 0, components: null };
      }
      const lesson = data.lesson || data;
      const progress = data.progress || data;
      const quizId =
        lesson.quizId ||
        data.quizId ||
        data.quiz?.id ||
        data.quiz?._id ||
        (Array.isArray(data.quizzes) && data.quizzes[0]
          ? data.quizzes[0].id || data.quizzes[0]._id
          : '') ||
        '';
      const videoDuration = Number(
        lesson.video?.durationTime || lesson.durationTime || data.videoDuration || 0
      );
      return {
        quizId: quizId ? String(quizId) : '',
        videoDuration,
        components: progress?.components || null
      };
    },

    extractQuizIdFromLessonProgress(rawProgress) {
      return this.extractLessonMetaFromProgress(rawProgress).quizId;
    },

    /**
     * Tự động dò đáp án đúng trong response của GET /v1/student/quizzes/{quizId}
     */
    extractQuizAnswers(rawQuiz) {
      const root = rawQuiz?.data ?? rawQuiz;
      const questions =
        root?.questions ||
        root?.items ||
        root?.quizQuestions ||
        (Array.isArray(root) ? root : []);

      if (!Array.isArray(questions) || questions.length === 0) {
        return {
          totalQuestions: 0,
          foundAnswersCount: 0,
          answers: [],
          schemaPreview: summarizeSchema(root)
        };
      }

      const answers = [];

      for (const q of questions) {
        const questionId = String(q.id ?? q._id ?? q.questionId ?? '');
        const options = q.options || q.answers || q.choices || [];
        const correctIds = [];
        let answerText = '';

        // 1. Dò cờ isCorrect / is_correct / correct trên từng option
        if (Array.isArray(options)) {
          for (const opt of options) {
            if (
              opt?.isCorrect === true ||
              opt?.is_correct === true ||
              opt?.correct === true ||
              opt?.isRight === true
            ) {
              const optId = opt.id ?? opt._id ?? opt.optionId ?? opt.value;
              if (optId !== undefined && optId !== null) correctIds.push(String(optId));
              if (!answerText && (opt.content || opt.text || opt.label)) {
                answerText = String(opt.content || opt.text || opt.label);
              }
            }
          }
        }

        // 2. Dò trường correctAnswer / correctOptionId / correctOptionIds ở cấp question
        if (correctIds.length === 0) {
          const directIds =
            q.correctOptionIds || q.correctAnswerIds || q.correct_option_ids;
          if (Array.isArray(directIds) && directIds.length > 0) {
            directIds.forEach((id) => correctIds.push(String(id)));
          } else {
            const single =
              q.correctOptionId ??
              q.correctAnswerId ??
              q.correctAnswer ??
              q.correct_answer ??
              q.rightAnswer;
            if (single !== undefined && single !== null && single !== '') {
              correctIds.push(String(single));
              answerText = String(single);
            }
          }
        }

        if (questionId && (correctIds.length > 0 || answerText)) {
          answers.push({
            questionId,
            answerIds: correctIds,
            answerId: correctIds[0] || '',
            answerText
          });
        }
      }

      return {
        totalQuestions: questions.length,
        foundAnswersCount: answers.length,
        answers,
        schemaPreview: summarizeSchema(questions[0])
      };
    }
  };

  function summarizeSchema(obj) {
    if (!obj || typeof obj !== 'object') return String(obj);
    if (Array.isArray(obj)) {
      return obj.length > 0 ? `[Array(${obj.length}): ${summarizeSchema(obj[0])}]` : '[]';
    }
    const keys = Object.keys(obj).slice(0, 12);
    const parts = keys.map((k) => {
      const v = obj[k];
      if (Array.isArray(v)) return `${k}: Array(${v.length})`;
      if (v && typeof v === 'object') return `${k}: {${Object.keys(v).slice(0, 5).join(', ')}}`;
      return `${k}: ${typeof v}`;
    });
    return `{ ${parts.join(', ')} }`;
  }
})();
