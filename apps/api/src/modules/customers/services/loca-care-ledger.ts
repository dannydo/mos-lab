import {
  normalizeComboDateYmd,
  type LocaCareLedgerEvent,
  type LocaCareLedgerPhase,
  type LocaCareNoteBalance,
  type LocaCareSourceNote,
  type LocaCareWalletReport,
  type LocaCareWalletSnapshot,
} from '@mos-lab/shared';

export interface LocaCareLedgerUnit {
  id: number;
  walletId: number;
  normal: number;
  refill: number;
  createdAt: string | null;
  usedAt: string | null;
  changedAt: string | null;
  cancelledAt: string | null;
  used: boolean;
  changed: boolean;
  cancelled: boolean;
  bookingId: number | null;
  serviceName: string | null;
  serviceType: string | null;
  bookingState: string | null;
}

export interface LocaCareWalletSource {
  id: number;
  serviceName: string;
  packageKey: string | null;
  serviceGroup: string;
  createdOn?: string | null;
  serviceId?: number;
  recorded: LocaCareWalletSnapshot;
}

const balanceLine =
  /^(CB|MD|MĐ)(?:\s+([^:\n]+?)\s*:|\s*:|\s+)\s*(?:(\d+)\s*N\s*)?(?:(\d+)\s*R\s*)?(?:[-–· ]*(?:HSD\s*)?(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4}))?\s*$/iu;

function normalizeLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** A structured note is evidence for exactly one wallet; free-form notes remain visible as source text. */
export function findNoteBalance(
  wallet: LocaCareWalletSource,
  wallets: LocaCareWalletSource[],
  notes: LocaCareSourceNote[]
): LocaCareNoteBalance | null {
  for (const note of notes) {
    const noteDay = note.createdAt ? normalizeComboDateYmd(new Date(note.createdAt)) : null;
    for (const line of note.text.split(/\r?\n/)) {
      const match = line.trim().match(balanceLine);
      if (!match || (match[3] == null && match[4] == null)) continue;
      const under = match[1].toUpperCase() !== 'CB';
      const descriptor = normalizeLabel(match[2] || '');
      const matching = wallets.filter((candidate) => {
        if (candidate.serviceGroup !== (under ? 'LashesUnder' : 'LashesTop')) return false;
        if (candidate.createdOn && (!noteDay || noteDay < candidate.createdOn)) return false;
        const label = normalizeLabel(candidate.serviceName + ' ' + (candidate.packageKey || ''));
        return descriptor ? (' ' + label + ' ').includes(' ' + descriptor + ' ') : true;
      });
      if (matching.length !== 1 || matching[0].id !== wallet.id) continue;

      const year = match[7]?.length === 2 ? '20' + match[7] : match[7];
      const date = year ? [year, match[6].padStart(2, '0'), match[5].padStart(2, '0')].join('-') : null;
      const normal = Number(match[3] || 0);
      const refill = Number(match[4] || 0);
      if (!Number.isSafeInteger(normal) || !Number.isSafeInteger(refill)) continue;
      const parsedDate = date ? new Date(date + 'T00:00:00.000Z') : null;
      const expiresOn =
        parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date
          ? date
          : null;
      return { normal, refill, expiresOn, source: note };
    }
  }
  return null;
}

function ledgerEvent(unit: LocaCareLedgerUnit, at: string, kind: LocaCareLedgerEvent['kind']): LocaCareLedgerEvent {
  const sign = kind === 'CREDIT' ? 1 : -1;
  return {
    id: kind + '-' + unit.id,
    at,
    kind,
    normalDelta: sign * unit.normal,
    refillDelta: sign * unit.refill,
    remaining: null,
    bookingId: kind === 'USE' ? unit.bookingId : null,
    sourceId: unit.id,
    serviceName: kind === 'USE' ? unit.serviceName : null,
    serviceType: kind === 'USE' ? unit.serviceType : null,
    bookingState: kind === 'USE' ? unit.bookingState : null,
  };
}

