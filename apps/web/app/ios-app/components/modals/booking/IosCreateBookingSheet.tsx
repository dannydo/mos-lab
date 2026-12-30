'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X, Sparkles, FlaskConical, Loader2, Scissors, CalendarPlus } from 'lucide-react';
import { ComboIcon } from '~/components/ui';
import {
  getVietnamDateYmd,
  type IosBookingAssignableStaffOption,
  type IosBookingItem,
  type IosBookingServiceCatalogItem,
  type IosCustomerLookupCandidate,
  type IosStaffOverlapConflictItem,
  type IosUserRole,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { useTheme } from '../../../../../context/ThemeContext';
import { IosCreateBookingCustomerSection } from './IosCreateBookingCustomerSection';
import { IosCreateBookingServiceSection } from './IosCreateBookingServiceSection';
import { IosCreateBookingScheduleSection, type IosBookingTimingMode } from './IosCreateBookingScheduleSection';
import {
  addDaysToYmd,
  buildCreateBookingPayload,
  DEFAULT_BOOKING_SERVICES,
  filterLashServicesExcludingRemoval,
  findLocalBookingConflicts,
  getRoundedVietnamTimeHm,
  inferPrefillFromSearchQuery,
  pickSuggestedServiceForCustomer,
  resolveCreateBookingPrimaryLabel,
  type IosBookingCreatedOptions,
  type IosCreateBookingKind,
} from './iosCreateBookingHelpers';

export type { IosBookingCreatedOptions, IosCreateBookingKind };

interface IosCreateBookingSheetProps {
  isOpen: boolean;
  initialBookingKind?: IosCreateBookingKind;
  onClose: () => void;
  isSimulationMode: boolean;
  selectedStoreId: number;
  branchName?: string;
  targetDate: string;
  actorStaffId?: number;
  actorStaffName?: string;
  actorRole?: IosUserRole;
  existingBookings?: IosBookingItem[];
  rebookFromBooking?: IosBookingItem | null;
  onCreated: (booking?: IosBookingItem, options?: IosBookingCreatedOptions) => void;
}

export function IosCreateBookingSheet({
  isOpen,
  initialBookingKind = 'LASH_SERVICE',
  onClose,
  isSimulationMode,
  selectedStoreId,
  branchName,
  targetDate,
  actorStaffId,
  actorStaffName,
  actorRole = 'CVL',
  existingBookings = [],
  rebookFromBooking = null,
  onCreated,
}: IosCreateBookingSheetProps) {
  const { themeMode } = useTheme();
  const isDark = themeMode === 'dark';
  const todayVn = getVietnamDateYmd();
  const isCvlRole = actorRole === 'CVL';
  const isRebookMode = Boolean(rebookFromBooking);

  const [bookingKind, setBookingKind] = useState<IosCreateBookingKind>(initialBookingKind);
  const [customerMode, setCustomerMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [searchQuery, setSearchQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<IosCustomerLookupCandidate[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<IosCustomerLookupCandidate | null>(null);

  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [customerDateOfBirth, setCustomerDateOfBirth] = useState('');
  const [referrerPhone, setReferrerPhone] = useState('');

  const [services, setServices] = useState<IosBookingServiceCatalogItem[]>(DEFAULT_BOOKING_SERVICES);
  const [selectedService, setSelectedService] = useState<IosBookingServiceCatalogItem>(
    () => filterLashServicesExcludingRemoval(DEFAULT_BOOKING_SERVICES)[0]
  );
  const [suggestedReasonLabel, setSuggestedReasonLabel] = useState<string | undefined>(undefined);
  const [suggestedServiceId, setSuggestedServiceId] = useState<number | undefined>(undefined);
  const [serviceSearch, setServiceSearch] = useState('');

  const [timingMode, setTimingMode] = useState<IosBookingTimingMode>('WALKIN_NOW');
  const [dateStr, setDateStr] = useState(targetDate);
  const [timeSlot, setTimeSlot] = useState(() => getRoundedVietnamTimeHm(5));
  const [bookingChannel, setBookingChannel] = useState<string>('WalkIn');
  const [assignedStaffId, setAssignedStaffId] = useState<number>(() => (isCvlRole ? Number(actorStaffId || 0) : 0));
  const [assignableStaff, setAssignableStaff] = useState<IosBookingAssignableStaffOption[]>([]);
  const [remoteConflicts, setRemoteConflicts] = useState<IosStaffOverlapConflictItem[]>([]);
  const [bookingNote, setBookingNote] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Initialize state whenever sheet opens
  useEffect(() => {
    if (!isOpen) return;
    const isRebook = Boolean(rebookFromBooking);
    const defaultTiming: IosBookingTimingMode = isRebook || targetDate !== todayVn ? 'SCHEDULED' : 'WALKIN_NOW';
    const initialDate = isRebook ? addDaysToYmd(todayVn, 21) : targetDate;
    const initialTime =
      initialBookingKind === 'PACKAGE_SALE_LOG'
        ? getRoundedVietnamTimeHm(1)
        : isRebook
          ? '10:30'
          : defaultTiming === 'WALKIN_NOW'
            ? getRoundedVietnamTimeHm(5)
            : '15:00';

    setBookingKind(initialBookingKind);
    setCustomerMode('EXISTING');
    setSearchQuery('');
    setLookupResults([]);
    setSelectedCandidate(null);
    setNewCustomerName('');
    setNewCustomerPhone('');
    setCustomerDateOfBirth('');
    setReferrerPhone('');
    setServiceSearch('');
    setTimingMode(defaultTiming);
    setDateStr(initialDate);
    setTimeSlot(initialTime);
    setBookingChannel(isRebook ? (isCvlRole ? 'WalkIn' : 'CC') : defaultTiming === 'WALKIN_NOW' ? 'WalkIn' : 'CC');
    setAssignedStaffId(
      isCvlRole ? Number(actorStaffId || 0) : isRebook ? Number(rebookFromBooking?.assignedStaffId || 0) : 0
    );
    setBookingNote('');
    setErrorMsg(null);

    let cancelled = false;

    void apiClient.ios
      .getServiceCatalog()
      .then((res) => {
        if (!cancelled && res.success && Array.isArray(res.services) && res.services.length > 0) {
          setServices(res.services);
          const suggestion = pickSuggestedServiceForCustomer({
            services: res.services,
            comboName: rebookFromBooking?.comboLiveStatus?.comboName,
            rebookFromBooking,
          });
          setSelectedService(suggestion.service);
          setSuggestedServiceId(suggestion.reasonLabel ? suggestion.service.serviceId : undefined);
          setSuggestedReasonLabel(suggestion.reasonLabel);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const suggestion = pickSuggestedServiceForCustomer({
            services: DEFAULT_BOOKING_SERVICES,
            comboName: rebookFromBooking?.comboLiveStatus?.comboName,
            rebookFromBooking,
          });
          setSelectedService(suggestion.service);
          setSuggestedServiceId(suggestion.reasonLabel ? suggestion.service.serviceId : undefined);
          setSuggestedReasonLabel(suggestion.reasonLabel);
        }
      });

    if (!isCvlRole && typeof apiClient.ios.getAssignableStaff === 'function') {
      void apiClient.ios
        .getAssignableStaff(selectedStoreId)
        .then((res) => {
          if (!cancelled && res.success && Array.isArray(res.staff)) {
            setAssignableStaff(res.staff);
          }
        })
        .catch(() => {
          // Graceful fallback when running isolated unit tests
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, targetDate, todayVn, initialBookingKind, isCvlRole, actorStaffId, selectedStoreId, rebookFromBooking]);

  // Customer search lookup
  useEffect(() => {
    if (!isOpen || isRebookMode || customerMode !== 'EXISTING') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setLookupResults([]);
      setLookupLoading(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setLookupLoading(true);
      void apiClient.ios
        .lookupCustomers(trimmed)
        .then((res) => {
          if (!cancelled && res.success && Array.isArray(res.customers)) {
            setLookupResults(res.customers);
          }
        })
        .catch(() => {
          if (!cancelled) setLookupResults([]);
        })
        .finally(() => {
          if (!cancelled) setLookupLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, isRebookMode, customerMode, searchQuery]);

  // Remote conflict check when specialist + date + timeSlot is active
  const effectiveDuration =
    bookingKind === 'PACKAGE_SALE_LOG' ? 15 : bookingKind === 'REMOVAL' ? 30 : selectedService.durationMinute || 60;

  useEffect(() => {
    if (
      !isOpen ||
      bookingKind === 'PACKAGE_SALE_LOG' ||
      !assignedStaffId ||
      assignedStaffId <= 0 ||
      isSimulationMode ||
      typeof apiClient.ios.checkStaffConflicts !== 'function'
    ) {
      setRemoteConflicts([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void apiClient.ios
        .checkStaffConflicts({
          storeId: selectedStoreId,
          staffId: assignedStaffId,
          date: dateStr,
          timeSlot,
          duration: effectiveDuration,
        })
        .then((res) => {
          if (!cancelled && res.success && Array.isArray(res.conflicts)) {
            setRemoteConflicts(res.conflicts);
          }
        })
        .catch(() => {
          if (!cancelled) setRemoteConflicts([]);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, bookingKind, assignedStaffId, isSimulationMode, selectedStoreId, dateStr, timeSlot, effectiveDuration]);

  const localConflicts = useMemo(
    () =>
      bookingKind === 'PACKAGE_SALE_LOG'
        ? []
        : findLocalBookingConflicts(existingBookings, {
            staffId: assignedStaffId,
            date: dateStr,
            targetDate,
            timeSlot,
            durationMinute: effectiveDuration,
          }),
    [bookingKind, existingBookings, assignedStaffId, dateStr, targetDate, timeSlot, effectiveDuration]
  );

  const mergedConflicts = useMemo(() => {
    const byId = new Map<number, IosStaffOverlapConflictItem>();
    for (const c of [...localConflicts, ...remoteConflicts]) {
      byId.set(c.bookingId, c);
    }
    return Array.from(byId.values());
  }, [localConflicts, remoteConflicts]);

  if (!isOpen) return null;

  const isPackageSaleLog = bookingKind === 'PACKAGE_SALE_LOG';
  const isWalkInToday = !isRebookMode && !isPackageSaleLog && timingMode === 'WALKIN_NOW' && dateStr === todayVn;

  const handleSelectCandidate = (candidate: IosCustomerLookupCandidate | null) => {
    setSelectedCandidate(candidate);
    if (candidate) {
      const suggestion = pickSuggestedServiceForCustomer({
        services,
        comboName: candidate.comboName,
        comboServiceId: candidate.comboServiceId,
        comboServiceKey: candidate.comboServiceKey,
      });
      setSelectedService(suggestion.service);
      setSuggestedServiceId(suggestion.reasonLabel ? suggestion.service.serviceId : undefined);
      setSuggestedReasonLabel(suggestion.reasonLabel);
    }
  };

  const handleSwitchToNewFromSearch = () => {
    const prefill = inferPrefillFromSearchQuery(searchQuery);
    if (prefill.name && !newCustomerName) setNewCustomerName(prefill.name);
    if (prefill.phone && !newCustomerPhone) setNewCustomerPhone(prefill.phone);
    setCustomerMode('NEW');
  };

  const handleChangeTimingMode = (mode: IosBookingTimingMode) => {
    setTimingMode(mode);
    if (mode === 'WALKIN_NOW') {
      setDateStr(todayVn);
      setTimeSlot(getRoundedVietnamTimeHm(5));
      setBookingChannel('WalkIn');
    } else {
      setBookingChannel('CC');
      if (timeSlot === getRoundedVietnamTimeHm(5)) {
        setTimeSlot('15:00');
      }
    }
  };

  const submitBooking = async (postAction: NonNullable<IosBookingCreatedOptions['postAction']>) => {
    setErrorMsg(null);

    if (!isRebookMode && customerMode === 'EXISTING' && !selectedCandidate) {
      setErrorMsg('Vui lòng chọn 1 khách quen từ danh sách tìm kiếm.');
      return;
    }
    if (!isRebookMode && customerMode === 'NEW' && !newCustomerName.trim()) {
      setErrorMsg('Vui lòng nhập họ tên khách hàng mới.');
      return;
    }
    if (!isRebookMode && !isSimulationMode && customerMode === 'NEW' && !newCustomerPhone.trim()) {
      setErrorMsg('Tạo lịch thực tế cần nhập số điện thoại khách hàng.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = buildCreateBookingPayload({
        isSimulationMode,
        selectedStoreId,
        dateStr,
        targetDate,
        timeSlot,
        isRebookMode,
        rebookFromBooking,
        customerMode,
        existingCustomerId: selectedCandidate?.customerId,
        selectedCandidateName: selectedCandidate?.fullName,
        newCustomerName,
        newCustomerPhone,
        customerDateOfBirth,
        referrerPhone,
        bookingKind,
        services,
        selectedService,
        isCvlRole,
        actorStaffId,
        assignedStaffId,
        bookingChannel,
        bookingNote,
      });
      const res = await apiClient.ios.createBooking(payload);

      if (!res.success) {
        if (res.duplicateCustomer) {
          handleSelectCandidate(res.duplicateCustomer);
          setCustomerMode('EXISTING');
        }
        setErrorMsg(res.error || 'Không thể tạo lịch hẹn. Vui lòng thử lại.');
        return;
      }
      onCreated(res.booking, { postAction, targetDateYmd: dateStr || targetDate });
    } catch (err: any) {
      const dup = err?.response?.data?.duplicateCustomer as IosCustomerLookupCandidate | undefined;
      if (dup) {
        handleSelectCandidate(dup);
        setCustomerMode('EXISTING');
      }
      setErrorMsg(err?.response?.data?.error || err?.message || 'Lỗi kết nối khi tạo lịch hẹn.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const defaultPostAction: NonNullable<IosBookingCreatedOptions['postAction']> = isRebookMode
    ? 'STAY_RECEIPT'
    : isWalkInToday
      ? 'CHECKIN_NOW'
      : 'STAY_LOBBY';

  const primaryCtaLabel = resolveCreateBookingPrimaryLabel({
    isRebookMode,
    bookingKind,
    isWalkInToday,
    isSimulationMode,
  });

  return (
    <div
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[430px] max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark ? 'bg-[#141414] border-neutral-800 text-white' : 'bg-white border-neutral-200 text-neutral-900'
        }`}
      >
        {/* Header with Right/End Close Button */}
        <div
          className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
            isDark ? 'border-neutral-800' : 'border-neutral-200'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {isRebookMode ? (
                <CalendarPlus className="w-4 h-4 text-amber-500 shrink-0" />
              ) : isSimulationMode ? (
                <FlaskConical className="w-4 h-4 text-amber-500 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              <h3 className="text-[14px] font-black truncate">
                {isRebookMode
                  ? 'Đặt Lịch Hẹn Kế Tiếp (Re-book)'
                  : isSimulationMode
                    ? 'Đặt Lịch Mô Phỏng (Sandbox)'
                    : 'Tạo Lịch Hẹn Mới'}
              </h3>
            </div>
            <p className={`text-[11px] truncate ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
              {branchName || 'Wings Lashes'} ·{' '}
              {isSimulationMode ? 'An toàn 100% · Không ghi vào dữ liệu thật' : 'Lưu trực tiếp vào hệ thống sảnh'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isDark
                ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-600'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitBooking(defaultPostAction);
          }}
          className="flex-1 overflow-y-auto p-4 space-y-3.5"
        >
          {!isRebookMode && (
            <div
              className={`grid grid-cols-3 gap-1 p-1 rounded-2xl border ${
                isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-100 border-neutral-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setBookingKind('LASH_SERVICE')}
                className={`py-2 px-1.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  bookingKind === 'LASH_SERVICE'
                    ? 'bg-mos-accent text-mos-on-accent shadow-xs'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-600 hover:text-black'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Làm mi</span>
              </button>
              <button
                type="button"
                onClick={() => setBookingKind('REMOVAL')}
                className={`py-2 px-1.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  bookingKind === 'REMOVAL'
                    ? 'bg-rose-500 text-white shadow-xs'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-600 hover:text-black'
                }`}
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Tháo Mi</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBookingKind('PACKAGE_SALE_LOG');
                  setTimeSlot(getRoundedVietnamTimeHm(1));
                }}
                className={`py-2 px-1.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  bookingKind === 'PACKAGE_SALE_LOG'
                    ? 'bg-emerald-500 text-black shadow-xs'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-600 hover:text-black'
                }`}
              >
                <ComboIcon className="w-3.5 h-3.5 shrink-0" tone="inherit" />
                <span className="truncate">Bán gói</span>
              </button>
            </div>
          )}

          <IosCreateBookingCustomerSection
            isDark={isDark}
            isSimulationMode={isSimulationMode}
            rebookFromBooking={rebookFromBooking}
            customerMode={customerMode}
            onChangeCustomerMode={setCustomerMode}
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            lookupResults={lookupResults}
            lookupLoading={lookupLoading}
            selectedCandidate={selectedCandidate}
            onSelectCandidate={handleSelectCandidate}
            newCustomerName={newCustomerName}
            onChangeNewCustomerName={setNewCustomerName}
            newCustomerPhone={newCustomerPhone}
            onChangeNewCustomerPhone={setNewCustomerPhone}
            customerDateOfBirth={customerDateOfBirth}
            onChangeCustomerDateOfBirth={setCustomerDateOfBirth}
            referrerPhone={referrerPhone}
            onChangeReferrerPhone={setReferrerPhone}
            onSwitchToNewFromSearch={handleSwitchToNewFromSearch}
          />

          <IosCreateBookingServiceSection
            isDark={isDark}
            bookingKind={bookingKind}
            services={services}
            selectedService={selectedService}
            onSelectService={setSelectedService}
            serviceSearch={serviceSearch}
            onChangeServiceSearch={setServiceSearch}
            suggestedServiceId={suggestedServiceId}
            suggestedReasonLabel={suggestedReasonLabel}
          />

          <IosCreateBookingScheduleSection
            isDark={isDark}
            isPackageSaleLog={isPackageSaleLog}
            isRebookMode={isRebookMode}
            todayVn={todayVn}
            timingMode={timingMode}
            onChangeTimingMode={handleChangeTimingMode}
            dateStr={dateStr}
            onChangeDateStr={setDateStr}
            timeSlot={timeSlot}
            onChangeTimeSlot={setTimeSlot}
            isCvlRole={isCvlRole}
            actorStaffId={actorStaffId}
            actorStaffName={actorStaffName}
            assignedStaffId={assignedStaffId}
            onChangeAssignedStaffId={setAssignedStaffId}
            assignableStaff={assignableStaff}
            rebookFromBooking={rebookFromBooking}
            conflicts={mergedConflicts}
            bookingChannel={bookingChannel}
            onChangeBookingChannel={setBookingChannel}
            bookingNote={bookingNote}
            onChangeBookingNote={setBookingNote}
          />

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-[11.5px] font-bold">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-4 rounded-2xl bg-[#FFB400] hover:bg-amber-400 text-black font-black text-[13.5px] shadow-md active:scale-98 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang khởi tạo lịch hẹn...</span>
                </>
              ) : (
                <span>{primaryCtaLabel}</span>
              )}
            </button>

            {isWalkInToday && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitBooking('STAY_LOBBY')}
                className={`w-full py-2.5 px-4 rounded-xl border text-[12px] font-bold transition-all cursor-pointer disabled:opacity-60 ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                Chỉ lưu vào Sảnh chờ
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
