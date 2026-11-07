# Hộp thư góp ý dành cho học sinh

Web nhận góp ý **ẩn danh** của học sinh, dùng **AI** để tự động phân loại (nhóm nội dung, cảm xúc, mức độ ưu tiên, tóm tắt) và có **trang giáo viên** để xem, lọc, xử lý.

| Trang | Đường dẫn | Mô tả |
| --- | --- | --- |
| Học sinh | `/` | Gửi góp ý ẩn danh |
| Giáo viên | `/giao-vien` | Đăng nhập bằng mật khẩu, xem thống kê, lọc, đổi trạng thái, phân loại lại, xuất CSV |

## Các nhóm nội dung phân loại

1. **Nhóm 1:** Điều kiện cơ sở vật chất của nhà trường
2. **Nhóm 2:** Văn hóa ứng xử, mối quan hệ với thầy cô, bạn bè
3. **Nhóm 3:** Sức khỏe tâm thần, tâm lý học đường
4. **Nhóm 4:** Các vấn đề liên quan đến thể chất, sức khỏe
5. **Nhóm 5:** Phương pháp dạy học
6. **Nhóm 6:** Các hoạt động giáo dục của nhà trường (phong trào, kỹ năng, CLB, ngoại khóa,…)
7. **Nhóm 7:** Phong trào thi đua
8. **Nhóm 8:** Công tác Đoàn thanh niên
9. **Nhóm 9:** Công tác xã hội, tình nguyện,…, HS cần sự hỗ trợ về đời sống, điều kiện tài chính,…
10. **Nhóm 10:** Quản trị nhà trường, thủ tục hành chính
11. **Nhóm 11:** Các nội dung khác
- Kèm lọc **Spam / không phù hợp**, **Cảm xúc** (Tích cực / Trung lập / Tiêu cực) và **Mức ưu tiên** (Thấp / Trung bình / Cao / Khẩn cấp).

## Chạy thử trên máy

```bash
npm install
cp .env.example .env.local   # rồi điền GEMINI_API_KEY và TEACHER_PASSWORD
npm run dev
```

Mở http://localhost:3000. Khi chạy dev mà chưa đặt `TEACHER_PASSWORD` thì mật khẩu mặc định là `giaovien123`.

## Deploy lên Vercel

1. Kết nối database **Neon (Postgres)** trong Vercel Dashboard → Storage (tự tạo `DATABASE_URL`). Bảng dữ liệu sẽ tự được tạo ở lần chạy đầu.
2. Thêm biến môi trường: `GEMINI_API_KEY`, `TEACHER_PASSWORD`, `AUTH_SECRET`.
