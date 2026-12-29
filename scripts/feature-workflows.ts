import { removeVietnameseTones } from '../packages/shared/src/utils/search';

// A workflow narrows a screen to a specific user action. It never grants access.
const care = 'apps/web/app/dashboard/loca/ban-cham-soc';
const customers = 'apps/api/src/modules/customers';
const cvIncome = 'apps/web/app/dashboard/cv/components/cv-thu-nhap-tab';
const paystub = 'apps/api/src/modules/kpi/routes/cv-paystub-routes';

const iosWeb = 'apps/web/app/ios-app';
const iosScreens = iosWeb + '/components/screens';
const iosApi = 'apps/api/src/modules/ios';
const chat = 'apps/web/components/mos-chat';

export const workflows = [
  {
    key: 'ios-add-tip',
    features: ['ios-app'],
    aliases: ['thêm tip', 'thêm tips', 'nhập tiền tip', 'add tip'],
    route: '/ios-app',
    action: 'Sau thanh toán → thêm tip · kiểm tra số tiền, QR và trạng thái khi mở lại.',
    sources: [
      iosScreens + '/post-checkout/PostCheckoutComboFormSections.tsx',
      iosScreens + '/post-checkout/usePostCheckoutComboSheetState.ts',
      iosScreens + '/post-checkout/PostCheckoutComboSheet.tsx',
      iosScreens + '/post-checkout/PostCheckoutQrModalCluster.tsx',
      iosScreens + '/checkout/CheckoutVietQrModal.tsx',
    ],
    tests: [iosScreens + '/__tests__/PostCheckoutComboFlow.test.tsx'],
  },
  {
    key: 'ios-cvl-queue',
    features: ['ios-app'],
    aliases: ['tua CVL', 'vị trí tua của CVL', 'CVL out khách', 'CVL xuống cuối tua', 'CVL queue'],
    route: '/ios-app',
    action: 'CVL kết thúc lượt khách · đối chiếu thứ tự tua trước và sau khi đồng bộ trạng thái.',
    sources: [
      iosApi + '/services/ios-progress-sync.helper.ts',
      iosApi + '/services/ios-legacy-step-sync.service.ts',
      iosApi + '/services/ios-legacy-bridge.service.ts',
    ],
    tests: [iosApi + '/__tests__/ios-cvl-queue.test.ts'],
  },
  {
    key: 'ios-transfer-memo',
    features: ['ios-app'],
    aliases: ['cú pháp chuyển khoản', 'nội dung chuyển khoản', 'nội dung VietQR', 'VietQR transfer memo'],
    route: '/ios-app',
    action: 'Thanh toán VietQR · đối chiếu nội dung chuyển khoản trong mã QR và lịch sử.',
    sources: [iosWeb + '/state/iosBillingMath.ts', iosScreens + '/post-checkout/PostCheckoutHistorySection.tsx'],
    tests: [
      iosScreens + '/__tests__/SeparateTipQrAndPreCheckout.test.tsx',
      iosWeb + '/state/__tests__/useIosBillingCheckout.test.ts',
    ],
  },
  {
    key: 'chat-workspace',
    features: ['chat'],
    aliases: ['Google Workspace reader', 'đọc Google Workspace', 'mở Google Workspace', 'Google Workspace trên mobile'],
    route: '/dashboard/chat',
    action: 'Chat → mở tài liệu Google Workspace · kiểm tra vùng đọc và tiêu đề trên mobile.',
    sources: [chat + '/components/MosChatGoogleWorkspaceDrawer.tsx'],
    tests: [chat + '/__tests__/MosChatGoogleWorkspace.test.tsx'],
  },
  {
    key: 'loca-care',
    features: ['loca'],
    aliases: ['bàn chăm sóc', 'bàn chăm sóc loca', 'báo cáo chăm sóc loca'],
    route: '/dashboard/loca/ban-cham-soc',
    action: 'Admin mở Bàn chăm sóc, chọn khách và xem báo cáo · customers.getLocaCareReport',
    sources: [
      care + '/LocaCareWorkspace.tsx',
      'apps/web/lib/api/customers.api.ts',
      customers + '/routes/loca-care-report.routes.ts',
      customers + '/services/loca-care-report.service.ts',
      customers + '/services/loca-care-ledger.ts',
      'packages/shared/src/types/loca-care-report.ts',
      care + '/use-loca-care-queue.ts',
      care + '/LocaCareReportView.tsx',
    ],
    tests: [customers + '/routes/loca-care-report.routes.test.ts', customers + '/services/loca-care-ledger.test.ts'],
  },
  {
    key: 'save-call',
    features: ['calls', 'bk', 'omicall', 'customers'],
    aliases: ['lưu cuộc gọi', 'lưu lại cuộc gọi', 'lưu lịch sử cuộc gọi', 'ghi nhận cuộc gọi', 'lưu kết quả cuộc gọi'],
    route: '/dashboard/calls',
    action: 'Lưu từ hộp thoại cuộc gọi hoặc OmiCall · calls.create → saveCallOnce · kiểm tra gửi lại cùng requestId',
    sources: [
      'apps/web/components/call-log-modal/useCallLogModal.ts',
      'apps/web/components/omicall-widget/useWrapupForm.ts',
      'apps/web/lib/api/customers.api.ts',
      'apps/web/lib/api/save-call.ts',
      'apps/api/src/modules/calls/routes.ts',
      'apps/api/src/modules/calls/save-call.ts',
      'packages/shared/src/types/call.ts',
    ],
    tests: ['apps/web/lib/api/save-call.test.ts', 'apps/api/src/modules/calls/save-call.test.ts'],
  },
  {
    key: 'cv-paystub',
    features: ['cv'],
    aliases: [
      'phiếu lương cv',
      'tính lương cv',
      'bảng lương cv',
      'lương chuyên viên',
      'cv tính lương',
      'cv phiếu lương',
    ],
    route: '/dashboard/cv',
    action: 'CV → Thu nhập · kpi.getCvPaystub · đối chiếu khoảng ngày, chi nhánh và quy tắc kỳ lương',
    sources: [
      cvIncome + '/useCvPaystubData.ts',
      'apps/web/lib/api/kpi.api.ts',
      paystub + '/cv-paystub-main.routes.ts',
      paystub + '/cv-paystub.indexer.ts',
      paystub + '/cv-paystub.calculator.ts',
      'packages/shared/src/business-rules/mos-bible/rewards-and-payroll.ts',
      paystub + '/cv-paystub.queries.ts',
      paystub + '/cv-paystub.helpers.ts',
      'packages/shared/src/types/cv.ts',
    ],
    tests: [paystub + '/cv-paystub.calculator.test.ts'],
  },
];

export function normalizeWords(value: string) {
  return removeVietnameseTones(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function matchWorkflows(text: string, feature?: string) {
  const words = ' ' + normalizeWords(text) + ' ';
  return workflows.filter((flow) => {
    if (feature && !flow.features.includes(feature)) return false;
    if (
      feature === 'ios-app' &&
      flow.key === 'ios-cvl-queue' &&
      words.includes(' cvl ') &&
      / (cuoi tua|tua cuoi|thu tu tua) /.test(words)
    )
      return true;
    if (feature === 'chat' && flow.key === 'chat-workspace' && words.includes(' google workspace ')) return true;
    if (feature === 'cv' && flow.key === 'cv-paystub' && / (phieu luong|tinh luong|bang luong) /.test(words))
      return true;
    return [flow.key, ...flow.aliases].some((alias) => words.includes(' ' + normalizeWords(alias) + ' '));
  });
}
