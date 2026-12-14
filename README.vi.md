<div>
  <img src="./public/app-icon.png" alt="FastDownload" width="256" />
  <h1>FastDownload</h1>
  <p>Tải nhanh, gọn, miễn phí.</p>
</div>

[![GitHub release](https://img.shields.io/github/v/release/sontungtn/FastDownload.svg)](https://github.com/sontungtn/FastDownload/releases/latest) [![Downloads](https://img.shields.io/github/downloads/sontungtn/FastDownload/total.svg)](https://github.com/sontungtn/FastDownload/releases)

[English](./README.md) | Tiếng Việt

FastDownload là trình quản lý tải xuống miễn phí cho Windows. Ứng dụng tải tệp
qua HTTP, HTTPS, FTP, BitTorrent và liên kết magnet, đồng thời tự cập nhật từ
trang Releases của kho mã này trên GitHub.

Phát triển dựa trên [Motrix](https://github.com/agalwood/Motrix), giấy phép MIT.

## Tải về

Tải bản mới nhất tại
[GitHub Releases](https://github.com/sontungtn/FastDownload/releases/latest).

| Máy của bạn | Tệp cần tải |
|-------------|-------------|
| Windows 10 trở lên, x64 (đa số máy tính) | `FastDownload-Setup-<phiên bản>.exe` |
| Windows 10 trở lên, ARM64 | `FastDownload-Setup-<phiên bản>-arm64.exe` |
| Không cần cài (giải nén là chạy) | `FastDownload-<phiên bản>-win.zip` hoặc `FastDownload-<phiên bản>-win-arm64.zip` |

Bộ cài và bản ZIP **chưa có chữ ký số**, nên Windows SmartScreen có thể hiện
“Windows protected your PC”. Bấm **More info** rồi **Run anyway**. Chỉ tải
FastDownload từ trang Releases của kho mã này.

Chưa có bản cho macOS, Linux và Windows 32-bit.

## Cập nhật

FastDownload tự kiểm tra bản mới trên trang Releases của kho mã này. Muốn kiểm
tra ngay, mở **Cài đặt → Giới thiệu**, bấm **Kiểm tra bản cập nhật** rồi
**Tải bản cập nhật**. FastDownload cài bản mới khi bạn đồng ý.

Nếu FastDownload được cài cho mọi người dùng, Windows sẽ hỏi quyền quản trị khi
cập nhật. Vì bộ cài chưa có chữ ký số, hộp thoại đó ghi “Unknown publisher”.
Cập nhật vẫn giữ nguyên cài đặt và danh sách tải xuống của bạn.

Ghi chú của từng phiên bản nằm trong thư mục
[`docs/release-notes`](./docs/release-notes).

## Ảnh chụp màn hình

### Bảng điều khiển

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./screenshots/motrix-dashboard-en-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./screenshots/motrix-dashboard-en-light.webp">
  <img alt="Bảng điều khiển FastDownload" src="./screenshots/motrix-dashboard-en-light.webp">
</picture>

### Danh sách tải xuống

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./screenshots/motrix-downloads-en-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./screenshots/motrix-downloads-en-light.webp">
  <img alt="Danh sách tải xuống của FastDownload" src="./screenshots/motrix-downloads-en-light.webp">
</picture>

## Tính năng

- Giao diện gọn gàng, có chế độ sáng và tối
- Tải qua HTTP, HTTPS, FTP, BitTorrent và magnet, chọn được từng tệp trong
  torrent
- Quản lý danh sách tracker, tự động cập nhật
- Mở cổng qua UPnP và NAT-PMP
- Giới hạn tốc độ tải lên và tải xuống, có nhiều chế độ tốc độ
- Khôi phục các lượt tải sau khi khởi động lại
- Bảng điều khiển với thống kê truyền tải và hoạt động gần đây
- Thông báo khi tải xong
- Plugin chạy trong môi trường cách ly và chỉ có những quyền bạn cho phép
- Biểu tượng ở khay hệ thống, tuỳ chọn khởi động cùng Windows
- Giao diện tiếng Anh và tiếng Việt
- Mở liên kết magnet và tệp `.torrent`

## Tự build từ mã nguồn

Cần Node.js 22 trở lên và đúng phiên bản pnpm ghi trong trường
`packageManager` của `package.json`.

```bash
git clone https://github.com/sontungtn/FastDownload.git
cd FastDownload

pnpm install     # Cài thư viện, engine aria2 và các module native
pnpm start       # Chạy app ở chế độ phát triển
pnpm test        # Chạy unit test
pnpm run lint    # Kiểm tra mã bằng Biome
pnpm build       # Build bản chạy thật
```

Bộ cài Windows do
[`.github/workflows/release.yml`](./.github/workflows/release.yml) build và
đăng khi có tag phiên bản mới. Tệp phát hành không bao giờ được tải lên bằng
tay.

## Công nghệ

| Phần | Công nghệ |
|------|-----------|
| Vỏ ứng dụng | Electron 45 |
| Giao diện | React 19, Tailwind CSS 4 và shadcn/ui |
| Ngôn ngữ | TypeScript ở chế độ strict |
| Hệ thống build | Vite 8, tách riêng main, preload, worker và renderer |
| Engine tải | aria2, bản fork do dự án Motrix duy trì, đóng gói sẵn trong app |
| Lưu trữ | better-sqlite3 cho phiên tải xuống |
| Sandbox plugin | QuickJS |
| Bản dịch | i18next và react-i18next |
| Công cụ kiểm tra | Biome, Vitest và Playwright |

## Giấy phép

FastDownload phát hành theo [giấy phép MIT](./LICENSE).

Bản quyền © 2018 đến nay Dr_rOot và © 2026 đến nay sontungtn.

Xem [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) để biết giấy phép của
các thư viện bên thứ ba.
