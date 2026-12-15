# Office Fleet Management Hub (Mac AG Control Plane)

Quản lý tập trung toàn bộ máy nhân viên (**Zorin OS 18.2** & **macOS**) từ **1 chỗ duy nhất trên Mac AG**, tách biệt hoàn toàn với server code **Zorin AG (`100.82.131.51`)**.

## Kiến trúc tổng quan

- **Control Station (`Mac AG`)**: `./fleet` CLI + **Ansible** + **RustDesk** (`/Applications/RustDesk.app`) + SSH key riêng (`~/.ssh/id_ed25519_office_fleet`).
- **24/7 Monitoring Hub (`Zorin AG`)**: **Beszel Hub** chạy Docker tại `http://100.82.131.51:8090` (chỉ bind trên IP Tailscale, máy LAN nhân viên không thể truy cập).
- **Mạng & Cách ly (`Tailscale`)**: Máy nhân viên gắn tag `tag:office-staff` với ACL 1 chiều (`tailscale/acl-policy.hujson`):
  - `Mac AG` → SSH (`22`), RustDesk (`21118`) tới mọi máy nhân viên.
  - `Zorin AG` → Beszel Agent (`45876`) tới mọi máy nhân viên.
  - `tag:office-staff` → **Bị chặn hoàn toàn** không được kết nối ngược về `Mac AG`, `Zorin AG` (DB/Supabase/MinIO/SSH), hay sang máy nhân viên khác.
- **Tài khoản & Khoá máy nhân viên**:
  - `itadmin`: Tài khoản quản trị ẩn khỏi màn hình đăng nhập, SSH key-only, `sudo` không cần pass cho Ansible.
  - `nhanvien`: Tài khoản nhân viên chuẩn (không có `sudo`), chặn cài app qua Software Store / Flatpak / Snap, cài sẵn **Google Chrome** (mặc định) + **Vietnamese Unikey** (`ibus-unikey` cấu hình sẵn trên Zorin, `OpenKey` trên macOS).

---

## 2 bước kích hoạt một lần duy nhất (Quick Start)

1. **Cấu hình Tailscale ACL & tạo Auth Key**
   - Mở `https://login.tailscale.com/admin/acls`, dán nội dung file [`tailscale/acl-policy.hujson`](tailscale/acl-policy.hujson) và **Save**.
   - Mở `https://login.tailscale.com/admin/settings/keys` → **Generate auth key**:
     - Reusable: **ON**
     - Pre-approved: **ON**
     - Tags: **`tag:office-staff`**
   - Dán key vào `TS_AUTHKEY="..."` trong `config/secrets.env`.

2. **Lấy Beszel Hub Public Key**
   - Chạy `./fleet dashboard` (hoặc mở `http://100.82.131.51:8090`), tạo tài khoản admin lần đầu.
   - Bấm **Add System** → copy **Public Key** → dán vào `BESZEL_HUB_PUBLIC_KEY="..."` trong `config/secrets.env`.

---

## Cách 1: Cắm USB Zero-Touch 100% cho máy mới (Zorin OS 18.2)

1. Điền `TS_AUTHKEY` (và `OFFICE_WIFI_SSID` / `OFFICE_WIFI_PASSWORD` nếu máy dùng Wi-Fi) trong `config/secrets.env`.
2. Build bộ ISO tự động cài từ file ISO gốc:
   ```bash
   ./fleet build-iso
   ```
   File xuất ra tại `dist/Zorin-OS-18.2-Office-ZeroTouch.iso`.
3. Ghi ra USB bằng BalenaEtcher (hoặc `dd`).
4. Cắm USB vào máy văn phòng và boot từ USB → máy tự xoá đĩa, tự cài Zorin, tự tạo `itadmin` + `nhanvien`, tự join Tailscale (`tag:office-staff`), tự xoá `TS_AUTHKEY` khỏi đĩa.
5. Quay lại Mac AG chạy:
   ```bash
   ./fleet discover
   ./fleet provision
   ```

> **Cảnh báo:** Boot menu mặc định sau 5 giây sẽ tự động xoá trắng ổ cứng chính của máy được cắm USB để cài mới Zorin. Đừng cắm nhầm vào máy đang có dữ liệu quan trọng!

---

## Cách 2: Onboard máy ĐÃ cài sẵn Zorin hoặc Mac (trong 60 giây)

- Trên Mac AG chạy:
  ```bash
  ./fleet serve-bootstrap
  ```
- Trên máy Zorin nhân viên mới cài, mở Terminal và dán lệnh 1 dòng được in ra (dạng `curl -fsSL http://192.168.1.22:8099/join-zorin.sh | sudo bash`), hoặc copy `scripts/bootstrap-mac.sh` cho máy Mac mới.
- Sau đó trên Mac AG:
  ```bash
  ./fleet discover
  ./fleet provision
  ```

