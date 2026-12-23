# Many Muse — Ứng dụng Desktop Quản lý Đa Tài khoản Muse AI & Pool API

**Many Muse** là ứng dụng desktop đa nền tảng (**Electron + React + TypeScript + SQLite**) kết hợp quản lý phiên trình duyệt tách biệt (Isolated Browser Sessions) với hệ thống Pool tài khoản, mã hóa Cookie **AES-256-GCM**, Proxy **HTTP/HTTPS/SOCKS5**, đồng bộ Quota và **Local API Gateway / MCP Server**.

## Tính năng nổi bật

- **Quản lý Tài khoản Muse AI & Quota**:
  - Theo dõi hạn mức tuần (`Weekly limit`), `Additional tokens`, thống kê `Req / Img / Vid`, và KPI toàn Pool (`Tổng tài khoản`, `Sẵn sàng`, `Hết quota`, `Quota TB`).
  - Hỗ trợ **Import Cookie** (JSON Cookie-Editor hoặc chuỗi Header), **Dán từ Clipboard & Thêm**, và **Lấy Cookie 2 bước** từ cửa sổ đăng nhập tách biệt.
  - Gán **Proxy HTTP / HTTPS / SOCKS5** riêng (hỗ trợ cả `host:port:user:pass` và URL chuẩn) cho từng tài khoản.
  - Thao tác hàng loạt (Sync, Bật/Tắt, Đóng phiên, Xóa), tìm kiếm, lọc, sắp xếp và xuất JSON an toàn.
- **Phiên trình duyệt tách biệt (Electron Isolated Partitions)**:
  - Mở nhiều tài khoản `muse.ai` song song trong các partition `persist:muse-<accountId>` hoàn toàn độc lập cookie & Proxy.
  - **Quick Login Slots** cho **Google Drive, Gmail, YouTube, Facebook** trên các phiên độc lập.
  - Theo dõi **CPU / RAM** theo từng phiên trong **Giám sát tài nguyên**.
- **Local API Gateway (`/v1/*`) & MCP Server (`/mcp`)**:
  - Tự động xoay vòng tài khoản theo 3 chiến lược (`highest_quota`, `round_robin`, `least_used`) kèm Auto-Failover.
  - Endpoint tương thích OpenAI (`POST /v1/chat/completions`) và Muse (`POST /v1/muse/request`, `GET /v1/pool/status`) có xác thực Bearer API Key.
  - Máy chủ **MCP JSON-RPC 2.0** tích hợp sẵn 6 tool cho Cursor, Claude Desktop, Antigravity...
- **Không gian làm việc mở rộng**:
  - **Playground**: Thử nghiệm sinh văn bản / hình ảnh / video qua Pool với ngữ cảnh kế thừa từ **Bộ nhớ chung**.
  - **Thư viện** & **Jobs & Logs**: Lưu trữ kết quả đầu ra và nhật ký độ trễ, token, trạng thái.
  - **Thư viện Prompt**: Quản lý mẫu prompt có biến `{{variable}}`, gửi trực tiếp sang Playground.
  - **Vault & Bảo mật**: Mã hóa cục bộ **AES-256-GCM** với Master Key quyền `0600` và chức năng **Xoay vòng Master Key**.
  - **Trung tâm Tự động hóa**: Đồng bộ quota định kỳ, tự xoay vòng khi quota thấp, giữ ấm phiên, sao lưu Vault.
  - Giao diện **Tiếng Việt** hỗ trợ **Light / Dark mode** và tìm kiếm nhanh `Ctrl+K`.

## Cài đặt & Chạy ứng dụng

Yêu cầu: **Node.js >= 20**

```bash
npm install
```

### Chạy ứng dụng Desktop (Electron + Vite)
```bash
npm run dev:electron
```

### Chạy bản Web Studio cục bộ (API Server + Vite UI)
```bash
npm run dev:web
```
Sau đó mở trình duyệt tại `http://localhost:5173` (Local API Gateway & MCP chạy tại `http://127.0.0.1:3847`).

### Build & Đóng gói cài đặt (Windows / macOS / Linux)
```bash
npm run build
npm run package
```

## Kiến trúc thư mục

- `electron/` — Electron Main Process (`main.ts`) quản lý cửa sổ tách biệt, Proxy, Cookie extraction, CPU/RAM metrics và Preload bridge (`preload.ts`).
- `server/` — Express API, Local Pool Gateway (`/v1/*`), MCP JSON-RPC 2.0 (`/mcp`), SQLite persistence (`sql.js`) và mã hóa AES-256-GCM (`crypto.ts`).
- `shared/` — Định nghĩa TypeScript types dùng chung giữa Electron, Server và Frontend.
- `src/` — Giao diện React + TypeScript + Vanilla CSS (Light/Dark design system).
