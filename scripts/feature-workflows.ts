import { removeVietnameseTones } from '../packages/shared/src/utils/search';

// A workflow narrows a screen to a specific user action. It never grants access.
const care = 'apps/web/app/dashboard/loca/ban-cham-soc';
const customers = 'apps/api/src/modules/customers';
const cvIncome = 'apps/web/app/dashboard/cv/components/cv-thu-nhap-tab';
const paystub = 'apps/api/src/modules/kpi/routes/cv-paystub-routes';

export const workflows = [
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

function normalizeWords(value: string) {
  return removeVietnameseTones(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function matchWorkflows(text: string, feature?: string) {
  const words = ' ' + normalizeWords(text) + ' ';
  return workflows.filter((flow) => {
    if (feature === 'cv' && flow.key === 'cv-paystub' && / (phieu luong|tinh luong|bang luong) /.test(words))
      return true;
    return [flow.key, ...flow.aliases].some((alias) => words.includes(' ' + normalizeWords(alias) + ' '));
  });
}
