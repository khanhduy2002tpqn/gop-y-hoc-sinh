# 🗣️ Hộp thư góp ý học sinh

Web nhận góp ý **ẩn danh** của học sinh, dùng **Google Gemini** để tự động phân loại (chủ đề, cảm xúc, mức độ ưu tiên, tóm tắt) và có **trang giáo viên** để xem, lọc, xử lý.

| Trang | Đường dẫn | Mô tả |
| --- | --- | --- |
| Học sinh | `/` | Gửi góp ý ẩn danh |
| Giáo viên | `/giao-vien` | Đăng nhập bằng mật khẩu, xem thống kê, lọc, đổi trạng thái, phân loại lại, xuất CSV |

## Chạy thử trên máy

```bash
npm install
cp .env.example .env.local   # rồi điền GEMINI_API_KEY và TEACHER_PASSWORD
npm run dev
```

Mở http://localhost:3000. Khi chạy dev mà chưa đặt `TEACHER_PASSWORD` thì mật khẩu mặc định là `giaovien123`.

- Không có `GEMINI_API_KEY` → dùng bộ phân loại theo từ khóa (kém chính xác hơn).
- Không có `DATABASE_URL` → dữ liệu lưu trong `.data/feedback.json`.

## Deploy lên Vercel

1. Đẩy code lên GitHub và import project vào Vercel (hoặc chạy `vercel`).
2. Thêm database: **Vercel Dashboard → Storage → Neon (Postgres)** và kết nối với project (tự tạo `DATABASE_URL`). Bảng dữ liệu sẽ tự được tạo ở lần chạy đầu.
3. Thêm biến môi trường: `GEMINI_API_KEY`, `TEACHER_PASSWORD`, `AUTH_SECRET` (chuỗi ngẫu nhiên dài).
4. Deploy lại.

## Phân loại AI

- **Chủ đề:** Học tập, Cơ sở vật chất, Ngoại khóa, Bạn bè & bắt nạt, Tâm lý & sức khỏe, Nội quy, Căng tin & dịch vụ, Khác, Spam.
- **Cảm xúc:** Tích cực / Trung lập / Tiêu cực.
- **Ưu tiên:** Thấp / Trung bình / Cao / **Khẩn cấp** (bạo lực, bắt nạt nghiêm trọng, tự làm hại bản thân… được tô đỏ nổi bật).

Prompt và danh mục chỉnh trong `src/lib/ai.ts` và `src/lib/types.ts`.
