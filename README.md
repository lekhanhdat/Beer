# Kho Bia

Ứng dụng cá nhân quản lý nhập, xuất và tồn bia. Giao diện chạy trên trình duyệt. Máy chủ Python lưu sổ chung trên Neon PostgreSQL.

## Chạy trên Windows

Cần Python 3.11 trở lên. Lần đầu mở PowerShell tại thư mục dự án và chạy

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Nếu máy đã có `.env` kết nối Neon, giữ nguyên file. Khi cài mới, mở [Neon Console](https://console.neon.tech/), chọn đúng dự án → **Connect**, chọn nhánh, database và role. Sao chép chuỗi PostgreSQL dạng pooled vào `DATABASE_URL` trong `.env`, giữ tham số SSL. [Hướng dẫn kết nối của Neon](https://neon.com/docs/get-started/connect-neon).

Chạy mỗi lần sử dụng bằng lệnh

```powershell
.\.venv\Scripts\python.exe app.py
```

Mở **[http://127.0.0.1:8765](http://127.0.0.1:8765)**. Giữ cửa sổ chạy máy chủ, nhấn Ctrl+C để dừng. Lúc khởi động, `schema.sql` tạo bảng và sổ trống nếu chưa có. Lệnh khởi tạo chạy lại được và không thay sổ hiện hữu. Cần quyền tạo bảng lần đầu.

- **Máy khác** có thể chạy cùng mã và cấu hình cùng nguồn Neon. Chỉ đặt chuỗi kết nối trên máy chủ tin cậy. Không đưa `.env` vào Git, thư mục static hoặc chia sẻ qua chat.
- **Một máy chủ dùng qua Internet** cần đặt `APP_PASSWORD` mạnh và dùng HTTPS qua reverse proxy. Đăng nhập bằng tên `kho` và mật khẩu đã đặt. Giữ `HOST=127.0.0.1` sau proxy trên cùng máy. Nếu cần bind địa chỉ khác, phải có mật khẩu. Không mở trực tiếp cổng HTTP ra Internet.
- GitHub Pages cũ chỉ chứa ứng dụng tĩnh. Workflow mới chỉ kiểm thử. Không chạy `python -m http.server` trong thư mục chứa `.env`.

## Chuyển sổ cũ một lần

1. Dùng đúng trình duyệt và địa chỉ cũ, vào **Sao lưu dữ liệu → Tải bản sao JSON**. Nếu đã có bản sao, giữ file đó ở nơi riêng. Nếu trước đây mở file cục bộ, bản mới khi mở trực tiếp đúng đường dẫn cũ hỗ trợ tải JSON gốc nếu trình duyệt còn cho đọc.
2. Mở địa chỉ máy chủ ở trên. Nếu sổ đích có dữ liệu, tải bản sao riêng trước khi nhập. Chọn **Sao lưu dữ liệu → Chọn file JSON**, kiểm tra số loại bia, phiếu, mốc và tồn trước khi xác nhận. **Khôi phục thay toàn bộ sổ dùng chung**. Nhập lặp cùng file không nhân đôi nhưng sẽ thay cả các sửa đổi mới hơn. Không nhập lần lượt nhiều sổ khác nhau để gộp.
3. Ứng dụng kiểm tra toàn bộ lịch sử, chuẩn hóa JSON v1/v2 thành v3 và đọc lại sổ sau khi lưu. V1 dùng thùng và chưa có người thực hiện, mốc xác nhận. V1/v2 mặc định 24 lon/thùng. Giữ nguyên giờ phiếu nếu có.
4. Tải lại trang, đối chiếu tồn, số phiếu và mốc với bản cũ trên hai trình duyệt. Giữ nguyên bản sao và LocalStorage cũ tới khi đã xác minh. Sổ mới không tự nhập hay xóa dữ liệu cũ.

## Sử dụng nhanh

1. Vào **Danh mục bia → Thêm loại bia**. Nhập tên, chọn **Lon (thùng)** hoặc **Chai (két)**, nhập **số lon/chai mỗi thùng/két** (mặc định 24, có thể là 28), số thùng/két có sẵn và ngày bắt đầu theo dõi. Danh mục, bảng tồn và danh sách chọn bia tự sắp xếp theo ABC (tiếng Việt). Nếu muốn bổ sung phiếu cũ, chọn ngày bắt đầu không muộn hơn phiếu cũ nhất.
2. Ở **Tổng quan**, chọn **Nhập kho** hoặc **Xuất kho**, nhập ngày, **tên người thực hiện**, loại bia, số lượng và đơn vị **Thùng/Lon** hoặc **Két/Chai** tự hiện theo loại bia. Ví dụ khách uống 2 chai: chọn Xuất kho, số lượng 2, đơn vị Chai. Dùng **Thêm loại bia** để nhập nhiều dòng, rồi bấm **Lưu phiếu**. Sau khi tạo hoặc sửa phiếu, bấm **Undo** trong **30 giây** để hoàn tác lần lưu đó. Mỗi phiếu vừa lưu có nút riêng, dùng trong tab hiện tại trước khi tải lại trang. Hoàn tác vẫn kiểm tra toàn bộ lịch sử và bị chặn nếu gây âm tồn hoặc phiếu đã thay đổi.
3. Chọn **Xem tồn ngày** để xem tồn cuối một ngày cụ thể. Hai ô **Nhập/Xuất trong tháng** tính lũy kế từ ngày 1 của tháng đến hết ngày đã chọn, không tính tồn đầu kỳ. Card **Đã bán (đã xuất)** cộng toàn bộ lượng xuất từ đầu sổ đến hết ngày đang chọn, gồm cả bia ngừng dùng; không tính phiếu tương lai, nhập kho hay tồn đầu kỳ. Bấm **Hôm nay** để quay lại ngày hiện tại.
4. Vào **Lịch sử nhập xuất** để lọc theo khoảng ngày, loại bia hoặc hình thức. Muốn lọc một ngày, đặt Từ ngày và Đến ngày giống nhau. Sửa hoặc xóa một dòng sẽ tác động đến **toàn bộ phiếu** có dòng đó.
5. Quản lý bấm **Xem & xác nhận**, chọn Từ ngày/Đến hết ngày, xem các phiếu và nhập tên người chịu trách nhiệm. Có thể chọn một ngày hoặc gộp hai, nhiều ngày còn thiếu. Bấm **Xác nhận đã xem** để lưu mốc.
6. Cuối ngày vào **Sao lưu dữ liệu → Tải bản sao JSON**. Bản sao gồm cả tên nhân viên, đơn vị lon/thùng và lịch sử xác nhận. Chỉ chọn khôi phục khi cần thay thế sổ hiện có. Máy khác dùng cùng nguồn Neon không cần nhập lại JSON.
7. Xuất báo cáo: tại **Tổng quan**, chọn **Xem tồn ngày → Xuất tồn kho PDF → In / Lưu PDF**, rồi chọn **Lưu dưới dạng PDF** trong cửa sổ in. Bảng A4 gồm tên bia, quy cách (ví dụ 28 chai/két), số tồn cuối ngày đang chọn và tổng tồn; có cả bia ngừng dùng và bia hết hàng. Báo cáo nhiều trang lặp lại tiêu đề bảng.

## Quy tắc tính tồn

- Mỗi loại bia có quy cách riêng: **lon/thùng** hoặc **chai/két**, cùng số lon/chai trong một thùng/két là số nguyên dương. Mặc định 24; có thể khai báo 28 hoặc số khác. Tồn đầu kỳ khai báo bằng thùng/két nguyên và có thể bằng 0.
- Tính toán nội bộ bằng số lon/chai nguyên của từng loại. Ví dụ **1 két 28 chai xuất 2 chai còn 26 chai**; 2 két xuất 2 chai còn **1 két 26 chai**. Tương tự với thùng 28 lon; không dùng hệ số 24 để chia lại loại 28. Lịch sử giữ đơn vị đã nhập trên từng dòng.
- Kho có nhiều quy cách: phần tổng tồn, tổng phiếu và nhập/xuất tháng cộng riêng số lon và số chai, không gộp về thùng 24. Nếu các loại cùng quy cách, tổng hiển thị theo đúng thùng/két và số lẻ của quy cách đó.
- Có thể đổi **lon ↔ chai** trong **Danh mục bia → Sửa** kể cả khi đã có phiếu. Đơn vị lẻ trên toàn bộ phiếu liên quan đổi theo; số lượng, giờ phiếu và số lon/chai mỗi thùng/két giữ nguyên. Các mốc xác nhận có nội dung thay đổi sẽ báo **Cần xem lại**. Số lon/chai mỗi thùng/két chỉ sửa được trước khi có giao dịch; muốn dùng số lượng đóng gói khác sau đó, thêm loại bia mới. Tên và tồn đầu kỳ vẫn sửa được theo quy tắc kiểm tra tồn.
- Tồn cuối ngày = tồn đầu kỳ có hiệu lực + tổng nhập − tổng xuất đến hết ngày đó.
- Tồn đầu kỳ được tính từ **Ngày bắt đầu**, trước mọi phiếu cùng ngày, và không được tính vào số thùng nhập trong ngày.
- Phiếu mới tự lưu **giờ nhập phiếu** khi bấm lưu, độc lập với ngày giao dịch. Giờ hiển thị theo múi giờ thiết bị trong giao dịch gần đây, lịch sử, màn hình sửa và xác nhận; giữ nguyên khi sửa và sao lưu/khôi phục JSON. CSV thêm cột giờ nhập dạng ISO theo UTC. Phiếu cũ chưa có giờ hiển thị **Chưa ghi nhận giờ**, kể cả sau khi sửa.
- Tồn vẫn tính theo ngày: cùng ngày, tất cả nhập được tính trước tất cả xuất. Giờ nhập phiếu dùng để tra cứu, không đổi quy tắc tính tồn. Phiếu cùng ngày hiển thị giờ nhập mới nhất trước.
- Phiếu tương lai chỉ ảnh hưởng số tồn từ ngày đó. Ngày mặc định lấy theo ngày trên thiết bị.
- Khi thêm/sửa/xóa phiếu hoặc sửa tồn đầu kỳ, ứng dụng kiểm tra **toàn bộ lịch sử, kể cả phiếu tương lai**. Nếu có ngày bị tồn âm, thao tác bị từ chối và dữ liệu cũ giữ nguyên.
- Loại bia ngừng sử dụng không xuất hiện khi tạo phiếu mới, nhưng vẫn giữ số tồn và lịch sử. Có thể sửa phiếu cũ hoặc bật **Dùng lại**.

Ví dụ: Tiger nhập 10 ngày 12/11, xuất 5 ngày 13/11, nhập thêm 14 ngày 15/11 → còn **19 thùng**. Heineken phải có ít nhất 3 thùng đầu kỳ hoặc phiếu nhập trước khi xuất 3 thùng.

## Mốc quản lý đã xem

- Mỗi mốc lưu khoảng ngày (bao gồm cả hai đầu), tên người xác nhận, thời điểm xác nhận và nội dung phiếu đã xem. Không cho xác nhận trước ngày tương lai; có thể xác nhận một ngày không phát sinh giao dịch.
- Lịch sử nhập xuất hiển thị **Đã xác nhận** kèm tên quản lý cho các phiếu được một mốc còn hiệu lực bao phủ.
- Sửa số lượng/đơn vị/người thực hiện/ghi chú/ngày giao dịch, đổi tên bia, thêm phiếu lùi ngày hoặc xóa phiếu sẽ làm những mốc có nội dung thay đổi báo **Cần xem lại**. Cả khoảng của mốc đó cần xác nhận lại; mốc cũ vẫn được giữ để tra cứu. Phiếu ngoài khoảng ngày không ảnh hưởng đến mốc.
- Mốc này xác nhận các phiếu đã xem, không phải biên bản kiểm kê tồn thực tế và không khóa chỉnh sửa. Đây là tên nhập bằng văn bản, không có tài khoản hay phân quyền. Có thể xem mốc trên thiết bị khác khi kết nối cùng sổ kho.

## Lưu trữ và xử lý lỗi

- Khi lưu, máy chủ kiểm tra phiên bản sổ. Nếu có thay đổi từ nơi khác, ứng dụng từ chối ghi đè, tải sổ mới và giữ phiếu đang nhập để kiểm tra lại. Tab cùng nguồn nhận thông báo sau khi lưu. Khi chuyển máy, quay lại cửa sổ hoặc tải lại trang để đọc dữ liệu mới nhất.
- Cần kết nối để lưu. Nếu báo lỗi, giữ tab đang nhập, kiểm tra mạng và nguồn dữ liệu. Nếu không rõ lần lưu đã thành công, mở tab khác xem lịch sử trước khi nhập lại. Khi không tải được sổ, chọn **Thử lại**. Nếu sổ lỗi định dạng, tải bản gốc ở mục Sao lưu trước khi khôi phục.
- Sao lưu JSON hằng ngày. File nhập tối đa 20 MB. API nhận tối đa 24 MB cho cả yêu cầu. CSV dùng UTF-8 BOM, mở được trong Excel, xuất theo bộ lọc ở Lịch sử hoặc toàn bộ ở Sao lưu. CSV không dùng để khôi phục kho.

## Mã nguồn và kiểm tra

- `index.html` và `static/style.css` chứa giao diện. `static/inventory.js` xử lý tồn, phiếu, xác nhận và CSV. `static/app.js` quản lý biểu mẫu, hiển thị và trạng thái. `static/api.js` gọi GET/PUT `/api/inventory`.
- `app.py` chạy Flask trên Waitress, dùng psycopg và `inventory.py` kiểm tra sổ v3. `schema.sql` lưu một sổ JSONB và revision. Mỗi lần ghi gửi cả sổ. Trình duyệt chỉ lưu mốc tải bản sao và giữ bản nháp trong bộ nhớ.

Kiểm tra JavaScript với Node.js 18+ và API với Python. Lệnh build kiểm tra cú pháp và chạy kiểm thử trực tiếp trên nguồn, không sinh bundle.

```powershell
npm.cmd run build
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Kiểm thử tích hợp dùng biến môi trường riêng `TEST_DATABASE_URL` trỏ tới PostgreSQL thử nghiệm **direct**, không qua pooler. Không đặt biến này sẽ bỏ qua bài đọc ghi PostgreSQL. Để chạy sáu kịch bản Chrome, đặt biến này trong PowerShell rồi chạy

```powershell
$env:PYTHONPATH = "$PWD"
.\.venv\Scripts\python.exe tests/qa_server.py
```

Máy chủ thử nghiệm dùng một bảng tạm theo kết nối, chỉ lắng nghe ở 127.0.0.1 cổng 18766. Từ cửa sổ khác, với Google Chrome đã cài, chạy

```powershell
npm.cmd install --no-save --package-lock=false playwright
npm.cmd run test:browser
```

Dừng máy chủ thử nghiệm sau khi chạy. Ảnh và PDF trong `output/playwright/` được Git bỏ qua.
