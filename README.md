# Autopost — Công cụ lên lịch đăng bài & biên tập AI

Autopost là ứng dụng web giúp kết nối nhiều Fanpage Facebook, soạn thảo và tách bài hàng loạt, quản lý thư viện ảnh, biên tập nội dung bằng AI (Google Gemini, OpenAI, Anthropic Claude) và lên lịch đăng bài trực tiếp lên máy chủ Meta Graph API.

## Cấu trúc dự án

```text
├── backend/
│   ├── config/env.js           # Đọc biến môi trường, chọn mô hình AI, ẩn bí mật trong thông báo lỗi
│   ├── middleware/security.js  # HTTP security headers, chặn truy cập file nhạy cảm, kiểm tra Origin, rate limit
│   ├── routes/aiRoutes.js      # API /api/health, /api/ai/status, /api/ai/edit
│   └── services/aiService.js   # Tích hợp Gemini (Interactions API), OpenAI, Claude + kiểm tra dữ liệu đầu vào
├── frontend/
│   ├── styles/
│   │   ├── tokens.css          # Design tokens (màu, chữ, khoảng cách, bán kính, bóng đổ)
│   │   ├── layout.css          # Khung SaaS Dashboard, sidebar 12 mục, topbar, responsive drawer
│   │   └── components.css      # Button, form, bảng, thẻ bài viết, thư viện ảnh, lịch tháng, modal, toast
│   └── js/
│       ├── app.js              # Điều hướng SPA theo hash, quản lý layout và vòng đời ứng dụng
│       ├── state.js            # Kho trạng thái, localStorage autosave, IndexedDB media, sao lưu JSON
│       ├── utils.js            # Hàm thuần (tách bài, định dạng Unicode, kiểm tra lịch/ảnh, DOM an toàn)
│       ├── components/ui.js    # Modal, confirm dialog, toast, lightbox, bộ chọn ngày dd/mm/yyyy, thanh định dạng
│       ├── services/           # aiClient.js, facebookService.js (Bearer header), publishRunner.js
│       └── views/              # overview, accounts, composer, aiStudio, mediaLibrary, calendar, postsManager, activityLog, settings, guide
├── tests/unit/core.test.js     # Bộ kiểm thử đơn vị (Node built-in test runner)
├── public/                     # Favicon và logo
├── config.js                   # Cấu hình Meta App ID / Config ID / email hỗ trợ
├── huong-dan.html / .pdf       # Tài liệu hướng dẫn chi tiết có ảnh minh họa
├── privacy.html                # Chính sách quyền riêng tư (đồng bộ với lưu trữ thực tế)
├── index.html                  # Khung HTML khởi chạy giao diện modular
└── server.js                   # Express server (port 3000, bind 0.0.0.0)
```

## Chạy cục bộ (Local)

Yêu cầu: **Node.js 20+** (khuyến nghị Node.js 22).

```bash
npm install
cp .env.example .env
# Điền các khóa API bạn muốn dùng vào .env (không commit .env lên Git)
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.

## Biến môi trường

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `GEMINI_API_KEY` | Tùy chọn | Khóa Google Gemini cho tính năng biên tập AI |
| `GEMINI_MODEL` | Tùy chọn | Mặc định `gemini-helium` |
| `OPENAI_API_KEY` | Tùy chọn | Khóa OpenAI (ChatGPT) |
| `OPENAI_MODEL` | Tùy chọn | Mặc định `gpt-4o-mini` |
| `ANTHROPIC_API_KEY` | Tùy chọn | Khóa Anthropic (Claude) |
| `ANTHROPIC_MODEL` | Tùy chọn | Mặc định `claude-sonnet-4-20250514` |
| `ALLOWED_ORIGINS` | Tùy chọn | Danh sách domain được phép gọi API (phân cách bằng dấu phẩy) |

## Cơ chế lưu trữ & lịch đăng thực tế

- **Bài viết, bản nháp, lịch ngày giờ, cấu hình & nhật ký hoạt động**: lưu cục bộ trên trình duyệt (`localStorage`), hỗ trợ xuất/nhập tệp sao lưu JSON trong mục **Cài đặt**.
- **Hình ảnh**: lưu cục bộ trong `IndexedDB` (`fp_media`), kiểm tra định dạng (JPG/PNG/WebP/GIF) và giới hạn dung lượng `10 MB/ảnh`.
- **Facebook Access Token**: **chỉ giữ trong bộ nhớ phiên hiện tại**, không ghi vào `localStorage`, không gửi qua URL query string (dùng header `Authorization: Bearer`), không đưa vào tệp sao lưu JSON.
- **Lịch đăng tự động**: Khi người dùng bấm **Gửi lên Facebook**, Autopost gửi bài cùng `unpublished_content_type: "SCHEDULED"` và `scheduled_publish_time` trực tiếp lên máy chủ Meta. Các bài đã nhận trạng thái **Đã lên lịch trên Facebook** sẽ tự động đăng đúng giờ ngay cả khi bạn đóng trình duyệt. Các bài chỉ mới lưu ở trạng thái **Chờ gửi lịch lên Meta** chưa tự động đăng cho đến khi bạn gửi lên Facebook.

## Kiểm thử & kiểm tra mã nguồn

```bash
npm run lint
npm run build
npm test
```

## Ghi chú triển khai

- **Môi trường Node.js / AI Studio / Cloud Run**: chạy trực tiếp bằng `npm start` (`node server.js`, lắng nghe `0.0.0.0:3000`).
- **Cloudflare Pages (tĩnh)**: Không chạy trực tiếp Express `server.js` như tệp tĩnh. Nếu triển khai phần AI proxy lên Cloudflare, cần chuyển `backend/routes/aiRoutes.js` và `backend/services/aiService.js` sang Cloudflare Pages Functions (`/functions/api/ai/*`) hoặc Workers, giữ nguyên API contract `/api/ai/status` và `/api/ai/edit`.
