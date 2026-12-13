# Hướng dẫn cấu hình Google Cloud & Real-time Push cho mOS Chat — Google Drive App

Tài liệu này hướng dẫn từng bước thiết lập **Google Cloud Project riêng** cho plugin **Google Drive [App]** trong **mOS Chat**, đảm bảo:

- **Mỗi nhân sự tự gắn** 1 hoặc nhiều tài khoản Google của riêng mình (`@wingslashes.com` & `@gmail.com`).
- **Khóa chặt 1-1**: một email Google tại một thời điểm chỉ gắn vào duy nhất 1 tài khoản mOS.
- **Cô lập hoàn toàn** với OAuth Client của tính năng Đăng nhập mOS bằng Google (Google Sign-In) thông qua `GOOGLE_DRIVE_CLIENT_ID` / `GOOGLE_DRIVE_CLIENT_SECRET`.
- **Real-time Push (~1–3 giây)** trên Production qua Gmail Pub/Sub + Drive Webhook, kèm Polling tự động làm dự phòng (và chạy Polling ở local dev).

---

## Bước 1: Tạo Google Cloud Project riêng & bật API

1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) → **Create Project** (ví dụ đặt tên: `mos-chat-drive-app`).
2. Chọn project vừa tạo, vào **APIs & Services → Library** và bật đủ **3 API** sau:
   - **Google Drive API**
   - **Gmail API**
   - **Cloud Pub/Sub API**

---

## Bước 2: Cấu hình OAuth Consent Screen (External — Testing)

Vì hệ thống cần hỗ trợ cả `@wingslashes.com` và `@gmail.com`:

1. Vào **Google Auth platform (hoặc APIs & Services → OAuth consent screen)**:
   - **App name**: `mOS Chat — Google Drive`
   - **User support email** & **Developer contact**: email Admin của Wings Lashes (ví dụ `admin@wingslashes.com` hoặc email quản trị).
   - **Audience / User Type**: chọn **External**, giữ trạng thái **Testing** (không Publish lên Production để tránh yêu cầu Google CASA Tier 2 audit).
2. Vào mục **Data Access / Scopes → Add or Remove Scopes**, thêm đủ **5 scopes** khớp với `GOOGLE_DRIVE_APP_SCOPES`:
   - `openid`
   - `email`
   - `profile`
   - `https://www.googleapis.com/auth/drive`
   - `https://www.googleapis.com/auth/gmail.readonly`
3. Vào mục **Audience → Test users → Add users**:
   - Thêm danh sách các email (`@wingslashes.com` và `@gmail.com`) sẽ sử dụng tính năng (Google cho phép tối đa **100 Test Users** ở chế độ Testing).
   - **Lưu ý vận hành**:
     - Nếu nhân sự đăng nhập bằng email chưa có trong danh sách Test Users, hệ thống sẽ báo lỗi `access_denied` và nhắc liên hệ Admin thêm email vào Test Users.
     - Ở chế độ External Testing, Google thu hồi refresh token sau mỗi **7 ngày** — khi đó banner trong mOS Chat sẽ hiện nút **Kết nối lại 1 chạm**.

---

## Bước 3: Tạo OAuth 2.0 Client ID (Web Application)

1. Vào **Clients (hoặc Credentials) → Create Client → Application type: Web application**.
2. Đặt tên (ví dụ `mOS Chat Google Drive Web`).
3. Tại **Authorized redirect URIs**, thêm đủ các callback URL theo từng môi trường:
   - **Mac local dev**: `http://localhost:4001/api/chat/apps/google-drive/oauth/callback`
   - **Win local dev**: `http://localhost:4101/api/chat/apps/google-drive/oauth/callback`
   - **Production**: `https://api.lab.masteros.app/api/chat/apps/google-drive/oauth/callback`
4. Lưu và copy **Client ID** và **Client Secret** để điền vào `GOOGLE_DRIVE_CLIENT_ID` và `GOOGLE_DRIVE_CLIENT_SECRET`.

---

## Bước 4: Cấu hình Real-time Push trên Production (1–3 giây)

### 4.1. Gmail Pub/Sub Push (báo nhanh email chia sẻ, xin quyền, @mention)

1. Sinh 1 secret ngẫu nhiên trên máy (lưu lại dùng cho `GOOGLE_PUBSUB_VERIFY_TOKEN` và Encryption Key):
   ```bash
   openssl rand -hex 32   # Dùng cho GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY
   openssl rand -hex 24   # Dùng cho GOOGLE_PUBSUB_VERIFY_TOKEN
   ```
