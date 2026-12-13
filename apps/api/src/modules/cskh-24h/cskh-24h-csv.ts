import type { Cskh24hVisitRecord } from '@mos-lab/shared';

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const CSV_HEADERS = [
  'Order ID',
  'Ngày làm mi',
  'Tháng',
  'Khách hàng',
  'SĐT',
  'Chi nhánh',
  'Nhóm dịch vụ',
  'Dịch vụ',
  'CV thực hiện',
  'Gọi D+1 (24h)',
  'Gọi D+2..3',
  'Đã gọi <=72h',
  'Chỉ nhắn tin',
  'Bốc máy',
  'Nguồn xác thực',
  'Ngày gọi chính',
  'Chênh lệch ngày',
  'Người gọi',
  'Nhóm người gọi',
  'Book ngay ngày gọi',
  'Book tại shop D+0',
  'Ngày hẹn mới',
  'Có vấn đề',
  'Vấn đề qua gọi',
  'Ticket BH <=6n',
  'Nhóm vấn đề',
  'Ghi chú cuộc gọi',
];

/**
 * Formats filtered CSKH 24h visit records as a UTF-8 BOM CSV string.
 */
export function buildCskh24hVisitsCsv(records: Cskh24hVisitRecord[]): string {
  const lines = [CSV_HEADERS.map(escapeCsvCell).join(',')];
  for (const v of records) {
    lines.push(
      [
        v.orderId,
        v.visitDate,
        v.month,
        v.customerName,
        v.customerPhone,
        v.storeName,
        v.serviceCategory === 'NEW' ? 'Nối mới' : 'Dặm mi',
        v.serviceNames,
        v.technicianName || '',
        v.calledD1 ? 'Có' : 'Không',
        v.calledD2ToD3 ? 'Có' : 'Không',
        v.calledWithin72h ? 'Có' : 'Không',
        v.messageOnlyWithin72h ? 'Có' : 'Không',
        v.answeredWithin72h ? 'Bốc máy' : 'Không',
        v.callVerificationSource,
        v.primaryCallDate || '',
        v.primaryDayDiff ?? '',
        v.primaryCallerName || '',
        v.primaryCallerTeam || '',
        v.rebookedSameDayAsCall ? 'Có' : 'Không',
        v.rebookedAtShopD0 ? 'Có' : 'Không',
        v.nextBookingDate || '',
        v.hasAnyIssue ? 'Có' : 'Không',
        v.hasCallIssue ? 'Có' : 'Không',
        v.hasWarrantyTicket6d ? 'Có' : 'Không',
        v.issueCategories.join('; '),
        v.callNotesPreview || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}
