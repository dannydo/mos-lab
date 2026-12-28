// Only these fields may appear in the customer's printout and share sheet.
export interface CustomerReceipt {
  orderId: string | number;
  storeName: string;
  storeAddress: string;
  dateStr: string;
  services: Array<{ name: string; price: number; qty?: number }>;
  subtotal: number;
  discount: number;
  promotionName?: string;
  vatAmount?: number;
  vatRate?: number;
  diamondDiscountAmount?: number;
  tipAmount: number;
  total: number;
  debtAmount?: number;
  paymentMethod: string;
  pending?: boolean;
}

function money(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

function receiptLines(receipt: CustomerReceipt) {
  const lines = receipt.services.map(({ name, price, qty }) => ({
    label: qty && qty > 1 ? `${name} ×${qty}` : name,
    amount: money(price),
  }));
  lines.push({ label: 'Tạm tính', amount: money(receipt.subtotal) });
  if (receipt.discount > 0) {
    lines.push({ label: receipt.promotionName || 'Khuyến mãi', amount: money(-receipt.discount) });
  }
  if (receipt.vatAmount !== undefined) {
    const rate = receipt.vatRate === undefined ? '' : ` (${(receipt.vatRate * 100).toFixed(0)}%)`;
    lines.push({ label: `VAT${rate}`, amount: money(receipt.vatAmount) });
  }
  if (receipt.tipAmount > 0) lines.push({ label: 'Tiền tip', amount: money(receipt.tipAmount) });
  if (receipt.diamondDiscountAmount) {
    lines.push({ label: 'Ví Kim Cương', amount: money(-receipt.diamondDiscountAmount) });
  }
  if (receipt.debtAmount && receipt.debtAmount > 0) {
    lines.push(
      { label: receipt.pending ? 'Chờ quầy xác nhận' : 'Đã thu', amount: money(receipt.total - receipt.debtAmount) },
      { label: 'Ghi nợ', amount: money(receipt.debtAmount) }
    );
  }

  return {
    heading: [
      'WINGS LASHES',
      receipt.storeName,
      receipt.storeAddress,
      `Phiếu thanh toán #${receipt.orderId}`,
      receipt.dateStr,
      receipt.pending ? 'Chờ xác nhận thanh toán tại quầy' : '',
    ].filter(Boolean),
    lines,
    total: `Tổng thanh toán: ${money(receipt.total)}`,
    footer: [receipt.paymentMethod, 'Cảm ơn Quý khách và hẹn gặp lại!'].filter(Boolean),
  };
}

export function customerReceiptText(receipt: CustomerReceipt): string {
  const { heading, lines, total, footer } = receiptLines(receipt);
  return [...heading, '', ...lines.map(({ label, amount }) => `${label}: ${amount}`), '', total, ...footer].join('\n');
}

let clearPreviousPrint: (() => void) | undefined;

export function printCustomerReceipt(receipt: CustomerReceipt, width: '58mm' | '80mm') {
  if (typeof window.print !== 'function') throw new Error('Trình duyệt chưa hỗ trợ in.');
  clearPreviousPrint?.();
  const { heading, lines, total, footer } = receiptLines(receipt);
  const sheet = document.createElement('section');
  sheet.id = 'wings-customer-receipt';
  const style = document.createElement('style');
  style.textContent = `
    #wings-customer-receipt { display: none; }
    @media print {
      @page { margin: 3mm; }
      html, body {
        display: block !important; height: auto !important; overflow: visible !important;
        margin: 0 !important; padding: 0 !important; background: white !important;
      }
      body > :not(#wings-customer-receipt) { display: none !important; }
      #wings-customer-receipt {
        display: block !important; margin: auto; max-width: ${width === '58mm' ? '52mm' : '74mm'};
        font: 10pt/1.4 sans-serif; font-variant-numeric: tabular-nums;
        color: black; overflow-wrap: anywhere; text-align: center;
      }
      #wings-customer-receipt div {
        display: flex; justify-content: space-between; gap: 2mm; text-align: left;
        break-inside: avoid; margin: 1mm 0;
      }
      #wings-customer-receipt span { white-space: nowrap; }
      #wings-customer-receipt strong {
        display: block; font-size: 12pt; border-block: 1px dashed; padding: 2mm 0; margin: 2mm 0;
      }
    }`;
  sheet.append(style);
  for (const line of heading) {
    const element = document.createElement(line === heading[0] ? 'strong' : 'p');
    element.textContent = line;
    sheet.append(element);
  }
  for (const { label, amount } of lines) {
    const row = document.createElement('div');
    const value = document.createElement('span');
    value.textContent = amount;
    row.append(label, value);
    sheet.append(row);
  }
  const sum = document.createElement('strong');
  sum.textContent = total;
  sheet.append(sum, footer.join(' · '));
  document.body.append(sheet);

  // Safari can return from print() while the AirPrint sheet is still open.
  function cleanup() {
    window.clearTimeout(expiry);
    window.removeEventListener('afterprint', cleanup);
    window.removeEventListener('pagehide', cleanup);
    sheet.remove();
    clearPreviousPrint = undefined;
  }
  const expiry = window.setTimeout(cleanup, 120_000);
  clearPreviousPrint = cleanup;
  window.addEventListener('afterprint', cleanup);
  window.addEventListener('pagehide', cleanup);
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
