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

export function expiryDifference(wallet: LocaCareReport['wallets'][number]) {
  const result = wallet.audit?.result;
  if (!result?.expiresOn || !wallet.recorded.expiresOn || wallet.audit?.needsReview) return null;
  const days = (Date.parse(wallet.recorded.expiresOn) - Date.parse(result.expiresOn)) / 86400000;
  if (!days || !Number.isInteger(days)) return null;
  const note = wallet.noteBalance;
  const author =
    note?.expiresOn === result.expiresOn && note.normal === result.normal && note.refill === result.refill
      ? note.source.author.replace(/\s+CC$/i, '')
      : null;
  return { author, text: (days > 0 ? 'Dư ' : 'Thiếu ') + Math.abs(days) + ' ngày HSD' };
}

function shortDate(value: string) {
  return dateText(value).replace(/\/\d{2}(\d{2})$/, '/$1');
}

export function buildCareDraft(report: LocaCareReport): string {
  const upper: string[] = [];
  const lower: string[] = [];
  const benefits: string[] = [];
  const comments: string[] = [];
  let pending = Boolean(report.unresolved?.length) || Object.values(report.limits).some(Boolean);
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
    const under = wallet.serviceGroup === 'LashesUnder';
    const label = under ? 'MD' : 'CB';
    const multiple = report.wallets.filter((w) => w.serviceGroup === wallet.serviceGroup).length > 1;
    const prefix = label + (multiple ? ' ' + wallet.serviceName + ':' : '');
    pending ||= !result || Boolean(audit?.needsReview);
    const counts = result
      ? [result.normal ? result.normal + 'N' : '', result.refill ? result.refill + 'R' : '']
          .filter(Boolean)
          .join(' ') || '0N 0R'
      : '';
    const balance = result
      ? counts + ' ' + (result.expiresOn ? shortDate(result.expiresOn) : 'Kiểm tra HSD')
      : 'Thiếu mốc đầu kỳ, kiểm tra Wings';
    (under ? lower : upper).push(prefix + ' ' + balance);
    for (const item of audit?.benefits ?? []) {
      if (item.expiresOn && item.expiresOn < report.reportDate) continue;
      benefits.push(
        'VC ' + item.count + ' ' + item.kind + ' ' + (item.expiresOn ? shortDate(item.expiresOn) : 'Kiểm tra HSD')
      );
    }
    for (const line of audit?.lines ?? []) {
      if (line.buddy?.mother && line.buddy.verified)
        comments.push(
          'KH Mẹ chị đã sử dụng ' + line.buddy.usedByOther + ' Buddy Ticket ngày ' + shortDate(line.day) + '.'
        );
    }
  }
  if (!upper.length && !lower.length) return '';
  const reference = report.sourceNotes.find((note) => /^(?:cb|md|mđ)\b/im.test(note.text));
  const context = reference?.text.split(/\r?\n/).map((line) => line.trim()) ?? [];
  function field(key: string) {
    const entries = context.filter((line) => new RegExp('^' + key + '(?:\\s+|:)\\s*\\S+', 'i').test(line));
    return entries.length ? entries : [key];
  }
  return [
    ...(pending ? ['BẢN NHÁP · CẦN XÁC MINH'] : []),
    ...(upper.length ? upper : ['CB']),
    ...(lower.length ? lower : ['MD']),
    ...(benefits.length ? benefits : ['VC']),
    ...field('DM'),
    ...field('CV'),
    ...comments,
  ].join('\n');
}
