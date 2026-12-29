# FR-01 và FR-02 · Kiểm tra khóa tài khoản

Chạy `npm run test:ui` theo [hướng dẫn backend](../../README.md). Hai phiên độc lập đóng vai trò Admin và Employee.

1. Admin tạo người dùng, Employee đăng nhập và mở [hồ sơ trên điện thoại](01-profile.png).
2. [Admin khóa tài khoản](02-locked.png). Yêu cầu GET /api/v1/me kế tiếp của Employee phải trả 401 ngay cả khi JWT chưa hết hạn.
3. [Giao diện yêu cầu đăng nhập lại](03-expired.png) khi phát hiện phiên bị thu hồi. Trang đang mở kiểm tra mỗi 5 giây hoặc khi nhận lại tiêu điểm.
