import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  buildCashSweepReferenceCode,
  type BankTransferWebhookPayload,
  type StaffCashSweepRequestDto,
  type StaffCashSweepTriggerType,
} from '@mos-lab/shared';
import { getCashFloatSettings } from './cash-float-config.service.js';
import {
  notifyApproversProofUploaded,
  sendCashFloatChatDm,
  sendCashFloatSpaceBroadcast,
} from './cash-float-chat-notify.service.js';
import { type GeminiVisionCaller, verifyTransferProofWithGemini } from './cash-float-ocr.service.js';
import { formatVnYmd, mapSweepRow } from './cash-float-wallet.service.js';

const OPEN_SWEEP_STATUSES = ['PENDING', 'AI_VERIFIED', 'NEEDS_REVIEW', 'REJECTED', 'OVERDUE'];
const SETTLED_SWEEP_STATUSES = new Set(['APPROVED', 'AUTO_MATCHED', 'CANCELLED']);

export function getCashFloatProofDir(): string {
  return process.env.NODE_ENV === 'production'
    ? '/home/web/mos-data/cash-float-proofs'
    : path.resolve(process.cwd(), 'uploads/cash-float');
}

export function computeNextDay2100VnAsDate(now: Date = new Date()): Date {
  const vnYmd = formatVnYmd(now);
  const [y, m, d] = vnYmd.split('-').map(Number);
  // T+1 at 21:00 UTC+7 == T+1 at 14:00 UTC
  return new Date(Date.UTC(y, m - 1, d + 1, 14, 0, 0, 0));
}

function decodeBase64ProofImage(rawInput: string): { buffer: Buffer; ext: string; mimeType: string } {
  const trimmed = String(rawInput || '').trim();
  const dataUriMatch = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  if (!dataUriMatch) {
    throw Object.assign(new Error('Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPEG, PNG, WEBP).'), { statusCode: 400 });
  }
  const rawExt = dataUriMatch[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const buffer = Buffer.from(dataUriMatch[2], 'base64');
  if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
    throw Object.assign(new Error('Dung lượng ảnh phải từ 1 byte đến 8MB.'), { statusCode: 400 });
  }
  return { buffer, ext, mimeType };
}

export async function createOrRefreshSweepRequest(
  fastify: FastifyInstance,
  walletId: number,
  triggerType: StaffCashSweepTriggerType,
  now: Date = new Date()
): Promise<StaffCashSweepRequestDto> {
  const wallet = await fastify.prisma.crm.crmStaffCashWallet.findUnique({ where: { id: walletId } });
  if (!wallet || wallet.status !== 'ACTIVE') {
    throw Object.assign(new Error('Ví quỹ tiền mặt chưa ở trạng thái hoạt động.'), { statusCode: 400 });
  }

  const requiredAmount = Math.max(0, wallet.currentBalance - wallet.baseFloatAmount);
  if (requiredAmount <= 0) {
    throw Object.assign(new Error('Số dư hiện tại không có phần dư cần nộp về công ty.'), { statusCode: 400 });
  }

  const existingOpen = await fastify.prisma.crm.crmStaffCashSweepRequest.findFirst({
    where: {
      walletId: wallet.id,
      status: { in: OPEN_SWEEP_STATUSES },
    },
    orderBy: { id: 'desc' },
  });

  if (existingOpen) {
    if (
      (existingOpen.status === 'PENDING' || existingOpen.status === 'OVERDUE') &&
      existingOpen.requiredAmount !== requiredAmount
    ) {
      const updated = await fastify.prisma.crm.crmStaffCashSweepRequest.update({
        where: { id: existingOpen.id },
        data: {
          snapshotBalance: wallet.currentBalance,
          requiredAmount,
        },
      });
      return mapSweepRow(updated);
    }
    return mapSweepRow(existingOpen);
  }

  const settings = await getCashFloatSettings(fastify);
  const vnYmd = formatVnYmd(now);
  const dueAt = computeNextDay2100VnAsDate(now);
  const codeBase = wallet.staffCode || `NV${wallet.legacyStaffId || wallet.staffId}`;

  let seq = 1;
  let referenceCode = buildCashSweepReferenceCode(codeBase, vnYmd, seq);
  while (
    await fastify.prisma.crm.crmStaffCashSweepRequest.findUnique({
      where: { referenceCode },
      select: { id: true },
    })
  ) {
    seq += 1;
    referenceCode = buildCashSweepReferenceCode(codeBase, vnYmd, seq);
  }

  const created = await fastify.prisma.crm.crmStaffCashSweepRequest.create({
    data: {
      walletId: wallet.id,
      staffId: wallet.staffId,
      staffName: wallet.staffName,
      storeId: wallet.storeId,
      triggerType,
      referenceCode,
      targetBankAccountId: settings.targetBankAccountId,
      targetBankCode: settings.targetBankCode,
      targetAccountNumber: settings.targetAccountNumber,
      targetAccountName: settings.targetAccountName,
      snapshotBalance: wallet.currentBalance,
      requiredAmount,
      dueAt,
      status: 'PENDING',
    },
  });

  return mapSweepRow(created);
}

