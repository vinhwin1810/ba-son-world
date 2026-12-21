# Làm world generation 3D siêu thực: tổng hợp research

Cập nhật 21/12/2026. Số sao GitHub lấy trực tiếp từ API GitHub trong ngày này.

## Kết luận

1. **Khu vực có thật thì bắt đầu từ dữ liệu bản đồ, không bắt đầu từ AI sinh ảnh.** AI sinh thành phố hiện tạo ra thành phố "giống thật", không đảm bảo đúng vị trí từng tòa nhà.
2. **Ánh sáng quyết định độ thật nhiều hơn số polygon.** Thứ tự đáng đầu tư: bầu trời vật lý và sương xa, phơi sáng, bóng đổ, phản xạ, rồi mới tới chi tiết hình khối.
3. **Chi tiết nhỏ lặp có luật là thứ bán được cảnh**: đồ trên mái, dây điện, xe đậu, vết nước mưa, cửa sổ có phòng bên trong.
4. **Muốn đứng sát tường vẫn như ảnh chụp thì cần ảnh hoặc scan thật** (photogrammetry, Gaussian splat). Code thủ tục thuần không tới được mức đó.

## 1. Kỹ thuật được dùng nhiều và cách áp dụng ở Ba Son

| Kỹ thuật | Nguồn | Trong bản Ba Son |
|---|---|---|
| Luật sinh nhà: chân, thân, mái; layout ra point cloud rồi đặt instance | [City Sample của Epic](https://dev.epicgames.com/documentation/unreal-engine/city-sample-project-unreal-engine-demonstration?lang=en-US), [80.lv về The Matrix Awakens](https://80.lv/articles/breakdown-creating-the-matrix-awakens-in-houdini-unreal-engine-5) | 5 kiểu mặt tiền, đồ trên mái, mái hiên |
| Chiếu sáng chỉ bằng mặt trời, bầu trời và vật phát sáng; phơi sáng cục bộ | City Sample (link trên) | Mặt trời theo giờ thật, tự chỉnh phơi sáng toàn khung |
| Khí quyển vật lý, sương xa, mây thể tích | [takram three-geospatial](https://github.com/takram-design-engineering/three-geospatial) (1.822 sao, MIT) | Dùng trực tiếp |
| Interior mapping: phòng giả sau cửa kính, không tốn hình khối | [Joost van Dongen](https://joostdevblog.blogspot.com/2018/09/interior-mapping-real-rooms-without.html), [80.lv](https://80.lv/articles/interior-mapping-rendering-real-rooms-without-geometry) | Mọi cửa sổ nhìn gần |
| Tone mapping AgX | [three.js forum](https://discourse.threejs.org/t/tone-mapping-overview/75204), [thảo luận AgX](https://discourse.threejs.org/t/is-agx-tonemapping-implemented-correctly/60609) | AgX cộng chỉnh màu riêng vì AgX gốc hơi bệt |
| Ánh sáng môi trường cho kiến trúc | [three.js forum](https://discourse.threejs.org/t/achieving-realistic-ambience-in-architectural-three-js-scenes/89753), [Three.js Journey](https://threejs-journey.com/lessons/25) | Chụp cảnh thành cubemap rồi chiếu ngược lại |
| Instance pool để giảm tải CPU | [procedural-tokyo](https://github.com/jeantimex/tokyo): 32,9 xuống 9,5 ms mỗi khung | Cây, xe, đèn, cột điện |

## 2. Chia sẻ của nghệ sĩ và cộng đồng

- **Blender**: [Ian Hubert về world building](https://80.lv/articles/world-building-in-blender-by-ian-hubert), [làm thành phố thật của CG Geek và Steve Lund](https://80.lv/articles/creating-realistic-cities-in-blender), [khóa môi trường đô thị của CG Boost](https://cgboost.com/courses/master-urban-environments-in-blender).
- **Unreal PCG**: [City Sample dựng lại bằng PCG](https://www.unrealengine.com/learning/city-sample-gets-a-major-update-with-pcg-and-unreal-mcp-workflows), [PCG trong UE 5.7: mạng đường và giao lộ](https://forums.unrealengine.com/t/community-tutorial-pcg-in-unreal-engine-5-7-procedural-generation-artistic-control/2883906), [PCG tạo tòa nhà](https://forums.unrealengine.com/t/1901903).
- **Houdini**: [SideFX về The Matrix Awakens](https://www.sidefx.com/learn/talks/the-matrix-awakens-generating-a-world/), [Unity, Houdini và OpenStreetMap](https://80.lv/articles/generating-cities-with-unity-houdini-openstreetmap-data).
- **Three.js và bản đồ thật**: [bài dựng thành phố từ OSM trên Medium](https://medium.com/@elfensky/how-i-build-a-3d-city-on-the-web-with-three-js-and-open-street-maps-607fc0d7bd39), [Glohop: gõ địa chỉ rồi đi bộ trong đó](https://discourse.threejs.org/t/glohop-type-any-address-and-walk-around-a-3d-version-of-it/97566), [three-map-terrain](https://discourse.threejs.org/t/three-map-terrain-real-world-3d-terrain-with-openstreetmap-buildings-roads-and-bridges/95771.md), [procedural-nyc](https://github.com/aiaal03/procedural-nyc), [procedural-sanjuan](https://github.com/webgpu-demos/procedural-sanjuan).

## 3. Skill và công cụ cho AI agent, xếp theo sao

| Repo | Sao | Dùng cho |
|---|---:|---|
| [ahujasid/mcp-for-blender](https://github.com/ahujasid/mcp-for-blender) | 40.283 | Điều khiển Blender bằng LLM |
| [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | 16.820 | 82 skill cho Godot, Unity, Unreal... |
| [arjun988/blender-skills](https://github.com/arjun988/blender-skills) | 8.790 | 94 skill Blender qua MCP |
| [htdt/godogen](https://github.com/htdt/godogen) | 7.770 | Làm game và cảnh bằng game engine |
| [EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) | 6.923 | Quy trình Blender 5.3 |
| [CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills) | 5.461 | Skill Three.js |
| [majidmanzarpour/threejs-game-skills](https://github.com/majidmanzarpour/threejs-game-skills) | 3.896 | Game Three.js, đồ họa, QA |
| [viettranx/3dviz-pro-max](https://github.com/viettranx/3dviz-pro-max) | 1.816 | Cảnh Three.js hoặc Blender |
| [thrixel/build-world](https://github.com/thrixel/build-world) | 121 | Dựng thế giới |
| [linegel/threejs-complete-set-of-skill](https://github.com/linegel/threejs-complete-set-of-skill) | 35 | 25 skill WebGPU/TSL, ít sao nhưng đúng chủ đề |

Danh sách đến từ vài từ khóa tìm kiếm nên có thể sót. Chưa cài hay chạy thử skill nào; mô tả dựa trên phần giới thiệu của repo. Nhiều sao không chứng minh chất lượng.

## 4. Research paper

| Paper | Ý chính |
|---|---|
| [CityDreamer](https://arxiv.org/abs/2309.00610), CVPR 2024 | Tách nhà khỏi nền để sinh thành phố không giới hạn |
| [GaussianCity](https://arxiv.org/abs/2406.06526), CVPR 2025 | Dùng Gaussian splat, 10,72 FPS so với 0,18 FPS, nhanh khoảng 60 lần |
| [MagicCity](https://openaccess.thecvf.com/content/ICCV2025/papers/Yao_MagicCity_Geometry-Aware_3D_City_Generation_from_Satellite_Imagery_with_Multi-View_ICCV_2025_paper.pdf), ICCV 2025 | Từ ảnh vệ tinh ra thành phố 3D |
| [Yo'City](https://arxiv.org/abs/2511.18734), CVPR 2026 | Agent quy hoạch theo cấp thành phố, quận, ô |
| [MajutsuCity](https://arxiv.org/abs/2511.20415), CVPR 2026 | Từ lời mô tả ra layout, bản đồ độ cao, vật liệu, rồi ghép thành cảnh sửa được |
| [CityGenAgent](https://arxiv.org/abs/2602.05362) | LLM viết chương trình sinh khu phố và tòa nhà |
| [Sat2City v2](https://arxiv.org/abs/2606.24138) | Ảnh vệ tinh ra mesh, 16.027 cặp dữ liệu |
| [Planopolis](https://arxiv.org/abs/2612.16851) | Layout ra mesh ngữ nghĩa, rồi dùng video diffusion |

Hướng sát nhất với dự án này là CityGenAgent (sinh bằng chương trình) và Sat2City v2 (bám ảnh vệ tinh).

**World model**: theo các bài so sánh, World Labs Marble cho tải cảnh 3D về, Tencent HY-World 2.0 mã nguồn mở và xuất mesh cùng splat, Genie 3 chạy thời gian thực nhưng không xuất hình khối để sửa. Đây là nguồn thứ cấp, chưa chạy thử: [tech-insider](https://tech-insider.org/genie-3-vs-marble-vs-nvidia-cosmos-world-models-2026/), [buildfastwithai](https://blog.buildfastwithai.com/tencent-alibaba-world-models-april-2026).

## 5. Những chỗ research chưa phủ tới

- Reddit, Hacker News và X: đã tìm nhưng công cụ không trả về thread nào dùng được.
- YouTube: chỉ tới được gián tiếp qua bài viết và forum, chưa xem video nào.
- Paper: mới đọc abstract hoặc phần tóm tắt, chưa đọc toàn văn, chưa chạy code.
