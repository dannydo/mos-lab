export type CbStoreScope = 'DE_THAM_ESTELLA' | 'DE_THAM' | 'ESTELLA' | 'ALL';

export type CbDrilldownCategory = 'COMBO' | 'PRODUCT' | 'GREEN_FUNNEL' | 'PACKAGE_USAGE' | 'DEBT_COLLECTION';

export type CbDailyViewMode = 'TO_TODAY' | 'RECENT_7' | 'ALL_MONTH';

export interface CbLiveTelemetryWidgetProps {
  autoRefreshIntervalSec?: number;
  embedded?: boolean;
  externalMonth?: string;
  showCardWrapper?: boolean;
}

export interface CbCumulativeChartPoint {
  x: number;
  y: number;
  val: number;
  day: string;
}

export interface CbCumulativeChartData {
  actualPath: string;
  planPath: string;
  maxVal: number;
  guideValues: number[];
  todayX?: number | null;
  points: CbCumulativeChartPoint[];
}

export interface CbDailyTotals {
  combo: number;
  product: number;
  debt: number;
  total: number;
  greenVisits: number;
  packageUsageVisits: number;
}