export async function submitSweepProofImage(
  fastify: FastifyInstance,
  params: {
    sweepId: number;
    staffId: number;
    imageBase64: string;
    submittedAmount?: number;
  },
  deps?: { ocrCaller?: GeminiVisionCaller; skipFileWrite?: boolean }
): Promise<StaffCashSweepRequestDto> {
  const sweep = await fastify.prisma.crm.crmStaffCashSweepRequest.findUnique({ where: { id: params.sweepId } });
  if (!sweep) {
    throw Object.assign(new Error('Không tìm thấy lệnh nộp quỹ.'), { statusCode: 404 });
  }
  if (sweep.staffId !== params.staffId) {
    throw Object.assign(new Error('Bạn không có quyền nộp chứng từ cho lệnh của nhân sự khác.'), { statusCode: 403 });
  }
  if (SETTLED_SWEEP_STATUSES.has(sweep.status)) {
    throw Object.assign(new Error('Lệnh nộp quỹ này đã được đối soát xong.'), { statusCode: 409 });
  }

  const { buffer, ext, mimeType } = decodeBase64ProofImage(params.imageBase64);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  const duplicatePhoto = await fastify.prisma.crm.crmStaffCashSweepRequest.findFirst({
    where: {
      proofImageSha256: sha256,
      id: { not: sweep.id },
      status: { notIn: ['REJECTED', 'CANCELLED'] },
    },
    select: { id: true, referenceCode: true },
  });
  if (duplicatePhoto) {
    throw Object.assign(
      new Error(
        `Ảnh biên lai này đã được sử dụng cho lệnh ${duplicatePhoto.referenceCode}. Vui lòng không nộp trùng ảnh cũ.`
      ),
      { statusCode: 409 }
    );
  }

  let proofImageUrl = `/api/cash-float/proof/${sweep.id}_${Date.now()}.${ext}`;
  if (!deps?.skipFileWrite) {
    const filename = `${sweep.id}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const dir = getCashFloatProofDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, filename), buffer);
    proofImageUrl = `/api/cash-float/proof/${filename}`;
  }

  const aiResult = await verifyTransferProofWithGemini(
    {
      imageBuffer: buffer,
      mimeType,
      expectedAccountNumber: sweep.targetAccountNumber || '',
      expectedAmount: sweep.requiredAmount,
      expectedReferenceCode: sweep.referenceCode,
    },
    deps?.ocrCaller
  );

  const txRef = aiResult.transactionRef ? String(aiResult.transactionRef).trim() : null;
  if (txRef) {
    const dupRef = await fastify.prisma.crm.crmStaffCashSweepRequest.findFirst({
      where: {
        bankTransactionRef: txRef,
        id: { not: sweep.id },
      },
      select: { id: true, referenceCode: true },
    });
    if (dupRef) {
      throw Object.assign(
        new Error(`Mã giao dịch ngân hàng ${txRef} đã được sử dụng cho lệnh ${dupRef.referenceCode}.`),
        { statusCode: 409 }
      );
    }
  }

  const nextStatus = aiResult.verified ? 'AI_VERIFIED' : 'NEEDS_REVIEW';
  const submittedAmount = Math.round(Number(params.submittedAmount || aiResult.amountVnd || sweep.requiredAmount));

  const updated = await fastify.prisma.crm.crmStaffCashSweepRequest.update({
    where: { id: sweep.id },
    data: {
      proofImageUrl,
      proofImageSha256: sha256,
      bankTransactionRef: txRef || undefined,
      submittedAmount,
      aiVerificationJson: JSON.parse(JSON.stringify(aiResult)),
      status: nextStatus,
      rejectionReason: null,
    },
  });

  const settings = await getCashFloatSettings(fastify);
  const aiSummaryLabel = aiResult.verified
    ? 'AI OCR khớp 4/4 tiêu chí (sẵn sàng Duyệt 1 chạm)'
    : `Cần đối soát thêm (${aiResult.notes || aiResult.fallbackReason || 'kiểm tra app ngân hàng'})`;
  await notifyApproversProofUploaded(fastify, {
    proofChatSpaceId: settings.proofChatSpaceId,
    text: `📸 **Biên lai nộp quỹ mới** từ **${sweep.staffName}** · **${sweep.requiredAmount.toLocaleString('vi-VN')}đ**\n• Mã tham chiếu: \`${sweep.referenceCode}\`\n• AI đối soát: ${aiSummaryLabel}\n• Chứng từ: ${proofImageUrl}\n• Duyệt ngay: /dashboard/finance/cash-float`,
  });

  return mapSweepRow(updated);
}

