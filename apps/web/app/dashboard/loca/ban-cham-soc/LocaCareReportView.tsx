'use client';

import type { ReactNode } from 'react';
import { Alert, Button, message } from 'antd';
import { ClipboardCopy } from 'lucide-react';
import type { LocaCareReport } from '@mos-lab/shared';
import { AppIcon, ComboIcon, SectionCard, StatusTag } from '~/components/ui';
import { LocaCareEvidence } from './LocaCareEvidence';
import { buildCareDraft, countsText, dateText, issueLabels, ledgerLabels, serviceGroupName } from './report-format';

function ReportTable({ title, headers, children }: { title: string; headers: string[]; children: ReactNode }) {
  return (
    <div className="max-w-full overflow-x-auto rounded-lg border border-[var(--mos-border-secondary)]">
      <table
        aria-label={title}
        className="w-full border-collapse text-left text-sm tabular-nums [&_td]:px-2.5 [&_td]:py-2 [&_th]:px-2.5 [&_th]:py-2"
      >
        <thead className="bg-[var(--mos-surface-raised)]">
          <tr>
            {headers.map((header) => (
              <th scope="col" key={header}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_tr+tr]:border-t [&_tr+tr]:border-[var(--mos-border-secondary)]">{children}</tbody>
      </table>
    </div>
  );
}

function ReportPart({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section
      className="flex min-w-0 flex-col gap-2.5 border-t border-[var(--mos-border-secondary)] pt-4"
      aria-labelledby={`loca-report-${number}`}
      id={`loca-report-part-${number}`}
    >
      <h4 id={`loca-report-${number}`} className="m-0 text-base font-semibold">
        {number}. {title}
      </h4>
      {children}
    </section>
  );
}

function openBookingEvidence(bookingId: number) {
  const container = document.getElementById('loca-care-evidence');
  const booking = document.getElementById(`loca-care-booking-${bookingId}`);
  if (container instanceof HTMLDetailsElement) container.open = true;
  if (booking instanceof HTMLDetailsElement) {
    booking.open = true;
    booking.scrollIntoView({ block: 'start' });
    booking.querySelector('summary')?.focus({ preventScroll: true });
  }
}

function BookingSource({ id }: { id: number }) {
  return (
    <Button type="link" size="small" className="!px-0" onClick={() => openBookingEvidence(id)}>
      #{id}
    </Button>
  );
}

const totalText = (value: { normal: number; refill: number } | null) => (value ? value.normal + value.refill : '—');

export function LocaCareReportView({ report }: { report: LocaCareReport }) {
  const anyIssue = report.wallets.some((wallet) => wallet.issues.length > 0);
  const draft = buildCareDraft(report);

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(draft);
      message.success('Đã sao chép note đối soát.');
    } catch {
      message.error('Không sao chép được. Anh/chị có thể chọn văn bản trong phần Note đề xuất.');
    }
  }

  return (
    <SectionCard className="min-w-0">
      <article aria-label="Báo cáo đối soát combo" className="flex min-w-0 flex-col gap-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="m-0 text-xl font-semibold">Đối soát combo — {report.customer.name}</h3>
            <p className="mt-1 text-sm text-[var(--mos-text-secondary)]">
              Mã khách #{report.customer.id} · Ngày đối soát {dateText(report.reportDate)}
            </p>
          </div>
          <StatusTag
            status={anyIssue ? 'warning' : 'default'}
            label={anyIssue ? 'Cần xác minh' : 'Đối chiếu dữ liệu'}
          />
        </header>
        {Object.values(report.limits).some(Boolean) && (
          <Alert
            type="warning"
            showIcon
            message="Lịch sử vượt giới hạn truy vấn. Các mục thiếu căn cứ được đánh dấu để xác minh."
          />
        )}

        <ReportPart number={1} title="Lịch sử mua, renew và hạn sử dụng">
          {report.purchases.length ? (
            <ReportTable title="Lịch sử mua gói" headers={['Ngày', 'Gói', 'Thời hạn danh mục hiện tại', 'Booking']}>
              {report.purchases.map((purchase) => (
                <tr key={purchase.id}>
                  <td className="whitespace-nowrap">{dateText(purchase.purchasedOn)}</td>
                  <td className="min-w-24">
                    {purchase.serviceName}
                    {purchase.packageKey ? (
                      <div className="text-xs text-[var(--mos-text-secondary)]">{purchase.packageKey}</div>
                    ) : null}
                    {purchase.quantity != null && purchase.quantity > 1 ? ` ×${purchase.quantity}` : ''}
                  </td>
                  <td>{purchase.catalogValidityDays == null ? '—' : `${purchase.catalogValidityDays} ngày`}</td>
                  <td>
                    <BookingSource id={purchase.bookingId} />
                  </td>
                </tr>
              ))}
            </ReportTable>
          ) : (
            <p className="text-sm text-[var(--mos-text-secondary)]">Chưa tìm thấy booking mua gói đã hoàn thành.</p>
          )}
          <p className="text-xs text-[var(--mos-text-secondary)]">
            Hạn theo từng lần gia hạn cần dữ liệu điều kiện áp dụng lúc mua. Hạn đang ghi trên từng ví nằm ở phần 3.
          </p>
        </ReportPart>

        <ReportPart number={2} title="Đối soát số lượt theo từng giai đoạn">
          <p className="text-xs text-[var(--mos-text-secondary)]">N là nối mới. R là dặm mi.</p>
          {report.wallets.map((wallet) => (
            <section key={wallet.id} className="flex min-w-0 flex-col gap-2.5">
              <h5 className="m-0 font-semibold">
                {serviceGroupName(wallet.serviceGroup)} · {wallet.serviceName} · Ví #{wallet.id}
              </h5>
              {!wallet.phases.length && (
                <p className="text-sm text-[var(--mos-text-secondary)]">Chưa có giao dịch lượt cho ví này.</p>
              )}
              {wallet.phases.map((phase, index) => (
                <div className="flex min-w-0 flex-col gap-1.5" key={phase.startsAt}>
                  <h6 className="m-0 text-sm font-medium">
                    Giai đoạn {index + 1} · {dateText(phase.startsAt)}
                  </h6>
                  <ReportTable
                    title={`Giao dịch ví ${wallet.id}, giai đoạn ${index + 1}`}
                    headers={['Ngày', 'Phát sinh', 'Còn lại']}
                  >
                    {phase.events.map((event) => (
                      <tr key={event.id}>
                        <td className="whitespace-nowrap">{dateText(event.at)}</td>
                        <td>
                          <span>
                            {ledgerLabels[event.kind]} · {event.normalDelta > 0 ? '+' : ''}
                            {event.normalDelta}N {event.refillDelta > 0 ? '+' : ''}
                            {event.refillDelta}R
                          </span>
                          {event.serviceName ? (
                            <p className="text-xs text-[var(--mos-text-secondary)]">{event.serviceName}</p>
                          ) : null}
                          {event.bookingId != null && <BookingSource id={event.bookingId} />}
                        </td>
                        <td className="min-w-20">{countsText(event.remaining)}</td>
                      </tr>
                    ))}
                  </ReportTable>
                </div>
              ))}
            </section>
          ))}
          {!report.wallets.length && (
            <p className="text-sm text-[var(--mos-text-secondary)]">Chưa tìm thấy ví combo của khách.</p>
          )}
        </ReportPart>

        <ReportPart number={3} title="Kết quả còn lại">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {report.wallets.map((wallet) => (
              <SectionCard key={wallet.id} bodyPadding={12}>
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <ComboIcon />
                  {wallet.serviceName}
                </p>
                <p className="text-xs text-[var(--mos-text-secondary)]">
                  {serviceGroupName(wallet.serviceGroup)} · Ví #{wallet.id}
                  {wallet.recorded.expiresOn && wallet.recorded.expiresOn < report.reportDate ? ' · Đã hết hạn' : ''}
                </p>
                <p className="mt-1.5 text-lg font-semibold tabular-nums">
                  {countsText(wallet.ledgerRemaining ?? wallet.recorded)}
                </p>
                <p className="text-xs text-[var(--mos-text-secondary)]">
                  {wallet.ledgerRemaining ? 'Tính từ giao dịch' : 'Số lượt ghi trên ví'} · HSD hệ thống{' '}
                  {dateText(wallet.recorded.expiresOn)}
                </p>
              </SectionCard>
            ))}
          </div>
          <p className="text-sm text-[var(--mos-text-secondary)]">Quà tặng và thẻ cần kiểm tra từ chứng từ sử dụng.</p>
        </ReportPart>

        <ReportPart number={4} title="Sai lệch hiện tại">
          {report.wallets.map((wallet) => (
            <section key={wallet.id} className="flex min-w-0 flex-col gap-2.5">
              <h5 className="m-0 font-semibold">
                {wallet.serviceName} · Ví #{wallet.id}
              </h5>
              <ReportTable
                title={`Sai lệch ví ${wallet.id}`}
                headers={['Tiêu chí', 'Hệ thống', 'Note CSKH', 'Tính lại']}
              >
                <tr>
                  <th scope="row">Số lượt</th>
                  <td>{countsText(wallet.recorded)}</td>
                  <td>{countsText(wallet.noteBalance)}</td>
                  <td>{countsText(wallet.ledgerRemaining)}</td>
                </tr>
                <tr>
                  <th scope="row">Tổng lượt</th>
                  <td>{totalText(wallet.recorded)}</td>
                  <td>{totalText(wallet.noteBalance)}</td>
                  <td>{totalText(wallet.ledgerRemaining)}</td>
                </tr>
                <tr>
                  <th scope="row">HSD</th>
                  <td>{dateText(wallet.recorded.expiresOn)}</td>
                  <td>{dateText(wallet.noteBalance?.expiresOn)}</td>
                  <td>Cần xác minh lịch sử gia hạn</td>
                </tr>
              </ReportTable>
              {wallet.noteBalance && (
                <p className="text-xs text-[var(--mos-text-secondary)]">
                  Note của {wallet.noteBalance.source.author} · {dateText(wallet.noteBalance.source.createdAt)}{' '}
                  {wallet.noteBalance.source.bookingId != null && (
                    <BookingSource id={wallet.noteBalance.source.bookingId} />
                  )}
                </p>
              )}
              {wallet.issues.length > 0 && (
                <ul className="list-disc space-y-1 ps-4 text-sm">
                  {wallet.issues.map((issue) => (
                    <li key={issue}>{issueLabels[issue]}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {report.wallets.length > 0 && (
            <div className="rounded-lg border border-[var(--mos-border-secondary)] p-3">
              <h5 className="mb-2 font-semibold">Note đề xuất</h5>
              <pre className="mb-2 whitespace-pre-wrap break-words text-sm">{draft}</pre>
              <Button icon={<AppIcon icon={ClipboardCopy} size={16} />} onClick={copyNote}>
                Sao chép note
              </Button>
            </div>
          )}
          <LocaCareEvidence report={report} />
        </ReportPart>
      </article>
    </SectionCard>
  );
}
