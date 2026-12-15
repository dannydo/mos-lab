import type { MaiActiveContextState } from '../../context/MaiAgentContext';

export interface MaiSlashSkill {
  command: string;
  label: string;
  description: string;
  promptTemplate: (ctx: MaiActiveContextState) => string;
}

export const MAI_SLASH_SKILLS: MaiSlashSkill[] = [
  {
    command: '/audit-campaign',
    label: 'Kiểm tra chiến dịch & Launch Readiness',
    description: 'Rà soát điều kiện LIVE, launch blockers, tasks và tài liệu còn thiếu',
    promptTemplate: (ctx) =>
      ctx.activeCampaignName
        ? `/audit-campaign Kiểm tra chiến dịch ${ctx.activeCampaignName} và liệt kê những nội dung còn thiếu để đạt Launch Readiness.`
        : '/audit-campaign Kiểm tra tình trạng Launch Readiness và các blocker hiện tại trên Marketing Hub.',
  },
  {
    command: '/budget-check',
    label: 'Kiểm tra ngân sách & Dự toán',
    description: 'Đối chiếu thực chi vs dự toán theo từng hạng mục',
    promptTemplate: (ctx) =>
      ctx.activeCampaignName
        ? `/budget-check Kiểm tra ngân sách dự toán vs thực chi của chiến dịch ${ctx.activeCampaignName}.`
        : '/budget-check Tổng hợp tình hình ngân sách thực chi vs dự toán trên Marketing Hub.',
  },
  {
    command: '/create-task',
    label: 'Giao task / Milestone mới',
    description: 'Tạo công việc hoặc Launch Blocker trực tiếp vào chiến dịch',
    promptTemplate: (ctx) =>
      ctx.activeCampaignName
        ? `/create-task Tạo task bổ sung cần hoàn thiện cho chiến dịch ${ctx.activeCampaignName}.`
        : '/create-task Đề xuất và tạo task ưu tiên cho chiến dịch đang theo dõi.',
  },
  {
    command: '/update-campaign',
    label: 'Cập nhật trạng thái chiến dịch',
    description: 'Chuyển giai đoạn Lifecycle hoặc cập nhật Health Status',
    promptTemplate: (ctx) =>
      ctx.activeCampaignName
        ? `/update-campaign Đánh giá và đề xuất cập nhật giai đoạn Lifecycle / Health cho chiến dịch ${ctx.activeCampaignName}.`
        : '/update-campaign Rà soát các chiến dịch cần cập nhật trạng thái Lifecycle / Health.',
  },
  {
    command: '/partner-brief',
    label: 'Tóm tắt Đối tác & Deliverables',
    description: 'Tổng hợp thông tin đối tác liên kết và lịch sử trao đổi',
    promptTemplate: (ctx) =>
      ctx.activeCampaignName
        ? `/partner-brief Tóm tắt thông tin đối tác và kênh triển khai của chiến dịch ${ctx.activeCampaignName}.`
        : '/partner-brief Tổng hợp trạng thái các đối tác đang hoạt động trên Marketing Hub.',
  },
  {
    command: '/hub-overview',
    label: 'Tổng quan KPI Marketing Hub',
    description: 'Báo cáo nhanh doanh thu thực đạt, target và các mốc sắp tới',
    promptTemplate: () => '/hub-overview Tóm tắt KPI tổng quan Marketing & Sales Hub, doanh thu và các milestone ưu tiên.',
  },
  {
    command: '/bk-report',
    label: 'Báo cáo toàn diện đội Booking',
    description: 'Phân tích Done, Doanh thu Net, AOV, tỷ lệ chuyển đổi và dự báo cuối kỳ',
    promptTemplate: (ctx) =>
      ctx.periodLabel
        ? `/bk-report Đánh giá và báo cáo toàn diện tình hình đặt lịch, Done và Doanh thu Net của đội Booking trong kỳ ${ctx.periodLabel}.`
        : '/bk-report Đánh giá và báo cáo tình hình đặt lịch của đội Booking nhé.',
  },
  {
    command: '/bk-coaching',
    label: 'Phân tích nhân sự & độ tập trung BK',
    description: 'Đánh giá Top 2 đóng góp, AOV nổi bật và các nhân sự cần hỗ trợ/coaching',
    promptTemplate: (ctx) =>
      ctx.periodLabel
        ? `/bk-coaching Phân tích chi tiết bảng xếp hạng nhân sự BK kỳ ${ctx.periodLabel}: độ tập trung Top 2, AOV và nhân sự cần hỗ trợ.`
        : '/bk-coaching Phân tích bảng xếp hạng nhân sự BK, độ tập trung và nhân sự cần hỗ trợ.',
  },
  {
    command: '/screen-summary',
    label: 'Tóm tắt dữ liệu màn hình hiện tại',
    description: 'Đọc các KPI, bảng số liệu và bộ lọc đang mở trên màn hình hiện tại',
    promptTemplate: (ctx) =>
      `/screen-summary Đọc và phân tích các số liệu chính đang hiển thị trên màn hình ${ctx.moduleLabel || 'hiện tại'}.`,
  },
];

