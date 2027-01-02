import type { CampaignVisitQuery } from '../types/campaign.js';

/** Use the same ordering for campaign pages and the locally selected rows. */
export function applyCampaignVisitQuery<T extends { daysSinceLastVisit?: number | null }>(
  rows: T[],
  query: CampaignVisitQuery
): T[] {
  const {
    daysSinceLastVisitMin: min,
    daysSinceLastVisitMax: max,
    neverVisited,
    daysSinceLastVisitOrder: order,
  } = query;
  if (neverVisited) return rows.filter((row) => row.daysSinceLastVisit == null);

  let matches = rows;
  if (min !== undefined || max !== undefined) {
    matches = rows.filter(
      ({ daysSinceLastVisit: days }) =>
        days != null && (min === undefined || days >= min) && (max === undefined || days <= max)
    );
  }
  if (!order) return matches;

  // Preserve the original campaign order on ties. Missing dates always come last.
  return [...matches].sort(({ daysSinceLastVisit: a }, { daysSinceLastVisit: b }) => {
    if (a == null) return b == null ? 0 : 1;
    if (b == null) return -1;
    return order === 'asc' ? a - b : b - a;
  });
}
