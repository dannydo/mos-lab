export interface CsTipGroupMetrics {
  totalCustomerTip: number;
  csTipBonus: number;
  totalVisits: number;
  tippedVisits: number;
  tipRatePercent: number;
  avgTipPerVisit: number;
  avgTipPerTippedVisit: number;
  sharePercent: number;
}

export interface CsTipSummary {
  csBonusRatePercent: number; // 3%
  total: CsTipGroupMetrics;
  loca: CsTipGroupMetrics;
  single: CsTipGroupMetrics;
}

export interface CsTipStoreBreakdown {
  storeKey: string;
  storeName: string;
  totalVisits: number;
  totalTippedVisits: number;
  totalCustomerTip: number;
  totalCsTipBonus: number;
  locaCustomerTip: number;
  locaCsTipBonus: number;
  singleCustomerTip: number;
  singleCsTipBonus: number;
  locaVisits: number;
  singleVisits: number;
}

export interface CsTipRecord {
  orderId: number;
  checkinTime: string;
  customerName: string;
  customerPhone?: string | null;
  store: string;
  isLoCa: boolean;
  customerType: 'LoCa' | 'Khách Lẻ';
  technicianName?: string | null;
  ccName?: string | null;
  totalCustomerTip: number;
  csTipBonus: number;
  hasTip: boolean;
  isSmallChange?: boolean;
}

export interface CsTipResponse {
  summary: CsTipSummary;
  storeBreakdown: CsTipStoreBreakdown[];
  records: CsTipRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CsTipQueryParams {
  dateFrom?: string;
  dateTo?: string;
  storeId?: string;
  customerType?: 'ALL' | 'LOCA' | 'SINGLE';
  tipFilter?: 'ALL' | 'TIPPED' | 'SMALL_CHANGE' | 'NO_TIP';
  search?: string;
  page?: number;
  limit?: number;
}

export interface CsStaffTipRecord {
  orderId: number;
  checkinTime: string;
  clientName: string;
  clientAvatar?: string | null;
  store: string;
  staffId?: number;
  staffName: string;
  staffAvatar?: string | null;
  totalCustomerTip: number;
  csTipAmount: number;
  csTipPercentage: number;
  customerId?: number;
  isCombo?: boolean;
  bookingCategory?: 'SINGLE' | 'COMBO';
}

export interface CsStaffTipLeaderboardEntry {
  rank: number;
  staffId: number;
  displayName: string;
  avatar?: string | null;
  store: string;
  totalBookingsCount: number;
  tippedBookingsCount: number;
  totalCustomerTip: number;
  singleCustomerTip: number;
  comboCustomerTip: number;
  totalCsTipBonus: number;
}

export interface CsStaffTipSummary {
  totalBookingsCount: number;
  tippedBookingsCount: number;
  totalCustomerTip: number;
  totalSingleCustomerTip?: number;
  totalComboCustomerTip?: number;
  totalCsTipBonus: number;
}

export interface CsStaffTipLeaderboardResponse {
  leaderboard: CsStaffTipLeaderboardEntry[];
  summary: CsStaffTipSummary;
}

export interface CsStaffTipDetailsResponse {
  data: CsStaffTipRecord[];
  total: number;
  summary: CsStaffTipSummary;
}
