# HUB v2 — Đặc tả Thẩm mỹ & Chuyển động: *Ấn phẩm Khảo thí & Bút Dạ Quang* (Concept A — Nhật)

> Trạng thái: **Đã chốt Concept A (Nhật — Kokuyo / Muji) — chờ lệnh bắt đầu code**  
> Phạm vi: Chỉ áp dụng **kỹ thuật 0 đồng, 0 asset ngoài**, khóa **60fps GPU-only** (`transform`, `opacity`, `clip-path`) trên màn hình `390×844` và giữ tuyệt đối luật cô lập `web-exam` trong [AGENTS.md](../../AGENTS.md).

---

## 1. Vấn đề & Định hướng chốt

- **Vấn đề:** Giao diện hiện tại đã chạy ổn nền tảng (`Gear Dial`, Single-Shell Router, SWR `IndexedDB`, 4 ô THPT, Studio 2FA), nhưng bảng màu `paper` còn dính dải tím/hồng đại trà, còn thừa khối `[data-theme="ambient"]`, Thẻ Điểm Canvas còn phẳng (`#0D1420`), và vi tương tác chưa có chất giấy mực học thuật sống động.
- **Hướng chốt:** **Concept A (Nhật — *Editorial Ink & Paper*)** lấy cảm hứng từ vở ôn thi in offset Nhật Bản (Kokuyo / Muji), mực bút bi xanh, bút dạ quang vàng nhạt và dấu mộc đỏ (*hanko*) — kết hợp Thẻ Điểm Canvas **Kỷ yếu Nắng Chiều** mang hơi thở thanh xuân lớp 12.

---

## 2. Hệ màu OKLCH & Chất liệu bề mặt (4 chủ đề — 0 KB mạng)

> Dọn bỏ hoàn toàn khối `[data-theme="ambient"]` thừa khỏi `apps/shared-ui/tokens.css`.  
> Mọi cặp chữ/nền phải đạt WCAG AA (`>= 4.5:1`), kiểm chứng lại bằng `contrast_check.py`.

| Chủ đề | Nền & Chất liệu bề mặt | Màu nhấn chính | Nhấn phụ & Bầu không khí |
| :--- | :--- | :--- | :--- |
| **`paper`** *(Sáng — mặc định)* | Giấy ngà mát `oklch(0.975 0.008 90)`, chữ mực than `oklch(0.20 0.015 260)`, tile SVG `feTurbulence` `128×128` tĩnh (`data:image/svg+xml`, `opacity: 0.032`). | **Xanh mực bút bi** `oklch(0.45 0.14 252)` | **Vàng dạ quang nhạt** `oklch(0.90 0.11 98)` cho `core_point` + **đỏ son dấu mộc** `oklch(0.48 0.15 28)` điểm nhỏ (dấu hạng/lỗi/tem). |
| **`sepia`** *(Ấm)* | Giấy sách cũ `oklch(0.935 0.028 80)`, tile SVG tĩnh `opacity: 0.04`. | **Đỏ son dấu mộc** `oklch(0.46 0.14 28)` | Dịu mắt khi đọc đề cương dài buổi tối. |
| **`night`** *(Đêm)* | Xanh đá đen mực (slate ink) `oklch(0.175 0.018 250)`, ánh sáng phân tầng + viền trong `inset 0 1px 0 oklch(1 0 0 / 0.06)`. | **Xanh băng trầm** `oklch(0.76 0.10 225)` | Không chói mắt, không neon. |
| **`focus`** *(Tập trung)* | Than chì đơn sắc `oklch(0.14 0.004 285)`. | Trắng xám tương phản cao | **Tắt sạch:** vân giấy, blur, âm thanh xúc giác, và mọi animation. |

- **Quy tắc chống lag:** Tuyệt đối **không** dùng CSS `filter: url(#fractalNoise)` trực tiếp lên vùng cuộn. Chỉ dùng `backdrop-filter: blur(12px)` duy nhất trên `.gear-panel` khi Thanh Bánh Răng đang mở.

---

## 3. Thanh Bánh Răng Nửa Hình Cầu (`apps/shared-ui/gear-dial.js`)

- **Hình khối kiểu Nhật:** Đĩa khắc **thước đo giấy can** tinh gọn — vành răng cưa SVG 1 lớp mảnh xoay đồng bộ 1:1 theo `dialPos`, vạch chia độ `38°`, vệt sáng mảnh **xanh mực** tại điểm tiêu cự (`Active Focus Slot`).
- **Vật lý kéo xoay:** Giữ **Pointer Events thuần + quán tính + magnetic snap** đang có (0 KB thư viện ngoài, giữ `web-exam` cô lập tuyệt đối).
- **Âm thanh xúc giác "tách" khô, ấm như nắp bút bấm (Web Audio API):**
  - Tổng hợp bằng toán học (xung ngắn ~`15–20ms`, lọc thấp ấm, 0 file MP3).
  - **Mặc định BẬT** khi kéo xoay/khớp slot.
  - Có **công tắc bật/tắt 1 chạm rõ ràng** ngay trong nhánh `Giao diện` của Thanh Bánh Răng (lưu `localStorage`).
  - Tự động **tắt âm** khi ở chủ đề `focus` hoặc khi `examLocked === true` (đang làm bài thi).

---

## 4. Bản đồ công cụ hiệu ứng & Vi tương tác (60fps GPU-only)

