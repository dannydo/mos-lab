'use client';

import React, { useState, useMemo, useCallback } from 'react';
import type { ActorCashFloatSummaryDto, IosBookingListResponse, IosCustomerHistoryTab } from '@mos-lab/shared';
import { canDirectlySettleCounterPayment, canSwitchIosBranch } from '@mos-lab/shared';
import { PendingCounterSettlementBanner } from './incoming/PendingCounterSettlementBanner';
import { IosCashFloatBanner } from '../cash-float/IosCashFloatBanner';
import { IosCashFloatSheet } from '../cash-float/IosCashFloatSheet';
import { BookingItem, resolveCustomerBookingTab, sortDoneBookingsWithCheckoutFirst } from '../../state/mockData';
import {
  ActiveActorProfile,
  BookingScopeMode,
  IosUserRole,
  IosBranchConfig,
  IOS_AVAILABLE_BRANCHES,
} from '../../state/useIosAppState';
import { CvFeather2Badge, CvFeather1Badge } from '../ui-kit/CvFeatherLabels';
import { IosBranchSelectorSheet } from '../ui-kit/IosBranchSelectorSheet';
import { ComboWalletDetailModal } from '../ui-kit/ComboWalletDetailModal';
import { SegmentCounts } from './incoming/incomingBookingHelpers';
import { IncomingBookingCard } from './incoming/IncomingBookingCard';
import { IncomingBookingsModals } from './incoming/IncomingBookingsModals';
import { IncomingHeaderProfileButton } from './incoming/IncomingHeaderProfileButton';
import { RefreshCw, ChevronLeft, ChevronRight, ChevronDown, Calendar, Plus, Scissors } from 'lucide-react';
import { ComboIcon } from '~/components/ui';
import { useTheme } from '../../../../context/ThemeContext';
import MosAppLauncher from '../../../../components/layout/MosAppLauncher';

interface Screen01IncomingBookingsProps {
  bookings: BookingItem[];
  bookingSegment: 'INCOMING' | 'SERVICING' | 'DONE' | 'CANCEL';
  setBookingSegment: (seg: 'INCOMING' | 'SERVICING' | 'DONE' | 'CANCEL') => void;
  onSelectBooking: (bookingId: number) => void;
  activeServicingBooking?: BookingItem | null;
  onResumeServicing?: (bookingId: number) => void;
  counts?: SegmentCounts;
  isRefreshing?: boolean;
  lastRefreshedAt?: string | null;
  isLiveDb?: boolean;
  onRefreshDb?: () => void;
  dateOffset?: number;
  onDateOffsetChange?: (offset: number) => void;
  role?: IosUserRole;
  canSwitchRole?: boolean;
  onRoleChange?: (role: IosUserRole) => void;
  actor?: ActiveActorProfile;
  scopeMode?: BookingScopeMode;
  onScopeModeChange?: (scope: BookingScopeMode) => void;
  onOpenProfileMenu?: () => void;
  isAdmin?: boolean;
  onRevertToIncoming?: (bookingId: number) => void;
  selectedStoreId?: number;
  onSelectStoreId?: (storeId: number) => void;
  currentBranch?: IosBranchConfig;
  availableBranches?: IosBranchConfig[];
  totalStoreBookingsCount?: number;
  onOpenCreateBooking?: (kind?: 'LASH_SERVICE' | 'REMOVAL' | 'PACKAGE_SALE_LOG') => void;
  isSimulationMode?: boolean;
  userRole?: string | null;
  teamCodes?: readonly string[] | null;
  trainingMentorshipMeta?: IosBookingListResponse['trainingMentorshipMeta'] | null;
  actorCashFloat?: ActorCashFloatSummaryDto | null;
}

