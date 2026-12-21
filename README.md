# Ba Son 3D

Thế giới 3D chạy trong trình duyệt quanh cầu Ba Son, TP.HCM, bán kính 2 km.

```bash
npm install
npm run dev
```

Mở http://localhost:5187. Cần máy có GPU khá; nếu giật, chọn chất lượng "Nhẹ" và tắt mây.

- `npm run build`: đóng gói vào `dist/`
- `npm run data`: dựng lại `public/data/` từ `data-raw/`
- Bay: WASD, Q/E, Shift. Đi bộ: WASD. Ẩn bảng: H.
- Tham số URL: `?t=1200` (phút trong ngày), `?q=0|1|2`, `?clouds=0`, `?v=Landmark 81`

## Thật và ước lượng

| Phần | Nguồn |
|---|---|
| Mặt bằng 37.379 công trình, đường, sông | Dữ liệu thật: Overture Maps (OSM, Google Open Buildings, Microsoft) |
| Chiều cao | Khoảng 2% có trong dữ liệu; landmark chỉnh tay theo số công bố; còn lại ước lượng |
| Cầu Ba Son | Nhịp 200 m và 115 m, trụ 113 m, 56 dây văng theo nguồn công khai; không phải bản vẽ hoàn công |
| Mặt tiền, biển hiệu, xe, dây điện | Tự sinh |
| Cây | 835 cây có trong bản đồ trên tổng 47.853; còn lại tự rải |
| Nhà ngoài khoảng 2,5 km | Khối giả để lấp đường chân trời |
| Địa hình | Phẳng |

Nguồn số liệu cầu: [Wikipedia](https://en.wikipedia.org/wiki/Ba_Son_Bridge), [Structurae](https://structurae.net/en/literature/conference-paper/optimization-of-the-curved-pylon), [Future Southeast Asia](https://futuresoutheastasia.com/ba-son-bridge/), [Mytour](https://mytour.vn/vi/blog/bai-viet/cau-ba-son.html).

## Giấy phép dữ liệu

Nếu đăng công khai, giữ dòng ghi nguồn: © OpenStreetMap contributors (ODbL), Overture Maps, Google Open Buildings, Microsoft.
