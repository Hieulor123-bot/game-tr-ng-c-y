# BloomGarden 8.0.0-alpha.1 · 13/12/2026

Bản gốc V7 RC2 ZIP SHA256 2b6913448da186b30aa89593762288649953671aaed0abbb7eddeba28e050131. Giữ riêng nguồn và dữ liệu trong vùng làm việc. Không truy cập ổ C của người chơi. Xem README.md để sao lưu và quay lại. REPORT.md, qa/rc2.log và log cũ là lịch sử. Dùng V8-verify.log cho mốc hiện tại.

## Cấu trúc

Three.js REVISION 160, WebGLRenderer và ES modules, UI HTML/CSS. Node Express, JSON, khởi động local loopback, không bật thanh toán. Không đổi schema hay kinh tế. GameLoop → Game.update → Game.render → FarCrops → WebGLRenderer. CropModelBuilder tạo 8 loại × 4 giai đoạn. Tấm ảnh xa 2048×1024 có 32 ô, không phải mô hình GLB mới. ResourceCache chia sẻ geometry/material. TerrainBuilder dùng canvas 512–2048 lúc khởi tạo. Chọn Ultra sau khi tải không tự xây lại texture. Không thêm thư viện.

## Lỗi và thay đổi

- P1. Khi đổi cây cùng số ô trong cửa sổ 100 ms, ảnh xa cũ và cây mới có thể hiện đồng thời. Test mới thất bại trên RC2 (rc2-repro.log) và qua trên V8. PlantingSystem tăng visualRevision, FarCrops xét thêm revision và zoom. Game.update dùng đồng hồ đã đồng bộ của PlantingSystem.
- P1. WebGLRenderer cập nhật ma trận trước khi xét visible. CropRoot bỏ qua đệ quy chỉ khi đang ẩn sau atlas. Không sửa prototype toàn cục trong game. Vẫn updateWorldMatrix để tính kích thước, đánh dấu dirty khi trở lại 3D. Test đổi cây, zoom gần, phục hồi, thu dọn và tắt atlas.
- P2. DebugPerf thay innerHTML mỗi frame bằng textContent tối đa 4 Hz. Test DOM giả 120 lần gọi trong 1 giây còn 4 lần ghi. Không suy ra tốc độ UI khi debug tắt.
- P2. FrameProbe tách p50/p95/p99 từ khoảng cách rAF thực, thời gian CPU cập nhật và gửi render, không tính mẫu nền hoặc panel. Cửa sổ 90 khung, bỏ mẫu đầu khi đổi kích thước. GPU timer WebGL2 tùy chọn, một truy vấn chờ tối đa, hủy disjoint, không đợi đồng bộ. Kiểm thử giao thức bằng GL giả, chưa chạy trình duyệt. Export chỉ theo yêu cầu, không tải lên. calls, triangles, programs, textures, geometries và JS heap là ảnh chụp cuối cửa sổ, không phải trung bình hay VRAM. gpuMedianMs là trung vị các mẫu thưa, null nếu thiếu, không phải thời gian toàn bộ frame.

## Đo CPU bằng Node 24.24.0 trên Linux

Chạy xen kẽ 5 tiến trình mỗi bản. Dùng cùng tests/profile.mjs bên trong mỗi cây nguồn và lệnh node --expose-gc tests/scene.mjs ./profile.mjs. 64 cây chín, Auto lowPower, camera (0,9,24), 54 cây xa, bỏ 500 lần đầu rồi đo 4000 lần. Không có WebGL hay DOM thật. Trung vị giữa các lượt trong baseline-cpu.log và V8-cpu.log.

| Chỉ số | RC2 | V8 |
|---|---:|---:|
| Lượt vào Object3D.updateMatrixWorld mỗi lần |857|401|
| Ma trận p50, ms |0,1000|0,0496|
| Hoạt ảnh, world, cây, atlas và ma trận p50, ms |0,1068|0,0524|
| Cùng công việc p95, ms |0,2487|0,1714|
| Dựng cảnh CPU trước bài đo, ms |138,09|144,54|
| RSS Node sau GC, MiB |77,48|76,20|
| Heap sau GC, MiB |17,15|17,14|

