BLOOM GARDEN · V8.3 ALPHA 1 — HIÊN VƯỜN
1. Dừng game cũ bằng Ctrl+C. Giữ nguyên bản cũ và sao lưu thư mục local.
2. Giải nén toàn bộ ZIP vào thư mục mới, ví dụ C:\BG83. Nếu chơi tiếp V8, chép bản sao local cũ vào C:\BG83\local trước khi mở. Không ghi đè save cũ.
3. Chạy PLAY-V83.bat bên cạnh BloomGarden.cjs. Cần Node 20+ trong PATH hoặc đặt node.exe cạnh BAT. Không kèm Node, không cần npm install, Python hay Git. Chờ mở http://127.0.0.1:9261/ rồi Ctrl+F5 nếu còn cache.
4. Bản local tự đăng nhập hồ sơ thử trên máy này. Không chạy máy chủ local ra internet. Luồng UID/OTP thuộc bản kết nối backend Telegram, không yêu cầu trên máy cá nhân. Không nạp tiền thật.
5. Kéo để xoay, WASD hoặc joystick để đi, Space để nhảy. Phím 1–8 chọn hạt, phím 0 chọn sẻng. Màn hình nhỏ ẩn ô trống, vuốt ngang khi đầy. Mở Trang trí bên trái để đổi viền luống; Bạc hà 80 xu game có xác nhận, 4 mẫu mùa mở bằng giao hộp. Phím P lưu PNG không có giao diện; dùng Win+Shift+S để chụp HUD.
6. Ctrl+C tắt server. Hồ sơ nằm tại local\farm.json cạnh launcher. Không dùng PLAY.bat bên trong Game-V83. Để sửa mã nguồn, sao chép Game-V83 sang thư mục làm việc riêng vì launcher kiểm tra tính toàn vẹn. Rollback bằng PLAY-V82.bat và hồ sơ cũ.
7. Xem Game-V83\qa\V83-CHECKPOINT.md. Đã thử WebKit Linux, chưa nghiệm thu Windows và Telegram trên điện thoại thật.
