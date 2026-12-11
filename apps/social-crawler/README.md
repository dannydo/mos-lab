# `@mos-lab/social-crawler` — Win AG 24/7 Crawler Worker

Worker độc lập chạy trên **Win AG (`100.125.211.109`)** để thu thập câu hỏi về nối mi từ 6 nền tảng (Facebook Groups, TikTok, Threads, YouTube, Website/Forum, Blogs) và đẩy về **mOS Lab API** qua HTTPS + Signed Token (`x-social-worker-token`).

## 1. Kiến trúc 2 lớp

- **Layer 1 (API / Search / RSS)**: YouTube Data API v3 + Web/Blog RSS & Forum Search.
- **Layer 2 (Playwright Persistent Profiles)**: Facebook Groups, TikTok & Threads chạy với tốc độ tự nhiên; **tự động tạm dừng ngay lập tức và gửi cảnh báo `CHECKPOINT_PAUSED` / `EXPIRED` về mOS** nếu phát hiện trang đăng nhập, checkpoint hoặc CAPTCHA (tuyệt đối không vượt/giải CAPTCHA tự động).

## 2. Cài đặt & Login lần đầu trên Win AG

```bash
# 1. Tạo file .env từ mẫu
cp apps/social-crawler/.env.example apps/social-crawler/.env

# 2. Build worker
pnpm --filter @mos-lab/shared build
pnpm --filter @mos-lab/social-crawler build

# 3. Đăng nhập thủ công 1 lần để lưu cookie cho profile Facebook, TikTok & Threads
pnpm --filter @mos-lab/social-crawler login-profile -- --profile=fb-main --url=https://www.facebook.com
pnpm --filter @mos-lab/social-crawler login-profile -- --profile=tiktok-main --url=https://www.tiktok.com
pnpm --filter @mos-lab/social-crawler login-profile -- --profile=threads-main --url=https://www.threads.com

# 4. Chạy 24/7 bằng PM2 trên Win AG
pm2 start apps/social-crawler/ecosystem.config.cjs
pm2 save
```
