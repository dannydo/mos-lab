import type { PrismaClient as LegacyPrismaClient } from '../../generated/legacy-client/index.js';
import type { PrismaClient as CrmPrismaClient } from '../../generated/crm-client/index.js';
import type { SafeAny } from '@mos-lab/shared';
import {
  buildLiveComboRowCondition,
  buildRealComboUsersUnionSql,
} from '../customers/services/customer-bucket-sql.helper.js';

interface CachedSummary {
  text: string;
  total: number;
  comboLive: number;
  comboDead: number;
  single: number;
  notComboLive: number;
  timestamp: number;
}

let cachedSummary: CachedSummary | null = null;
const CACHE_TTL_MS = 60_000; // 1 minute cache

export class LiveCustomerContextService {
  /**
   * Query live customer statistics from the database to give AI 100% accurate data
   */
  static async getLiveCustomerSummary(
    legacyPrisma?: LegacyPrismaClient,
    crmPrisma?: CrmPrismaClient,
    staffId?: number
  ): Promise<string> {
    if (!legacyPrisma) {
      return '';
    }

    try {
      const now = Date.now();
      let stats = cachedSummary;

      if (!stats || now - stats.timestamp > CACHE_TTL_MS) {
        const [totRows, liveRows, comboHistoryRows] = await Promise.all([
          legacyPrisma.$queryRawUnsafe<SafeAny[]>(
            'SELECT COUNT(*) as total FROM user u LEFT JOIN user_profile up ON u.id = up.user_id WHERE COALESCE(up.is_deleted, 0) = 0'
          ),
          legacyPrisma.$queryRawUnsafe<Array<{ user_id: number | bigint }>>(`
            SELECT DISTINCT usb.user_id
            FROM user_service_balance usb
            JOIN user_profile up ON up.user_id = usb.user_id AND COALESCE(up.is_deleted, 0) = 0
            WHERE ${buildLiveComboRowCondition('usb')}
          `),
          legacyPrisma.$queryRawUnsafe<Array<{ user_id: number | bigint }>>(
            buildRealComboUsersUnionSql({ deletedFilter: 'COALESCE(up.is_deleted, 0) = 0' })
          ),
        ]);

        const total = Number(totRows[0]?.total || 0);
        const liveUserIds = new Set(liveRows.map((r) => Number(r.user_id)));
        const comboLive = liveUserIds.size;
        const comboDead = comboHistoryRows.filter((r) => !liveUserIds.has(Number(r.user_id))).length;
        const single = Math.max(0, total - comboLive - comboDead);
        const notComboLive = Math.max(0, total - comboLive);

        stats = {
          total,
          comboLive,
          comboDead,
          single,
          notComboLive,
          timestamp: now,
          text: `[Dữ Liệu Khách Hàng Thực Tế Hệ Thống mOS]:
- Tổng số khách hàng trên hệ thống: ${total.toLocaleString('vi-VN')}
- Nhóm COMBO_LIVE (Gói combo còn hạn / còn lượt dặm): ${comboLive.toLocaleString('vi-VN')} khách
- Nhóm NOT_COMBO_LIVE (Tất cả khách hiện KHÔNG có gói Combo còn hiệu lực, gồm COMBO_DEAD + SINGLE — lưu ý KHÔNG đồng nhất với tệp dặm mi 21 ngày): ${notComboLive.toLocaleString('vi-VN')} khách
- Nhóm COMBO_DEAD (Từng có combo nhưng đã hết hạn hoặc hết lượt): ${comboDead.toLocaleString('vi-VN')} khách
- Nhóm SINGLE (Khách lẻ độc lập, không dùng gói): ${single.toLocaleString('vi-VN')} khách`,
        };

        cachedSummary = stats;
      }

      let assignedText = '';
      if (crmPrisma && staffId) {
        try {
          const myAssignedCount = await crmPrisma.crmCustomerAssignment.count({
            where: { staffId },
          });
          assignedText = `\n- Số khách hàng được phân bổ riêng cho nhân sự hiện tại: ${myAssignedCount.toLocaleString(
            'vi-VN'
          )} khách`;
        } catch {
          // non-blocking
        }
      }

      return `${stats.text}${assignedText}`;
    } catch {
      return '';
    }
  }
}
