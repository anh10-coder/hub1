/**
 * HUB v2 Web Portal controller: 4-subject combo setup, active subjects (hide empty),
 * wrong-bank debt counters, and 6-char room entry.
 */

import {
  ICONS,
  apiFetch,
  bindFullscreen,
  escapeHtml,
  getDeviceSessionId,
  initSplash,
  initTheme,
} from "../shared-ui/core.js";
import { animatePopover, animateSpringTap, animateStagger } from "../shared-ui/motion.js";

const COMBO_CACHE_KEY = "hub_v2_combo_4";
const FALLBACK_SUBJECTS = [
  { slug: "toan12", name: "Toán Học 12", subtitle: "Hàm số · Tích phân · Oxyz", question_count: 0, has_content: false },
  { slug: "van12", name: "Ngữ Văn 12", subtitle: "Đọc hiểu · Nghị luận", question_count: 0, has_content: false },
  { slug: "anh12", name: "Tiếng Anh 12", subtitle: "Ngữ pháp · Đọc hiểu", question_count: 0, has_content: false },
  { slug: "dia12", name: "Địa Lí 12", subtitle: "Tự nhiên · Kinh tế · Vùng miền", question_count: 0, has_content: false },
  { slug: "su12", name: "Lịch Sử 12", subtitle: "Lịch sử Việt Nam & Thế giới", question_count: 0, has_content: false },
  { slug: "ly12", name: "Vật Lí 12", subtitle: "Dao động · Sóng · Điện", question_count: 0, has_content: false },
  { slug: "hoa12", name: "Hóa Học 12", subtitle: "Hữu cơ · Vô cơ", question_count: 0, has_content: false },
  { slug: "sinh12", name: "Sinh Học 12", subtitle: "Di truyền · Tiến hóa", question_count: 0, has_content: false },
  { slug: "gdktpl12", name: "GDKT & Pháp Luật", subtitle: "Kinh tế · Quyền công dân", question_count: 0, has_content: false },
  { slug: "tin12", name: "Tin Học 12", subtitle: "Mạng · HTML/CSS · CSDL", question_count: 0, has_content: false },
  { slug: "cn12", name: "Công Nghệ 12", subtitle: "Kỹ thuật điện · Điện tử", question_count: 0, has_content: false },
  { slug: "qp12", name: "Quốc Phòng 12", subtitle: "GDQP & An ninh", question_count: 0, has_content: false },
];

const deviceId = getDeviceSessionId();
let allSubjects = [];
let selectedCombo = [];
let draftCombo = [];
let wrongItems = [];

const subjectsContainer = document.getElementById("subjects-container");
const hiddenNoteEl = document.getElementById("hidden-empty-note");
const totalDebtBadge = document.getElementById("total-debt-badge");
const portalAlert = document.getElementById("portal-alert");
const comboDialog = document.getElementById("combo-dialog");
const comboList = document.getElementById("combo-list");
const comboCounter = document.getElementById("combo-counter");
const comboSaveBtn = document.getElementById("combo-save-btn");
const comboError = document.getElementById("combo-error");

