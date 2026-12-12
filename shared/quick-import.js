/* =========================================================================
   STUDY HUB — NHẬP ĐỀ NHANH (DÁN VĂN BẢN HOẶC JSON + XUẤT FILE questions.js)
   ========================================================================= */
(function initQuickQuestionImporter() {
  var data = window.SUBJECT_DATA;
  if (!data) return;

  var STORAGE_KEY = "studyhub_custom_q_" + data.id;

  // Load saved custom questions from localStorage before subject-app.js renders
  try {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      var parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0 && (!data.questions || data.questions.length === 0)) {
        data.questions = parsed;
      }
    }
  } catch (e) {}

  function parseQuestionsText(raw) {
    var text = String(raw || "").trim();
    if (!text) return [];

    // 1. Try JSON array first
    if (text[0] === "[") {
      try {
        var arr = JSON.parse(text);
        if (Array.isArray(arr)) return arr;
      } catch (e) {}
    }

    // 2. Smart plain-text parser (supports Câu 1: ... A. ... B. ... C. ... D. ... Đáp án: A | Đ/S | TLN)
    var blocks = text.split(/(?=^\s*(?:Câu|Question)\s+\d+\s*[:.\)])/im).map(function(b) {
      return b.trim();
    }).filter(Boolean);

    if (blocks.length === 0) blocks = [text];

    var out = [];
    blocks.forEach(function(block) {
      var lines = block.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) return;

      // Strip "Câu X:" prefix
      lines[0] = lines[0].replace(/^(?:Câu|Question)\s+\d+\s*[:.\)]\s*/i, "");

      var explain = "";
      var ansLine = "";
      var bodyLines = [];
      lines.forEach(function(line) {
        if (/^(?:Giải thích|HD|Hướng dẫn)\s*[:\-]/i.test(line)) {
          explain = line.replace(/^(?:Giải thích|HD|Hướng dẫn)\s*[:\-]\s*/i, "");
        } else if (/^(?:Đáp án|ĐA|Answer|Ans)\s*[:\-]/i.test(line)) {
          ansLine = line.replace(/^(?:Đáp án|ĐA|Answer|Ans)\s*[:\-]\s*/i, "").trim();
        } else {
          bodyLines.push(line);
        }
      });

      // Check True/False sub-items a) ... b) ... c) ... d) ...
      var tfItems = [];
      var qParts = [];
      var optItems = [];
      bodyLines.forEach(function(line) {
        var mOpt = line.match(/^([A-D])\s*[\.)\-:]\s*(.+)$/i);
        var mTf = line.match(/^([a-d])\s*[\)\.]\s*(.+)$/);
        if (mOpt && line[0] === line[0].toUpperCase()) {
          optItems.push({ letter: mOpt[1].toUpperCase(), text: mOpt[2].trim() });
        } else if (mTf && line[0] === line[0].toLowerCase()) {
          tfItems.push({ key: mTf[1].toLowerCase(), raw: mTf[2].trim() });
        } else if (optItems.length === 0 && tfItems.length === 0) {
          qParts.push(line);
        }
      });

      var qText = qParts.join(" ").trim();
      if (!qText && bodyLines.length) qText = bodyLines[0];

      if (optItems.length >= 2) {
        var ansIdx = 0;
        var mAns = ansLine.match(/([A-D])/i);
        if (mAns) ansIdx = ["A", "B", "C", "D"].indexOf(mAns[1].toUpperCase());
        if (ansIdx < 0) ansIdx = 0;
        out.push({
          t: 0,
          type: "mcq",
          q: qText,
          o: optItems.map(function(x) { return x.text; }),
          a: ansIdx,
          e: explain
        });
      } else if (tfItems.length >= 2) {
        // Parse ansLine like "a-Đ, b-S, c-Đ, d-S" or "Đ S Đ S"
        var flags = [];
        var tokens = ansLine.match(/(?:Đúng|Sai|True|False|[ĐSTF])/gi) || [];
        tokens.forEach(function(tok) {
          flags.push(/^(?:Đ|Đúng|T|True)$/i.test(tok));
        });
        out.push({
          t: 1,
          type: "tf",
          q: qText,
          items: tfItems.map(function(it, idx) {
            var txt = it.raw;
            var truth = flags[idx] !== undefined ? flags[idx] : true;
            if (/\((?:Đ|Đúng|T|True)\)\s*$/i.test(txt)) {
              truth = true;
              txt = txt.replace(/\((?:Đ|Đúng|T|True)\)\s*$/i, "").trim();
            } else if (/\((?:S|Sai|F|False)\)\s*$/i.test(txt)) {
              truth = false;
              txt = txt.replace(/\((?:S|Sai|F|False)\)\s*$/i, "").trim();
            }
            return { text: txt, a: truth };
          }),
          e: explain
        });
      } else if (ansLine) {
        out.push({
          t: 2,
          type: "sa",
          q: qText,
          a: ansLine,
          e: explain
        });
      }
    });

    return out;
  }

  function applyImportedQuestions(list) {
    if (!Array.isArray(list) || !list.length) return;
    data.questions = list;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (e) {}

    if (typeof RAW_QUESTIONS !== "undefined") {
      RAW_QUESTIONS.length = 0;
      list.forEach(function(q, idx) {
        q.id = idx;
        RAW_QUESTIONS.push(q);
      });
    }
    var topTag = document.getElementById("topbarTag");
    if (topTag) topTag.textContent = list.length + " câu";
    if (typeof rebuildSearchCacheForCurrentQuestions === "function") rebuildSearchCacheForCurrentQuestions();
    if (typeof initQuiz === "function") initQuiz(false);
    if (typeof syncDesktopNavGrid === "function") syncDesktopNavGrid();
    if (typeof updateStats === "function") updateStats();
    if ((window.__STUDYHUB_EMBED === true || /[?&]embed=1(?:&|$)/.test(window.location.search))) {
      try { window.parent.postMessage({ type: "studyhub:progress" }, "*"); } catch (e) {}
    }
  }

  function downloadQuestionsJs(list) {
    var payload = "window.SUBJECT_DATA = " + JSON.stringify({
      id: data.id,
      title: data.title,
      tag: list.length + " câu",
      hubUrl: "../",
      topics: data.topics || ["Phần 1 · Trắc nghiệm", "Phần 2 · Đúng / Sai", "Phần 3 · Trả lời ngắn"],
      questions: list
    }, null, 2) + ";\n";

    var blob = new Blob([payload], { type: "application/javascript;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "questions.js";
    document.body.appendChild(a);
    a.click();
    setTimeout(function() {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 300);
  }

  function injectImportUI() {
    var sheetBody = document.querySelector("#settingsSheet .sheet-body");
    if (!sheetBody || document.getElementById("quickImportBlock")) return;

    var block = document.createElement("div");
    block.className = "s-block";
    block.id = "quickImportBlock";
    block.innerHTML =
      '<div class="s-label">Nhập đề nhanh (Văn bản hoặc JSON)</div>' +
      '<textarea id="quickImportInput" rows="5" placeholder="Dán đề dạng:\nCâu 1: Nội dung?\nA. Đáp án 1\nB. Đáp án 2\nC. Đáp án 3\nD. Đáp án 4\nĐáp án: A" ' +
        'style="width:100%;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:inherit;font-size:0.84rem;resize:vertical;"></textarea>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">' +
        '<button type="button" class="choice-btn active" id="quickImportApplyBtn">Nạp vào bài làm</button>' +
        '<button type="button" class="choice-btn" id="quickImportDownloadBtn">Tải questions.js</button>' +
      '</div>';

    sheetBody.appendChild(block);

    var inputEl = document.getElementById("quickImportInput");
    document.getElementById("quickImportApplyBtn").addEventListener("click", function() {
      var parsed = parseQuestionsText(inputEl.value);
      if (!parsed.length) {
        if (typeof showToast === "function") showToast("Không nhận diện được câu hỏi — kiểm tra lại định dạng");
        return;
      }
      applyImportedQuestions(parsed);
      if (typeof showToast === "function") showToast("Đã nạp " + parsed.length + " câu vào " + data.title);
    });

    document.getElementById("quickImportDownloadBtn").addEventListener("click", function() {
      var parsed = inputEl.value.trim() ? parseQuestionsText(inputEl.value) : (data.questions || []);
      if (!parsed.length) {
        if (typeof showToast === "function") showToast("Chưa có câu hỏi để xuất file");
        return;
      }
      downloadQuestionsJs(parsed);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectImportUI);
  } else {
    injectImportUI();
  }
})();
