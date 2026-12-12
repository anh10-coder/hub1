/* =========================================================================
   BẢN NHÁP DỮ LIỆU MÔN: GDKT & PHÁP LUẬT
   Thư mục: gdkt-phap-luat-12/questions.js
   - Giữ nguyên id: "gdktpl12" để tự đồng bộ thanh tiến độ về màn hình chờ HUB.
   - Thêm câu hỏi vào mảng questions bên dưới (hỗ trợ 3 dạng: "mcq", "tf", "sa"):

     Mẫu Trắc nghiệm (mcq):
     { t: 0, type: "mcq", q: "Nội dung câu hỏi?", o: ["Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D"], a: 0, e: "Giải thích ngắn" },

     Mẫu Đúng/Sai (tf):
     { t: 1, type: "tf", q: "Nội dung câu dẫn:", items: [
       { text: "Ý a", a: true }, { text: "Ý b", a: false }, { text: "Ý c", a: true }, { text: "Ý d", a: false }
     ], e: "Giải thích ngắn" },

     Mẫu Trả lời ngắn (sa):
     { t: 2, type: "sa", q: "Câu hỏi tính toán?", a: "28", e: "Giải thích ngắn" }
   ========================================================================= */
window.SUBJECT_DATA = {
  id: "gdktpl12",
  title: "GDKT & Pháp Luật",
  tag: "Chưa có câu hỏi",
  hubUrl: "../",
  topics: [
    "Phần 1 · Trắc nghiệm",
    "Phần 2 · Đúng / Sai",
    "Phần 3 · Trả lời ngắn"
  ],
  questions: []
};
