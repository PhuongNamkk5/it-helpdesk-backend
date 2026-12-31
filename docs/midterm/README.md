# Demo giữa kỳ · Sprint 4 · #960

## Triển khai một dịch vụ HTTPS

Tạo Blueprint từ nhánh demo-960 của repo backend và chọn render.yaml. Xác nhận cả hai tài nguyên đều Free và tạo PostgreSQL riêng. Không kết nối dữ liệu phát triển. Build lấy frontend tại commit 3d1c666, đặt giao diện trong dist/public. Render kết thúc TLS và chuyển tiếp đến Express. Giữ SERVE_UI=1 và NODE_ENV=production. Kiểm tra /api/v1/health và đăng nhập sau khi khởi động.

Render tạo khóa JWT và ba mật khẩu riêng. Lần khởi động đầu tạo tài khoản employee@helpdesk.example, admin@helpdesk.example và it@helpdesk.example tương ứng với DEMO_EMPLOYEE_PASSWORD, DEMO_ADMIN_PASSWORD và DEMO_IT_PASSWORD. Lần chạy sau không đặt lại mật khẩu đã đổi. Chỉ chuyển thông tin đăng nhập cho mentor qua kênh riêng. Không nhập dữ liệu thật. Gỡ bản demo khi hết nhu cầu.

## Kiểm tra từ máy khác

1. Mở URL HTTPS bằng ba hồ sơ trình duyệt riêng. Employee tạo hai yêu cầu khác tiêu đề thuộc Mạng văn phòng.
2. Admin mở Yêu cầu của tôi → Toàn bộ hàng đợi → Tìm kiếm. Phân công yêu cầu đầu cho Kỹ thuật viên demo.
3. IT mở toàn bộ hàng đợi, tự nhận yêu cầu thứ hai rồi lọc Tôi phụ trách. Cả hai yêu cầu phải ở trạng thái Đã phân công.
4. Employee tải lại và kiểm tra người phụ trách. Ghi nhận phản hồi vào bảng dưới. Lưu ảnh từ bản công khai sau khi kiểm tra, che thông tin nhạy cảm.

## Minh chứng kiểm thử HTTPS cục bộ

Sau khi cài dependencies hai repo và chạy migration trên PostgreSQL local, chạy `npm run build:demo` rồi `npm run test:demo` trong backend. Cần Chrome, OpenSSL 3 trên PATH hoặc biến OPENSSL_BIN và database phát triển đã có phòng ban cùng mức ưu tiên. Test dùng chứng chỉ tự ký tạm trong bộ nhớ, chỉ bỏ qua kiểm tra chứng chỉ trong các phiên Chrome dùng cho localhost. Không dùng bài thử này để xác nhận chứng chỉ công khai.

[Tạo hai ticket](create.png) · [Admin phân công](assign.png) · [IT tự nhận](claim.png)

## Danh sách việc từ phản hồi mentor

Chưa có phản hồi được xác nhận. Ghi mỗi góp ý thành một việc, kèm tiêu chí hoàn thành.

| Ngày | Góp ý | Việc cần làm | Tiêu chí hoàn thành | Trạng thái |
|---|---|---|---|---|