> Nhịp chuyển cảnh chung kiểu **lật trang sách mỏng**: `180ms–220ms`, `cubic-bezier(0.22, 1, 0.36, 1)`, ít nảy, tinh tế.

| Khu vực / Hiệu ứng | Công cụ | Ghi chú hiệu năng & cô lập |
| :--- | :--- | :--- |
| Chuyển trang `Portal ↔ Study ↔ Studio` | **View Transitions API** + `view-transition-name` | Giữ cứng `#hub-gear-dial` (`animation: none`); thẻ môn nở mượt thành đầu trang đề cương (`180–220ms`). |
| Stagger thẻ môn, spring tap, count-up | **`motion@12/mini`** *(đã có ở `motion.js`)* | Chỉ chạy `transform`/`opacity`; không import ở `web-exam`. |
| Xếp lại lưới / đổi tab lớn *(tùy chọn)* | **GSAP `Flip` miễn phí** *(lazy-load chỉ ở `portal`/`study`)* | Fallback chuyển trạng thái tức thì nếu CDN chậm; **CẤM nạp vào `web-exam`**. |
| **Bút dạ quang vàng** quét `Ý cốt lõi` (`core_point`) | **CSS thuần** (`scaleX(0→1)`, `240ms`) | Chỉ chạy ở `web-study` khi lộ đáp án. |
| Phản hồi **4 ô Trả lời ngắn THPT** | **CSS thuần** (`@keyframes` GPU) | Nét viền dưới đậm như phiếu tô BGD&ĐT; gõ hợp lệ nảy nhẹ `1.06`, gõ sai rung ngang `±4px` (`160ms`). |
| Xóa nợ câu sai (`1/2 → 2/2`) | **6–8 chấm sáng `<span>` tái sử dụng** (`280ms`, tự ẩn) | Chỉ ở `web-study`, không dùng vòng lặp Canvas hạt. |
| Đánh lừa độ trễ (`0ms Feel`) | Prefetch khi `pointerenter` / dừng ở slot Bánh Răng + Shimmer `translateX` + IndexedDB SWR | Giữ nguyên độ trễ warm cache `< 30ms` đã đạt. |

---

## 5. Thẻ Điểm Canvas: *Kỷ yếu Nắng Chiều × Giấy Mực Nhật* (`apps/web-exam/exam.js`)

- **Kích thước:** `1080×1350`, vẽ thuần **HTML5 Canvas 2D** (0 KB ảnh ngoài, không `Tainted Canvas`, sắc nét trên `390×844` và `1440×900`).
- **Bố cục:**
  1. **Nền:** Chuyển sắc **xanh trời sau giờ học → nắng vàng ngà chiều tan học**, phủ **2 vệt nắng chéo mờ** như nắng xuyên cửa sổ lớp học.
  2. **Khung giấy trắng in offset ở giữa:** Đường viền lưới mảnh tinh tế (guilloché tối giản), tên thí sinh, mã phòng (`JetBrains Mono`), điểm tổng **xanh mực đậm** gạch nền **vệt bút dạ quang vàng**.
  3. **Con dấu tròn đỏ son (*hanko*)** nhỏ gọn góc phải hiển thị **hạng lớp** (`#1`).
  4. **Thanh điểm 3 phần THPT** + **dãy chấm câu đúng/sai** (tô đặc xanh mực = đúng, rỗng = sai, tuyệt đối **không** lộ đáp án).
  5. **Dòng lời nhắn thanh xuân động theo điểm:**
     - `>= 80%` điểm tối đa: *"Đỉnh chóp! Giữ nhịp này tới ngày thi nhé."*
     - `50% – 79%`: *"Chắc tay lắm rồi, quét nốt mấy câu sai thôi!"*
     - `< 50%`: *"Khởi động ngon lành, mai phục thù!"*

---

## 6. Ranh giới cấm (Not Doing List)

- **CẤM** nạp GSAP, `motion.js`, `ambient-audio-bar`, vân giấy nặng, hạt sáng hoặc âm thanh xúc giác vào `web-exam` khi đang làm bài.
- **CẤM** lăn số kiểu công-tơ-mét ở đồng hồ đếm ngược phòng thi.
- **CẤM** màu tím/hồng mặc định cũ ở `paper` hoặc khối `[data-theme="ambient"]`.
- **CẤM** dùng API trả phí (`Motion+`, `curtains`).

---

## 7. Phạm vi MVP (1 buổi code)

1. Cập nhật `apps/shared-ui/tokens.css`: 4 chủ đề Concept A (*Nhật — Giấy Mực*), bỏ `ambient`, vân giấy 128×128 tĩnh, vệt dạ quang vàng, 4 ô phiếu tô bounce/shake, shimmer.
2. Nâng cấp `apps/shared-ui/gear-dial.js`: vành răng cưa SVG 1 lớp kiểu thước đo giấy can + âm thanh "tách" nắp bút bật sẵn & nút tắt 1 chạm + prefetch khi dừng slot.
3. Nâng cấp `apps/web-study/study.js` (quét dạ quang vàng `core_point` + 6–8 chấm xóa nợ `2/2`) và `apps/shared-ui/short-answer-4box.js` (viền dưới đậm + nảy/rung).
4. Nâng cấp `apps/web-exam/exam.js` → `drawScoreCardCanvas()` theo mẫu **Kỷ yếu Nắng Chiều × Giấy Mực Nhật**.
5. Chạy `contrast_check.py`, `node --check`, `pytest` và kiểm tra cô lập `web-exam`.
