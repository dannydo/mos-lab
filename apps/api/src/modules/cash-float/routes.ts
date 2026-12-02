import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  canAccessIosConsultationApp,
  getVietnamDateYmd,
  type BankTransferWebhookPayload,
  type StaffCashFloatOverviewDto,
  type StaffCashFloatSettingsDto,
  type StaffCashLedgerPeriod,
} from '@mos-lab/shared';
import { requireAuth, requireRole, type JwtUserPayload } from '../../middlewares/auth.js';
import { CvlTrainingMentorshipService } from '../kpi/services/cvl-training-mentorship.service.js';
import { TeamService } from '../teams/team.service.js';
import {
  assertStoreScopeAllowed,
  createRequireCashFloatManagerHook,
  getRequestManagerScope,
} from './cash-float-access.helper.js';
import { listCashFloatChatSpaces } from './cash-float-chat-notify.service.js';
import {
  ensureStoreChangeSafeAccounts,
  getCashFloatSettings,
  updateCashFloatSettings,
  updateStoreChangeSafeBalance,
} from './cash-float-config.service.js';
import { buildCsvWithBom } from './cash-float-mappers.js';
import { listPosSlipAuditItems } from './cash-float-pos-audit.service.js';
import { runDailyCutoffSweeps, runOverdueEscalations, runSweepReminders } from './cash-float-scheduler.service.js';
import {
  createOrRefreshSweepRequest,
  getCashFloatProofDir,
  processBankTransferWebhook,
  rejectSweepRequest,
  settleSweepRequest,
  submitSweepProofImage,
} from './cash-float-sweep.service.js';
import {
  acceptStaffCashFloat,
  closeAndReturnStaffWallet,
  getActorCashFloatSummary,
  issueStaffCashWallet,
  mapLedgerRow,
  mapSweepRow,
  mapWalletRow,
  queryStaffWalletLedgersWithSummary,
  recordWalletAuditAdjustment,
} from './cash-float-wallet.service.js';