export function getContextualMaiSkills(ctx: MaiActiveContextState): MaiSlashSkill[] {
  if (ctx.module === 'bk-report') {
    const bkCommands = new Set(['/bk-report', '/bk-coaching', '/screen-summary']);
    return [
      ...MAI_SLASH_SKILLS.filter((s) => bkCommands.has(s.command)),
      ...MAI_SLASH_SKILLS.filter((s) => !bkCommands.has(s.command)),
    ];
  }
  return MAI_SLASH_SKILLS;
}

export function buildContextStarterPrompts(ctx: MaiActiveContextState): Array<{ label: string; prompt: string }> {
  if (ctx.module === 'bk-report') {
    const periodSuffix = ctx.periodLabel ? ` (${ctx.periodLabel})` : '';
    return [
      {
        label: `Đánh giá & báo cáo đội Booking${periodSuffix}`,
        prompt: 'Đánh giá và báo cáo tình hình đặt lịch của đội Booking nhé.',
      },
      {
        label: 'Phân tích AOV, độ tập trung & coaching',
        prompt: `/bk-coaching Phân tích AOV, độ tập trung Top 2 và nhân sự cần hỗ trợ trong kỳ${periodSuffix}.`,
      },
      {
        label: 'So sánh kỳ trước & dự báo cuối tháng',
        prompt: `/bk-report So sánh Done, Doanh thu Net kỳ này với kỳ trước và dự báo chốt kỳ${periodSuffix}.`,
      },
    ];
  }
  if (ctx.module === 'post-hub') {
    return [
      {
        label: 'Tóm tắt hàng chờ duyệt & Banana Points',
        prompt: '/screen-summary Tổng hợp số bài chờ duyệt, phân bổ Facebook/TikTok và top đóng góp Post Hub.',
      },
      {
        label: 'Đánh giá tiến độ Chiến Thần Post Hub',
        prompt: 'Phân tích dữ liệu Chiến Thần Post Hub đang hiển thị và đề xuất việc cần duyệt ưu tiên.',
      },
    ];
  }
  if (ctx.activeCampaignName) {
    return [
      {
        label: `Kiểm tra ${ctx.activeCampaignName} & nội dung thiếu`,
        prompt: `Kiểm tra chiến dịch ${ctx.activeCampaignName} và bổ sung những nội dung còn thiếu.`,
      },
      {
        label: `Kiểm tra ngân sách ${ctx.activeCampaignName}`,
        prompt: `/budget-check Kiểm tra ngân sách của chiến dịch ${ctx.activeCampaignName}.`,
      },
      {
        label: `Đề xuất & giao task Launch Blocker`,
        prompt: `/create-task Đề xuất các task còn thiếu để ${ctx.activeCampaignName} đủ điều kiện LIVE.`,
      },
    ];
  }
  if (ctx.module === 'marketing-hub') {
    return [
      {
        label: 'Tổng hợp KPI & chiến dịch rủi ro',
        prompt: '/hub-overview Tóm tắt KPI Marketing Hub và các chiến dịch đang At Risk hoặc Blocked.',
      },
      {
        label: 'Kiểm tra ngân sách toàn Hub',
        prompt: '/budget-check Kiểm tra tình hình ngân sách dự toán và thực chi toàn Marketing Hub.',
      },
      {
        label: 'Rà soát điều kiện Launch Readiness',
        prompt: '/audit-campaign Chiến dịch nào đang thiếu điều kiện Launch Readiness?',
      },
    ];
  }
  return [
    {
      label: 'Tóm tắt công việc & ngữ cảnh hiện tại',
      prompt: `Tóm tắt ngữ cảnh màn hình ${ctx.moduleLabel || 'mOS'} và gợi ý việc cần ưu tiên.`,
    },
    {
      label: 'Kiểm tra Marketing Hub',
      prompt: '/hub-overview Tổng hợp nhanh tình hình chiến dịch trên Marketing & Sales Hub.',
    },
  ];
}
