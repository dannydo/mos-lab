import type { OrderTipChannelBreakdown } from '../types/daily-reconciliation.js';

export type StatementLineCategory = 'SHOP_CUSTOMER' | 'SWEEP' | 'MPOS_SETTLEMENT' | 'OTHER';

export interface ParsedStatementLine {
  id: string;
  rowIndex: number;
  rawLine: string;
  amount: number;
  description: string;
  timeText: string | null;
  branchHint: 'DT' | 'EP' | null;
  phoneHint: string | null;
  refHint: string | null;
  category: StatementLineCategory;
  excludedByDefault: boolean;
}

export interface StatementMatchOrderInput {
  orderId: number;
  amount: number;
  storeCode: 'DT' | 'EP';
  customerPhone?: string | null;
  orderNumber?: string | null;
  transactionId?: string | null;
}

export interface StatementMatchPair {
  lineId: string;
  orderId: number;
  pass: 1 | 2 | 3;
}

export interface StatementMatchResult {
  matchedPairs: StatementMatchPair[];
  matchedOrderIds: Set<number>;
  matchedLineIds: Set<string>;
  unmatchedOrders: StatementMatchOrderInput[];
  unmatchedStatementLines: ParsedStatementLine[];
  activeStatementTotal: number;
  systemTotal: number;
  deltaVnd: number;
}

/**
 * Deterministically resolve how `tipAmount` was paid across Cash / mPOS / Bank.
 * Single-channel orders are 100% exact; ~13.5% mixed-payment orders match a single
 * exact channel or rounding overflow; only <0.5% truly ambiguous cases are flagged.
 */
export function resolveOrderTipBreakdown(input: {
  cash: number;
  pos: number;
  bank: number;
  tip: number;
  orderTotalPrice?: number;
}): OrderTipChannelBreakdown {
  const cash = Math.max(0, Math.round(Number(input.cash || 0)));
  const pos = Math.max(0, Math.round(Number(input.pos || 0)));
  const bank = Math.max(0, Math.round(Number(input.bank || 0)));
  const tip = Math.max(0, Math.round(Number(input.tip || 0)));

  if (tip <= 0) {
    return { cash: 0, pos: 0, bank: 0, isEstimatedMixed: false };
  }

  const activeCount = (cash > 0 ? 1 : 0) + (pos > 0 ? 1 : 0) + (bank > 0 ? 1 : 0);
  if (activeCount === 0) {
    return { cash: 0, pos: 0, bank: 0, isEstimatedMixed: true };
  }

  if (activeCount === 1) {
    return {
      cash: cash > 0 ? Math.min(tip, cash) : 0,
      pos: pos > 0 ? Math.min(tip, pos) : 0,
      bank: bank > 0 ? Math.min(tip, bank) : 0,
      isEstimatedMixed: false,
    };
  }

  // Exact single-channel match on mixed order (e.g. cash=50,000, bank=475,200, tip=50,000)
  const exactMatches: Array<'cash' | 'pos' | 'bank'> = [];
  if (cash === tip) exactMatches.push('cash');
  if (pos === tip) exactMatches.push('pos');
  if (bank === tip) exactMatches.push('bank');

  if (exactMatches.length === 1) {
    const ch = exactMatches[0];
    return {
      cash: ch === 'cash' ? tip : 0,
      pos: ch === 'pos' ? tip : 0,
      bank: ch === 'bank' ? tip : 0,
      isEstimatedMixed: false,
    };
  }

  // Cash rounding overflow match (e.g. total=4,082,400, pos=4,082,000, cash=200,400, tip=200,000)
  // Unambiguous only when a single channel covers tip with small rounding residual (<= 5,000đ)
  // OR strictly one channel >= tip while others are < tip and totalPaid - tip matches orderTotalPrice.
  const orderTotal = Math.round(Number(input.orderTotalPrice || 0));
  const totalPaid = cash + pos + bank;
  const totalMatchesBill = orderTotal > 0 && Math.abs(totalPaid - tip - orderTotal) <= 1000;
  const eligibleChannels = (['cash', 'pos', 'bank'] as const).filter((ch) => {
    const val = ch === 'cash' ? cash : ch === 'pos' ? pos : bank;
    return val >= tip;
  });

  if (eligibleChannels.length === 1 && (totalMatchesBill || (eligibleChannels[0] === 'cash' && cash - tip <= 5000))) {
    const ch = eligibleChannels[0];
    return {
      cash: ch === 'cash' ? tip : 0,
      pos: ch === 'pos' ? tip : 0,
      bank: ch === 'bank' ? tip : 0,
      isEstimatedMixed: false,
    };
  }

  const smallResidualMatches = (['cash', 'pos', 'bank'] as const).filter((ch) => {
    const val = ch === 'cash' ? cash : ch === 'pos' ? pos : bank;
    return val >= tip && val - tip <= 5000;
  });
  if (smallResidualMatches.length === 1) {
    const ch = smallResidualMatches[0];
    return {
      cash: ch === 'cash' ? tip : 0,
      pos: ch === 'pos' ? tip : 0,
      bank: ch === 'bank' ? tip : 0,
      isEstimatedMixed: false,
    };
  }

  // Fallback priority allocation: cash -> bank -> pos
  let remaining = tip;
  const allocCash = Math.min(remaining, cash);
  remaining -= allocCash;
  const allocBank = Math.min(remaining, bank);
  remaining -= allocBank;
  const allocPos = Math.min(remaining, pos);

  return {
    cash: allocCash,
    pos: allocPos,
    bank: allocBank,
    isEstimatedMixed: true,
  };
}

