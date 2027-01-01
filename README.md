# Tripwrap

Nhập các chuyến đi trong năm, xem chúng chạy trên quả địa cầu, thêm nhạc cho từng nơi rồi xuất thành video. Chạy hoàn toàn trong trình duyệt, không cần tài khoản.

Trang đang chạy: https://dtdat0194.github.io/travel-wrapped/

```bash
npm install
npm run dev     # phát triển
npm test        # kiểm thử
npm run build   # tạo dist/
```

Push lên `main` là GitHub Actions tự đăng lên GitHub Pages. Đường dẫn trong bản build là tương đối nên đổi sang domain riêng không cần sửa code.

## Giấy phép dữ liệu

- Ảnh vệ tinh Sentinel-2 cloudless 2024 của EOX theo CC BY-NC-SA 4.0: **chỉ dùng phi thương mại**. Nếu thu tiền, đổi sang bản 2016 (CC BY 4.0) trong `src/engine/mapstyle.ts` hoặc mua giấy phép.
- Bản đồ: OpenStreetMap, OpenFreeMap. Biên giới và thành phố: Natural Earth. Tìm kiếm: Photon, Nominatim. Đường xe: OSRM (máy chủ demo). Cờ: flag-icons (MIT).
- Nhạc có sẵn là nhạc gốc của dự án, tạo bằng `scripts/music`. Nhạc người dùng tải lên chỉ nằm trong trình duyệt của họ.
