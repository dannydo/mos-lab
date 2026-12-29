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
  const lines: string[] = [];
  const benefits: string[] = [];
  let pending = false;
  for (const wallet of report.wallets) {
    const audit = wallet.audit;
    const result = audit?.result;
    if (
      !wallet.recorded.normal &&
      !wallet.recorded.refill &&
      !result?.normal &&
      !result?.refill &&
      !audit?.benefits.length &&
      !wallet.issues.length
    )
      continue;
    const label = wallet.serviceGroup === 'LashesUnder' ? 'MD' : 'CB';
    pending ||= !result || Boolean(audit?.needsReview);
    lines.push(
      label +
        ' ' +
        wallet.serviceName +
        ': ' +
        (result
          ? countsText(result) + ' · ' + (result.expiresOn ? dateText(result.expiresOn) : 'Kiểm tra HSD')
          : 'Thiếu mốc đầu kỳ, kiểm tra Wings')
    );
    for (const item of audit?.benefits ?? []) {
      if (item.expiresOn && item.expiresOn < report.reportDate) continue;
      benefits.push(
        item.count + ' ' + item.kind + ' · ' + (item.expiresOn ? dateText(item.expiresOn) : 'Kiểm tra HSD')
      );
    }
  }
  if (!lines.length) return '';
  const reference = report.sourceNotes.find((note) => /^(?:cb|md|mđ)\b/im.test(note.text));
  const context =
    reference?.text
      .split(/\r?\n/)
      .filter((line) => /^(?:cv|dm)(?:\s+|:)\s*\S+/i.test(line) && !/^(?:cv|dm)\s*:?\s*$/i.test(line)) ?? [];
  return [
    ...(pending ? ['BẢN NHÁP · CẦN XÁC MINH'] : []),
    ...lines,
    ...context,
    ...benefits.map((item) => 'KH: ' + item + ' · Kiểm tra sử dụng'),
  ].join('\n');
}
