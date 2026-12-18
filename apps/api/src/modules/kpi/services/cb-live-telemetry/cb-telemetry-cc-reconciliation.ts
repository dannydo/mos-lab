import { FastifyInstance } from 'fastify';
import { loadCanonicalActualRevenueAllocations } from '../cc-kpi/cc-kpi-actual-revenue.helper.js';
import { getActiveCcStaffIds } from '../cc-kpi/cc-kpi-staff-and-tip.service.js';
import { buildExcludeTrainingCvlOrderSql, CvlTrainingMentorshipService } from '../cvl-training-mentorship.service.js';

export interface CbCcComboReconciliation {
  ccGroupComboSalesNet: number;
  nonCcComboSalesNet: number;
}

/**
 * Reconciles salon-wide $CB Live combo Net against Daily Bonus active-CC combo Net
 * (CC-006 training exclusions + non-CC combo orders). Returns undefined when
 * lightweight test mocks omit CRM staff or training repositories.
 */
export async function computeCbCcComboReconciliation(
  fastify: FastifyInstance,
  params: {
    startStr: string;
    endStr: string;
    storeFilterSql: string;
    salonComboSalesNet: number;
  }
): Promise<CbCcComboReconciliation | undefined> {
  const { startStr, endStr, storeFilterSql, salonComboSalesNet } = params;
  const startDateStr = startStr.slice(0, 10);
  const endDateStr = endStr.slice(0, 10);

  if (!fastify.prisma?.crm || typeof fastify.prisma.crm.crmTeam?.findUnique !== 'function') {
    return undefined;
  }

  try {
    const [activeCcIds, activeTrainingPairs] = await Promise.all([
      getActiveCcStaffIds(fastify),
      CvlTrainingMentorshipService.getActivePairsForRange(fastify, startDateStr, endDateStr),
    ]);

    const excludeTrainingActualSql = buildExcludeTrainingCvlOrderSql(
      activeTrainingPairs,
      'o.id',
      'ro.actual_booking_date_start'
    );
    const excludeTrainingBookingSql = buildExcludeTrainingCvlOrderSql(
      activeTrainingPairs,
      'o.id',
      'o.booking_date_start'
    );

    const { allocations } = await loadCanonicalActualRevenueAllocations(fastify, {
      startStr: startDateStr,
      queryEndAt: endStr,
      storeFilterClause: storeFilterSql,
      targetStaffIds: activeCcIds,
      isSingleConsultantFilter: false,
      excludeTrainingActualSql,
      excludeTrainingBookingSql,
    });

    const ccGroupComboSalesNet = Math.round(allocations.reduce((sum, alloc) => sum + alloc.comboNet, 0));
    const nonCcComboSalesNet = Math.max(0, Math.round(salonComboSalesNet) - ccGroupComboSalesNet);
    return { ccGroupComboSalesNet, nonCcComboSalesNet };
  } catch (err) {
    fastify.log?.warn?.(err, 'Unable to compute $CB Live vs Nhóm CC combo reconciliation');
    return undefined;
  }
}
