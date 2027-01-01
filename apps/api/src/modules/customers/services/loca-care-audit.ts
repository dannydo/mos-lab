import { createHash } from 'node:crypto';
import {
  addMonthsAndDaysYmd,
  formatExpiryDateDdMmYyyy as dateText,
  COMBO_EARLY_RENEWAL_BONUS_MONTHS,
  COMBO_RETAIL_OR_VOUCHER_BONUS_DAYS,
  COMBO_EXPIRED_REVIVAL_RETAIN_DAYS,
  type LocaCareAudit,
  type LocaCareAuditLine,
  type LocaCareDecision,
  type LocaCareBooking,
  type LocaCarePurchase,
  type LocaCareReport,
  type LocaCareTicket,
  type LocaCareWalletReport,
  type LocaCareWalletSnapshot,
} from '@mos-lab/shared';
import { findNoteBalance } from './loca-care-ledger.js';
import {
  detectUse,
  isDebit,
  lashGroup,
  packageMonths,
  plain,
  readBenefits,
  type VisitService,
} from './loca-care-rules.js';

interface Visit {
  booking: LocaCareBooking;
  day: string;
  sales: LocaCarePurchase[];
  services: VisitService[];
  problems: string[];
  text: string;
  tickets: LocaCareTicket[];
  note: LocaCareAuditLine['note'];
}

function matchingWallet(candidates: LocaCareWalletReport[], serviceId?: number) {
  const matches = candidates.filter((w) => serviceId && w.serviceId === serviceId);
  if (matches.length === 1) return matches[0];
  return candidates.length === 1 ? candidates[0] : undefined;
}

function collectVisits(report: LocaCareReport) {
  const visits = new Map(report.wallets.map((w) => [w.id, [] as Visit[]]));
  const unresolved: NonNullable<LocaCareReport['unresolved']> = [];
  const history = report.bookings
    .filter((b) => b.state === 'Completed' && b.at)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.id - b.id);
  for (const booking of history) {
    const day = String(booking.at).slice(0, 10);
    const notes = report.sourceNotes.filter((n) => n.bookingId === booking.id);
    const sources = booking.note
      ? [
          ...notes,
          { id: 0, bookingId: booking.id, author: booking.staff || 'Booking', createdAt: day, text: booking.note },
        ]
      : notes;
    const current = new Map<number, Visit>();
    function visit(wallet: LocaCareWalletReport): Visit {
      const found = current.get(wallet.id);
      if (found) return found;
      const data: Visit = {
        booking,
        day,
        sales: [],
        services: [],
        problems: [],
        tickets: [],
        text: sources.map((n) => n.text).join('\n'),
        note: findNoteBalance(wallet, report.wallets, sources),
      };
      current.set(wallet.id, data);
      visits.get(wallet.id)?.push(data);
      return data;
    }
    const sales = report.purchases.filter((s) => s.bookingId === booking.id);
    for (const sale of sales) {
      const group = lashGroup(sale.serviceName, sale.serviceGroup);
      const candidates = report.wallets.filter((w) => w.serviceId === sale.serviceId || w.serviceGroup === group);
      const exact = candidates.filter((w) => w.serviceId === sale.serviceId);
      const pool = exact.length ? exact : candidates;
      const sameDay = pool.filter((w) => w.createdOn === day);
      const wallet =
        matchingWallet(
          sameDay.length ? sameDay : pool.filter((w) => !w.createdOn || w.createdOn <= day),
          sale.serviceId
        ) ?? (pool.length === 1 ? pool[0] : undefined);
      if (!wallet) {
        unresolved.push({
          bookingId: booking.id,
          reason: 'Chưa gắn được gói ' + sale.serviceName + ' với một ví duy nhất.',
        });
        continue;
      }
      visit(wallet).sales.push(sale);
      if (!exact.length) visit(wallet).problems.push('Gói mua khác mã dịch vụ của ví. Kiểm tra chuyển gói.');
    }
    for (const service of booking.services) {
      if (sales.some((s) => s.id === -service.id)) continue;
      if (/^(?:removal|remove)$/i.test(service.serviceType || '')) continue;
      const group = lashGroup(service.name, service.group);
      const pool = report.wallets.filter(
        (w) =>
          w.serviceGroup === group &&
          (current.has(w.id) || (w.createdOn && w.createdOn <= day) || visits.get(w.id)?.length)
      );
      const wallet = service.walletId
        ? report.wallets.find((w) => w.id === service.walletId)
        : matchingWallet(pool, service.serviceId);
      if (!wallet) {
        if (pool.length || service.transactionId || service.balancePaid)
          unresolved.push({ bookingId: booking.id, reason: service.name + ' chưa xác định được ví sử dụng.' });
        continue;
      }
      const row = visit(wallet);
      row.services.push(service);
      if (!service.walletId && service.serviceId !== wallet.serviceId)
        row.problems.push('Khác mã dịch vụ, tạm ghép theo nhóm mi. Xác nhận đổi dịch vụ.');
    }
    const tickets = report.buddyTickets?.filter((t) => t.bookingId === booking.id) ?? [];
    if (tickets.length) {
      const candidates = [...current.values()].filter((row) => row.sales.length);
      if (candidates.length === 1) candidates[0].tickets = tickets;
      else unresolved.push({ bookingId: booking.id, reason: 'Cần xác định ví được tặng Buddy Ticket.' });
    }
    if (current.size > 1) {
      for (const row of current.values()) {
        // Never issue a single benefit against both wallets.
        if (/gift|duo|buddy|voucher|tặng|hỗ trợ|đổi|promo|bảo hành|trừ/i.test(row.text))
          row.problems.push('Nhiều ví trong một booking. Xác nhận ưu đãi và ngoại lệ cho từng ví.');
        row.text = '';
      }
    }
  }
  for (const sale of report.purchases) {
    if (!history.some((b) => b.id === sale.bookingId))
      unresolved.push({ bookingId: sale.bookingId, reason: 'Thiếu chi tiết booking mua gói.' });
  }
  report.unresolved = unresolved;
  return visits;
}

