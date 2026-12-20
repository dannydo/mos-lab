import { payrollApi } from './payroll.api';
import { systemApi } from './system.api';
import { bugReportsApi } from './bug-reports.api';
import { catalogApi } from './catalog.api';
import { customersApi } from './customers.api';
import { kpiApi } from './kpi.api';
import { campaignsApi } from './campaigns.api';
import { staffApi } from './staff.api';
import { telecomApi } from './telecom.api';
import { academyApi } from './academy.api';
import { academySocialApi } from './academy-social.api';
import { qaShopApi } from './qa-shop.api';
import { aiApi } from './ai.api';
import { pilotApi } from './pilot.api';
import { careerApi } from './career.api';
import { chatApi } from './chat.api';
import { cashFlowApi } from './cash-flow.api';
import { cashFloatApi } from './cash-float.api';
import { dailyReconciliationApi } from './daily-reconciliation.api';
import { notificationsApi } from './notifications.api';
import { telesaleCompetencyApi } from './telesale-competency.api';
import { bibleApi } from './bible.api';
import { fundsApi } from './funds.api';
import { financialGoalsApi } from './financial-goals.api';
import { iosApi } from './ios.api';
import { wingsGardenApi } from './wings-garden.api';
import { inventoryApi } from './inventory.api';
import { fmQuestsApi } from './fm-quests.api';
import { fmMapsApi } from './fm-maps.api';
import { dashboardShellApi } from './dashboard-shell.api';
import { bkReviewApi } from './bk-review.api';
import { calendarApi } from './calendar.api';
import { ccCampaignsApi } from './cc-campaigns.api';
import { marketingHubApi } from './marketing-hub.api';
import { cskh24hApi } from './cskh-24h.api';
import { customerCare24hApi } from './customer-care-24h.api';
import { companyAssetsApi } from './company-assets.api';
import { csStaffTipApi } from './cs-staff-tip.api';

export * from './base';
export * from './dashboard-shell.api';
export * from './ai.api';
export * from './pilot.api';
export * from './career.api';
export * from './chat.api';
export * from './cash-flow.api';
export * from './cash-float.api';
export * from './daily-reconciliation.api';
export * from './notifications.api';
export * from './telesale-competency.api';
export * from './bible.api';
export * from './funds.api';
export * from './financial-goals.api';
export * from './ios.api';
export * from './wings-garden.api';
export * from './inventory.api';
export * from './fm-quests.api';
export * from './fm-maps.api';
export * from './bk-review.api';
export * from './calendar.api';
export * from './cc-campaigns.api';
export * from './marketing-hub.api';
export * from './academy-social.api';
export * from './cskh-24h.api';
export * from './customer-care-24h.api';
export * from './company-assets.api';
export * from './cs-staff-tip.api';

export const apiClient = {
  ...payrollApi,
  ...systemApi,
  ...bugReportsApi,
  ...catalogApi,
  ...customersApi,
  ...kpiApi,
  ...campaignsApi,
  ...staffApi,
  ...telecomApi,
  ...academyApi,
  ...academySocialApi,
  ...qaShopApi,
  ...aiApi,
  ...pilotApi,
  ...careerApi,
  ...chatApi,
  ...cashFlowApi,
  ...cashFloatApi,
  ...dailyReconciliationApi,
  ...fundsApi,
  ...notificationsApi,
  ...telesaleCompetencyApi,
  ...bibleApi,
  ...financialGoalsApi,
  ...iosApi,
  ...wingsGardenApi,
  ...inventoryApi,
  ...fmQuestsApi,
  ...fmMapsApi,
  ...dashboardShellApi,
  ...bkReviewApi,
  ...calendarApi,
  ...ccCampaignsApi,
  ...marketingHubApi,
  ...cskh24hApi,
  ...customerCare24hApi,
  ...companyAssetsApi,
  cs: {
    ...telecomApi.cs,
    ...kpiApi.cs,
    ...csStaffTipApi,
  },
};

export default apiClient;
