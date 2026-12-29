'use client';

import type { LocaCareReport } from '@mos-lab/shared';
import { dateText, ledgerLabels } from './report-format';

export function LocaCareEvidence({ report }: { report: LocaCareReport }) {
  const eventsByBooking = new Map<number, (typeof report.wallets)[number]['phases'][number]['events']>();
  for (const wallet of report.wallets) {
    for (const phase of wallet.phases) {
      for (const event of phase.events) {
        if (event.bookingId == null) continue;
        const events = eventsByBooking.get(event.bookingId) || [];
        events.push(event);
        eventsByBooking.set(event.bookingId, events);
      }
    }
  }
  const notesByBooking = new Map<number, typeof report.sourceNotes>();
  for (const note of report.sourceNotes) {
    if (note.bookingId == null) continue;
    const notes = notesByBooking.get(note.bookingId) || [];
    notes.push(note);
    notesByBooking.set(note.bookingId, notes);
  }
  const purchaseIds = new Set(report.purchases.map((item) => item.bookingId));
  const bookings = new Map(report.bookings.map((booking) => [booking.id, booking]));
  const bookingIds = new Set([...bookings.keys(), ...purchaseIds, ...eventsByBooking.keys(), ...notesByBooking.keys()]);
  const profileNotes = report.sourceNotes.filter((note) => note.bookingId == null);

  return (
    <details id="loca-care-evidence" className="rounded-lg border border-[var(--mos-border-secondary)] p-3">
      <summary className="cursor-pointer font-semibold">Dữ liệu Wings gốc</summary>
      <div className="mt-3 flex flex-col gap-2">
        {[...bookingIds].map((bookingId) => {
          const booking = bookings.get(bookingId);
          return (
            <details id={`loca-care-booking-${bookingId}`} className="scroll-mt-4" key={bookingId}>
              <summary className="cursor-pointer py-1 font-medium">
                Booking #{bookingId}
                {booking?.at ? ` · ${dateText(booking.at)}` : ''}
                {booking?.state ? ` · ${booking.state}` : ''}
              </summary>
              {booking?.staff && <p>Phụ trách · {booking.staff}</p>}
              {booking?.services.length ? (
                <ul className="list-disc space-y-1 ps-4 text-sm">
                  {booking.services.map((service) => (
                    <li key={service.id}>
                      {service.name} · {service.serviceType || 'Chưa rõ loại dịch vụ'}
                      {service.usageType ? ` · ${service.usageType}` : ''}
                      {service.promo && ' · ' + service.promo}
                      {service.paid ? ' · Thanh toán ' + service.paid.toLocaleString('vi-VN') + ' đ' : ''}
                      {service.balancePaid ? ' · Trừ ví ' + service.balancePaid.toLocaleString('vi-VN') + ' đ' : ''}
                      {service.walletId ? ' · Ví #' + service.walletId : ''}
                      {service.transactionId != null ? ` · Giao dịch #${service.transactionId}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
              {booking?.note && <p className="whitespace-pre-wrap break-words">Note booking: {booking.note}</p>}
              {purchaseIds.has(bookingId) && <p>Đơn mua gói đã hoàn thành.</p>}
              {(eventsByBooking.get(bookingId) || []).map((event) => (
                <p className="text-[var(--mos-text-secondary)]" key={event.id}>
                  {dateText(event.at)} · {event.serviceName || 'Dịch vụ chưa định danh'} ·{' '}
                  {event.serviceType || ledgerLabels[event.kind]}
                  {event.bookingState ? ` · ${event.bookingState}` : ''} · Giao dịch #{event.sourceId}
                </p>
              ))}
              {(notesByBooking.get(bookingId) || []).map((note) => (
                <div className="mt-2" key={note.id}>
                  <p className="text-xs text-[var(--mos-text-secondary)]">
                    {note.author} · {dateText(note.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{note.text}</p>
                </div>
              ))}
            </details>
          );
        })}
        {profileNotes.length > 0 && (
          <details>
            <summary className="cursor-pointer py-1 font-medium">Note hồ sơ không gắn booking</summary>
            {profileNotes.map((note) => (
              <div className="mt-2" key={note.id}>
                <p className="text-xs text-[var(--mos-text-secondary)]">
                  {note.author} · {dateText(note.createdAt)}
                </p>
                <p className="whitespace-pre-wrap break-words">{note.text}</p>
              </div>
            ))}
          </details>
        )}
        {bookingIds.size === 0 && profileNotes.length === 0 && <p>Chưa có dữ liệu nguồn.</p>}
      </div>
    </details>
  );
}
