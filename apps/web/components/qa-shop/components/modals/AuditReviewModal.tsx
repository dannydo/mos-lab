'use client';

import { AdaptiveDrawer, AdaptiveModal } from '~/components/ui';
import React from 'react';
import { Button, Tag, Space, Divider } from 'antd';
import {
  SafetyCertificateOutlined,
  CloseOutlined,
  PrinterOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  MinusCircleOutlined,
  PictureOutlined,
} from '@ant-design/icons';
import { SafeAny } from '@mos-lab/shared';
import { AuditRate, renderSeverityDot, renderAuditStatusTag } from '../../types/qa-shop.types';

interface AuditReviewModalProps {
  open: boolean;
  selectedAudit: SafeAny | null;
  isMobileScreen: boolean;
  reviewFilterTab: 'ALL' | 'PASS' | 'FAIL' | 'NA' | 'PHOTO';
  setReviewFilterTab: (tab: 'ALL' | 'PASS' | 'FAIL' | 'NA' | 'PHOTO') => void;
  onPreviewPhoto: (url: string) => void;
  onClose: () => void;
}

export const AuditReviewModal: React.FC<AuditReviewModalProps> = ({
  open,
  selectedAudit,
  isMobileScreen,
  reviewFilterTab,
  setReviewFilterTab,
  onPreviewPhoto,
  onClose,
}) => {
  if (!selectedAudit) return null;

  // Filter items in review based on reviewFilterTab
  const allAuditItems: SafeAny[] = selectedAudit.items || [];
  const filteredItems = allAuditItems.filter((itm: SafeAny) => {
    if (reviewFilterTab === 'PASS') return itm.result === 'PASS';
    if (reviewFilterTab === 'FAIL') return itm.result === 'FAIL';
    if (reviewFilterTab === 'NA') return itm.result === 'NA';
    if (reviewFilterTab === 'PHOTO') return itm.photoUrls && itm.photoUrls.length > 0;
    return true;
  });

  const passedCount = allAuditItems.filter((i) => i.result === 'PASS').length;
  const failedCount = allAuditItems.filter((i) => i.result === 'FAIL').length;
  const naCount = allAuditItems.filter((i) => i.result === 'NA').length;
  const photoCount = allAuditItems.filter((i) => i.photoUrls && i.photoUrls.length > 0).length;

  if (isMobileScreen) {
    return (
      <AdaptiveDrawer
        intent="detail"
        aria-label="Chi tiết biên bản kiểm tra"
        placement="bottom"
        height="100dvh"
        open={open}
        onClose={onClose}
        closable={false}
        zIndex={1050}
        styles={{
          body: { padding: 0, paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' },
        }}
        destroyOnHidden
        getContainer={() => document.body}
      >
        <div className="flex flex-col h-full bg-[var(--mos-surface-muted)] text-[var(--mos-text)] font-sans">
          {/* 1. Mobile Sticky Top Header */}
          <div className="p-3 bg-[var(--mos-surface)] border-b border-[var(--mos-surface-border)] flex items-center justify-between gap-2 shrink-0 shadow-md">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-mos-accent-text font-bold">
                <SafetyCertificateOutlined />
                <span className="truncate">{selectedAudit.branchName}</span>
              </div>
              <div className="text-[11px] text-[var(--mos-text-muted)] truncate pt-0.5">
                {selectedAudit.auditDate} · Ca {selectedAudit.shift || 'Sáng'} · {selectedAudit.auditorName}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right">
                <div className="text-[10px] text-[var(--mos-text-muted)] uppercase font-semibold">Điểm</div>
                <div className="text-lg font-extrabold tabular-nums leading-none">
                  <AuditRate record={selectedAudit} />
                </div>
              </div>
              <Button
                aria-label="Đóng biên bản"
                type="text"
                icon={<CloseOutlined className="text-[var(--mos-text-muted)] text-base" />}
                onClick={onClose}
                className="min-w-11 min-h-11 flex items-center justify-center p-0 text-[var(--mos-text)] hover:text-mos-accent-text"
              />
            </div>
          </div>

          {/* 2. Mobile Filter Pills */}
          <div className="px-3 py-2 bg-[var(--mos-surface)] border-b border-[var(--mos-surface-border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              aria-pressed={reviewFilterTab === 'ALL'}
              onClick={() => setReviewFilterTab('ALL')}
              className={`min-h-10 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 transition-all ${
                reviewFilterTab === 'ALL'
                  ? 'bg-mos-accent text-mos-on-accent shadow-xs'
                  : 'bg-[var(--mos-surface-muted)] text-[var(--mos-text)] hover:bg-[var(--mos-surface-muted)]'
              }`}
            >
              Tất cả ({allAuditItems.length})
            </button>
            <button
              type="button"
              aria-pressed={reviewFilterTab === 'FAIL'}
              onClick={() => setReviewFilterTab('FAIL')}
              className={`min-h-10 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 transition-all ${
                reviewFilterTab === 'FAIL'
                  ? 'bg-mos-accent text-mos-on-accent shadow-xs'
                  : 'bg-[var(--mos-surface-muted)] text-[var(--mos-error-text)] hover:bg-[var(--mos-surface-muted)]'
              }`}
            >
              Không đạt ({failedCount})
            </button>
            <button
              type="button"
              aria-pressed={reviewFilterTab === 'PASS'}
              onClick={() => setReviewFilterTab('PASS')}
              className={`min-h-10 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 transition-all ${
                reviewFilterTab === 'PASS'
                  ? 'bg-mos-accent text-mos-on-accent shadow-xs'
                  : 'bg-[var(--mos-surface-muted)] text-[var(--mos-success-text)] hover:bg-[var(--mos-surface-muted)]'
              }`}
            >
              Đạt ({passedCount})
            </button>
            <button
              type="button"
              aria-pressed={reviewFilterTab === 'NA'}
              onClick={() => setReviewFilterTab('NA')}
              className={`min-h-10 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 transition-all ${
                reviewFilterTab === 'NA'
                  ? 'bg-[var(--mos-surface-muted)] text-white shadow-xs'
                  : 'bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)] hover:bg-[var(--mos-surface-muted)]'
              }`}
            >
              N/A ({naCount})
            </button>
            <button
              type="button"
              aria-pressed={reviewFilterTab === 'PHOTO'}
              onClick={() => setReviewFilterTab('PHOTO')}
              className={`min-h-10 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 transition-all ${
                reviewFilterTab === 'PHOTO'
                  ? 'bg-mos-accent text-mos-on-accent shadow-xs'
                  : 'bg-[var(--mos-surface-muted)] text-mos-accent-text hover:bg-[var(--mos-surface-muted)]'
              }`}
            >
              Có ảnh ({photoCount})
            </button>
          </div>

          {/* 3. Mobile Items List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {filteredItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--mos-text-muted)]">
                Không có tiêu chí nào phù hợp với bộ lọc.
              </div>
            ) : (
              filteredItems.map((itm: SafeAny, idx: number) => {
                const isFail = itm.result === 'FAIL';
                const isPass = itm.result === 'PASS';
                const isNa = itm.result === 'NA';

                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border transition-all ${
                      isFail
                        ? 'bg-[var(--mos-surface-muted)] border-[var(--mos-error-text)] text-[var(--mos-text)]'
                        : isPass
                          ? 'bg-[var(--mos-surface)] border-[var(--mos-surface-border)] text-[var(--mos-text)]'
                          : 'bg-[var(--mos-surface)] border-[var(--mos-surface-border)] text-[var(--mos-text-muted)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold leading-snug line-clamp-2">
                          {itm.itemTitle || itm.title || itm.itemId}
                        </div>
                        {itm.secTitle && (
                          <div className="text-[10px] text-[var(--mos-text-muted)] truncate mt-0.5">
                            [{itm.secTitle}]
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5">
                        {isFail && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-[var(--mos-error-text)] border border-rose-500/40">
                            KHÔNG ĐẠT
                          </span>
                        )}
                        {isPass && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-[var(--mos-success-text)] border border-emerald-500/40">
                            ĐẠT
                          </span>
                        )}
                        {isNa && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)] border border-[var(--mos-surface-border)]">
                            N/A
                          </span>
                        )}
                      </div>
                    </div>

                    {itm.note && (
                      <div className="mt-2 p-2 rounded bg-[var(--mos-surface-muted)] border border-[var(--mos-surface-border)] text-[11px] text-[var(--mos-text)]">
                        <span className="font-semibold text-[var(--mos-error-text)]">Ghi chú: </span>
                        {itm.note}
                      </div>
                    )}

                    {itm.photoUrls && itm.photoUrls.length > 0 && (
                      <div className="mt-2 flex items-center gap-2 overflow-x-auto py-1">
                        {itm.photoUrls.map((url: string, pIdx: number) => (
                          <button
                            key={pIdx}
                            type="button"
                            onClick={() => onPreviewPhoto(url)}
                            className="relative w-14 h-14 rounded-lg overflow-hidden border border-[var(--mos-surface-border)] shrink-0 focus:outline-none focus:ring-2 focus:ring-purple-500"
                          >
                            <img src={url} alt="Bằng chứng" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* 4. Mobile Bottom Action Bar */}
          <div className="p-3 bg-[var(--mos-surface)] border-t border-[var(--mos-surface-border)] flex items-center gap-2 shrink-0">
            <Button
              onClick={onClose}
              className="flex-1 bg-[var(--mos-surface-muted)] text-[var(--mos-text)] border-[var(--mos-surface-border)] font-semibold text-xs h-11 rounded-xl"
            >
              Đóng
            </Button>
            <Button
              type="primary"
              size="large"
              icon={<PrinterOutlined />}
              onClick={() => window.print()}
              className="flex-1 font-bold text-xs h-11 rounded-xl border-none"
            >
              In / Xuất PDF
            </Button>
          </div>
        </div>
      </AdaptiveDrawer>
    );
  }

  // Desktop Modal view
  return (
    <AdaptiveModal
      intent="detail"
      title={
        <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
          <span className="flex items-center gap-2 text-base font-bold text-[var(--mos-text)]">
            <SafetyCertificateOutlined className="text-purple-600 dark:text-mos-accent-text" />
            Chi Tiết Biên Bản Kiểm Tra {selectedAudit?.id || ''}
          </span>
          <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)] font-medium">
            {selectedAudit.branchName} · Ngày {selectedAudit.auditDate} · Ca {selectedAudit.shift || 'Sáng'}
          </span>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
        <Button key="print" type="primary" icon={<PrinterOutlined />} onClick={() => window.print()}>
          In / Xuất PDF
        </Button>,
      ]}
      destroyOnHidden
      zIndex={1050}
      getContainer={() => document.body}
    >
      <div className="space-y-4 py-2">
        {/* Summary Top Banner */}
        <div className="p-4 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[var(--mos-text)]">{selectedAudit.branchName}</div>
            <div className="text-xs text-[var(--mos-text-muted)]">
              Người kiểm tra: <span className="font-semibold text-[var(--mos-text)]">{selectedAudit.auditorName}</span>
            </div>
            <div className="text-xs text-[var(--mos-text-muted)]">
              Thời gian: {selectedAudit.auditDate} (Ca {selectedAudit.shift || 'Sáng'})
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-center">
              <div className="text-xs text-[var(--mos-text-muted)]">Trạng thái</div>
              <div className="mt-1">{renderAuditStatusTag(selectedAudit.status, selectedAudit)}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-[var(--mos-text-muted)]">Điểm đánh giá</div>
              <div className="text-2xl font-extrabold tabular-nums">
                <AuditRate record={selectedAudit} />
              </div>
            </div>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-[var(--mos-surface-border)] pb-2">
          <Button
            size="small"
            type={reviewFilterTab === 'ALL' ? 'primary' : 'default'}
            aria-pressed={reviewFilterTab === 'ALL'}
            onClick={() => setReviewFilterTab('ALL')}
          >
            Tất cả ({allAuditItems.length})
          </Button>
          <Button
            size="small"
            danger={reviewFilterTab === 'FAIL'}
            type={reviewFilterTab === 'FAIL' ? 'primary' : 'default'}
            aria-pressed={reviewFilterTab === 'FAIL'}
            onClick={() => setReviewFilterTab('FAIL')}
          >
            Không đạt ({failedCount})
          </Button>
          <Button
            size="small"
            type={reviewFilterTab === 'PASS' ? 'primary' : 'default'}
            aria-pressed={reviewFilterTab === 'PASS'}
            onClick={() => setReviewFilterTab('PASS')}
          >
            Đạt ({passedCount})
          </Button>
          <Button
            size="small"
            type={reviewFilterTab === 'NA' ? 'primary' : 'default'}
            aria-pressed={reviewFilterTab === 'NA'}
            onClick={() => setReviewFilterTab('NA')}
          >
            N/A ({naCount})
          </Button>
          <Button
            size="small"
            type={reviewFilterTab === 'PHOTO' ? 'primary' : 'default'}
            icon={<PictureOutlined />}
            aria-pressed={reviewFilterTab === 'PHOTO'}
            onClick={() => setReviewFilterTab('PHOTO')}
          >
            Có ảnh ({photoCount})
          </Button>
        </div>

        {/* Items List */}
        <div className="max-h-[500px] overflow-y-auto space-y-2 pr-1">
          {filteredItems.map((itm: SafeAny, idx: number) => (
            <div
              key={idx}
              className={`p-3 rounded-lg border flex items-start justify-between gap-3 ${
                itm.result === 'FAIL'
                  ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60'
                  : 'bg-white dark:bg-[var(--mos-surface)] border-[var(--mos-surface-border)]'
              }`}
            >
              <div className="space-y-1 flex-1">
                <div className="text-xs font-bold text-[var(--mos-text)]">
                  {itm.itemTitle || itm.title || itm.itemId}
                </div>
                {itm.secTitle && <div className="text-[11px] text-[var(--mos-text-muted)]">[{itm.secTitle}]</div>}
                {itm.note && (
                  <div className="text-xs text-rose-600 dark:text-[var(--mos-error-text)] mt-1">
                    Ghi chú: {itm.note}
                  </div>
                )}
              </div>
              <div className="shrink-0 flex flex-col items-end gap-1.5">
                {itm.result === 'FAIL' && <Tag color="error">KHÔNG ĐẠT</Tag>}
                {itm.result === 'PASS' && <Tag color="success">ĐẠT</Tag>}
                {itm.result === 'NA' && <Tag color="default">N/A</Tag>}
                {itm.photoUrls && itm.photoUrls.length > 0 && (
                  <div className="flex gap-1 mt-1">
                    {itm.photoUrls.map((url: string, pIdx: number) => (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => onPreviewPhoto(url)}
                        className="w-10 h-10 rounded border border-[var(--mos-surface-border)] overflow-hidden hover:opacity-80"
                      >
                        <img src={url} alt="Bằng chứng" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdaptiveModal>
  );
};