function normalizeAsciiLower(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function parseVndCellToken(rawToken: string): number | null {
  const cleaned = String(rawToken || '')
    .trim()
    .replace(/\u00a0/g, ' ')
    .replace(/(vnd|vnđ|đ|d)$/i, '')
    .trim();
  if (!cleaned) return null;
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(cleaned)) return null;
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(cleaned)) return null;
  if (cleaned.startsWith('-')) return null;

  const withoutPlus = cleaned.replace(/^\+\s*/, '').replace(/\s+/g, '');
  if (!/^\d[\d.,]*$/.test(withoutPlus)) return null;

  // Reject bare 8+ digit transaction reference codes that have no separators unless realistic VND
  if (/^\d+$/.test(withoutPlus)) {
    const val = Number(withoutPlus);
    if (!Number.isFinite(val) || val < 1000 || val > 500_000_000) return null;
    // Reject likely date/time/phone numbers like 0901234567 or 20261210
    if (withoutPlus.startsWith('0') || /^20\d{6}$/.test(withoutPlus)) return null;
    return val;
  }

  // Standard VND grouped formatting: 1,250,000 or 1.250.000 (with optional .00 / ,00 decimal)
  const decimalTrimmed = withoutPlus.replace(/([.,]00)$/, '');
  const digitsOnly = decimalTrimmed.replace(/[.,]/g, '');
  if (!/^\d+$/.test(digitsOnly)) return null;
  const val = Number(digitsOnly);
  if (!Number.isFinite(val) || val < 1000 || val > 500_000_000) return null;
  return val;
}

function splitStatementCells(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim());
  }
  if (line.includes(';') && !line.includes(',')) {
    return line.split(';').map((c) => c.trim());
  }
  if (line.includes('|')) {
    return line.split('|').map((c) => c.trim());
  }
  return line.split(/\s{2,}/).map((c) => c.trim());
}

function isSummaryOrHeaderRow(cells: string[]): boolean {
  const joined = normalizeAsciiLower(cells.join(' '));
  if (!joined.trim()) return true;
  if (
    /^(stt|no\.?|ngay|date|thoi gian|ma gd|so tham chieu)/.test(joined) &&
    /(so tien|ghi co|credit|dien giai|noi dung|amount)/.test(joined)
  ) {
    return true;
  }
  if (/(tong cong|tong phat sinh|total|so du dau ky|so du cuoi ky|opening balance|closing balance)/.test(joined)) {
    return true;
  }
  return false;
}

