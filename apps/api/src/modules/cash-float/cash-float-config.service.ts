import type { FastifyInstance } from 'fastify';
import {
  CASH_FLOAT_EXCESS_TRIGGER_VND,
  CC_BASE_FLOAT_VND,
  CVL_BASE_FLOAT_VND,
  STORE_CHANGE_SAFE_TARGET_VND,
  type CashAccount,
  type StaffCashFloatSettingsDto,
} from '@mos-lab/shared';
import { mapCashAccount } from '../cash-flow/service/cash-flow-mappers.js';

export const STAFF_CASH_FLOAT_SETTINGS_KEY = 'STAFF_CASH_FLOAT_SETTINGS';

export const DEFAULT_STAFF_CASH_FLOAT_SETTINGS: StaffCashFloatSettingsDto = {
  targetBankAccountId: null,
  targetBankCode: 'VCB',
  targetAccountNumber: '1024731897',
  targetAccountName: 'WINGS LASHES',
  ccBaseFloatAmount: CC_BASE_FLOAT_VND,
  cvlBaseFloatAmount: CVL_BASE_FLOAT_VND,
  excessTriggerAmount: CASH_FLOAT_EXCESS_TRIGGER_VND,
  storeChangeSafeTarget: STORE_CHANGE_SAFE_TARGET_VND,
  webhookEnabled: false,
  proofChatSpaceId: null,
};

/** Resolve Bank BIN / short code suitable for img.vietqr.io URLs. */
export function normalizeVietQrBankCode(bankName?: string | null): string {
  const raw = String(bankName || '')
    .trim()
    .toUpperCase();
  if (!raw) return 'VCB';
  if (raw.includes('VIETCOM') || raw === 'VCB') return 'VCB';
  if (raw.includes('TECHCOM') || raw === 'TCB') return 'TCB';
  if (raw.includes('MB') || raw.includes('QUAN DOI')) return 'MB';
  if (raw.includes('ACB')) return 'ACB';
  if (raw.includes('BIDV')) return 'BIDV';
  if (raw.includes('VIETIN') || raw === 'CTG') return 'ICB';
  if (raw.includes('VPBANK') || raw === 'VPB') return 'VPB';
  if (raw.includes('TPBANK') || raw === 'TPB') return 'TPB';
  if (raw.includes('SACOM') || raw === 'STB') return 'STB';
  return raw.replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'VCB';
}

export function buildDynamicVietQrUrl(params: {
  bankCode?: string | null;
  accountNumber?: string | null;
  accountName?: string | null;
  amount: number;
  referenceCode: string;
}): string {
  const bankCode = normalizeVietQrBankCode(params.bankCode);
  const accountNo = String(params.accountNumber || DEFAULT_STAFF_CASH_FLOAT_SETTINGS.targetAccountNumber).trim();
  const accountName = String(params.accountName || DEFAULT_STAFF_CASH_FLOAT_SETTINGS.targetAccountName).trim();
  const safeAmount = Math.max(0, Math.round(Number(params.amount || 0)));
  return `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNo)}-compact2.png?amount=${safeAmount}&addInfo=${encodeURIComponent(params.referenceCode)}&accountName=${encodeURIComponent(accountName)}`;
}

