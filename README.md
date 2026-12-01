# Kho Bia

Công cụ quản lý nhập – xuất – tồn bia bằng tiếng Việt. **Mở `index.html` bằng Chrome, Edge hoặc Firefox để sử dụng ngay.** Không cần cài đặt, tài khoản, backend, database hay kết nối Internet.

## Website trực tuyến

Địa chỉ GitHub Pages: **https://lekhanhdat.github.io/Beer/**

Workflow [Deploy Kho Bia to GitHub Pages](https://github.com/lekhanhdat/Beer/actions/workflows/deploy-pages.yml) tự chạy khi push vào `main`, hoặc có thể chạy bằng **Run workflow** trong tab Actions. Workflow kiểm tra tính toán tồn kho trước khi triển khai, rồi chỉ phát hành `index.html`. Không cần cấu hình secret hay bước build ứng dụng.

Thiết lập GitHub Pages dùng **Settings → Pages → Build and deployment → Source: GitHub Actions**. Cấu hình nằm trong `.github/workflows/deploy-pages.yml`, theo [hướng dẫn GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

**Khi chuyển từ file trên máy sang website:** xuất JSON ở bản cũ, mở website rồi khôi phục JSON. LocalStorage của file cục bộ và website là hai vùng riêng biệt; dữ liệu không tự chuyển sang. Website công khai nhưng dữ liệu kho vẫn lưu riêng trên từng trình duyệt, không được gửi lên GitHub.

## Sử dụng nhanh

1. Vào **Danh mục bia → Thêm loại bia**. Nhập tên, chọn **Lon (thùng)** hoặc **Chai (két)**, nhập **số lon/chai mỗi thùng/két** (mặc định 24, có thể là 28), số thùng/két có sẵn và ngày bắt đầu theo dõi. Danh mục, bảng tồn và danh sách chọn bia tự sắp xếp theo ABC (tiếng Việt). Nếu muốn bổ sung phiếu cũ, chọn ngày bắt đầu không muộn hơn phiếu cũ nhất.
2. Ở **Tổng quan**, chọn **Nhập kho** hoặc **Xuất kho**, nhập ngày, **tên người thực hiện**, loại bia, số lượng và đơn vị **Thùng/Lon** hoặc **Két/Chai** tự hiện theo loại bia. Ví dụ khách uống 2 chai: chọn Xuất kho, số lượng 2, đơn vị Chai. Dùng **Thêm loại bia** để nhập nhiều dòng, rồi bấm **Lưu phiếu**.
3. Chọn **Xem tồn ngày** để xem tồn cuối một ngày cụ thể. Hai ô **Nhập/Xuất trong tháng** tính lũy kế từ ngày 1 của tháng đến hết ngày đã chọn, không tính tồn đầu kỳ. Bấm **Hôm nay** để quay lại ngày hiện tại.
4. Vào **Lịch sử nhập xuất** để lọc theo khoảng ngày, loại bia hoặc hình thức. Muốn lọc một ngày, đặt Từ ngày và Đến ngày giống nhau. Sửa hoặc xóa một dòng sẽ tác động đến **toàn bộ phiếu** có dòng đó.
5. Quản lý bấm **Xem & xác nhận**, chọn Từ ngày/Đến hết ngày, xem các phiếu và nhập tên người chịu trách nhiệm. Có thể chọn một ngày hoặc gộp hai, nhiều ngày còn thiếu. Bấm **Xác nhận đã xem** để lưu mốc.
6. Cuối ngày vào **Sao lưu dữ liệu → Tải bản sao JSON**. Bản sao gồm cả tên nhân viên, đơn vị lon/thùng và lịch sử xác nhận. Để chuyển máy hoặc khôi phục, chọn file JSON và kiểm tra tóm tắt trước khi xác nhận thay thế dữ liệu.
7. Xuất báo cáo: tại **Tổng quan**, chọn **Xem tồn ngày → Xuất tồn kho PDF → In / Lưu PDF**, rồi chọn **Lưu dưới dạng PDF** trong cửa sổ in. Bảng A4 gồm tên bia, quy cách (ví dụ 28 chai/két), số tồn cuối ngày đang chọn và tổng tồn; có cả bia ngừng dùng và bia hết hàng. Báo cáo nhiều trang lặp lại tiêu đề bảng.

## Quy tắc tính tồn

- Mỗi loại bia có quy cách riêng: **lon/thùng** hoặc **chai/két**, cùng số lon/chai trong một thùng/két là số nguyên dương. Mặc định 24; có thể khai báo 28 hoặc số khác. Tồn đầu kỳ khai báo bằng thùng/két nguyên và có thể bằng 0.
- Tính toán nội bộ bằng số lon/chai nguyên của từng loại. Ví dụ **1 két 28 chai xuất 2 chai còn 26 chai**; 2 két xuất 2 chai còn **1 két 26 chai**. Tương tự với thùng 28 lon; không dùng hệ số 24 để chia lại loại 28. Lịch sử giữ đơn vị đã nhập trên từng dòng.
- Kho có nhiều quy cách: phần tổng tồn, tổng phiếu và nhập/xuất tháng cộng riêng số lon và số chai, không gộp về thùng 24. Nếu các loại cùng quy cách, tổng hiển thị theo đúng thùng/két và số lẻ của quy cách đó.
- Có thể sửa quy cách trước khi phát sinh giao dịch. Khi đã có phiếu cho loại bia, quy cách được khóa để giữ số lượng lịch sử; muốn dùng quy cách khác, thêm loại bia mới. Tên và tồn đầu kỳ vẫn sửa được theo quy tắc kiểm tra tồn.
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
- Mốc này xác nhận các phiếu đã xem, không phải biên bản kiểm kê tồn thực tế và không khóa chỉnh sửa. Đây là tên nhập bằng văn bản, không có tài khoản hay phân quyền. Quản lý xem trên cùng trình duyệt hoặc nhận bản sao JSON mới nhất để xem ở thiết bị khác.

## Lưu trữ và sao lưu

- Dữ liệu lưu bằng LocalStorage, trên **trình duyệt và địa chỉ đang mở**. Tải lại trang hoặc đóng trình duyệt thông thường vẫn giữ dữ liệu đã lưu.
- Giữ file ở đường dẫn cố định, dùng cùng một trình duyệt. Nếu đổi đường dẫn, đổi trình duyệt, đổi địa chỉ web hoặc chuyển máy, hãy xuất JSON trước rồi nhập lại ở nơi mới. Dữ liệu không tự đồng bộ.
- Tránh chế độ ẩn danh. Xóa dữ liệu trình duyệt có thể xóa sổ kho. **Nên sao lưu JSON hằng ngày.**
- Khôi phục JSON thay thế toàn bộ kho, không gộp dữ liệu. Chỉ file đúng phiên bản và có lịch sử không âm tồn mới được chấp nhận. Giới hạn file nhập 20 MB; giới hạn thực tế lưu trữ phụ thuộc trình duyệt.
- Dữ liệu và JSON phiên bản 1/2 cũ vẫn đọc được, mặc định **24 lon/thùng**, giữ số tồn, giờ phiếu và mốc xác nhận. Phiên bản 1 hiểu số lượng là thùng, tên người thực hiện để trống và chưa có mốc xác nhận. Ứng dụng giữ nguyên khóa LocalStorage, chuyển sang phiên bản 3 khi lưu thành công; không nhân quy đổi lần thứ hai khi tải lại. JSON mới dùng phiên bản 3 để lưu cả lon/chai và quy cách. Nên tải bản sao trước khi cập nhật và tải lại các tab cũ trước khi tiếp tục nhập liệu; bản ứng dụng cũ không đọc được JSON v3.
- CSV có UTF-8 BOM, giữ tiếng Việt và mở được bằng Excel. Nút **Xuất CSV** trong Lịch sử xuất các dòng theo bộ lọc; nút trong Sao lưu xuất toàn bộ lịch sử. Nếu Excel không tự tách cột, dùng **Data → From Text/CSV**, chọn UTF-8 và dấu phẩy. CSV không dùng để khôi phục kho.
- Nếu ghi thất bại do hết bộ nhớ/quyền truy cập, ứng dụng báo lỗi và giữ nội dung chưa lưu. Nếu dữ liệu gốc bị lỗi, ứng dụng khóa ghi, cho tải nguyên bản và khôi phục từ JSON hợp lệ.
- Các tab cùng địa chỉ nhận cập nhật qua sự kiện storage; phiếu đang nhập được giữ lại. Nên dùng một tab để thao tác. Công cụ này dành cho một người trên thiết bị, không phải hệ thống cộng tác nhiều người.

## Mã nguồn và kiểm tra

Toàn bộ ứng dụng nằm trong **`index.html`**, gồm CSS, logic tính kho và giao diện. Không dùng thư viện/CDN/font ngoài. Hai khối JavaScript tách logic tính toán và thao tác giao diện để dễ kiểm tra.

Chạy kiểm thử logic (chỉ dành cho phát triển, cần Node.js 18+):

```powershell
node --test tests/inventory.test.cjs
```

Kiểm thử trình duyệt dùng Playwright CLI và Python làm máy chủ xem trước tạm thời:

```powershell
# Cửa sổ 1, tại thư mục dự án
python -m http.server 8765 --bind 127.0.0.1

# Cửa sổ 2
New-Item -ItemType Directory -Force output/playwright
npx --yes --package @playwright/cli playwright-cli -s=beer open http://127.0.0.1:8765 --headed
npx --yes --package @playwright/cli playwright-cli -s=beer run-code --filename tests/browser-qa.js
npx --yes --package @playwright/cli playwright-cli -s=beer run-code --filename tests/browser-edge-qa.js
npx --yes --package @playwright/cli playwright-cli -s=beer run-code --filename tests/browser-features-qa.js
npx --yes --package @playwright/cli playwright-cli -s=beer close
```

**Các bài kiểm thử trình duyệt xóa dữ liệu tại `http://127.0.0.1:8765`. Chỉ chạy ở địa chỉ kiểm thử riêng, không dùng địa chỉ đang quản lý kho thật.** Ảnh màn hình và file kiểm thử được bỏ qua trong Git. Không cần chạy các lệnh trên để sử dụng ứng dụng.

Các mốc triển khai được commit và push lên nhánh `main` của [lekhanhdat/Beer](https://github.com/lekhanhdat/Beer).

Kiểm tra bổ sung cho ABC, giờ phiếu và PDF: chạy server kiểm thử riêng bằng `python -m http.server 18765 --bind 127.0.0.1`, mở origin đó trong Playwright CLI, rồi chạy `run-code --filename tests/browser-report-qa.js`. Kịch bản giữ và khôi phục khóa dữ liệu ban đầu; tạo PDF mẫu một trang, nhiều trang và ảnh kiểm tra tại `output/playwright/`. Bản cập nhật quy cách đã đạt **34 kiểm thử logic, 22 kiểm tra Chromium cho báo cáo/giờ phiếu và 40 kiểm tra Chromium cho lon/chai**; PDF 85 loại bia có đủ mỗi dòng một lần, tiêu đề bảng lặp đúng qua 6 trang và tổng tồn chính xác.

Kiểm tra quy cách lon/chai: cùng server kiểm thử riêng cổng 18765, chạy `run-code --filename tests/browser-packing-qa.js`. Kịch bản giữ và khôi phục dữ liệu/mốc sao lưu ban đầu, kiểm tra 24/28 lon/chai, xuất lẻ, sửa/xóa phiếu, JSON/CSV, xác nhận và PDF; tạo file mẫu tại `output/playwright/packing-stock.pdf`.

Kết quả kiểm tra bản cập nhật: **23 kiểm thử logic và 84 kiểm tra trên Chromium đều đạt**. Đã kiểm tra bố cục 1440px, 390px, 320px; lưu sau tải lại; phiếu nhiều loại; tồn quá khứ/tương lai; sửa/xóa; CSV/JSON; lỗi bộ nhớ; dữ liệu hỏng; cập nhật giữa các tab; chuyển dữ liệu cũ; xuất lon; lũy kế tháng và xác nhận nhiều ngày. Giao diện tiếng Việt đã được kiểm tra bằng ảnh màn hình. Chưa kiểm thử trên thiết bị iOS/Android thật hoặc các trình duyệt khác.
