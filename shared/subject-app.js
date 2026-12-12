/* =========================================================================
       ⚡ CẤU HÌNH MẶC ĐỊNH (V14 · 112 CÂU CHUẨN BỘ GD&ĐT · 3 VIDEO NỀN)
       ========================================================================= */
    var IS_EMBEDDED = ((window.__STUDYHUB_EMBED === true || /[?&]embed=1(?:&|$)/.test(window.location.search)));
    if (IS_EMBEDDED) {
      document.documentElement.classList.add("is-embedded");
    }

    var APP_CONFIG = {
      DEFAULT_THEME: "shinkai",
      DEFAULT_FOCUS_MODE: true,
      ENABLE_EFFECTS: true,
      ENABLE_SOUND: true,
      AUTO_SAVE: true,
      STORAGE_KEY: "hoa12_polymer_chuanbo_112_v15",
      FALLBACK_KEY: "hoa12_polymer_2627_v12"
    };

    var THEME_META = {
      topography: { color: "#040712", effect: "none",       isVideo: false },
      fibers:     { color: "#05060b", effect: "none",       isVideo: false },
      shinkai:    { color: "#081120", effect: "none",       isVideo: false },
      cr7:        { color: "#050507", effect: "none",       isVideo: false }
    };

    var TOPIC_SHORT = [
      "P1A · Đại cương (TN)",
      "P1B · Đại cương (Đ/S)",
      "P1C · Đại cương (TLN)",
      "P2A · Vật liệu (TN)",
      "P2B · Vật liệu (Đ/S)",
      "P2C · Vật liệu (TLN)",
      "P3A · Ôn tập (TN)",
      "P3B · Ôn tập (Đ/S)",
      "P3C · Ôn tập (TLN)"
    ];

    var TYPE_FILTER_LABELS = {
      "type:mcq": "Phần I · TN (72)",
      "type:tf":  "Phần II · Đ/S (25)",
      "type:sa":  "Phần III · TLN (15)"
    };

    var SVG_STAR = '<svg class="svg-ic" style="width:17px;height:17px;" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';

    window.onerror = function(msg, url, line) {
      var c = document.getElementById("quizContainer");
      if (c) c.innerHTML = '<div class="question-card" style="color:#dc2626;font-weight:700;">Lỗi JS: ' + msg + ' (Dòng ' + line + ')</div>';
    };

    /* =========================================================================
       DỮ LIỆU 112 CÂU HỎI CHUẨN BỘ GD&ĐT (TRANG 112 - 133)
       ========================================================================= */
    var LETTERS = ["A", "B", "C", "D"];
    var TF_POINTS = [0, 0.1, 0.25, 0.5, 1.0];
    var RAW_QUESTIONS = (window.SUBJECT_PACKS && window.SUBJECT_PACKS["hoa12"]) ? window.SUBJECT_PACKS["hoa12"].questions : [];

    var SEARCH_CACHE = [];
    function rebuildSearchCacheForCurrentQuestions() {
      SEARCH_CACHE.length = 0;
      for (var _si = 0; _si < RAW_QUESTIONS.length; _si++) {
        var _sq = RAW_QUESTIONS[_si];
        var _sparts = [];
        if (_sq.qPre) _sparts.push(_sq.qPre);
        if (_sq.table && _sq.table.title) _sparts.push(_sq.table.title);
        if (_sq.img && _sq.img.caption) _sparts.push(_sq.img.caption);
        if (_sq.q) _sparts.push(_sq.q);
        if (_sq.type === "mcq" && Array.isArray(_sq.o)) _sparts.push(_sq.o.join(" "));
        else if (_sq.type === "tf" && Array.isArray(_sq.items)) {
          for (var _tj = 0; _tj < _sq.items.length; _tj++) _sparts.push(_sq.items[_tj].text || "");
        } else if (_sq.a !== undefined) {
          _sparts.push(String(_sq.a));
        }
        SEARCH_CACHE[_sq.id !== undefined ? _sq.id : _si] = normalizeText(_sparts.join(" "));
      }
    }
    for (var _i = 0; _i < RAW_QUESTIONS.length; _i++) {
      var _rq = RAW_QUESTIONS[_i];
      _rq.id = _i;
      var _extra = "";
      if (_rq.type === "mcq") _extra = _rq.o.join(" ");
      else if (_rq.type === "tf") {
        var _tparts = [];
        for (var _ti = 0; _ti < _rq.items.length; _ti++) _tparts.push(_rq.items[_ti].text);
        _extra = _tparts.join(" ");
      } else {
        _extra = String(_rq.a || "");
      }
      SEARCH_CACHE[_i] = (_rq.q + " " + _extra)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    }

    /* =========================================================================
       TRẠNG THÁI & THAM CHIẾU DOM
       ========================================================================= */
    var activeQuestions = [];
    var focusPool = [];
    var focusPoolPos = 0;
    var userState = {};
    var markedMap = {};
    var questionNotes = {};
    var examHistory = [];
    var isExamSubmitted = false;
    var currentTopic = "all";
    var currentMode = "instant";
    var currentStatus = "all";
    var focusMode = APP_CONFIG.DEFAULT_FOCUS_MODE;
    var effectsEnabled = APP_CONFIG.ENABLE_EFFECTS;
    var soundEnabled = APP_CONFIG.ENABLE_SOUND;
    var autoNextEnabled = true;
    var currentStreak = 0;
    var bestStreak = 0;

    var searchTimer = null;
    var saveTimer = null;
    var toastTimer = null;
    var autoNextTimer = null;
    var audioCtx = null;
    var audioUnlocked = false;
    var isUserScrolling = false;
    var scrollIdleTimer = null;
    var activeSheetId = null;
    var navGridBuiltForLen = -1;

    var els = {
      metaThemeColor: document.getElementById("metaThemeColor"),
      fxCanvas: document.getElementById("fxCanvas"),
      floatPop: document.getElementById("floatPop"),
      comboToast: document.getElementById("comboToast"),
      topbarTag: document.getElementById("topbarTag"),
      statProgress: document.getElementById("statProgress"),
      statCorrect: document.getElementById("statCorrect"),
      statWrong: document.getElementById("statWrong"),
      statScore: document.getElementById("statScore"),
      statStreak: document.getElementById("statStreak"),
      searchToggleBtn: document.getElementById("searchToggleBtn"),
      settingsOpenBtn: document.getElementById("settingsOpenBtn"),
      searchBar: document.getElementById("searchBar"),
      searchInput: document.getElementById("searchInput"),
      searchCloseBtn: document.getElementById("searchCloseBtn"),
      progressBar: document.getElementById("progressBar"),
      activeChips: document.getElementById("activeChips"),
      resultBanner: document.getElementById("resultBanner"),
      resultScoreBig: document.getElementById("resultScoreBig"),
      resultMeta: document.getElementById("resultMeta"),
      resultGrade: document.getElementById("resultGrade"),
      bannerRetryWrongBtn: document.getElementById("bannerRetryWrongBtn"),
      bannerResetBtn: document.getElementById("bannerResetBtn"),
      quizContainer: document.getElementById("quizContainer"),
      desktopHint: document.getElementById("desktopHint"),
      prevQBtn: document.getElementById("prevQBtn"),
      dockCenterBtn: document.getElementById("dockCenterBtn"),
      dockCenterText: document.getElementById("dockCenterText"),
      nextQBtn: document.getElementById("nextQBtn"),
      nextQText: document.getElementById("nextQText"),
      nextQIcon: document.getElementById("nextQIcon"),
      listMapBtn: document.getElementById("listMapBtn"),
      listMapText: document.getElementById("listMapText"),
      listRetryBtn: document.getElementById("listRetryBtn"),
      listTopBtn: document.getElementById("listTopBtn"),
      sheetBackdrop: document.getElementById("sheetBackdrop"),
      settingsSheet: document.getElementById("settingsSheet"),
      mapSheet: document.getElementById("mapSheet"),
      mapSheetTitle: document.getElementById("mapSheetTitle"),
      mapNextUnansweredBtn: document.getElementById("mapNextUnansweredBtn"),
      navGrid: document.getElementById("navGrid"),
      topicSelect: document.getElementById("topicSelect"),
      viewChips: document.getElementById("viewChips"),
      statusChips: document.getElementById("statusChips"),
      themeGrid: document.getElementById("themeGrid"),
      autoNextCheck: document.getElementById("autoNextCheck"),
      fxCheck: document.getElementById("fxCheck"),
      sfxCheck: document.getElementById("sfxCheck"),
      sheetShuffleBtn: document.getElementById("sheetShuffleBtn"),
      sheetResetBtn: document.getElementById("sheetResetBtn"),
      sheetRetryWrongBtn: document.getElementById("sheetRetryWrongBtn")
    };

    /* =========================================================================
       🎬 BỘ PHÁT VIDEO NỀN ĐA CHỦ ĐỀ (GIẢI MÃ LAZY -> BLOB URL + GIẢI PHÓNG RAM)
       ========================================================================= */
    function isVideoTheme(themeName) {
      return !!(THEME_META[themeName] && THEME_META[themeName].isVideo);
    }

    /* =========================================================================
       TIỆN ÍCH + NON-BLOCKING AUDIO + FLOAT POP
       ========================================================================= */
    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function normalizeText(str) {
      return String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    }

    function normalizeShortAns(str) {
      var s = String(str || "").trim().replace(/\s+/g, "").replace(/,/g, ".");
      if (!s) return "";
      var num = Number(s);
      if (!isNaN(num) && isFinite(num)) return String(num);
      return s.toLowerCase();
    }

    function isShortAnsMatch(userVal, correctVal) {
      var u = normalizeShortAns(userVal);
      if (!u) return false;
      return u === normalizeShortAns(correctVal);
    }

    function shuffleArray(arr) {
      var copy = arr.slice();
      for (var i = copy.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var temp = copy[i];
        copy[i] = copy[j];
        copy[j] = temp;
      }
      return copy;
    }

    function formatTime(sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
    }

    function openSheet(sheetEl) {
      closeAllSheets();
      if (!sheetEl) return;
      activeSheetId = sheetEl.id;
      if (sheetEl === els.mapSheet) {
        ensureNavGridBuilt();
        paintAllNavDots();
        els.mapSheetTitle.textContent = "Mục lục (" + activeQuestions.length + " câu)";
      }
      els.sheetBackdrop.classList.add("open");
      sheetEl.classList.add("open");
      document.body.style.overflow = "hidden";
    }

    function closeAllSheets() {
      activeSheetId = null;
      els.sheetBackdrop.classList.remove("open");
      els.settingsSheet.classList.remove("open");
      els.mapSheet.classList.remove("open");
      var aSheet = document.getElementById("analyticsSheet");
      var sSheet = document.getElementById("shortcutsSheet");
      if (aSheet) aSheet.classList.remove("open");
      if (sSheet) sSheet.classList.remove("open");
      document.body.style.overflow = "";
    }

    function tickStat(el) {
      if (!el || !effectsEnabled) return;
      el.classList.remove("st-tick");
      requestAnimationFrame(function() { el.classList.add("st-tick"); });
    }

    function showFloatPop(x, y, text) {
      if (!effectsEnabled || !els.floatPop) return;
      var el = els.floatPop;
      el.classList.remove("run");
      el.textContent = text;
      el.style.left = Math.max(48, Math.min(fxW - 48, x)) + "px";
      el.style.top = Math.max(76, Math.min(fxH - 90, y - 16)) + "px";
      requestAnimationFrame(function() { el.classList.add("run"); });
    }

    function showToast(msg) {
      els.comboToast.textContent = msg;
      els.comboToast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function() { els.comboToast.classList.remove("show"); }, 1900);
    }


    function unlockAudioOnce() {
      if (audioUnlocked || !soundEnabled) return;
      audioUnlocked = true;
      setTimeout(function() {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          if (!audioCtx) audioCtx = new AC();
          if (audioCtx.state === "suspended") audioCtx.resume();
        } catch (e) {}
      }, 0);
    }

    function playToneAsync(freq, startOffset, duration, type, volume) {
      if (!soundEnabled) return;
      setTimeout(function() {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          if (!audioCtx) audioCtx = new AC();
          if (audioCtx.state === "suspended") audioCtx.resume();
          var now = audioCtx.currentTime + startOffset;
          var osc = audioCtx.createOscillator();
          var gain = audioCtx.createGain();
          osc.type = type || "sine";
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(volume || 0.06, now + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now);
          osc.stop(now + duration + 0.02);
        } catch (e) {}
      }, 0);
    }

    function playCorrectSfx(streak) {
      var boost = Math.min(streak, 10) * 16;
      playToneAsync(587.33 + boost, 0, 0.12, "triangle", 0.06);
      playToneAsync(880 + boost * 1.2, 0.055, 0.18, "sine", 0.065);
    }

    function playWrongSfx() {
      playToneAsync(210, 0, 0.11, "sawtooth", 0.036);
      playToneAsync(165, 0.075, 0.15, "triangle", 0.04);
    }

    function playFanfareSfx() {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        playToneAsync(notes[i], i * 0.08, 0.28, "triangle", 0.068);
      }
    }

    /* =========================================================================
       CANVAS ENGINE HIỆU ỨNG PHỤ & PHÁO HOA TƯƠNG TÁC
       ========================================================================= */
    var fxCtx = els.fxCanvas.getContext("2d");
    var fxAnimId = null;
    var fxParticles = [];
    var fxBursts = [];
    var fxRings = [];
    var shootingStar = null;
    var nextShootAt = 0;
    var fxType = "none";
    var fxW = 0, fxH = 0;
    var lastFxTime = 0;
    var resizeTimer = null;

    function syncCanvasSize() {
      var nw = window.innerWidth;
      var nh = window.innerHeight;
      if (nw !== fxW || nh !== fxH) {
        fxW = els.fxCanvas.width = nw;
        fxH = els.fxCanvas.height = nh;
      }
    }
    syncCanvasSize();

    function drawSnowCrystal(ctx, r) {
      ctx.beginPath();
      for (var i = 0; i < 3; i++) {
        var a = (i * Math.PI) / 3;
        ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.stroke();
    }

    function drawSparkle4(ctx, r) {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(0, 0, r, 0);
      ctx.quadraticCurveTo(0, 0, 0, r);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.quadraticCurveTo(0, 0, 0, -r);
      ctx.closePath();
      ctx.fill();
    }

    function drawFlower5(ctx, r) {
      for (var i = 0; i < 5; i++) {
        ctx.rotate((Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(r * 0.58, 0, r * 0.48, r * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function buildAmbientParticles(type) {
      fxParticles = [];
      shootingStar = null;
      if (!effectsEnabled || type === "none") return;

      var isMobile = fxW < 640;
      var count = isMobile ? 18 : 30;
      if (type === "fireflies") count = isMobile ? 14 : 22;
      if (type === "stars") count = isMobile ? 24 : 38;

      for (var i = 0; i < count; i++) {
        var depth = Math.random() * 0.65 + 0.35;
        var p = {
          x: Math.random() * fxW,
          y: Math.random() * fxH,
          depth: depth,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.03,
          phase: Math.random() * Math.PI * 2
        };

        if (type === "fireflies") {
          p.r = (Math.random() * 3.0 + 1.8) * depth;
          p.vy = -(Math.random() * 0.36 + 0.14) * depth;
          p.vx = (Math.random() - 0.5) * 0.32;
          p.color = Math.random() > 0.5 ? "37,99,235" : "99,102,241";
        } else if (type === "snow") {
          p.r = (Math.random() * 2.5 + 1.2) * depth;
          p.vy = (Math.random() * 1.1 + 0.48) * depth;
          p.vx = (Math.random() - 0.5) * 0.55;
          p.crystal = Math.random() > 0.68;
          p.color = "rgba(255,255,255," + (0.5 + depth * 0.42).toFixed(2) + ")";
        } else if (type === "blossom") {
          p.r = (Math.random() * 4.2 + 2.4) * depth;
          p.vy = (Math.random() * 1.05 + 0.45) * depth;
          p.vx = (Math.random() - 0.32) * 0.78;
          p.flower = Math.random() > 0.66;
          p.color = Math.random() > 0.45 ? "rgba(250,204,21,0.78)" : "rgba(244,114,182,0.7)";
        } else if (type === "stars") {
          p.r = (Math.random() * 1.9 + 0.7) * depth;
          p.vy = -0.1 * depth;
          p.vx = (Math.random() - 0.5) * 0.08;
          p.color = Math.random() > 0.45 ? "191,219,254" : "233,213,255";
        }
        fxParticles.push(p);
      }

      if (type === "stars") {
        nextShootAt = performance.now() + 3600 + Math.random() * 3800;
      }
    }

    function spawnTouchRing(x, y, color) {
      if (!effectsEnabled || !fxCtx) return;
      fxRings.push({ x: x, y: y, r: 8, maxR: 50, life: 1, color: color || "#16a34a" });
      if (fxRings.length > 6) fxRings.shift();
      ensureFxLoop();
    }

    function spawnBurst(x, y, count, power, customPalette) {
      if (!effectsEnabled || !fxCtx) return;
      var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) return;

      var palette = customPalette;
      var shapeMode = "spark";
      if (!palette) {
        if (currentTheme === "christmas") {
          palette = ["#ef4444", "#22c55e", "#facc15", "#ffffff"];
          shapeMode = "snow";
        } else if (currentTheme === "tet") {
          palette = ["#ef4444", "#facc15", "#f59e0b", "#f472b6"];
          shapeMode = "petal";
        } else {
          palette = ["#16a34a", "#38bdf8", "#818cf8", "#fbbf24"];
          shapeMode = "spark";
        }
      }

      for (var i = 0; i < count; i++) {
        var angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        var speed = (Math.random() * 0.68 + 0.42) * (power || 4.5);
        fxBursts.push({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.35,
          r: Math.random() * 2.8 + 1.9,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.18,
          life: 1,
          decay: Math.random() * 0.022 + 0.019,
          shape: Math.random() > 0.35 ? shapeMode : "rect",
          color: palette[i % palette.length]
        });
      }
      if (fxBursts.length > 110) fxBursts.splice(0, fxBursts.length - 110);
      ensureFxLoop();
    }

    function fireConfetti() {
      if (!effectsEnabled) return;
      spawnBurst(fxW * 0.22, fxH * 0.34, 20, 6.4);
      setTimeout(function() { spawnBurst(fxW * 0.78, fxH * 0.3, 20, 6.4); }, 115);
      setTimeout(function() { spawnBurst(fxW * 0.5, fxH * 0.22, 24, 7.0); }, 230);
    }

    function stopFxLoop() {
      if (fxAnimId) {
        cancelAnimationFrame(fxAnimId);
        fxAnimId = null;
      }
    }

    function ensureFxLoop() {
      if (fxAnimId || document.hidden || !fxCtx) return;
      lastFxTime = performance.now();

      function tick(now) {
        if (document.hidden) { fxAnimId = null; return; }
        var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        var hasTransient = fxBursts.length > 0 || fxRings.length > 0 || shootingStar !== null;

        if (prefersReduced || ((!effectsEnabled || fxParticles.length === 0) && !hasTransient)) {
          fxCtx.clearRect(0, 0, fxW, fxH);
          fxAnimId = null;
          return;
        }
        if (isUserScrolling && !hasTransient) {
          fxAnimId = requestAnimationFrame(tick);
          return;
        }

        var minInterval = hasTransient ? 15 : 33;
        var dt = now - lastFxTime;
        if (dt < minInterval) {
          fxAnimId = requestAnimationFrame(tick);
          return;
        }
        lastFxTime = now;
        fxCtx.clearRect(0, 0, fxW, fxH);

        var tNow = now * 0.0018;

        if (effectsEnabled && fxParticles.length > 0) {
          var step = Math.min(2, dt / 33);
          for (var i = 0; i < fxParticles.length; i++) {
            var p = fxParticles[i];
            p.y += p.vy * step;
            p.x += (p.vx + Math.sin(p.y * 0.012 + p.phase) * 0.25) * step;
            p.rot += p.vrot * step;

            if (p.vy >= 0 && p.y > fxH + 18) { p.y = -14; p.x = Math.random() * fxW; }
            if (p.vy < 0 && p.y < -18) { p.y = fxH + 14; p.x = Math.random() * fxW; }
            if (p.x > fxW + 18) p.x = -14;
            if (p.x < -18) p.x = fxW + 14;

            if (fxType === "fireflies") {
              var alphaF = (0.16 + 0.22 * (0.5 + 0.5 * Math.sin(tNow + p.phase))).toFixed(2);
              fxCtx.fillStyle = "rgba(" + p.color + "," + alphaF + ")";
              fxCtx.beginPath();
              fxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
              fxCtx.fill();
            } else if (fxType === "snow") {
              if (!p.crystal) {
                fxCtx.fillStyle = p.color;
                fxCtx.beginPath();
                fxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                fxCtx.fill();
              } else {
                fxCtx.save();
                fxCtx.translate(p.x, p.y);
                fxCtx.rotate(p.rot);
                fxCtx.strokeStyle = p.color;
                fxCtx.lineWidth = 1.05;
                drawSnowCrystal(fxCtx, p.r * 2.0);
                fxCtx.restore();
              }
            } else if (fxType === "blossom") {
              fxCtx.fillStyle = p.color;
              if (p.flower) {
                fxCtx.save();
                fxCtx.translate(p.x, p.y);
                fxCtx.rotate(p.rot);
                drawFlower5(fxCtx, p.r * 1.15);
                fxCtx.restore();
              } else {
                fxCtx.beginPath();
                fxCtx.ellipse(p.x, p.y, p.r, p.r * 0.52, p.rot, 0, Math.PI * 2);
                fxCtx.fill();
              }
            } else if (fxType === "stars") {
              var alphaS = (0.22 + 0.62 * (0.5 + 0.5 * Math.sin(tNow * 1.2 + p.phase))).toFixed(2);
              fxCtx.fillStyle = "rgba(" + p.color + "," + alphaS + ")";
              fxCtx.beginPath();
              fxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
              fxCtx.fill();
            }
          }

          if (fxType === "fireflies") {
            fxCtx.lineWidth = 0.8;
            for (var a = 0; a < fxParticles.length; a++) {
              for (var bIdx = a + 1; bIdx < fxParticles.length; bIdx++) {
                var dx = fxParticles[a].x - fxParticles[bIdx].x;
                var dy = fxParticles[a].y - fxParticles[bIdx].y;
                var d2 = dx * dx + dy * dy;
                if (d2 < 12100) {
                  var op = (1 - Math.sqrt(d2) / 110) * 0.14;
                  fxCtx.strokeStyle = "rgba(59,130,246," + op.toFixed(3) + ")";
                  fxCtx.beginPath();
                  fxCtx.moveTo(fxParticles[a].x, fxParticles[a].y);
                  fxCtx.lineTo(fxParticles[bIdx].x, fxParticles[bIdx].y);
                  fxCtx.stroke();
                }
              }
            }
          }

          if (fxType === "stars") {
            if (!shootingStar && now > nextShootAt) {
              shootingStar = {
                x: fxW * (0.28 + Math.random() * 0.62),
                y: fxH * (0.04 + Math.random() * 0.2),
                vx: -(5.6 + Math.random() * 2.4),
                vy: 2.3 + Math.random() * 1.4,
                life: 1
              };
              nextShootAt = now + 6500 + Math.random() * 5500;
            }
            if (shootingStar) {
              var sStep = Math.min(2, dt / 16.6);
              shootingStar.x += shootingStar.vx * sStep;
              shootingStar.y += shootingStar.vy * sStep;
              shootingStar.life -= 0.022 * sStep;
              if (shootingStar.life <= 0) {
                shootingStar = null;
              } else {
                var tx = shootingStar.x - shootingStar.vx * 8;
                var ty = shootingStar.y - shootingStar.vy * 8;
                var grad = fxCtx.createLinearGradient(shootingStar.x, shootingStar.y, tx, ty);
                grad.addColorStop(0, "rgba(224,242,254," + (shootingStar.life * 0.9).toFixed(2) + ")");
                grad.addColorStop(1, "rgba(224,242,254,0)");
                fxCtx.strokeStyle = grad;
                fxCtx.lineWidth = 1.6;
                fxCtx.beginPath();
                fxCtx.moveTo(shootingStar.x, shootingStar.y);
                fxCtx.lineTo(tx, ty);
                fxCtx.stroke();
              }
            }
          }
        }

        if (fxRings.length > 0) {
          var rStep = Math.min(2, dt / 16.6);
          for (var k = fxRings.length - 1; k >= 0; k--) {
            var rg = fxRings[k];
            rg.r += (rg.maxR - rg.r) * 0.16 * rStep;
            rg.life -= 0.04 * rStep;
            if (rg.life <= 0) { fxRings.splice(k, 1); continue; }
            fxCtx.save();
            fxCtx.globalAlpha = rg.life * 0.48;
            fxCtx.strokeStyle = rg.color;
            fxCtx.lineWidth = 2;
            fxCtx.beginPath();
            fxCtx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
            fxCtx.stroke();
            fxCtx.restore();
          }
        }

        if (fxBursts.length > 0) {
          var bStep = Math.min(2, dt / 16.6);
          for (var j = fxBursts.length - 1; j >= 0; j--) {
            var b = fxBursts[j];
            b.x += b.vx * bStep;
            b.y += b.vy * bStep;
            b.vy += 0.14 * bStep;
            b.vx *= 0.975;
            b.rot += b.vrot * bStep;
            b.life -= b.decay * bStep;
            if (b.life <= 0) { fxBursts.splice(j, 1); continue; }

            fxCtx.save();
            fxCtx.globalAlpha = Math.max(0, b.life);
            fxCtx.translate(b.x, b.y);
            fxCtx.rotate(b.rot);
            fxCtx.fillStyle = b.color;
            fxCtx.strokeStyle = b.color;
            if (b.shape === "spark") {
              drawSparkle4(fxCtx, b.r * 1.5);
            } else if (b.shape === "petal") {
              fxCtx.beginPath();
              fxCtx.ellipse(0, 0, b.r * 1.35, b.r * 0.68, 0, 0, Math.PI * 2);
              fxCtx.fill();
            } else if (b.shape === "snow") {
              fxCtx.lineWidth = 1.3;
              drawSnowCrystal(fxCtx, b.r * 1.65);
            } else {
              fxCtx.fillRect(-b.r, -b.r * 0.55, b.r * 2, b.r * 1.1);
            }
            fxCtx.restore();
          }
        }

        if (fxParticles.length === 0 && fxBursts.length === 0 && fxRings.length === 0 && !shootingStar) {
          fxCtx.clearRect(0, 0, fxW, fxH);
          fxAnimId = null;
          return;
        }
        fxAnimId = requestAnimationFrame(tick);
      }

      fxAnimId = requestAnimationFrame(tick);
    }

    function startParticles(type) {
      fxType = type;
      document.body.classList.toggle("fx-off", !effectsEnabled);
      buildAmbientParticles(type);

      if (effectsEnabled && type !== "none") {
        ensureFxLoop();
      } else if (fxBursts.length === 0 && fxRings.length === 0) {
        stopFxLoop();
        if (fxCtx) fxCtx.clearRect(0, 0, fxW, fxH);
      }
    }

    document.addEventListener("visibilitychange", function() {
      if (document.hidden) {
        stopFxLoop();
      } else {
        if ((effectsEnabled && fxType !== "none") || fxBursts.length > 0 || fxRings.length > 0) ensureFxLoop();
      }
    });

    window.addEventListener("resize", function() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function() {
        syncCanvasSize();
        buildAmbientParticles(fxType);
      }, 150);
    }, { passive: true });

    function initTheme() {
      var savedFx = null, savedSfx = null;
      if (APP_CONFIG.AUTO_SAVE) {
        try {
          savedFx = localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_fx");
          savedSfx = localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_sfx");
        } catch (e) {}
      }
      if (savedFx !== null) effectsEnabled = (savedFx === "1");
      if (savedSfx !== null) soundEnabled = (savedSfx === "1");
      if (els.fxCheck) els.fxCheck.checked = effectsEnabled;
      if (els.sfxCheck) els.sfxCheck.checked = soundEnabled;
      if (typeof window.initStudyHubTheme === "function") window.initStudyHubTheme();
    }

    /* =========================================================================
       CHẤM ĐIỂM CHUẨN BỘ GD&ĐT CHO CẢ 3 DẠNG CÂU HỎI (MCQ · TF · SA)
       ========================================================================= */
    function evaluateQuestion(idx) {
      var item = activeQuestions[idx];
      var st = userState[idx];

      if (item.type === "mcq") {
        var answered = (st !== undefined && st !== null);
        var evaluated = (currentMode === "instant" && answered) || isExamSubmitted;
        var fullCorrect = answered && (st === item.a);
        return {
          done: answered,
          hasAnyInput: answered,
          evaluated: evaluated,
          fullCorrect: fullCorrect,
          partial: false,
          hasWrong: evaluated && !fullCorrect,
          earned: (evaluated && fullCorrect) ? 0.25 : 0,
          max: 0.25,
          subRight: fullCorrect ? 1 : 0,
          subTotal: 1
        };
      }

      if (item.type === "tf") {
        var map = (st && typeof st === "object") ? st : {};
        var ansCount = 0, rightCount = 0, wrongCount = 0;
        for (var i = 0; i < 4; i++) {
          if (map[i] === true || map[i] === false) {
            ansCount++;
            if (map[i] === item.items[i].a) rightCount++;
            else wrongCount++;
          }
        }
        var done = (ansCount === 4);
        var evaluated = (currentMode === "instant" && ansCount > 0) || isExamSubmitted;
        return {
          done: done,
          hasAnyInput: ansCount > 0,
          evaluated: evaluated,
          fullCorrect: (rightCount === 4),
          partial: (rightCount > 0 && rightCount < 4),
          hasWrong: wrongCount > 0 || (isExamSubmitted && rightCount < 4),
          earned: evaluated ? TF_POINTS[rightCount] : 0,
          max: 1.0,
          subRight: rightCount,
          subAnswered: ansCount,
          subTotal: 4
        };
      }

      // Short answer (sa)
      var val = (st && typeof st === "object" && st.val !== undefined) ? String(st.val) : "";
      var checked = !!(st && st.checked);
      var hasInput = val.trim().length > 0;
      var done = (currentMode === "instant") ? checked : hasInput;
      var evaluated = (currentMode === "instant" && checked) || isExamSubmitted;
      var fullCorrect = hasInput && isShortAnsMatch(val, item.a);
      return {
        done: done,
        hasAnyInput: hasInput || checked,
        evaluated: evaluated,
        fullCorrect: fullCorrect,
        partial: false,
        hasWrong: evaluated && !fullCorrect,
        earned: (evaluated && fullCorrect) ? 0.25 : 0,
        max: 0.25,
        subRight: fullCorrect ? 1 : 0,
        subTotal: 1
      };
    }

    function buildQuestionFromPerm(raw, perm) {
      var media = {
        qPre: raw.qPre || "",
        table: raw.table || null,
        img: raw.img || null
      };
      if (raw.type === "mcq") {
        var p = (Array.isArray(perm) && perm.length === raw.o.length) ? perm : [0, 1, 2, 3];
        var opts = [], ans = 0;
        for (var k = 0; k < p.length; k++) {
          opts.push(raw.o[p[k]]);
          if (p[k] === raw.a) ans = k;
        }
        return { rawId: raw.id, type: "mcq", perm: p, t: raw.t, q: raw.q, qPre: media.qPre, table: media.table, img: media.img, o: opts, a: ans, e: raw.e || "" };
      }

      if (raw.type === "tf") {
        var itemsCopy = [];
        for (var j = 0; j < raw.items.length; j++) {
          itemsCopy.push({ k: raw.items[j].k, text: raw.items[j].text, a: raw.items[j].a });
        }
        return { rawId: raw.id, type: "tf", perm: null, t: raw.t, q: raw.q, qPre: media.qPre, table: media.table, img: media.img, items: itemsCopy, e: raw.e || "" };
      }

      return { rawId: raw.id, type: "sa", perm: null, t: raw.t, q: raw.q, qPre: media.qPre, table: media.table, img: media.img, a: raw.a, e: raw.e || "" };
    }

    function isSafeImageSrc(src) {
      if (typeof src !== "string") return false;
      var s = src.trim();
      if (!s || /["'<>\s]/.test(s)) return false;
      if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s)) return true;
      if (/^(https?:\/\/|\.\.?\/|\/)[^\s"'<>]+$/i.test(s)) return true;
      return false;
    }

    function renderQuestionMedia(item) {
      var out = "";
      if (item.table) {
        var tb = item.table;
        var thead = "";
        if (tb.headers && tb.headers.length) {
          thead = "<thead><tr>" + tb.headers.map(function(h) { return "<th>" + escapeHtml(h) + "</th>"; }).join("") + "</tr></thead>";
        }
        var tbody = "";
        if (tb.rows && tb.rows.length) {
          tbody = "<tbody>" + tb.rows.map(function(row) {
            return "<tr>" + row.map(function(c, ci) {
              return ci === 0 ? '<td class="q-td-label">' + escapeHtml(c) + "</td>" : "<td>" + escapeHtml(c) + "</td>";
            }).join("") + "</tr>";
          }).join("") + "</tbody>";
        }
        out += '<div class="q-media-box q-table-box">' +
          (tb.title ? '<div class="q-media-title">' + escapeHtml(tb.title) + '</div>' : '') +
          (tb.unit ? '<div class="q-media-unit">' + escapeHtml(tb.unit) + '</div>' : '') +
          '<div class="q-table-scroll"><table class="q-data-table">' + thead + tbody + '</table></div>' +
          (tb.source ? '<div class="q-media-source">' + escapeHtml(tb.source) + '</div>' : '') +
        '</div>';
      }
      if (item.img && isSafeImageSrc(item.img.src)) {
        var im = item.img;
        out += '<div class="q-media-box q-chart-box">' +
          '<div class="q-chart-frame"><img class="q-chart-img" src="' + escapeHtml(im.src) + '" alt="' + escapeHtml(im.caption || "Biểu đồ") + '" loading="lazy"></div>' +
          (im.caption ? '<div class="q-media-title q-chart-cap">' + escapeHtml(im.caption) + '</div>' : '') +
          (im.source ? '<div class="q-media-source">' + escapeHtml(im.source) + '</div>' : '') +
        '</div>';
      }
      return out;
    }

    /* =========================================================================
       LƯU & KHÔI PHỤC TIẾN ĐỘ (DEBOUNCE 350ms)
       ========================================================================= */
    function flushSaveProgress() {
      if (!APP_CONFIG.AUTO_SAVE) return;
      try {
        var compactOrder = [];
        for (var i = 0; i < activeQuestions.length; i++) {
          compactOrder.push([activeQuestions[i].rawId, activeQuestions[i].perm]);
        }
        var payload = {
          topic: currentTopic,
          mode: currentMode,
          focusMode: focusMode,
          autoNextEnabled: autoNextEnabled,
          focusActiveIdx: getCurrentFocusActiveIdx(),
          isExamSubmitted: isExamSubmitted,
          userState: userState,
          markedMap: markedMap,
          currentStreak: currentStreak,
          bestStreak: bestStreak,
          examSeconds: examSeconds,
          order: compactOrder
        };
        localStorage.setItem(APP_CONFIG.STORAGE_KEY + "_progress", JSON.stringify(payload));
      } catch (e) {}
    }

    function saveProgress() {
      if (!APP_CONFIG.AUTO_SAVE) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flushSaveProgress, 350);
    }

    window.addEventListener("pagehide", flushSaveProgress);

    function clearProgress() {
      clearTimeout(saveTimer);
      try {
        localStorage.removeItem(APP_CONFIG.STORAGE_KEY + "_progress");
      } catch (e) {}
    }

    function tryRestoreProgress() {
      if (!APP_CONFIG.AUTO_SAVE) return false;
      try {
        var raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_progress");
        if (!raw) return false;
        var data = JSON.parse(raw);
        if (!data || !Array.isArray(data.order) || data.order.length === 0) return false;

        var rebuilt = [];
        for (var i = 0; i < data.order.length; i++) {
          var entry = data.order[i];
          var src = RAW_QUESTIONS[entry[0]];
          if (!src) return false;
          rebuilt.push(buildQuestionFromPerm(src, entry[1]));
        }

        currentTopic = data.topic || "all";
        currentMode = data.mode || "instant";
        activeQuestions = rebuilt;
        userState = data.userState || {};
        markedMap = data.markedMap || {};
        isExamSubmitted = !!data.isExamSubmitted;
        currentStreak = data.currentStreak || 0;
        bestStreak = data.bestStreak || 0;
        examSeconds = data.examSeconds || 0;
        if (data.focusMode !== undefined) focusMode = !!data.focusMode;
        if (data.autoNextEnabled !== undefined) autoNextEnabled = !!data.autoNextEnabled;
        els.autoNextCheck.checked = autoNextEnabled;

        syncSettingsUI();
        rebuildFocusPool(false);
        var savedIdx = (data.focusActiveIdx !== undefined) ? data.focusActiveIdx : 0;
        var foundPos = focusPool.indexOf(savedIdx);
        focusPoolPos = foundPos !== -1 ? foundPos : 0;

        renderQuiz();
        applySavedVisuals();
        updateStats();
        return true;
      } catch (e) {
        return false;
      }
    }

    /* =========================================================================
       BỘ LỌC & FOCUS ENGINE
       ========================================================================= */
    function matchesFilters(idx) {
      var kw = normalizeText(els.searchInput.value.trim());
      var item = activeQuestions[idx];
      var ev = evaluateQuestion(idx);

      if (kw && SEARCH_CACHE[item.rawId].indexOf(kw) === -1) return false;
      if (currentStatus === "unanswered") return !ev.done;
      if (currentStatus === "wrong") return ev.evaluated && !ev.fullCorrect;
      if (currentStatus === "marked") return !!markedMap[item.rawId];
      return true;
    }

    function getCurrentFocusActiveIdx() {
      if (focusPool.length === 0) return 0;
      var pos = Math.max(0, Math.min(focusPool.length - 1, focusPoolPos));
      return focusPool[pos];
    }

    function rebuildFocusPool(keepCurrentVisible) {
      var prevActiveIdx = focusPool.length > 0 ? getCurrentFocusActiveIdx() : -1;
      var pool = [];
      for (var i = 0; i < activeQuestions.length; i++) {
        if (matchesFilters(i) || (keepCurrentVisible && i === prevActiveIdx)) pool.push(i);
      }
      focusPool = pool;
      if (focusPool.length === 0) {
        focusPoolPos = 0;
      } else if (prevActiveIdx !== -1) {
        var newPos = focusPool.indexOf(prevActiveIdx);
        if (newPos !== -1) focusPoolPos = newPos;
        else if (focusPoolPos >= focusPool.length) focusPoolPos = focusPool.length - 1;
      } else {
        focusPoolPos = 0;
      }
    }

    function cancelAutoNext() {
      if (autoNextTimer) {
        clearTimeout(autoNextTimer);
        autoNextTimer = null;
      }
      els.dockCenterBtn.classList.remove("is-pause");
      els.dockCenterBtn.removeAttribute("data-pause");
      updateDockUI();
      var bar = document.getElementById("autoNextBar");
      if (bar) {
        bar.classList.remove("running");
        bar.style.animationDuration = "";
      }
    }

    function scheduleAutoNext(delayMs) {
      cancelAutoNext();
      if (!focusMode || !autoNextEnabled || focusPoolPos >= focusPool.length - 1) return;

      els.dockCenterBtn.classList.add("is-pause");
      els.dockCenterBtn.setAttribute("data-pause", "1");
      els.dockCenterText.textContent = "Giữ lại";

      var bar = document.getElementById("autoNextBar");
      if (bar) {
        bar.classList.remove("running");
        requestAnimationFrame(function() {
          bar.style.animationDuration = delayMs + "ms";
          bar.classList.add("running");
        });
      }

      autoNextTimer = setTimeout(function() {
        autoNextTimer = null;
        els.dockCenterBtn.classList.remove("is-pause");
        els.dockCenterBtn.removeAttribute("data-pause");
        goFocusPoolPos(focusPoolPos + 1, "next");
      }, delayMs);
    }

    function getTopicLabel(val) {
      if (val === "all") return "4 câu mẫu";
      if (TYPE_FILTER_LABELS[val]) return TYPE_FILTER_LABELS[val];
      return TOPIC_SHORT[parseInt(val, 10)] || "";
    }

    function syncSettingsUI() {
      els.topicSelect.value = currentTopic;

      var vBtns = els.viewChips.querySelectorAll(".choice-btn");
      for (var v = 0; v < vBtns.length; v++) {
        vBtns[v].classList.toggle("active", vBtns[v].getAttribute("data-view") === (focusMode ? "focus" : "list"));
      }

      currentMode = "instant";

      var sBtns = els.statusChips.querySelectorAll(".choice-btn");
      for (var j = 0; j < sBtns.length; j++) {
        sBtns[j].classList.toggle("active", sBtns[j].getAttribute("data-status") === currentStatus);
      }

      document.body.classList.toggle("mode-list", !focusMode);
      els.desktopHint.classList.toggle("show", focusMode && focusPool.length > 0);

      var topicText = getTopicLabel(currentTopic);
      var modeText = "";
      els.topbarTag.textContent = topicText + modeText;

      if (els.listSubmitBtn) els.listSubmitBtn.style.display = "none";
      if (els.sheetSubmitBtn) els.sheetSubmitBtn.style.display = "none";
      if (!isExamSubmitted) els.resultBanner.classList.remove("show");

      renderActiveChips();
    }

    function renderActiveChips() {
      var chips = [];
      var kw = els.searchInput.value.trim();
      var statusMap = { unanswered: "Chưa làm", wrong: "Sai / thiếu ý", marked: "Đã lưu" };

      if (currentTopic !== "all") {
        chips.push('<span class="f-chip">' + escapeHtml(getTopicLabel(currentTopic)) + '</span>');
      }
      if (currentStatus !== "all") {
        chips.push('<span class="f-chip">Lọc: ' + statusMap[currentStatus] + '</span>');
      }
      if (kw) {
        chips.push('<span class="f-chip">Tìm: "' + escapeHtml(kw) + '"</span>');
      }

      if (chips.length > 0) {
        chips.push('<button type="button" class="f-chip-clear" id="clearAllFiltersBtn">Xóa lọc</button>');
        els.activeChips.innerHTML = chips.join("");
        els.activeChips.classList.add("show");
      } else {
        els.activeChips.innerHTML = "";
        els.activeChips.classList.remove("show");
      }
    }

    function updateDockUI() {
      if (!focusMode) return;
      var total = focusPool.length;
      if (total === 0) {
        els.prevQBtn.disabled = true;
        els.nextQBtn.disabled = true;
        els.dockCenterText.textContent = "0 / 0";
        return;
      }

      els.prevQBtn.disabled = (focusPoolPos <= 0);
      if (!els.dockCenterBtn.getAttribute("data-pause")) {
        els.dockCenterText.textContent = (focusPoolPos + 1) + " / " + total;
      }

      var isLast = (focusPoolPos >= total - 1);
      if (isLast) {
        els.nextQBtn.disabled = true;
        els.nextQText.textContent = "Hết";
        els.nextQIcon.style.display = "none";
        els.nextQBtn.setAttribute("data-action", "next");
      } else {
        els.nextQBtn.disabled = false;
        els.nextQText.textContent = "Tiếp";
        els.nextQIcon.style.display = "block";
        els.nextQBtn.setAttribute("data-action", "next");
      }
    }

    function renderCurrentFocusCard(direction) {
      if (focusPool.length === 0) {
        els.quizContainer.innerHTML =
          '<div class="question-card" style="text-align:center;padding:28px 16px;">' +
            '<div style="font-weight:700;margin-bottom:10px;color:var(--muted);">Không có câu nào khớp bộ lọc.</div>' +
            '<button type="button" class="act-btn act-primary" id="emptyClearFilterBtn">Hiện tất cả câu</button>' +
          '</div>';
        updateDockUI();
        els.desktopHint.classList.remove("show");
        return;
      }

      var activeIdx = focusPool[focusPoolPos];
      var slideClass = direction === "next" ? " anim-next" : (direction === "prev" ? " anim-prev" : "");
      els.quizContainer.innerHTML = buildCardHtml(activeIdx, slideClass);
      paintQuestionState(activeIdx, false);
      updateDockUI();
      els.desktopHint.classList.add("show");
    }

    function goFocusPoolPos(targetPos, direction) {
      if (!focusMode || focusPool.length === 0) return;
      cancelAutoNext();
      var nextPos = Math.max(0, Math.min(focusPool.length - 1, targetPos));
      if (!direction) direction = nextPos > focusPoolPos ? "next" : (nextPos < focusPoolPos ? "prev" : "");
      focusPoolPos = nextPos;
      renderCurrentFocusCard(direction);
      if (window.scrollY > 10) window.scrollTo(0, 0);
      saveProgress();
    }

    function jumpToNextUnanswered() {
      if (activeQuestions.length === 0) return;
      if (focusMode && focusPool.length > 0) {
        var total = focusPool.length;
        for (var step = 1; step <= total; step++) {
          var pos = (focusPoolPos + step) % total;
          var aIdx = focusPool[pos];
          if (!evaluateQuestion(aIdx).done) {
            goFocusPoolPos(pos, pos > focusPoolPos ? "next" : "prev");
            closeAllSheets();
            return;
          }
        }
      } else {
        for (var i = 0; i < activeQuestions.length; i++) {
          if (!evaluateQuestion(i).done) {
            closeAllSheets();
            var card = document.getElementById("card-" + i);
            if (card) {
              card.style.display = "";
              card.scrollIntoView({ behavior: "smooth", block: "start" });
            }
            return;
          }
        }
      }
      showToast("Đã làm hết tất cả câu!");
    }

    /* =========================================================================
       LOGIC TRẮC NGHIỆM 3 DẠNG CHUẨN BỘ GD&ĐT (MCQ · TF · SA)
       ========================================================================= */
    function prepareQuestion(raw, doShuffle) {
      if (raw.type === "mcq") {
        var perm = [0, 1, 2, 3];
        if (doShuffle) perm = shuffleArray(perm);
        return buildQuestionFromPerm(raw, perm);
      }
      return buildQuestionFromPerm(raw, null);
    }

    function initQuiz(shuffle, customRawIds) {
      cancelAutoNext();
      isExamSubmitted = false;
      userState = {};
      currentStreak = 0;
      bestStreak = 0;
      examSeconds = 0;
      currentStatus = "all";
      els.searchInput.value = "";
      els.resultBanner.classList.remove("show");
      document.body.classList.remove("hot-streak");

      var pool = [];
      if (customRawIds) {
        for (var c = 0; c < customRawIds.length; c++) {
          pool.push(prepareQuestion(RAW_QUESTIONS[customRawIds[c]], shuffle));
        }
      } else {
        for (var i = 0; i < RAW_QUESTIONS.length; i++) {
          var item = RAW_QUESTIONS[i];
          var match = false;
          if (currentTopic === "all") match = true;
          else if (currentTopic.indexOf("type:") === 0) match = (item.type === currentTopic.slice(5));
          else match = (String(item.t) === currentTopic);
          if (match) pool.push(prepareQuestion(item, shuffle));
        }
      }

      if (shuffle) pool = shuffleArray(pool);
      activeQuestions = pool;
      navGridBuiltForLen = -1;

      focusPoolPos = 0;
      rebuildFocusPool(false);
      syncSettingsUI();
      renderQuiz();
      updateStats();
      saveProgress();
    }

    function renderSaCellsHtml(val) {
      var clean = String(val || "").trim().slice(0, 4);
      var html = [];
      for (var i = 0; i < 4; i++) {
        var ch = clean.charAt(i) || "";
        html.push('<span class="sa-cell' + (ch ? ' filled' : '') + '">' + escapeHtml(ch) + '</span>');
      }
      return html.join("");
    }

    function buildCardHtml(idx, extraClass) {
      var item = activeQuestions[idx];
      var isMarked = !!markedMap[item.rawId];
      var bodyHtml = "";
      var typePill = "";

      if (item.type === "mcq") {
        typePill = '<span class="card-type-pill">TN · 0,25đ</span>';
        var optsHtml = [];
        for (var optIdx = 0; optIdx < item.o.length; optIdx++) {
          optsHtml.push(
            '<button type="button" class="option-btn" id="q-' + idx + '-opt-' + optIdx + '" data-q="' + idx + '" data-opt="' + optIdx + '">' +
              '<span class="opt-letter">' + LETTERS[optIdx] + '</span>' +
              '<span>' + escapeHtml(item.o[optIdx]) + '</span>' +
            '</button>'
          );
        }
        bodyHtml = '<div class="options-list">' + optsHtml.join("") + '</div>';
      } else if (item.type === "tf") {
        typePill = '<span class="card-type-pill is-tf">Đúng/Sai · 1,0đ</span>';
        var rowsHtml = [];
        for (var subIdx = 0; subIdx < item.items.length; subIdx++) {
          var sub = item.items[subIdx];
          rowsHtml.push(
            '<div class="tf-row" id="q-' + idx + '-tfrow-' + subIdx + '">' +
              '<div class="tf-left">' +
                '<span class="tf-letter">' + escapeHtml(sub.k) + '</span>' +
                '<span class="tf-text">' + escapeHtml(sub.text) + '</span>' +
              '</div>' +
              '<div class="tf-actions">' +
                '<button type="button" class="tf-btn" id="q-' + idx + '-tf-' + subIdx + '-T" data-tf-q="' + idx + '" data-tf-i="' + subIdx + '" data-tf-val="true">Đúng</button>' +
                '<button type="button" class="tf-btn" id="q-' + idx + '-tf-' + subIdx + '-F" data-tf-q="' + idx + '" data-tf-i="' + subIdx + '" data-tf-val="false">Sai</button>' +
              '</div>' +
            '</div>'
          );
        }
        bodyHtml = '<div class="tf-list">' + rowsHtml.join("") + '</div>' +
          '<div class="tf-scale-note">Thang Bộ GD&amp;ĐT: 1 ý = 0,1đ · 2 ý = 0,25đ · 3 ý = 0,5đ · 4 ý = 1,0đ</div>';
      } else {
        typePill = '<span class="card-type-pill is-sa">TLN · 0,25đ</span>';
        var checkBtnHtml = (currentMode === "instant")
          ? '<button type="button" class="sa-check-btn" id="q-' + idx + '-sacheck" data-sa-check="' + idx + '">Kiểm tra ✓</button>'
          : '';
        bodyHtml =
          '<div class="sa-wrap" id="q-' + idx + '-sawrap">' +
            '<div class="sa-top-row">' +
              '<input type="text" inputmode="decimal" maxlength="6" autocomplete="off" class="sa-input" id="q-' + idx + '-sa" data-sa-q="' + idx + '" placeholder="Nhập đáp án số (tối đa 4 kí tự)...">' +
              checkBtnHtml +
            '</div>' +
            '<div class="sa-cells-bar">' +
              '<span class="sa-cells-label">Ô tô phiếu Bộ GD&amp;ĐT:</span>' +
              '<div class="sa-cells" id="q-' + idx + '-sacells">' + renderSaCellsHtml("") + '</div>' +
            '</div>' +
          '</div>';
      }

      var expHtml = item.e
        ? '<div class="explanation-box" id="q-' + idx + '-exp"><div class="explanation-title">Giải thích</div><div>' + escapeHtml(item.e) + '</div></div>'
        : '';

      var autoBarHtml = focusMode ? '<div class="autonext-bar" id="autoNextBar"></div>' : '';

      return (
        '<article class="question-card' + (extraClass || '') + '" id="card-' + idx + '" data-q="' + idx + '">' +
          '<div class="card-top">' +
            '<div class="card-kicker">' +
              '<span class="card-num">#' + (idx + 1) + '</span>' +
              typePill +
              '<span>' + escapeHtml(TOPIC_SHORT[item.t]) + '</span>' +
            '</div>' +
            '<div class="card-actions-group">' +
              '<button type="button" class="card-tool-btn" id="speak-' + idx + '" data-speak="' + idx + '" title="Đọc câu hỏi (R)" aria-label="Đọc câu hỏi bằng giọng nói">' +
                '<svg class="svg-ic" style="width:16px;height:16px;" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>' +
              '</button>' +
              '<button type="button" class="card-tool-btn' + (questionNotes[item.rawId] ? ' has-note' : '') + '" id="notebtn-' + idx + '" data-note-toggle="' + idx + '" title="Ghi chú cá nhân" aria-label="Mở ghi chú cá nhân">' +
                '<svg class="svg-ic" style="width:16px;height:16px;" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
              '</button>' +
              '<button type="button" class="bookmark-btn' + (isMarked ? ' marked' : '') + '" id="mark-' + idx + '" data-mark="' + idx + '" aria-label="Lưu câu hỏi">' +
                SVG_STAR +
              '</button>' +
            '</div>' +
          '</div>' +
          (item.qPre
            ? ('<div class="question-text question-pre">' + escapeHtml(item.qPre) + '</div>' + renderQuestionMedia(item) + (item.q ? '<div class="question-text">' + escapeHtml(item.q) + '</div>' : ''))
            : ('<div class="question-text">' + escapeHtml(item.q) + '</div>' + renderQuestionMedia(item))) +
          bodyHtml +
          '<div class="feedback" id="q-' + idx + '-fb"></div>' +
          expHtml +
          '<div class="note-box" id="notebox-' + idx + '">' +
            '<div class="note-box-head"><span>Ghi chú cá nhân (tự lưu)</span><span style="color:var(--muted);font-weight:600;">Câu #' + (idx + 1) + '</span></div>' +
            '<textarea class="note-textarea" id="noteinput-' + idx + '" data-note-raw="' + item.rawId + '" data-note-idx="' + idx + '" placeholder="Ghi công thức, mẹo nhớ monomer hoặc lưu ý cho câu này...">' + escapeHtml(questionNotes[item.rawId] || "") + '</textarea>' +
          '</div>' +
          autoBarHtml +
        '</article>'
      );
    }

    function ensureNavGridBuilt() {
      if (navGridBuiltForLen === activeQuestions.length) return;
      var navOut = [];
      for (var idx = 0; idx < activeQuestions.length; idx++) {
        navOut.push('<button type="button" class="nav-dot" id="nav-' + idx + '" data-jump="' + idx + '">' + (idx + 1) + '</button>');
      }
      els.navGrid.innerHTML = navOut.join("");
      navGridBuiltForLen = activeQuestions.length;
    }

    function renderQuiz() {
      if (activeQuestions.length === 0) {
        els.quizContainer.innerHTML = '<div class="question-card" style="text-align:center;padding:32px 18px;color:var(--muted);">Chưa có câu hỏi — mở tệp <strong>questions.js</strong> trong thư mục môn này để thêm câu hỏi.</div>';
        return;
      }

      if (focusMode) {
        rebuildFocusPool(false);
        renderCurrentFocusCard("");
      } else {
        var out = [];
        for (var idx = 0; idx < activeQuestions.length; idx++) {
          out.push(buildCardHtml(idx, ""));
        }
        els.quizContainer.innerHTML = out.join("");
        applyListVisibility();
      }
    }

    function paintAllNavDots() {
      for (var idx = 0; idx < activeQuestions.length; idx++) {
        var navDot = document.getElementById("nav-" + idx);
        if (!navDot) continue;
        var item = activeQuestions[idx];
        var ev = evaluateQuestion(idx);

        var cls = "nav-dot";
        if (focusMode && focusPool.length > 0 && idx === getCurrentFocusActiveIdx()) cls += " is-current";
        else if (ev.evaluated) {
          if (ev.fullCorrect) cls += " st-correct";
          else if (ev.partial) cls += " st-partial";
          else cls += " st-wrong";
        } else if (ev.hasAnyInput) {
          cls += " st-selected";
        }
        if (markedMap[item.rawId]) cls += " is-marked";
        navDot.className = cls;
      }
      if (typeof syncDesktopNavGrid === "function") syncDesktopNavGrid();
    }

    function paintQuestionState(idx, animateTarget) {
      var item = activeQuestions[idx];
      var st = userState[idx];

      if (item.type === "mcq") {
        var hasChosen = (st !== undefined && st !== null);
        var reveal = (currentMode === "instant" && hasChosen) || isExamSubmitted;

        for (var k = 0; k < 4; k++) {
          var btn = document.getElementById("q-" + idx + "-opt-" + k);
          if (!btn) continue;
          var cls = "option-btn";
          if (!reveal) {
            if (hasChosen && k === st) cls += " selected";
          } else {
            if (k === item.a) {
              cls += " correct";
              if (animateTarget && hasChosen && st === item.a) cls += " anim-ok";
            } else if (hasChosen && k === st && st !== item.a) {
              cls += " wrong";
              if (animateTarget) cls += " anim-err";
            }
          }
          btn.className = cls;
        }
        if (reveal) showQuestionFeedback(idx);
      } else if (item.type === "tf") {
        var map = (st && typeof st === "object") ? st : {};
        var ansCount = 0;

        for (var i = 0; i < 4; i++) {
          var chosen = map[i];
          var hasVal = (chosen === true || chosen === false);
          if (hasVal) ansCount++;

          var row = document.getElementById("q-" + idx + "-tfrow-" + i);
          var btnT = document.getElementById("q-" + idx + "-tf-" + i + "-T");
          var btnF = document.getElementById("q-" + idx + "-tf-" + i + "-F");
          if (!row || !btnT || !btnF) continue;

          row.classList.remove("row-correct", "row-wrong");
          btnT.className = "tf-btn";
          btnF.className = "tf-btn";

          var rowReveal = (currentMode === "instant" && hasVal) || isExamSubmitted;
          var rightBool = item.items[i].a;

          if (!rowReveal) {
            if (chosen === true) btnT.classList.add("selected");
            if (chosen === false) btnF.classList.add("selected");
          } else {
            var isRowRight = hasVal && (chosen === rightBool);
            row.classList.add(isRowRight ? "row-correct" : "row-wrong");
            var rightBtn = rightBool ? btnT : btnF;
            var wrongBtn = rightBool ? btnF : btnT;

            if (isRowRight) {
              rightBtn.classList.add("correct");
              if (animateTarget === i) rightBtn.classList.add("anim-ok");
            } else {
              rightBtn.classList.add("correct-hint");
              if (hasVal) {
                wrongBtn.classList.add("wrong");
                if (animateTarget === i) wrongBtn.classList.add("anim-err");
              }
            }
          }
        }

        if ((currentMode === "instant" && ansCount === 4) || isExamSubmitted) {
          showQuestionFeedback(idx);
        }
      } else {
        // Short answer (sa)
        var saWrap = document.getElementById("q-" + idx + "-sawrap");
        var saInput = document.getElementById("q-" + idx + "-sa");
        var saCells = document.getElementById("q-" + idx + "-sacells");
        var saBtn = document.getElementById("q-" + idx + "-sacheck");
        var val = (st && typeof st === "object" && st.val !== undefined) ? String(st.val) : "";
        var checked = !!(st && st.checked);

        if (saInput && saInput.value !== val) saInput.value = val;
        if (saCells) saCells.innerHTML = renderSaCellsHtml(val);
        if (saWrap) saWrap.classList.remove("sa-correct", "sa-wrong");

        var saReveal = (currentMode === "instant" && checked) || isExamSubmitted;
        if (saReveal) {
          var isOk = isShortAnsMatch(val, item.a);
          if (saWrap) saWrap.classList.add(isOk ? "sa-correct" : "sa-wrong");
          if (saInput && isExamSubmitted) saInput.disabled = true;
          if (saBtn && currentMode === "instant") saBtn.textContent = isOk ? "Đúng ✓" : "Kiểm tra lại";
          showQuestionFeedback(idx);
        }
      }
    }

    function applySavedVisuals() {
      if (focusMode) {
        if (focusPool.length > 0) paintQuestionState(getCurrentFocusActiveIdx(), false);
        updateDockUI();
      } else {
        for (var idx = 0; idx < activeQuestions.length; idx++) {
          if (userState[idx] !== undefined || isExamSubmitted) paintQuestionState(idx, false);
        }
      }
      if (isExamSubmitted) showResultBanner(false);
    }

    function toggleBookmark(idx, clickX, clickY) {
      var item = activeQuestions[idx];
      if (!item) return;
      if (markedMap[item.rawId]) delete markedMap[item.rawId];
      else markedMap[item.rawId] = 1;

      var isMarked = !!markedMap[item.rawId];
      var btn = document.getElementById("mark-" + idx);
      if (btn) {
        btn.classList.toggle("marked", isMarked);
        if (isMarked && effectsEnabled) {
          btn.classList.remove("pop");
          requestAnimationFrame(function() {
            btn.classList.add("pop");
            if (clickX && clickY) spawnBurst(clickX, clickY, 6, 3.0, ["#f59e0b", "#fbbf24", "#fde047"]);
          });
        }
      }
      saveProgress();

      if (!focusMode && currentStatus === "marked") applyListVisibility();
    }

    function firePositiveFx(clickX, clickY, popLabel, checkMilestone) {
      tickStat(els.statCorrect);
      playCorrectSfx(currentStreak);
      if (effectsEnabled) {
        requestAnimationFrame(function() {
          var bx = clickX || fxW * 0.5;
          var by = clickY || fxH * 0.45;
          spawnTouchRing(bx, by, "#16a34a");
          spawnBurst(bx, by, 12, 4.3);
          if (popLabel) showFloatPop(bx, by, popLabel);
          if (checkMilestone && (currentStreak === 5 || currentStreak === 10 || currentStreak === 20 || currentStreak === 50 || currentStreak === 100)) {
            showToast("Combo x" + currentStreak + " câu đúng trọn vẹn");
            if (currentStreak >= 10) fireConfetti();
          }
        });
      } else if (checkMilestone && (currentStreak === 5 || currentStreak === 10 || currentStreak === 20 || currentStreak === 50 || currentStreak === 100)) {
        showToast("Combo x" + currentStreak + " câu đúng trọn vẹn");
      }
    }

    function handleMcq(idx, chosenIdx, clickX, clickY) {
      if (currentMode === "exam" && isExamSubmitted) return;

      cancelAutoNext();
      var wasUnanswered = (userState[idx] === undefined || userState[idx] === null);
      userState[idx] = chosenIdx;
      paintQuestionState(idx, true);

      var isRight = (chosenIdx === activeQuestions[idx].a);
      if (currentMode === "instant") {
        if (isRight) {
          if (wasUnanswered) {
            currentStreak++;
            if (currentStreak > bestStreak) bestStreak = currentStreak;
          }
          if (focusMode) {
            scheduleAutoNext(activeQuestions[idx].e ? 2100 : 680);
          }
        } else {
          currentStreak = 0;
        }
      } else if (focusMode) {
        scheduleAutoNext(240);
      }

      updateStats();
      saveProgress();
      if (!focusMode && currentStatus !== "all") applyListVisibility();

      if (currentMode === "instant") {
        if (isRight) {
          var popTxt = wasUnanswered
            ? (currentStreak >= 3 ? ("+0,25đ · x" + currentStreak) : "+0,25đ")
            : "";
          firePositiveFx(clickX, clickY, popTxt, wasUnanswered);
        } else {
          tickStat(els.statWrong);
          playWrongSfx();
        }
      } else {
        playToneAsync(520, 0, 0.06, "sine", 0.03);
      }
    }

    function handleTf(idx, subIdx, valBool, clickX, clickY) {
      if (currentMode === "exam" && isExamSubmitted) return;

      cancelAutoNext();
      if (!userState[idx] || typeof userState[idx] !== "object") userState[idx] = {};
      var alreadyAnsweredRow = (userState[idx][subIdx] === true || userState[idx][subIdx] === false);
      if (currentMode === "instant" && alreadyAnsweredRow) return;

      userState[idx][subIdx] = valBool;
      paintQuestionState(idx, subIdx);

      var ev = evaluateQuestion(idx);

      if (currentMode === "instant") {
        var isSubRight = (valBool === activeQuestions[idx].items[subIdx].a);
        if (ev.done) {
          if (ev.fullCorrect) {
            currentStreak++;
            if (currentStreak > bestStreak) bestStreak = currentStreak;
            var popTxt = currentStreak >= 3 ? ("+1,00đ · x" + currentStreak) : "+1,00đ";
            firePositiveFx(clickX, clickY, popTxt, true);
            if (focusMode) scheduleAutoNext(2200);
          } else {
            currentStreak = 0;
            if (isSubRight) {
              playCorrectSfx(0);
              if (effectsEnabled && clickX && clickY) spawnBurst(clickX, clickY, 8, 3.6);
            } else {
              playWrongSfx();
            }
            tickStat(els.statWrong);
          }
        } else {
          if (isSubRight) {
            playCorrectSfx(currentStreak);
            if (effectsEnabled && clickX && clickY) {
              spawnTouchRing(clickX, clickY, "#16a34a");
              spawnBurst(clickX, clickY, 8, 3.6);
            }
          } else {
            playWrongSfx();
          }
        }
      } else {
        playToneAsync(520, 0, 0.055, "sine", 0.03);
        if (focusMode && ev.done) scheduleAutoNext(340);
      }

      updateStats();
      saveProgress();
      if (!focusMode && currentStatus !== "all") applyListVisibility();
    }

    function handleSaInput(idx, rawVal) {
      if (currentMode === "exam" && isExamSubmitted) return;
      var prev = (userState[idx] && typeof userState[idx] === "object") ? userState[idx] : { val: "", checked: false };
      userState[idx] = { val: rawVal, checked: prev.checked };

      var saCells = document.getElementById("q-" + idx + "-sacells");
      if (saCells) saCells.innerHTML = renderSaCellsHtml(rawVal);

      updateStats();
      saveProgress();
    }

    function handleSaCheck(idx, clickX, clickY) {
      if (currentMode !== "instant") return;
      cancelAutoNext();

      var saInput = document.getElementById("q-" + idx + "-sa");
      var val = saInput ? saInput.value.trim() : "";
      if (!val) {
        if (saInput) {
          saInput.focus();
          saInput.classList.remove("anim-err");
          void saInput.offsetWidth;
          saInput.classList.add("anim-err");
        }
        playWrongSfx();
        return;
      }

      var wasChecked = !!(userState[idx] && userState[idx].checked);
      userState[idx] = { val: val, checked: true };
      paintQuestionState(idx, true);

      var isRight = isShortAnsMatch(val, activeQuestions[idx].a);
      var bx = clickX, by = clickY;
      if ((!bx || !by) && saInput) {
        var r = saInput.getBoundingClientRect();
        bx = r.left + r.width / 2;
        by = r.top + r.height / 2;
      }

      if (isRight) {
        if (!wasChecked) {
          currentStreak++;
          if (currentStreak > bestStreak) bestStreak = currentStreak;
        }
        var popTxt = !wasChecked
          ? (currentStreak >= 3 ? ("+0,25đ · x" + currentStreak) : "+0,25đ")
          : "";
        firePositiveFx(bx, by, popTxt, !wasChecked);
        if (focusMode) scheduleAutoNext(2100);
      } else {
        currentStreak = 0;
        tickStat(els.statWrong);
        playWrongSfx();
      }

      updateStats();
      saveProgress();
      if (!focusMode && currentStatus !== "all") applyListVisibility();
    }

    function showQuestionFeedback(idx) {
      var item = activeQuestions[idx];
      var st = userState[idx];
      var fb = document.getElementById("q-" + idx + "-fb");
      var exp = document.getElementById("q-" + idx + "-exp");

      if (fb) {
        if (item.type === "mcq") {
          var rightL = LETTERS[item.a];
          if (st === item.a) {
            fb.className = "feedback show ok";
            fb.textContent = "Chính xác · Đáp án " + rightL + " (+0,25đ)";
          } else if (st === undefined || st === null) {
            fb.className = "feedback show err";
            fb.textContent = "Chưa chọn · Đáp án đúng là " + rightL;
          } else {
            fb.className = "feedback show err";
            fb.textContent = "Chưa đúng · Đáp án đúng là " + rightL;
          }
        } else if (item.type === "tf") {
          var ev = evaluateQuestion(idx);
          var ptsStr = ev.earned.toFixed(2).replace(".", ",");
          var keyStr = [];
          for (var i = 0; i < 4; i++) {
            keyStr.push(item.items[i].k + ") " + (item.items[i].a ? "Đ" : "S"));
          }
          if (ev.fullCorrect) {
            fb.className = "feedback show ok";
            fb.textContent = "Đúng 4/4 ý (+" + ptsStr + "đ) · " + keyStr.join(" · ");
          } else if (ev.partial) {
            fb.className = "feedback show partial";
            fb.textContent = "Đúng " + ev.subRight + "/4 ý (+" + ptsStr + " / 1,00đ) · " + keyStr.join(" · ");
          } else {
            fb.className = "feedback show err";
            fb.textContent = "Chưa đúng ý nào (0,00 / 1,00đ) · " + keyStr.join(" · ");
          }
        } else {
          var val = (st && st.val !== undefined) ? String(st.val).trim() : "";
          if (val && isShortAnsMatch(val, item.a)) {
            fb.className = "feedback show ok";
            fb.textContent = "Chính xác · Đáp án " + item.a + " (+0,25đ)";
          } else if (!val) {
            fb.className = "feedback show err";
            fb.textContent = "Chưa nhập · Đáp án đúng là " + item.a;
          } else {
            fb.className = "feedback show err";
            fb.textContent = "Chưa đúng · Bạn nhập \"" + val + "\", đáp án đúng là " + item.a;
          }
        }
      }
      if (exp) exp.classList.add("show");
    }

    function animateScoreCountUp(targetScore) {
      var start = performance.now();
      var duration = 560;
      function frame(now) {
        var progress = Math.min(1, (now - start) / duration);
        var eased = 1 - Math.pow(1 - progress, 3);
        els.resultScoreBig.textContent = (targetScore * eased).toFixed(2) + " / 10.00";
        if (progress < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }

    function showResultBanner(animate) {
      var earnedPts = 0, maxPts = 0;
      var mcqOk = 0, mcqTot = 0;
      var tfSubOk = 0, tfSubTot = 0, tfFull = 0, tfTot = 0;
      var saOk = 0, saTot = 0;
      var hasAnyWrong = false;

      for (var i = 0; i < activeQuestions.length; i++) {
        var item = activeQuestions[i];
        var ev = evaluateQuestion(i);
        earnedPts += ev.earned;
        maxPts += ev.max;
        if (!ev.fullCorrect) hasAnyWrong = true;

        if (item.type === "mcq") { mcqTot++; if (ev.fullCorrect) mcqOk++; }
        else if (item.type === "tf") { tfTot++; tfSubTot += 4; tfSubOk += ev.subRight; if (ev.fullCorrect) tfFull++; }
        else { saTot++; if (ev.fullCorrect) saOk++; }
      }

      var score10 = maxPts > 0 ? (earnedPts / maxPts) * 10 : 0;
      var grade = score10 >= 9 ? "Xuất sắc"
        : (score10 >= 8 ? "Rất tốt"
        : (score10 >= 6.5 ? "Khá tốt" : "Cần ôn lại câu sai"));

      var parts = [];
      if (mcqTot > 0) parts.push("TN: " + mcqOk + "/" + mcqTot);
      if (tfTot > 0) parts.push("Đ/S: " + tfSubOk + "/" + tfSubTot + " ý (" + tfFull + "/" + tfTot + " trọn)");
      if (saTot > 0) parts.push("TLN: " + saOk + "/" + saTot);
      if (examSeconds > 0) parts.push(formatTime(examSeconds));

      els.resultMeta.textContent = parts.join(" · ");
      els.resultGrade.textContent = grade;
      els.bannerRetryWrongBtn.style.display = hasAnyWrong ? "inline-flex" : "none";
      els.resultBanner.classList.add("show");

      if (animate && effectsEnabled) {
        animateScoreCountUp(score10);
        if (score10 >= 8) {
          fireConfetti();
          playFanfareSfx();
        } else {
          playToneAsync(440, 0, 0.18, "triangle", 0.055);
        }
      } else {
        els.resultScoreBig.textContent = score10.toFixed(2) + " / 10.00";
        if (animate && score10 >= 8) playFanfareSfx();
      }
    }

    function updateStats() {
      var total = activeQuestions.length;
      var doneCount = 0, fullCorrectCount = 0, wrongOrPartialCount = 0;
      var earnedPts = 0, maxPts = 0;

      for (var idx = 0; idx < total; idx++) {
        var ev = evaluateQuestion(idx);
        maxPts += ev.max;
        if (ev.done) doneCount++;

        if (ev.evaluated) {
          earnedPts += ev.earned;
          if (ev.fullCorrect) fullCorrectCount++;
          else if (ev.done || isExamSubmitted || (activeQuestions[idx].type === "tf" && ev.hasWrong)) {
            wrongOrPartialCount++;
          }
        }
      }

      var score10 = maxPts > 0 ? (earnedPts / maxPts) * 10 : 0;
      var ratio = total > 0 ? (doneCount / total) : 0;

      els.statProgress.textContent = doneCount + "/" + total;
      els.statCorrect.textContent = "Đúng " + fullCorrectCount;
      els.statWrong.textContent = "Sai " + wrongOrPartialCount;
      els.statScore.textContent = score10.toFixed(2) + "đ";
      els.listMapText.textContent = "Mục lục · " + doneCount + "/" + total;
      els.progressBar.style.transform = "scaleX(" + ratio.toFixed(4) + ")";

      if (currentMode === "instant" && currentStreak >= 3) {
        els.statStreak.textContent = "Combo x" + currentStreak;
        els.statStreak.classList.add("show");
      } else {
        els.statStreak.classList.remove("show");
      }
      document.body.classList.toggle("hot-streak", currentMode === "instant" && currentStreak >= 5);

      var showRetry = (wrongOrPartialCount > 0);
      els.listRetryBtn.style.display = showRetry ? "inline-flex" : "none";
      els.sheetRetryWrongBtn.style.display = showRetry ? "inline-flex" : "none";
      if (typeof syncDesktopSidebarStats === "function") {
        syncDesktopSidebarStats(doneCount, total, fullCorrectCount, wrongOrPartialCount, score10);
      }
    }

    function retryWrong() {
      closeAllSheets();
      var wrongRawIds = [];
      for (var idx = 0; idx < activeQuestions.length; idx++) {
        var ev = evaluateQuestion(idx);
        if (ev.evaluated && !ev.fullCorrect) {
          wrongRawIds.push(activeQuestions[idx].rawId);
        }
      }
      if (wrongRawIds.length > 0) {
        initQuiz(true, wrongRawIds);
        window.scrollTo(0, 0);
      }
    }

    function applyListVisibility() {
      for (var idx = 0; idx < activeQuestions.length; idx++) {
        var card = document.getElementById("card-" + idx);
        if (!card) continue;
        card.style.display = matchesFilters(idx) ? "" : "none";
      }
    }

    function applyFilters() {
      renderActiveChips();
      if (focusMode) {
        rebuildFocusPool(false);
        renderCurrentFocusCard("");
      } else {
        applyListVisibility();
      }
    }

    function setFocusMode(enabled) {
      cancelAutoNext();
      focusMode = !!enabled;
      syncSettingsUI();
      renderQuiz();
      applySavedVisuals();
      saveProgress();
      window.scrollTo(0, 0);
    }

    /* =========================================================================
       GẮN SỰ KIỆN
       ========================================================================= */
    document.addEventListener("click", function(e) {
      if (e.target.closest("[data-close-sheet]")) {
        closeAllSheets();
      }
    });

    els.sheetBackdrop.addEventListener("click", closeAllSheets);
    els.settingsOpenBtn.addEventListener("click", function() { openSheet(els.settingsSheet); });

    els.themeGrid.addEventListener("click", function(e) {
      var sw = e.target.closest(".theme-swatch");
      if (!sw) return;
      var t = sw.getAttribute("data-theme-pick");
      if (t) { window.setTheme(t, true); if (IS_EMBEDDED) window.parent.postMessage({ type: "studyhub:set-theme", theme: t }, "*"); }
    });

    els.autoNextCheck.addEventListener("change", function() {
      autoNextEnabled = !!this.checked;
      if (!autoNextEnabled) cancelAutoNext();
      saveProgress();
    });

    els.fxCheck.addEventListener("change", function() {
      effectsEnabled = !!this.checked;
      setTheme(currentTheme, true);
    });

    els.sfxCheck.addEventListener("change", function() {
      soundEnabled = !!this.checked;
      if (soundEnabled) playToneAsync(660, 0, 0.1, "triangle", 0.055);
      if (APP_CONFIG.AUTO_SAVE) {
        try { localStorage.setItem(APP_CONFIG.STORAGE_KEY + "_sfx", soundEnabled ? "1" : "0"); } catch (e) {}
      }
    });

    els.sheetShuffleBtn.addEventListener("click", function() {
      closeAllSheets();
      initQuiz(true);
      window.scrollTo(0, 0);
    });
    els.sheetResetBtn.addEventListener("click", function() {
      closeAllSheets();
      clearProgress();
      initQuiz(false);
      window.scrollTo(0, 0);
    });
    els.sheetRetryWrongBtn.addEventListener("click", retryWrong);

    // Map Sheet
    els.mapNextUnansweredBtn.addEventListener("click", jumpToNextUnanswered);
    els.navGrid.addEventListener("click", function(e) {
      var dot = e.target.closest(".nav-dot");
      if (!dot) return;
      var jumpIdx = parseInt(dot.getAttribute("data-jump"), 10);
      if (isNaN(jumpIdx)) return;

      closeAllSheets();
      if (focusMode) {
        var p = focusPool.indexOf(jumpIdx);
        if (p === -1) {
          currentStatus = "all";
          els.searchInput.value = "";
          syncSettingsUI();
          rebuildFocusPool(false);
          p = focusPool.indexOf(jumpIdx);
        }
        if (p !== -1) goFocusPoolPos(p);
      } else {
        var card = document.getElementById("card-" + jumpIdx);
        if (card) {
          card.style.display = "";
          card.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    });

    // Xử lý chọn đáp án TN, Đúng/Sai, Trả lời ngắn & đánh dấu câu hỏi
    els.quizContainer.addEventListener("click", function(e) {
      var optBtn = e.target.closest("[data-opt]");
      if (optBtn) {
        var qIdx = parseInt(optBtn.getAttribute("data-q"), 10);
        var optIdx = parseInt(optBtn.getAttribute("data-opt"), 10);
        if (!isNaN(qIdx) && !isNaN(optIdx)) handleMcq(qIdx, optIdx, e.clientX, e.clientY);
        return;
      }
      var tfBtn = e.target.closest("[data-tf-q]");
      if (tfBtn) {
        var tq = parseInt(tfBtn.getAttribute("data-tf-q"), 10);
        var ti = parseInt(tfBtn.getAttribute("data-tf-i"), 10);
        var tv = tfBtn.getAttribute("data-tf-val") === "true";
        if (!isNaN(tq) && !isNaN(ti)) handleTf(tq, ti, tv, e.clientX, e.clientY);
        return;
      }
      var saBtn = e.target.closest("[data-sa-check]");
      if (saBtn) {
        var sq = parseInt(saBtn.getAttribute("data-sa-check"), 10);
        if (!isNaN(sq)) handleSaCheck(sq, e.clientX, e.clientY);
        return;
      }
      var markBtn = e.target.closest("[data-mark]");
      if (markBtn) {
        var mq = parseInt(markBtn.getAttribute("data-mark"), 10);
        if (!isNaN(mq)) toggleBookmark(mq, e.clientX, e.clientY);
        return;
      }
    });

    els.quizContainer.addEventListener("input", function(e) {
      var saInp = e.target.closest("[data-sa-q]");
      if (!saInp) return;
      var sq = parseInt(saInp.getAttribute("data-sa-q"), 10);
      if (!isNaN(sq)) handleSaInput(sq, saInp.value);
    });

    els.quizContainer.addEventListener("keydown", function(e) {
      if (e.key !== "Enter") return;
      var saInp = e.target.closest("[data-sa-q]");
      if (!saInp) return;
      var sq = parseInt(saInp.getAttribute("data-sa-q"), 10);
      if (!isNaN(sq)) {
        e.preventDefault();
        handleSaCheck(sq, 0, 0);
      }
    });

    // Điều hướng dock, tìm kiếm, bộ lọc phần/chế độ/trạng thái
    if (els.prevQBtn) {
      els.prevQBtn.addEventListener("click", function() {
        if (focusPoolPos > 0) goFocusPoolPos(focusPoolPos - 1, "prev");
      });
    }
    if (els.nextQBtn) {
      els.nextQBtn.addEventListener("click", function() {
        if (focusPoolPos < focusPool.length - 1) goFocusPoolPos(focusPoolPos + 1, "next");
      });
    }
    if (els.dockCenterBtn) els.dockCenterBtn.addEventListener("click", function() { openSheet(els.mapSheet); });
    if (els.listMapBtn) els.listMapBtn.addEventListener("click", function() { openSheet(els.mapSheet); });
    if (els.listRetryBtn) els.listRetryBtn.addEventListener("click", retryWrong);
    if (els.bannerRetryWrongBtn) els.bannerRetryWrongBtn.addEventListener("click", retryWrong);
    if (els.bannerResetBtn) {
      els.bannerResetBtn.addEventListener("click", function() {
        clearProgress();
        initQuiz(false);
        window.scrollTo(0, 0);
      });
    }
    if (els.listTopBtn) {
      els.listTopBtn.addEventListener("click", function() {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
    if (els.searchToggleBtn) {
      els.searchToggleBtn.addEventListener("click", function() {
        var open = els.searchBar.classList.toggle("open");
        if (open && els.searchInput) els.searchInput.focus();
      });
    }
    if (els.searchCloseBtn) {
      els.searchCloseBtn.addEventListener("click", function() {
        els.searchBar.classList.remove("open");
        if (els.searchInput && els.searchInput.value) {
          els.searchInput.value = "";
          applyFilters();
        }
      });
    }
    if (els.searchInput) {
      els.searchInput.addEventListener("input", function() {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applyFilters, 140);
      });
    }
    if (els.topicSelect) {
      els.topicSelect.addEventListener("change", function() {
        currentTopic = this.value || "all";
        initQuiz(false);
        window.scrollTo(0, 0);
      });
    }
    if (els.viewChips) {
      els.viewChips.addEventListener("click", function(e) {
        var b = e.target.closest("[data-view]");
        if (!b) return;
        setFocusMode(b.getAttribute("data-view") === "focus");
      });
    }
    if (els.statusChips) {
      els.statusChips.addEventListener("click", function(e) {
        var b = e.target.closest("[data-status]");
        if (!b) return;
        currentStatus = b.getAttribute("data-status") || "all";
        syncSettingsUI();
        applyFilters();
        closeAllSheets();
      });
    }
    if (els.activeChips) {
      els.activeChips.addEventListener("click", function(e) {
        if (!e.target.closest("#clearAllFiltersBtn, .f-chip-clear")) return;
        var topicChanged = (currentTopic !== "all");
        currentTopic = "all";
        currentStatus = "all";
        if (els.topicSelect) els.topicSelect.value = "all";
        if (els.searchInput) els.searchInput.value = "";
        syncSettingsUI();
        if (topicChanged) initQuiz(false);
        else applyFilters();
      });
    }

    // Vuốt trái/phải đổi câu trên điện thoại
    var touchStartX = 0, touchStartY = 0;
    els.quizContainer.addEventListener("touchstart", function(e) {
      if (!focusMode || !e.touches || !e.touches[0]) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });

    els.quizContainer.addEventListener("touchend", function(e) {
      if (!focusMode || !e.changedTouches || !e.changedTouches[0]) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        if (dx < 0 && focusPoolPos < focusPool.length - 1) goFocusPoolPos(focusPoolPos + 1, "next");
        else if (dx > 0 && focusPoolPos > 0) goFocusPoolPos(focusPoolPos - 1, "prev");
      }
    }, { passive: true });

    // Phím tắt bàn phím
    document.addEventListener("keydown", function(e) {
      if (e.key === "Escape" && activeSheetId) {
        closeAllSheets();
        return;
      }
      if (!focusMode || focusPool.length === 0 || activeSheetId) return;
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      var key = e.key.toLowerCase();
      var activeIdx = getCurrentFocusActiveIdx();
      var activeItem = activeQuestions[activeIdx];

      if (key === "arrowright" || key === "enter" || key === " ") {
        e.preventDefault();
        if (focusPoolPos < focusPool.length - 1) goFocusPoolPos(focusPoolPos + 1, "next");
      } else if (key === "arrowleft") {
        e.preventDefault();
        if (focusPoolPos > 0) goFocusPoolPos(focusPoolPos - 1, "prev");
      } else if (key === "s") {
        e.preventDefault();
        toggleBookmark(activeIdx, 0, 0);
      } else if (key === "n") {
        e.preventDefault();
        jumpToNextUnanswered();
      } else if (activeItem && activeItem.type === "mcq") {
        var map = { "1": 0, "a": 0, "2": 1, "b": 1, "3": 2, "c": 2, "4": 3, "d": 3 };
        if (map[key] !== undefined) {
          e.preventDefault();
          handleMcq(activeIdx, map[key], 0, 0);
        }
      }
    });

    window.addEventListener("scroll", function() {
      isUserScrolling = true;
      clearTimeout(scrollIdleTimer);
      scrollIdleTimer = setTimeout(function() { isUserScrolling = false; }, 120);
    }, { passive: true });

    /* =========================================================================
       TÍNH NĂNG MỚI & GIAO DIỆN TRÌNH DUYỆT (SOURCE-DRIVEN: MDN WEB DOCS)
       ========================================================================= */
    var FONT_SCALES = [0.92, 1.0, 1.12, 1.24];
    var FONT_LABELS = ["A-", "A", "A+", "A++"];
    var fontScaleIdx = 1;
    var activeSpeakIdx = -1;
    var pomoFocusMin = 25;
    var pomoBreakMin = 5;
    try {
      var _pf = parseInt(localStorage.getItem("studyhub_pomo_focus_min"), 10);
      var _pb = parseInt(localStorage.getItem("studyhub_pomo_break_min"), 10);
      if (!isNaN(_pf) && _pf >= 1 && _pf <= 180) pomoFocusMin = _pf;
      if (!isNaN(_pb) && _pb >= 1 && _pb <= 60) pomoBreakMin = _pb;
    } catch (e) {}
    var pomoMode = "focus";
    var pomoRemaining = pomoFocusMin * 60;
    var pomoTimerId = null;

    var browserEls = {
      fontSizeBtn: document.getElementById("fontSizeBtn"),
      fontSizeLabel: document.getElementById("fontSizeLabel"),
      analyticsOpenBtn: document.getElementById("analyticsOpenBtn"),
      fullscreenBtn: document.getElementById("fullscreenBtn"),
      fullscreenIcon: document.getElementById("fullscreenIcon"),
      shortcutsOpenBtn: document.getElementById("shortcutsOpenBtn"),
      sidebarToggleBtn: document.getElementById("sidebarToggleBtn"),
      bannerAnalyticsBtn: document.getElementById("bannerAnalyticsBtn"),
      analyticsSheet: document.getElementById("analyticsSheet"),
      analyticsBody: document.getElementById("analyticsBody"),
      shortcutsSheet: document.getElementById("shortcutsSheet"),
      sideScoreBadge: document.getElementById("sideScoreBadge"),
      sideMasteryRing: document.getElementById("sideMasteryRing"),
      sideMasteryPct: document.getElementById("sideMasteryPct"),
      sideDoneVal: document.getElementById("sideDoneVal"),
      sideAccVal: document.getElementById("sideAccVal"),
      sideNotesVal: document.getElementById("sideNotesVal"),
      sideMapTitle: document.getElementById("sideMapTitle"),
      desktopNavGrid: document.getElementById("desktopNavGrid"),
      sideNextUnansweredBtn: document.getElementById("sideNextUnansweredBtn"),
      sidePrintBtn: document.getElementById("sidePrintBtn"),
      sideExportBtn: document.getElementById("sideExportBtn"),
      sideImportBtn: document.getElementById("sideImportBtn"),
      sheetExportBtn: document.getElementById("sheetExportBtn"),
      sheetImportBtn: document.getElementById("sheetImportBtn"),
      sheetPrintBtn: document.getElementById("sheetPrintBtn"),
      importJsonInput: document.getElementById("importJsonInput"),
      pomoModeTabs: document.getElementById("pomoModeTabs"),
      pomoTimeDisplay: document.getElementById("pomoTimeDisplay"),
      pomoStatusText: document.getElementById("pomoStatusText"),
      pomoToggleBtn: document.getElementById("pomoToggleBtn"),
      pomoResetBtn: document.getElementById("pomoResetBtn")
    };

    function loadBrowserPrefs() {
      try {
        var savedScale = parseInt(localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_fscale"), 10);
        if (!isNaN(savedScale) && savedScale >= 0 && savedScale < FONT_SCALES.length) {
          fontScaleIdx = savedScale;
        }
        var savedSidebar = localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_sidebar_collapsed");
        if (savedSidebar === "1") document.body.classList.add("sidebar-collapsed");

        var rawNotes = localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_notes");
        if (rawNotes) {
          var parsedNotes = JSON.parse(rawNotes);
          if (parsedNotes && typeof parsedNotes === "object") questionNotes = parsedNotes;
        }
        var rawHist = localStorage.getItem(APP_CONFIG.STORAGE_KEY + "_history");
        if (rawHist) {
          var parsedHist = JSON.parse(rawHist);
          if (Array.isArray(parsedHist)) examHistory = parsedHist;
        }
      } catch (e) {}
      applyFontScale(false);
    }

    function applyFontScale(announce) {
      document.documentElement.style.setProperty("--quiz-font-scale", String(FONT_SCALES[fontScaleIdx]));
      if (browserEls.fontSizeLabel) browserEls.fontSizeLabel.textContent = FONT_LABELS[fontScaleIdx];
      var fc = document.getElementById("sheetFontChips");
      if (fc) {
        var btns = fc.querySelectorAll("[data-fscale]");
        for (var i = 0; i < btns.length; i++) {
          btns[i].classList.toggle("active", Number(btns[i].getAttribute("data-fscale")) === fontScaleIdx);
        }
      }
      try { localStorage.setItem(APP_CONFIG.STORAGE_KEY + "_fscale", String(fontScaleIdx)); } catch (e) {}
      if (announce) showToast("Cỡ chữ: " + Math.round(FONT_SCALES[fontScaleIdx] * 100) + "%");
    }

    function saveNotesStorage() {
      try { localStorage.setItem(APP_CONFIG.STORAGE_KEY + "_notes", JSON.stringify(questionNotes)); } catch (e) {}
    }

    function saveHistoryStorage() {
      try { localStorage.setItem(APP_CONFIG.STORAGE_KEY + "_history", JSON.stringify(examHistory.slice(0, 12))); } catch (e) {}
    }

    // 1. Fullscreen API (Standard Promise-based toggle + fullscreenchange sync)
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API/Guide
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/Document/exitFullscreen
    function syncFullscreenUI() {
      var isFs = !!document.fullscreenElement;
      if (browserEls.fullscreenBtn) browserEls.fullscreenBtn.classList.toggle("active", isFs);
      if (browserEls.fullscreenIcon) {
        browserEls.fullscreenIcon.innerHTML = isFs
          ? '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>'
          : '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>';
      }
    }

    function toggleBrowserFullscreen() {
      if (!document.documentElement.requestFullscreen) {
        showToast("Trình duyệt không hỗ trợ toàn màn hình.");
        return;
      }
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(function() {
          showToast("Không thể thoát chế độ toàn màn hình.");
        });
      } else {
        document.documentElement.requestFullscreen().catch(function() {
          showToast("Trình duyệt chặn chế độ toàn màn hình trong khung này.");
        });
      }
    }
    document.addEventListener("fullscreenchange", syncFullscreenUI);

    // 2. Web Speech API Text-to-Speech for Vietnamese Questions
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisUtterance
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API
    function stopSpeaking() {
      if (window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
      if (activeSpeakIdx !== -1) {
        var prevBtn = document.getElementById("speak-" + activeSpeakIdx);
        if (prevBtn) prevBtn.classList.remove("is-active");
        activeSpeakIdx = -1;
      }
    }

    function speakQuestion(idx) {
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") {
        showToast("Trình duyệt chưa hỗ trợ đọc giọng nói.");
        return;
      }
      if (activeSpeakIdx === idx) {
        stopSpeaking();
        return;
      }
      stopSpeaking();
      var item = activeQuestions[idx];
      if (!item) return;

      var parts = [];
      if (item.qPre) parts.push(item.qPre);
      if (item.table && item.table.title) parts.push(item.table.title);
      if (item.img && item.img.caption) parts.push(item.img.caption);
      if (item.q) parts.push(item.q);
      if (item.type === "mcq" && item.o) {
        for (var i = 0; i < item.o.length; i++) {
          parts.push("Đáp án " + LETTERS[i] + ": " + item.o[i]);
        }
      } else if (item.type === "tf" && item.items) {
        for (var j = 0; j < item.items.length; j++) {
          parts.push("Ý " + item.items[j].k + ": " + item.items[j].text);
        }
      }

      var utter = new SpeechSynthesisUtterance(parts.join(". "));
      utter.lang = "vi-VN";
      utter.rate = 1.02;
      var voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      for (var v = 0; v < voices.length; v++) {
        if (voices[v].lang && voices[v].lang.toLowerCase().indexOf("vi") === 0) {
          utter.voice = voices[v];
          break;
        }
      }
      utter.onend = stopSpeaking;
      utter.onerror = stopSpeaking;

      activeSpeakIdx = idx;
      var btn = document.getElementById("speak-" + idx);
      if (btn) btn.classList.add("is-active");
      window.speechSynthesis.speak(utter);
    }

    // 3. Desktop Sidebar Sync (Mastery Ring + Live Navigator Grid)
    function syncDesktopSidebarStats(doneCount, total, correctCount, wrongCount, score10) {
      var pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
      var evaluatedCount = correctCount + wrongCount;
      var acc = evaluatedCount > 0 ? Math.round((correctCount / evaluatedCount) * 100) : 0;
      var noteCount = 0;
      for (var nk in questionNotes) {
        if (questionNotes[nk] && String(questionNotes[nk]).trim()) noteCount++;
      }
      var markCount = Object.keys(markedMap).length;

      if (browserEls.sideScoreBadge) browserEls.sideScoreBadge.textContent = score10.toFixed(2) + "đ";
      if (browserEls.sideMasteryRing) browserEls.sideMasteryRing.style.setProperty("--pct", String(pct));
      if (browserEls.sideMasteryPct) browserEls.sideMasteryPct.textContent = pct + "%";
      if (browserEls.sideDoneVal) browserEls.sideDoneVal.textContent = doneCount + "/" + total;
      if (browserEls.sideAccVal) browserEls.sideAccVal.textContent = acc + "%";
      if (browserEls.sideNotesVal) browserEls.sideNotesVal.textContent = noteCount + " / " + markCount;
      if (browserEls.sideMapTitle) browserEls.sideMapTitle.textContent = "Mục lục (" + total + " câu)";
    }

    function syncDesktopNavGrid() {
      if (!browserEls.desktopNavGrid) return;
      var htmlArr = [];
      var curActive = (focusMode && focusPool.length > 0) ? getCurrentFocusActiveIdx() : -1;
      for (var idx = 0; idx < activeQuestions.length; idx++) {
        var item = activeQuestions[idx];
        var ev = evaluateQuestion(idx);
        var cls = "nav-dot";
        if (idx === curActive) cls += " is-current";
        else if (ev.evaluated) {
          if (ev.fullCorrect) cls += " st-correct";
          else if (ev.partial) cls += " st-partial";
          else cls += " st-wrong";
        } else if (ev.hasAnyInput) {
          cls += " st-selected";
        }
        if (markedMap[item.rawId]) cls += " is-marked";
        htmlArr.push('<button type="button" class="' + cls + '" data-side-jump="' + idx + '">' + (idx + 1) + '</button>');
      }
      browserEls.desktopNavGrid.innerHTML = htmlArr.join("");
    }

    // 4. Pomodoro Focus Timer
    function renderPomoUI() {
      if (browserEls.pomoTimeDisplay) browserEls.pomoTimeDisplay.textContent = formatTime(pomoRemaining);
      if (browserEls.pomoToggleBtn) {
        browserEls.pomoToggleBtn.textContent = pomoTimerId ? "Tạm dừng" : (pomoMode === "focus" ? "Bắt đầu tập trung" : "Bắt đầu nghỉ");
      }
      if (browserEls.pomoStatusText) {
        browserEls.pomoStatusText.textContent = pomoTimerId ? (pomoMode === "focus" ? "Đang tập trung" : "Đang nghỉ ngơi") : "Sẵn sàng";
      }
    }

    function stopPomo() {
      if (pomoTimerId) {
        clearInterval(pomoTimerId);
        pomoTimerId = null;
      }
      renderPomoUI();
    }

    function setPomoMode(mode) {
      stopPomo();
      pomoMode = mode;
      pomoRemaining = (mode === "focus" ? pomoFocusMin : pomoBreakMin) * 60;
      if (browserEls.pomoModeTabs) {
        var tabs = browserEls.pomoModeTabs.querySelectorAll(".pomo-tab");
        for (var i = 0; i < tabs.length; i++) {
          tabs[i].classList.toggle("active", tabs[i].getAttribute("data-pomo-mode") === mode);
        }
      }
      renderPomoUI();
    }

    function initCustomPomoSetup() {
      if (!browserEls.pomoTimeDisplay || document.getElementById("pomoCustomRow")) return;
      var card = browserEls.pomoTimeDisplay.closest(".side-card") || browserEls.pomoTimeDisplay.parentNode;
      if (!card) return;
      var row = document.createElement("div");
      row.id = "pomoCustomRow";
      row.className = "pomo-custom-row";
      row.innerHTML =
        '<label class="pomo-field"><span>Học (phút)</span><input type="number" id="pomoFocusInput" min="1" max="180" value="' + pomoFocusMin + '"></label>' +
        '<label class="pomo-field"><span>Nghỉ (phút)</span><input type="number" id="pomoBreakInput" min="1" max="60" value="' + pomoBreakMin + '"></label>';
      var actions = browserEls.pomoToggleBtn ? browserEls.pomoToggleBtn.parentNode : null;
      if (actions && actions.parentNode === card) {
        card.insertBefore(row, actions);
      } else {
        card.appendChild(row);
      }
      var fIn = document.getElementById("pomoFocusInput");
      var bIn = document.getElementById("pomoBreakInput");
      function applyCustomPomo() {
        var fv = parseInt(fIn.value, 10);
        var bv = parseInt(bIn.value, 10);
        if (!isNaN(fv) && fv >= 1 && fv <= 180) pomoFocusMin = fv;
        if (!isNaN(bv) && bv >= 1 && bv <= 60) pomoBreakMin = bv;
        try {
          localStorage.setItem("studyhub_pomo_focus_min", String(pomoFocusMin));
          localStorage.setItem("studyhub_pomo_break_min", String(pomoBreakMin));
        } catch (e) {}
        if (!pomoTimerId) {
          pomoRemaining = (pomoMode === "focus" ? pomoFocusMin : pomoBreakMin) * 60;
          renderPomoUI();
        }
      }
      fIn.addEventListener("input", applyCustomPomo);
      bIn.addEventListener("input", applyCustomPomo);
      fIn.addEventListener("change", function() { fIn.value = String(pomoFocusMin); applyCustomPomo(); });
      bIn.addEventListener("change", function() { bIn.value = String(pomoBreakMin); applyCustomPomo(); });
    }

    function togglePomo() {
      if (pomoTimerId) {
        stopPomo();
        return;
      }
      pomoTimerId = setInterval(function() {
        pomoRemaining--;
        if (pomoRemaining <= 0) {
          stopPomo();
          playFanfareSfx();
          showToast(pomoMode === "focus"
            ? ("Hết " + pomoFocusMin + " phút tập trung! Nghỉ " + pomoBreakMin + " phút nhé.")
            : "Hết giờ nghỉ! Sẵn sàng ôn tiếp.");
          setPomoMode(pomoMode === "focus" ? "break" : "focus");
          return;
        }
        renderPomoUI();
      }, 1000);
      renderPomoUI();
    }

    // 6. Export / Import JSON using Blob + URL.createObjectURL + URL.revokeObjectURL
    // Source: https://developer.mozilla.org/en-US/docs/Web/API/URL/createObjectURL_static
    // Source: https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/blob
    function exportStudyBackup() {
      var backup = {
        app: "hoa12-polymer-backup",
        exportedAt: new Date().toISOString(),
        userState: userState,
        markedMap: markedMap,
        questionNotes: questionNotes,
        examHistory: examHistory
      };
      var blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "hoa12-polymer-backup.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
      showToast("Đã tải tệp sao lưu tiến độ & ghi chú!");
    }

    function importStudyBackup(file) {
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function(ev) {
        try {
          var data = JSON.parse(String(ev.target.result || "{}"));
          if (!data || typeof data !== "object") throw new Error("Invalid");
          if (data.userState && typeof data.userState === "object") userState = data.userState;
          if (data.markedMap && typeof data.markedMap === "object") markedMap = data.markedMap;
          if (data.questionNotes && typeof data.questionNotes === "object") {
            questionNotes = data.questionNotes;
            saveNotesStorage();
          }
          if (Array.isArray(data.examHistory)) {
            examHistory = data.examHistory;
            saveHistoryStorage();
          }
          renderQuiz();
          applySavedVisuals();
          updateStats();
          paintAllNavDots();
          flushSaveProgress();
          showToast("Đã khôi phục tiến độ và ghi chú thành công!");
        } catch (err) {
          showToast("Tệp JSON không hợp lệ hoặc bị lỗi.");
        }
      };
      reader.readAsText(file);
    }

    // 7. Analytics & Exam History
    function recordExamHistory() {
      var total = activeQuestions.length;
      var earned = 0, maxPts = 0, correct = 0;
      for (var i = 0; i < total; i++) {
        var ev = evaluateQuestion(i);
        maxPts += ev.max;
        if (ev.evaluated) {
          earned += ev.earned;
          if (ev.fullCorrect) correct++;
        }
      }
      var score10 = maxPts > 0 ? (earned / maxPts) * 10 : 0;
      examHistory.unshift({
        date: new Date().toLocaleString("vi-VN"),
        score: score10.toFixed(2),
        correct: correct,
        total: total,
        duration: formatTime(examSeconds)
      });
      if (examHistory.length > 12) examHistory = examHistory.slice(0, 12);
      saveHistoryStorage();
    }

    function renderAnalyticsSheet() {
      if (!browserEls.analyticsBody) return;
      var total = activeQuestions.length;
      var done = 0, fullCorrect = 0, evaluated = 0;
      var byType = {
        mcq: { label: "Phần I · Trắc nghiệm", done: 0, ok: 0, total: 0 },
        tf:  { label: "Phần II · Đúng / Sai", done: 0, ok: 0, total: 0 },
        sa:  { label: "Phần III · Trả lời ngắn", done: 0, ok: 0, total: 0 }
      };
      var byTopic = [];
      for (var t = 0; t < TOPIC_SHORT.length; t++) {
        byTopic.push({ idx: t, label: TOPIC_SHORT[t], total: 0, done: 0, ok: 0 });
      }

      for (var i = 0; i < total; i++) {
        var q = activeQuestions[i];
        var ev = evaluateQuestion(i);
        byType[q.type].total++;
        if (byTopic[q.t]) byTopic[q.t].total++;
        if (ev.done) {
          done++;
          byType[q.type].done++;
          if (byTopic[q.t]) byTopic[q.t].done++;
        }
        if (ev.evaluated) {
          evaluated++;
          if (ev.fullCorrect) {
            fullCorrect++;
            byType[q.type].ok++;
            if (byTopic[q.t]) byTopic[q.t].ok++;
          }
        }
      }

      var accPct = evaluated > 0 ? Math.round((fullCorrect / evaluated) * 100) : 0;
      var weakestTopic = null;
      var weakestScore = 101;
      for (var k = 0; k < byTopic.length; k++) {
        if (byTopic[k].done > 0) {
          var rate = Math.round((byTopic[k].ok / byTopic[k].done) * 100);
          if (rate < weakestScore) {
            weakestScore = rate;
            weakestTopic = byTopic[k];
          }
        }
      }

      var htmlParts = [];
      htmlParts.push(
        '<div class="analytics-kpi-grid">' +
          '<div class="kpi-tile"><div class="kpi-val">' + done + '/' + total + '</div><div class="kpi-lbl">Đã làm</div></div>' +
          '<div class="kpi-tile"><div class="kpi-val">' + accPct + '%</div><div class="kpi-lbl">Chính xác</div></div>' +
          '<div class="kpi-tile"><div class="kpi-val">' + bestStreak + '</div><div class="kpi-lbl">Combo cao nhất</div></div>' +
        '</div>'
      );

      if (weakestTopic && weakestScore < 100) {
        htmlParts.push(
          '<div class="s-block" style="margin-bottom:14px;">' +
            '<button type="button" class="act-btn act-warn" style="width:100%;" data-focus-topic="' + weakestTopic.idx + '">' +
              'Ôn ngay phần yếu nhất: ' + escapeHtml(weakestTopic.label) + ' (' + weakestScore + '%)' +
            '</button>' +
          '</div>'
        );
      }

      htmlParts.push('<div class="s-block"><span class="s-label">Theo dạng câu hỏi Bộ GD&amp;ĐT</span><div class="topic-bar-list">');
      ["mcq", "tf", "sa"].forEach(function(typeKey) {
        var row = byType[typeKey];
        if (!row.total) return;
        var pct = Math.round((row.ok / row.total) * 100);
        htmlParts.push(
          '<div class="topic-bar-item">' +
            '<div class="topic-bar-head"><span>' + row.label + '</span><span>' + row.ok + '/' + row.total + ' đúng (' + pct + '%)</span></div>' +
            '<div class="topic-bar-track"><div class="topic-bar-fill" style="width:' + pct + '%"></div></div>' +
          '</div>'
        );
      });
      htmlParts.push('</div></div>');

      htmlParts.push('<div class="s-block"><span class="s-label">Theo 9 phần đề cương</span><div class="topic-bar-list">');
      for (var p = 0; p < byTopic.length; p++) {
        var tp = byTopic[p];
        if (!tp.total) continue;
        var tpct = Math.round((tp.ok / tp.total) * 100);
        htmlParts.push(
          '<div class="topic-bar-item">' +
            '<div class="topic-bar-head"><span>' + escapeHtml(tp.label) + '</span><span>' + tp.ok + '/' + tp.total + ' (' + tpct + '%)</span></div>' +
            '<div class="topic-bar-track"><div class="topic-bar-fill" style="width:' + tpct + '%"></div></div>' +
          '</div>'
        );
      }
      htmlParts.push('</div></div>');

      browserEls.analyticsBody.innerHTML = htmlParts.join("");
    }

    // Event bindings for new browser UI controls
    if (browserEls.fontSizeBtn) {
      browserEls.fontSizeBtn.addEventListener("click", function() {
        fontScaleIdx = (fontScaleIdx + 1) % FONT_SCALES.length;
        applyFontScale(true);
      });
    }
    var sheetFontChipsEl = document.getElementById("sheetFontChips");
    if (sheetFontChipsEl) {
      sheetFontChipsEl.addEventListener("click", function(e) {
        var b = e.target.closest("[data-fscale]");
        if (!b) return;
        fontScaleIdx = Number(b.getAttribute("data-fscale"));
        applyFontScale(true);
      });
    }
    var sheetAnalyticsBtnEl = document.getElementById("sheetAnalyticsBtn");
    if (sheetAnalyticsBtnEl) {
      sheetAnalyticsBtnEl.addEventListener("click", function() {
        renderAnalyticsSheet();
        openSheet(browserEls.analyticsSheet);
      });
    }
    if (browserEls.analyticsOpenBtn) {
      browserEls.analyticsOpenBtn.addEventListener("click", function() {
        renderAnalyticsSheet();
        openSheet(browserEls.analyticsSheet);
      });
    }
    if (browserEls.bannerAnalyticsBtn) {
      browserEls.bannerAnalyticsBtn.addEventListener("click", function() {
        renderAnalyticsSheet();
        openSheet(browserEls.analyticsSheet);
      });
    }
    if (browserEls.fullscreenBtn) {
      browserEls.fullscreenBtn.addEventListener("click", toggleBrowserFullscreen);
    }
    if (browserEls.shortcutsOpenBtn) {
      browserEls.shortcutsOpenBtn.addEventListener("click", function() {
        openSheet(browserEls.shortcutsSheet);
      });
    }
    if (browserEls.sidebarToggleBtn) {
      browserEls.sidebarToggleBtn.addEventListener("click", function() {
        var collapsed = document.body.classList.toggle("sidebar-collapsed");
        try { localStorage.setItem(APP_CONFIG.STORAGE_KEY + "_sidebar_collapsed", collapsed ? "1" : "0"); } catch (e) {}
      });
    }
    if (browserEls.sideNextUnansweredBtn) {
      browserEls.sideNextUnansweredBtn.addEventListener("click", jumpToNextUnanswered);
    }
    if (browserEls.desktopNavGrid) {
      browserEls.desktopNavGrid.addEventListener("click", function(e) {
        var btn = e.target.closest("[data-side-jump]");
        if (!btn) return;
        var idx = Number(btn.getAttribute("data-side-jump"));
        if (focusMode) {
          var pos = focusPool.indexOf(idx);
          if (pos === -1) {
            currentTopic = "all";
            currentStatus = "all";
            els.searchInput.value = "";
            syncSettingsUI();
            rebuildFocusPool(false);
            pos = focusPool.indexOf(idx);
          }
          if (pos !== -1) goFocusPoolPos(pos, pos >= focusPoolPos ? "next" : "prev");
        } else {
          var card = document.getElementById("card-" + idx);
          if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
    if (browserEls.pomoModeTabs) {
      browserEls.pomoModeTabs.addEventListener("click", function(e) {
        var tab = e.target.closest("[data-pomo-mode]");
        if (tab) setPomoMode(tab.getAttribute("data-pomo-mode"));
      });
    }
    if (browserEls.pomoToggleBtn) browserEls.pomoToggleBtn.addEventListener("click", togglePomo);
    if (browserEls.pomoResetBtn) browserEls.pomoResetBtn.addEventListener("click", function() { setPomoMode(pomoMode); });
    initCustomPomoSetup();
    renderPomoUI();

    if (browserEls.sideExportBtn) browserEls.sideExportBtn.addEventListener("click", exportStudyBackup);
    if (browserEls.sheetExportBtn) browserEls.sheetExportBtn.addEventListener("click", exportStudyBackup);
    if (browserEls.sideImportBtn) browserEls.sideImportBtn.addEventListener("click", function() { browserEls.importJsonInput.click(); });
    if (browserEls.sheetImportBtn) browserEls.sheetImportBtn.addEventListener("click", function() { browserEls.importJsonInput.click(); });
    if (browserEls.importJsonInput) {
      browserEls.importJsonInput.addEventListener("change", function() {
        if (this.files && this.files[0]) {
          importStudyBackup(this.files[0]);
          this.value = "";
        }
      });
    }
    if (browserEls.sidePrintBtn) browserEls.sidePrintBtn.addEventListener("click", function() { window.print(); });
    if (browserEls.sheetPrintBtn) browserEls.sheetPrintBtn.addEventListener("click", function() { closeAllSheets(); setTimeout(function() { window.print(); }, 180); });

    if (browserEls.analyticsBody) {
      browserEls.analyticsBody.addEventListener("click", function(e) {
        var btn = e.target.closest("[data-focus-topic]");
        if (!btn) return;
        currentTopic = btn.getAttribute("data-focus-topic");
        currentStatus = "all";
        closeAllSheets();
        applyFilters();
        showToast("Đã lọc phần yếu nhất để ôn tập!");
      });
    }

    // Delegated click & input handlers for TTS and Personal Notes inside quizContainer
    els.quizContainer.addEventListener("click", function(e) {
      var speakBtn = e.target.closest("[data-speak]");
      if (speakBtn) {
        speakQuestion(Number(speakBtn.getAttribute("data-speak")));
        return;
      }
      var noteBtn = e.target.closest("[data-note-toggle]");
      if (noteBtn) {
        var nIdx = Number(noteBtn.getAttribute("data-note-toggle"));
        var box = document.getElementById("notebox-" + nIdx);
        if (box) {
          var isOpen = box.classList.toggle("open");
          noteBtn.classList.toggle("is-active", isOpen);
          if (isOpen) {
            var ta = document.getElementById("noteinput-" + nIdx);
            if (ta) ta.focus();
          }
        }
      }
    });

    els.quizContainer.addEventListener("input", function(e) {
      var ta = e.target.closest("[data-note-raw]");
      if (!ta) return;
      var rawId = ta.getAttribute("data-note-raw");
      var nIdx = ta.getAttribute("data-note-idx");
      var val = ta.value;
      if (val.trim()) questionNotes[rawId] = val;
      else delete questionNotes[rawId];
      saveNotesStorage();
      var btn = document.getElementById("notebtn-" + nIdx);
      if (btn) btn.classList.toggle("has-note", !!val.trim());
      updateStats();
    });

    // Global browser keyboard shortcuts (/, F, R, ?)
    document.addEventListener("keydown", function(e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        openSheet(browserEls.shortcutsSheet);
      } else if (e.key === "/" && !activeSheetId) {
        e.preventDefault();
        els.searchBar.classList.add("open");
        els.searchInput.focus();
      } else if (e.key.toLowerCase() === "f" && !activeSheetId) {
        e.preventDefault();
        toggleBrowserFullscreen();
      } else if (e.key.toLowerCase() === "r" && !activeSheetId && focusMode && focusPool.length > 0) {
        e.preventDefault();
        speakQuestion(getCurrentFocusActiveIdx());
      }
    });

    /* =========================================================================
       MÀN HÌNH CHỜ 12 MÔN & BỘ NẠP MÔN HỌC TÁCH RỜI
       ========================================================================= */
    var currentSubjectId = "hoa12";
    /* =========================================================================
       KHỞI CHẠY WORKSPACE MÔN HỌC
       ========================================================================= */
    loadBrowserPrefs();
    initTheme();

    /* =========================================================================
       TOUCH GLOW (NHẸ · KHÔNG NẢY · ĐÃ DỌN MÃ THỪA JELLY SPRING)
       ========================================================================= */
    (function initCleanButtonGlow() {
      var groupIds = [
        "hubThemeSwitch",
        "viewChips",
        "statusChips",
        "themeGrid",
        "sheetFontChips",
        "pomoModeTabs"
      ];
      for (var i = 0; i < groupIds.length; i++) {
        var el = document.getElementById(groupIds[i]);
        if (el) el.classList.add("jelly-group");
      }

      /* Touch glow removed for clean zero-flash clicks */
    })();

/* =========================================================================
       KHỞI ĐỘNG THẲNG KHU VỰC LÀM BÀI + TỰ ĐỒNG BỘ THANH TIẾN ĐỘ VỀ STUDY HUB
       ========================================================================= */
    (function bootStandaloneSubjectWorkspace() {
      const data = window.SUBJECT_DATA;
      if (!data) return;

      // 1. Nạp thông tin & câu hỏi của môn vào workspace gốc
      document.title = data.title + " — Study Hub";
      if (typeof TOPIC_SHORT !== "undefined" && Array.isArray(data.topics)) {
        TOPIC_SHORT.length = 0;
        data.topics.forEach((t) => TOPIC_SHORT.push(t));
      }
      if (typeof APP_CONFIG !== "undefined") {
        APP_CONFIG.STORAGE_KEY = "studyhub_" + data.id + "_v1";
      }
      if (typeof RAW_QUESTIONS !== "undefined" && Array.isArray(data.questions)) {
        RAW_QUESTIONS.length = 0;
        data.questions.forEach((q, idx) => {
          q.id = idx;
          RAW_QUESTIONS.push(q);
        });
      }

      document.querySelectorAll(".brand-title, .topbar-title, #topbarTitle").forEach((el) => {
        el.textContent = data.title;
      });
      const topTag = document.getElementById("topbarTag");
      if (topTag) topTag.textContent = data.tag || (data.questions.length + " câu");

      // Populate topic select dropdown cleanly
      const topicSel = document.getElementById("topicSelect");
      if (topicSel && Array.isArray(data.topics)) {
        topicSel.innerHTML = '<option value="all">Tất cả các phần</option>' +
          data.topics.map((t, i) => '<option value="' + i + '">' + String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;") + '</option>').join("");
      }

      // 2. Ẩn Welcome Hub, gỡ class hub-open để mở thẳng khu vực làm bài
      document.body.classList.remove("hub-open", "hub-is-open");
      const wh = document.getElementById("welcomeHub");
      if (wh) {
        wh.classList.remove("is-expanded");
        wh.classList.add("is-hidden");
      }

      // 3. Nút quay lại Study Hub (trỏ về ../ trên GitHub Pages)
      const homeBtn = document.getElementById("hubHomeBtn");
      if (homeBtn) {
        const cleanBtn = homeBtn.cloneNode(true);
        cleanBtn.innerHTML = '<svg class="svg-ic" style="width:18px;height:18px;" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>';
        cleanBtn.title = "Quay về Study Hub";
        homeBtn.parentNode.replaceChild(cleanBtn, homeBtn);
        cleanBtn.addEventListener("click", () => {
          if (IS_EMBEDDED) {
            window.parent.postMessage({ type: "studyhub:close" }, "*");
          } else if (window.location.protocol === "http:" || window.location.protocol === "https:") {
            window.location.href = data.hubUrl || "../";
          } else if (typeof showToast === "function") {
            showToast("Trên GitHub sẽ quay về Study Hub (" + (data.hubUrl || "../") + ")");
          }
        });
      }

      // 4. Khởi tạo quiz & đồng bộ thanh tiến độ (studyhub_pct_<id>) về Study Hub
      if (typeof rebuildSearchCacheForCurrentQuestions === "function") rebuildSearchCacheForCurrentQuestions();
      if (typeof initQuiz === "function") initQuiz(false);
      if (typeof syncDesktopNavGrid === "function") syncDesktopNavGrid();
      if (typeof updateStats === "function") updateStats();

      const syncPctToHub = () => {
        try {
          const total = Math.max(1, (typeof activeQuestions !== "undefined" ? activeQuestions.length : 1));
          let done = 0;
          if (typeof evaluateQuestion === "function" && typeof activeQuestions !== "undefined") {
            for (let i = 0; i < activeQuestions.length; i++) {
              if (evaluateQuestion(i).done) done++;
            }
          }
          const pct = Math.min(100, Math.round((done / total) * 100));
          localStorage.setItem("studyhub_pct_" + data.id, String(pct));
          if (IS_EMBEDDED) window.parent.postMessage({ type: "studyhub:progress" }, "*");
        } catch (e) {}
      };

      // Hook into click/input events to keep HUB- progress bar continuously synced
      document.addEventListener("click", () => setTimeout(syncPctToHub, 80), { passive: true });
      syncPctToHub();
    })();