export async function getCashFloatSettings(fastify: FastifyInstance): Promise<StaffCashFloatSettingsDto> {
  const row = await fastify.prisma.crm.crmConfig.findUnique({
    where: { key: STAFF_CASH_FLOAT_SETTINGS_KEY },
  });

  let parsed: Partial<StaffCashFloatSettingsDto> = {};
  if (row?.value) {
    try {
      parsed = JSON.parse(row.value) as Partial<StaffCashFloatSettingsDto>;
    } catch {
      parsed = {};
    }
  }

  let linkedAccount: {
    id: number;
    bankName: string | null;
    accountNumber: string | null;
    name: string;
  } | null = null;

  if (parsed.targetBankAccountId) {
    linkedAccount = await fastify.prisma.crm.crmCashAccount.findUnique({
      where: { id: Number(parsed.targetBankAccountId) },
      select: { id: true, bankName: true, accountNumber: true, name: true },
    });
  } else {
    linkedAccount = await fastify.prisma.crm.crmCashAccount.findFirst({
      where: { accountType: 'BANK', isActive: true },
      orderBy: { id: 'asc' },
      select: { id: true, bankName: true, accountNumber: true, name: true },
    });
  }

  return {
    targetBankAccountId: linkedAccount?.id ?? parsed.targetBankAccountId ?? null,
    targetBankCode:
      parsed.targetBankCode ||
      normalizeVietQrBankCode(linkedAccount?.bankName) ||
      DEFAULT_STAFF_CASH_FLOAT_SETTINGS.targetBankCode,
    targetAccountNumber:
      String(parsed.targetAccountNumber || linkedAccount?.accountNumber || '').trim() ||
      DEFAULT_STAFF_CASH_FLOAT_SETTINGS.targetAccountNumber,
    targetAccountName:
      String(parsed.targetAccountName || linkedAccount?.name || '').trim() ||
      DEFAULT_STAFF_CASH_FLOAT_SETTINGS.targetAccountName,
    ccBaseFloatAmount: Math.max(
      100_000,
      Math.round(Number(parsed.ccBaseFloatAmount || DEFAULT_STAFF_CASH_FLOAT_SETTINGS.ccBaseFloatAmount))
    ),
    cvlBaseFloatAmount: Math.max(
      100_000,
      Math.round(Number(parsed.cvlBaseFloatAmount || DEFAULT_STAFF_CASH_FLOAT_SETTINGS.cvlBaseFloatAmount))
    ),
    excessTriggerAmount: Math.max(
      100_000,
      Math.round(Number(parsed.excessTriggerAmount || DEFAULT_STAFF_CASH_FLOAT_SETTINGS.excessTriggerAmount))
    ),
    storeChangeSafeTarget: Math.max(
      100_000,
      Math.round(Number(parsed.storeChangeSafeTarget || DEFAULT_STAFF_CASH_FLOAT_SETTINGS.storeChangeSafeTarget))
    ),
    webhookEnabled: Boolean(parsed.webhookEnabled),
    proofChatSpaceId: parsed.proofChatSpaceId ? String(parsed.proofChatSpaceId).trim() : null,
  };
}

export async function updateCashFloatSettings(
  fastify: FastifyInstance,
  patch: Partial<StaffCashFloatSettingsDto>
): Promise<StaffCashFloatSettingsDto> {
  const current = await getCashFloatSettings(fastify);
  let resolvedAccount: {
    id: number;
    bankName: string | null;
    accountNumber: string | null;
    name: string;
  } | null = null;

  const nextTargetAccountId =
    patch.targetBankAccountId !== undefined ? patch.targetBankAccountId : current.targetBankAccountId;
  if (nextTargetAccountId) {
    resolvedAccount = await fastify.prisma.crm.crmCashAccount.findUnique({
      where: { id: Number(nextTargetAccountId) },
      select: { id: true, bankName: true, accountNumber: true, name: true },
    });
  }

  const next: StaffCashFloatSettingsDto = {
    targetBankAccountId: resolvedAccount?.id ?? nextTargetAccountId ?? null,
    targetBankCode:
      patch.targetBankCode !== undefined
        ? normalizeVietQrBankCode(patch.targetBankCode)
        : resolvedAccount
          ? normalizeVietQrBankCode(resolvedAccount.bankName)
          : current.targetBankCode,
    targetAccountNumber:
      patch.targetAccountNumber !== undefined
        ? String(patch.targetAccountNumber || '').trim() || current.targetAccountNumber
        : resolvedAccount?.accountNumber?.trim() || current.targetAccountNumber,
    targetAccountName:
      patch.targetAccountName !== undefined
        ? String(patch.targetAccountName || '').trim() || current.targetAccountName
        : resolvedAccount?.name?.trim() || current.targetAccountName,
    ccBaseFloatAmount:
      patch.ccBaseFloatAmount !== undefined
        ? Math.max(100_000, Math.round(Number(patch.ccBaseFloatAmount)))
        : current.ccBaseFloatAmount,
    cvlBaseFloatAmount:
      patch.cvlBaseFloatAmount !== undefined
        ? Math.max(100_000, Math.round(Number(patch.cvlBaseFloatAmount)))
        : current.cvlBaseFloatAmount,
    excessTriggerAmount:
      patch.excessTriggerAmount !== undefined
        ? Math.max(100_000, Math.round(Number(patch.excessTriggerAmount)))
        : current.excessTriggerAmount,
    storeChangeSafeTarget:
      patch.storeChangeSafeTarget !== undefined
        ? Math.max(100_000, Math.round(Number(patch.storeChangeSafeTarget)))
        : current.storeChangeSafeTarget,
    webhookEnabled: patch.webhookEnabled !== undefined ? Boolean(patch.webhookEnabled) : current.webhookEnabled,
    proofChatSpaceId:
      patch.proofChatSpaceId !== undefined
        ? patch.proofChatSpaceId
          ? String(patch.proofChatSpaceId).trim()
          : null
        : (current.proofChatSpaceId ?? null),
  };

  await fastify.prisma.crm.crmConfig.upsert({
    where: { key: STAFF_CASH_FLOAT_SETTINGS_KEY },
    create: { key: STAFF_CASH_FLOAT_SETTINGS_KEY, value: JSON.stringify(next) },
    update: { value: JSON.stringify(next) },
  });

  return next;
}

