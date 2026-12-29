'use client';

import { useState } from 'react';
import { Button } from 'antd';
import { locaCareUses, type LocaCareWalletReport } from '@mos-lab/shared';
import { LocaCareDecisionForm, type ReviewProps, type SelectedVisit } from './LocaCareDecisionForm';
import { countsText, dateText, serviceGroupName } from './report-format';
import styles from './care.module.css';
import timeline from './audit.module.css';

export function BookingSource({ id }: { id: number }) {
  return (
    <Button
      type="link"
      size="small"
      className="!px-0"
      onClick={() => {
        const container = document.getElementById('loca-care-evidence');
        const booking = document.getElementById('loca-care-booking-' + id);
        if (container instanceof HTMLDetailsElement) container.open = true;
        if (booking instanceof HTMLDetailsElement) {
          booking.open = true;
          booking.scrollIntoView({ block: 'start' });
          booking.querySelector('summary')?.focus({ preventScroll: true });
        }
      }}
    >
      #{id}
    </Button>
  );
}

export function LocaCareAuditView({ wallet, ...review }: { wallet: LocaCareWalletReport } & ReviewProps) {
  const [selected, setSelected] = useState<SelectedVisit | null>(null);
  if (!wallet.audit?.lines.length)
    return <p className={styles.warn}>{wallet.serviceName} · Thiếu booking đã hoàn tất để tính lại.</p>;
  return (
    <div>
      <h4 className="mb-2 font-semibold">
        {serviceGroupName(wallet.serviceGroup)} · {wallet.serviceName} · Ví #{wallet.id}
      </h4>
      {wallet.audit.lines.map((line) => (
        <section
          className={timeline.visit}
          key={line.bookingId}
          id={'visit-' + wallet.id + '-' + line.bookingId}
          data-sale={Boolean(line.purchase)}
          data-state={line.differences.length ? 'difference' : line.problems.length ? 'pending' : 'ok'}
        >
          <div className={timeline.when}>
            <strong>{dateText(line.day)}</strong>
            <BookingSource id={line.bookingId} />
          </div>
          <div className="min-w-0">
            {line.purchase && (
              <strong className={styles.normal}>
                {line.mode} · {line.purchase}
              </strong>
            )}
            {line.service && <div>{line.service}</div>}
            <div className="font-medium">
              {line.use ? locaCareUses[line.use] : 'Chưa rõ cách dùng'}
              {line.from && (line.from === 'OLD' ? ' · Gói cũ' : ' · Gói mới')}
            </div>
            {(line.issued > 0 || line.use === 'CARD' || line.use === 'CONVERT') && (
              <div className={styles.ok}>
                {line.issued > 0 ? 'Tặng ' + line.issued + ' ' : ''}
                {line.card}
              </div>
            )}
            {line.formula !== dateText(line.after?.expiresOn) && <div className={timeline.formula}>{line.formula}</div>}
            <div className={styles.meta}>
              {line.note
                ? 'Note ' +
                  line.note.source.author +
                  ' · ' +
                  countsText(line.note) +
                  ' · ' +
                  dateText(line.note.expiresOn)
                : 'Thiếu note số dư'}
              {line.staff && ' · Phụ trách ' + line.staff}
            </div>
          </div>
          <div className={timeline.remaining}>
            <small>{line.change}</small>
            {line.after ? (
              <>
                <div className={styles.counts}>
                  <b className={styles.normal}>{line.after.normal}N</b>
                  <b className={styles.refill}>{line.after.refill}R</b>
                </div>
                <strong>{dateText(line.after.expiresOn)}</strong>
              </>
            ) : (
              <span className={styles.warn}>Thiếu mốc</span>
            )}
            <Button
              size="small"
              aria-label={'Kiểm tra booking ' + line.bookingId}
              onClick={() => setSelected({ wallet, line })}
            >
              {line.confirmed ? 'Đã xác nhận' : 'Kiểm tra'}
            </Button>
          </div>
          {(line.differences.length > 0 || line.problems.length > 0) && (
            <div className={timeline.issues}>
              {line.differences.map((diff) => (
                <div key={diff} className={styles.error}>
                  {diff}
                </div>
              ))}
              {line.problems.map((problem) => (
                <div key={problem} className={styles.warn}>
                  {problem}
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
      {selected && <LocaCareDecisionForm {...selected} {...review} onClose={() => setSelected(null)} />}
    </div>
  );
}
