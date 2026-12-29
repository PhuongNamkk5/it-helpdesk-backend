# IT Helpdesk · Thiết kế dữ liệu và luồng ticket

Sprint 1 · Trần Phương Nam · Bản đề xuất để mentor duyệt

[Mô hình dữ liệu](#1-erd) · [Vòng đời ticket](#2-vòng-đời-ticket) · [Màn hình](#3-màn-hình-theo-vai-trò) · [Nghiệm thu](#4-kịch-bản-nghiệm-thu)

Một yêu cầu chỉ có một người phụ trách tại mỗi thời điểm. IT ghi giải pháp, người gửi thử lại rồi xác nhận đóng hoặc yêu cầu xử lý tiếp. Tất cả các lần xử lý dùng chung mã ticket.

## 1. ERD

Đây là mô hình đích. [Schema Prisma hiện có](../../prisma/schema.prisma) mới triển khai departments. Các bảng dùng khóa chính số nguyên tự tăng. Trong sơ đồ, PK là khóa chính, FK là khóa ngoại, UK là khóa duy nhất. Vòng tròn biểu thị quan hệ tùy chọn, chân quạ biểu thị nhiều bản ghi.

```mermaid
erDiagram
    departments ||--o{ users : "có nhân viên"
    users ||--o{ tickets : "tạo"
    users o|--o{ tickets : "phụ trách"
    categories ||--o{ tickets : "phân loại"
    tickets ||--o{ ticket_comments : "có trao đổi"
    users ||--o{ ticket_comments : "viết"
    tickets ||--o{ ticket_histories : "ghi nhận"
    users ||--o{ ticket_histories : "thực hiện"
    departments {
        int id PK
        string name UK
        boolean is_active
    }
    users {
        int id PK
        int department_id FK
        string email UK
        string full_name
        string password_hash
        Role role
        boolean is_active
    }
    categories {
        int id PK
        string name UK
        boolean is_active
    }
    tickets {
        int id PK
        string code UK
        int created_by_id FK
        int assigned_to_id FK "có thể trống"
        int category_id FK
        string title
        text description
        Status status
        Priority priority
        int version
        text resolution
        timestamptz created_at
        timestamptz updated_at
        timestamptz due_at
        timestamptz resolved_at
        timestamptz closed_at
    }
    ticket_comments {
        int id PK
        int ticket_id FK
        int author_id FK
        text body
        timestamptz created_at
    }
    ticket_histories {
        int id PK
        int ticket_id FK
        int actor_id FK
        string action
        jsonb before_data
        jsonb after_data
        text note
        timestamptz created_at
    }
```

### Ảnh, thông báo và phiên đăng nhập

Sơ đồ này dùng lại users, tickets và ticket_comments ở trên. Tổng cộng có 9 bảng.

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "đăng nhập"
    users ||--o{ notifications : "nhận"
    tickets ||--o{ notifications : "phát sinh"
    users ||--o{ ticket_attachments : "tải lên"
    tickets ||--o{ ticket_attachments : "đính kèm"
    ticket_comments o|--o{ ticket_attachments : "gắn vào bình luận"
    ticket_attachments {
        int id PK
        int ticket_id FK
        int comment_id FK "tùy chọn"
        int uploaded_by_id FK
        string storage_key UK
        string file_name
        string mime_type
        int size_bytes
        timestamptz created_at
    }
    notifications {
        int id PK
        int ticket_id FK
        int recipient_id FK
        string event_type
        text message
        timestamptz created_at
        timestamptz read_at
    }
    refresh_tokens {
        int id PK
        int user_id FK
        string token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
```

### Ràng buộc và cách lưu

| Dữ liệu | Quy tắc |
|---|---|
| Tài khoản | Một vai trò ADMIN, IT_SUPPORT hoặc EMPLOYEE. Chuẩn hóa email về chữ thường trước khi lưu. Khóa tài khoản thay cho xóa. Chuyển hết ticket đang phụ trách trước khi khóa IT. |
| Phân loại | Phòng ban và danh mục đã ngừng hoạt động vẫn xuất hiện trong dữ liệu cũ. Mỗi ticket thuộc một danh mục. |
| Mã và ưu tiên | Mã duy nhất dạng HD-2026-00001, sinh từ năm và số thứ tự do database cấp. Ưu tiên LOW, MEDIUM (mặc định), HIGH, URGENT có hạn dự kiến 48, 24, 8, 4 giờ từ lúc tạo. due_at có thể trống khi chưa bật SLA. |
| Phụ trách | assigned_to_id trống khi OPEN hoặc CANCELLED. Các trạng thái còn lại phải có người phụ trách. Backend chỉ giao cho IT đang hoạt động. |
| Kết quả | resolution và resolved_at có giá trị khi RESOLVED hoặc CLOSED. closed_at chỉ có khi CLOSED. Mở lại thì lưu giải pháp cũ vào lịch sử, xóa kết quả hiện hành và giữ hạn cũ. |
| Lịch sử | before_data trống khi tạo. Lưu thay đổi trạng thái, người phụ trách, ưu tiên và giải pháp. note lưu lý do hoặc câu hỏi khi có. Lịch sử chỉ được thêm. |
| Ảnh | Ảnh gắn trực tiếp có comment_id trống. Nếu có bình luận, cặp (comment_id, ticket_id) phải tham chiếu cặp duy nhất (id, ticket_id) của ticket_comments. Chỉ lưu khóa tệp và siêu dữ liệu. |
| Phiên và thông báo | revoked_at và read_at trống trước khi thu hồi hoặc đọc. Chỉ lưu giá trị băm của refresh token. |
| Truy vấn | Lập chỉ mục tickets theo (created_by_id, created_at), (assigned_to_id, status), (status, created_at). Bình luận và lịch sử theo (ticket_id, created_at, id). Lưu giờ UTC, hiển thị giờ Việt Nam. |

## 2. Vòng đời ticket

```mermaid
stateDiagram-v2
    [*] --> OPEN : Người dùng tạo yêu cầu
    OPEN --> CANCELLED : Chủ ticket hủy
    OPEN --> ASSIGNED : IT tự nhận
    OPEN --> ASSIGNED : Admin phân công
    ASSIGNED --> IN_PROGRESS : IT phụ trách bắt đầu
    IN_PROGRESS --> PENDING : IT phụ trách hỏi thêm
    PENDING --> IN_PROGRESS : IT phụ trách tiếp tục
    IN_PROGRESS --> RESOLVED : IT phụ trách ghi giải pháp
    RESOLVED --> REOPENED : Chủ ticket mở lại kèm lý do
    REOPENED --> IN_PROGRESS : IT phụ trách xử lý tiếp
    RESOLVED --> CLOSED : Chủ ticket xác nhận
    CLOSED --> [*]
    CANCELLED --> [*]
```

### Ai được chuyển trạng thái?

Chủ ticket là người tạo, kể cả khi tài khoản đó là Admin hoặc IT. IT phụ trách là người được giao hiện tại. Các chuyển đổi ngoài bảng đều bị từ chối.

| Từ | Đến | Người thao tác | Điều kiện và tác động |
|---|---|---|---|
| Chưa có | OPEN | Mọi tài khoản hoạt động | Nhập tiêu đề, mô tả và danh mục hợp lệ. Chưa giao IT. |
| OPEN | CANCELLED | Chủ ticket | Chỉ hủy trước khi tiếp nhận. Giữ dữ liệu để tra cứu. |
| OPEN | ASSIGNED | IT tự nhận | Chưa có người phụ trách. Lấy ID từ phiên đăng nhập. |
| OPEN | ASSIGNED | Admin | Chọn một IT đang hoạt động. |
| ASSIGNED | IN_PROGRESS | IT phụ trách | Bắt đầu xử lý. |
| IN_PROGRESS | PENDING | IT phụ trách | Phải nhập câu hỏi cần người gửi bổ sung. |
| PENDING | IN_PROGRESS | IT phụ trách | Chủ ticket trả lời bằng bình luận. IT chủ động tiếp tục. |
| IN_PROGRESS | RESOLVED | IT phụ trách | Giải pháp không được trống. Ghi thời điểm xử lý xong. |
| RESOLVED | REOPENED | Chủ ticket | Phải nêu lý do. Giữ người phụ trách và mã ticket. |
| REOPENED | IN_PROGRESS | IT phụ trách | Bắt đầu lần xử lý tiếp theo. |
| RESOLVED | CLOSED | Chủ ticket | Xác nhận đã khắc phục và ghi thời điểm đóng. |

**Thao tác không đổi trạng thái.** Chủ ticket sửa nội dung ban đầu khi OPEN. Admin có thể giao lại từ ASSIGNED, IN_PROGRESS, PENDING, REOPENED hoặc RESOLVED. Người cũ mất quyền xử lý ngay. Bình luận không tự chuyển trạng thái. CLOSED và CANCELLED chỉ cho phép đọc.

**Phạm vi đọc.** Employee chỉ xem ticket của mình. Admin và IT xem toàn bộ hàng đợi. Người tạo, IT phụ trách và Admin được trao đổi trên ticket chưa kết thúc. Kiểm tra quyền tương tự khi tải tệp và đọc lịch sử.

**Hai IT cùng nhận một ticket.** Trong một giao dịch, cập nhật với điều kiện id khớp, status = OPEN, assigned_to_id trống và version khớp phiên bản đã đọc. Tăng version sau mỗi lần thay đổi. Nếu số dòng cập nhật bằng 0, trả 409 và tải lại dữ liệu. Nếu thành công, ghi một sự kiện lịch sử trong cùng giao dịch. Ghi lịch sử lỗi thì hoàn tác cập nhật. Khi chuyển trạng thái, kiểm tra cả người phụ trách hoặc chủ ticket tương ứng.

## 3. Màn hình theo vai trò

Các phác thảo dùng dữ liệu giả của cùng một ticket ở các thời điểm khác nhau. Nút hiển thị theo quyền và trạng thái hiện tại.

### Employee · Yêu cầu của tôi

![Nhân viên xác nhận hoặc mở lại](employee.svg)

Khi tạo mới, nhập tiêu đề, danh mục, mô tả, ưu tiên đề xuất và ảnh tùy chọn. Ở OPEN có nút Sửa và Hủy. Ở RESOLVED có hai lựa chọn như hình. Mở lại yêu cầu bắt buộc nhập lý do.

### IT Support · Hàng đợi

![IT tự nhận và theo dõi công việc](support.svg)

Sau khi tự nhận, nút chuyển thành Bắt đầu xử lý. Khi đang làm, IT có thể yêu cầu bổ sung hoặc nhập giải pháp. Khi người khác nhận trước, tải lại hàng đợi và hiển thị người đã nhận.

### Admin · Điều phối

![Admin phân công hoặc giao lại](admin.svg)

Danh sách chọn chỉ gồm IT đang hoạt động. Khi giao lại, hiển thị người cũ và người mới để xác nhận. Admin xem lịch sử nhưng chỉ được xác nhận đóng nếu chính mình là chủ ticket.

## 4. Kịch bản nghiệm thu

| Ca | Thao tác | Kết quả mong đợi |
|---|---|---|
| 01 · Hủy | Lan tạo rồi hủy khi chưa ai nhận. Minh thử nhận sau đó. | CANCELLED, không có IT, từ chối nhận. |
| 02 · Tự nhận | Minh và An cùng bấm Tự nhận trên một ticket OPEN. | Một người thành công, người kia nhận 409. Chỉ một sự kiện nhận. |
| 03 · Giao lại | Admin chuyển từ Minh sang An khi IN_PROGRESS. Minh thử cập nhật. | Trạng thái giữ nguyên. Chỉ An được xử lý tiếp. |
| 04 · Chờ | An hỏi mã lỗi. Lan bình luận trả lời. | Vẫn PENDING đến khi An chọn Tiếp tục. |
| 05 · Mở lại | An báo đã sửa. Lan thử in vẫn lỗi, nhập lý do. An xử lý lại và Lan xác nhận. | Cùng một mã, hai giải pháp trong lịch sử, kết thúc CLOSED. |
| 06 · Sai quyền | Employee khác truy cập ảnh hoặc thử đóng ticket của Lan. | Từ chối truy cập, không thay đổi dữ liệu. |
| 07 · Sai bước | IT bỏ trống giải pháp hoặc chủ ticket mở lại sau khi CLOSED. | Từ chối và giữ nguyên trạng thái. |

**Điểm cần mentor duyệt** — Quyền IT xem toàn bộ hàng đợi, việc giao lại khi chờ xác nhận và quy tắc chỉ mở lại từ RESOLVED.
