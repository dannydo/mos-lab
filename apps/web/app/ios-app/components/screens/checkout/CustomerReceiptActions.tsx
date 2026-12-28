'use client';

import React, { useState } from 'react';
import { Copy, Printer, Share } from 'lucide-react';
import {
  formatExpiryDateDdMmYyyy,
  isDoneBookingPendingCheckout,
  isPackageSaleOnlyBooking,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
} from '@mos-lab/shared';
import type { BookingItem } from '../../../state/mockData';
import { customerReceiptText, printCustomerReceipt, type CustomerReceipt } from '../../../services/customerReceipt';
import { thermalPrinterService } from '../../../services/thermalPrinterService';
import { formatCartProductDisplayName } from '../upsell/upsellCheckoutHelpers';

interface CustomerReceiptActionsProps {
  booking: BookingItem;
  branchInfo: { name: string; address: string };
  serviceName: string;
  serviceAmount: number;
  promotionName: string | null;
  vatAmount: number;
  vatRate: number;
  diamondDiscountAmount: number;
  paymentMethod: string;
  isDark: boolean;
}

function buildCustomerReceipt(props: CustomerReceiptActionsProps): CustomerReceipt | null {
  const { booking, branchInfo, serviceName, serviceAmount, promotionName, vatAmount, vatRate } = props;
  const { billing } = booking;
  if (
    !billing ||
    booking.isSimulationBooking ||
    booking.isSimulationDraftBooking ||
    booking.simulationReadOnly ||
    (booking.status !== 'DONE' && !billing.completedAt) ||
    !Number.isFinite(billing.grandTotal) ||
    !Number.isFinite(billing.subtotal)
  ) {
    return null;
  }

  const services: CustomerReceipt['services'] = [];
  if (!isPackageSaleOnlyBooking(booking)) {
    services.push({ name: serviceName, price: serviceAmount });
  }
  const combos = [...normalizeSelectedUpperCombos(booking), ...normalizeSelectedUnderCombos(booking)];
  for (const combo of combos) {
    services.push({ name: combo.name, price: combo.price * combo.quantity, qty: combo.quantity });
  }
  for (const item of booking.cartProducts ?? []) {
    services.push({
      name: formatCartProductDisplayName(item.productName),
      price: item.price * item.quantity,
      qty: item.quantity,
    });
  }
  const date = billing.completedAt ? new Date(billing.completedAt) : null;
  return {
    orderId: booking.orderNumber || `BK-${booking.id}`,
    storeName: branchInfo.name,
    storeAddress: branchInfo.address,
    dateStr:
      date && Number.isFinite(date.getTime())
        ? date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
        : formatExpiryDateDdMmYyyy(booking.bookingDateYmd),
    services,
    subtotal: billing.subtotal,
    discount: billing.promotionDiscountAmount ?? 0,
    promotionName: promotionName ?? undefined,
    vatAmount,
    vatRate,
    tipAmount: billing.tipAmount ?? 0,
    diamondDiscountAmount: props.diamondDiscountAmount,
    total: billing.grandTotal,
    debtAmount: billing.debtAmount,
    paymentMethod: props.paymentMethod,
    pending: isDoneBookingPendingCheckout(booking),
  };
}

export function CustomerReceiptActions(props: CustomerReceiptActionsProps) {
  const [feedback, setFeedback] = useState('');
  const [sharing, setSharing] = useState(false);
  const receipt = buildCustomerReceipt(props);
  if (!receipt) return null;

  const text = customerReceiptText(receipt);
  const print = () => {
    setFeedback('');
    try {
      printCustomerReceipt(receipt, thermalPrinterService.getActiveDevice().paperWidth);
    } catch {
      setFeedback('Không mở được hộp thoại in. Hãy thử Safari hoặc sao chép bill bên dưới.');
    }
  };

  const share = async () => {
    setFeedback('');
    if (!navigator.share) {
      setFeedback('Sao chép bill bên dưới để gửi cho khách.');
      return;
    }
    setSharing(true);
    try {
      await navigator.share({ title: 'Phiếu thanh toán Wings Lashes', text });
    } catch (error) {
      if (!(error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')) {
        setFeedback('Không mở được bảng chia sẻ. Hãy sao chép bill bên dưới.');
      }
    } finally {
      setSharing(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('Đã sao chép bill.');
    } catch {
      setFeedback('Nhấn giữ nội dung bill để chọn và sao chép.');
    }
  };

  const button =
    'flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold cursor-pointer active:scale-95';
  return (
    <div className="mt-3 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={`${button} bg-amber-400 text-black`} onClick={print}>
          <Printer aria-hidden className="size-4" /> In AirPrint
        </button>
        <button
          type="button"
          className={`${button} border ${props.isDark ? 'border-amber-700 bg-amber-950/30 text-amber-200' : 'border-amber-300 bg-amber-50 text-amber-950'}`}
          onClick={share}
          disabled={sharing}
        >
          <Share aria-hidden className="size-4" /> Chia sẻ bill
        </button>
      </div>
      {feedback && (
        <div className="space-y-2 rounded-xl border border-[var(--mos-surface-border)] p-3">
          <p role="status" className="text-sm">
            {feedback}
          </p>
          <textarea
            aria-label="Bill cho khách"
            readOnly
            className="w-full select-text bg-transparent text-base tabular-nums"
            rows={6}
            value={text}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button type="button" className={`${button} w-full bg-[var(--mos-surface)]`} onClick={copy}>
            <Copy aria-hidden className="size-4" /> Sao chép bill
          </button>
        </div>
      )}
    </div>
  );
}