Chênh lệch p50 chỉ 0,0544 ms. Không suy ra FPS cả game tăng gấp đôi. Không thấy cải thiện tải cảnh. Soak 32.000 update / 3.200 gieo-xóa không còn đăng ký cây, chưa loại trừ rò WebGL hoặc DOM khi chơi dài.

## Đối chứng kết xuất

egl-control.log dùng qa/offline/export.mjs, render.cpp, EGL llvmpipe 3840×2160, 40 khung gồm 10 khởi động. Hai tệp bench.bin cùng SHA256, 192.738 mặt trước khi chương trình thêm bóng. 5,26 và 6,09 FPS là hai lần vẽ cùng hình học tĩnh bằng CPU với đọc ngược pixel, không chạy shader game hay vòng lặp Three.js. Chênh lệch không thể quy cho bản vá. Không dùng run.sh nguyên trạng để so RC2 vì script cũ dành riêng V6.1.1. Biên dịch render.cpp, chạy node tests/scene.mjs ../qa/offline/export.mjs ở từng bản trong thư mục thử riêng rồi chạy bg 3840 2160 40.

Bài LOD riêng đi từ Low sang Auto có hysteresis nên giữ 60 cây xa, 138 mesh / 36.214 tam giác ước tính so với 311 / 192.738 khi tắt. Đây là tính năng RC2 giữ lại, không phải mức giảm mới. Không đồng nhất mesh với draw call. Atlas RGBA8 khoảng 8 MiB chưa tính mip; nền 2048² khoảng 16 MiB nếu RGBA8. Không đo VRAM hoặc thời gian biên dịch shader bằng cách đếm program.

## Tiếp theo

Chạy npm run verify trên Node 24 trong bản sao nguồn, node scripts/smoke.js khi cổng 9261 trống. V8-save.log chỉ kiểm tra round-trip trên bản sao. Dùng hướng dẫn README để lấy JSON đứng yên, xoay camera, thu hoạch và 3 mức 1080p/1440p/2160p trên cùng GPU, đo cold/warm và 60 phút. Dùng Chrome Performance tách compilation, raster, layout, frame stalls. Chưa kết luận GPU-bound hay CPU-bound toàn game. Chưa làm lại art, nhập GLB hoặc xác nhận 4K60. Không dùng dữ liệu tài khoản trong gói.

## Mã nguồn tham khảo

Đã truy cập file bên dưới, SHA là blob, không phải commit. Bảy repo đầu có giấy phép MIT cho mã được xem theo tệp license gốc, không suy rộng cho mọi asset. Giữ client/vendor/THREE_LICENSE.txt. Không nhập mã hoặc asset mới từ ngoài. Chưa xác minh quyền của grass.js và texture nên chỉ tham khảo. Không gửi dự án lên dịch vụ ingest.

- Three r160. Object3D đệ quy theo force, InstancedMesh có bounds theo instance, GLTFLoader cần decoder tương ứng. Bản vá dùng API hiện hữu.
- Stylized Scene. Cỏ và tán lá dùng chung trường gió, không chép TSL vào WebGL. Terrain3D. Chỉ dựng lại MultiMesh theo vùng thay đổi, gợi ý cho cơ chế đánh dấu thay đổi.
- Godot Node25D chiếu biến đổi 3D xuống 2D. Crop.gd tách giai đoạn và atlas. Giữ trạng thái có thẩm quyền ở server BloomGarden.
- glTF Transform instance kiểm tra animation và skin. Meshoptimizer phân biệt biên, seam khi giản lược. Không áp dụng tự động cho cây có animation.
- al-ro dùng thuộc tính offset và hướng theo instance. Không lấy texture hay coi số lượng ngọn cỏ là benchmark của game.