function verifyWebhookSecret(request: FastifyRequest): boolean {
  const configured = String(process.env.STAFF_CASH_WEBHOOK_SECRET || '').trim();
  if (!configured) return false;
  const headerAuth = String(request.headers.authorization || '').trim();
  const bearerToken = headerAuth.toLowerCase().startsWith('bearer ') ? headerAuth.slice(7).trim() : '';
  const apiKeyHeader = String(request.headers['x-webhook-secret'] || request.headers['x-api-key'] || '').trim();
  const incoming = apiKeyHeader || bearerToken;
  if (!incoming) return false;
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(incoming, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function handleRouteError(reply: FastifyReply, err: unknown) {
  const statusCode = Number((err as { statusCode?: number })?.statusCode || 500);
  const message = err instanceof Error ? err.message : 'Lỗi xử lý quỹ tiền mặt.';
  return reply.status(statusCode).send({ success: false, error: message });
}

async function getTodayActiveTrainingMenteeLegacyIds(fastify: FastifyInstance): Promise<number[]> {
  try {
    const todayVn = getVietnamDateYmd();
    const pairs = await CvlTrainingMentorshipService.getActivePairsForRange(fastify, todayVn, todayVn).catch(() => []);
    return Array.from(
      new Set(
        pairs
          .filter((p) => p.isActive && p.outcome !== 'RETURNED_TO_CV' && p.outcome !== 'GRADUATED')
          .map((p) => Number(p.menteeLegacyStaffId))
          .filter((id) => Number.isInteger(id) && id > 0)
      )
    );
  } catch {
    return [];
  }
}

async function canActorAccessSelfCashFloat(fastify: FastifyInstance, user: JwtUserPayload): Promise<boolean> {
  const staff = await fastify.prisma.crm.crmStaff
    .findUnique({
      where: { id: user.id },
      select: { legacyStaffId: true, role: true, isActive: true },
    })
    .catch(() => null);
  if (staff && staff.isActive === false) {
    return false;
  }
  const effectiveRole = staff?.role || user.role;
  const teamCodes = await TeamService.getActiveTeamCodesForStaff(fastify, user.id, staff?.legacyStaffId).catch(
    () => []
  );
  if (canAccessIosConsultationApp(effectiveRole, teamCodes)) {
    return true;
  }
  const numericLegacyId = Number(staff?.legacyStaffId || 0);
  if (numericLegacyId > 0) {
    const activeMenteeIds = await getTodayActiveTrainingMenteeLegacyIds(fastify);
    if (activeMenteeIds.includes(numericLegacyId)) {
      return true;
    }
  }
  return false;
}

export async function cashFloatRoutes(fastify: FastifyInstance) {
  // ── 1. Self-service endpoints for CC / CVL / CVLL on /ios-app ───────────
  fastify.get('/cash-float/my/wallet', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!(await canActorAccessSelfCashFloat(fastify, user))) {
      return reply.status(403).send({ success: false, error: 'Chỉ CC / CVL / CVLL / Admin được xem Ví Quỹ.' });
    }
    const rawPeriod = String((request.query as { period?: string })?.period || 'since_sweep');
    const period: StaffCashLedgerPeriod = rawPeriod === 'today' || rawPeriod === 'month' ? rawPeriod : 'since_sweep';

    const summary = await getActorCashFloatSummary(fastify.prisma.crm, { staffId: user.id });
    const wallet = summary.walletId
      ? await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { id: summary.walletId } })
      : null;
    const { ledgers, shiftSummary } = wallet
      ? await queryStaffWalletLedgersWithSummary(fastify.prisma.crm, wallet.id, summary.currentBalance, period)
      : {
          ledgers: [],
          shiftSummary: {
            period,
            cashOrderCount: 0,
            serviceCashTotal: 0,
            tipCashTotal: 0,
            totalCashInVnd: 0,
            totalSweepOutVnd: 0,
            currentBalance: 0,
          },
        };
    const sweeps = wallet
      ? await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
          where: { walletId: wallet.id },
          orderBy: { id: 'desc' },
          take: 50,
        })
      : [];
    return {
      success: true,
      summary,
      wallet: wallet ? mapWalletRow(wallet) : null,
      ledgers,
      shiftSummary,
      sweeps: sweeps.map(mapSweepRow),
    };
  });

  fastify.get('/cash-float/my/export.csv', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!(await canActorAccessSelfCashFloat(fastify, user))) {
      return reply.status(403).send({ success: false, error: 'Chỉ CC / CVL / CVLL / Admin được xuất sao kê quỹ.' });
    }
    const rawPeriod = String((request.query as { period?: string })?.period || 'month');
    const period: StaffCashLedgerPeriod = rawPeriod === 'today' || rawPeriod === 'since_sweep' ? rawPeriod : 'month';
    const wallet = await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { staffId: user.id } });
    if (!wallet) {
      return reply.status(404).send({ success: false, error: 'Bạn chưa có ví quỹ tiền mặt.' });
    }
    const { ledgers } = await queryStaffWalletLedgersWithSummary(
      fastify.prisma.crm,
      wallet.id,
      wallet.currentBalance,
      period
    );
    const csv = buildCsvWithBom(
      [
        'Thoi_Gian',
        'Ma_Don',
        'Khach_Hang',
        'Loai',
        'Tien_DV_TM',
        'Tien_Tip_TM',
        'Bien_Dong_VND',
        'So_Du_Sau_VND',
        'Ghi_Chu',
      ],
      ledgers.map((l) => [
        new Date(l.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        l.orderId ? `#${l.orderId}` : 'QUY',
        l.customerName || '',
        l.entryType,
        l.serviceCashAmount ?? '',
        l.tipCashAmount ?? '',
        l.amount,
        l.balanceAfter,
        l.note || '',
      ])
    );
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="sao-ke-quy-${wallet.staffId}-${period}.csv"`)
      .send(csv);
  });

  fastify.post('/cash-float/my/accept', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!(await canActorAccessSelfCashFloat(fastify, user))) {
      return reply.status(403).send({ success: false, error: 'Không có quyền xác nhận ví quỹ.' });
    }
    try {
      const wallet = await acceptStaffCashFloat(fastify, user.id, request.ip || 'unknown');
      return { success: true, wallet };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post('/cash-float/my/sweeps', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    if (!(await canActorAccessSelfCashFloat(fastify, user))) {
      return reply.status(403).send({ success: false, error: 'Không có quyền tạo lệnh nộp quỹ.' });
    }
    try {
      const wallet = await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { staffId: user.id } });
      if (!wallet) {
        return reply.status(404).send({ success: false, error: 'Bạn chưa được cấp ví quỹ tiền mặt.' });
      }
      const sweep = await createOrRefreshSweepRequest(fastify, wallet.id, 'EARLY_VOLUNTARY');
      return { success: true, sweep };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post('/cash-float/my/sweeps/:id/proof', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const { id } = request.params as { id: string };
    const body = request.body as { imageBase64?: string; submittedAmount?: number };
    try {
      const sweep = await submitSweepProofImage(fastify, {
        sweepId: Number(id),
        staffId: user.id,
        imageBase64: String(body?.imageBase64 || ''),
        submittedAmount: body?.submittedAmount,
      });
      return { success: true, sweep };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.get('/cash-float/proof/:filename', { preHandler: [requireAuth] }, async (request, reply) => {
    const { filename } = request.params as { filename: string };
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }
    try {
      const fileBuffer = await fs.readFile(path.join(getCashFloatProofDir(), filename));
      const ext = path.extname(filename).toLowerCase().replace('.', '');
      const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      return reply.header('Content-Type', contentType).send(fileBuffer);
    } catch {
      return reply.status(404).send({ error: 'Not found' });
    }
  });

  // ── 2. External Bank Transfer Webhook (SePay / Casso compatible) ────────
  fastify.post('/cash-float/webhooks/bank-transfer', async (request, reply) => {
    if (!verifyWebhookSecret(request)) {
      return reply.status(401).send({ success: false, error: 'Unauthorized webhook secret' });
    }
    try {
      const result = await processBankTransferWebhook(fastify, (request.body || {}) as BankTransferWebhookPayload);
      return { success: true, ...result };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  // ── 3. Branch Management (FM own store + Admin) & System Config (Admin-Only) ─
  const requireManagerScope = createRequireCashFloatManagerHook(fastify);
  const managerAccess = [requireAuth, requireManagerScope];
  const adminOnly = [requireAuth, requireRole('admin')];

  fastify.get('/cash-float/admin/overview', { preHandler: managerAccess }, async (request) => {
    const scope = getRequestManagerScope(request);
    const storeFilter = scope.restrictedStoreId ? { storeId: scope.restrictedStoreId } : undefined;
    const [wallets, openSweeps, safes] = await Promise.all([
      fastify.prisma.crm.crmStaffCashWallet.findMany({ where: storeFilter }),
      fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
        where: {
          status: { in: ['PENDING', 'AI_VERIFIED', 'NEEDS_REVIEW', 'REJECTED', 'OVERDUE'] },
          ...(storeFilter || {}),
        },
      }),
      ensureStoreChangeSafeAccounts(fastify),
    ]);

    const scopedSafes = scope.restrictedStoreId
      ? safes.filter((s) => !s.storeId || Number(s.storeId) === scope.restrictedStoreId)
      : safes;
    const activeWallets = wallets.filter((w) => w.status === 'ACTIVE');
    const overview: StaffCashFloatOverviewDto = {
      totalIssuedFloatVnd: activeWallets.reduce((s, w) => s + w.baseFloatAmount, 0),
      totalCashHeldVnd: activeWallets.reduce((s, w) => s + w.currentBalance, 0),
      totalExcessPendingVnd: activeWallets.reduce((s, w) => s + Math.max(0, w.currentBalance - w.baseFloatAmount), 0),
      activeWalletCount: activeWallets.length,
      pendingAcceptanceCount: wallets.filter((w) => w.status === 'PENDING_ACCEPTANCE').length,
      openSweepCount: openSweeps.length,
      aiVerifiedQueueCount: openSweeps.filter((s) => s.status === 'AI_VERIFIED').length,
      overdueSweepCount: openSweeps.filter((s) => s.status === 'OVERDUE').length,
      storeSafesCount: scopedSafes.length,
      totalStoreSafeBalanceVnd: scopedSafes.reduce((s, a) => s + Number(a.currentBalance || 0), 0),
    };
    return { success: true, overview, scope };
  });

  fastify.get('/cash-float/admin/wallets', { preHandler: managerAccess }, async (request) => {
    const scope = getRequestManagerScope(request);
    const activeMenteeLegacyIds = await getTodayActiveTrainingMenteeLegacyIds(fastify);
    const [wallets, eligibleStaff] = await Promise.all([
      fastify.prisma.crm.crmStaffCashWallet.findMany({
        where: scope.restrictedStoreId ? { storeId: scope.restrictedStoreId } : undefined,
        orderBy: [{ status: 'asc' }, { id: 'desc' }],
      }),
      fastify.prisma.crm.crmStaff.findMany({
        where: {
          isActive: true,
          OR: [
            { role: { in: ['cc', 'cv_plus', 'cv_plus_plus', 'consultant', 'admin', 'super_admin'] } },
            ...(activeMenteeLegacyIds.length > 0 ? [{ legacyStaffId: { in: activeMenteeLegacyIds } }] : []),
          ],
        },
        select: { id: true, displayName: true, role: true, legacyStaffId: true, staffCode: true },
        orderBy: { displayName: 'asc' },
      }),
    ]);
    return {
      success: true,
      wallets: wallets.map(mapWalletRow),
      eligibleStaff,
    };
  });

  fastify.get('/cash-float/admin/wallets/:id/ledger', { preHandler: managerAccess }, async (request, reply) => {
    const scope = getRequestManagerScope(request);
    const { id } = request.params as { id: string };
    const walletRow = await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { id: Number(id) } });
    if (walletRow) {
      try {
        assertStoreScopeAllowed(scope, walletRow.storeId);
      } catch (err) {
        return handleRouteError(reply, err);
      }
    }
    const ledgers = await fastify.prisma.crm.crmStaffCashLedger.findMany({
      where: { walletId: Number(id) },
      orderBy: { id: 'desc' },
      take: 100,
    });
    return { success: true, ledgers: ledgers.map(mapLedgerRow) };
  });

  fastify.post('/cash-float/admin/wallets/issue', { preHandler: managerAccess }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const scope = getRequestManagerScope(request);
    const body = request.body as { staffId: number; storeId?: number; baseFloatAmount?: number; notes?: string };
    try {
      const targetStoreId = !scope.isAdmin && scope.restrictedStoreId ? scope.restrictedStoreId : body.storeId;
      assertStoreScopeAllowed(scope, targetStoreId);
      const wallet = await issueStaffCashWallet(
        fastify,
        { ...body, storeId: targetStoreId },
        { id: user.id, displayName: user.displayName || user.username }
      );
      return { success: true, wallet };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post('/cash-float/admin/wallets/:id/audit-adjust', { preHandler: managerAccess }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const scope = getRequestManagerScope(request);
    const { id } = request.params as { id: string };
    const body = request.body as { deltaAmount: number; note: string };
    try {
      const existing = await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { id: Number(id) } });
      if (existing) assertStoreScopeAllowed(scope, existing.storeId);
      const wallet = await recordWalletAuditAdjustment(fastify, Number(id), body, {
        id: user.id,
        displayName: user.displayName || user.username,
      });
      return { success: true, wallet };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post('/cash-float/admin/wallets/:id/close', { preHandler: managerAccess }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const scope = getRequestManagerScope(request);
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { returnedAmount?: number; note?: string };
    try {
      const existing = await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { id: Number(id) } });
      if (existing) assertStoreScopeAllowed(scope, existing.storeId);
      const wallet = await closeAndReturnStaffWallet(fastify, Number(id), body, {
        id: user.id,
        displayName: user.displayName || user.username,
      });
      return { success: true, wallet };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.get('/cash-float/admin/sweeps', { preHandler: managerAccess }, async (request) => {
    const scope = getRequestManagerScope(request);
    const query = request.query as { status?: string };
    const statusFilter = String(query?.status || '').trim();
    const sweeps = await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
      where: {
        ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        ...(scope.restrictedStoreId ? { storeId: scope.restrictedStoreId } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });
    return { success: true, sweeps: sweeps.map(mapSweepRow) };
  });

  fastify.post('/cash-float/admin/sweeps/:id/approve', { preHandler: managerAccess }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const scope = getRequestManagerScope(request);
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { submittedAmount?: number };
    try {
      const existing = await fastify.prisma.crm.crmStaffCashSweepRequest.findUnique({ where: { id: Number(id) } });
      if (existing) assertStoreScopeAllowed(scope, existing.storeId);
      const sweep = await settleSweepRequest(fastify, {
        sweepId: Number(id),
        mode: 'APPROVED',
        actor: { id: user.id, displayName: user.displayName || user.username },
        submittedAmount: body.submittedAmount,
      });
      return { success: true, sweep };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.post('/cash-float/admin/sweeps/batch-approve', { preHandler: managerAccess }, async (request) => {
    const user = request.user as JwtUserPayload;
    const scope = getRequestManagerScope(request);
    const body = (request.body || {}) as { sweepIds?: number[] };
    const storeFilter = scope.restrictedStoreId ? { storeId: scope.restrictedStoreId } : {};
    const targetSweeps =
      Array.isArray(body.sweepIds) && body.sweepIds.length > 0
        ? await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
            where: { id: { in: body.sweepIds.map(Number) }, status: 'AI_VERIFIED', ...storeFilter },
          })
        : await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
            where: { status: 'AI_VERIFIED', ...storeFilter },
          });

    const settled = [];
    for (const s of targetSweeps) {
      settled.push(
        await settleSweepRequest(fastify, {
          sweepId: s.id,
          mode: 'APPROVED',
          actor: { id: user.id, displayName: user.displayName || user.username },
        })
      );
    }
    return { success: true, approvedCount: settled.length, sweeps: settled };
  });

  fastify.post('/cash-float/admin/sweeps/:id/reject', { preHandler: managerAccess }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    const scope = getRequestManagerScope(request);
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { reason: string };
    try {
      const existing = await fastify.prisma.crm.crmStaffCashSweepRequest.findUnique({ where: { id: Number(id) } });
      if (existing) assertStoreScopeAllowed(scope, existing.storeId);
      const sweep = await rejectSweepRequest(fastify, Number(id), body.reason, {
        id: user.id,
        displayName: user.displayName || user.username,
      });
      return { success: true, sweep };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.get('/cash-float/admin/sweeps/export.csv', { preHandler: managerAccess }, async (request, reply) => {
    const scope = getRequestManagerScope(request);
    const monthParam = String((request.query as { month?: string })?.month || '').trim();
    let dateRangeFilter: { gte: Date; lt: Date } | undefined;
    if (/^\d{4}-\d{2}$/.test(monthParam)) {
      const [y, m] = monthParam.split('-').map(Number);
      dateRangeFilter = {
        gte: new Date(Date.UTC(y, m - 1, 1, -7, 0, 0, 0)),
        lt: new Date(Date.UTC(y, m, 1, -7, 0, 0, 0)),
      };
    }
    const sweeps = await fastify.prisma.crm.crmStaffCashSweepRequest.findMany({
      where: {
        ...(dateRangeFilter ? { createdAt: dateRangeFilter } : {}),
        ...(scope.restrictedStoreId ? { storeId: scope.restrictedStoreId } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 1000,
    });
    const csv = buildCsvWithBom(
      [
        'Ngay_Tao',
        'Ma_Tham_Chieu',
        'Nhan_Su',
        'Chi_Nhanh',
        'So_Tien_Yeu_Cau',
        'So_Tien_Thuc_Nop',
        'Trang_Thai',
        'Ma_GD_Bank',
        'Nguoi_Duyet',
        'Gio_Duyet',
        'Link_Anh_Bill',
      ],
      sweeps.map((s) => [
        new Date(s.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        s.referenceCode,
        s.staffName,
        s.storeId || '',
        s.requiredAmount,
        s.submittedAmount ?? '',
        s.status,
        s.bankTransactionRef || '',
        s.verifiedByStaffName || '',
        s.verifiedAt ? new Date(s.verifiedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '',
        s.proofImageUrl || '',
      ])
    );
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="doi-soat-nop-quy-${monthParam || 'all'}.csv"`)
      .send(csv);
  });

  fastify.get('/cash-float/admin/settings', { preHandler: adminOnly }, async () => {
    const [settings, bankAccounts, chatSpaces] = await Promise.all([
      getCashFloatSettings(fastify),
      fastify.prisma.crm.crmCashAccount.findMany({
        where: { accountType: 'BANK', isActive: true },
        orderBy: { id: 'asc' },
      }),
      listCashFloatChatSpaces(fastify),
    ]);
    return { success: true, settings, bankAccounts, chatSpaces };
  });

  fastify.put('/cash-float/admin/settings', { preHandler: adminOnly }, async (request) => {
    const body = (request.body || {}) as Partial<StaffCashFloatSettingsDto>;
    const settings = await updateCashFloatSettings(fastify, body);
    return { success: true, settings };
  });

  fastify.get('/cash-float/admin/store-safes', { preHandler: managerAccess }, async (request) => {
    const scope = getRequestManagerScope(request);
    const safes = await ensureStoreChangeSafeAccounts(fastify);
    const filtered = scope.restrictedStoreId
      ? safes.filter((s) => !s.storeId || Number(s.storeId) === scope.restrictedStoreId)
      : safes;
    return { success: true, safes: filtered };
  });

  fastify.put('/cash-float/admin/store-safes/:accountId', { preHandler: managerAccess }, async (request, reply) => {
    const scope = getRequestManagerScope(request);
    const { accountId } = request.params as { accountId: string };
    const body = (request.body || {}) as { currentBalance: number; notes?: string };
    try {
      const existing = await fastify.prisma.crm.crmCashAccount.findUnique({ where: { id: Number(accountId) } });
      if (existing) assertStoreScopeAllowed(scope, existing.storeId);
      const safe = await updateStoreChangeSafeBalance(fastify, Number(accountId), body);
      return { success: true, safe };
    } catch (err) {
      return handleRouteError(reply, err);
    }
  });

  fastify.get('/cash-float/admin/pos-audit', { preHandler: managerAccess }, async (request) => {
    const scope = getRequestManagerScope(request);
    const query = request.query as { date?: string; storeId?: string };
    const items = await listPosSlipAuditItems(fastify, {
      date: query?.date,
      storeId: scope.restrictedStoreId ?? (query?.storeId ? Number(query.storeId) : undefined),
    });
    return { success: true, items };
  });

  fastify.post('/cash-float/admin/scheduler/run', { preHandler: adminOnly }, async (request) => {
    const body = (request.body || {}) as { job?: 'cutoff' | 'reminders' | 'overdue' | 'all' };
    const job = body?.job || 'all';
    const result: Record<string, unknown> = {};
    if (job === 'cutoff' || job === 'all') {
      result.cutoff = await runDailyCutoffSweeps(fastify);
    }
    if (job === 'reminders' || job === 'all') {
      result.reminders = await runSweepReminders(fastify);
    }
    if (job === 'overdue' || job === 'all') {
      result.overdue = await runOverdueEscalations(fastify);
    }
    return { success: true, result };
  });
}