function loadCachedCombo() {
  try {
    const parsed = JSON.parse(localStorage.getItem(COMBO_CACHE_KEY) || "[]");
    return Array.isArray(parsed) && parsed.length === 4 ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedCombo(combo) {
  try { localStorage.setItem(COMBO_CACHE_KEY, JSON.stringify(combo)); } catch {}
}

function showAlert(message, tone = "warn") {
  portalAlert.hidden = false;
  portalAlert.className = `callout callout-${tone}`;
  portalAlert.textContent = message;
}

function renderSubjects() {
  const debtBySubject = new Map();
  for (const item of wrongItems) {
    debtBySubject.set(item.subject_id, (debtBySubject.get(item.subject_id) || 0) + 1);
  }

  const totalDebt = wrongItems.length;
  totalDebtBadge.className = `badge ${totalDebt > 0 ? "badge-warn" : "badge-ok"}`;
  totalDebtBadge.textContent = totalDebt > 0 ? `${totalDebt} câu đang nợ` : "Sạch nợ câu sai";

  const hasCombo = selectedCombo.length === 4;
  const targetPool = hasCombo
    ? selectedCombo.map((slug) => allSubjects.find((s) => s.slug === slug)).filter(Boolean)
    : allSubjects;

  const visible = targetPool.filter((s) => s.has_content);
  const hiddenCount = targetPool.length - visible.length;

  subjectsContainer.setAttribute("aria-busy", "false");

  if (visible.length === 0) {
    subjectsContainer.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="font-weight: 600; color: var(--text);">Chưa có môn nào có đề cương trong tổ hợp hiện tại.</p>
        <p style="margin-top: 6px;">Hãy nhập đề cương ở mục Studio hoặc đổi tổ hợp 4 môn.</p>
      </div>
    `;
  } else {
    subjectsContainer.innerHTML = visible
      .map((subj) => {
        const debt = debtBySubject.get(subj.slug) || 0;
        const debtBadge = debt > 0
          ? `<span class="badge badge-warn">${debt} câu nợ</span>`
          : `<span class="badge badge-ok">${ICONS.check} Sạch nợ</span>`;
        return `
          <a class="subject-card" href="../web-study/index.html?subject=${encodeURIComponent(subj.slug)}">
            <div class="stack-sm">
              <div class="row-between">
                <h3>${escapeHtml(subj.name)}</h3>
                <span class="badge badge-primary">${subj.question_count} câu</span>
              </div>
              <p class="text-muted" style="font-size: 0.875rem;">${escapeHtml(subj.subtitle || "Đề cương THPT 2025+")}</p>
            </div>
            <div class="row-between" style="padding-top: 4px;">
              ${debtBadge}
              <span style="font-size: 0.85rem; font-weight: 600; color: var(--primary);">Ôn ngay →</span>
            </div>
          </a>
        `;
      })
      .join("");

    const cards = subjectsContainer.querySelectorAll(".subject-card");
    animateStagger(cards, 0.04);
    cards.forEach((card) => {
      card.addEventListener("pointerdown", () => animateSpringTap(card));
    });
  }

  if (hiddenCount > 0) {
    hiddenNoteEl.hidden = false;
    hiddenNoteEl.textContent = `Đã tự ẩn ${hiddenCount} môn trống chưa có câu hỏi trong ngân hàng đề.`;
  } else {
    hiddenNoteEl.hidden = true;
  }
}

function renderComboPicker() {
  comboCounter.textContent = `${draftCombo.length} / 4 môn`;
  comboSaveBtn.disabled = draftCombo.length !== 4;
  comboList.innerHTML = allSubjects
    .map((subj) => {
      const active = draftCombo.includes(subj.slug);
      return `
        <button type="button" class="combo-chip" data-combo-slug="${escapeHtml(subj.slug)}" aria-pressed="${active}">
          <span>${escapeHtml(subj.name)}</span>
          ${subj.has_content ? `<span class="badge badge-ok" style="font-size:0.7rem;">${subj.question_count}</span>` : ""}
        </button>
      `;
    })
    .join("");
}

function openComboDialog() {
  draftCombo = [...selectedCombo];
  comboError.hidden = true;
  renderComboPicker();
  if (typeof comboDialog.showModal === "function") comboDialog.showModal();
  else comboDialog.setAttribute("open", "");
}

function closeComboDialog() {
  if (typeof comboDialog.close === "function") comboDialog.close();
  else comboDialog.removeAttribute("open");
}

function bindEvents() {
  document.getElementById("edit-combo-btn").addEventListener("click", openComboDialog);
  document.getElementById("combo-cancel-btn").addEventListener("click", closeComboDialog);

  comboList.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-combo-slug]");
    if (!btn) return;
    const slug = btn.dataset.comboSlug;
    comboError.hidden = true;
    if (draftCombo.includes(slug)) {
      draftCombo = draftCombo.filter((s) => s !== slug);
    } else if (draftCombo.length < 4) {
      draftCombo.push(slug);
    } else {
      comboError.hidden = false;
      comboError.textContent = "Bạn đã chọn đủ 4 môn. Hãy bỏ chọn 1 môn trước khi thêm môn khác.";
    }
    renderComboPicker();
  });

  document.getElementById("combo-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (draftCombo.length !== 4) return;
    selectedCombo = [...draftCombo];
    saveCachedCombo(selectedCombo);
    try {
      await apiFetch("/api/progress/combo", {
        method: "PUT",
        body: JSON.stringify({ device_session_id: deviceId, subject_ids: selectedCombo }),
      });
    } catch {
      // Keep local cache even if API is offline
    }
    closeComboDialog();
    renderSubjects();
  });

  const codeInput = document.getElementById("room-code-input");
  const codeErr = document.getElementById("room-code-error");
  codeInput.addEventListener("focus", () => animateSpringTap(codeInput));
  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    codeErr.hidden = true;
  });

  document.getElementById("join-room-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    if (code.length !== 6) {
      codeErr.hidden = false;
      codeErr.textContent = "Vui lòng nhập đủ 6 ký tự mã phòng thi (chữ in hoa và số).";
      codeInput.focus();
      return;
    }
    window.location.href = `../web-exam/index.html?code=${encodeURIComponent(code)}`;
  });
}

async function init() {
  initTheme("[data-theme-switcher]", { onPopoverOpen: animatePopover });
  initSplash();
  bindFullscreen();

  const fsBtn = document.querySelector("[data-fullscreen-btn]");
  if (fsBtn) fsBtn.innerHTML = ICONS.fullscreen;
  document.getElementById("icon-study").innerHTML = ICONS.book;
  document.getElementById("icon-exam").innerHTML = ICONS.exam;
  document.getElementById("nav-studio-link").innerHTML = `${ICONS.studio}<span>Studio</span>`;

  bindEvents();
  selectedCombo = loadCachedCombo();

  try {
    const [subjects, comboRes, debtRes] = await Promise.all([
      apiFetch("/api/subjects"),
      apiFetch(`/api/progress/${encodeURIComponent(deviceId)}/combo`).catch(() => ({ subject_ids: [] })),
      apiFetch(`/api/progress/${encodeURIComponent(deviceId)}/wrong-bank`).catch(() => []),
    ]);
    allSubjects = Array.isArray(subjects) && subjects.length ? subjects : FALLBACK_SUBJECTS;
    if (Array.isArray(comboRes.subject_ids) && comboRes.subject_ids.length === 4) {
      selectedCombo = comboRes.subject_ids;
      saveCachedCombo(selectedCombo);
    }
    wrongItems = Array.isArray(debtRes) ? debtRes : [];
  } catch (err) {
    allSubjects = FALLBACK_SUBJECTS;
    showAlert(`Không thể kết nối máy chủ API (${err.message}). Giao diện đang hiển thị ở chế độ ngoại tuyến.`);
  }

  renderSubjects();
  if (selectedCombo.length !== 4) {
    openComboDialog();
  }
}

init();
