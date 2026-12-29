import { type LocaCareBooking, type LocaCarePurchase, type LocaCareUse, type LocaCardKind } from '@mos-lab/shared';

export type VisitService = LocaCareBooking['services'][number];

export function plain(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replaceAll('đ', 'd');
}

// The legacy group can be LashesTop even for an Under service.
export function lashGroup(name: string, group?: string | null) {
  if (/\b(under|mi duoi)\b/.test(plain(name))) return 'LashesUnder';
  return group || '';
}

const mixed: Record<string, number> = { '2+1': 3, '4+1': 5, '7+3': 9, '10+6': 15 };
const allNew: Record<string, number> = { '4+1': 7, '4+2': 5, '7+3': 15, '7+6': 10, '10+6': 24, '10+10': 16 };

export function packageMonths(sale: LocaCarePurchase) {
  const key = sale.packageKey?.match(/^(\d+)\s*\+\s*(\d+)(?:\D|$)/);
  if (!key || /flexi/i.test(sale.packageKey || '') || sale.normal == null || sale.refill == null) return null;
  if (sale.normal + sale.refill !== Number(key[1]) + Number(key[2])) return null;
  const months = (sale.refill > 0 ? mixed : allNew)[key[1] + '+' + key[2]];
  return months ? months * (sale.quantity ?? 1) : null;
}

const cardNames: [LocaCardKind, RegExp][] = [
  ['Duo Ticket', /\bduo\s*(?:ticket|tk)\b/],
  ['Buddy Ticket', /\bbuddy\s*(?:ticket|tk)\b/],
  ['Gift Card', /\b(?:gift\s*card|gc)\b/],
  ['Voucher mi dưới 550K', /\b(?:vc|voucher)\b.*\b(?:md|mi duoi|under)\b.*550/],
  ['Voucher', /\b(?:vc|voucher)\b/],
];

export function readBenefits(text: string) {
  let card: LocaCardKind | undefined;
  let issued = 0;
  let redeemed = false;
  let converted = false;
  let giftNormal = 0;
  let giftRefill = 0;
  let ambiguous = false;
  for (const line of new Set(
    plain(text)
      .split(/\r?\n/)
      .map((value) => value.trim())
  )) {
    if (/\b(?:chua|khong|ko|k|het han|nhac lai|du kien|se tang|se dung)\b/.test(line)) continue;
    const kinds = cardNames.filter(([, pattern]) => pattern.test(line)).map(([name]) => name);
    const kind = kinds[0];
    const reminder = /\b(?:con|nhac|lan truoc|da tang|tang ngay)\b/.test(line);
    if (kind) {
      const quantity = line.match(
        /\btang\s+(?:(?:c|chi|kh|khach|them)\s+)?(\d+)?\s*(?:gift\s*card|gc|duo|buddy|voucher|vc)\b/
      );
      const conversion = /\bdoi\b.*\b(?:thanh|sang|ra)\s*1\s*n\b/.test(line);
      const used = /\b(?:dung|su dung|sd|xai|tru)\s*(?:1\s*)?(?:gift\s*card|gc|duo|buddy|voucher|vc)\b/.test(line);
      if ((card && kind !== card) || kinds.filter((k) => k !== 'Voucher').length > 1) ambiguous = true;
      if (!reminder && (quantity || conversion || used)) {
        card = kind;
        if (quantity) issued = Math.max(issued, Number(quantity[1] || 1));
        converted ||= conversion;
        redeemed ||= used;
      }
    }
    if (reminder) continue;
    for (const match of line.matchAll(/\btang\s+(?:(?:them|chi|c|kh)\s+)?(\d+)\s*(n|r)\b/g)) {
      if (match[2] === 'n') giftNormal = Math.max(giftNormal, Number(match[1]));
      else giftRefill = Math.max(giftRefill, Number(match[1]));
    }
  }
  return { card, issued, giftNormal, giftRefill, ambiguous, converted, redeemed };
}

export function isDebit(use: LocaCareUse | null) {
  return use === 'NEW' || use === 'REFILL' || use === 'TWO_REFILLS';
}

export function detectUse(
  services: VisitService[],
  text: string,
  benefits: ReturnType<typeof readBenefits>,
  problems: string[]
): LocaCareUse | null {
  const note = plain(text)
    .split(/\r?\n/)
    .filter((line) => !/\b(?:chua|khong|ko|k|du kien|lan truoc)\b/.test(line))
    .join('\n');
  if (services.length > 1) {
    problems.push('Có nhiều dịch vụ cùng ví. Kiểm tra số dư sau booking.');
    return null;
  }
  const service = services[0];
  const type = service?.serviceType?.toLowerCase();
  const combo = Boolean(service?.transactionId || service?.balancePaid);
  if (type === 'warranty' || /\bbao hanh\b/.test(note)) return 'NONE';
  if (benefits.converted) return 'CONVERT';
  if (benefits.redeemed || /\b(?:di|dung|sd|su dung) (?:promo|km|khuyen mai)\b/.test(note)) {
    if (combo) problems.push('Có cả dấu trừ ví và ghi nhận dùng ưu đãi. Kiểm tra chứng từ.');
    return benefits.redeemed ? 'CARD' : 'PROMO';
  }
  if (!service) return 'NONE';
  if (/\b(?:doi|tru|dung)\s*2\s*r\b/.test(note)) return 'TWO_REFILLS';
  if (/\b(?:tru|dung)\s*1\s*n\b/.test(note)) return 'NEW';
  if (/\b(?:tru|dung)\s*1\s*r\b|\bho tro dam tre\b/.test(note)) return 'REFILL';
  if (!combo && (service.paid ?? 0) > 0) return 'RETAIL';
  if (!combo) {
    problems.push(
      service.promo
        ? 'Có mã ưu đãi, cần xác nhận dùng thay combo.'
        : 'Thiếu chứng từ trừ ví hoặc thanh toán. Xác nhận cách sử dụng.'
    );
    return null;
  }
  if (type === 'retain' || type === 'refill') return 'REFILL';
  if (type === 'normal' || type === 'new') return 'NEW';
  problems.push('Chưa rõ loại dịch vụ đã dùng.');
  return null;
}