---

## Lệnh quản lý hằng ngày từ Mac AG

| Lệnh                             | Tác dụng                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `./fleet doctor`                 | Kiểm tra toàn bộ công cụ, SSH key, Tailscale, Beszel Hub                        |
| `./fleet discover`               | Quét Tailscale tìm máy `tag:office-staff` và cập nhật inventory Ansible         |
| `./fleet status`                 | Xem danh sách máy nhân viên, IP Tailscale, trạng thái online                    |
| `./fleet provision [host\|all]`  | Cài Chrome, gõ tiếng Việt, RustDesk, Beszel Agent, khoá quyền user & UFW        |
| `./fleet sync-staff [host\|all]` | Đồng bộ tài khoản nhân viên từ `config/staff.yml` (tạo mới, khoá khi nghỉ việc) |

### Thêm nhân viên mới (email + số điện thoại)

Trong `config/staff.yml` chỉ cần 2 trường, rồi chạy `./fleet sync-staff`:

```yaml
- email: 'lan@gmail.com'
  phone: '0901234567' # nhớ đặt trong ngoặc kép để giữ số 0 đầu
  state: present
  hosts: ['all']
```

- Màn hình đăng nhập hiển thị **email**, mật khẩu ban đầu là **số điện thoại**; lần đăng nhập đầu tiên hệ điều hành **bắt buộc đổi mật khẩu mới**.
- Các lần `sync-staff` sau **không ghi đè** mật khẩu nhân viên đã đổi. Quên mật khẩu: thêm `force_password_reset: true`.
- Chrome profile mang tên email được tạo sẵn; lần đăng nhập đầu Chrome tự mở trang đăng nhập Google với Gmail điền sẵn (nhân viên chỉ nhập mật khẩu Gmail 1 lần, các ngày sau Chrome giữ phiên đăng nhập).
- Nghỉ việc: `state: locked` (khoá + đá phiên) hoặc `state: absent` (xoá tài khoản, giữ lại `/home`).
  | `./fleet update [host\|all]` | Cập nhật bản vá OS & Google Chrome hàng loạt (chạy tay, không tắt máy) |
  | `./fleet weekly [host\|all] [--check]` | Bảo trì hàng tuần ngay bây giờ: cập nhật toàn bộ, rồi tắt máy nào KHÔNG có ai đăng nhập (`--check` = chạy thử, không cài/tắt gì) |
  | `./fleet weekly-report` | Xem báo cáo lần chạy hàng tuần gần nhất trên Zorin AG |
  | `./fleet install-scheduler` | Cài/làm mới job hàng tuần trên Zorin AG |

### Cài máy thứ hai (và các máy sau) - TỰ ĐỘNG

**Anh chỉ cần cắm USB, boot và chờ.** Zorin AG cứ 5 phút kiểm tra một lần; máy mới nào lên Tailscale (tên `office-zorin-xxxx`, tag `tag:office-staff`, chưa có file `/etc/office-fleet-provisioned`) sẽ được tự cài đặt đầy đủ và tạo tài khoản nhân viên.

1. Cắm **USB cũ** vào máy mới, boot từ USB, để máy tự cài (~10-15 phút, tự xoá ổ đĩa). **Rút USB ngay khi máy khởi động lại**, nếu không nó có thể tự cài lại từ USB.
2. Chờ thêm khoảng 5-10 phút. Xem kết quả: `./fleet onboard-report` (hoặc `./fleet status`).
3. Nhân viên đăng nhập bằng số điện thoại, hệ thống bắt đặt mật khẩu mới (từ 8 ký tự).

- Các nhân viên đánh dấu `hosts: ["__NEW__"]` trong `config/staff.yml` được gắn cho **máy mới đầu tiên** sau khi họ được thêm (mỗi người chỉ gắn một lần). Các tài khoản `hosts: ["all"]` cũng được tạo trên máy mới.
- **Sau khi sửa `staff.yml` hoặc `secrets.env`, chạy `./fleet install-scheduler`** để chép bản mới sang Zorin AG (Zorin AG giữ bản sao `secrets.env` chỉ gồm 7 khoá, KHÔNG có khoá Tailscale và mật khẩu Wi-Fi, chmod 600).
- **Giới hạn an toàn:** tối đa 3 máy tự cài mỗi ngày, mỗi máy thử tối đa 3 lần (quá thì báo trong `onboard-report` và cần chạy tay `./fleet onboard <tên máy>`). Công tắc tắt: `./fleet auto-onboard off` (bật lại: `on`, xem: `status`).
- **Rủi ro cần biết:** ai có chiếc USB (hoặc khoá Tailscale) thì cho máy lạ vào mạng và nhận được cài đặt tự động, kèm mật khẩu ban đầu của nhân viên. Giữ USB cẩn thận, và sau khi cài xong các máy thì **thu hồi khoá Tailscale** (Tailscale Settings → Keys) rồi tắt `auto-onboard`.
- Cài tay (khi cần): `./fleet onboard <tên máy> [--check]`.
- Cần dựng lại ISO (`./fleet build-iso`) chỉ khi đổi `TS_AUTHKEY`, mật khẩu, Wi-Fi hoặc khoá SSH, hoặc khi khoá Tailscale hết hạn (~15/03/2027).

