# IT Helpdesk & Ticket Management System — Backend

API Express và TypeScript, dùng Prisma với PostgreSQL. [Mã nguồn giao diện](https://github.com/PhuongNamkk5/it-helpdesk-frontend).

## Chạy trong VS Code

Cài Git, Node.js 22.12 trở lên và npm. Mở hai terminal riêng, chạy backend trước rồi đến frontend. Mỗi repo có package.json và package-lock.json riêng.

```powershell
git clone https://github.com/PhuongNamkk5/it-helpdesk-backend.git
cd it-helpdesk-backend
npm ci
npm run dev
```

Nếu đã mở thư mục repo, chỉ cần chạy hai lệnh npm. Trên Windows có thể dùng npm.cmd nếu PowerShell chặn npm.ps1. Nhấn Ctrl+C để dừng.

Mở [GET /api/v1/health](http://127.0.0.1:3000/api/v1/health). API trả HTTP 200 và `{"service":"it-helpdesk","status":"ok"}` ngay cả khi chưa cấu hình PostgreSQL. Endpoint này chỉ kiểm tra máy chủ API.

## Kiểm thử và build

- `npm test` kiểm tra phản hồi 200 và lỗi 404.
- `npm run build` tạo Prisma Client và biên dịch TypeScript vào dist.
- `npm start` chạy bản build ở cổng 3000. Dừng máy chủ dev trước.

## PostgreSQL (tùy chọn cho Sprint 1)

Tạo database trống `it_helpdesk` trong DBeaver. Sao chép .env.example thành .env tại thư mục gốc và cập nhật DATABASE_URL theo tài khoản, mật khẩu và cổng của máy. Mã hóa URL ký tự đặc biệt trong mật khẩu. Không commit .env.

Kiểm tra đúng database đích trước khi tạo bảng departments.

```powershell
npm run db:generate
npm run db:migrate
npm run db:check
```

Kết quả khi bảng mới chưa có dữ liệu là `PostgreSQL OK. Số phòng ban: 0`.

Tách từ [bản Sprint 1](https://github.com/PhuongNamkk5/it-helpdesk/commit/4660708).
