import {
  formatExpiryDateDdMmYyyy,
  type LocaCareCounts,
  type LocaCareLedgerEvent,
  type LocaCareReport,
} from '@mos-lab/shared';

export const countsText = (value?: LocaCareCounts | null): string =>
  value ? `${value.normal}N ${value.refill}R` : 'Chưa đủ căn cứ';

export const dateText = (value?: string | null): string =>
  value ? formatExpiryDateDdMmYyyy(value.slice(0, 10)) || '—' : '—';

export const serviceGroupName = (group: string): string =>
  group === 'LashesUnder' ? 'Mi dưới' : group === 'LashesTop' ? 'Mi trên' : 'Dịch vụ khác';

export const ledgerLabels: Record<LocaCareLedgerEvent['kind'], string> = {
  CREDIT: 'Cộng lượt',
  USE: 'Sử dụng',
  CHANGE: 'Chuyển hoặc điều chỉnh',
  CANCEL: 'Hủy lượt',
};

export const issueLabels = {
  INCOMPLETE_LEDGER: 'Sổ giao dịch thiếu dòng hoặc thời điểm, chưa thể chốt số lượt.',
  BALANCE_MISMATCH: 'Số lượt trong ví khác số lượt cộng trừ từ giao dịch.',
  NOTE_MISMATCH: 'Số lượt trên note CSKH khác số lượt đang ghi trên ví.',
  HSD_NOTE_MISMATCH: 'Hạn dùng trên note CSKH khác hạn đang ghi trên ví.',
} as const;

export function buildCareDraft(report: LocaCareReport): string {
  const wallets = report.wallets.filter(
    (wallet) => wallet.recorded.normal + wallet.recorded.refill > 0 || wallet.issues.length > 0
  );
  if (!wallets.length) return '';
  return [
    'BẢN NHÁP · CẦN XÁC MINH HSD',
    ...wallets.map((wallet) => {
      const key = wallet.serviceGroup === 'LashesUnder' ? 'MD' : 'CB';
      const display = wallet.ledgerRemaining
        ? countsText(wallet.ledgerRemaining)
        : `${countsText(wallet.recorded)} trên hệ thống · Chưa đối soát đủ giao dịch`;
      return `${key} ${wallet.serviceName}: ${display} · HSD hệ thống ${dateText(wallet.recorded.expiresOn)}`;
    }),
  ].join('\n');
}
