import type { MosBibleCommandment } from '../../types/mos-bible.js';

export const MOS_BIBLE_FM_AND_MANAGEMENT_COMMANDMENTS: readonly MosBibleCommandment[] = [
  {
    id: 'FM-001',
    book: 'REWARDS',
    status: 'ACTIVE',
    version: '2.5.0',
    effectiveFrom: '2026-12-01',
    title: 'Cơ Chế Floor Manager (FM 1–2–3) · Mô Hình Tăng Trưởng Kép 8★, Quỹ Shop & Weekly Quest',
    summary:
      'Floor Manager vận hành theo Mô Hình Tăng Trưởng Kép 8 Trụ Cột Sao (24★, tối đa 5.05M) xóa bỏ vực thẳm 12→13 CV: tỷ lệ % DT mỗi FM tăng mượt theo độ lấp giường (1.00%→1.40%/FM) × hiệu suất REV/CV ÷ 48M (0.70×→1.15×), cổng kép tách 2 FM (≥13 CV chính thức & ≥650M), miễn mẫu số 45 ngày (1.5 tháng) cho CV mới, Thưởng Nóng Đẻ Quân (+500K/+1M/+2M/+3M), Trụ #8 Tiệc Tháng (70/80/90% + check-in MXH) và Weekly Quest co giãn theo quy mô shop.',
    rationale:
      'Đảm bảo khi nhận thêm CV mới hoặc mở rộng lên 13–18 CV, thu nhập FM và P&L shop luôn đồng thời tăng trưởng; tạo động lực phát triển CVL, CVLL, FM #2 và giữ văn hóa gắn kết qua Quỹ Shop & Weekly Quest.',
    routeScopes: [
      '/dashboard/career-path',
      '/dashboard/fm-simulator',
      '/dashboard/pnl-simulator',
      '/dashboard/funds',
      '/dashboard/cv',
    ],
    commandments: [
      '3 Bậc Lương Cứng FM 1–2–3 & Công Ngày + Active Claim: FM 1 nhận 8.000.000đ, FM 2 nhận 9.000.000đ (≥ 14/24★ liên tiếp 3 tháng, FAL ≤ 1.0%, HI Tua ≥ 80%, 0 tháng mất ≥ 2 khiên), FM 3 nhận 10.000.000đ (≥ 18/24★ liên tiếp 3 tháng, FAL ≤ 0.5%, HI Tua ≥ 90%, kèm ≥ 1 CVLL hoặc FM 1) trên chuẩn 26 công/tháng. Rớt chuẩn 2 tháng liên tiếp lùi 1 bậc; vi phạm trung thực rút quyền FM ngay. Tưới hộ đồng đội nghỉ thưởng +400.000đ/ca.',
      'Quỹ % DT Tăng Trưởng Kép & Cổng Kép Tách 2 FM (Xóa Vực Thẳm 12→13 CV): Tỷ lệ % DT của mỗi FM tính mượt theo độ lấp giường từ 50%→100% (1.00% → 1.40% × DT) nhân hệ số hiệu suất clamp(REV/CV ÷ 48M, 0.70×, 1.15×) (sàn 0.70× tại ≤33.6M · chuẩn 1.00× tại 48M · trần 1.15× tại ≥55.2M), cộng cổng giường tối thiểu ≥50% (ĐT ≥ 9 CV · EP ≥ 6 CV). Chỉ kích hoạt tách 2 FM khi đạt đồng thời ≥ 13 CV chính thức VÀ doanh thu ≥ 650M/tháng — mỗi FM nhận phần tỷ lệ riêng theo độ lấp giường nên thu nhập FM và P&L shop luôn cùng tăng từ 9 đến 18 CV.',
      'Miễn Mẫu Số 45 Ngày (Tối Đa 2 Kỳ Lương) Cho CV Mới & Thưởng Nóng Đẻ Quân (+500K / +1M / +2M / +3M): CV mới có thâm niên ≤ 45 ngày tính tới cuối kỳ lương (tối đa 2 kỳ lương, tuyệt đối không tràn kỳ thứ 3) được cộng 100% doanh thu vào tử số Quỹ DT nhưng miễn tính vào mẫu số REV/CV và miễn tăng mốc Maps/Undermink. Thưởng nóng 1 lần cho FM khi: CV mới qua thử việc 60 ngày (≥30M) = +500.000đ · CV thăng hạng CVL = +1.000.000đ · CVL thăng hạng CVLL (không giới hạn số lượng) = +2.000.000đ · Đào tạo CVLL lên FM #2 = +3.000.000đ.',
      'Trụ 1 · Google Maps (Chỉ tính 5★ · 4★ = 0đ · 1–3★ = Mây Đen · Trần ≤ 1 Mây Đen/Tháng): 1★ = 2% (2 rv/CV chính thức, +400.000đ); 2★ = 3% (3 rv/CV, +800.000đ); 3★ = 4% (4 rv/CV & 0 Mây Đen, +1.200.000đ). Hỗ trợ Mây Đen Hóa Cầu Vồng (khách tự sửa lên 5★ xóa khỏi bộ đếm Mây Đen).',
      'Trụ 2 & 3 · Kho Vật Tư + CSVC/Giường 3 Sạch/Son/Mi nối: Kho 1★ (hao hụt ≤ 3%) = +150.000đ · 2★ (≤ 2%) = +300.000đ · 3★ (≤ 1% & 0 đứt hàng) = +450.000đ. Phòng 5 Giác Quan & Phong thái (đồng phục, mi nối, son, tóc gọn) đều 1★ = +150.000đ · 2★ = +300.000đ · 3★ = +450.000đ.',
      'Trụ 4 · Tua, Giờ Công, FAL & Tư Vấn: FAL (Fix · Adjust · Log) 1★ (≤ 1.5%) = +350.000đ · 2★ (≤ 1.0%) = +700.000đ · 3★ (≤ 0.5%) = +1.000.000đ; Đội ngũ Tự Lái trần 60% & CEO/HR ≥ 3 buổi/tuần = +200.000đ / +400.000đ / +600.000đ; Tua/HI & 6 Ca TV = +150.000đ / +300.000đ / +450.000đ.',
      'Trụ #8 · Gắn Kết & Tiệc Tháng (70/80/90% + Ảnh Check-in MXH · +150K / +300K / +450K): Mỗi tháng FM bắt buộc tổ chức cho thành viên trong shop đi ăn tối thiểu 1 lần, chi trực tiếp từ Quỹ Shop và xác nhận bằng ảnh check-in đăng mạng xã hội. Đạt ≥ 70% quân số = 1★ (+150.000đ) · ≥ 80% = 2★ (+300.000đ) · ≥ 90% = 3★ (+450.000đ). Không tổ chức tiệc nào trong tháng hoặc thiếu ảnh check-in MXH = 0★ Trụ #8 và mất 1 Khiên Tuần (-25% Quỹ Sao). Đi ăn nhưng < 70% tham gia chỉ 0★ (không mất thêm Khiên).',
      'Quỹ Shop Cộng Dồn & Weekly Quest Co Giãn Theo Quy Mô (HR & CEO Chỉnh): Quỹ Shop tại Quỹ Hoạt Động Nội Bộ (/dashboard/funds) được nạp từ Fun Fund (80.000đ/ca tư vấn FM) cộng 100% tiền thưởng Weekly Quest hoàn thành trong tháng và tự động cộng dồn số dư (rollover). Bộ 3 Quest mặc định (mặc định 400.000đ/quest): (1) ≥ 85% CV đi làm trong tuần nối ≥ 2 bộ Undermink; (2) 100% nhân viên tặng chuối (0 ca đi trễ); (3) Trần FAL ≤ 1F·1A·1L (nới ≤ 2F·1A·1L khi shop ≥ 13 CV hoạt động) — HR & CEO được phép thêm/sửa/bật/tắt quest bất kỳ lúc nào.',
      'Bậc Thang Phạt Mây Đen, 4 Khiên Tuần & Đặc Quyền Nghỉ Lễ Tự Lái: Xử lý dứt điểm ≤ 24h = 0đ phạt; trễ 24–48h trừ -200.000đ/lần vào Quỹ Sao; mỗi Khiên Tuần mất trừ -25% Quỹ Sao (tối đa 4 Khiên/tháng), tuyệt đối không trừ lương cứng. Đạt ≥ 2★ Tự lái & họp CEO/HR ≥ 3 buổi/tuần mở khóa Tự Lái Lễ Tết hưởng trọn gói tháng.',
    ],
    tags: [
      'fm',
      'floor-manager',
      'nong-trai-san',
      'google-maps',
      'fal',
      'sao',
      'may-den',
      'cau-vong',
      'nghi-le',
      'tuoi-ho',
      'active-claim',
    ],
    sources: [
      {
        label: 'FM Floor Farm Defaults',
        reference: 'packages/shared/src/types/career-progression/career-defaults.ts',
      },
      {
        label: 'Live Bible Hydrator (FM-001)',
        reference: 'packages/shared/src/business-rules/mos-bible/hydrate-career-commandments.ts',
      },
      {
        label: 'Admin FM Live Config UI',
        reference: 'apps/web/app/dashboard/career-path/components/career-config-drawer/CareerStage3FmConfigTab.tsx',
      },
    ],
  },
  {
    id: 'ACA-001',
    book: 'SERVICE',
    status: 'ACTIVE',
    version: '1.0.0',
    effectiveFrom: '2026-12-10',
    title: 'Phòng Tập Luyện Mô Phỏng ACA Liên Thông 3 Màn Hình (Lead Manager · Thu Học Phí · Học Viên)',
    summary:
      'Đội Academy và Giáo viên được tập luyện trọn vòng đời từ Lead → Chấm Tố Chất → In phiếu & Thu cọc → Bàn giao Giáo viên → Nhận lớp → Hoàn thành buổi/mẫu & Công nợ → Tốt nghiệp trên Sandbox riêng từng nhân sự (ACA_SIM_WS:<staffId>) phủ lên dữ liệu thật, tuyệt đối không ghi xuống bảng vận hành thật hay phát broadcast Workshop.',
    rationale:
      'Giúp Sales Academy và Giáo viên thực hành liền mạch quy trình tư vấn, đóng cọc, bàn giao và kiểm tra điều kiện tốt nghiệp như thật với đầy đủ Hồ sơ mẫu, Đóng vai 2 chiều và Bảng so sánh Phương án PA #1, PA #2 mà không làm sai lệch doanh thu hay danh sách học viên thật.',
    routeScopes: [
      '/dashboard/academy-leads',
      '/dashboard/academy-leads/lead-manager',
      '/dashboard/academy-leads/payments',
    ],
    commandments: [
      '1. Cách ly tuyệt đối Sandbox ACA theo từng nhân sự (ACA_SIM_WS:<staffId>): Mọi thay đổi Lead, hoạt động, follow-up, phiên Tố Chất, phiếu thu cọc/học phí, bàn giao và tiến độ học viên chỉ lưu trong crm_config dưới prefix ACA_SIM_WS:; tuyệt đối không ghi xuống crm_academy_lead, crm_academy_talent_assessment, crm_academy_talent_payment, crm_academy_student* và không phát WebSocket Workshop.',
      '2. Liên thông 3 màn hình & Đóng vai (Role-Play): Bật Mô phỏng tại Lead Manager, Quản lý cọc & thu học phí hoặc Học viên Academy giữ nguyên phiên Sandbox xuyên suốt khi chuyển trang. Sales/Quản lý/Admin có thể chuyển góc nhìn Đóng vai Sales ↔ Giáo viên trong phạm vi dữ liệu cho phép; Giáo viên thuần bị khóa ở góc nhìn Giáo viên và chỉ thấy lớp của mình cùng Hồ sơ mẫu/nháp tự tạo.',
      '3. Bộ 3 Hồ sơ mẫu kinh điển & Tạo Lead nháp (id >= 900.000.000): Hỗ trợ nạp 1 chạm 3 case chuẩn (Việt kiều gấp ngày bay, Combo đóng cọc còn nợ học phí, Case Giáo viên phản hồi bổ sung) để tập luyện ngay mà không cần chờ Lead thật.',
      '4. Lần thử đầu tiên (PA #1) đi đủ quy trình chuẩn SOP; từ PA #2 trở đi mở khóa "⚡ Tua nhanh" sang Chờ bàn giao hoặc Đủ điều kiện tốt nghiệp để luyện tối ưu phương án Combo, học bổng Tố Chất và so sánh học phí/công nợ/thưởng Giáo viên.',
      '5. Cổng Tốt Nghiệp Cứng trong Mô Phỏng: Tại Simulation Mode, học viên/khóa học chỉ được chuyển sang GRADUATED khi Giáo viên đã nhận lớp, hoàn thành 100% số buổi & số mẫu thực hành và công nợ học phí = 0đ (Live Mode giữ nhắc nhở mềm). Hoàn tất tốt nghiệp tự động lưu bản chụp PA #n.',
      '6. Hoàn tác đa chặng & Giám sát chấm bài (Admin / Manager / Team Leader): Hỗ trợ quay lại Tố Chất & Báo giá, quay lại Chờ Giáo viên nhận lớp, Reset hồ sơ về gốc hoặc Dọn trắng Sandbox. Quản lý được xem chỉ-đọc Sandbox của thành viên/Giáo viên (403 mọi sửa đổi dữ liệu) và ghi Nhận xét chấm bài vào từng PA.',
    ],
    tags: [
      'academy',
      'aca',
      'simulation',
      'mô phỏng',
      'lead-manager',
      'students',
      'payments',
      'role-play',
      'graduation',
      'sandbox',
    ],
    sources: [
      {
        label: 'Hợp đồng & Cổng Tốt nghiệp Mô phỏng ACA',
        reference: 'packages/shared/src/types/academy-simulation.ts',
      },
      {
        label: 'Kho lưu trữ Sandbox ACA',
        reference: 'apps/api/src/modules/academy-sales/simulation/aca-sim-store.service.ts',
      },
      {
        label: 'Thanh Mô phỏng & Context ACA',
        reference: 'apps/web/app/dashboard/academy-leads/simulation/AcademySimulationContext.tsx',
      },
    ],
  },
  {
    id: 'ACA-002',
    book: 'SERVICE',
    status: 'ACTIVE',
    version: '1.0.0',
    effectiveFrom: '2026-12-10',
    title: 'Đăng Ký Khóa Học & Thu Học Phí Trực Tiếp Từ Lead Manager & Khóa Sổ Quỹ Một Nguồn',
    summary:
      'Cho phép mở Drawer 1 màn hình Đăng ký khóa & Thu học phí trực tiếp từ Lead Manager hoặc Hồ sơ Lead (bỏ qua bước chấm Tố Chất), lưu chung sổ Quản lý cọc & thu học phí, khóa sửa tay revenueVnd, giới hạn quyền xác nhận thu tiền và giảm giá đặc biệt cho Admin/Super Admin.',
    rationale:
      'Nhiều học viên chuyển khoản cọc hoặc đăng ký khóa học trực tiếp mà không qua bài test Tố Chất 5 phút; luồng mới loại bỏ thao tác dư thừa và ngăn lệch sổ quỹ do gõ tay doanh thu trên hồ sơ Lead.',
    routeScopes: ['/dashboard/academy-leads/lead-manager', '/dashboard/academy-leads/payments'],
    commandments: [
      '1. Luồng Đăng Ký Trực Tiếp 1 Màn Hình (enrollmentKind: DIRECT): Chọn Khóa/Combo, Mẫu thực hành, Bộ đồ nghề, Giáo viên phụ trách và Cọc/Trọn gói trực tiếp từ Lead Manager, lưu chung vào CrmAcademyTalentAssessment & CrmAcademyTalentPayment để đối soát thống nhất trên Quản lý cọc & thu học phí và PaymentTrace.',
      '2. Phân Quyền Thu Tiền Tại Drawer: Chỉ Admin/Super Admin được bấm "Lập phiếu & Xác nhận Đã thu tiền" ngay 1 bước; Sales Academy chỉ được bấm "Lập phiếu & Hiện QR / Phiếu thu" đẩy sang Quản lý cọc & thu học phí chờ Admin đối soát.',
      '3. Tách Riêng Bước Bàn Giao Giáo Viên: Sau khi xác nhận thu cọc hoặc học phí đủ điều kiện, người dùng chủ động bấm nút "Bàn giao" trên Lead Manager để tạo hồ sơ Học viên và chọn lịch nhập học (không tự động tạo trùng ngầm).',
      '4. Biểu Giá Catalog, Kế Thừa Tố Chất & Giảm Giá Đặc Biệt (Admin-only): Mặc định 0% học bổng Tố Chất nếu chưa thi; tự phát hiện và cho phép kế thừa học bổng Tố Chất còn hạn nếu Lead đã thi; riêng Admin/Super Admin được nhập Giảm giá đặc biệt (% hoặc VNĐ kèm lý do bắt buộc) và bị gắn cờ SPECIAL_DISCOUNT trong PaymentTrace (403 nếu Sales gửi).',
      '5. Khóa Sổ Quỹ Một Nguồn (revenueVnd Read-Only): Cấm nhập tay/sửa trực tiếp revenueVnd qua API cập nhật Lead (403); mọi doanh thu trên Lead chỉ tự động cập nhật từ sổ phiếu thu học phí.',
      '6. Bảo Toàn Luật Khóa Bướm & Đồng Bộ Sandbox ACA-001: Khóa Bướm vẫn bắt buộc thi Tố Chất đạt Thiên Thần Bóng Tối (35+ sợi/5p, tối đa 5 lỗi). Toàn bộ luồng đăng ký & thu phí trực tiếp hoạt động đầy đủ trong cả Live Mode và ACA Simulation Mode (chặn Role-Play SALES/INSTRUCTOR).',
    ],
    tags: [
      'academy',
      'aca',
      'direct-enrollment',
      'lead-manager',
      'payments',
      'special-discount',
      'revenue-lock',
      'simulation',
    ],
    sources: [
      {
        label: 'Hợp đồng Báo giá & Giảm giá Đặc biệt Academy',
        reference: 'packages/shared/src/types/academy-talent-assessment/talent-assessment.types.ts',
      },
      {
        label: 'Drawer Đăng ký & Thu học phí trực tiếp',
        reference:
          'apps/web/app/dashboard/academy-leads/components/direct-enrollment/AcademyDirectEnrollmentDrawer.tsx',
      },
      {
        label: 'Khóa sửa tay revenueVnd trên Lead',
        reference: 'apps/api/src/modules/academy-sales/sales/academy-leads.service.ts',
      },
    ],
  },
  {
    id: 'CAL-001',
    book: 'GOVERNANCE',
    status: 'ACTIVE',
    version: '1.0.0',
    effectiveFrom: '2026-12-10',
    title: 'Phân Quyền mOS Calendar Cho Giáo Viên & Quản Lý · Quy Trình Thư Ký Giám Đốc',
    summary:
      'Mở quyền truy cập và tự tạo lịch hẹn trên mOS Calendar cho Giáo viên (teacher, ht) và nhóm Quản lý (manager, fm, cho, boss) với cơ chế bảo mật lịch chéo (Free/Busy ẩn tiêu đề), đồng thời vận hành quy trình Thư ký điều phối lịch hẹn (Đào Trần Vũ Vy quản lý lịch Danny Do) theo 2 chế độ Đặt chốt ngay / Đề xuất chờ duyệt đồng bộ 2 chiều qua DM mOS Chat.',
    rationale:
      'Giúp giảng viên Academy và cấp quản lý chủ động điều phối lịch họp/đào tạo mà không làm lộ chi tiết lịch nội bộ giữa các bộ phận, đồng thời hỗ trợ CEO/Giám đốc ủy quyền thư ký sắp lịch nhanh, minh bạch và giữ tuyệt đối riêng tư cho các lịch cá nhân.',
    routeScopes: ['/calendar', '/dashboard/calendar', '/chat'],
    commandments: [
      '1. Quyền Tạo & Xem Lịch Của Giáo Viên & Quản Lý: Các vai trò teacher, ht, manager, fm, cho, boss (cùng admin, super_admin và nhân sự đang giữ ủy quyền thư ký hiệu lực) được mở menu Lịch hẹn nội bộ và tạo sự kiện mới. Giáo viên và Quản lý thường chỉ xem được lịch do mình tạo, lịch có tên tham dự, hoặc lịch công khai gắn nhóm mOS Chat mình thuộc về; chỉ sửa/dời/hủy lịch do mình tạo hoặc làm Host.',
      '2. Bảo Mật Check Trùng Lịch Chéo (Free/Busy Privacy): Khi kiểm tra trùng lịch của đồng nghiệp, hệ thống trả về khung giờ bận và gợi ý giờ trống chính xác nhưng ẩn tiêu đề và ID sự kiện người xem không có quyền xem ("Bận (lịch riêng tư)" hoặc "Bận (đã có lịch khác)").',
      '3. Ủy Quyền Thư Ký Điều Hành (crm_calendar_delegations): Admin/Super Admin cấu hình cặp Sếp ↔ Thư ký ngay trên Calendar (mặc định gắn sẵn Đào Trần Vũ Vy quản lý lịch Danny Do). Khi bật chế độ quản lý lịch Sếp, Thư ký thấy lịch công việc, nhận thông báo khi có người mời Sếp, được phản hồi RSVP thay mặt hoặc chỉnh sửa lịch công việc.',
      '4. Bảo Mật Tuyệt Đối Lịch Riêng Tư Của Sếp: Mọi lịch đánh dấu Riêng tư (isPrivate = true) của Sếp nếu không bật quyền canViewPrivateDetails sẽ bị che hoàn toàn nội dung phía server thành "🔒 Bận (Lịch riêng tư)" và chặn 403 mọi thao tác xem chi tiết/sửa/hủy/RSVP từ Thư ký.',
      '5. Hai Chế Độ Lên Lịch & Đồng Bộ DM Duyệt 1 Chạm: Thư ký có thể Đặt chốt ngay (CONFIRMED, Sếp là Host mặc định đã ACCEPTED) hoặc Đề xuất chờ duyệt (PROPOSED / PENDING — chưa gửi lời mời ra ngoài, hiển thị thẻ nét đứt và gửi thẻ tương tác vào DM 1-1 Sếp ↔ Thư ký). Khi Sếp bấm Duyệt chốt, hệ thống chuyển CONFIRMED và phát lời mời/email .ics (kể cả Khách mời bên ngoài) ngay lập tức.',
    ],
    tags: ['calendar', 'rbac', 'teacher', 'manager', 'secretary', 'delegation', 'approval', 'free-busy'],
    sources: [
      {
        label: 'Calendar Auth & Delegation Types',
        reference: 'packages/shared/src/types/mos-calendar.ts',
      },
      {
        label: 'Calendar Permissions & Approval Services',
        reference: 'apps/api/src/modules/calendar/calendar-permissions.service.ts',
      },
      {
        label: 'Calendar Delegation UI & DM Sync',
        reference: 'apps/web/components/calendar/CalendarDelegationBar.tsx',
      },
    ],
  },
];