/**
 * Ensures each active salon store has a fixed 1.000.000đ Change Safe account (`STORE_CHANGE_SAFE_<storeId>`)
 * inside `crm_cash_accounts` for coin/bill change exchange.
 */
export async function ensureStoreChangeSafeAccounts(fastify: FastifyInstance): Promise<CashAccount[]> {
  const settings = await getCashFloatSettings(fastify);
  const target = settings.storeChangeSafeTarget;

  const stores = await fastify.prisma.crm.crmStore.findMany({
    where: { isActive: true },
    orderBy: { id: 'asc' },
    select: { id: true, name: true, code: true },
  });

  const storeTargets =
    stores.length > 0
      ? stores
      : [
          { id: 5, name: 'Quận 3 (Lê Quý Đôn)', code: 'Q3' },
          { id: 6, name: 'Quận 1 (Đề Thám)', code: 'Q1' },
        ];

  for (const store of storeTargets) {
    const code = `STORE_CHANGE_SAFE_${store.id}`;
    const existing = await fastify.prisma.crm.crmCashAccount.findUnique({ where: { code } });
    if (!existing) {
      await fastify.prisma.crm.crmCashAccount.create({
        data: {
          code,
          name: `Két tổng đổi tiền lẻ — ${store.name}`,
          accountType: 'CASH',
          storeId: store.id,
          initialBalance: target,
          currentBalance: target,
          minSafetyThreshold: target,
          isActive: true,
          notes: 'Két tổng cố định 1.000.000đ/chi nhánh dùng đổi tiền lẻ 1-đổi-1 cho CC/CVL/CVLL.',
        },
      });
    }
  }

  const safes = await fastify.prisma.crm.crmCashAccount.findMany({
    where: { code: { startsWith: 'STORE_CHANGE_SAFE_' }, isActive: true },
    orderBy: { storeId: 'asc' },
  });

  const storeNameById = new Map(storeTargets.map((s) => [s.id, s.name]));
  return safes.map((a) => ({
    ...mapCashAccount(a),
    storeName: a.storeId ? storeNameById.get(a.storeId) || null : null,
  }));
}

export async function updateStoreChangeSafeBalance(
  fastify: FastifyInstance,
  accountId: number,
  data: { currentBalance: number; notes?: string }
): Promise<CashAccount> {
  const existing = await fastify.prisma.crm.crmCashAccount.findUnique({ where: { id: accountId } });
  if (!existing || !existing.code.startsWith('STORE_CHANGE_SAFE_')) {
    throw Object.assign(new Error('Không tìm thấy Két tổng đổi tiền lẻ của chi nhánh.'), { statusCode: 404 });
  }
  const updated = await fastify.prisma.crm.crmCashAccount.update({
    where: { id: accountId },
    data: {
      currentBalance: Math.max(0, Math.round(Number(data.currentBalance))),
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
    },
  });
  return mapCashAccount(updated);
}
