# Kế hoạch chuyển Kho Bia sang Neon

## Bản gốc

- Một file HTML chứa CSS, Inventory (logic thuần) và giao diện. Đã chạy bản đang sửa trên Chrome, lưu ảnh ở `output/playwright/before-{1440,390,320}.png` và chạy 40 kiểm thử logic.
- Mỗi trình duyệt giữ một sổ `kho-bia.data.v1` trong LocalStorage. JSON v3 gồm products (quy cách và tồn đầu), transactions (phiếu nhiều dòng), reviews (mốc và nội dung đã xem). Đọc được v1/v2. Mốc tải bản sao là tùy chọn riêng của trình duyệt. Undo chỉ tồn tại trong tab 30 giây.
- Giao diện tính lại tồn theo ngày, lũy kế, số bán và hiệu lực xác nhận từ toàn bộ sổ. Giữ thuật toán, biểu mẫu, bộ lọc, JSON/CSV, PDF và CSS. Chỉ chỉnh nội dung mô tả lưu trữ và lỗi.

## Kiến trúc và thứ tự

1. `schema.sql` tạo một hàng trong `kho_bia` có dữ liệu JSONB và revision. Khởi tạo lặp an toàn. Một lần lưu thay cả sổ có điều kiện revision trong một giao dịch. Xung đột trả 409. Đây là lựa chọn cho một sổ cá nhân nhỏ, chi phí truyền và kiểm tra tăng theo kích thước sổ.
2. `app.py` phục vụ trang và GET/PUT `/api/inventory` cùng nguồn bằng Flask, Waitress và psycopg. Kiểm tra đầu vào và tồn âm ở server. Đọc cấu hình từ môi trường hoặc .env. Mặc định chỉ chạy trên máy cá nhân. Yêu cầu mật khẩu khi mở ra mạng.
3. `index.html`, `static/style.css`, `static/inventory.js`, `static/api.js`, `static/app.js` giữ Vanilla JS và tách phần truyền dữ liệu khỏi trạng thái giao diện. Chỉ cập nhật sau khi lưu thành công. Tải lại khi quay lại tab, báo thay đổi giữa các tab, giữ phiếu đang nhập.
4. Giữ nguyên trang Pages đã xuất bản để có thể xuất dữ liệu. Thay bước phát hành tĩnh bằng kiểm thử. Không tự triển khai dịch vụ Internet.
5. Sao lưu JSON từ đúng trình duyệt và địa chỉ cũ. Đối chiếu số loại, phiếu, mốc và tồn. Nhập qua màn hình khôi phục, kiểm tra v1–v3, thay thế nguyên sổ sau xác nhận, đọc lại để so sánh. Không gộp, không xóa LocalStorage. Nếu có nhiều sổ khác nhau cần chọn nguồn trước khi thay thế.
6. Chạy thử trên PostgreSQL riêng với dữ liệu mẫu, so ảnh, kiểm tra lỗi, xung đột, hai phiên trình duyệt và chạy lại kiểm thử. Kết nối Neon và kiểm chứng sổ thật khi có quyền và bản sao. Cập nhật README.

## Rà soát độ phức tạp

Không cần ORM, tách bảng và đồng bộ từng dòng, hệ thống tài khoản, server thứ hai hoặc công cụ build. Không lưu song song một sổ có thể ghi ngoại tuyến vì sẽ tạo hai nguồn dữ liệu. Giữ chức năng khôi phục sẵn có làm công cụ chuyển dữ liệu.