function detectColumnHints(
  cells: string[]
): { creditIdx: number | null; debitIdx: number | null; balanceIdx: number | null; descIdx: number | null } | null {
  const norm = cells.map((c) => normalizeAsciiLower(c));
  let creditIdx: number | null = null;
  let debitIdx: number | null = null;
  let balanceIdx: number | null = null;
  let descIdx: number | null = null;

  norm.forEach((col, i) => {
    if (
      creditIdx === null &&
      /(ghi co|phat sinh co|\bcredit\b|tien vao|so tien thanh toan|\bamount\b|thanh tien)/.test(col)
    ) {
      creditIdx = i;
    } else if (debitIdx === null && /(ghi no|phat sinh no|\bdebit\b|tien ra)/.test(col)) {
      debitIdx = i;
    } else if (balanceIdx === null && /(so du|\bbalance\b)/.test(col)) {
      balanceIdx = i;
    } else if (descIdx === null && /(noi dung|dien giai|description|memo|remark|ghi chu)/.test(col)) {
      descIdx = i;
    }
  });

  if (creditIdx === null && debitIdx === null && descIdx === null) return null;
  return { creditIdx, debitIdx, balanceIdx, descIdx };
}

function extractAmountAndDescFromCells(
  cells: string[],
  headerHints: {
    creditIdx: number | null;
    debitIdx: number | null;
    balanceIdx: number | null;
    descIdx: number | null;
  } | null
): { amount: number; description: string; timeText: string | null } | null {
  if (cells.length === 1) {
    // Free-form single line: extract tokens separated by whitespace
    const tokens = cells[0].split(/\s+/);
    const nums: number[] = [];
    for (const tk of tokens) {
      const parsed = parseVndCellToken(tk);
      if (parsed !== null) nums.push(parsed);
    }
    if (nums.length === 0) return null;
    // Pick smallest realistic transaction amount if trailing balance is larger
    const amount = nums.length >= 2 && nums[nums.length - 1] > nums[0] * 3 ? nums[0] : nums[nums.length - 1];
    const timeMatch = cells[0].match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
    return { amount, description: cells[0], timeText: timeMatch ? timeMatch[1] : null };
  }

  if (headerHints && headerHints.creditIdx !== null && headerHints.creditIdx < cells.length) {
    const creditCell = cells[headerHints.creditIdx] || '';
    const amount = parseVndCellToken(creditCell);
    if (!amount) return null;
    const desc =
      headerHints.descIdx !== null && cells[headerHints.descIdx]
        ? cells[headerHints.descIdx]
        : cells
            .filter(
              (_, idx) =>
                idx !== headerHints.creditIdx && idx !== headerHints.balanceIdx && idx !== headerHints.debitIdx
            )
            .join(' ');
    const timeCell = cells.find((c) => /\b\d{1,2}:\d{2}/.test(c)) || null;
    return { amount, description: desc.trim() || cells.join(' '), timeText: timeCell };
  }

  // Heuristic column extraction without header
  const numericCandidates: Array<{ idx: number; val: number; formatted: boolean }> = [];
  cells.forEach((cell, idx) => {
    const val = parseVndCellToken(cell);
    if (val !== null) {
      numericCandidates.push({ idx, val, formatted: /[.,]/.test(cell) });
    }
  });

  if (numericCandidates.length === 0) return null;

  // Prefer formatted numbers (e.g. 500,000 or 500.000) over bare integers
  const formatted = numericCandidates.filter((c) => c.formatted);
  const pool = formatted.length > 0 ? formatted : numericCandidates;

  // If 2+ money columns exist (e.g. [Credit, Balance]), exclude trailing significantly larger Balance column
  let chosen = pool[0];
  if (pool.length >= 2) {
    const last = pool[pool.length - 1];
    const prev = pool[pool.length - 2];
    if (last.val > prev.val * 3) {
      chosen = prev;
    } else {
      chosen = pool[0];
    }
  }

  const descCells = cells.filter((c, idx) => idx !== chosen.idx && c.length > 0);
  const longestDesc = descCells.reduce((best, cur) => (cur.length > best.length ? cur : best), '');
  const timeCell = cells.find((c) => /\b\d{1,2}:\d{2}/.test(c)) || null;
  return {
    amount: chosen.val,
    description: longestDesc || descCells.join(' ') || cells.join(' '),
    timeText: timeCell,
  };
}

