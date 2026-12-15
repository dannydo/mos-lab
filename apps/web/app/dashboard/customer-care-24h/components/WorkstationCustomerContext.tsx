'use client';

import React, { useMemo } from 'react';
import { Button, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Clock, PhoneCall, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import type { CustomerCare24hWorkstationProfile } from '@mos-lab/shared';
import { AppIcon, ComboIcon, CopyPhoneButton, DataSection, DataTable, StatusTag } from '~/components/ui';
import { useOmiCall } from '../../../../context/OmiCallContext';
import { CARE_OUTCOME_META, ISSUE_STAGE_META, SENTIMENT_META } from './care-24h-labels';

interface WorkstationCustomerContextProps {
  profile: CustomerCare24hWorkstationProfile;
}

export function WorkstationCustomerContext({ profile }: WorkstationCustomerContextProps) {
  const { makeCall, canAccessOmiCall, isAdmin, adminOmiCallEnabled } = useOmiCall();
  const canMakeCall = canAccessOmiCall && (!isAdmin || adminOmiCallEnabled);

  const orderColumns = useMemo<ColumnsType<CustomerCare24hWorkstationProfile['recentOrders'][number]>>(
    () => [
      {
        title: 'Đơn',
        dataIndex: 'orderId',
        key: 'orderId',
        width: 85,
        render: (val: number) => <span className="font-semibold tabular-nums">#{val}</span>,
      },
      {
        title: 'Ngày làm',
        dataIndex: 'bookingDate',
        key: 'bookingDate',
        width: 115,
        render: (val: string | null) => (
          <span className="tabular-nums text-xs">{val ? dayjs(val).format('DD/MM/YYYY') : '—'}</span>
        ),
      },
      {
        title: 'Dịch vụ & Chi nhánh',
        key: 'service',
        width: 200,
        render: (_, row) => (
          <div>
            <div className="font-medium text-slate-800 dark:text-slate-100">{row.serviceNames}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {row.storeName || '—'} · CV: {row.technicianName || '—'}
            </div>
          </div>
        ),
      },
      {
        title: 'Giá trị',
        dataIndex: 'totalPrice',
        key: 'totalPrice',
        width: 105,
        align: 'right',
        render: (val: number) => (
          <span className="tabular-nums font-medium">{Math.round(val).toLocaleString('vi-VN')}đ</span>
        ),
      },
    ],
    []
  );

  const { comboEntitlements } = profile;

  return (
    <div className="space-y-4">
      <DataSection
        title={
          <div className="flex items-center gap-2">
            <AppIcon icon={UserRound} size="sm" className="text-sky-500" />
            <span>Hồ sơ khách hàng</span>
          </div>
        }
        extra={
          <StatusTag
            status={comboEntitlements.bucket ? 'processing' : 'default'}
            label={comboEntitlements.bucket || 'Khách lẻ'}
          />
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-base font-bold text-slate-900 dark:text-slate-100">{profile.name}</div>
              <div className="mt-1 flex items-center gap-2 text-sm tabular-nums text-slate-600 dark:text-slate-300">
                <span>{profile.phone || 'Chưa có SĐT'}</span>
                {profile.phone && <CopyPhoneButton phone={profile.phone} size="xs" />}
                {profile.phone && canMakeCall && (
                  <Tooltip title="Gọi trực tiếp qua OmiCall">
                    <Button
                      size="small"
                      type="primary"
                      icon={<AppIcon icon={PhoneCall} size="sm" />}
                      onClick={() =>
                        void makeCall(profile.phone, profile.name, profile.customerId, profile.avatar || undefined)
                      }
                    >
                      Gọi ngay
                    </Button>
                  </Tooltip>
                )}
              </div>
            </div>
            <div className="text-right text-xs text-slate-500 dark:text-slate-400">
              <div>Tư vấn Online: {profile.onlineConsultant}</div>
              <div className="tabular-nums">KH #{profile.customerId}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-center dark:border-slate-800 dark:bg-slate-900/60">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Tổng lượt</div>
              <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {profile.totalVisits.toLocaleString('vi-VN')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Tổng chi tiêu</div>
              <div className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {Math.round(profile.totalSpent).toLocaleString('vi-VN')}đ
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Chu kỳ TB</div>
              <div className="text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                {profile.avgFrequency > 0 ? `${profile.avgFrequency} ngày` : '—'}
              </div>
            </div>
          </div>
        </div>
      </DataSection>

      <DataSection
        title={
          <div className="flex items-center gap-2">
            <ComboIcon size={16} />
            <span>Quyền lợi Combo & Ví dịch vụ</span>
          </div>
        }
        extra={
          comboEntitlements.elsaReservation ? (
            <StatusTag status="cyan" label={`Elsa: ${comboEntitlements.elsaReservation.reservationType}`} />
          ) : null
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-purple-200/80 bg-purple-50/50 p-3 text-center dark:border-purple-900/50 dark:bg-purple-950/20">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Còn Nối mới</div>
              <div className="text-base font-bold tabular-nums text-purple-700 dark:text-purple-300">
                {comboEntitlements.normalCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Còn Dặm mi</div>
              <div className="text-base font-bold tabular-nums text-purple-700 dark:text-purple-300">
                {comboEntitlements.retainCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Ví Combo</div>
              <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {Math.round(comboEntitlements.comboWalletBalance).toLocaleString('vi-VN')}đ
              </div>
            </div>
          </div>

          {comboEntitlements.expiryDate && (
            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <AppIcon icon={Clock} size="sm" />
              <span>Hạn Combo gần nhất: {dayjs(comboEntitlements.expiryDate).format('DD/MM/YYYY')}</span>
            </div>
          )}

          {comboEntitlements.comboBalances.length > 0 ? (
            <div className="space-y-1.5">
              {comboEntitlements.comboBalances.slice(0, 4).map((cb) => (
                <div
                  key={cb.id}
                  className="flex items-center justify-between rounded-md border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-800"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-200">{cb.serviceName}</span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">
                    Mới {cb.normalRemaining} · Dặm {cb.retainRemaining}
                    {cb.expiryDate ? ` · HSD ${dayjs(cb.expiryDate).format('DD/MM/YY')}` : ''}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Khách hàng hiện chưa có gói Combo đang hoạt động.
            </div>
          )}
        </div>
      </DataSection>

      <DataSection
        title={
          <div className="flex items-center gap-2">
            <AppIcon icon={Sparkles} size="sm" className="text-amber-500" />
            <span>Lịch sử dịch vụ gần đây</span>
          </div>
        }
      >
        <DataTable
          rowKey="orderId"
          columns={orderColumns}
          dataSource={profile.recentOrders}
          pagination={false}
          scroll={{ x: 'max-content' }}
          size="small"
        />
      </DataSection>

      <DataSection
        title={
          <div className="flex items-center gap-2">
            <AppIcon icon={ShieldAlert} size="sm" className="text-rose-500" />
            <span>Lịch sử Care & Vấn đề trước đó</span>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          {profile.priorCareLogs.length > 0 ? (
            <div className="space-y-1.5">
              {profile.priorCareLogs.slice(0, 4).map((c) => {
                const outcome = c.careOutcome ? CARE_OUTCOME_META[c.careOutcome] : null;
                const sent = c.feedbackSentiment ? SENTIMENT_META[c.feedbackSentiment] : null;
                return (
                  <div key={c.id} className="rounded-md border border-slate-200 px-2.5 py-2 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-semibold tabular-nums">Đơn #{c.orderId}</span>
                      <div className="flex items-center gap-1">
                        {outcome && <StatusTag status={outcome.status} label={outcome.label} />}
                        {sent && <StatusTag status={sent.status} label={sent.label} />}
                      </div>
                    </div>
                    {c.careNote ? <div className="mt-1 text-slate-600 dark:text-slate-300">{c.careNote}</div> : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-slate-500 dark:text-slate-400">Chưa có lịch sử chăm sóc 24h trước đó.</div>
          )}

          {profile.recentIssues.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Vấn đề khách hàng đã ghi nhận:</div>
              {profile.recentIssues.slice(0, 3).map((iss) => {
                const st = ISSUE_STAGE_META[iss.stage];
                return (
                  <div key={iss.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">
                      <span className="tabular-nums text-slate-500">{iss.issueCode}</span> · {iss.title}
                    </span>
                    <StatusTag status={st.status} label={st.label} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DataSection>
    </div>
  );
}
