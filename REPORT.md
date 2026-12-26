# Bloom Garden V7 RC1 · Hồ sơ kiểm thử

**Kết luận ngày 13/12/2026** — Có thể thử ở máy cục bộ. Chưa đạt điều kiện phát hành thương mại. Máy thử Linux, Node 24.24.0. Không có phiên WebGL trên trình duyệt hoặc Windows thật. Không chạy đủ 5–6 giờ.

## Mốc phát triển và lỗi

| Mốc | Mức | Kết quả | Bằng chứng |
|---|---|---|---|
| 01 · Gốc | P0 | ZIP chứa cấu hình riêng, khóa quản trị, dữ liệu và bản .bak. Giữ ZIP gốc riêng, loại khỏi gói chạy. Quét cấu trúc và nhóm trùng theo SHA-256, không xác nhận đã rà tay từng dòng thư viện. | qa/inventory.json |
| 02 · Dữ liệu | P0 | Tệp trống, thiếu hoặc mất users trước đây có thể khởi tạo trắng. Đã kiểm tra cấu trúc, phục hồi từ .bak, dừng khi cả hai bản lỗi, thay tệp bằng rename, lưu mốc ngày. Giới hạn 1 tiến trình ghi. | qa/v7.log, qa/migration.log |
| 03 · Server | P0 | Chặn hóa đơn và pre-checkout mới, giữ xử lý biên lai cũ. Hoàn tiền do bot nhận được đối chiếu mã giao dịch, số Stars và hóa đơn. Thiếu Gem sẽ đánh dấu cần duyệt. Chưa gửi yêu cầu hoàn tiền thật. | qa/client.log, qa/regression.log |
| 04 · Gameplay | P1 | Sửa lỗi số dư hiển thị về 0 sau cập nhật một phần. Thêm gieo nhanh, tưới một lần giảm 10%, thu nhiều ô trong một lần ghi, nâng đất tối đa 3 cấp, nhà kính, gà, bếp và giao hàng. Kho đầy thì giữ nguyên ô không chứa được. | qa/walk.json, qa/v7.log |
| 05 · Hình ảnh | P1 | Bổ sung Ultra, thời tiết định kỳ, màu cỏ theo mùa, gió, hạt mưa, hiệu ứng nhận thưởng, nhà kính và gà. Tận dụng ngày đêm và 8 giống có 4 giai đoạn sẵn có. Bỏ ghim hiển thị cho một số vật ngoài khung, tái sử dụng đệm hạt, giải phóng instance khi đổi pha. | qa/soak.log, qa/egl-final.log |
| 06 · Giao diện | P2 | Sổ nông trại Việt/Anh, lọc kho và tìm không dấu, đo hiệu năng, bố trí lại nút màn nhỏ. Phần giao diện cũ chưa dịch hết. | qa/client.log |
| 07 · Bản chạy | P1 | Tách local và online. Loại 10 mô-đun không nằm trong đồ thị import, 3 CSS không tham chiếu, trình dựng mẫu, ảnh tham khảo, tunnel, log, backup cũ, script vá các đời trước. Giữ nguyên bộ phụ thuộc để chạy offline. | qa/changes.json, qa/check.log |

Bản gốc đã thử 27 ca tích hợp. Bản V7 có 27 ca hồi quy, 7 nhóm kiểm tra API và lưu trữ, 5 nhóm kiểm tra client và nghiệp vụ. Có cập nhật kỳ vọng phiên bản của bài kiểm tra health. Đã thử đọc ghi lại dữ liệu trên bản sao riêng, đối chiếu đối tượng users, số dư, tổng kho và số cây. Không đưa bản sao đó vào gói.

## Đo hiệu năng

Cảnh thử gồm 64 cây trưởng thành, tổng 6.113 mesh và instance theo bộ đếm. Kết quả lần đo cuối trong qa/egl-final.log.

| Chỉ số | V6.1.1 | V7 |
|---|---:|---:|
| Dựng cảnh CPU, ms | 103,06 | 155,94 |
| RSS tiến trình Node, MiB | 73,45 | 68,85 |
| Heap JS, MiB | 18,24 | 20,88 |
| Ước tính mesh trong tầm nhìn | 356 | 313 |
| Cập nhật CPU p95, ms | 0,215 | 0,277 |
| Kết xuất EGL ngoài game, FPS | 15,52 | 12,46 |
| Thời gian mỗi khung EGL, ms | 64,42 | 80,24 |

