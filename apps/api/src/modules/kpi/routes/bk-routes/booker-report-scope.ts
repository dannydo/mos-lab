import { BOOKER_REPORT_PATHS, type BookerReport } from '@mos-lab/shared';
import { requireAuth, requireRole } from '../../../../middlewares/auth.js';

// MOS-FEAT-305 covers three order creators across teams, independently of the CS tip fund.
const CSKH_REPORT_STAFF_IDS = [43554, 52454, 52902];

export function bookerReportScope(report: BookerReport) {
  const prefix = BOOKER_REPORT_PATHS[report];
  if (report === 'bk') {
    return { prefix, options: { preHandler: [requireAuth] }, staffIds: undefined };
  }

  const date = { type: 'string', format: 'date' };
  return {
    prefix,
    staffIds: CSKH_REPORT_STAFF_IDS,
    options: {
      preHandler: [requireAuth, requireRole('admin')],
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            dateFrom: date,
            dateTo: date,
            storeId: { type: 'string', enum: ['ALL'] },
            bookerId: { type: 'string', pattern: '^(ALL|[0-9]+)$' },
            status: { type: 'string' },
          },
        },
      },
    },
  };
}
