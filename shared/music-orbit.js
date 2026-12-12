/* =========================================================================
   STUDY HUB — ORBIT IMAGES MUSIC PLAYER (PORTED FROM REACT BITS ORBITIMAGES)
   - Props: ellipse, rotation=-8deg, duration=30s, depth=0.6,
            draggable=true, clickToFront=true, hoverSpeed=0.3
   - Full audio controls: Play/Pause, Seek bar, Volume slider, Mute/Unmute
   ========================================================================= */
(function initOrbitMusicPlayer() {
  if ((window.__STUDYHUB_EMBED === true || /[?&]embed=1(?:&|$)/.test(window.location.search))) {
    document.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-music-trigger]");
      if (btn) window.parent.postMessage({ type: "studyhub:open-music" }, "*");
    });
    return;
  }
  var tracks = Array.isArray(window.STUDYHUB_TRACKS) ? window.STUDYHUB_TRACKS : [];
  if (!tracks.length) return;

  var mediaBase = (typeof window.STUDYHUB_MEDIA_BASE === "string") ? window.STUDYHUB_MEDIA_BASE : "music/";
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function resolveAsset(path) {
    if (!path) return "";
    if (/^(https?:\/\/|data:|blob:|\/|\.\.?\/)/i.test(path)) return path;
    return mediaBase + path;
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return "0:00";
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  // Persistent audio element & state
  var audio = new Audio();
  audio.preload = "metadata";
  var savedVol = 0.75;
  var savedMuted = false;
  var savedIdx = 0;
  try {
    var v = parseFloat(localStorage.getItem("studyhub_music_vol"));
    if (!isNaN(v) && v >= 0 && v <= 1) savedVol = v;
    savedMuted = localStorage.getItem("studyhub_music_muted") === "1";
    var idx = parseInt(localStorage.getItem("studyhub_music_idx"), 10);
    if (!isNaN(idx) && idx >= 0 && idx < tracks.length) savedIdx = idx;
  } catch (e) {}

  audio.volume = savedVol;
  audio.muted = savedMuted;

  var activeIdx = savedIdx;
  var pendingResumePos = null;
  var shouldResumePlay = false;
  try {
    var savedPos = parseFloat(localStorage.getItem("studyhub_music_pos"));
    var savedPlaying = localStorage.getItem("studyhub_music_playing") === "1";
    var savedTs = parseInt(localStorage.getItem("studyhub_music_ts"), 10);
    if (!isNaN(savedPos) && savedPos > 0) pendingResumePos = savedPos;
    if (savedPlaying && !isNaN(savedTs) && (Date.now() - savedTs) < 60000) {
      shouldResumePlay = true;
    }
  } catch (e) {}

  function savePlaybackSnapshot() {
    try {
      localStorage.setItem("studyhub_music_idx", String(activeIdx));
      localStorage.setItem("studyhub_music_pos", isFinite(audio.currentTime) ? audio.currentTime.toFixed(2) : "0");
      localStorage.setItem("studyhub_music_playing", isPlaying ? "1" : "0");
      localStorage.setItem("studyhub_music_ts", String(Date.now()));
    } catch (e) {}
  }

  window.addEventListener("pagehide", savePlaybackSnapshot);
  window.addEventListener("beforeunload", savePlaybackSnapshot);
  document.addEventListener("visibilitychange", function() {
    if (document.hidden) savePlaybackSnapshot();
  });

  var isPlaying = false;
  var isOpen = false;
  var isSeeking = false;

  // Build Overlay DOM once
  var overlay = document.createElement("div");
  overlay.className = "orbit-music-overlay";
  overlay.id = "orbitMusicOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Nhạc");

  overlay.innerHTML =
    '<div class="orbit-music-sheet">' +
      '<div class="orbit-music-header">' +
        '<span class="orbit-music-heading">Nhạc</span>' +
        '<button type="button" class="orbit-music-close" id="orbitMusicClose" aria-label="Đóng trình phát nhạc">' +
          '<svg class="svg-ic" style="width:16px;height:16px;" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="orbit-stage" id="orbitStage">' +
        '<svg class="orbit-path-svg" id="orbitPathSvg" aria-hidden="true"></svg>' +
        '<div class="orbit-center-label">' +
          '<div class="orbit-center-title" id="orbitCenterTitle"></div>' +
          '<div class="orbit-center-sub" id="orbitCenterSub"></div>' +
        '</div>' +
      '</div>' +
      '<div class="orbit-player-bar">' +
        '<div class="orbit-seek-row">' +
          '<span class="orbit-time" id="orbitCurTime">0:00</span>' +
          '<input type="range" class="orbit-range" id="orbitSeekBar" min="0" max="1000" value="0" aria-label="Tua bài hát">' +
          '<span class="orbit-time is-right" id="orbitDurTime">0:00</span>' +
        '</div>' +
        '<div class="orbit-controls-row">' +
          '<div class="orbit-transport">' +
            '<button type="button" class="orbit-ctrl-btn" id="orbitPrevBtn" aria-label="Bài trước">' +
              '<svg class="svg-ic" style="width:15px;height:15px;" viewBox="0 0 24 24"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>' +
            '</button>' +
            '<button type="button" class="orbit-ctrl-btn is-primary" id="orbitPlayBtn" aria-label="Phát hoặc dừng nhạc">' +
              '<svg class="svg-ic" id="orbitPlayIcon" style="width:16px;height:16px;fill:currentColor;" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>' +
            '</button>' +
            '<button type="button" class="orbit-ctrl-btn" id="orbitNextBtn" aria-label="Bài tiếp theo">' +
              '<svg class="svg-ic" style="width:15px;height:15px;" viewBox="0 0 24 24"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="orbit-volume-wrap">' +
            '<button type="button" class="orbit-ctrl-btn" id="orbitMuteBtn" aria-label="Bật hoặc tắt tiếng">' +
              '<svg class="svg-ic" id="orbitMuteIcon" style="width:15px;height:15px;" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>' +
            '</button>' +
            '<input type="range" class="orbit-range orbit-volume-range" id="orbitVolBar" min="0" max="100" value="' + Math.round(savedVol * 100) + '" aria-label="Âm lượng">' +
          '</div>' +
        '</div>' +
        '<div class="orbit-status-note" id="orbitStatusNote"></div>' +
      '</div>' +
    '</div>';

  document.body.appendChild(overlay);

  var stage = document.getElementById("orbitStage");
  var pathSvg = document.getElementById("orbitPathSvg");
  var centerTitle = document.getElementById("orbitCenterTitle");
  var centerSub = document.getElementById("orbitCenterSub");
  var curTimeEl = document.getElementById("orbitCurTime");
  var durTimeEl = document.getElementById("orbitDurTime");
  var seekBar = document.getElementById("orbitSeekBar");
  var prevBtn = document.getElementById("orbitPrevBtn");
  var playBtn = document.getElementById("orbitPlayBtn");
  var playIcon = document.getElementById("orbitPlayIcon");
  var nextBtn = document.getElementById("orbitNextBtn");
  var muteBtn = document.getElementById("orbitMuteBtn");
  var muteIcon = document.getElementById("orbitMuteIcon");
  var volBar = document.getElementById("orbitVolBar");
  var statusNote = document.getElementById("orbitStatusNote");
  var closeBtn = document.getElementById("orbitMusicClose");

  var SVG_PLAY = '<polygon points="6 4 20 12 6 20 6 4"/>';
  var SVG_PAUSE = '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
  var SVG_VOL_ON = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
  var SVG_VOL_OFF = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';

  // Create Orbit square items
  var itemEls = tracks.map(function(t, i) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "orbit-item";
    btn.setAttribute("data-orbit-idx", String(i));
    btn.setAttribute("aria-label", "Chọn " + t.title);

    var innerHtml;
    if (t.cover) {
      innerHtml = '<img class="orbit-item-img" src="' + escapeHtml(resolveAsset(t.cover)) + '" alt="' + escapeHtml(t.title) + '">';
    } else {
      innerHtml =
        '<div class="orbit-sleeve is-minimal-num">' +
          '<span class="orbit-sleeve-big">' + escapeHtml(t.title || String(i + 1)) + '</span>' +
        '</div>';
    }
    btn.innerHTML = '<div class="orbit-item-inner">' + innerHtml + '</div>';
    stage.appendChild(btn);
    return btn;
  });

  // =========================================================================
  // ORBIT IMAGES KINEMATICS (Ellipse · Rotation -8deg · Depth 0.6 · Drag · ClickToFront)
  // =========================================================================
  var ROT_RAD = (-8 * Math.PI) / 180;
  var COS_R = Math.cos(ROT_RAD);
  var SIN_R = Math.sin(ROT_RAD);
  var DURATION = 30; // seconds per full revolution
  var BASE_OMEGA = (Math.PI * 2) / DURATION;
  var DEPTH = 0.6;
  var HOVER_SPEED = 0.3;

  var orbitAngle = Math.PI / 2 - (activeIdx / tracks.length) * Math.PI * 2;
  var targetSnapAngle = null;
  var dragVelocity = 0;
  var isHovering = false;
  var isDragging = false;
  var dragStartX = 0;
  var dragMoved = false;
  var lastPointerX = 0;
  var lastTime = 0;
  var rafId = 0;

  function drawOrbitGuide(w, h, rx, ry) {
    var cx = w / 2;
    var cy = h / 2;
    pathSvg.setAttribute("viewBox", "0 0 " + w + " " + h);
    pathSvg.innerHTML =
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" ' +
      'transform="rotate(-8 ' + cx + ' ' + cy + ')" ' +
      'fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="1" />';
  }

  function layoutOrbitFrame() {
    var w = stage.clientWidth || 640;
    var h = stage.clientHeight || 220;
    var isCompact = w < 520;
    var itemSize = isCompact ? 68 : 84;
    var rx = Math.min(w * 0.41, 290);
    var ry = Math.min(h * 0.31, 68);
    var cx = w / 2;
    var cy = h / 2;

    if (stage._lastW !== w || stage._lastH !== h) {
      stage._lastW = w;
      stage._lastH = h;
      drawOrbitGuide(w, h, rx, ry);
    }

    var n = itemEls.length;
    for (var i = 0; i < n; i++) {
      var a = orbitAngle + (i / n) * Math.PI * 2;
      var ex = Math.cos(a) * rx;
      var ey = Math.sin(a) * ry;
      var x = cx + ex * COS_R - ey * SIN_R;
      var y = cy + ex * SIN_R + ey * COS_R;

      // sin(a) === 1 is front-most, sin(a) === -1 is back-most
      var depthNorm = (Math.sin(a) + 1) * 0.5; // 0 (back) .. 1 (front)
      var scale = (1 - DEPTH * 0.42) + depthNorm * (DEPTH * 0.56);
      var opacity = (1 - DEPTH * 0.65) + depthNorm * (DEPTH * 0.65);
      var zIdx = Math.round(10 + depthNorm * 80);

      var el = itemEls[i];
      el.style.width = itemSize + "px";
      el.style.height = itemSize + "px";
      el.style.zIndex = String(zIdx);
      el.style.opacity = opacity.toFixed(3);
      el.style.transform =
        "translate3d(" + (x - itemSize / 2).toFixed(1) + "px, " +
        (y - itemSize / 2).toFixed(1) + "px, 0) scale(" + scale.toFixed(3) + ")";
      el.classList.toggle("is-active", i === activeIdx);
    }
  }

  function stepOrbit(ts) {
    if (!isOpen || document.hidden) {
      rafId = 0;
      return;
    }
    if (!lastTime) lastTime = ts;
    var dt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;

    if (targetSnapAngle !== null) {
      var diff = targetSnapAngle - orbitAngle;
      // Shortest angular path
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      orbitAngle += diff * Math.min(1, dt * 7.5);
      if (Math.abs(diff) < 0.004) {
        orbitAngle = targetSnapAngle;
        targetSnapAngle = null;
      }
    } else if (!isDragging) {
      if (Math.abs(dragVelocity) > 0.01) {
        orbitAngle += dragVelocity * dt;
        dragVelocity *= Math.pow(0.06, dt);
      } else if (!reducedMotion) {
        var speedFactor = isHovering ? HOVER_SPEED : 1;
        orbitAngle += BASE_OMEGA * speedFactor * dt;
      }
    }

    layoutOrbitFrame();
    rafId = requestAnimationFrame(stepOrbit);
  }

  function startOrbitLoop() {
    if (rafId || !isOpen) return;
    lastTime = 0;
    layoutOrbitFrame();
    rafId = requestAnimationFrame(stepOrbit);
  }

  function glideTrackToFront(idx) {
    var desired = Math.PI / 2 - (idx / tracks.length) * Math.PI * 2;
    targetSnapAngle = desired;
  }

  // Drag / Swipe to spin orbit
  stage.addEventListener("pointerenter", function() { isHovering = true; });
  stage.addEventListener("pointerleave", function() { isHovering = false; });

  stage.addEventListener("pointerdown", function(e) {
    isDragging = true;
    dragMoved = false;
    targetSnapAngle = null;
    dragVelocity = 0;
    dragStartX = e.clientX;
    lastPointerX = e.clientX;
    stage.classList.add("is-dragging");
  });

  window.addEventListener("pointermove", function(e) {
    if (!isDragging) return;
    var dx = e.clientX - lastPointerX;
    lastPointerX = e.clientX;
    if (Math.abs(e.clientX - dragStartX) > 6) dragMoved = true;
    var deltaAngle = dx * 0.0065;
    orbitAngle += deltaAngle;
    dragVelocity = deltaAngle * 24;
    layoutOrbitFrame();
  }, { passive: true });

  window.addEventListener("pointerup", function() {
    if (!isDragging) return;
    isDragging = false;
    stage.classList.remove("is-dragging");
  });

  // =========================================================================
  // AUDIO PLAYBACK & UI SYNC
  // =========================================================================
  function syncTriggerPlayingState() {
    var triggers = document.querySelectorAll("[data-music-trigger]");
    for (var i = 0; i < triggers.length; i++) {
      triggers[i].classList.toggle("is-music-playing", isPlaying);
    }
  }

  function syncPlayerUI() {
    var t = tracks[activeIdx] || tracks[0];
    centerTitle.textContent = t.title || ("Bài " + (activeIdx + 1));
    centerSub.textContent = t.artist || "";
    playIcon.innerHTML = isPlaying ? SVG_PAUSE : SVG_PLAY;

    var effMuted = audio.muted || audio.volume <= 0.001;
    muteIcon.innerHTML = effMuted ? SVG_VOL_OFF : SVG_VOL_ON;
    volBar.value = String(audio.muted ? 0 : Math.round(audio.volume * 100));

    if (t.src) {
      statusNote.textContent = "";
    }
    syncTriggerPlayingState();
  }

  function selectTrack(idx, autoPlay, keepPos) {
    activeIdx = (idx + tracks.length) % tracks.length;
    if (!keepPos) pendingResumePos = null;
    try {
      localStorage.setItem("studyhub_music_idx", String(activeIdx));
      if (!keepPos) localStorage.setItem("studyhub_music_pos", "0");
    } catch (e) {}
    glideTrackToFront(activeIdx);

    var t = tracks[activeIdx];
    var resolved = resolveAsset(t.src);
    if (!resolved) {
      audio.pause();
      audio.removeAttribute("src");
      isPlaying = false;
      seekBar.value = "0";
      curTimeEl.textContent = "0:00";
      durTimeEl.textContent = "0:00";
      syncPlayerUI();
      return;
    }

    if (audio.getAttribute("data-src") !== resolved) {
      audio.setAttribute("data-src", resolved);
      audio.src = resolved;
      audio.load();
    }

    if (autoPlay) {
      var p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(function() {
          isPlaying = true;
          syncPlayerUI();
        }).catch(function() {
          isPlaying = false;
          statusNote.textContent = "Không phát được file nhạc — kiểm tra lại đường dẫn trong music/";
          syncPlayerUI();
        });
      }
    } else {
      syncPlayerUI();
    }
  }

  function togglePlay() {
    var t = tracks[activeIdx];
    if (!t || !t.src) {
      statusNote.textContent = "Ô số " + (t ? t.title : "") + " chưa gắn nhạc";
      syncPlayerUI();
      return;
    }
    if (isPlaying) {
      audio.pause();
      isPlaying = false;
      syncPlayerUI();
    } else {
      selectTrack(activeIdx, true);
    }
  }

  stage.addEventListener("click", function(e) {
    if (dragMoved) return;
    var item = e.target.closest("[data-orbit-idx]");
    if (!item) return;
    var idx = parseInt(item.getAttribute("data-orbit-idx"), 10);
    if (!isNaN(idx)) selectTrack(idx, true);
  });

  playBtn.addEventListener("click", togglePlay);
  prevBtn.addEventListener("click", function() { selectTrack(activeIdx - 1, isPlaying); });
  nextBtn.addEventListener("click", function() { selectTrack(activeIdx + 1, isPlaying); });

  muteBtn.addEventListener("click", function() {
    audio.muted = !audio.muted;
    if (!audio.muted && audio.volume <= 0.01) {
      audio.volume = 0.7;
    }
    try {
      localStorage.setItem("studyhub_music_muted", audio.muted ? "1" : "0");
      localStorage.setItem("studyhub_music_vol", audio.volume.toFixed(2));
    } catch (e) {}
    syncPlayerUI();
  });

  volBar.addEventListener("input", function() {
    var val = Math.max(0, Math.min(1, parseInt(this.value, 10) / 100));
    audio.volume = val;
    audio.muted = val <= 0.001;
    try {
      localStorage.setItem("studyhub_music_vol", val.toFixed(2));
      localStorage.setItem("studyhub_music_muted", audio.muted ? "1" : "0");
    } catch (e) {}
    syncPlayerUI();
  });

  seekBar.addEventListener("pointerdown", function() { isSeeking = true; });
  seekBar.addEventListener("input", function() {
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    var sec = (parseInt(this.value, 10) / 1000) * audio.duration;
    curTimeEl.textContent = fmtTime(sec);
  });
  seekBar.addEventListener("change", function() {
    isSeeking = false;
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = (parseInt(this.value, 10) / 1000) * audio.duration;
  });

  var lastSnapTs = 0;
  audio.addEventListener("timeupdate", function() {
    if (isSeeking || !isFinite(audio.duration) || audio.duration <= 0) return;
    curTimeEl.textContent = fmtTime(audio.currentTime);
    durTimeEl.textContent = fmtTime(audio.duration);
    seekBar.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
    var now = Date.now();
    if (now - lastSnapTs > 1000) {
      lastSnapTs = now;
      savePlaybackSnapshot();
    }
  });
  audio.addEventListener("loadedmetadata", function() {
    durTimeEl.textContent = fmtTime(audio.duration);
    if (pendingResumePos !== null && isFinite(audio.duration) && pendingResumePos < audio.duration) {
      audio.currentTime = pendingResumePos;
      curTimeEl.textContent = fmtTime(pendingResumePos);
      seekBar.value = String(Math.round((pendingResumePos / audio.duration) * 1000));
      pendingResumePos = null;
    }
  });
  audio.addEventListener("ended", function() {
    selectTrack(activeIdx + 1, true);
  });

  function openMusicModal() {
    isOpen = true;
    window.__STUDYHUB_MUSIC_OPEN = true;
    if (typeof window.syncCr7Theme === "function") window.syncCr7Theme(false);
    syncPlayerUI();
    layoutOrbitFrame();
    overlay.classList.add("is-open");
    startOrbitLoop();
  }

  function closeMusicModal() {
    isOpen = false;
    window.__STUDYHUB_MUSIC_OPEN = false;
    overlay.classList.remove("is-open");
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (typeof window.syncCr7Theme === "function" && window.currentTheme === "cr7") {
      window.syncCr7Theme(true);
    }
  }

  closeBtn.addEventListener("click", closeMusicModal);
  overlay.addEventListener("click", function(e) {
    if (e.target === overlay) closeMusicModal();
  });
  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape" && isOpen) closeMusicModal();
  });
  document.addEventListener("visibilitychange", function() {
    if (!document.hidden && isOpen) startOrbitLoop();
  });
  window.addEventListener("resize", function() {
    if (isOpen) layoutOrbitFrame();
  }, { passive: true });

  // Bind all triggers (Hub top-left transparent square OR Workspace topbar square)
  document.addEventListener("click", function(e) {
    var btn = e.target.closest("[data-music-trigger]");
    if (!btn) return;
    if (isOpen) closeMusicModal();
    else openMusicModal();
  });

  window.openOrbitMusicPlayer = openMusicModal;
  if (tracks[activeIdx] && tracks[activeIdx].src) {
    if (shouldResumePlay) {
      selectTrack(activeIdx, true, true);
      var unlockOnFirstTap = function() {
        if (!isPlaying && shouldResumePlay) {
          selectTrack(activeIdx, true, true);
        }
        window.removeEventListener("pointerdown", unlockOnFirstTap, true);
      };
      window.addEventListener("pointerdown", unlockOnFirstTap, true);
    } else {
      selectTrack(activeIdx, false, true);
    }
  } else {
    syncPlayerUI();
  }
})();