function extractHintsFromDescription(desc: string): {
  branchHint: 'DT' | 'EP' | null;
  phoneHint: string | null;
  refHint: string | null;
} {
  const upper = normalizeAsciiLower(desc).toUpperCase();
  const hasDt = /\bDT\b|DE\s*THAM/.test(upper);
  const hasEp = /\bEP\b|ESTELLA/.test(upper);
  const branchHint: 'DT' | 'EP' | null = hasDt && !hasEp ? 'DT' : hasEp && !hasDt ? 'EP' : null;

  const phoneMatch = upper.match(/(?:^|\D)(\d{6,10})(?:\D|$)/g);
  let phoneHint: string | null = null;
  if (phoneMatch) {
    for (const raw of phoneMatch) {
      const digits = raw.replace(/\D/g, '');
      if (digits.length === 6 || (digits.length >= 9 && digits.startsWith('0'))) {
        phoneHint = digits.slice(-6);
        break;
      }
    }
  }

  const refMatch = upper.match(/\b(FT\d{6,}|SWEEP[-A-Z0-9]+|MOS-VIETQR-\d+-\d+)\b/);
  const refHint = refMatch ? refMatch[1] : null;
  return { branchHint, phoneHint, refHint };
}

function classifyBankCategory(desc: string, knownSweepRefs: string[]): StatementLineCategory {
  const norm = normalizeAsciiLower(desc);
  for (const ref of knownSweepRefs) {
    if (ref && norm.includes(normalizeAsciiLower(ref))) {
      return 'SWEEP';
    }
  }
  if (/\bsweep\b|nop\s*quy|nopquy|nop\s*tien\s*mat/.test(norm)) {
    return 'SWEEP';
  }
  if (/\bmpos\b|nextpay|vimo|thanh\s*toan\s*the|batch\s*pos/.test(norm)) {
    return 'MPOS_SETTLEMENT';
  }
  if (/hoc\s*phi|academy|hoan\s*tien|lai\s*tien\s*gui|lai\s*nhap\s*goc/.test(norm)) {
    return 'OTHER';
  }
  return 'SHOP_CUSTOMER';
}

export function parsePastedBankStatement(rawText: string, knownSweepRefs: string[] = []): ParsedStatementLine[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let headerHints: {
    creditIdx: number | null;
    debitIdx: number | null;
    balanceIdx: number | null;
    descIdx: number | null;
  } | null = null;
  const parsed: ParsedStatementLine[] = [];

  lines.forEach((line, idx) => {
    const cells = splitStatementCells(line);
    if (idx === 0 || !headerHints) {
      const maybeHeader = detectColumnHints(cells);
      if (maybeHeader) {
        headerHints = maybeHeader;
        return;
      }
    }
    if (isSummaryOrHeaderRow(cells)) return;

    const extracted = extractAmountAndDescFromCells(cells, headerHints);
    if (!extracted || extracted.amount <= 0) return;

    const hints = extractHintsFromDescription(extracted.description);
    const category = classifyBankCategory(extracted.description, knownSweepRefs);
    parsed.push({
      id: `bank-${idx}-${extracted.amount}`,
      rowIndex: idx + 1,
      rawLine: line,
      amount: extracted.amount,
      description: extracted.description,
      timeText: extracted.timeText,
      branchHint: hints.branchHint,
      phoneHint: hints.phoneHint,
      refHint: hints.refHint,
      category,
      excludedByDefault: category !== 'SHOP_CUSTOMER',
    });
  });

  return parsed;
}