Node chạy 1.200 vòng sau 50 vòng làm nóng. Thời gian dựng chỉ tính tạo mô hình trong bộ thử có Canvas thay thế, không tính tải trang, mạng, biên dịch shader hay HUD. EGL dùng llvmpipe 1280 × 720, 90 khung sau 10 khung làm nóng, tô vật liệu đơn giản trên hình học đã xuất, gom tam giác và đọc lại pixel. Không đo WebGL trong game. Lần trước ở qa/egl.log cho 10,86 và 11,16 FPS. Kết quả dao động, lần cuối chậm hơn dù giảm mesh. Chưa chứng minh tăng FPS. Chạy lại bằng bash qa/offline/run.sh với đối số là đường dẫn thư mục gốc V6.1.1 đã tách dữ liệu riêng, trên Linux có g++, EGL và GL.

Bài thử riêng cập nhật 32.000 lần, trồng rồi dọn 3.200 mô hình, không còn đăng ký gió của cây đã dọn. Heap sau GC từ 13,79 đến 14,20 MB. Bài này không đo bộ nhớ GPU hoặc chơi liên tục nhiều giờ. Tính kích thước buffer đã kiểm tra ở 5 cấu hình. Ảnh 3840 × 2160 dựng ngoài game. Chưa nghiệm thu màn hình 4K, 60/120 FPS, cảm ứng, xoay máy, trình duyệt Telegram và Windows.

## Kinh doanh và quyền riêng tư

Ưu tiên trang trí, giữ các lợi ích chơi game có thể kiếm bằng chơi thường. Viền bạc hà giá 80 xu nội bộ. Mỗi tuần giao 3 hộp để mở màu mùa, chọn lại miễn phí. Người chơi có thể đăng nhập lại lấy trạng thái từ máy chủ. Chưa có bán skin bằng tiền, Season Pass trả phí, DLC hoặc quảng cáo mới. Không kích hoạt thanh toán. Nếu phát hành trong Telegram, đối chiếu [quy định Stars](https://core.telegram.org/bots/payments-stars) trước khi xin duyệt. Giữ quy trình ví và yêu cầu rút của dự án cũ, không vận hành chúng với tiền thật trong đợt thử này.

Trang admin tổng hợp tài khoản, số người mở sổ hôm nay, số quay lại từ hôm qua, Stars trên hóa đơn trả tiền còn lưu, thao tác sổ trong lịch sử còn giữ và lỗi API 5xx từ khi khởi động. Mỗi tài khoản có tối đa 32 mốc ngày gần nhất khi mở sổ. Không gửi dữ liệu phân tích cho bên thứ ba. Đây là chỉ số sử dụng sổ, chưa phải D1 toàn game hoặc báo cáo doanh thu ròng. Chưa có giao dịch thật để đối soát.

## Chấm thử theo bằng chứng

| Hạng mục | Điểm | Còn thiếu |
|---|---:|---|
| Đồ họa | 14/25 | Kiểm tra shader, bóng và phản chiếu, UI trên thiết bị |
| Gameplay | 18/25 | Cân bằng dài hạn, mở rộng khu vực và chuỗi chế biến |
| Hiệu năng | 6/20 | FPS trên GPU, tải trang và bộ nhớ thật, ổn định nhiều giờ |
| UI/UX | 5/10 | Dịch đầy đủ, thử chuột và cảm ứng |
| Ổn định và bảo mật | 6/10 | Kiểm toán độc lập, tải đồng thời nhiều người, phục hồi ngoài máy |
| Thương mại | 3/10 | Duyệt nền tảng, bản quyền đầu vào, đối soát và hỗ trợ người chơi |
| **Tổng** | **52/100** | **Bản thử nội bộ** |

## Mô tả cửa hàng đề xuất

**Bloom Garden · Nông trại bốn mùa**

Chọn hạt giống, chăm từng luống và thu hoạch trên 64 ô đất. Tự tay tưới cây, nâng đất hoặc mở nhà kính cho tám ô đầu tiên. Dùng nông sản cùng trứng gà để làm hộp ăn, giao hàng theo giá trong ngày và sưu tầm màu viền luống theo mùa.

Trailer gồm cảnh giới thiệu 3D và phần phát lại từ nhật ký API trên hồ sơ thử. Cảnh quay dùng bộ dựng ngoài game, camera riêng và nhạc tổng hợp. Không phải quay màn hình. Nhật ký ghi 300 xu ban đầu, bán một củ cà rốt được 17 xu và nâng đất còn 217 xu. Ảnh minh họa dùng mô hình có sẵn trong dự án và chi tiết mới. Trước khi bán cần xác minh quyền phát hành tài nguyên cũ, giấy phép các thư viện và chính sách liên quan đến ví.

## Quay lại phiên bản trước

SHA-256 của BloomGarden.zip gốc là 6127626c7ad6c3888ed9693d9a0b7f198611d1719b54e22384a40b36f74534ac. Dùng hướng dẫn README.md để quay lại đúng thư mục và DB cùng mốc. Các mốc ở đây là nhật ký thay đổi, không có bản build độc lập cho từng mốc.
