'use client';

import { useRef, type ReactNode } from 'react';
import { Alert, Button, message } from 'antd';
import { ArrowUp, CheckCircle2, ClipboardCopy, History, ListChecks, TriangleAlert, FileText } from 'lucide-react';
import type { LocaCareReport, LocaCareWalletReport } from '@mos-lab/shared';
import { AppIcon, ComboIcon } from '~/components/ui';
import { BookingSource, LocaCareAuditView } from './LocaCareAuditView';
import type { ReviewProps } from './LocaCareDecisionForm';
import { LocaCareEvidence } from './LocaCareEvidence';
import styles from './care.module.css';
import { buildCareDraft, dateText, issueLabels, ledgerLabels, serviceGroupName } from './report-format';

function ReportTable({ title, headers, children }: { title: string; headers: string[]; children: ReactNode }) {
  return (
    <div className={styles.tableWrap}>
      <table aria-label={title}>
        <thead>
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

function scrollToSection(id: string) {
  const section = document.getElementById(id);
  if (!section) return;
  if (section instanceof HTMLDetailsElement) section.open = true;
  const parent = section.closest('details');
  if (parent) parent.open = true;
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
}

function deltaText(value: number, unit: string) {
  if (!value) return '';
  return (value > 0 ? '+' : '') + value + unit;
}

function WalletSummary({ wallet, today }: { wallet: LocaCareWalletReport; today: string }) {
  const { recorded, audit, issues } = wallet;
  const balance = audit?.result ?? recorded;
  const expired = balance.expiresOn && balance.expiresOn < today;
  const pending = !audit || audit.needsReview;
  const mismatch = Boolean(audit?.differences.length) || issues.some((issue) => issue !== 'INCOMPLETE_LEDGER');
  const first = audit?.lines.find((line) => line.differences.length);
  const pendingLine = audit?.lines.find((line) => line.problems.length);
  const firstPurchase = audit?.lines.find((line) => line.purchase);
  const latestPurchase = audit?.lines.filter((line) => line.purchase).at(-1);
  return (
    <section className={styles.wallet}>
      <div className={styles.walletTitle}>
        <h3>
          <ComboIcon /> {wallet.serviceName}{' '}
          <small>
            {serviceGroupName(wallet.serviceGroup)} · Ví #{wallet.id}
          </small>
        </h3>
        <button
          type="button"
          className={mismatch ? styles.error : pending ? styles.warn : styles.ok}
          onClick={() => scrollToSection('loca-compare-' + wallet.id)}
        >
          <AppIcon icon={mismatch || pending ? TriangleAlert : CheckCircle2} size={15} />
          {mismatch ? 'Có sai lệch' : pending ? 'Cần xác minh' : 'Khớp hệ thống'}
        </button>
      </div>
      <div className={styles.metrics}>
        <div className={styles.normal}>
          <span>Nối mới</span>
          <strong>{balance.normal}N</strong>
        </div>
        <div className={styles.refill}>
          <span>Dặm mi</span>
          <strong>{balance.refill}R</strong>
        </div>
        <div>
          <span>{audit?.result ? (pending ? 'Tạm tính' : 'Theo booking') : 'Theo hệ thống'}</span>
          <strong>{balance.normal + balance.refill} lượt</strong>
        </div>
        <div className={expired ? styles.error : pending ? styles.warn : styles.ok}>
          <span>{audit?.result ? (pending ? 'HSD tạm tính' : 'HSD tính lại') : 'HSD hệ thống'}</span>
          <strong>{dateText(balance.expiresOn)}</strong>
          {expired && <b>Đã hết hạn</b>}
        </div>
      </div>
      <div className={styles.meta}>
        {firstPurchase && (
          <span>
            {firstPurchase.mode === 'Mua gói' ? 'Ngày mua' : 'Renew đầu thấy được'} {dateText(firstPurchase.day)}
          </span>
        )}
        {latestPurchase && latestPurchase !== firstPurchase && (
          <span>Renew gần nhất {dateText(latestPurchase.day)}</span>
        )}
        {audit?.lines.length ? <span>Tính đến booking {dateText(audit.lines.at(-1)?.day)}</span> : null}
      </div>
      {pending && pendingLine ? (
        <button
          className={'text-left underline ' + styles.warn}
          type="button"
          onClick={() => scrollToSection('visit-' + wallet.id + '-' + pendingLine.bookingId)}
        >
          Kiểm tra {dateText(pendingLine.day)} · {pendingLine.problems[0]}
        </button>
      ) : (
        audit &&
        !audit.result && (
          <div className={styles.warn}>
            Chưa đủ mốc đối soát.{' '}
            <Button type="link" size="small" onClick={() => scrollToSection('loca-audit')}>
              Kiểm tra lịch sử
            </Button>
          </div>
        )
      )}
      {first && (
        <button
          type="button"
          className={'text-left underline ' + styles.error}
          onClick={() => scrollToSection('visit-' + wallet.id + '-' + first.bookingId)}
        >
          Lệch lần đầu · {dateText(first.day)} · {first.differences[0]}
        </button>
      )}
      {audit?.benefits.map((item, index) => (
        <div key={item.kind + item.issuedOn + index} className={styles.meta}>
          <strong>
            {item.count} {item.kind}
          </strong>{' '}
          · Tặng {dateText(item.issuedOn)} · HSD {dateText(item.expiresOn)}
          <span className={styles.warn}>
            {item.expiresOn && item.expiresOn < today ? 'Đã quá hạn' : 'Kiểm tra sử dụng'}
          </span>
        </div>
      ))}
    </section>
  );
}

function Comparison({ wallet }: { wallet: LocaCareWalletReport }) {
  const { recorded, audit, noteBalance } = wallet;
  const computed = audit?.result ?? null;
  const source = noteBalance?.source;
  const rows = [
    { label: 'Hệ thống', value: recorded, date: recorded.expiresOn },
    { label: 'Note CSKH', value: noteBalance, date: noteBalance?.expiresOn ?? null },
    { label: audit?.needsReview ? 'Tạm tính' : 'Tính lại', value: computed, date: computed?.expiresOn ?? null },
  ];
  return (
    <section className="flex min-w-0 flex-col gap-2" id={`loca-compare-${wallet.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <strong>
          {wallet.serviceName} · Ví #{wallet.id}
        </strong>
        <Button size="small" type="link" onClick={() => scrollToSection('loca-ledger-' + wallet.id)}>
          Xem giao dịch
        </Button>
      </div>
      <ReportTable title={`Đối chiếu ví ${wallet.id}`} headers={['Nguồn', 'N', 'R', 'Tổng', 'HSD']}>
        {rows.map(({ label, value, date }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {value ? (
              <>
                <td className={value.normal !== recorded.normal ? styles.different : styles.normal}>{value.normal}</td>
                <td className={value.refill !== recorded.refill ? styles.different : styles.refill}>{value.refill}</td>
                <td
                  className={value.normal + value.refill !== recorded.normal + recorded.refill ? styles.different : ''}
                >
                  {value.normal + value.refill}
                </td>
                <td className={date && date !== recorded.expiresOn ? styles.different : ''}>{dateText(date)}</td>
              </>
            ) : (
              <td className={styles.muted} colSpan={4}>
                Chưa đủ căn cứ
              </td>
            )}
          </tr>
        ))}
      </ReportTable>
      {audit?.differences.map((d) => (
        <div className={styles.error} key={d}>
          {d}
        </div>
      ))}
      {wallet.issues.map((issue) => (
        <div key={issue} className={issue === 'INCOMPLETE_LEDGER' ? styles.warn : styles.error}>
          <AppIcon icon={TriangleAlert} size={15} /> {issueLabels[issue]}
        </div>
      ))}
      {source && (
        <div className={styles.meta}>
          Note của {source.author} · {dateText(source.createdAt)}
          {source.bookingId != null && <BookingSource id={source.bookingId} />}
        </div>
      )}
    </section>
  );
}

export function LocaCareReportView({ report, ...review }: { report: LocaCareReport } & ReviewProps) {
  const draft = buildCareDraft(report);
  const note = useRef<HTMLPreElement>(null);
  async function copyNote() {
    try {
      await navigator.clipboard.writeText(draft);
      message.success('Đã sao chép note đối soát.');
    } catch {
      if (note.current) window.getSelection()?.selectAllChildren(note.current);
      message.error('Hãy sao chép phần note đã chọn.');
    }
  }
  return (
    <article aria-label="Báo cáo đối soát combo" className={styles.report} id="loca-report">
      {Object.values(report.limits).some(Boolean) && (
        <Alert type="warning" showIcon message="Lịch sử vượt giới hạn truy vấn. Cần kiểm tra các mục thiếu căn cứ." />
      )}
      {report.wallets.length === 0 && <Alert type="info" showIcon message="Chưa tìm thấy ví combo của khách." />}
      {report.wallets.map((wallet) => (
        <WalletSummary key={wallet.id} wallet={wallet} today={report.reportDate} />
      ))}
      {report.unresolved?.map(({ bookingId, reason }, i) => (
        <div className={styles.warn} key={bookingId + '-' + i}>
          <BookingSource id={bookingId} /> {reason}
        </div>
      ))}
      {review.decisions.length > 0 && (
        <div className={styles.meta}>
          {review.decisions.length} xác nhận tạm thời · Áp dụng đến khi tải lại trang
          <Button
            size="small"
            onClick={() => review.onPreview([]).catch(() => message.error('Chưa thể tải lại dữ liệu gốc.'))}
          >
            Bỏ tất cả xác nhận
          </Button>
        </div>
      )}
      {draft && (
        <section className={styles.note}>
          <div className={styles.walletTitle}>
            <h3>
              <AppIcon icon={FileText} size={17} /> Note đề xuất
            </h3>
            <Button size="small" icon={<AppIcon icon={ClipboardCopy} size={15} />} onClick={copyNote}>
              Sao chép note
            </Button>
          </div>
          <pre ref={note}>{draft}</pre>
        </section>
      )}
      <nav aria-label="Đi tới phần báo cáo" className={styles.jumps}>
        <button
          type="button"
          aria-label="Về đầu báo cáo"
          title="Về đầu báo cáo"
          onClick={() => scrollToSection('loca-report')}
        >
          <AppIcon icon={ArrowUp} size={16} />
        </button>
        {report.wallets.length > 0 && (
          <button type="button" onClick={() => scrollToSection('loca-compare')}>
            Đối chiếu
          </button>
        )}
        <button type="button" onClick={() => scrollToSection('loca-purchases')}>
          Mua & gia hạn
        </button>
        <button type="button" onClick={() => scrollToSection('loca-audit')}>
          Từng lần
        </button>
        <button type="button" onClick={() => scrollToSection('loca-ledger')}>
          Giao dịch
        </button>
        <button
          type="button"
          onClick={() => {
            const evidence = document.getElementById('loca-care-evidence');
            if (evidence instanceof HTMLDetailsElement) evidence.open = true;
            scrollToSection('loca-care-evidence');
          }}
        >
          Wings gốc
        </button>
      </nav>
      {report.wallets.length > 0 && (
        <section id="loca-compare" className={styles.part}>
          <h3>
            <AppIcon icon={ListChecks} size={17} /> Đối chiếu số lượt và hạn dùng
          </h3>
          {report.wallets.map((wallet) => (
            <Comparison wallet={wallet} key={wallet.id} />
          ))}
        </section>
      )}
      <section className={styles.part} id="loca-purchases">
        <h3>
          <AppIcon icon={History} size={17} /> Lịch sử mua và gia hạn
        </h3>
        {report.purchases.length ? (
          <ReportTable title="Lịch sử mua gói" headers={['Ngày', 'Gói', 'Cách cộng hạn', 'HSD tính lại']}>
            {report.purchases.map((purchase) => {
              const entry =
                report.wallets.find((w) =>
                  w.audit?.lines.some(
                    (l) => l.bookingId === purchase.bookingId && l.purchase && w.serviceId === purchase.serviceId
                  )
                ) ??
                report.wallets.find((w) =>
                  w.audit?.lines.some(
                    (l) => l.bookingId === purchase.bookingId && l.purchase && l.purchase.includes(purchase.serviceName)
                  )
                );
              const row = entry?.audit?.lines.find((l) => l.bookingId === purchase.bookingId);
              return (
                <tr key={purchase.id}>
                  <td>
                    {dateText(purchase.purchasedOn)}
                    <div>
                      <BookingSource id={purchase.bookingId} />
                    </div>
                  </td>
                  <td className="min-w-16">
                    {purchase.serviceName}
                    {purchase.packageKey ? (
                      <div className="text-xs text-[var(--mos-text-secondary)]">{purchase.packageKey}</div>
                    ) : null}
                    {purchase.quantity != null && purchase.quantity > 1 ? ` ×${purchase.quantity}` : ''}
                  </td>
                  <td>
                    {row?.mode} {row?.from && (row.from === 'OLD' ? '· Dùng gói cũ' : '· Dùng gói mới')}
                    <div>{row?.formula || 'Cần xác minh'}</div>
                  </td>
                  <td className={entry?.audit?.needsReview ? styles.warn : styles.ok}>
                    {dateText(row?.after?.expiresOn)}
                  </td>
                </tr>
              );
            })}
          </ReportTable>
        ) : (
          <p className="text-sm text-[var(--mos-text-secondary)]">Chưa tìm thấy booking mua gói đã hoàn thành.</p>
        )}
      </section>
      <section id="loca-audit" className={styles.part}>
        <h3>
          <AppIcon icon={ListChecks} size={17} /> Đối soát từng booking
        </h3>
        <p className={styles.muted}>
          N · Nối mới / R · Dặm mi. Chọn Kiểm tra để xác nhận ngoại lệ và tính lại từ booking đó.
        </p>
        {report.wallets.map((wallet) => (
          <LocaCareAuditView key={wallet.id} wallet={wallet} {...review} />
        ))}
      </section>
      <details className={styles.part} id="loca-ledger">
        <summary className="cursor-pointer font-semibold">Giao dịch gốc theo ví</summary>

        {report.wallets.map((wallet) => (
          <section id={`loca-ledger-${wallet.id}`} key={wallet.id} className="flex min-w-0 flex-col gap-2.5">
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
                        <div className="flex flex-wrap items-center gap-x-2">
                          {ledgerLabels[event.kind]}
                          <b className={event.kind === 'CREDIT' ? styles.ok : ''}>
                            {deltaText(event.normalDelta, 'N')} {deltaText(event.refillDelta, 'R')}
                          </b>
                          {event.bookingId != null && <BookingSource id={event.bookingId} />}
                        </div>
                        {event.serviceName && <div className={styles.meta}>{event.serviceName}</div>}
                      </td>
                      <td>
                        {event.remaining ? (
                          <span className={styles.counts}>
                            <b className={styles.normal}>{event.remaining.normal}N</b>
                            <b className={styles.refill}>{event.remaining.refill}R</b>
                          </span>
                        ) : (
                          <span className={styles.warn}>Chưa đủ dữ liệu</span>
                        )}
                      </td>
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
      </details>

      <LocaCareEvidence report={report} />
    </article>
  );
}
