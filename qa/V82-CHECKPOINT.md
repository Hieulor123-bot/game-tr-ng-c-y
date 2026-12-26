# BloomGarden V8.2 Alpha 1 · Advanced Vegetation
13/12/2026 · Nền V8.1 Alpha 1, SHA256 ZIP 72b989902e925af11ac4a0e2fb882d0e78e125dcc1f630ae444370db999be9a8. Làm trên bản sao. Không có hồ sơ thật trong gói. Giữ thư mục cũ và hồ sơ gốc để quay lại bằng PLAY-V81.bat. Chạy bản mới theo README.md.

## Đo dựng hình V8.1 → V8.2
| Cây | FPS | ms/khung | Lệnh vẽ/khung | RSS MiB | Heap MiB | Tam giác/khung |
|---:|---:|---:|---:|---:|---:|---:|
| 64 | 12.48 → 13.75 | 80.15 → 72.74 | 153.08 → 132.83 | 238.28 → 238.08 | 33.20 → 33.36 | 111003.00 → 158990.17 |
| 128 | 7.31 → 12.32 | 136.82 → 81.19 | 223.00 → 135.17 | 248.95 → 252.12 | 35.62 → 35.38 | 184322.67 → 174353.00 |
| 256 | 5.03 → 10.99 | 198.87 → 90.95 | 340.50 → 136.08 | 266.95 → 276.64 | 39.32 → 38.94 | 287965.00 → 224403.17 |
| 512 | 2.81 → 10.74 | 356.10 → 93.14 | 525.67 → 136.08 | 314.39 → 297.58 | 46.65 → 46.11 | 462308.17 → 328265.50 |

- Cảnh game Three.js r160, Game.render, Linux Node 24.24, EGL GLES llvmpipe CPU qua cầu nối Python đồng bộ, 960×540 High tắt shadow map. Cùng camera dịch ngang, cùng 8 giống chín, không chạy Game.init, trình duyệt, HUD hay mạng gameplay. Mỗi mức chạy tiến trình riêng, khởi động 3 khung, đo 12 khung gồm cập nhật cảnh, truyền lệnh và gl.finish. FPS = 1000 / trung bình ms. Log từng khung ở V82-metrics.json. Không phải đo GPU thật, 4K hay đo thời gian tải.
- 64 dùng ruộng thật. Tải cao hơn dùng anchor thử trong cùng miền, không thay save, API hoặc số ô. V8.1 dùng nhiều nhóm 64 để không tràn atlas. V8.2 một batch xa có thể tăng dung lượng. Frustum và LOD khác nhau có chủ ý, không phải so sánh hai ảnh giống từng pixel.
- RSS và heap của Node sau GC, không bao gồm Python/Mesa, VRAM hoặc đỉnh bộ nhớ. RSS tăng ở 128 và 256. 64 cây có nhiều tam giác hơn vì lớp cỏ, tán và bụi; chênh lệch tốc độ nhỏ có thể chịu nhiễu. Không ngoại suy thành FPS Windows. Cần chạy ?debugPerf=1 trên PC, đo p95, camera chuyển nhanh và các lần gặp giống mới. Ảnh trong gói QA là 4 góc ngày/đêm từ renderer 1600×900, High bật bóng, không phải ảnh AI hoặc ảnh tại độ phân giải benchmark.

## Mã đã thay
- client/src/vegetation/Meadow.js và Wind.js: 64 vùng 16×16, AABB mở rộng, khoảng cách và frustum, biên trễ 3/4/5; gộp 7 lớp instance chỉ khi thay mức vùng. Dữ liệu vùng tạo lúc nạp, không stream vô hạn. Wind.set(x,z,strength) theo trục XZ, sức gió 0–1. Bão là hiệu ứng trong 70 giây giữa mưa, không tác động thời gian cây. Vật liệu đổi vị trí đỉnh, không xoay lá trên CPU. Bóng không mô phỏng chính xác mọi đỉnh uốn.
- CropVisualEngine.js, systems/FarCrops.js và CropModelBuilder.js: dùng mẫu có sẵn cho cà rốt, lúa mì, bắp cải, ngô, cà chua, dưa hấu, dứa và nho, bốn pha cũ. Nướng mẫu gần khi cần, giữ tối đa 32 loại hình học, dùng lại theo giống và pha, biến đổi xác định theo ô. Cây xa dùng atlas với biên trễ 3 trước hệ số zoom. Khi tắt FarCrops trở lại cây gốc. Cây héo/chờ ra quả giữ mẫu gốc để không hiện quả sai. Vị trí ô cố định của bản đồ hiện tại. Cỏ xa thưa dần; tán cây rừng vẫn là mesh cách điệu, chưa đạt độ chi tiết ảnh tham khảo.
- CropFeedback.js và ui/Orchard.js: bảng gần ô cập nhật 4 Hz, đã tưới/chưa tưới (không bịa % ẩm), độ hiếm, pha, trạng thái hái và mã chất lượng có thật của quả chín. Dấu — nếu chưa có. Tối đa 768 hạt tưới/hái sau phản hồi thành công.
- core/Game.js, world/FarmWorld.js, environment/Seasons.js kết nối, dọn tài nguyên. Bỏ hai builder cỏ và cây đã thay thế. client/index.html, scripts/local.js, package*.json, server/index.js, tests/integration.js, README.md cập nhật phiên bản/hướng dẫn, thêm tests/vegetation.mjs. Không đổi hệ thống kinh tế, sinh trưởng hay giới hạn 64. Nguồn thực vật nội bộ, không nhập mã hoặc ảnh tham khảo bên ngoài.
- QA: npm run verify (Node 24), kiểm tra 32 mẫu, chuyển vùng, camera quay ngược, gió bão không ghi lại ma trận, tăng dung lượng cùng giống, tắt LOD, thu hồi tài nguyên, dữ liệu không đổi, HUD và hạt với DOM thử. Xem V82-verify.log, V82-save.log. 32.000 cập nhật là kiểm thử CPU sẵn có, không phải thử liên tục một giờ trên GPU. Chưa thử thao tác thực trên Windows/mobile.