function compare(actual: LocaCareWalletSnapshot | null, expected: LocaCareWalletSnapshot | null, source: string) {
  const messages: string[] = [];
  if (!actual || !expected) return messages;
  if (actual.normal !== expected.normal || actual.refill !== expected.refill)
    messages.push(
      source +
        ' ghi ' +
        actual.normal +
        'N ' +
        actual.refill +
        'R, tính lại ' +
        expected.normal +
        'N ' +
        expected.refill +
        'R.'
    );
  if (actual.expiresOn && expected.expiresOn && actual.expiresOn !== expected.expiresOn)
    messages.push(
      source + ' ghi HSD ' + dateText(actual.expiresOn) + ', tính lại ' + dateText(expected.expiresOn) + '.'
    );
  return messages;
}

function isAvailable(ticket: LocaCareTicket, reportDate: string) {
  return ticket.state === 'ready' && !!ticket.expiresOn && ticket.expiresOn >= reportDate;
}

function buddySummary(row: Visit, problems: string[], reportDate: string): LocaCareAuditLine['buddy'] {
  const { tickets, day } = row;
  if (!row.sales.length) return;
  const text = plain(row.text);
  const gifted = text.match(/\btang\s+(\d+)\s*buddy\b/);
  const motherUsed = text.match(/\bme\s+(?:chi|c)\s+(?:da\s+)?(?:su dung|dung|sd|xai)\s+(\d+)\b/);
  if (!tickets.length && !(gifted && motherUsed)) return;
  const issued = tickets.length || Number(gifted?.[1]);
  const others = tickets.filter((t) => t.state === 'used' && t.usedByOther);
  const usedByOther = tickets.length ? others.length : Number(motherUsed?.[1]);
  const mother =
    !!motherUsed &&
    Number(motherUsed[1]) === usedByOther &&
    others.every((t) => t.usedOn === day) &&
    !/\b(?:khong|chua|du kien)\b.*\bdung\b/.test(text);
  const active = tickets.filter((t) => isAvailable(t, reportDate));
  const remaining = tickets.length ? active.length : Math.max(0, issued - usedByOther);
  const expiresOn = tickets.length ? (active[0]?.expiresOn ?? tickets[0].expiresOn) : addMonthsAndDaysYmd(day, 6, 0);
  if (
    !tickets.length ||
    (gifted && Number(gifted[1]) !== issued) ||
    (motherUsed && !mother) ||
    tickets.some((t) => t.state === 'ready' && !t.expiresOn) ||
    active.some((t) => t.expiresOn !== expiresOn) ||
    tickets.some((t) => !['ready', 'used', 'expired'].includes(t.state)) ||
    tickets.some((t) => t.state === 'used' && !t.targetBookingId)
  ) {
    problems.push('Kiểm tra số vé Buddy Ticket, hạn vé và người sử dụng trên Wings.');
  }
  return { issued, usedByOther, mother, remaining, expiresOn, verified: tickets.length > 0 };
}