export function parsePastedPosStatement(rawText: string): ParsedStatementLine[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let headerHints: {
    creditIdx: number | null;
    debitIdx: number | null;
    balanceIdx: number | null;
    descIdx: number | null;
  } | null = null;
  const parsed: ParsedStatementLine[] = [];

  lines.forEach((line, idx) => {
    const cells = splitStatementCells(line);
    if (idx === 0 || !headerHints) {
      const maybeHeader = detectColumnHints(cells);
      if (maybeHeader) {
        headerHints = maybeHeader;
        return;
      }
    }
    if (isSummaryOrHeaderRow(cells)) return;

    const extracted = extractAmountAndDescFromCells(cells, headerHints);
    if (!extracted || extracted.amount <= 0) return;

    const hints = extractHintsFromDescription(extracted.description);
    parsed.push({
      id: `pos-${idx}-${extracted.amount}`,
      rowIndex: idx + 1,
      rawLine: line,
      amount: extracted.amount,
      description: extracted.description,
      timeText: extracted.timeText,
      branchHint: hints.branchHint,
      phoneHint: hints.phoneHint,
      refHint: hints.refHint,
      category: 'SHOP_CUSTOMER',
      excludedByDefault: false,
    });
  });

  return parsed;
}

function getPhoneLast6(phone?: string | null): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 6) return null;
  return digits.slice(-6);
}

export function matchStatementWithOrders(
  activeLines: ParsedStatementLine[],
  orders: StatementMatchOrderInput[]
): StatementMatchResult {
  const matchedPairs: StatementMatchPair[] = [];
  const matchedOrderIds = new Set<number>();
  const matchedLineIds = new Set<string>();

  const tryMatchPass = (pass: 1 | 2 | 3) => {
    for (const line of activeLines) {
      if (matchedLineIds.has(line.id)) continue;
      const lineDescNorm = normalizeAsciiLower(line.description);

      const candidate = orders.find((o) => {
        if (matchedOrderIds.has(o.orderId)) return false;
        if (Math.round(o.amount) !== Math.round(line.amount)) return false;

        if (pass === 1) {
          const last6 = getPhoneLast6(o.customerPhone);
          const phoneMatch = Boolean(last6 && (line.phoneHint === last6 || lineDescNorm.includes(last6)));
          const orderDigits = String(o.orderNumber || '').replace(/\D/g, '');
          const orderMatch = Boolean(orderDigits.length >= 5 && lineDescNorm.includes(orderDigits));
          const txNorm = o.transactionId ? normalizeAsciiLower(o.transactionId) : '';
          const txMatch = Boolean(txNorm.length >= 6 && lineDescNorm.includes(txNorm));
          return phoneMatch || orderMatch || txMatch;
        }
        if (pass === 2) {
          return line.branchHint !== null && line.branchHint === o.storeCode;
        }
        return true;
      });

      if (candidate) {
        matchedLineIds.add(line.id);
        matchedOrderIds.add(candidate.orderId);
        matchedPairs.push({ lineId: line.id, orderId: candidate.orderId, pass });
      }
    }
  };

  tryMatchPass(1);
  tryMatchPass(2);
  tryMatchPass(3);

  const activeStatementTotal = activeLines.reduce((sum, l) => sum + l.amount, 0);
  const systemTotal = orders.reduce((sum, o) => sum + Math.round(o.amount), 0);

  return {
    matchedPairs,
    matchedOrderIds,
    matchedLineIds,
    unmatchedOrders: orders.filter((o) => !matchedOrderIds.has(o.orderId)),
    unmatchedStatementLines: activeLines.filter((l) => !matchedLineIds.has(l.id)),
    activeStatementTotal,
    systemTotal,
    deltaVnd: activeStatementTotal - systemTotal,
  };
}
