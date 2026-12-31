# IT Helpdesk & Ticket Management System — Backend

API Express và TypeScript, dùng Prisma với PostgreSQL. [Mã nguồn giao diện](https://github.com/PhuongNamkk5/it-helpdesk-frontend).

## Sprint 2 · Xác thực và tài khoản

Cài Node.js 22.12+ và PostgreSQL. Tạo database trống it_helpdesk. Sao chép .env.example thành .env ở thư mục gốc. Điền URL thật và mật khẩu quản trị ban đầu (ít nhất 10 ký tự, tối đa 72 byte). Dùng khóa JWT riêng tạo bằng `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Không commit .env.

```powershell
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Seed tạo phòng Công nghệ thông tin và tài khoản ADMIN nếu chưa có. Chạy lại không đặt lại mật khẩu. Sau khi đổi mật khẩu lần đầu, xóa ADMIN_PASSWORD trong .env. Không cần seed mỗi lần chạy.

### API

Dùng cùng origin qua proxy /api của Vite. Mọi yêu cầu ghi gửi JSON với header `X-Helpdesk: 1`. Dùng HTTPS khi NODE_ENV=production. Cookie HttpOnly, SameSite=Strict. JWT có hiệu lực 15 phút. Cookie làm mới hết hạn sau 7 ngày và chỉ lưu bản băm trong PostgreSQL.

| Đường dẫn dưới /api/v1 | Quyền và hành vi |
|---|---|
| POST /auth/login | Email và mật khẩu, trả cookie |
| POST /auth/refresh, POST /auth/logout | Cấp lại JWT hoặc thu hồi phiên |
| GET /me, PATCH /me | Xem hồ sơ, sửa fullName |
| POST /me/change-password | Xác minh currentPassword, đặt newPassword và thu hồi mọi phiên |
| GET /users, POST /users | Admin xem danh sách hoặc tạo tài khoản |
| PATCH /users/:id | Admin sửa fullName, departmentId, role hoặc isActive |

Khi khóa, cập nhật tài khoản và thu hồi toàn bộ phiên trong một giao dịch. Mỗi lần truy cập API được bảo vệ đều kiểm tra trạng thái phiên và người dùng. Mở khóa không khôi phục phiên cũ. Admin không thể tự khóa hoặc tự hạ quyền.

### Kiểm tra

- `npm test` kiểm tra health và 404. `npm run build` biên dịch backend, `npm start` chạy bản build.
- `npm run test:accounts` dùng PostgreSQL để thử hai phiên đồng thời, quyền Employee, khóa và mở khóa, đổi vai trò, đổi mật khẩu, đăng xuất. Dùng database phát triển riêng. Test tạo và dọn dữ liệu có định danh ngẫu nhiên.
- `npm run test:ui` cần Google Chrome và hai server đang chạy tại 127.0.0.1 trên cổng 5173 và 3000 cùng database phát triển. Kiểm thử dùng hai phiên trình duyệt độc lập và ghi ảnh vào [docs/auth](docs/auth).

### Khởi động lại PostgreSQL riêng trên máy Windows phát triển

Nếu đã tạo cụm dữ liệu riêng tại %LOCALAPPDATA%\ITHelpdesk\pg19, sau khi khởi động lại máy hãy bật nó bằng PowerShell trước khi chạy backend.

```powershell
$pg = Join-Path $env:LOCALAPPDATA 'ITHelpdesk\pg19'
& 'C:\Program Files\PostgreSQL\19\bin\pg_ctl.exe' -D $pg -l "$pg\server.log" -o "-p 55494 -h 127.0.0.1" start
```

[Thiết kế dữ liệu và luồng ticket](docs/ticket-design)

## FR-03 · Quản lý danh mục

Dùng PostgreSQL có hỗ trợ ICU để so sánh tên tiếng Việt. Chạy `npm run db:migrate` và `npm run db:generate`, sau đó khởi động lại backend. Migration tạo bốn mức ưu tiên mặc định với SLA lần lượt 48, 24, 8 và 4 giờ.

Đường dẫn `/api/v1/catalogs/{kind}` nhận `departments`, `categories` hoặc `priorities`. GET trả về danh mục đang hoạt động cho người dùng đã đăng nhập. Admin xem được cả mục đã ngừng và số lượt sử dụng.

- POST tạo mục với `name`. Mức ưu tiên cần thêm `code` và `slaHours`.
- PATCH `/{id}` sửa tên, SLA hoặc `isActive`. Mã ưu tiên được giữ cố định.
- DELETE `/{id}` trả về HTTP 409 khi còn tài khoản hoặc ticket tham chiếu, kể cả sau khi ngừng sử dụng.

Chạy `npm run test:catalogs` với Chrome, backend và frontend đang chạy trên máy phát triển (frontend tại 127.0.0.1 cổng 5173). Bài kiểm thử tạo rồi dọn dữ liệu tạm và ghi lại [mức ưu tiên](docs/catalogs/priorities.png) và [loại sự cố đã ngừng có một ticket](docs/catalogs/disabled.png).

## FR-04 · Tạo, sửa và hủy ticket

Chạy `npm run db:migrate` và `npm run db:generate` trước khi khởi động lại backend. Cần có loại sự cố và mức ưu tiên còn hoạt động.

- GET `/api/v1/tickets/mine` trả về yêu cầu của tài khoản đăng nhập.
- POST `/api/v1/tickets` nhận title, description, categoryId và priorityId. Máy chủ xác định người gửi và đặt trạng thái OPEN.
- PATCH `/api/v1/tickets/:id` nhận version hiện tại và các trường nội dung cần sửa.
- POST `/api/v1/tickets/:id/cancel` nhận version hiện tại và chuyển OPEN sang CANCELLED.

Chỉ chủ ticket được sửa hoặc hủy khi OPEN. API trả 404 nếu không thuộc người gửi, 409 nếu sai trạng thái hoặc phiên bản, 422 nếu tự gán trạng thái. Mỗi lần ghi thành công tạo một sự kiện trong cùng giao dịch.

Khởi động cả hai ứng dụng và chạy `npm run test:tickets` trên máy phát triển có Chrome. Bài test dùng tài khoản tạm và kiểm tra cả API lẫn giao diện.

[Biểu mẫu](docs/fr04/create.png) · [Sau khi sửa](docs/fr04/open.png) · [Sau khi hủy](docs/fr04/cancelled.png)

## FR-05 · Tra cứu ticket

GET `/api/v1/tickets` trả về items, total, page, pages và size. Mặc định chỉ lấy ticket của tài khoản hiện tại. Chỉ Admin và IT Support được dùng `scope=all`. Employee gửi scope=all nhận 403. Truy vấn đếm và truy vấn lấy trang dùng chung điều kiện quyền và cùng snapshot PostgreSQL.

- q tìm chuỗi trong mã, tiêu đề hoặc mô tả, không phân biệt chữ hoa và chữ thường.
- status, categoryId, priorityId có thể kết hợp.
- sort nhận newest, oldest, updated hoặc priority (SLA ngắn trước).
- page bắt đầu từ 1, size mặc định 10 và tối đa 50. Ví dụ `GET /api/v1/tickets?status=OPEN&sort=oldest&page=1&size=10`.

Chạy `npm run test:search` trên máy phát triển có Chrome và hai server đang chạy. Cần một phòng ban và tối thiểu hai mức ưu tiên đang hoạt động. Test tạo và dọn 1.000 ticket, một loại sự cố và ba tài khoản tạm.

Trong lần đo cục bộ với 30 lượt gọi API tuần tự, 10 dòng mỗi trang, xen kẽ có và không có từ khóa, trung vị đạt 15,5 ms, p95 đạt 25,5 ms và tối đa 37,4 ms. Phép đo gồm nhận và đọc JSON, chưa tính thời gian hiển thị hay tải đồng thời.

[Tra cứu cá nhân](docs/fr05/employee.png) · [Hàng đợi 1.000 ticket](docs/fr05/queue.png)

## FR-06 · Phân công và tự nhận

Chạy `npm run db:migrate` và `npm run db:generate` trước khi khởi động lại backend. Các đường dẫn dưới đây có tiền tố `/api/v1/tickets`.

- GET `/technicians` trả danh sách IT Support đang hoạt động cho Admin.
- POST `/:id/claim` nhận version. Kỹ thuật viên được xác định theo phiên đăng nhập.
- POST `/:id/assign` nhận version và assignedToId. Chỉ Admin được giao hoặc giao lại.
- GET `?scope=assigned` lọc ticket theo người phụ trách đang đăng nhập.

Lần nhận đầu chuyển OPEN sang ASSIGNED. Giao lại giữ nguyên trạng thái. Hệ thống kiểm tra phiên bản, trạng thái và người phụ trách cũ ngay trong lệnh cập nhật. Khi xung đột, API trả HTTP 409. Cập nhật và ghi lịch sử cùng một giao dịch. Phải giao lại ticket chưa kết thúc trước khi khóa hoặc chuyển kỹ thuật viên sang vai trò khác.

Chạy `npm run test:assignments` trên máy phát triển có Chrome, cả hai server đang chạy, một phòng ban và một mức ưu tiên đang hoạt động. Test tạo tài khoản và ticket tạm rồi dọn sau khi chạy. Mỗi lượt trong 10 lượt thử gửi 3 yêu cầu tự nhận đồng thời. Test xác minh một HTTP 200, hai HTTP 409, đúng người phụ trách, phiên bản tăng một lần và đúng một sự kiện CLAIMED.

[Tự nhận](docs/fr06/claim.png) · [Giao lại](docs/fr06/reassign.png) · [Kết quả](docs/fr06/assigned.png)

## Sprint 4 · Demo giữa kỳ

Xem [hướng dẫn Render, kiểm thử HTTPS và danh sách góp ý](docs/midterm/README.md).
