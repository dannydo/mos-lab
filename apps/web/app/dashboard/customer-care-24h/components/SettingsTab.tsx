'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Input, InputNumber, Select, Switch, message } from 'antd';
import dayjs from 'dayjs';
import { Plus, Save, Trash2 } from 'lucide-react';
import {
  createDefaultCustomerCare24hSettings,
  type CustomerCare24hSettings,
  type CustomerCare24hStoreOption,
  type CustomerCareChannel,
  type CustomerCarePoolPriority,
  type CustomerCareTemplateItem,
  type UnconfiguredCare24hFieldMeta,
} from '@mos-lab/shared';
import { AppIcon, DataSection, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { CARE_CHANNEL_OPTIONS } from './care-24h-labels';

interface SettingsTabProps {
  stores: CustomerCare24hStoreOption[];
  onSettingsSaved: () => void;
}

export function SettingsTab({ stores, onSettingsSaved }: SettingsTabProps) {
  const [settings, setSettings] = useState<CustomerCare24hSettings>(createDefaultCustomerCare24hSettings);
  const [unconfigured, setUnconfigured] = useState<UnconfiguredCare24hFieldMeta[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.customerCare24h.getSettings();
      setSettings(res.settings);
      setUnconfigured(res.unconfiguredFields);
      setUpdatedAt(res.updatedAt);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải cấu hình Settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiClient.customerCare24h.updateSettings(settings);
      setSettings(res.settings);
      setUnconfigured(res.unconfiguredFields);
      setUpdatedAt(res.updatedAt);
      message.success('Đã lưu cấu hình Customer Care 24h & ghi Audit Log.');
      onSettingsSaved();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi khi lưu cấu hình');
    } finally {
      setSaving(false);
    }
  };

  const addTemplate = () => {
    const newTpl: CustomerCareTemplateItem = {
      id: `tpl-${Date.now()}`,
      title: 'Mẫu chăm sóc mới',
      serviceCategory: 'ALL',
      channel: 'CALL',
      body: 'Em chào chị {{customerName}}, em gọi từ Wings Lashes {{branchName}} hỏi thăm dịch vụ {{serviceName}} ạ.',
      isActive: true,
    };
    setSettings((prev) => ({
      ...prev,
      templates: { careTemplates: [...prev.templates.careTemplates, newTpl] },
    }));
  };

  const updateTemplate = (id: string, patch: Partial<CustomerCareTemplateItem>) => {
    setSettings((prev) => ({
      ...prev,
      templates: {
        careTemplates: prev.templates.careTemplates.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      },
    }));
  };

  const removeTemplate = (id: string) => {
    setSettings((prev) => ({
      ...prev,
      templates: {
        careTemplates: prev.templates.careTemplates.filter((t) => t.id !== id),
      },
    }));
  };

  if (loading) {
    return <StatePanel kind="loading" title="Đang tải cấu hình hệ thống CSKH 24h..." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          {updatedAt ? (
            <span>
              Cập nhật gần nhất:{' '}
              <strong className="tabular-nums">{dayjs(updatedAt).format('DD/MM/YYYY HH:mm:ss')}</strong>
            </span>
          ) : (
            <span>
              Chưa có bản ghi tùy chỉnh — các thông số chưa duyệt đang giữ trạng thái &quot;Chưa cấu hình&quot;.
            </span>
          )}
        </div>
        <Button
          type="primary"
          icon={<AppIcon icon={Save} size="sm" />}
          loading={saving}
          onClick={() => void handleSave()}
        >
          Lưu cấu hình Settings
        </Button>
      </div>

      {unconfigured.length > 0 && (
        <Alert
          type="info"
          showIcon
          message={`Danh sách thông số cần cấu hình thêm (${unconfigured.length})`}
          description={
            <div className="mt-1 flex flex-wrap gap-1.5">
              {unconfigured.map((item) => (
                <StatusTag key={item.key} status="warning" label={item.label} />
              ))}
            </div>
          }
        />
      )}

      {/* 1. General */}
      <DataSection title="1. General — Tự động hóa 24h & Phạm vi áp dụng">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold">Bật Automation Engine 24h</div>
              <div className="text-[11px] text-slate-500">Tự động quét đơn Done & tạo Care Task</div>
            </div>
            <Switch
              checked={settings.general.enabled}
              onChange={(checked) => setSettings((p) => ({ ...p, general: { ...p.general, enabled: checked } }))}
            />
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold">Độ trễ tạo task sau Done (giờ)</div>
            <InputNumber
              className="w-full"
              min={1}
              max={168}
              value={settings.general.triggerDelayHours}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  general: { ...p.general, triggerDelayHours: typeof v === 'number' ? v : 24 },
                }))
              }
            />
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold">Khoảng quét hồi tố (ngày)</div>
            <InputNumber
              className="w-full"
              min={1}
              max={90}
              value={settings.general.scanLookbackDays}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  general: { ...p.general, scanLookbackDays: typeof v === 'number' ? v : 7 },
                }))
              }
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-xs font-semibold">Áp dụng 100% dịch vụ</span>
            <Switch
              checked={settings.general.applyAllServices}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, general: { ...p.general, applyAllServices: checked } }))
              }
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-xs font-semibold">Áp dụng tất cả chi nhánh</span>
            <Switch
              checked={settings.general.applyAllBranches}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, general: { ...p.general, applyAllBranches: checked } }))
              }
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-xs font-semibold">Che SĐT khách hàng trên UI</span>
            <Switch
              checked={settings.general.maskCustomerPhone}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, general: { ...p.general, maskCustomerPhone: checked } }))
              }
            />
          </div>
        </div>

        {!settings.general.applyAllBranches && (
          <div className="mt-3">
            <div className="mb-1 text-xs font-semibold">Chi nhánh loại trừ (nếu không áp dụng toàn bộ)</div>
            <Select
              mode="multiple"
              className="w-full"
              value={settings.general.excludedStoreIds}
              onChange={(vals) => setSettings((p) => ({ ...p, general: { ...p.general, excludedStoreIds: vals } }))}
              options={stores.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
        )}
      </DataSection>

      {/* 2. Data Pool */}
      <DataSection title="2. Data Pool — Phân phối & Khóa chống trùng lặp">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <div className="mb-1 text-xs font-semibold">Thứ tự ưu tiên Next Customer</div>
            <Select<CustomerCarePoolPriority>
              className="w-full"
              value={settings.dataPool.priorityOrder}
              onChange={(val) => setSettings((p) => ({ ...p, dataPool: { ...p.dataPool, priorityOrder: val } }))}
              options={[
                { value: 'OLDEST_DUE_FIRST', label: 'Đến hạn cũ nhất trước (FIFO)' },
                { value: 'NEWEST_DONE_FIRST', label: 'Đơn Done mới nhất trước' },
              ]}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Số khách khóa đồng thời / nhân viên</div>
            <InputNumber
              className="w-full"
              min={1}
              max={5}
              value={settings.dataPool.maxActiveLocksPerStaff}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  dataPool: { ...p.dataPool, maxActiveLocksPerStaff: typeof v === 'number' ? v : 1 },
                }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Tự nhả khóa sau (phút)</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.dataPool.lockTimeoutMinutes}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  dataPool: { ...p.dataPool, lockTimeoutMinutes: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Độ trễ Follow Up mặc định (giờ)</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.dataPool.followUpDefaultDelayHours}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  dataPool: { ...p.dataPool, followUpDefaultDelayHours: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Số lần Follow Up tối đa</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.dataPool.followUpMaxAttempts}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  dataPool: { ...p.dataPool, followUpMaxAttempts: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <span className="text-xs font-semibold">Tự tạo Follow Up khi không nghe máy</span>
            <Switch
              checked={settings.dataPool.autoCreateFollowUpOnNoAnswer}
              onChange={(checked) =>
                setSettings((p) => ({ ...p, dataPool: { ...p.dataPool, autoCreateFollowUpOnNoAnswer: checked } }))
              }
            />
          </div>
        </div>
      </DataSection>

      {/* 3. SLA & KPI */}
      <DataSection title="3. SLA & KPI — Ngưỡng thời gian & Mục tiêu (Không hardcode)">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <div className="mb-1 text-xs font-semibold">SLA hoàn tất Care 24h (giờ)</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.sla.careSlaHours}
              onChange={(v) =>
                setSettings((p) => ({ ...p, sla: { ...p.sla, careSlaHours: typeof v === 'number' ? v : null } }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">SLA xử lý Follow Up (giờ)</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.sla.followUpSlaHours}
              onChange={(v) =>
                setSettings((p) => ({ ...p, sla: { ...p.sla, followUpSlaHours: typeof v === 'number' ? v : null } }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">SLA phản hồi đầu tiên Vấn đề (giờ)</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.sla.issueFirstResponseHours}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  sla: { ...p.sla, issueFirstResponseHours: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">SLA giải quyết Vấn đề KH (giờ)</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.sla.issueResolutionHours}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  sla: { ...p.sla, issueResolutionHours: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">KPI lượt Care/ngày mỗi nhân viên</div>
            <InputNumber
              className="w-full"
              min={1}
              placeholder="Chưa cấu hình"
              value={settings.sla.dailyCareTargetPerStaff}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  sla: { ...p.sla, dailyCareTargetPerStaff: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Mục tiêu tỷ lệ bốc máy (%)</div>
            <InputNumber
              className="w-full"
              min={1}
              max={100}
              placeholder="Chưa cấu hình"
              value={settings.sla.answerRateTargetPct}
              onChange={(v) =>
                setSettings((p) => ({
                  ...p,
                  sla: { ...p.sla, answerRateTargetPct: typeof v === 'number' ? v : null },
                }))
              }
            />
          </div>
        </div>
      </DataSection>

      {/* 4. Templates */}
      <DataSection
        title="4. Templates — Kịch bản nội dung chăm sóc gợi ý"
        extra={
          <Button size="small" icon={<AppIcon icon={Plus} size="sm" />} onClick={addTemplate}>
            Thêm mẫu nội dung
          </Button>
        }
      >
        <div className="space-y-3">
          {settings.templates.careTemplates.map((tpl) => (
            <div key={tpl.id} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
                <Input
                  className="md:col-span-5"
                  value={tpl.title}
                  onChange={(e) => updateTemplate(tpl.id, { title: e.target.value })}
                  placeholder="Tên mẫu kịch bản"
                />
                <Select
                  className="md:col-span-3"
                  value={tpl.serviceCategory}
                  onChange={(val) => updateTemplate(tpl.id, { serviceCategory: val })}
                  options={[
                    { value: 'ALL', label: 'Tất cả dịch vụ' },
                    { value: 'NEW', label: 'Nối mới' },
                    { value: 'REFILL', label: 'Dặm mi' },
                    { value: 'OTHER', label: 'Dịch vụ khác' },
                  ]}
                />
                <Select<CustomerCareChannel>
                  className="md:col-span-2"
                  value={tpl.channel}
                  onChange={(val) => updateTemplate(tpl.id, { channel: val })}
                  options={CARE_CHANNEL_OPTIONS}
                />
                <div className="flex items-center justify-end gap-2 md:col-span-2">
                  <Switch checked={tpl.isActive} onChange={(val) => updateTemplate(tpl.id, { isActive: val })} />
                  <Button
                    size="small"
                    danger
                    icon={<AppIcon icon={Trash2} size="sm" />}
                    onClick={() => removeTemplate(tpl.id)}
                  />
                </div>
              </div>
              <Input.TextArea
                rows={2}
                value={tpl.body}
                onChange={(e) => updateTemplate(tpl.id, { body: e.target.value })}
              />
            </div>
          ))}
        </div>
      </DataSection>

      {/* 5. Feedback & 6. Alerts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DataSection title="5. Feedback — Thang điểm & Nhãn phản hồi">
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-xs font-semibold">Thang điểm hài lòng tối đa (VD: 5 hoặc 10)</div>
              <InputNumber
                className="w-full"
                min={1}
                max={10}
                placeholder="Chưa cấu hình"
                value={settings.feedback.ratingScaleMax}
                onChange={(v) =>
                  setSettings((p) => ({
                    ...p,
                    feedback: { ...p.feedback, ratingScaleMax: typeof v === 'number' ? v : null },
                  }))
                }
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Nhãn tích cực (phân cách bởi dấu phẩy)</div>
              <Input
                value={settings.feedback.positiveTags.join(', ')}
                onChange={(e) =>
                  setSettings((p) => ({
                    ...p,
                    feedback: {
                      ...p.feedback,
                      positiveTags: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  }))
                }
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Nhãn vấn đề (phân cách bởi dấu phẩy)</div>
              <Input
                value={settings.feedback.issueTags.join(', ')}
                onChange={(e) =>
                  setSettings((p) => ({
                    ...p,
                    feedback: {
                      ...p.feedback,
                      issueTags: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Bắt buộc nhập ghi chú khi phản hồi chưa hài lòng</span>
              <Switch
                checked={settings.feedback.requireNoteOnNegativeFeedback}
                onChange={(checked) =>
                  setSettings((p) => ({ ...p, feedback: { ...p.feedback, requireNoteOnNegativeFeedback: checked } }))
                }
              />
            </div>
          </div>
        </DataSection>

        <DataSection title="6. Alerts — Ngưỡng cảnh báo vận hành">
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-xs font-semibold">Ngưỡng cảnh báo số Care quá hạn</div>
              <InputNumber
                className="w-full"
                min={1}
                placeholder="Chưa cấu hình"
                value={settings.alerts.overdueCareAlertCount}
                onChange={(v) =>
                  setSettings((p) => ({
                    ...p,
                    alerts: { ...p.alerts, overdueCareAlertCount: typeof v === 'number' ? v : null },
                  }))
                }
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Cảnh báo trước khi chạm SLA (giờ)</div>
              <InputNumber
                className="w-full"
                min={1}
                placeholder="Chưa cấu hình"
                value={settings.alerts.slaBreachAlertHours}
                onChange={(v) =>
                  setSettings((p) => ({
                    ...p,
                    alerts: { ...p.alerts, slaBreachAlertHours: typeof v === 'number' ? v : null },
                  }))
                }
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold">Ngưỡng cảnh báo tồn kho Data Pool</div>
              <InputNumber
                className="w-full"
                min={1}
                placeholder="Chưa cấu hình"
                value={settings.alerts.unclaimedPoolAlertCount}
                onChange={(v) =>
                  setSettings((p) => ({
                    ...p,
                    alerts: { ...p.alerts, unclaimedPoolAlertCount: typeof v === 'number' ? v : null },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Cảnh báo nổi bật khi có vấn đề Khẩn cấp</span>
              <Switch
                checked={settings.alerts.notifyOnUrgentIssue}
                onChange={(checked) =>
                  setSettings((p) => ({ ...p, alerts: { ...p.alerts, notifyOnUrgentIssue: checked } }))
                }
              />
            </div>
          </div>
        </DataSection>
      </div>

      {/* 7. Permissions */}
      <DataSection title="7. Permissions — Ma trận phân quyền (Chuẩn Zero-Trust Admin-Only)">
        <Alert
          type="info"
          showIcon
          className="mb-3"
          message="Chế độ hiện tại: Admin-Only Default (UI-010)"
          description="Hệ thống đang khóa quyền truy cập chỉ dành cho Admin / Super Admin ở cả 4 lớp (Sidebar, Route, API, RBAC) cho đến khi Danny duyệt mở cho nhóm CSKH / Quản lý."
        />
        <div className="space-y-2">
          {settings.permissions.roleMatrix.map((entry) => (
            <div
              key={entry.role}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
            >
              <span className="font-bold uppercase text-slate-800 dark:text-slate-100">{entry.role}</span>
              <div className="flex flex-wrap items-center gap-3">
                {(
                  [
                    ['canViewDashboard', 'Dashboard'],
                    ['canWorkstation', 'Workstation'],
                    ['canManageFollowUp', 'Follow Up'],
                    ['canManageIssues', 'Issues'],
                    ['canViewHistory', 'History'],
                    ['canEditSettings', 'Settings'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="inline-flex items-center gap-1.5">
                    <Switch
                      size="small"
                      checked={entry[field]}
                      onChange={(val) =>
                        setSettings((p) => ({
                          ...p,
                          permissions: {
                            ...p.permissions,
                            roleMatrix: p.permissions.roleMatrix.map((r) =>
                              r.role === entry.role ? { ...r, [field]: val } : r
                            ),
                          },
                        }))
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DataSection>
    </div>
  );
}