- [mrdoob/three.js · src/core/Object3D.js](https://github.com/mrdoob/three.js/blob/r160/src/core/Object3D.js) — c7de56045a29547b88e4ab127e8aa814ab1f3b42
- [mrdoob/three.js · src/renderers/WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r160/src/renderers/WebGLRenderer.js) — 6babb4c3f59b0734e9b4b83a747d8c2ada60092d
- [mrdoob/three.js · examples/jsm/loaders/GLTFLoader.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/loaders/GLTFLoader.js) — 440ecb714846d41bcce840bec05eb9dcb5513793
- [mrdoob/three.js · src/objects/InstancedMesh.js](https://github.com/mrdoob/three.js/blob/r160/src/objects/InstancedMesh.js) — c8ce16f3697f49692796461b8d0b320d5d4b02e5
- [mrdoob/three.js · LICENSE](https://github.com/mrdoob/three.js/blob/r160/LICENSE) — d07e209686512b9ac93d7df5481a4a6f622093e7
- [dedekpo/stylized-scene · src/materials/wind.ts](https://github.com/dedekpo/stylized-scene/blob/main/src/materials/wind.ts) — 112cd89128b5be6c9c7fd41504f350870cbfa9f5
- [dedekpo/stylized-scene · LICENSE](https://github.com/dedekpo/stylized-scene/blob/main/LICENSE) — a30acb71eba98568f2dd1291f0be8fb77ae0dd2f
- [TokisanGames/Terrain3D · src/terrain_3d_instancer.cpp](https://github.com/TokisanGames/Terrain3D/blob/main/src/terrain_3d_instancer.cpp) — b26b62217480e7cffdd32937067c687f9fd0c80f
- [TokisanGames/Terrain3D · LICENSE.txt](https://github.com/TokisanGames/Terrain3D/blob/main/LICENSE.txt) — 2168226f8fc78d41180e63bd7eae0890538b6def
- [godotengine/godot-demo-projects · misc/2.5d/addons/node25d/node_25d.gd](https://github.com/godotengine/godot-demo-projects/blob/master/misc/2.5d/addons/node25d/node_25d.gd) — 2046f299e289bc9cea2ab9f70873c8b0645938b9
- [godotengine/godot-demo-projects · LICENSE.md](https://github.com/godotengine/godot-demo-projects/blob/master/LICENSE.md) — 05519693673e35cc80bba699e69af3de1d9886d7
- [elliotfontaine/untitled-farming-sim · crops/crop.gd](https://github.com/elliotfontaine/untitled-farming-sim/blob/main/crops/crop.gd) — aaf170deb73f8a9177b9a1055924aee39002adfa
- [elliotfontaine/untitled-farming-sim · LICENSE](https://github.com/elliotfontaine/untitled-farming-sim/blob/main/LICENSE) — 3926af22ad3a31ede40ebc04427e64f2c57dcb94
- [donmccurdy/glTF-Transform · packages/functions/src/instance.ts](https://github.com/donmccurdy/glTF-Transform/blob/main/packages/functions/src/instance.ts) — 11dc27eec5a8a1b822605dc3d3956f581934c907
- [donmccurdy/glTF-Transform · LICENSE.md](https://github.com/donmccurdy/glTF-Transform/blob/main/LICENSE.md) — 066192ec0b90d3f593a83fcb0a694c2055269087
- [zeux/meshoptimizer · src/simplifier.cpp](https://github.com/zeux/meshoptimizer/blob/master/src/simplifier.cpp) — b57af01766efed38c6081018330b29a6ab6268dc
- [zeux/meshoptimizer · LICENSE.md](https://github.com/zeux/meshoptimizer/blob/master/LICENSE.md) — 468827f4b86ef754465396a9e163db25af406626
- [al-ro/al-ro.github.io · projects/grass/grass.js](https://github.com/al-ro/al-ro.github.io/blob/master/projects/grass/grass.js) — 5c8f9f4f98aae064c70344791e85b22852ab2338
- [al-ro/al-ro.github.io · projects/grass/index.html](https://github.com/al-ro/al-ro.github.io/blob/master/projects/grass/index.html) — 3b3c257b6ddc10919e82a223a6e442131a5a51ad