export function Screen01IncomingBookings({
  bookings,
  bookingSegment,
  setBookingSegment,
  onSelectBooking,
  activeServicingBooking,
  onResumeServicing,
  counts,
  isRefreshing,
  onRefreshDb,
  dateOffset = 0,
  onDateOffsetChange,
  role = 'CVL',
  actor,
  scopeMode = 'STORE_ALL',
  onScopeModeChange,
  isAdmin = false,
  isSimulationMode = false,
  onRevertToIncoming,
  selectedStoreId = 6,
  onSelectStoreId,
  currentBranch,
  availableBranches = IOS_AVAILABLE_BRANCHES,
  totalStoreBookingsCount,
  onOpenCreateBooking,
  onOpenProfileMenu,
  userRole,
  teamCodes,
  trainingMentorshipMeta,
  actorCashFloat,
}: Screen01IncomingBookingsProps) {
  // Modal chọn chi nhánh cho Admin
  const [isBranchSheetOpen, setIsBranchSheetOpen] = useState(false);
  const [isCashFloatOpen, setIsCashFloatOpen] = useState(false);

  // Invariant (UI-010): Chỉ Admin thực sự (và không ở vai trò CV/CVL/CVLL) mới được đổi chi nhánh
  const canSwitchBranch = canSwitchIosBranch({ isAdmin, iosRole: role });

  const effectiveBranch = useMemo(() => {
    if (currentBranch) return currentBranch;
    return availableBranches.find((b) => b.id === selectedStoreId) || availableBranches[0];
  }, [currentBranch, availableBranches, selectedStoreId]);

  // Modal xác nhận Admin trả khách về Chờ đón
  const [revertConfirmModal, setRevertConfirmModal] = useState<{
    isOpen: boolean;
    bookingId: number;
    customerName: string;
  } | null>(null);

  // Modal cảnh báo khi cố tình bấm check-in khách khác lúc đang có ca làm dở dang
  const [lockedCustomerModal, setLockedCustomerModal] = useState<{
    isOpen: boolean;
    attemptedCustomerName: string;
  } | null>(null);

  // Modal / Bottom Sheet xem đầy đủ ghi chú và thông tin khách hàng
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<BookingItem | null>(null);
  const [selectedDetailTab, setSelectedDetailTab] = useState<IosCustomerHistoryTab>('LASH_PHOTOS');
  const [walletModalBookingId, setWalletModalBookingId] = useState<number | null>(null);

  const activeWalletBooking = useMemo(
    () =>
      walletModalBookingId !== null
        ? bookings.find((b) => Number(b.id) === Number(walletModalBookingId)) || null
        : null,
    [bookings, walletModalBookingId]
  );

  const handleOpenLockedModal = useCallback(
    (attemptedCustomerName: string) => setLockedCustomerModal({ isOpen: true, attemptedCustomerName }),
    []
  );
  const handleOpenCustomerDetail = useCallback((bookingItem: BookingItem) => {
    setSelectedDetailTab('LASH_PHOTOS');
    setSelectedCustomerDetail(bookingItem);
  }, []);
  const handleOpenCustomerNotes = useCallback((bookingItem: BookingItem) => {
    setSelectedDetailTab('NOTES');
    setSelectedCustomerDetail(bookingItem);
  }, []);
  const handleOpenWalletModal = useCallback((bookingItem: BookingItem) => {
    setWalletModalBookingId(bookingItem.id);
  }, []);
  const handleOpenRevertModal = useCallback((bookingId: number, customerName: string) => {
    setRevertConfirmModal({ isOpen: true, bookingId, customerName });
  }, []);

  // 1. Quản lý ngày xem lịch hẹn (Hôm qua < Hôm nay > Ngày mai)
  const targetDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + dateOffset);
    return d;
  }, [dateOffset]);

  const dateLabel = useMemo(() => {
    if (dateOffset === 0) return 'Hôm nay';
    if (dateOffset === -1) return 'Hôm qua';
    if (dateOffset === 1) return 'Ngày mai';
    const dayNames = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    return dayNames[targetDate.getDay()];
  }, [dateOffset, targetDate]);

  const subDateLabel = useMemo(() => {
    const dd = String(targetDate.getDate()).padStart(2, '0');
    const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}`;
  }, [targetDate]);

  const filteredBookings = useMemo(() => {
    const matched = bookings.filter((b) => {
      const tab = resolveCustomerBookingTab(b, activeServicingBooking?.id);
      return tab === bookingSegment;
    });
    return bookingSegment === 'DONE' ? sortDoneBookingsWithCheckoutFirst(matched) : matched;
  }, [bookings, bookingSegment, activeServicingBooking]);

  const { themeMode } = useTheme();
  const isDark = themeMode === 'dark';
  const actorName = actor?.name || 'Thảo Ly';
  const isCvll = role === 'CVLL';
  const canMultiCheckIn = Boolean(isAdmin || role === 'CC' || role === 'CVLL' || role === 'STORE');

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden select-none transition-colors"
      style={{ backgroundColor: 'var(--background)', color: 'var(--mos-text)' }}
    >
      {/* 1. Single Native iOS Navigation Bar (Clean 1-row layout) */}
      <div
        className="h-12 px-3 border-b flex items-center justify-between gap-1.5 z-10 flex-shrink-0 transition-colors"
        style={{ backgroundColor: 'var(--mos-surface)', borderColor: 'var(--mos-surface-border)' }}
      >
        {/* Left: [9-Dot App Launcher] + Tên chi nhánh viết tắt ("ĐT" / "EP") + Refresh */}
        <div className="flex items-center gap-1.5 shrink-0">
          <MosAppLauncher
            currentApp="ios"
            userRole={userRole}
            teamCodes={teamCodes}
            displayName={actorName}
            onOpenProfile={onOpenProfileMenu}
            shape="circle"
          />
          <div
            className="flex items-center gap-1 border rounded-full pl-2 pr-1.5 py-1 shadow-xs"
            style={{
              backgroundColor: 'var(--mos-surface-muted)',
              borderColor: 'var(--mos-surface-border)',
              color: 'var(--mos-text)',
            }}
          >
            {canSwitchBranch ? (
              <button
                onClick={() => setIsBranchSheetOpen(true)}
                className="flex items-center gap-1.5 active:scale-95 cursor-pointer transition-all select-none"
                title={`${effectiveBranch.name} · Bấm để đổi chi nhánh (Admin)`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="text-[11.5px] font-black tracking-wider" style={{ color: 'var(--mos-text)' }}>
                  {effectiveBranch.code}
                </span>
                <ChevronDown className="w-3 h-3 shrink-0" style={{ color: 'var(--mos-text-muted)' }} />
              </button>
            ) : (
              <div
                className="flex items-center gap-1.5 select-none"
                title={`Chi nhánh ${effectiveBranch.name} (Cố định theo Chuyên Viên)`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-[11.5px] font-black tracking-wider" style={{ color: 'var(--mos-text)' }}>
                  {effectiveBranch.code}
                </span>
              </div>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRefreshDb?.();
              }}
              disabled={isRefreshing}
              className="p-0.5 rounded-full active:scale-90 transition-all cursor-pointer hover:opacity-80"
              style={{ color: 'var(--mos-text-muted)' }}
              title="Làm mới dữ liệu từ máy chủ"
            >
              <RefreshCw
                className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`}
                style={isRefreshing ? { color: 'var(--mos-accent)' } : undefined}
              />
            </button>
          </div>
        </div>

        {/* Right: Chuyển ngày < Hôm nay > + Nút mở Hồ sơ, Cài đặt cá nhân & Chế độ mô phỏng */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="flex items-center gap-0.5 px-1 py-0.5 rounded-full border shadow-inner"
            style={{
              backgroundColor: 'var(--mos-surface-muted)',
              borderColor: 'var(--mos-surface-border)',
            }}
          >
            <button
              onClick={() => onDateOffsetChange?.(dateOffset - 1)}
              className="w-6 h-6 rounded-full flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
              style={{ color: 'var(--mos-text-muted)' }}
              title="Xem ngày trước"
            >
              <ChevronLeft className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>

            <button
              onClick={() => onDateOffsetChange?.(0)}
              className="px-1.5 sm:px-2 py-0.5 flex items-center gap-1 cursor-pointer active:opacity-75"
              title={dateOffset !== 0 ? 'Bấm để về lại Hôm nay' : undefined}
            >
              <span
                className="text-[12px] font-black leading-tight"
                style={{ color: dateOffset === 0 ? 'var(--mos-accent)' : 'var(--mos-text)' }}
              >
                {dateLabel}
              </span>
              <span
                className="text-[10px] font-semibold tabular-nums leading-none"
                style={{ color: 'var(--mos-text-muted)' }}
              >
                {subDateLabel}
              </span>
            </button>

            <button
              onClick={() => onDateOffsetChange?.(dateOffset + 1)}
              className="w-6 h-6 rounded-full flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
              style={{ color: 'var(--mos-text-muted)' }}
              title="Xem ngày kế tiếp"
            >
              <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>

          <IncomingHeaderProfileButton
            actor={actor}
            actorName={actorName}
            isDark={isDark}
            isSimulationMode={isSimulationMode}
            onOpenProfileMenu={onOpenProfileMenu}
          />
        </div>
      </div>

      {/* 1.5 Superadmin Scope Switcher Toolbar (Chỉ hiển thị khi Admin kiểm thử các vai trò quầy / quản lý CC, STORE, CVLL - Ẩn tuyệt đối khi ở vai trò CVL để bảo mật 100%) */}
      {isAdmin && role !== 'CVL' && (
        <div
          className="px-3 py-1.5 border-b flex items-center justify-between z-10 flex-shrink-0"
          style={{
            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : 'rgba(245, 158, 11, 0.12)',
            borderColor: 'var(--mos-surface-border)',
          }}
        >
          <div className="flex items-center gap-1.5 font-extrabold text-[11px]" style={{ color: 'var(--mos-accent)' }}>
            <span className="w-1.5 h-1.5 rounded-full animate-ping" style={{ backgroundColor: 'var(--mos-accent)' }} />
            <span>Superadmin:</span>
          </div>

          <div
            className="flex items-center gap-1 p-0.5 rounded-full border"
            style={{
              backgroundColor: 'var(--mos-surface-muted)',
              borderColor: 'var(--mos-surface-border)',
            }}
          >
            <button
              onClick={() => onScopeModeChange?.('STORE_ALL')}
              className="px-2.5 py-0.5 rounded-full text-[10.5px] font-black transition-all cursor-pointer"
              style={
                scopeMode === 'STORE_ALL' || role === 'CC' || role === 'STORE'
                  ? { backgroundColor: 'var(--mos-accent)', color: 'var(--mos-accent-contrast)' }
                  : { color: 'var(--mos-text-muted)' }
              }
            >
              Toàn bộ sảnh ({totalStoreBookingsCount ?? bookings.length})
            </button>
            {role === 'CVLL' && (
              <button
                onClick={() => onScopeModeChange?.('MY_CUSTOMERS')}
                className="px-2.5 py-0.5 rounded-full text-[10.5px] font-black transition-all cursor-pointer inline-flex items-center gap-0.5"
                style={
                  scopeMode === 'MY_CUSTOMERS'
                    ? { backgroundColor: 'var(--mos-accent)', color: 'var(--mos-accent-contrast)' }
                    : { color: 'var(--mos-text-muted)' }
                }
              >
                <span>Lọc</span>
                <CvFeather2Badge />
                <span>({actor?.name || 'Thảo Ly'})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1.5b CVL Training / Official Status Strip */}
      {(role === 'CVL' || role === 'CVLL') && trainingMentorshipMeta && (
        <div
          className="px-3 py-1 border-b flex items-center justify-between gap-2 text-[10.5px] font-bold flex-shrink-0"
          style={{
            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : 'rgba(245, 158, 11, 0.1)',
            borderColor: 'var(--mos-surface-border)',
            color: 'var(--mos-accent)',
          }}
        >
          <span className="inline-flex items-center gap-1 min-w-0 truncate">
            {role === 'CVLL' ? <CvFeather2Badge /> : <CvFeather1Badge />}
            <span className="truncate">
              {trainingMentorshipMeta.status === 'TRAINING'
                ? `CVL Training${trainingMentorshipMeta.mentorName ? ` · Mentor ${trainingMentorshipMeta.mentorName}` : ''}`
                : 'CVL Chính thức'}
            </span>
          </span>
          {trainingMentorshipMeta.mentoringMenteeName && (
            <span className="shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-extrabold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
              Kèm 1-1: {trainingMentorshipMeta.mentoringMenteeName}
            </span>
          )}
        </div>
      )}

      {/* 2. Native iOS Segmented Control */}
      <div className="px-3 pt-2.5 pb-2 flex-shrink-0" style={{ backgroundColor: 'var(--background)' }}>
        <div
          className="p-1 rounded-2xl border grid grid-cols-3 gap-1 shadow-inner"
          style={{
            backgroundColor: 'var(--mos-surface-muted)',
            borderColor: 'var(--mos-surface-border)',
          }}
        >
          {(
            [
              { key: 'INCOMING', label: 'Chờ đón', badge: counts?.incoming ?? filteredBookings.length },
              { key: 'SERVICING', label: 'Đang làm', badge: counts?.servicing ?? 0 },
              { key: 'DONE', label: 'Đã xong', badge: counts?.done ?? 0 },
            ] as const
          ).map((seg) => {
            const active = bookingSegment === seg.key;
            return (
              <button
                key={seg.key}
                onClick={() => setBookingSegment(seg.key)}
                className={`py-1.5 px-2 rounded-xl text-[12px] transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  active ? 'shadow-sm font-black' : 'font-bold'
                }`}
                style={
                  active
                    ? { backgroundColor: 'var(--mos-surface)', color: 'var(--mos-accent)' }
                    : { color: 'var(--mos-text-muted)' }
                }
              >
                <span>{seg.label}</span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded-full font-black tabular-nums leading-none"
                  style={
                    active
                      ? { backgroundColor: 'var(--mos-accent)', color: 'var(--mos-accent-contrast)' }
                      : { backgroundColor: 'var(--mos-surface-border)', color: 'var(--mos-text-muted)' }
                  }
                >
                  {seg.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {onOpenCreateBooking && (
        <div className="px-3 pb-1.5 grid grid-cols-3 gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="open-create-booking-btn"
            onClick={() => onOpenCreateBooking('LASH_SERVICE')}
            className="py-1.5 px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 transition-all active:scale-98 cursor-pointer"
            style={{
              backgroundColor: 'var(--mos-surface)',
              borderColor: 'var(--mos-surface-border)',
              color: 'var(--mos-text)',
            }}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--mos-accent)' }} />
            <span className="truncate">Tạo Lịch Hẹn</span>
          </button>
          <button
            type="button"
            data-testid="open-removal-booking-btn"
            onClick={() => onOpenCreateBooking('REMOVAL')}
            className={`py-1.5 px-2 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition-all active:scale-98 cursor-pointer ${
              isDark
                ? 'bg-rose-950/35 border-rose-500/45 text-rose-300 hover:bg-rose-950/55'
                : 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
            }`}
          >
            <Scissors className="w-3.5 h-3.5 shrink-0 text-rose-500" />
            <span className="truncate">Tháo Mi</span>
          </button>
          <button
            type="button"
            data-testid="open-package-sale-log-btn"
            onClick={() => onOpenCreateBooking('PACKAGE_SALE_LOG')}
            className={`py-1.5 px-2 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition-all active:scale-98 cursor-pointer ${
              isDark
                ? 'bg-emerald-950/35 border-emerald-500/45 text-emerald-300 hover:bg-emerald-950/55'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <ComboIcon className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
            <span className="truncate">Bán Gói</span>
          </button>
        </div>
      )}

      <div className="px-3 pt-1.5">
        <IosCashFloatBanner summary={actorCashFloat} isDark={isDark} onOpenSheet={() => setIsCashFloatOpen(true)} />
      </div>

      <PendingCounterSettlementBanner
        bookings={bookings}
        bookingSegment={bookingSegment}
        isDark={isDark}
        canDirectCounterSettle={canDirectlySettleCounterPayment(actor?.tier || (isAdmin ? 'ADMIN' : role), {
          hasActiveCashFloatWallet: actorCashFloat?.status === 'ACTIVE',
        })}
        onSelectDoneTab={() => setBookingSegment('DONE')}
        onSelectBooking={onSelectBooking}
      />

      {/* 3. Customer Booking Cards (Số thứ tự đặt góc Avatar, không tốn diện tích card!) */}
      <div
        className="flex-1 overflow-y-auto px-3 py-1 space-y-2.5 pb-20"
        style={{ backgroundColor: 'var(--background)' }}
      >
        {filteredBookings.length === 0 ? (
          <div className="text-center py-20 text-xs px-4 space-y-3" style={{ color: 'var(--mos-text-muted)' }}>
            <div
              className="w-12 h-12 rounded-full border flex items-center justify-center mx-auto"
              style={{
                backgroundColor: 'var(--mos-surface)',
                borderColor: 'var(--mos-surface-border)',
                color: 'var(--mos-accent)',
              }}
            >
              <Calendar className="w-6 h-6 stroke-[1.8]" />
            </div>
            <p className="font-medium" style={{ color: 'var(--mos-text-muted)' }}>
              {dateOffset !== 0
                ? `Chưa có lịch hẹn nào cho ngày ${subDateLabel} (${dateLabel}).`
                : isRefreshing
                  ? 'Đang đồng bộ dữ liệu từ hệ thống...'
                  : 'Hiện tại chưa có khách trong mục này.'}
            </p>
            {dateOffset !== 0 && (
              <button
                onClick={() => onDateOffsetChange?.(0)}
                className="px-3.5 py-1.5 rounded-full font-extrabold text-[11px] shadow-sm active:scale-95 transition-transform cursor-pointer"
                style={{ backgroundColor: 'var(--mos-accent)', color: 'var(--mos-accent-contrast)' }}
              >
                Về lại Hôm nay
              </button>
            )}
            {onOpenCreateBooking && bookingSegment === 'INCOMING' && (
              <button
                type="button"
                onClick={() => onOpenCreateBooking('LASH_SERVICE')}
                className="ml-2 px-3.5 py-1.5 rounded-full font-extrabold text-[11px] border shadow-xs active:scale-95 transition-transform cursor-pointer"
                style={{
                  backgroundColor: 'var(--mos-surface)',
                  borderColor: 'var(--mos-accent)',
                  color: 'var(--mos-accent)',
                }}
              >
                + Tạo Lịch Hẹn
              </button>
            )}
          </div>
        ) : (
          filteredBookings.map((b, idx) => (
            <IncomingBookingCard
              key={b.id}
              booking={b}
              idx={idx}
              bookingSegment={bookingSegment}
              activeServicingBooking={activeServicingBooking}
              dateOffset={dateOffset}
              isCvll={isCvll}
              canMultiCheckIn={canMultiCheckIn}
              isAdmin={isAdmin}
              actor={actor}
              onSelectBooking={onSelectBooking}
              onResumeServicing={onResumeServicing}
              onOpenLockedModal={handleOpenLockedModal}
              onOpenCustomerDetail={handleOpenCustomerDetail}
              onOpenCustomerNotes={handleOpenCustomerNotes}
              onOpenWalletModal={handleOpenWalletModal}
              onOpenRevertModal={handleOpenRevertModal}
            />
          ))
        )}
      </div>

      <ComboWalletDetailModal
        booking={activeWalletBooking}
        isOpen={Boolean(activeWalletBooking)}
        onClose={() => setWalletModalBookingId(null)}
        isAdmin={isAdmin}
        isSimulationMode={isSimulationMode}
        onUpdated={() => onRefreshDb?.()}
      />

      <IncomingBookingsModals
        lockedCustomerModal={lockedCustomerModal}
        setLockedCustomerModal={setLockedCustomerModal}
        revertConfirmModal={revertConfirmModal}
        setRevertConfirmModal={setRevertConfirmModal}
        selectedCustomerDetail={selectedCustomerDetail}
        setSelectedCustomerDetail={setSelectedCustomerDetail}
        initialHistoryTab={selectedDetailTab}
        onNoteCreated={() => onRefreshDb?.()}
        activeServicingBooking={activeServicingBooking}
        isSimulationMode={isSimulationMode}
        isCvll={isCvll}
        canMultiCheckIn={canMultiCheckIn}
        isAdmin={isAdmin}
        onSelectBooking={onSelectBooking}
        onResumeServicing={onResumeServicing}
        onRevertToIncoming={onRevertToIncoming}
      />

      {/* 5. Sheet chọn chi nhánh cho Admin */}
      {canSwitchBranch && (
        <IosBranchSelectorSheet
          isOpen={isBranchSheetOpen}
          onClose={() => setIsBranchSheetOpen(false)}
          selectedStoreId={selectedStoreId}
          onSelectBranch={(storeId) => {
            onSelectStoreId?.(storeId);
          }}
          availableBranches={availableBranches}
        />
      )}
      <IosCashFloatSheet
        isOpen={isCashFloatOpen}
        isDark={isDark}
        initialSummary={actorCashFloat}
        onClose={() => setIsCashFloatOpen(false)}
        onUpdated={() => onRefreshDb?.()}
      />
    </div>
  );
}
