# Đăng ký / đăng nhập bằng email và mật khẩu

Ngoài Google, ứng dụng cho phép tạo tài khoản bằng email + mật khẩu, có **Quên mật khẩu**.

## Bật trong Firebase (bắt buộc, làm một lần)
1. Firebase Console → **Authentication** → tab **Sign-in method**.
2. Bấm **Email/Password**, gạt **Enable** (không cần bật "Email link"), rồi **Save**.
3. (Tùy chọn) Tab **Templates** → chọn ngôn ngữ **Tiếng Việt** cho thư xác minh và thư đặt lại mật khẩu.

## Cách người dùng dùng
- **Đăng ký:** nhập họ tên, email, mật khẩu (≥ 8 ký tự, có chữ và số) → hệ thống gửi thư xác minh → bấm liên kết trong thư → quay lại bấm **Tôi đã xác minh, tiếp tục**.
- **Đăng nhập:** email + mật khẩu.
- **Quên mật khẩu:** bấm "Quên mật khẩu?", nhập email, bấm liên kết trong thư để đặt mật khẩu mới.
- Thư có thể nằm trong mục **Thư rác (Spam)**.

## Vì sao bắt buộc xác minh email
Firestore rules và máy chủ chỉ chấp nhận tài khoản đã xác minh email. Việc này ngăn người lạ đăng ký bằng email của người khác.

## Cho người khác truy cập
- Ai có link ứng dụng đều tạo được tài khoản; không cần thêm họ vào danh sách nào.
- Nếu ứng dụng chạy ở một tên miền riêng (không phải localhost), thêm tên miền đó vào Firebase → Authentication → Settings → **Authorized domains**.
- Nếu đăng nhập Google chỉ cho vài email: Google Cloud Console → **APIs & Services → OAuth consent screen** (hoặc *Google Auth Platform → Audience*) → nếu trạng thái là **Testing**, bấm **Publish app** để mở cho mọi người.