function replayLedger(units: LocaCareLedgerUnit[], truncated: boolean, recorded: LocaCareWalletSnapshot) {
  const events: LocaCareLedgerEvent[] = [];
  let complete = !truncated && (units.length > 0 || recorded.normal + recorded.refill === 0);
  for (const unit of units) {
    if (
      !Number.isSafeInteger(unit.normal) ||
      unit.normal < 0 ||
      !Number.isSafeInteger(unit.refill) ||
      unit.refill < 0
    ) {
      complete = false;
      continue;
    }
    if (unit.normal + unit.refill === 0) continue;
    if (unit.createdAt) events.push(ledgerEvent(unit, unit.createdAt, 'CREDIT'));
    else complete = false;

    const removals = [
      [unit.used || Boolean(unit.usedAt), unit.usedAt, 'USE'],
      [unit.changed || Boolean(unit.changedAt), unit.changedAt, 'CHANGE'],
      [unit.cancelled || Boolean(unit.cancelledAt), unit.cancelledAt, 'CANCEL'],
    ] as const;
    const recordedRemovals = removals.filter(([occurred]) => occurred);
    if (recordedRemovals.length > 1) complete = false;
    const removal = recordedRemovals.find(([, at]) => at != null);
    if (removal?.[1]) events.push(ledgerEvent(unit, removal[1], removal[2]));
    if (recordedRemovals.length && (!removal?.[1] || !unit.createdAt || removal[1] < unit.createdAt)) complete = false;
  }

  events.sort(
    (a, b) =>
      a.at.localeCompare(b.at) ||
      Number(b.kind === 'CREDIT') - Number(a.kind === 'CREDIT') ||
      Number(a.sourceId) - Number(b.sourceId)
  );
  const phases: LocaCareLedgerPhase[] = [];
  let normal = 0;
  let refill = 0;
  let phase: LocaCareLedgerPhase | undefined;
  for (const event of events) {
    normal += event.normalDelta;
    refill += event.refillDelta;
    if (normal < 0 || refill < 0) complete = false;
    if (!phase || (event.kind === 'CREDIT' && event.at.slice(0, 10) !== phase.startsAt.slice(0, 10))) {
      phase = { startsAt: event.at, events: [] };
      phases.push(phase);
    }
    // Legacy stores individual credit units. Coalesce identical credits so a package is one useful line.
    const previous = phase.events.at(-1);
    if (event.kind === 'CREDIT' && previous?.kind === 'CREDIT' && previous.at === event.at) {
      previous.normalDelta += event.normalDelta;
      previous.refillDelta += event.refillDelta;
      previous.sourceId = null;
      previous.remaining = { normal, refill };
    } else {
      phase.events.push({ ...event, remaining: { normal, refill } });
    }
  }
  if (!complete) for (const event of phases.flatMap((entry) => entry.events)) event.remaining = null;
  return { phases, ledgerRemaining: complete ? { normal, refill } : null };
}

export function buildLocaCareWalletReports(
  wallets: LocaCareWalletSource[],
  units: LocaCareLedgerUnit[],
  notes: LocaCareSourceNote[],
  truncated: boolean
): LocaCareWalletReport[] {
  const unitsByWallet = new Map<number, LocaCareLedgerUnit[]>();
  for (const unit of units) {
    const entries = unitsByWallet.get(unit.walletId) || [];
    entries.push(unit);
    unitsByWallet.set(unit.walletId, entries);
  }
  return wallets.map((source) => {
    const wallet = source;
    const { recorded } = wallet;
    const noteBalance = findNoteBalance(source, wallets, notes);
    const { phases, ledgerRemaining } = replayLedger(unitsByWallet.get(wallet.id) || [], truncated, recorded);
    const issues: LocaCareWalletReport['issues'] = [];
    if (!ledgerRemaining) issues.push('INCOMPLETE_LEDGER');
    else if (ledgerRemaining.normal !== recorded.normal || ledgerRemaining.refill !== recorded.refill) {
      issues.push('BALANCE_MISMATCH');
    }
    if (noteBalance && (noteBalance.normal !== recorded.normal || noteBalance.refill !== recorded.refill)) {
      issues.push('NOTE_MISMATCH');
    }
    if (noteBalance?.expiresOn && noteBalance.expiresOn !== recorded.expiresOn) issues.push('HSD_NOTE_MISMATCH');
    return { ...wallet, phases, ledgerRemaining, noteBalance, issues };
  });
}