### Cập nhật hàng tuần (chạy tự động trên Zorin AG)

- **Lịch:** Chủ nhật 22:00 (giờ Việt Nam), systemd user timer `office-fleet-weekly.timer` trên Zorin AG; `Persistent=true` nên nếu Zorin AG tắt đúng giờ đó thì chạy bù khi bật lại.
- **Nội dung:** `apt dist-upgrade` toàn bộ (OS, Chrome, Zorin, Tailscale) cho các máy đang **online** trên Tailscale. Máy tắt nguồn thì bị bỏ qua (không có Wake-on-LAN qua Wi-Fi) và được liệt kê trong báo cáo; chúng nhờ tự cập nhật bản vá bảo mật mỗi đêm trên chính máy đó.
- **Tắt máy:** sau khi cập nhật, hẹn tắt sau 2 phút; đến lúc đó kiểm tra lại, **chỉ tắt nếu không có ai đang đăng nhập** (màn hình khoá vẫn tính là đang dùng). Máy đang có người dùng thì để nguyên.
- **Báo cáo/log:** `./fleet weekly-report`; log đầy đủ ở `~/office-fleet/logs/` trên Zorin AG.
- **Khoá SSH:** Zorin AG dùng khoá riêng `zorin-ag-office-fleet` (khoá riêng không rời khỏi Zorin AG), thu hồi độc lập với khoá của Mac AG bằng cách xoá dòng đó khỏi `~itadmin/.ssh/authorized_keys`.
- **Tour chào mừng của Zorin:** đã tắt cho mọi tài khoản mới (gỡ file mẫu `/etc/skel/.config/autostart/zorin-gnome-tour-autostart.desktop`; `sync-staff` xoá bản đã sao chép ở tài khoản chưa đăng nhập; job hàng tuần giữ file mẫu không quay lại sau khi nâng cấp gói). Tài khoản đã đăng nhập trước khi tắt (ví dụ Bích Phượng, anh Danny) đã thấy tour một lần.
- **Chế độ chờ (standby):** máy tự vào chế độ chờ sau **15 phút không có thao tác** (cả khi đang đăng nhập lẫn ở màn hình đăng nhập), đặt bằng role `zorin_power` (`standby_idle_seconds: 900` trong `ansible/inventory/group_vars/all/main.yml`). Zorin AG đẩy lại cấu hình này mỗi lần chạy hàng tuần. Lưu ý: máy đang chờ thì mất kết nối Tailscale/RustDesk/SSH cho đến khi có người chạm bàn phím hoặc bấm nút nguồn, và cập nhật Chủ nhật 22:00 sẽ bỏ qua máy đang chờ.
- **macOS:** có nhánh `softwareupdate` + Homebrew nhưng CHƯA thử trên máy Mac thật và không tự tắt máy Mac.

### Về bảo mật mạng (đọc kỹ)

Tailscale tự thêm luật cho phép toàn bộ `tailscale0` đứng TRƯỚC UFW, nên các luật UFW theo IP trong role `zorin_lockdown` **không giới hạn** lưu lượng qua Tailscale (chỉ chặn truy cập từ mạng LAN). Quyền vào máy nhân viên qua Tailscale thực tế do **Tailscale ACL** (`tailscale/acl-policy.hujson`) và **khoá SSH** (`itadmin`, không mật khẩu) quyết định. Vì vậy Mac AG và Zorin AG đều SSH được vào mọi máy nhân viên, còn máy nhân viên không kết nối ngược được về Mac AG/Zorin AG (đã kiểm tra thực tế bằng ACL).
| `./fleet audit [host\|all]` | Kiểm kê CPU, RAM, ổ cứng, user đang đăng nhập, RustDesk ID |
| `./fleet rdp <host>` | Mở RustDesk trên Mac nối thẳng tới máy nhân viên qua Tailscale |
| `./fleet lock <host>` | Khoá màn hình máy nhân viên từ xa ngay lập tức |
| `./fleet passwd <host>` | Đổi mật khẩu tài khoản nhân viên từ xa |
| `./fleet dashboard` | Mở bảng giám sát Beszel Hub (`http://100.82.131.51:8090`) |
