'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { bookingRequiresUnderLashRound, resolveActiveServicingRound } from '@mos-lab/shared';
import { useTheme } from '../../../../context/ThemeContext';
import { IosNavigationBar } from '../ui-kit/IosNavigationBar';
import { LashServicingStepper } from '../ui-kit/LashServicingStepper';
import { IosCloudSyncBadge } from '../ui-kit/IosCloudSyncBadge';
import { IosPhotoZoomModal } from '../ui-kit/IosPhotoZoomModal';
import { ServicingRoundHeaderPill } from './servicing/ServicingRoundHeaderPill';
import { CustomerPortfolioTriggerButton } from '../ui-kit/CustomerPortfolioTriggerButton';
import { BookingItem } from '../../state/mockData';
import {
  saveLocalProgressSnapshot,
  getLocalProgressSnapshot,
  getLocalProgressSnapshotAsync,
} from '../../state/offlineSync';
import { resolveDisplayServiceName, parseDaysSinceLastVisit } from './LashMaterialConstraintMatrix';
import { compressLashImage } from '../../utils/imageCompressor';
import { CleanedCustomerAndSpecHeader } from './servicing/CleanedCustomerAndSpecHeader';
import { RetainLashCounterSection } from './servicing/RetainLashCounterSection';
import { getClientTrainingSamplePhoto } from '../simulation/IosSimulationWorkspaceBar';
import { EyeOff, Camera, Sparkles, Maximize2 } from 'lucide-react';

interface Screen07bLashProgressCleanedProps {
  booking?: BookingItem;
  onBack: () => void;
  onSavePhoto: (photoUrl: string, retainLashes?: { left: number; right: number }) => void;
  onAutoSavePhoto?: (photoUrl: string, retainLashes?: { left: number; right: number }) => Promise<any> | void;
  isSimulationMode?: boolean;
}

