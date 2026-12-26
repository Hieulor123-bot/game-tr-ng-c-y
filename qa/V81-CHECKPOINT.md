# BloomGarden V8.1 Alpha 1 — Vườn Mây

Nền V8.0 alpha 1, SHA256 ZIP 1e5ab549be9aecc4d2888cb5bd434cd278127175071d35decd47cbcdb153b5ac. Phát triển trên bản sao. Xem README.md để chạy, sao lưu và quay lại. Không thay engine, cơ chế kinh tế, cấu trúc dữ liệu hay bật thanh toán.

## Nội dung có thể kiểm tra trong game

- Khu thử nằm dọc đường chính tại (0,19), giữa hai dãy ruộng. Mái ngói cong, 4 đèn lồng có quầng sáng lúc tối, hoa rủ, cây hoa hồng phấn, đường đá, bờ bụi, 3 gà con trang trí tĩnh. Có va chạm trụ và cây, không đổi 64 điểm trồng. Cỏ hoa 2D dùng 356 tấm cắt alpha gom thành một mesh, chuyển động đỉnh bằng shader.
- Nhân vật Sprout dùng 6 bộ phận gắn vào các khớp chuyển động cũ, giữ điểm cầm đồ. Trên 38 đơn vị chuyển sang nhân vật gốc, dưới 35 trở lại Sprout. Camera zoom tối thiểu 9,5 trên PC, 12 trên thiết bị di động. P lưu ảnh trực tiếp từ canvas bằng trình duyệt.
- MayGarden nạp GLB xa trước, khi camera gần sẽ nạp mô hình chi tiết. Ngưỡng Low/Medium/High/Ultra là 16/26/34/40, Auto 21 hoặc 32, có biên trễ 4 đơn vị. Chuyển theo toàn cụm chứ không theo từng viên đá. Mất GLB gần thì giữ bản xa, mất bản xa thì giữ thế giới cũ. Tắt khu mới với ?garden=off (không hoàn tác thay đổi chung như ánh sáng đêm và giới hạn zoom).
- PBR, màu đỉnh, normal map PNG, WebP đóng gói AO kênh đỏ, roughness kênh lục. Dữ liệu trong client/public/assets/may do scripts/bake-may.mjs và scripts/bake-maps.cjs tạo trước. Chỉ cần sharp khi tạo lại ảnh, không cần khi chơi. WebP giúp giảm dung lượng truyền, không phải GPU compression.
- client/src/core/AssetManager.js và data/assets.js quản lý danh mục phiên bản, nguồn, license, tải theo yêu cầu, preload, gộp yêu cầu song song, đếm lease, lưu tối đa 4 clone tĩnh mỗi khóa và thu hồi sau 15 giây không dùng. Hết hạn tải 15 giây loại kết quả đến muộn, không hủy kết nối ở tầng mạng. Tài nguyên V8 cũ vẫn có ResourceCache riêng. Không mở upload mô hình không tin cậy.

## Xác minh

Xem V81-verify.log, V81-frames.log, V81-save.log và TEST_RESULTS.json. Node 24 trên Linux. npm run verify kiểm tra cú pháp, API, client, cảnh, chuyển LOD, quản lý asset. 32.000 cập nhật thuộc bài scene cũ, không thay bài ngâm GPU. Round-trip DB trên bản sao không đổi tổng số dư, vật phẩm, số cây. Không phân phối DB. Chưa thử người dùng chơi dài trên thiết bị, Chrome/Windows, touch hay lưu PNG qua phím P ngoài trình duyệt thật.

Album gồm 8 lần đọc framebuffer 1600×900, không dùng ảnh AI. Node gọi trực tiếp Game.render(), Renderer.render(), OrbitCamera, FarmWorld, PlantingSystem, SkySystem, LightingSystem, WorldTimeSystem, MayGarden, Sprout và shader Three.js r160. Express phục vụ file cục bộ. Bộ thử dựng các module game thay vì chạy Game.init() với DOM đăng nhập. Cầu nối GLES 3.2 EGL Mesa llvmpipe bằng CPU, không phải WebGL Chrome. HUD bỏ qua. Một số thao tác Canvas2D như chữ bảng hiệu, nét cỏ nhỏ, đĩa trời không được mô phỏng đầy đủ. Không dùng kết quả này đo FPS.
 
