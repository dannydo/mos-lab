'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Avatar, Input, Segmented, Tooltip } from 'antd';
import { AdaptiveDrawer, StatePanel } from '../../../../components/ui';
import {
  Heart,
  Gift,
  Clock,
  Award,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingDown,
  Sparkles,
  Calendar,
  X,
  Smile,
} from 'lucide-react';
import type {
  BananaTransactionResponse,
  BananaTransactionItem,
  BananaTransactionCategory,
  CareerPeriod,
} from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import { useResponsiveTier } from '../../../../hooks/useResponsiveTier';

interface BananaTransactionDrawerProps {
  open: boolean;
  onClose: () => void;
  staffId: number | null;
  staffName?: string;
  avatarUrl?: string | null;
  initialCategory?: BananaTransactionCategory;
  period?: CareerPeriod;
}

export function BananaTransactionDrawer({
  open,
  onClose,
  staffId,
  staffName,
  avatarUrl,
  initialCategory = 'ALL',
  period,
}: BananaTransactionDrawerProps) {
  const tier = useResponsiveTier();
  const isMobile = tier === 'mobile';

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<BananaTransactionResponse | null>(null);
  const [activeCategory, setActiveCategory] = useState<BananaTransactionCategory>(initialCategory);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitialCategory, setPrevInitialCategory] = useState(initialCategory);

  // Synchronously sync activeCategory when drawer opens or initialCategory changes
  if (open && (!prevOpen || initialCategory !== prevInitialCategory)) {
    setPrevOpen(open);
    setPrevInitialCategory(initialCategory);
    setActiveCategory(initialCategory || 'ALL');
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  const [timeRange, setTimeRange] = useState<'30d' | '90d' | 'all'>('90d');
  const [searchTerm, setSearchTerm] = useState('');
  const requestIdRef = useRef(0);

  const loadTransactions = useCallback(async () => {
    if (!staffId || !open) return;
    const reqId = ++requestIdRef.current;
    try {
      setLoading(true);
      const res = await apiClient.career.getBananaTransactions(staffId, {
        category: activeCategory,
        timeRange,
        period,
        search: searchTerm.trim() || undefined,
        limit: 150,
      });
      if (reqId === requestIdRef.current) {
        setData(res);
      }
    } catch (_err) {
      // Safe fallback
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [staffId, open, activeCategory, timeRange, period, searchTerm]);

  useEffect(() => {
    if (open) {
      loadTransactions();
    }
  }, [open, loadTransactions]);

  const currentBalance = data?.currentBalance ?? 0;
  const isNegative = currentBalance < 0;

  // Defensive client-side filtering matching active tab
  const transactions = data?.transactions;
  const displayTransactions = useMemo(() => {
    if (!transactions) return [];
    if (activeCategory === 'ALL') return transactions;
    return transactions.filter((t) => t.category === activeCategory);
  }, [transactions, activeCategory]);

  // Filter categories metadata
  const categoriesList: { key: BananaTransactionCategory; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'ALL', label: 'Tất cả', icon: <span>🍌</span> },
    {
      key: 'CHECKIN',
      label: 'Chuối Check-in',
      icon: <Clock className="w-3.5 h-3.5 text-emerald-500" />,
      count: data?.countCheckin,
    },
    {
      key: 'GIVE_AWAY_RECEIVED',
      label: 'Được tặng',
      icon: <Gift className="w-3.5 h-3.5 text-emerald-500" />,
      count: data?.countReceivedGiveAway,
    },
    {
      key: 'GIVE_AWAY_SENT',
      label: 'Đã gửi tặng',
      icon: <Heart className="w-3.5 h-3.5 text-rose-500" />,
      count: data?.countSentGiveAway,
    },
    { key: 'SHIFT', label: 'Trừ ca làm', icon: <Clock className="w-3.5 h-3.5 text-amber-500" /> },
    { key: 'REWARD', label: 'Thưởng & Task', icon: <Award className="w-3.5 h-3.5 text-blue-500" /> },
    { key: 'OTHER', label: 'Khác', icon: <Sparkles className="w-3.5 h-3.5 text-slate-500" /> },
  ];

  return (
    <AdaptiveDrawer
      open={open}
      onClose={onClose}
      intent="detail"
      placement={isMobile ? 'bottom' : 'right'}
      height={isMobile ? '88vh' : undefined}
      width={isMobile ? '100vw' : 500}
      closable={false}
      styles={{
        header: { display: 'none' },
        body: { padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' },
      }}
      className={isMobile ? 'rounded-t-3xl overflow-hidden' : ''}
    >
      <div className="career-modal-scope flex flex-col h-full cp-text">
        {/* Mobile Top Drag Handle Bar */}
        {isMobile && (
          <div
            onClick={onClose}
            className="cp-well w-full flex justify-center py-2.5 border-b cp-divider cursor-pointer active:opacity-70 transition-opacity"
          >
            <div className="w-12 h-1.5 bg-[var(--cp-border-strong)] rounded-full" />
          </div>
        )}

        {/* Drawer Header */}
        <div className="cp-header p-4 sm:p-5 sticky top-0 z-20">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                src={avatarUrl || undefined}
                size={42}
                className="bg-gradient-to-tr from-amber-400 to-amber-600 text-white font-bold shrink-0 shadow-sm"
              >
                {staffName?.[0] || 'U'}
              </Avatar>
              <div className="min-w-0">
                <h3 className="text-base font-bold cp-text truncate flex items-center gap-2">
                  <span>{staffName || 'Nhân sự'}</span>
                  <span className="cp-well cp-text-muted text-xs px-2 py-0.5 rounded-full font-normal">
                    Lịch sử Chuối
                  </span>
                </h3>
                <p className="text-xs cp-text-muted truncate">Sao kê biến động chuối & chuối yêu thương</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="cp-btn-ghost w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Real Balance Highlight Card */}
          <div
            className={`p-3.5 rounded-2xl border transition-all ${
              isNegative
                ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider cp-text-muted flex items-center gap-1">
                  <span>Số dư chuối thực tế</span>
                  {isNegative && (
                    <span className="inline-flex items-center px-1.5 py-0.2 rounded-md text-[10px] font-bold bg-rose-200 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200">
                      Âm ví
                    </span>
                  )}
                </span>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-2xl">🍌</span>
                  <span
                    className={`text-2xl font-black font-mono tracking-tight tabular-nums ${
                      isNegative ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {currentBalance.toLocaleString('vi-VN')}
                  </span>
                  <span className="text-xs font-semibold cp-text">Chuối</span>
                </div>
              </div>

              {isNegative ? (
                <div className="text-right">
                  <div className="inline-flex items-center gap-1 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-100 dark:bg-rose-900/40 px-2 py-1 rounded-lg">
                    <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                    <span>Trừ ca định kỳ</span>
                  </div>
                </div>
              ) : (
                <div className="text-right">
                  <div className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 px-2 py-1 rounded-lg">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Số dư khả dụng</span>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Stats: Chuối check-in, được tặng & đã tặng */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 mt-3 pt-3 border-t cp-divider">
              <div className="cp-surface-flat flex items-center gap-1.5 px-2 py-1.5 rounded-xl">
                <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 text-xs">
                  ⏰
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] cp-text-muted leading-tight">Check-in</div>
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums leading-tight truncate">
                    +{(data?.totalCheckinAmount || 0).toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>

              <div className="cp-surface-flat flex items-center gap-1.5 px-2 py-1.5 rounded-xl">
                <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Gift className="w-3 h-3" />
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] cp-text-muted leading-tight">Được tặng</div>
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums leading-tight truncate">
                    +{(data?.totalReceivedGiveAway || 0).toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>

              <div className="cp-surface-flat flex items-center gap-1.5 px-2 py-1.5 rounded-xl">
                <div className="w-6 h-6 rounded-lg bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <Heart className="w-3 h-3" />
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] cp-text-muted leading-tight">Đã tặng</div>
                  <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums leading-tight truncate">
                    -{(data?.totalSentGiveAway || 0).toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Filter Tabs & Search Bar */}
        <div className="cp-well p-3 sm:px-4 border-b cp-divider space-y-2.5 shrink-0">
          {/* Category Pills (Horizontal Scroll on Mobile) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {categoriesList.map((cat) => {
              const isSelected = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveCategory(cat.key)}
                  className={`cp-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                    isSelected ? 'shadow-xs font-bold' : ''
                  }`}
                >
                  {cat.icon}
                  <span>{cat.label}</span>
                  {cat.count !== undefined && cat.count > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] tabular-nums font-mono ${
                        isSelected ? 'bg-[var(--cp-accent)] text-[var(--cp-accent-contrast)]' : 'cp-well cp-text-muted'
                      }`}
                    >
                      {cat.count > 999 ? '999+' : cat.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Search & Time Range Bar */}
          <div className="flex items-center gap-2">
            <Input
              placeholder="Tìm theo tên bạn bè, lời chúc..."
              prefix={<Search className="w-3.5 h-3.5 text-slate-400" />}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              allowClear
              size="small"
              className="flex-1 rounded-xl text-xs py-1.5"
            />

            <Segmented
              size="small"
              value={timeRange}
              onChange={(val) => setTimeRange(val as any)}
              options={[
                { label: '30 ngày', value: '30d' },
                { label: '90 ngày', value: '90d' },
                { label: 'Tất cả', value: 'all' },
              ]}
              className="shrink-0 text-xs"
            />
          </div>
        </div>

        {/* Transaction List Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {loading ? (
            <StatePanel kind="loading" title="Đang tải lịch sử sao kê Chuối..." surface={false} minHeight={180} />
          ) : !displayTransactions || displayTransactions.length === 0 ? (
            <StatePanel
              kind="empty"
              title="Chưa có giao dịch chuối nào"
              description="Không tìm thấy giao dịch nào phù hợp với bộ lọc hiện tại"
              surface={false}
              minHeight={180}
            />
          ) : (
            displayTransactions.map((tx) => {
              const isGain = tx.amount > 0;
              const isCheckin = tx.category === 'CHECKIN' || Boolean(tx.giveAway?.isCheckin);
              const isGiveAway = isCheckin || tx.category === 'GIVE_AWAY_RECEIVED' || tx.category === 'GIVE_AWAY_SENT';
              const isReceived = isCheckin || tx.category === 'GIVE_AWAY_RECEIVED';

              const d = new Date(tx.dateCreated);
              const hours = String(d.getHours()).padStart(2, '0');
              const minutes = String(d.getMinutes()).padStart(2, '0');
              const day = String(d.getDate()).padStart(2, '0');
              const month = String(d.getMonth() + 1).padStart(2, '0');
              const year = d.getFullYear();
              const formattedTime = `${hours}:${minutes}`;
              const formattedDate = `${day}/${month}/${year}`;

              const otherName =
                tx.giveAway?.otherStaffName || (isReceived ? 'Đồng nghiệp gửi tặng' : 'Đồng nghiệp nhận tặng');
              const avatarUrl = tx.giveAway?.otherAvatarUrl;
              const initialLetter = otherName.trim()[0] || 'U';

              return (
                <div
                  key={tx.id}
                  className={`cp-surface-flat p-2.5 sm:p-3 rounded-2xl shadow-xs transition-all ${
                    isCheckin
                      ? 'border-emerald-200/80 dark:border-emerald-800/60 hover:border-emerald-300'
                      : 'hover:border-[var(--cp-accent-border)]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Left: Avatar with Status Badge */}
                    <div className="relative shrink-0 mt-0.5">
                      {isGiveAway ? (
                        <>
                          <Avatar
                            src={avatarUrl || undefined}
                            size={38}
                            className="bg-gradient-to-tr from-amber-400 to-amber-600 text-white font-bold shadow-xs border border-[var(--cp-surface)]"
                          >
                            {initialLetter}
                          </Avatar>
                          {/* Direction Badge */}
                          <div
                            className={`absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full flex items-center justify-center border-2 border-[var(--cp-surface)] shadow-2xs ${
                              isCheckin
                                ? 'bg-emerald-600 text-white'
                                : isReceived
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-rose-500 text-white'
                            }`}
                          >
                            {isCheckin ? (
                              <Clock className="w-2.5 h-2.5 stroke-[2.5]" />
                            ) : isReceived ? (
                              <ArrowDownLeft className="w-2.5 h-2.5 stroke-[2.5]" />
                            ) : (
                              <ArrowUpRight className="w-2.5 h-2.5 stroke-[2.5]" />
                            )}
                          </div>
                        </>
                      ) : (
                        <div
                          className={`w-9.5 h-9.5 rounded-full flex items-center justify-center shrink-0 border cp-divider ${
                            tx.category === 'SHIFT'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                              : tx.category === 'REWARD'
                                ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                                : 'cp-well cp-text-muted'
                          }`}
                        >
                          {tx.category === 'SHIFT' ? (
                            <Clock className="w-4 h-4" />
                          ) : tx.category === 'REWARD' ? (
                            <Award className="w-4 h-4" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Middle: Content */}
                    <div className="flex-1 min-w-0">
                      {/* Header Row: Title / Name + Badge + Time */}
                      <div className="flex items-center gap-1.5 flex-wrap leading-tight">
                        <span className="text-xs font-bold cp-text truncate max-w-[140px] sm:max-w-[180px]">
                          {isGiveAway ? otherName : tx.title}
                        </span>
                        {isCheckin ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                            <span>⏰</span> Check-in sớm 5p
                          </span>
                        ) : isGiveAway ? (
                          <span
                            className={`inline-flex items-center px-1.5 py-0.2 rounded-md text-[10px] font-semibold ${
                              isReceived
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/50 dark:border-emerald-800/40'
                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/50 dark:border-rose-800/40'
                            }`}
                          >
                            {isReceived ? 'Tặng bạn' : 'Bạn gửi'}
                          </span>
                        ) : null}
                        <span className="text-[10px] cp-text-muted font-mono tabular-nums">
                          {formattedTime} · {formattedDate}
                        </span>
                      </div>

                      {/* Message / Description Row */}
                      {isGiveAway && tx.giveAway?.message ? (
                        <div className="mt-1.5 inline-block max-w-full">
                          <div
                            className={`px-2.5 py-1 rounded-xl text-xs shadow-2xs break-words border ${
                              isCheckin
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200/50 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-200'
                                : 'cp-well cp-text'
                            }`}
                          >
                            <span className="italic">“{tx.giveAway.message}”</span>
                          </div>
                        </div>
                      ) : !isGiveAway && tx.description ? (
                        <div className="mt-1 text-[11px] cp-text-muted line-clamp-2">{tx.description}</div>
                      ) : null}
                    </div>

                    {/* Right: Amount & Balance */}
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-black font-mono tabular-nums leading-tight ${
                          isGain ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isGain ? `+${tx.amount.toLocaleString('vi-VN')}` : tx.amount.toLocaleString('vi-VN')}{' '}
                        <span className="text-[11px] font-normal">🍌</span>
                      </div>
                      {tx.balance !== undefined && (
                        <div className="text-[10px] cp-text-muted font-mono tabular-nums mt-0.5">
                          Dư: {tx.balance.toLocaleString('vi-VN')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Drawer Footer Status */}
        <div className="cp-sticky-bar p-3 flex items-center justify-between text-[11px] cp-text-muted shrink-0">
          <span>Hiển thị {displayTransactions.length} giao dịch gần nhất</span>
          <button
            type="button"
            onClick={loadTransactions}
            className="cp-accent-text hover:underline font-semibold cursor-pointer"
          >
            Làm mới
          </button>
        </div>
      </div>
    </AdaptiveDrawer>
  );
}
