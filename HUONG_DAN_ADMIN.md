# Hướng dẫn bật trang Quản trị (host)

Trang **Quản trị** cho chủ hệ thống: xem tất cả tài khoản, thống kê lượt truy cập, khóa/mở khóa người dùng, xuất danh sách CSV.

## Bước 1. Cập nhật Firestore Rules (bắt buộc)

1. Firebase Console → **Firestore Database** → tab **Rules**.
2. Bấm vào ô soạn thảo, nhấn **Ctrl+A**, **Delete**.
3. Mở file `firestore.rules` trong dự án, **Ctrl+A**, **Ctrl+C**, dán vào ô Rules.
4. Bấm **Publish**. Nếu có lỗi đỏ về cú pháp, chụp ảnh gửi lại để được sửa.

## Bước 2. Khai báo tài khoản của bạn là quản trị viên

Quyền quản trị lưu trong Firestore và **không thể tự cấp từ ứng dụng**, nên không ai tự nâng quyền được.

1. Lấy **UID** của bạn: Firebase Console → **Authentication** → tab **Users** → cột **User UID** (sao chép mã dài ở dòng email của bạn).
2. Vào **Firestore Database** → tab **Data** → bấm **Start collection** (hoặc **+ Start collection**).
3. **Collection ID**: gõ đúng `admins` → Next.
4. **Document ID**: dán **UID** vừa sao chép (không dùng "Auto-ID").
5. Thêm một trường: **Field** = `email`, **Type** = `string`, **Value** = email của bạn → **Save**.

Muốn thêm quản trị viên khác: tạo thêm một document trong `admins` với UID của người đó. Muốn gỡ quyền: xóa document tương ứng.

## Bước 3. Dùng

1. Khởi động lại server nếu đang chạy (Ctrl+C rồi `npm run dev`).
2. Đăng nhập, mục **Quản trị** (biểu tượng khiên) sẽ xuất hiện ở thanh bên.

## Cách hoạt động

- **Lượt truy cập**: mỗi lần mở ứng dụng trong một tab mới (mỗi tài khoản, mỗi ngày, mỗi tab một lần). Tải lại trang không tính thêm.
- **Tài khoản trong danh sách**: xuất hiện sau lần đăng nhập đầu tiên kể từ khi bật tính năng này.
- **Khóa tài khoản**:
  - Khi người đó đăng nhập, họ bị đăng xuất ngay và thấy thông báo kèm lý do bạn nhập.
  - Dữ liệu trong Firestore bị chặn đọc/ghi (do rules).
  - Gia sư AI bị chặn (máy chủ kiểm tra, kết quả được nhớ khoảng 30 giây).
  - Người đang dùng sẵn sẽ bị chặn ở thao tác kế tiếp.
  - Bạn không thể khóa chính mình hoặc quản trị viên khác.
- **Giới hạn**: khóa chỉ chặn việc dùng ứng dụng, không xóa tài khoản Google/Firebase. Muốn xóa hẳn, vào Firebase Console → Authentication → Users.
- **Chi phí**: rules giờ đọc thêm 1-2 tài liệu nhỏ cho mỗi thao tác dữ liệu để kiểm tra khóa. Với lượng người dùng của một lớp học, nằm trong hạn mức miễn phí.

## Nếu gặp lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| Không thấy mục **Quản trị** | Document `admins/<UID>` chưa tạo hoặc sai UID. Đăng xuất rồi đăng nhập lại sau khi tạo |
| Trang Quản trị báo "không có quyền" | Chưa Publish rules mới (Bước 1) |
| Danh sách tài khoản trống | Chưa ai đăng nhập sau khi cập nhật, hoặc chưa Publish rules |
| Bấm Khóa báo "không thể khóa" | Đang khóa chính mình hoặc một quản trị viên khác |