export async function settleSweepRequest(
  fastify: FastifyInstance,
  params: {
    sweepId: number;
    mode: 'APPROVED' | 'AUTO_MATCHED';
    actor: { id: number; displayName: string };
    bankTransactionRef?: string | null;
    submittedAmount?: number;
  }
): Promise<StaffCashSweepRequestDto> {
  const { sweepId, mode, actor } = params;
  const result = await fastify.prisma.crm.$transaction(async (tx) => {
    const sweep = await tx.crmStaffCashSweepRequest.findUnique({ where: { id: sweepId } });
    if (!sweep) {
      throw Object.assign(new Error('Không tìm thấy lệnh nộp quỹ.'), { statusCode: 404 });
    }
    if (sweep.status === 'APPROVED' || sweep.status === 'AUTO_MATCHED') {
      return sweep;
    }
    if (sweep.status === 'CANCELLED') {
      throw Object.assign(new Error('Lệnh nộp quỹ này đã bị hủy.'), { statusCode: 400 });
    }

    const wallet = await tx.crmStaffCashWallet.findUnique({ where: { id: sweep.walletId } });
    if (!wallet) {
      throw Object.assign(new Error('Không tìm thấy ví quỹ của nhân sự.'), { statusCode: 404 });
    }

    const settledAmount = Math.max(0, Math.round(Number(params.submittedAmount ?? sweep.requiredAmount)));
    const idempotencyKey = `SWEEP_REMITTANCE:${sweep.id}`;
    const existingLedger = await tx.crmStaffCashLedger.findUnique({ where: { idempotencyKey } });
    const now = new Date();

    if (!existingLedger) {
      const cf = await tx.crmCashFlowEntry.create({
        data: {
          flowType: 'INFLOW',
          category: 'STAFF_CASH_REMITTANCE',
          title: `Nộp quỹ tiền mặt từ ${wallet.staffName} (${settledAmount.toLocaleString('vi-VN')}đ)`,
          description: `Mã tham chiếu ${sweep.referenceCode}${params.bankTransactionRef || sweep.bankTransactionRef ? ` · Mã GD ${params.bankTransactionRef || sweep.bankTransactionRef}` : ''}`,
          amount: settledAmount,
          hasVat: false,
          vatRate: 0,
          vatAmount: 0,
          totalAmount: settledAmount,
          priority: 'HIGH',
          status: 'COLLECTED',
          expectedDate: new Date(`${formatVnYmd(now)}T00:00:00.000Z`),
          actualDate: new Date(`${formatVnYmd(now)}T00:00:00.000Z`),
          accountId: sweep.targetBankAccountId,
          storeId: sweep.storeId,
          paymentMethod: 'BANK_TRANSFER',
          sourceRef: sweep.referenceCode,
          attachmentUrl: sweep.proofImageUrl || null,
          createdByStaffId: sweep.staffId,
          createdByName: sweep.staffName,
          approvedByStaffId: actor.id,
          approvedByName: actor.displayName,
        },
      });

      const balanceBefore = wallet.currentBalance;
      const balanceAfter = Math.max(0, balanceBefore - settledAmount);
      await tx.crmStaffCashWallet.update({
        where: { id: wallet.id },
        data: { currentBalance: balanceAfter },
      });

      await tx.crmStaffCashLedger.create({
        data: {
          walletId: wallet.id,
          staffId: wallet.staffId,
          storeId: wallet.storeId,
          entryType: 'SWEEP_REMITTANCE',
          amount: -settledAmount,
          balanceBefore,
          balanceAfter,
          sweepRequestId: sweep.id,
          cashFlowEntryId: cf.id,
          idempotencyKey,
          note: `Nộp quỹ về TK công ty (${sweep.referenceCode})`,
          actorStaffId: actor.id,
          actorStaffName: actor.displayName,
        },
      });
    }

    return tx.crmStaffCashSweepRequest.update({
      where: { id: sweep.id },
      data: {
        status: mode,
        submittedAmount: settledAmount,
        ...(params.bankTransactionRef ? { bankTransactionRef: params.bankTransactionRef } : {}),
        verifiedByStaffId: actor.id,
        verifiedByStaffName: actor.displayName,
        verifiedAt: now,
        rejectionReason: null,
      },
    });
  });

  const settings = await getCashFloatSettings(fastify);
  await sendCashFloatChatDm(
    fastify,
    result.staffId,
    `✅ Đã xác nhận nộp quỹ **${(result.submittedAmount || result.requiredAmount).toLocaleString('vi-VN')}đ** (${result.referenceCode}). Ví quỹ tiền mặt của bạn đã được đối soát về định mức chuẩn!`
  );
  await sendCashFloatSpaceBroadcast(fastify, {
    spaceId: settings.proofChatSpaceId,
    text: `✅ **Đã đối soát & gạch nợ nộp quỹ** · **${result.staffName}** · **${(result.submittedAmount || result.requiredAmount).toLocaleString('vi-VN')}đ** (${result.referenceCode})\n• Trạng thái: \`${mode}\` · Người duyệt: **${actor.displayName}**${result.proofImageUrl ? `\n• Biên lai lưu trữ: ${result.proofImageUrl}` : ''}`,
  });

  return mapSweepRow(result);
}

