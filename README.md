# ♞ Chess Coach Lab v1.7.0

Ứng dụng phân tích ván cờ vua chuyên sâu theo chuẩn **Chess.com**, hỗ trợ **Stockfish**, nhận diện **3,865+ biến Khai cuộc 2 bên (`A00–E99`) + chuyển vị FEN**, phân loại **12 loại nước đi** (gồm `!! Thiên tài`, `!? Lắt léo / Tricky`, `-> Bắt buộc`, `× Bỏ lỡ`, `?? Ngớ ngẩn`), phát hiện **Bước ngoặt trận đấu**, thư viện **15 ván cờ kinh điển**, và tích hợp trực tiếp **Hồ sơ & Phân tích Lối chơi Lichess** (kho khai cuộc Trắng/Đen, phòng thủ vs tấn công, độ chính xác % & ACPL).

---

## 🌐 Chạy trực tiếp trên Web (GitHub Pages)

👉 **[Mở Chess Coach Lab Web ngay](https://nmnmnmnm77.github.io/chess-coach-lab/)**

Không cần cài đặt — chạy thẳng trên trình duyệt máy tính & điện thoại.

## 📦 Tải bản cài đặt Offline (GitHub Releases)

👉 **[Tải bản phát hành mới nhất (v1.6.0)](https://github.com/nmnmnmnm77/chess-coach-lab/releases/latest)**

- **Windows Desktop (`ChessCoachLab-Windows-v1.6.0-Portable.zip`)**: Ứng dụng Java Swing độc lập kèm sẵn **Stockfish NNUE** biên dịch native (`x86-64-bmi2`), không cần cài Java. Giải nén và chạy `ChessCoachLab.exe`.
- **Android (`ChessCoachLab-Android.apk`)**: Ứng dụng Android viết bằng Java với hiệu ứng di chuyển quân mượt 60fps.

---

## ✨ Tính năng nổi bật

1. **Chấm điểm chuẩn Chess.com (12 phân loại nước đi)**
   - Đầy đủ `!! Thiên tài`, `! Xuất sắc`, `!? Lắt léo (Tricky)`, `★ Tốt nhất`, `✓ Rất tốt`, `• Tốt`, `📖 Lý thuyết khai cuộc`, `→ Bắt buộc`, `?! Thiếu chính xác`, `? Sai lầm`, `?? Ngớ ngẩn`, `× Bỏ lỡ chiến thắng`.
   - Kiểm tra thí quân thật bằng **Static Exchange Evaluation (SEE)** và phát hiện bẫy `!? Tricky` qua khoảng cách giữa nước tối ưu và nước thứ 2 của đối thủ.
2. **Nhận diện Khai cuộc 2 bên chính xác theo biến & chuyển vị**
   - **3,865+ biến khai cuộc chuẩn ECO (`A00–E99`)** từ cơ sở dữ liệu Lichess, khớp tức thì `O(1)` cả theo thứ tự nước đi lẫn **chuyển vị thế cờ (Transposition FEN)**, phân tách rõ kế hoạch bên Trắng và hệ thống phòng thủ bên Đen.
3. **Bước ngoặt trận đấu (Turning Points)**
   - Tự động phát hiện và xếp hạng Top 3 khoảnh khắc định đoạt cục diện, ghim `#1 / #2 / #3` ngay trên biểu đồ lợi thế.
4. **Thư viện 15 ván cờ kinh điển & bẫy (4 mục)**
   - *Kinh điển Lịch sử* (Opera Game, Immortal, Evergreen, Game of the Century)
   - *Vô địch Thế giới* (Kasparov 1999, Tal vs Larsen 1965, Carlsen vs Karjakin 2016, Capablanca 1924)
   - *Bẫy & Tricky `!?`* (Légal's Mate, Bẫy Lasker, Fried Liver, Traxler)
   - *Luyện tập HLV* (3 ván mẫu kiểm chứng chiến thuật)
5. **Tích hợp trực tiếp Hồ sơ & Phân tích Lối chơi Lichess**
   - Tra cứu trực tiếp qua **Lichess Public API** (không cần đăng nhập / API key): Elo các thể loại, biểu đồ lịch sử Elo tương tác, tỷ lệ Thắng/Hòa/Thua, **Ván đấu đầu tiên trên Lichess**, lọc lịch sử đấu và bấm **Phân tích** 1 chạm.
   - **Phân tích Lối chơi từ 60 ván gần nhất:** Thanh cân bằng **Phòng thủ ↔ Tấn công**, 6 chỉ số lối chơi, **Độ chính xác trung bình (%, Trắng/Đen, ACPL, TB `?!/?/??`)**, **Kho khai cuộc hay dùng (tách Trắng & Đen)**, hiệu suất ván ngắn/trung cuộc/tàn cuộc, cách thắng/thua & nhận xét HLV.
6. **Hiệu ứng di chuyển quân mượt 60fps**
   - Trượt mượt theo đường cong, vệt sáng & hạt nổ theo màu nước đi (`!!` xanh ngọc, `!?` tím, `??` đỏ).