function updateBenefits(benefits: LocaCareAudit['benefits'], line: LocaCareAuditLine) {
  if (line.buddy && line.card === 'Buddy Ticket') {
    const { issued, usedByOther, expiresOn } = line.buddy;
    benefits.push({ kind: 'Buddy Ticket', count: Math.max(0, issued - usedByOther), issuedOn: line.day, expiresOn });
  } else if (line.issued && line.card) {
    benefits.push({
      kind: line.card,
      count: line.issued,
      issuedOn: line.day,
      expiresOn: line.card === 'Voucher mi dưới 550K' ? null : addMonthsAndDaysYmd(line.day, 6, 0),
    });
  } else if (line.issued) line.problems.push('Chọn loại thẻ được tặng.');
  if (line.use !== 'CARD' && line.use !== 'CONVERT') return;
  const available = benefits.find(
    (b) => b.kind === line.card && b.count > 0 && (!b.expiresOn || b.expiresOn >= line.day)
  );
  if (available) available.count--;
  else line.problems.push('Chưa tìm được nguồn cấp thẻ còn hạn.');
}
function replayVisit(
  row: Visit,
  previous: LocaCareWalletSnapshot | null,
  initial: boolean,
  prior: LocaCareAuditLine[],
  reportDate: string,
  decision?: LocaCareDecision
): LocaCareAuditLine {
  const { day, sales, services, note, booking } = row;
  const sale = sales[0];
  const benefits = readBenefits(row.text);
  const problems = decision?.use ? [] : [...row.problems];
  const buddy = buddySummary(row, problems, reportDate);
  if (buddy) {
    if (benefits.card && benefits.card !== 'Buddy Ticket') problems.push('Kiểm tra các loại quà cùng ngày.');
    benefits.card = 'Buddy Ticket';
    benefits.issued = buddy.issued;
    if (buddy.usedByOther && services.some((service) => service.transactionId || service.balancePaid))
      benefits.redeemed = false;
  }
  // A later care note often repeats the gift from the renewal. Require new evidence.
  if (
    !sale &&
    prior.some(
      (line) =>
        line.purchase &&
        ((benefits.issued && line.card === benefits.card && line.issued === benefits.issued) ||
          (benefits.giftNormal && line.giftNormal === benefits.giftNormal) ||
          (benefits.giftRefill && line.giftRefill === benefits.giftRefill))
    )
  ) {
    benefits.issued = 0;
    benefits.giftNormal = 0;
    benefits.giftRefill = 0;
    if (!decision) problems.push('Quà giống lần mua trước. Xác nhận nếu khách được tặng thêm.');
  }
  if (benefits.ambiguous && !decision?.card) problems.push('Xác nhận loại và số lượng thẻ trên note.');
  const use = decision?.use ?? detectUse(services, row.text, benefits, problems);
  if (
    !decision?.use &&
    services.length === 1 &&
    !sale &&
    services[0].promo &&
    !services[0].transactionId &&
    use === 'RETAIL'
  ) {
    problems.push('Có thanh toán và mã ưu đãi. Xác nhận đây là lượt riêng.');
  }
  const giftNormal = decision?.giftNormal ?? benefits.giftNormal;
  const giftRefill = decision?.giftRefill ?? benefits.giftRefill;
  const months = sale ? (decision?.months ?? packageMonths(sale)) : null;
  const issued = decision?.issued ?? benefits.issued;
  const card = decision?.card ?? benefits.card;
  const oldTotal = previous ? previous.normal + previous.refill : null;
  const renew = Boolean(sale && !initial && oldTotal !== 0);
  const newStart = Boolean(sale && (initial || oldTotal === 0));
  const creditedOn = services[0]?.creditedOn;
  let from = decision?.from;
  const debit = isDebit(use);
  const separate = use === 'RETAIL' || use === 'CARD' || use === 'PROMO';
  const takeN = Number(use === 'NEW');
  const takeR = use === 'TWO_REFILLS' ? 2 : Number(use === 'REFILL');
  if (sale && debit) {
    if (newStart) from = 'NEW';
    if (!from && creditedOn && creditedOn <= day) from = creditedOn < day ? 'OLD' : 'NEW';
    if (!from && previous && (previous.normal < takeN || previous.refill < takeR)) from = 'NEW';
    if (!from) {
      from = 'OLD';
      problems.push('Tạm tính dùng gói cũ. Xác nhận gói đã trừ lúc renew.');
    }
    if (from === 'OLD' && previous && (previous.normal < takeN || previous.refill < takeR))
      problems.push('Gói cũ thiếu loại lượt cần dùng.');
    if (from === 'OLD' && oldTotal === takeN + takeR)
      problems.push('Dùng hết gói cũ khi renew. Kiểm tra mốc HSD chốt tại quầy.');
  }
  if (sale && !months) problems.push('Chưa rõ thời hạn gói lúc bán. Nhập số tháng thực tế.');
  if (sales.length > 1) problems.push('Nhiều gói cùng ví, xác nhận tổng thời hạn và số dư cuối.');
  if (!previous && !newStart) problems.push('Thiếu số dư đầu kỳ. Xác nhận số dư và HSD sau booking để tính tiếp.');
  if (previous?.expiresOn && previous.expiresOn < day && oldTotal && (sale || separate || debit))
    problems.push('Gói cũ hết hạn. Cần xác minh số lượt khôi phục và hạn mới.');
  const creditN = sales.reduce((n, s) => n + (s.normal ?? 0) * (s.quantity ?? 1), 0);
  const creditR = sales.reduce((n, s) => n + (s.refill ?? 0) * (s.quantity ?? 1), 0);
  const missingCounts = sales.some((s) => s.normal == null || s.refill == null || !(s.normal + s.refill > 0));
  if (missingCounts) problems.push('Thiếu cơ cấu N/R lúc mua.');
  const bonusN = giftNormal + Number(use === 'CONVERT');
  const normal = (previous?.normal ?? 0) + creditN + bonusN - takeN;
  const refill = (previous?.refill ?? 0) + creditR + giftRefill - takeR;
  const insufficient = normal < 0 || refill < 0;
  if (insufficient && (previous || newStart)) problems.push('Thiếu lượt để trừ. Kiểm tra chuyển đổi hoặc số dư.');
  const change = [
    sale ? '+' + creditN + 'N ' + creditR + 'R' : '',
    bonusN ? '+' + bonusN + 'N' : '',
    giftRefill ? '+' + giftRefill + 'R' : '',
    takeN ? '−1N' : '',
    takeR ? '−' + takeR + 'R' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const base = newStart ? day : previous?.expiresOn;
  const early = renew && (from === 'OLD' || separate || use === 'NONE') ? COMBO_EARLY_RENEWAL_BONUS_MONTHS : 0;
  if (separate && !sale && oldTotal === 0) problems.push('Ví đã hết lượt. Kiểm tra điều kiện cộng hạn.');
  const retail = separate && (sale || oldTotal !== 0) ? COMBO_RETAIL_OR_VOUCHER_BONUS_DAYS : 0;
  const giftDays = giftRefill * COMBO_EXPIRED_REVIVAL_RETAIN_DAYS;
  const reserve = decision?.reserveDays ?? 0;
  const formula = [
    base ? dateText(base) : 'HSD chưa rõ',
    sale ? ' + ' + (months ?? '?') + ' tháng' : '',
    early ? ' + 1 tháng mua sớm' : '',
    bonusN ? ' + ' + bonusN + ' tháng tặng' : '',
    giftDays ? ' + ' + giftDays + ' ngày tặng' : '',
    retail ? ' + ' + retail + ' ngày' : '',
    reserve ? ' + ' + reserve + ' ngày bảo lưu' : '',
  ].join('');
  const expiresOn =
    base && (!sale || months)
      ? addMonthsAndDaysYmd(base, (months ?? 0) + early + bonusN, retail + giftDays + reserve)
      : null;
  const after =
    decision?.closing ??
    ((previous || newStart) && !missingCounts && !insufficient ? { normal, refill, expiresOn } : null);
  const differences = compare(note, after, 'Note');
  return {
    bookingId: booking.id,
    day,
    staff: booking.staff ?? null,
    service: services.map((s) => s.name + (s.promo ? ' · ' + s.promo : '')).join(', '),
    purchase:
      sales
        .map((s) => s.serviceName + ' ' + (s.packageKey || '') + ((s.quantity ?? 1) > 1 ? ' ×' + s.quantity : ''))
        .join(', ') || null,
    mode: renew ? 'Renew' : newStart ? 'Mua gói' : '',
    use,
    from: sale && debit ? from : undefined,
    months,
    giftNormal,
    giftRefill,
    card,
    issued,
    change: change || (use ? 'Giữ lượt' : 'Chưa rõ lượt'),
    formula: decision?.closing ? 'Mốc số dư và HSD đã xác nhận' : formula,
    after,
    note,
    problems: decision?.closing ? [] : problems,
    differences,
    buddy: decision?.issued != null || (decision?.card && decision.card !== 'Buddy Ticket') ? undefined : buddy,
    confirmed: Boolean(decision),
  };
}

// Keep a replay discrepancy visible while limiting the care draft to redeemable tickets.
function reconcileBuddyTickets(audit: LocaCareAudit, report: LocaCareReport) {
  const lines = audit.lines.filter((line) => line.buddy?.verified);
  if (!lines.length) return;
  const issuedDays = new Set(lines.map((line) => line.day));
  let replayed = 0;
  audit.benefits = audit.benefits.filter((item) => {
    if (item.kind !== 'Buddy Ticket' || !issuedDays.has(item.issuedOn)) return true;
    replayed += item.count;
    return false;
  });
  let available = 0;
  for (const line of lines) {
    const groups = new Map<string, number>();
    for (const ticket of report.buddyTickets ?? []) {
      if (ticket.bookingId !== line.bookingId || !ticket.expiresOn || !isAvailable(ticket, report.reportDate)) continue;
      groups.set(ticket.expiresOn, (groups.get(ticket.expiresOn) ?? 0) + 1);
      available++;
    }
    for (const [expiresOn, count] of groups) {
      audit.benefits.push({ kind: 'Buddy Ticket', count, issuedOn: line.day, expiresOn });
    }
  }
  if (replayed !== available) {
    audit.needsReview = true;
    lines[0].problems.push('Số Buddy Ticket tính lại khác số vé khả dụng trên Wings.');
  }
}

export function reconcileLocaCare(report: LocaCareReport, decisions: LocaCareDecision[] = []) {
  const visits = collectVisits(report);
  for (const wallet of report.wallets) {
    const audit: LocaCareAudit = { lines: [], result: null, needsReview: false, differences: [], benefits: [] };
    const rows = visits.get(wallet.id) || [];
    const charges = new Map<number, { normal: number; refill: number }>();
    for (const phase of wallet.phases) {
      for (const event of phase.events) {
        if (event.kind !== 'USE' || !event.bookingId) continue;
        const totals = charges.get(event.bookingId) ?? { normal: 0, refill: 0 };
        totals.normal -= event.normalDelta;
        totals.refill -= event.refillDelta;
        charges.set(event.bookingId, totals);
      }
    }
    for (const [index, row] of rows.entries()) {
      const decision = decisions.find((d) => d.walletId === wallet.id && d.bookingId === row.booking.id);
      const initial = index === 0 && (!wallet.createdOn || wallet.createdOn >= row.day);
      const line = replayVisit(row, audit.result, initial, audit.lines, report.reportDate, decision);
      const charged = charges.get(row.booking.id);
      const expectedNormal = Number(line.use === 'NEW');
      const expectedRefill = line.use === 'TWO_REFILLS' ? 2 : Number(line.use === 'REFILL');
      if (charged && line.use && (charged.normal !== expectedNormal || charged.refill !== expectedRefill)) {
        line.differences.push(
          'Ví đã trừ ' +
            charged.normal +
            'N ' +
            charged.refill +
            'R, theo booking cần trừ ' +
            expectedNormal +
            'N ' +
            expectedRefill +
            'R.'
        );
        if (!decision?.use && !decision?.closing) line.problems.push('Kiểm tra ngoại lệ đổi lượt và hỗ trợ dặm.');
      }
      updateBenefits(audit.benefits, line);
      if (decision?.closing) audit.needsReview = false;
      audit.needsReview ||= line.problems.length > 0;
      audit.lines.push(line);
      audit.result = line.after;
    }
    audit.benefits = audit.benefits.filter((b) => b.count > 0 && (!b.expiresOn || b.expiresOn >= report.reportDate));
    reconcileBuddyTickets(audit, report);
    audit.needsReview ||=
      !audit.result?.expiresOn || Boolean(report.unresolved?.length) || Object.values(report.limits).some(Boolean);
    audit.differences = [
      ...compare(wallet.recorded, audit.result, 'Wings'),
      ...compare(wallet.noteBalance, audit.result, 'Note gần nhất'),
    ];
    wallet.audit = audit;
  }
  const matched =
    report.wallets.length > 0 &&
    report.wallets.every(
      (wallet) =>
        wallet.audit?.result &&
        !wallet.audit.needsReview &&
        !wallet.issues.length &&
        !wallet.audit.differences.length &&
        wallet.audit.lines.every((line) => !line.differences.length)
    );
  const revision = createHash('sha256')
    .update(
      JSON.stringify([
        report.wallets.map((w) => [w.id, w.recorded, w.issues, w.phases]),
        report.purchases,
        report.sourceNotes,
        report.bookings,
        report.buddyTickets,
        report.buddyTickets?.filter((t) => isAvailable(t, report.reportDate)).map((t) => t.id),
      ])
    )
    .digest('hex');
  report.status = { customerId: report.customer.id, matched, revision };
  return report;
}