Cảnh QA có 64 cây chín, nhân vật (-0,6; 0; 16,6), 4 góc OrbitCamera, ngày/đêm dùng thời điểm kiểm thử trong chu kỳ, không ghi vào save. Điểm ảnh lấy từ glReadPixels, đảo trục Y khi lưu PNG. Chế độ High, bóng 1024. 113–154 calls theo renderer.info.render ở các ảnh, không bao gồm toàn bộ chi phí shadow pass. Không phải ảnh 4K. Bước tiếp theo là kiểm chứng FPS, độ trễ nạp và RAM/VRAM trên GPU thật rồi mới thay các khu khác. Chưa thay nhà chính, nhà kính, hàng rào, cầu, ao và toàn bộ cây trồng. Chưa có hoạt ảnh riêng cho gà trang trí.

## Nguồn và giấy phép

Ba GLB cùng các texture mới do dự án tự tạo. Đã tham khảo danh mục và giấy phép CC0 tại [Quaternius Ultimate Crops](https://quaternius.com/packs/ultimatecrops.html), [Quaternius Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html), [Kenney Nature Kit](https://kenney.nl/assets/nature-kit). Không nhập model, ảnh hay nội dung trả phí từ các gói đó.

Nguồn loader theo Three r160 MIT, giữ client/vendor/THREE_LICENSE.txt. ktx-parse MIT và Basis Apache-2.0 có license bên cạnh trong vendor/libs. Các mã bên dưới là blob SHA upstream, không phải SHA của bản chỉnh sửa. KTX2Loader sửa xử lý lỗi, bộ đếm và bỏ nhánh raw vkFormat + Zstd. Hỗ trợ KTX2 RGBA đã kiểm thử; có bộ chuyển Basis WASM/worker nhưng chưa kiểm nghiệm trên GPU thật. Không gồm Draco/Meshopt. CSP cho phép worker blob và WebAssembly cho bộ chuyển mã.
- [loaders/GLTFLoader.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/loaders/GLTFLoader.js) · 440ecb714846d41bcce840bec05eb9dcb5513793
- [utils/BufferGeometryUtils.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/utils/BufferGeometryUtils.js) · 087878da3e5f593f586ea421da522fc0a8244c85
- [loaders/KTX2Loader.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/loaders/KTX2Loader.js) · 3a2c1ca372763191e3f3ef7455f4cf3714df0b2f
- [utils/WorkerPool.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/utils/WorkerPool.js) · c8d191609387e6b87b6e860c524523b6ba630db0
- [libs/ktx-parse.module.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/libs/ktx-parse.module.js) · c1d66bc7462119506efb9ebd31aebebf1cfb2513
- [libs/basis/basis_transcoder.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/libs/basis/basis_transcoder.js) · 9e285ddc9515bda212cc9c1313ab14eadff02213
- [libs/basis/basis_transcoder.wasm](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/libs/basis/basis_transcoder.wasm) · 4b9c3437170cf226600057096490d0a2fa8d74ea
- [libs/basis/README.md](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/libs/basis/README.md) · 2d7744fcf80c1d7337c53ab38db7a05d9c276d0c
- [ktx](https://github.com/donmccurdy/KTX-Parse/blob/main/LICENSE) · 36d06b11c59efcab1ed0241af5b6bc62dd67d350
- [basis](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE) · 94ea880430871f065fc4d9aef92fb5854003bd01

## Tái kiểm tra

Chạy node tests/assets.mjs, npm run verify, node scripts/smoke.js trên bản sao sạch. Log cũ V7/V8 trong qa chỉ để đối chiếu. V81-files.json liệt kê thay đổi ngoài node_modules và chính manifest. Cần test lại vòng 60 phút, đổi tab và chất lượng, so sánh góc máy cố định khi bật/tắt khu thử trước khi mở rộng.