export function Screen07bLashProgressCleaned({
  booking,
  onBack,
  onSavePhoto,
  onAutoSavePhoto,
  isSimulationMode = false,
}: Screen07bLashProgressCleanedProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const isSelectingRef = useRef<boolean>(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'uploading' | 'synced' | 'offline'>('idle');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; title: string } | null>(null);

  const bookingId = booking?.id;
  const hasUnderMink = bookingRequiresUnderLashRound(booking);
  const activeRound = resolveActiveServicingRound(booking);
  const isUnderRound = hasUnderMink && activeRound === 'UNDER';
  const photoField = isUnderRound ? 'underCleanedPhotoUrl' : 'cleanedPhotoUrl';
  const savedAtField = isUnderRound ? 'underCleanedPhotoSavedAt' : 'cleanedPhotoSavedAt';
  const retainLeftField = isUnderRound ? 'underRetainLashCountLeft' : 'retainLashCountLeft';
  const retainRightField = isUnderRound ? 'underRetainLashCountRight' : 'retainLashCountRight';

  // Nhận diện ca Dặm mi (Refill / Retain) ĐỘC LẬP cho từng vòng (Mi Trên vs Mi Dưới)
  const detectedRefill = useMemo(() => {
    if (isUnderRound) {
      return booking?.attributes?.underMinkServiceType === 'Retain';
    }
    const sName = (booking?.serviceName || '').toLowerCase();
    const sType = String(booking?.serviceType || '').toLowerCase();
    const bAny = booking as any;
    const sKey = (bAny?.serviceKey || '').toLowerCase();
    const cName = (bAny?.categoryName || '').toLowerCase();
    const isRetainService =
      sType.includes('retain') ||
      sName.includes('dặm') ||
      sName.includes('dam') ||
      sName.includes('refill') ||
      sKey.includes('retain') ||
      cName.includes('dặm') ||
      cName.includes('dam') ||
      cName.includes('refill') ||
      Boolean(bAny?.isRefill) ||
      Boolean(booking?.attributes && (booking.attributes as any).isRefill) ||
      Boolean(booking?.attributes && (booking.attributes as any).serviceType === 'Retain');

    const isComboNewFullSet =
      Boolean(booking?.comboLiveStatus?.isComboLive) &&
      (booking?.serviceType === 'Normal' ||
        Boolean(booking?.attributes?.overrideReason?.includes('gỡ toàn bộ')) ||
        Boolean(booking?.attributes?.overrideReason?.includes('Nối Mới Combo')));

    if (isComboNewFullSet || sType === 'normal' || sType === 'new') {
      return false;
    }
    return isRetainService;
  }, [booking, isUnderRound]);

  // Hỗ trợ nút bật/tắt chế độ Dặm để test trên bất kỳ ca nào
  const [manualRefillMode, setManualRefillMode] = useState<boolean | null>(null);
  const isRefill = manualRefillMode !== null ? manualRefillMode : detectedRefill;

  const getSavedCleanedValue = (): string => {
    if (!bookingId) return '';
    const cached = getLocalProgressSnapshot(bookingId);
    return (
      (booking?.progress?.[photoField] as string | undefined) || (cached?.[photoField] as string | undefined) || ''
    );
  };

  const [photoPreview, setPhotoPreview] = useState<string | null>(() => {
    const saved = getSavedCleanedValue();
    return saved && !saved.startsWith('DECLINED:') ? saved : null;
  });
  const [isPhotoDeclined, setIsPhotoDeclined] = useState<boolean>(() => {
    return Boolean(getSavedCleanedValue().startsWith('DECLINED:'));
  });
  const [declineReason, setDeclineReason] = useState<string>(() => {
    const saved = getSavedCleanedValue();
    return saved.startsWith('DECLINED:') ? saved.replace('DECLINED:', '') : 'Khách nhạy cảm riêng tư';
  });

  // Số lượng mi còn lại mắt trái (#17) và mắt phải (#18) theo vòng hiện tại
  const [leftLashCount, setLeftLashCount] = useState<string>(() => {
    if (!bookingId) return '';
    const cached = getLocalProgressSnapshot(bookingId);
    const val = booking?.progress?.[retainLeftField] ?? cached?.[retainLeftField];
    return val !== undefined && val !== null ? String(val) : '';
  });

  const [rightLashCount, setRightLashCount] = useState<string>(() => {
    if (!bookingId) return '';
    const cached = getLocalProgressSnapshot(bookingId);
    const val = booking?.progress?.[retainRightField] ?? cached?.[retainRightField];
    return val !== undefined && val !== null ? String(val) : '';
  });

  // Reset local state khi chuyển vòng (Vòng 1 Mi Trên -> Vòng 2 Mi Dưới)
  useEffect(() => {
    if (!bookingId) return;
    const cached = getLocalProgressSnapshot(bookingId);
    const saved = getSavedCleanedValue();
    const declined = saved.startsWith('DECLINED:');
    const lv = booking?.progress?.[retainLeftField] ?? cached?.[retainLeftField];
    const rv = booking?.progress?.[retainRightField] ?? cached?.[retainRightField];
    setManualRefillMode(null);
    setValidationError(null);
    setCloudSyncStatus('idle');
    setZoomPhoto(null);
    setPhotoPreview(saved && !declined ? saved : null);
    setIsPhotoDeclined(declined);
    setDeclineReason(declined ? saved.replace('DECLINED:', '') : 'Khách nhạy cảm riêng tư');
    setLeftLashCount(lv !== undefined && lv !== null ? String(lv) : '');
    setRightLashCount(rv !== undefined && rv !== null ? String(rv) : '');
  }, [bookingId, isUnderRound, photoField, retainLeftField, retainRightField]);

  // Tự động khôi phục ảnh và số lượng mi từ IndexedDB và đồng bộ currentStep = 8
  useEffect(() => {
    if (!bookingId) return;
    saveLocalProgressSnapshot(bookingId, { currentStep: 8 });
    if (!photoPreview) {
      void getLocalProgressSnapshotAsync(bookingId).then((cached) => {
        const val = cached?.[photoField] as string | undefined;
        if (val && !val.startsWith('DECLINED:')) setPhotoPreview(val);
        if (cached?.[retainLeftField] !== undefined && !leftLashCount) {
          setLeftLashCount(String(cached[retainLeftField]));
        }
        if (cached?.[retainRightField] !== undefined && !rightLashCount) {
          setRightLashCount(String(cached[retainRightField]));
        }
      });
    }
  }, [bookingId, photoPreview, photoField, retainLeftField, retainRightField]);

  // Đồng bộ đa thiết bị tức thì khi server cập nhật ảnh Vệ sinh mới (chỉ khi không đang tự chọn ảnh)
  useEffect(() => {
    if (isSelectingRef.current) return;
    const remotePhoto = booking?.progress?.[photoField] as string | undefined;
    if (remotePhoto && !remotePhoto.startsWith('DECLINED:') && remotePhoto !== photoPreview) {
      setPhotoPreview(remotePhoto);
    }
    if (booking?.progress?.[retainLeftField] !== undefined && !leftLashCount) {
      setLeftLashCount(String(booking.progress[retainLeftField]));
    }
    if (booking?.progress?.[retainRightField] !== undefined && !rightLashCount) {
      setRightLashCount(String(booking.progress[retainRightField]));
    }
  }, [booking?.progress, photoField, retainLeftField, retainRightField]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      isSelectingRef.current = true;
      let instantUrl: string | null = null;
      try {
        instantUrl = URL.createObjectURL(file);
        setPhotoPreview(instantUrl);
        setCloudSyncStatus('uploading');

        const compressed = await compressLashImage(file, 1024, 0.72);
        if (instantUrl) {
          try {
            URL.revokeObjectURL(instantUrl);
          } catch (_) {}
        }
        setPhotoPreview(compressed);

        const currentLeft = leftLashCount !== '' ? parseInt(leftLashCount, 10) : undefined;
        const currentRight = rightLashCount !== '' ? parseInt(rightLashCount, 10) : undefined;
        const retainData =
          currentLeft !== undefined && currentRight !== undefined
            ? { left: currentLeft, right: currentRight }
            : undefined;

        if (bookingId) {
          saveLocalProgressSnapshot(bookingId, {
            [photoField]: compressed,
            [savedAtField]: new Date().toISOString(),
            bookingId,
            currentStep: 8,
            ...(retainData
              ? {
                  [retainLeftField]: retainData.left,
                  [retainRightField]: retainData.right,
                  ...(isUnderRound ? { underRetainLashes: retainData } : { retainLashes: retainData }),
                }
              : {}),
          });
        }

        if (onAutoSavePhoto) {
          const uploadPromise = onAutoSavePhoto(compressed, retainData);
          const minAnimPromise = new Promise((resolve) => setTimeout(resolve, 850));
          const [res] = await Promise.all([uploadPromise, minAnimPromise]);
          if (res && res.success) {
            setCloudSyncStatus('synced');
          } else {
            setCloudSyncStatus(navigator.onLine ? 'synced' : 'offline');
          }
        } else {
          await new Promise((resolve) => setTimeout(resolve, 850));
          setCloudSyncStatus('synced');
        }
      } catch (err) {
        console.warn('[Screen07b] Failed to compress image:', err);
        setCloudSyncStatus(navigator.onLine ? 'synced' : 'offline');
      } finally {
        isSelectingRef.current = false;
      }
    }
    e.target.value = '';
  };

  const handleSave = () => {
    if (!photoPreview && !isPhotoDeclined) {
      setValidationError('Vui lòng chụp ảnh vệ sinh nhắm mắt hoặc chọn lý do khách từ chối chụp ảnh.');
      return;
    }
    const finalPhoto = photoPreview || `DECLINED:${declineReason}`;

    if (isRefill) {
      const leftNum = parseInt(leftLashCount, 10);
      const rightNum = parseInt(rightLashCount, 10);
      if (isNaN(leftNum) || isNaN(rightNum) || leftLashCount.trim() === '' || rightLashCount.trim() === '') {
        setValidationError(
          'Vui lòng đếm và nhập số sợi mi còn lại của cả 2 mắt (Trái & Phải) trước khi bắt đầu nối mi'
        );
        return;
      }
      setValidationError(null);

      const retainData = { left: leftNum, right: rightNum };
      if (bookingId) {
        saveLocalProgressSnapshot(bookingId, {
          [photoField]: finalPhoto,
          [savedAtField]: new Date().toISOString(),
          bookingId,
          currentStep: 9,
          [retainLeftField]: leftNum,
          [retainRightField]: rightNum,
          ...(isUnderRound ? { underRetainLashes: retainData } : { retainLashes: retainData }),
        });
      }
      onSavePhoto(finalPhoto, retainData);
      return;
    }

    if (bookingId) {
      saveLocalProgressSnapshot(bookingId, {
        [photoField]: finalPhoto,
        [savedAtField]: new Date().toISOString(),
        bookingId,
        currentStep: 9,
      });
    }
    onSavePhoto(finalPhoto);
  };

  const customerName = (booking?.customerName || 'Chị Quyên').replace(/\s*\(\s*Khách\s*Mới\s*\)/i, '').trim();
  const displayServiceName = resolveDisplayServiceName(booking);
  const lashSpecDetail = useMemo(() => {
    const parts: string[] = [];
    const rawStyle = (booking?.attributes?.style || '')
      .replace(/sexy\s*\/?\s*cat|cat\s*\/?\s*sexy/gi, 'Natural')
      .trim();
    if (rawStyle) parts.push(rawStyle);
    if (booking?.attributes?.curl) {
      parts.push(booking.attributes.curl.replace(/^Cong\s+/i, '').trim());
    }
    if (booking?.attributes?.length) {
      parts.push(booking.attributes.length.replace(/\s*mm/gi, '').trim());
    }
    if (booking?.attributes?.thickness) {
      parts.push(booking.attributes.thickness.replace(/\s*mm/gi, '').trim());
    }
    return parts.length > 0 ? parts.join(' · ') : '';
  }, [booking]);

  // Tính số ngày kể từ lần ghé trước để đo tốc độ rụng mi
  const daysSinceLastVisit = useMemo(() => {
    const rawDate = booking?.lastVisitDate || booking?.lashHistory?.[0]?.date;
    const parsed = parseDaysSinceLastVisit(rawDate);
    if (parsed && parsed > 0) return parsed;
    const explicitDays = (booking as any)?.customerDaysSinceLastVisit || (booking as any)?.daysSinceLastVisit;
    if (typeof explicitDays === 'number' && explicitDays > 0) return explicitDays;
    return 14; // Mặc định chu kỳ dặm tiêu chuẩn 14 ngày nếu chưa có lịch sử
  }, [booking]);

  // Tổng số lượng sợi mi của bộ cũ (mặc định 140 sợi = 70 sợi/mắt)
  const initialFullSetCount = useMemo(() => {
    const countStr = booking?.attributes?.count || '';
    const match = countStr.match(/(\d+)/);
    if (match) {
      const perEye = parseInt(match[1], 10);
      if (perEye > 0 && perEye <= 200) return perEye * 2;
    }
    const sName = booking?.serviceName || '';
    const sMatch = sName.match(/(\d+)\s*(sợi|fan|nhịp)/i);
    if (sMatch) {
      const perEye = parseInt(sMatch[1], 10);
      if (perEye > 0 && perEye <= 200) return perEye * 2;
    }
    return 140;
  }, [booking]);

  // Tốc độ rụng mi trung bình mỗi ngày (Số sợi rụng / Số ngày)
  const dailyShedRate = useMemo(() => {
    if (leftLashCount === '' || rightLashCount === '') return 0;
    const totalRetained = (parseInt(leftLashCount, 10) || 0) + (parseInt(rightLashCount, 10) || 0);
    const totalShed = Math.max(0, initialFullSetCount - totalRetained);
    const safeDays = Math.max(1, daysSinceLastVisit);
    return Math.max(1, Math.round(totalShed / safeDays));
  }, [leftLashCount, rightLashCount, initialFullSetCount, daysSinceLastVisit]);

  const { themeMode } = useTheme();
  const isDark = themeMode === 'dark';

  return (
    <div className={`flex-1 flex flex-col bg-[var(--background)] text-[var(--mos-text)] overflow-y-auto select-none`}>
      {/* 1. Header Navigation */}
      <IosNavigationBar title="Tiến Trình Nối Mi" onBack={onBack} backTitle="Ảnh Before" />

      {/* Hidden file input — camera only (capture="environment"), không cho tải từ thư viện */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />

      <IosPhotoZoomModal zoomPhoto={zoomPhoto} onClose={() => setZoomPhoto(null)} />

      {/* 2. Steps Subheader (Gom thành 1 thanh ngang Segmented Stepper chuẩn iOS) */}
      <LashServicingStepper activeStep={2} />

      <div className="flex-1 px-4 py-3.5 space-y-3.5 overflow-y-auto pb-6">
        <ServicingRoundHeaderPill booking={booking} />
        <CleanedCustomerAndSpecHeader
          booking={booking}
          customerName={customerName}
          displayServiceName={displayServiceName}
          lashSpecDetail={lashSpecDetail}
          isRefill={isRefill}
          isDark={isDark}
        />
        {booking && <CustomerPortfolioTriggerButton booking={booking} isSimulationMode={isSimulationMode} compact />}

        {/* Section title */}
        <div className="flex items-center justify-between px-1 pt-0.5">
          <div className={`text-[11px] font-bold text-[var(--mos-text-muted)] uppercase tracking-wider`}>
            {isUnderRound
              ? 'VÒNG 2 · CHỤP ẢNH VỆ SINH MI DƯỚI (BẮT BUỘC)'
              : hasUnderMink
                ? 'VÒNG 1 · CHỤP ẢNH VỆ SINH MI TRÊN (BẮT BUỘC)'
                : 'CHỤP ẢNH VỆ SINH NHẮM (BẮT BUỘC)'}
          </div>
          {!detectedRefill && (
            <button
              type="button"
              onClick={() => setManualRefillMode(!isRefill)}
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full transition-all cursor-pointer ${
                isRefill
                  ? 'bg-amber-400 text-black shadow-xs'
                  : isDark
                    ? 'bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700'
                    : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900 border border-neutral-300'
              }`}
            >
              {isRefill ? '⚡ Ca Dặm Mi' : '+ Ca Dặm Mi'}
            </button>
          )}
        </div>

        {/* 4. Camera Viewfinder Card with Real Capture & Photo Upload */}
        <div
          className={`bg-[var(--mos-surface)] border-[var(--mos-surface-border)] rounded-2xl p-3.5 shadow-sm border space-y-3`}
        >
          <div
            data-testid="cleaned-photo-viewfinder"
            role="button"
            tabIndex={0}
            aria-label={photoPreview ? 'Phóng to ảnh Vệ sinh mi' : 'Chạm để chụp ảnh Vệ sinh mi bằng Camera'}
            onClick={() => {
              if (photoPreview) {
                setZoomPhoto({
                  url: photoPreview,
                  title: isUnderRound ? 'Ảnh 2 (Vòng 2): Vệ Sinh Mi Dưới' : 'Ảnh 2: Vệ Sinh Mi & Dán Gel Pad',
                });
              } else {
                cameraInputRef.current?.click();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (photoPreview) {
                  setZoomPhoto({
                    url: photoPreview,
                    title: isUnderRound ? 'Ảnh 2 (Vòng 2): Vệ Sinh Mi Dưới' : 'Ảnh 2: Vệ Sinh Mi & Dán Gel Pad',
                  });
                } else {
                  cameraInputRef.current?.click();
                }
              }
            }}
            className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#1C1C1E] flex flex-col items-center justify-center border border-neutral-800 shadow-inner group cursor-pointer active:scale-[0.99] transition-transform"
          >
            {photoPreview ? (
              <>
                <img src={photoPreview} alt="Lash Cleaned Preview" className="w-full h-full object-cover" />
                <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/65 border border-white/20 flex items-center justify-center text-white shadow-sm pointer-events-none">
                  <Maximize2 className="w-3.5 h-3.5" />
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-4">
                <div className="w-16 h-16 rounded-full bg-neutral-900 border border-neutral-700 flex items-center justify-center text-amber-400 mb-3 shadow-md group-hover:scale-105 group-active:scale-95 transition-transform">
                  <EyeOff className="w-8 h-8" />
                </div>
                <div className="text-white font-extrabold text-[15px] mb-1">
                  Ảnh Vệ Sinh & Dán Gel Pad {customerName}
                </div>
                <div className="text-neutral-400 text-[12px] max-w-[280px] leading-relaxed">
                  Chụp mắt khách đã nhắm kín, vệ sinh mi sạch và dán gel pad / băng keo chuẩn bị nối
                </div>
                <div className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold">
                  <Sparkles className="w-3 h-3" />
                  <span>Đồng hồ tự động tính giờ từ lúc nhận ca</span>
                </div>
              </div>
            )}

            {/* Bottom Tag overlay & Cloud Sync status */}
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
              <span className="bg-black/75 backdrop-blur-md text-[10.5px] font-mono text-neutral-300 px-2.5 py-1 rounded-md border border-white/10">
                10:38:15 AM · Salon Đề Thám
              </span>
              {(photoPreview || cloudSyncStatus === 'uploading') && <IosCloudSyncBadge status={cloudSyncStatus} />}
            </div>
          </div>

          {/* Action Button — Camera Only */}
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className={`w-full py-3 px-3 ${isDark ? 'bg-[#2C2C2E] hover:bg-[#3A3A3C]' : 'bg-neutral-900 hover:bg-black'} text-white font-extrabold text-[13px] rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-98 transition-all cursor-pointer`}
          >
            <Camera className="w-4 h-4 text-amber-400" />
            <span>{photoPreview ? 'Chụp lại Camera' : 'Chụp Bằng Camera'}</span>
          </button>

          {isSimulationMode && (
            <button
              type="button"
              onClick={() => {
                const sampleUrl = getClientTrainingSamplePhoto('cleaned');
                setPhotoPreview(sampleUrl);
                setIsPhotoDeclined(false);
                setCloudSyncStatus('uploading');
                const currentLeft = leftLashCount !== '' ? parseInt(leftLashCount, 10) : undefined;
                const currentRight = rightLashCount !== '' ? parseInt(rightLashCount, 10) : undefined;
                const retainData =
                  currentLeft !== undefined && currentRight !== undefined
                    ? { left: currentLeft, right: currentRight }
                    : undefined;
                if (bookingId) {
                  saveLocalProgressSnapshot(bookingId, {
                    [photoField]: sampleUrl,
                    [savedAtField]: new Date().toISOString(),
                    bookingId,
                    currentStep: 8,
                  });
                }
                if (onAutoSavePhoto) {
                  void Promise.resolve(onAutoSavePhoto(sampleUrl, retainData)).finally(() =>
                    setCloudSyncStatus('synced')
                  );
                } else {
                  setCloudSyncStatus('synced');
                }
              }}
              className={`w-full py-2 px-3 rounded-xl border text-[12px] font-bold active:scale-98 transition-all cursor-pointer ${
                isDark
                  ? 'bg-amber-950/40 hover:bg-amber-950/70 border-amber-500/40 text-amber-300'
                  : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
              }`}
            >
              Dùng ảnh mẫu tập luyện (Vệ sinh)
            </button>
          )}

          {/* Nút ngoại lệ: Khách từ chối chụp ảnh */}
          {!photoPreview && (
            <div className={`pt-2 border-t border-[var(--mos-surface-border)] space-y-2`}>
              <label className="flex items-center justify-between cursor-pointer">
                <span className={`text-[11.5px] font-bold ${isDark ? 'text-neutral-300' : 'text-neutral-700'}`}>
                  Khách từ chối chụp ảnh (Có lý do)
                </span>
                <input
                  type="checkbox"
                  checked={isPhotoDeclined}
                  onChange={(e) => setIsPhotoDeclined(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
              </label>
              {isPhotoDeclined && (
                <div className="grid grid-cols-3 gap-1.5">
                  {['Khách nhạy cảm riêng tư', 'Mắt khách đang kích ứng', 'Khách đang ngủ / vội'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setDeclineReason(r)}
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                        declineReason === r
                          ? 'bg-amber-400 text-black border-amber-400 font-black'
                          : isDark
                            ? 'bg-neutral-900 text-neutral-400 border-neutral-800'
                            : 'bg-neutral-50 text-neutral-600 border-neutral-200'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. KHỐI KIỂM ĐẾM SỐ LƯỢNG MI CÒN LẠI (BẮT BUỘC KHI DẶM - RETAIN LASHES) */}
        {isRefill && (
          <RetainLashCounterSection
            isDark={isDark}
            leftLashCount={leftLashCount}
            rightLashCount={rightLashCount}
            setLeftLashCount={setLeftLashCount}
            setRightLashCount={setRightLashCount}
            setValidationError={setValidationError}
            dailyShedRate={dailyShedRate}
            daysSinceLastVisit={daysSinceLastVisit}
            validationError={validationError}
          />
        )}

        {/* 6. Big CTA Button */}
        {(() => {
          const isRefillIncomplete = isRefill && (leftLashCount.trim() === '' || rightLashCount.trim() === '');
          const isPhotoMissing = !photoPreview && !isPhotoDeclined;
          const isBlocked = isRefillIncomplete || isPhotoMissing;
          return (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleSave}
                disabled={isBlocked}
                className={`w-full py-4 px-4 rounded-2xl ${
                  isBlocked
                    ? isDark
                      ? 'bg-neutral-800 text-neutral-500 border border-neutral-700/60 cursor-not-allowed opacity-60'
                      : 'bg-neutral-200 text-neutral-400 border border-neutral-300 cursor-not-allowed opacity-60'
                    : 'bg-mos-accent text-mos-on-accent hover:brightness-105 active:scale-98 shadow-md cursor-pointer'
                } font-black text-[15px] transition-all text-center uppercase tracking-tight flex items-center justify-center gap-2`}
              >
                {isBlocked && <span>🔒</span>}
                <span>
                  {isRefillIncomplete
                    ? 'BẮT BUỘC CHỌN SỐ LƯỢNG MI ĐỂ TIẾP TỤC'
                    : isPhotoMissing
                      ? 'BẮT BUỘC CHỤP ẢNH VỆ SINH HOẶC CHỌN LÝ DO'
                      : 'BẮT ĐẦU NỐI MI & BẤM GIỜ →'}
                </span>
              </button>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