export async function rejectSweepRequest(
  fastify: FastifyInstance,
  sweepId: number,
  reason: string,
  actor: { id: number; displayName: string }
): Promise<StaffCashSweepRequestDto> {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw Object.assign(new Error('Vui lòng nhập lý do từ chối chứng từ nộp quỹ.'), { statusCode: 400 });
  }
  const sweep = await fastify.prisma.crm.crmStaffCashSweepRequest.findUnique({ where: { id: sweepId } });
  if (!sweep) {
    throw Object.assign(new Error('Không tìm thấy lệnh nộp quỹ.'), { statusCode: 404 });
  }
  if (sweep.status === 'APPROVED' || sweep.status === 'AUTO_MATCHED') {
    throw Object.assign(new Error('Lệnh nộp quỹ này đã được duyệt, không thể từ chối.'), { statusCode: 409 });
  }

  const updated = await fastify.prisma.crm.crmStaffCashSweepRequest.update({
    where: { id: sweep.id },
    data: {
      status: 'REJECTED',
      rejectionReason: cleanReason,
      verifiedByStaffId: actor.id,
      verifiedByStaffName: actor.displayName,
      verifiedAt: new Date(),
    },
  });

  await sendCashFloatChatDm(
    fastify,
    updated.staffId,
    `⚠️ Chứng từ nộp quỹ **${updated.referenceCode}** chưa đạt yêu cầu: *${cleanReason}*. Vui lòng mở /ios-app -> Ví Quỹ để tải lại ảnh biên lai chuyển khoản rõ nét.`
  );

  return mapSweepRow(updated);
}

export async function processBankTransferWebhook(
  fastify: FastifyInstance,
  payload: BankTransferWebhookPayload
): Promise<{ matched: boolean; sweep?: StaffCashSweepRequestDto; reason?: string }> {
  const content = String(payload.content || payload.description || '').trim();
  const amount = Math.round(Number(payload.transferAmount ?? payload.amount ?? 0));
  const txRef = String(payload.transactionRef || payload.referenceId || payload.id || '').trim();

  if (!content || amount <= 0) {
    return { matched: false, reason: 'EMPTY_CONTENT_OR_AMOUNT' };
  }

  if (txRef) {
    const existingByTx = await fastify.prisma.crm.crmStaffCashSweepRequest.findFirst({
      where: { bankTransactionRef: txRef, status: { in: ['APPROVED', 'AUTO_MATCHED'] } },
    });
    if (existingByTx) {
      return { matched: true, sweep: mapSweepRow(existingByTx) };
    }
  }

  const tokenMatch = content.toUpperCase().match(/WINGS\s*NOPQUY\s*([A-Z0-9]+)\s*([0-9]{4})(?:\s*(S\d+))?/);
  if (!tokenMatch) {
    return { matched: false, reason: 'NO_WINGS_NOPQUY_TOKEN' };
  }

  const normalizedRef = `WINGS NOPQUY ${tokenMatch[1]} ${tokenMatch[2]}${tokenMatch[3] ? ` ${tokenMatch[3]}` : ''}`;
  const sweep = await fastify.prisma.crm.crmStaffCashSweepRequest.findFirst({
    where: {
      referenceCode: normalizedRef,
      status: { in: ['PENDING', 'AI_VERIFIED', 'NEEDS_REVIEW', 'OVERDUE'] },
    },
  });

  if (!sweep) {
    return { matched: false, reason: 'SWEEP_NOT_FOUND_OR_ALREADY_SETTLED' };
  }
  if (amount < sweep.requiredAmount) {
    return { matched: false, reason: `UNDERPAID_${amount}_VS_${sweep.requiredAmount}` };
  }

  const settled = await settleSweepRequest(fastify, {
    sweepId: sweep.id,
    mode: 'AUTO_MATCHED',
    actor: { id: 1, displayName: 'Webhook Ngân Hàng Tự Động' },
    bankTransactionRef: txRef || undefined,
    submittedAmount: amount,
  });

  return { matched: true, sweep: settled };
}