2. Vào **Pub/Sub → Topics → Create Topic**:
   - **Topic ID**: `mos-chat-gmail-watch`
   - Ghi lại **Topic Name** đầy đủ dạng: `projects/<GCP_PROJECT_ID>/topics/mos-chat-gmail-watch` → đây là giá trị cho `GOOGLE_GMAIL_PUBSUB_TOPIC`.
3. Vào tab **Permissions** của Topic `mos-chat-gmail-watch` → **Add Principal**:
   - **New principals**: `gmail-api-push@system.gserviceaccount.com`
   - **Role**: `Pub/Sub Publisher` (`roles/pubsub.publisher`) → **Save**.
4. Tạo **Subscription** gắn vào Topic vừa tạo:
   - **Subscription ID**: `mos-chat-gmail-watch-push`
   - **Delivery type**: **Push**
   - **Endpoint URL**:
     ```text
     https://api.lab.masteros.app/api/chat/apps/google-drive/webhooks/gmail?token=<GOOGLE_PUBSUB_VERIFY_TOKEN>
     ```
   - Giữ **Enable authentication** tắt (vì endpoint xác thực bằng query `token` qua `timingSafeEqual`).

### 4.2. Google Drive Webhook (`changes.watch` — bắt cả file share không gửi email)

1. Truy cập [Google Search Console](https://search.google.com/search-console) bằng tài khoản Google đang quản trị Google Cloud Project trên:
   - Xác minh quyền sở hữu domain `api.lab.masteros.app` (hoặc domain gốc `masteros.app` qua bản ghi DNS TXT).
2. Vào **Google Cloud Console → APIs & Services → Domain verification → Add domain**:
   - Thêm `api.lab.masteros.app` (sau khi đã verify ở Search Console, Google sẽ chấp nhận ngay).
3. Đặt `GOOGLE_DRIVE_WEBHOOK_BASE_URL=https://api.lab.masteros.app` trên server Production. Backend sẽ tự đăng ký webhook tới:
   ```text
   https://api.lab.masteros.app/api/chat/apps/google-drive/webhooks/drive
   ```

> **Lưu ý trên Nginx / Reverse Proxy**: Đảm bảo header `X-Forwarded-Proto` và `X-Forwarded-Host` được forward vào Fastify API để OAuth callback tự nhận diện đúng `https://api.lab.masteros.app` nếu không set cứng `GOOGLE_DRIVE_APP_REDIRECT_URI`.

---

## Bước 5: Mẫu biến môi trường `.env` (`apps/api/.env`)

### 5.1. Mac Local Dev (`:4000` Web / `:4001` API)

Ở local dev, **không cần** bật `GOOGLE_DRIVE_WEBHOOK_BASE_URL` và `GOOGLE_GMAIL_PUBSUB_TOPIC` vì Google không thể push vào `localhost`; hệ thống sẽ tự chạy chế độ **Polling tự động theo cursor** (60 giây khi đang mở mOS Chat).

```env
GOOGLE_DRIVE_CLIENT_ID=<client-id-tu-gcp>
GOOGLE_DRIVE_CLIENT_SECRET=<client-secret-tu-gcp>
GOOGLE_DRIVE_APP_REDIRECT_URI=http://localhost:4001/api/chat/apps/google-drive/oauth/callback
GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY=<ket-qua-openssl-rand-hex-32>
```

### 5.2. Production (`api.lab.masteros.app`)

```env
GOOGLE_DRIVE_CLIENT_ID=<client-id-tu-gcp>
GOOGLE_DRIVE_CLIENT_SECRET=<client-secret-tu-gcp>
GOOGLE_DRIVE_APP_REDIRECT_URI=https://api.lab.masteros.app/api/chat/apps/google-drive/oauth/callback
GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY=<ket-qua-openssl-rand-hex-32>
GOOGLE_DRIVE_WEBHOOK_BASE_URL=https://api.lab.masteros.app
GOOGLE_GMAIL_PUBSUB_TOPIC=projects/<GCP_PROJECT_ID>/topics/mos-chat-gmail-watch
GOOGLE_PUBSUB_VERIFY_TOKEN=<ket-qua-openssl-rand-hex-24>
```

Sau khi cập nhật `.env` trên server, restart / reload Fastify API (`pm2 reload`) để biến môi trường có hiệu lực.

---

## Bước 6: Checklist kiểm thử End-to-End

1. **Quyền mặc định (Zero-Trust)**:
   - Đăng nhập bằng tài khoản **Admin / Super Admin**, vào **mOS Chat → Apps → Google Drive**.
   - Kiểm tra nút **+ Kết nối Google Drive** sáng lên và không còn dòng cảnh báo thiếu `.env`.
2. **Kết nối đa tài khoản cá nhân**:
   - Bấm **+ Kết nối Google Drive**, đăng nhập 1 tài khoản `@wingslashes.com` và sau đó bấm **Tài khoản → Thêm tài khoản** để gắn thêm 1 tài khoản `@gmail.com`.
   - Kiểm tra cả 2 tài khoản hiện trạng thái **Đang hoạt động** và có badge **`Push Active`** trong modal Quản lý tài khoản (trên Production).
3. **Khóa chặt 1-1 theo email Google**:
   - Thử dùng một tài khoản mOS khác (Admin 2) kết nối đúng email Google vừa gắn ở bước 2 → xác nhận server từ chối với HTTP `409` và thông báo email đã thuộc về tài khoản mOS khác.
4. **Kiểm tra Real-time Push & Action trên card**:
   - Từ một tài khoản Google khác, xin quyền truy cập (`ACCESS_REQUEST`), chia sẻ file (`FILE_SHARED`), hoặc `@mention` trong bình luận Google Docs/Sheets (`COMMENT_MENTION`).
   - Xác nhận tin nhắn đổ về **Google Drive [App]** trong vài giây, bấm thử **Share / Decline** và **Trả lời comment** hoạt động trơn tru.
5. **Mở rộng cho nhân sự khác (khi sẵn sàng)**:
   - Thêm email của nhân sự đó vào **Test Users** trên Google Cloud Console (đối với tài khoản `@gmail.com` / luồng External Testing).
   - Trong cài đặt quyền mOS Chat, Admin tích bật nhóm hoặc nhân sự cụ thể vào `googleDriveAppAllowedGroupKeys` / `googleDriveAppAllowedStaffIds`.

---

## Bước 7: Chế độ Hybrid (Google Workspace Internal cho `@wingslashes.com`)

Để nhân sự `@wingslashes.com` mới vào **100% tự động kết nối** (không cần add Test Users, không màn hình cảnh báo _"Google hasn't verified this app"_, không hết hạn token sau 7 ngày) trong khi vẫn giữ nút phụ **Gmail cá nhân** cho `@gmail.com`:

1. Đăng nhập [Google Cloud Console](https://console.cloud.google.com/) bằng tài khoản **Admin Google Workspace** (`danny.do@wingslashes.com`), tạo 1 Google Cloud Project thuộc tổ chức `wingslashes.com` (ví dụ `wings-mos-drive-internal`).
2. Bật 3 APIs: `Google Drive API`, `Gmail API`, `Cloud Pub/Sub API`.
3. Vào **Google Auth Platform → Audience / Branding**:
   - Chọn **Internal** (chỉ khả dụng khi login bằng tài khoản trong Google Workspace organization `wingslashes.com`).
   - Thêm 5 scopes (`openid`, `email`, `profile`, `drive`, `gmail.readonly`).
4. Tạo **Web OAuth 2.0 Client** với đủ 3 Redirect URIs (`:4001`, `:4101`, `https://api.lab.masteros.app/api/chat/apps/google-drive/oauth/callback`).
5. Tạo Pub/Sub topic `mos-chat-gmail-watch` (cấp quyền `roles/pubsub.publisher` cho `gmail-api-push@system.gserviceaccount.com`) và Push Subscription trỏ vào `https://api.lab.masteros.app/api/chat/apps/google-drive/webhooks/gmail?token=<GOOGLE_PUBSUB_VERIFY_TOKEN>` (dùng chung `GOOGLE_PUBSUB_VERIFY_TOKEN`).
6. Điền thêm vào `apps/api/.env` (Local & Production):
   ```env
   GOOGLE_DRIVE_WORKSPACE_CLIENT_ID=<workspace-internal-client-id>
   GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET=<workspace-internal-client-secret>
   GOOGLE_DRIVE_WORKSPACE_DOMAIN=wingslashes.com
   GOOGLE_DRIVE_WORKSPACE_GMAIL_PUBSUB_TOPIC=projects/<workspace-gcp-project-id>/topics/mos-chat-gmail-watch
   ```
7. Khi cả cặp `WORKSPACE` và `PERSONAL` cùng được cấu hình, giao diện mOS Chat sẽ tự động hiển thị 2 nút: **Kết nối `@wingslashes.com`** (chính, Internal) và **Gmail cá nhân** (phụ, External Testing). Mỗi tài khoản lưu `oauth_client_mode` riêng trong DB nên làm mới token và đăng ký Gmail Watch hoàn toàn độc lập.
