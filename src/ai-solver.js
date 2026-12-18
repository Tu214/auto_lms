/**
 * Rikkei LMS Session Auto-Bypass — Google AI (Gemini) Solver (ISOLATED World)
 * Gọi background.js để tải tài liệu bài đọc (reading.html) và gọi Google Gemini API
 * sinh đáp án chuẩn cho Bài đọc (AI Grading) và Trắc nghiệm (Quiz).
 */
(function () {
  'use strict';

  const sendRuntimeMessage = (payload) =>
    new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(payload, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(response || { ok: false, error: 'Empty response from background' });
        });
      } catch (err) {
        reject(err);
      }
    });

  const stripHtml = (html, maxChars = 24000) => {
    if (!html) return '';
    try {
      const doc = new DOMParser().parseFromString(String(html), 'text/html');
      doc.querySelectorAll('script, style, svg, noscript').forEach((n) => n.remove());
      const text = (doc.body?.innerText || doc.body?.textContent || '')
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      return text.slice(0, maxChars);
    } catch (_) {
      return String(html)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxChars);
    }
  };

  const parseJsonLoose = (text) => {
    if (!text) return null;
    const cleaned = String(text)
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start !== -1 && end > start) {
        return JSON.parse(cleaned.slice(start, end + 1));
      }
      throw new Error('Không thể parse JSON từ Google AI.');
    }
  };

  window.RikkeiAISolver = {
    async listModels(apiKey) {
      const res = await sendRuntimeMessage({ type: 'GEMINI_LIST_MODELS', apiKey });
      if (!res.ok) {
        throw new Error(res.error || 'Không thể tải danh sách model Gemini.');
      }
      return res.models || [];
    },

    async fetchReadingText(htmlUrl) {
      if (!htmlUrl) return '';
      const res = await sendRuntimeMessage({ type: 'FETCH_TEXT', url: htmlUrl });
      if (!res.ok || !res.text) return '';
      return stripHtml(res.text, 24000);
    },

    /**
     * Giải toàn bộ câu hỏi tự luận Bài đọc (Reading) dựa trên tài liệu HTML
     */
    async solveReading({ apiKey, model, lessonTitle, readingText, questions }) {
      const qList = (questions || []).map((q, idx) => ({
        index: idx + 1,
        questionId: String(q._id || q.id || ''),
        question: stripHtml(q.content || '', 2000)
      })).filter((q) => Boolean(q.questionId));

      if (!qList.length) return [];

      const prompt = [
        `Bạn là trợ giảng xuất sắc môn học trên hệ thống Rikkei LMS.`,
        `Nhiệm vụ: Trả lời CHÍNH XÁC, ĐẦY ĐỦ, RÕ RÀNG bằng tiếng Việt cho từng câu hỏi bài đọc dưới đây để đạt điểm cao (90-100/100) khi hệ thống AI chấm tự động.`,
        `Yêu cầu bắt buộc:`,
        `- Dựa trực tiếp vào nội dung TÀI LIỆU BÀI ĐỌC bên dưới (trích dẫn đúng tên hàm, ví dụ, số liệu, bảng đo, công thức nếu đề hỏi).`,
        `- Trả lời thẳng vào trọng tâm từng ý của câu hỏi, trình bày mạch lạc bằng gạch đầu dòng ngắn gọn, KHÔNG chép lại đề bài.`,
        `- Chỉ trả về JSON hợp lệ theo đúng cấu trúc:`,
        `{"answers":[{"questionId":"...","textAnswer":"..."}]}`,
        ``,
        `TÊN BÀI HỌC: ${lessonTitle || ''}`,
        ``,
        `TÀI LIỆU BÀI ĐỌC:`,
        readingText || '(Không có tài liệu đính kèm — hãy trả lời dựa trên kiến thức chuẩn của môn học.)',
        ``,
        `DANH SÁCH CÂU HỎI (JSON):`,
        JSON.stringify(qList, null, 2)
      ].join('\n');

      const res = await sendRuntimeMessage({
        type: 'GEMINI_GENERATE',
        apiKey,
        model,
        prompt,
        temperature: 0.2
      });

      if (!res.ok) {
        throw new Error(res.error || 'Gemini API lỗi khi giải Bài đọc.');
      }

      const parsed = parseJsonLoose(res.text);
      const rawAnswers = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.answers)
          ? parsed.answers
          : Array.isArray(parsed?.data)
            ? parsed.data
            : [];

      const ansMap = new Map();
      rawAnswers.forEach((a) => {
        if (!a || typeof a !== 'object') return;
        const qid = String(a.questionId ?? a.id ?? a._id ?? '').trim();
        const txt = String(a.textAnswer ?? a.answer ?? a.text ?? a.content ?? '').trim();
        if (qid && txt) ansMap.set(qid, txt);
      });

      const finalAnswers = [];
      for (let i = 0; i < qList.length; i++) {
        const q = qList[i];
        let textAnswer = ansMap.get(q.questionId);
        // Fallback khớp theo thứ tự nếu Gemini trả đúng số câu nhưng đặt sai/thiếu questionId
        if (!textAnswer && rawAnswers.length === qList.length) {
          const item = rawAnswers[i];
          textAnswer =
            typeof item === 'string'
              ? item.trim()
              : String(item?.textAnswer ?? item?.answer ?? item?.text ?? item?.content ?? '').trim();
        }
        if (textAnswer) {
          finalAnswers.push({ questionId: q.questionId, textAnswer });
        }
      }

      if (finalAnswers.length < qList.length) {
        throw new Error(
          `Gemini chỉ trả về ${finalAnswers.length}/${qList.length} câu Bài đọc.`
        );
      }

      return finalAnswers;
    },

    /**
     * Giải toàn bộ câu hỏi Trắc nghiệm (Quiz) dựa trên tài liệu bài học & đề bài
     */
    async solveQuiz({ apiKey, model, lessonTitle, readingText, questions }) {
      const normalizedQs = (questions || []).map((q, idx) => {
        const questionId = String(q._id || q.id || '');
        const options = (q.options || q.answers || q.choices || []).map((opt) => ({
          optionId: String(opt._id || opt.id || opt.optionId || ''),
          content: stripHtml(opt.content || opt.text || opt.label || '', 1000)
        })).filter((o) => Boolean(o.optionId));

        return {
          index: idx + 1,
          questionId,
          type: q.type || 'SINGLE_CHOICE',
          question: stripHtml(q.content || '', 2500),
          options
        };
      }).filter((q) => Boolean(q.questionId) && q.options.length > 0);

      if (!normalizedQs.length) return [];

      const prompt = [
        `Bạn là chuyên gia giải bài trắc nghiệm khoa học máy tính & lập trình trên hệ thống Rikkei LMS.`,
        `Nhiệm vụ: Phân tích cẩn thận từng câu hỏi (tự trace từng dòng code nếu có đoạn mã) và chọn ĐÁP ÁN CHÍNH XÁC NHẤT từ danh sách options.`,
        `Yêu cầu bắt buộc:`,
        `- Với câu hỏi type="SINGLE_CHOICE", mảng "selectedOptionIds" chỉ được chứa ĐÚNG 1 optionId.`,
        `- Với câu hỏi type="MULTIPLE_CHOICE", mảng "selectedOptionIds" chứa tất cả optionId đúng.`,
        `- Bắt buộc dùng ĐÚNG chuỗi "questionId" và "optionId" từ đầu vào, không tự bịa ID.`,
        `- Chỉ trả về JSON hợp lệ theo đúng cấu trúc:`,
        `{"answers":[{"questionId":"...","selectedOptionIds":["..."]}]}`,
        ``,
        `TÊN BÀI HỌC: ${lessonTitle || ''}`,
        readingText ? `\nTÀI LIỆU THAM KHẢO CỦA BÀI HỌC:\n${readingText.slice(0, 14000)}` : '',
        ``,
        `DANH SÁCH CÂU HỎI TRẮC NGHIỆM (JSON):`,
        JSON.stringify(normalizedQs, null, 2)
      ].join('\n');

      const res = await sendRuntimeMessage({
        type: 'GEMINI_GENERATE',
        apiKey,
        model,
        prompt,
        temperature: 0.1
      });

      if (!res.ok) {
        throw new Error(res.error || 'Gemini API lỗi khi giải Trắc nghiệm.');
      }

      const parsed = parseJsonLoose(res.text);
      const rawAnswers = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.answers)
          ? parsed.answers
          : Array.isArray(parsed?.data)
            ? parsed.data
            : [];
      const ansMap = new Map();
      rawAnswers.forEach((a) => {
        if (!a || typeof a !== 'object') return;
        const qid = String(a.questionId ?? a.id ?? a._id ?? '').trim();
        const ids = Array.isArray(a.selectedOptionIds)
          ? a.selectedOptionIds.map(String)
          : Array.isArray(a.optionIds)
            ? a.optionIds.map(String)
            : a.optionId || a.selectedOptionId
              ? [String(a.optionId || a.selectedOptionId)]
              : [];
        if (qid && ids.length) ansMap.set(qid, ids);
      });

      const validated = [];
      for (const q of normalizedQs) {
        const validIds = new Set(q.options.map((o) => o.optionId));
        let picked = (ansMap.get(q.questionId) || []).filter((id) => validIds.has(id));
        if (q.type === 'SINGLE_CHOICE' && picked.length > 1) {
          picked = [picked[0]];
        }
        if (picked.length > 0) {
          validated.push({
            questionId: q.questionId,
            answerIds: picked,
            answerId: picked[0]
          });
        }
      }

      if (validated.length < normalizedQs.length) {
        throw new Error(
          `Gemini chỉ giải hợp lệ ${validated.length}/${normalizedQs.length} câu Quiz — dừng nộp để tránh mất lượt.`
        );
      }

      return validated;
    }
  };
})();
