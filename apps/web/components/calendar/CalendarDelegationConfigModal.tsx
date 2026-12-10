'use client';

import React, { useState } from 'react';
import { Popconfirm, Select, Switch } from 'antd';
import { Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import {
  vietnameseSearchFilter,
  type MosCalendarDelegationDto,
  type MosChatStaffMember,
  type UpsertMosCalendarDelegationRequest,
} from '@mos-lab/shared';
import { AdaptiveModal, AdaptiveOverlayFooter, StatusTag } from '../ui';

export interface CalendarDelegationConfigModalProps {
  open: boolean;
  onClose: () => void;
  currentStaffId: number | null;
  staffDirectory: MosChatStaffMember[];
  delegations: MosCalendarDelegationDto[];
  onUpsertDelegation: (payload: UpsertMosCalendarDelegationRequest) => Promise<boolean>;
  onDeleteDelegation: (delegationId: number) => Promise<boolean>;
}

export const CalendarDelegationConfigModal: React.FC<CalendarDelegationConfigModalProps> = ({
  open,
  onClose,
  currentStaffId,
  staffDirectory,
  delegations,
  onUpsertDelegation,
  onDeleteDelegation,
}) => {
  const [executiveId, setExecutiveId] = useState<number | undefined>(() => currentStaffId || undefined);
  const [secretaryId, setSecretaryId] = useState<number | undefined>(undefined);
  const [canDirectBook, setCanDirectBook] = useState(true);
  const [canPropose, setCanPropose] = useState(true);
  const [canEditEvents, setCanEditEvents] = useState(true);
  const [canRsvp, setCanRsvp] = useState(true);
  const [canViewPrivateDetails, setCanViewPrivateDetails] = useState(false);
  const [saving, setSaving] = useState(false);

  const staffOptions = staffDirectory.map((s) => ({
    value: s.id,
    label: `${s.displayName} (${s.role})`,
  }));

  const handleAdd = async () => {
    const exec = executiveId || currentStaffId || undefined;
    if (!exec || !secretaryId || exec === secretaryId) return;
    setSaving(true);
    try {
      const ok = await onUpsertDelegation({
        executiveStaffId: exec,
        secretaryStaffId: secretaryId,
        canDirectBook,
        canPropose,
        canEditEvents,
        canRsvp,
        canViewPrivateDetails,
        isActive: true,
      });
      if (ok) setSecretaryId(undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      intent="form"
      zIndex={1060}
      destroyOnHidden
      title={
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-amber-500" />
          <span>Cấu hình Ủy quyền Thư ký Lịch hẹn</span>
        </div>
      }
      footer={
        <AdaptiveOverlayFooter className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold cursor-pointer"
          >
            Đóng
          </button>
        </AdaptiveOverlayFooter>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-3">
          <div className="font-extrabold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
            <Plus size={14} />
            <span>Thêm hoặc cập nhật Thư ký quản lý lịch</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] font-semibold text-neutral-500 mb-1">Lịch của Sếp / Quản lý</div>
              <Select
                showSearch
                filterOption={vietnameseSearchFilter}
                value={executiveId ?? currentStaffId ?? undefined}
                onChange={(v) => setExecutiveId(v)}
                placeholder="Chọn Sếp..."
                className="w-full"
                getPopupContainer={(n) => n.parentElement || document.body}
                options={staffOptions}
              />
            </div>

            <div>
              <div className="text-[11px] font-semibold text-neutral-500 mb-1">Thư ký được ủy quyền</div>
              <Select
                showSearch
                filterOption={vietnameseSearchFilter}
                value={secretaryId}
                onChange={(v) => setSecretaryId(v)}
                placeholder="Chọn Thư ký..."
                className="w-full"
                getPopupContainer={(n) => n.parentElement || document.body}
                options={staffOptions.filter((o) => o.value !== (executiveId ?? currentStaffId))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <Switch size="small" checked={canDirectBook} onChange={setCanDirectBook} />
              <span>Đặt chốt ngay</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <Switch size="small" checked={canPropose} onChange={setCanPropose} />
              <span>Đề xuất duyệt</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <Switch size="small" checked={canEditEvents} onChange={setCanEditEvents} />
              <span>Sửa / Dời lịch</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <Switch size="small" checked={canRsvp} onChange={setCanRsvp} />
              <span>RSVP thay Sếp</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer col-span-2">
              <Switch size="small" checked={canViewPrivateDetails} onChange={setCanViewPrivateDetails} />
              <span>Xem chi tiết lịch Riêng tư (mặc định ẩn)</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving || !secretaryId || !(executiveId ?? currentStaffId)}
              onClick={() => void handleAdd()}
              className="h-8 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Đang lưu...' : 'Lưu ủy quyền'}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500">
            Danh sách ủy quyền hiện tại ({delegations.length})
          </div>

          {delegations.length === 0 ? (
            <div className="text-neutral-500 py-3 text-center border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl">
              Chưa có cấu hình ủy quyền Thư ký nào.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
              {delegations.map((del) => (
                <div
                  key={del.id}
                  className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 bg-white dark:bg-neutral-900/60 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <UserCheck size={14} className="text-emerald-500 shrink-0" />
                      <span className="font-extrabold truncate">{del.secretaryName}</span>
                      <span className="text-neutral-400">→</span>
                      <span className="font-bold text-amber-600 dark:text-amber-300 truncate">{del.executiveName}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusTag
                        status={del.isActive ? 'success' : 'default'}
                        label={del.isActive ? 'Đang hiệu lực' : 'Tạm tắt'}
                      />
                      <Popconfirm
                        title="Xóa ủy quyền Thư ký này?"
                        okText="Xóa"
                        cancelText="Hủy"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => void onDeleteDelegation(del.id)}
                      >
                        <button
                          type="button"
                          aria-label="Xóa ủy quyền"
                          className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </Popconfirm>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-600 dark:text-neutral-300">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <Switch
                        size="small"
                        checked={del.canDirectBook}
                        onChange={(v) =>
                          void onUpsertDelegation({
                            executiveStaffId: del.executiveStaffId,
                            secretaryStaffId: del.secretaryStaffId,
                            canDirectBook: v,
                          })
                        }
                      />
                      <span>Đặt chốt</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <Switch
                        size="small"
                        checked={del.canPropose}
                        onChange={(v) =>
                          void onUpsertDelegation({
                            executiveStaffId: del.executiveStaffId,
                            secretaryStaffId: del.secretaryStaffId,
                            canPropose: v,
                          })
                        }
                      />
                      <span>Đề xuất</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <Switch
                        size="small"
                        checked={del.canEditEvents}
                        onChange={(v) =>
                          void onUpsertDelegation({
                            executiveStaffId: del.executiveStaffId,
                            secretaryStaffId: del.secretaryStaffId,
                            canEditEvents: v,
                          })
                        }
                      />
                      <span>Sửa/Dời</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <Switch
                        size="small"
                        checked={del.canRsvp}
                        onChange={(v) =>
                          void onUpsertDelegation({
                            executiveStaffId: del.executiveStaffId,
                            secretaryStaffId: del.secretaryStaffId,
                            canRsvp: v,
                          })
                        }
                      />
                      <span>RSVP thay</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <Switch
                        size="small"
                        checked={del.canViewPrivateDetails}
                        onChange={(v) =>
                          void onUpsertDelegation({
                            executiveStaffId: del.executiveStaffId,
                            secretaryStaffId: del.secretaryStaffId,
                            canViewPrivateDetails: v,
                          })
                        }
                      />
                      <span>Xem lịch Riêng tư</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdaptiveModal>
  );
};
