'use client';

import React, { useEffect, useState } from 'react';
import { Button, Input, Radio, Select, message } from 'antd';
import dayjs from 'dayjs';
import { CheckCircle2, Clock, Send, ShieldCheck } from 'lucide-react';
import type {
  CustomerCare24hAuditLogItem,
  CustomerCare24hIssueItem,
  CustomerCare24hStaffOption,
  CustomerCareDepartment,
  CustomerCareIssueCategory,
  CustomerCareIssueSeverity,
  CustomerCareIssueStage,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataSection, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { DEPARTMENT_LABELS, ISSUE_CATEGORY_LABELS, ISSUE_SEVERITY_META, ISSUE_STAGE_META } from './care-24h-labels';

interface IssueDetailDrawerProps {
  issueId: number | null;
  staffs: CustomerCare24hStaffOption[];
  onClose: () => void;
  onUpdated: () => void;
}

export function IssueDetailDrawer({ issueId, staffs, onClose, onUpdated }: IssueDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState<CustomerCare24hIssueItem | null>(null);
  const [audits, setAudits] = useState<CustomerCare24hAuditLogItem[]>([]);

  const [targetStage, setTargetStage] = useState<CustomerCareIssueStage>('CLASSIFIED');
  const [category, setCategory] = useState<CustomerCareIssueCategory>('OTHER');
  const [severity, setSeverity] = useState<CustomerCareIssueSeverity>('MEDIUM');
  const [department, setDepartment] = useState<CustomerCareDepartment | undefined>(undefined);
  const [assignedStaffId, setAssignedStaffId] = useState<number | undefined>(undefined);
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [verificationNote, setVerificationNote] = useState('');
  const [satisfied, setSatisfied] = useState<boolean>(true);
  const [actionNote, setActionNote] = useState('');

  useEffect(() => {
    if (!issueId) {
      setIssue(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiClient.customerCare24h
      .getIssueDetail(issueId)
      .then((res) => {
        if (cancelled) return;
        setIssue(res.issue);
        setAudits(res.audits || []);
        setCategory(res.issue.category);
        setSeverity(res.issue.severity);
        setDepartment(res.issue.assignedDepartment || undefined);
        setAssignedStaffId(res.issue.assignedStaffId || undefined);
        setResolutionSummary(res.issue.resolutionSummary || '');
        setVerificationNote(res.issue.customerVerificationNote || '');
        setSatisfied(res.issue.customerSatisfiedAfterFix ?? true);
        const nextStageMap: Record<CustomerCareIssueStage, CustomerCareIssueStage> = {
          RECEIVED: 'CLASSIFIED',
          CLASSIFIED: 'TRANSFERRED',
          TRANSFERRED: 'IN_PROGRESS',
          IN_PROGRESS: 'RESOLVED',
          RESOLVED: 'VERIFIED_CLOSED',
          VERIFIED_CLOSED: 'VERIFIED_CLOSED',
        };
        setTargetStage(nextStageMap[res.issue.stage]);
        setActionNote('');
      })
      .catch((err) => {
        if (!cancelled) message.error(err instanceof Error ? err.message : 'Không thể tải chi tiết vấn đề');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [issueId]);

  const handleSaveTransition = async () => {
    if (!issue) return;
    setSaving(true);
    try {
      const updated = await apiClient.customerCare24h.transitionIssueStage(issue.id, {
        stage: targetStage,
        category,
        severity,
        assignedDepartment: department ?? null,
        assignedStaffId: assignedStaffId ?? null,
        resolutionSummary: resolutionSummary.trim() || null,
        customerVerificationNote: verificationNote.trim() || null,
        customerSatisfiedAfterFix: targetStage === 'VERIFIED_CLOSED' ? satisfied : null,
        note: actionNote.trim() || null,
      });
      setIssue(updated);
      const detail = await apiClient.customerCare24h.getIssueDetail(issue.id);
      setAudits(detail.audits || []);
      message.success(`Đã cập nhật ${issue.issueCode} → ${ISSUE_STAGE_META[targetStage].label}`);
      onUpdated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể cập nhật tiến độ xử lý');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdaptiveDrawer
      open={Boolean(issueId)}
      onClose={onClose}
      title={issue ? `${issue.issueCode} · ${issue.title}` : 'Chi tiết Vấn đề khách hàng'}
      intent="detail"
    >
      {loading || !issue ? (
        <StatePanel kind="loading" title="Đang tải hồ sơ vấn đề..." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div>
              <div className="font-bold text-slate-800 dark:text-slate-100">{issue.customerName}</div>
              <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {issue.customerPhone || '—'} · Đơn #{issue.orderId || '—'} · {issue.storeName || '—'} · CV:{' '}
                {issue.technicianName || '—'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusTag
                status={ISSUE_SEVERITY_META[issue.severity].status}
                label={ISSUE_SEVERITY_META[issue.severity].label}
              />
              <StatusTag status={ISSUE_STAGE_META[issue.stage].status} label={ISSUE_STAGE_META[issue.stage].label} />
              <StatusTag
                status={issue.isSlaBreached ? 'error' : issue.slaDueAt ? 'processing' : 'default'}
                icon={<AppIcon icon={Clock} size="sm" />}
                label={issue.slaDueAt ? `SLA: ${dayjs(issue.slaDueAt).format('DD/MM HH:mm')}` : 'Chưa cấu hình SLA'}
              />
            </div>
          </div>

          <DataSection title="Mô tả ban đầu">
            <p className="m-0 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{issue.description}</p>
          </DataSection>

          <DataSection title="Phân loại · Chuyển giao · Xử lý · Xác nhận">
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <div className="mb-1 text-xs font-semibold">Bước tiếp theo</div>
                  <Select<CustomerCareIssueStage>
                    className="w-full"
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    value={targetStage}
                    onChange={setTargetStage}
                    options={(Object.keys(ISSUE_STAGE_META) as CustomerCareIssueStage[]).map((k) => ({
                      value: k,
                      label: ISSUE_STAGE_META[k].label,
                    }))}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold">Nhóm vấn đề</div>
                  <Select<CustomerCareIssueCategory>
                    className="w-full"
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    value={category}
                    onChange={setCategory}
                    options={(Object.keys(ISSUE_CATEGORY_LABELS) as CustomerCareIssueCategory[]).map((k) => ({
                      value: k,
                      label: ISSUE_CATEGORY_LABELS[k],
                    }))}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold">Mức độ ưu tiên</div>
                  <Select<CustomerCareIssueSeverity>
                    className="w-full"
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    value={severity}
                    onChange={setSeverity}
                    options={(Object.keys(ISSUE_SEVERITY_META) as CustomerCareIssueSeverity[]).map((k) => ({
                      value: k,
                      label: ISSUE_SEVERITY_META[k].label,
                    }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-semibold">Chuyển giao bộ phận</div>
                  <Select<CustomerCareDepartment>
                    allowClear
                    className="w-full"
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    placeholder="Chọn bộ phận phụ trách"
                    value={department}
                    onChange={setDepartment}
                    options={(Object.keys(DEPARTMENT_LABELS) as CustomerCareDepartment[]).map((k) => ({
                      value: k,
                      label: DEPARTMENT_LABELS[k],
                    }))}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold">Người phụ trách xử lý</div>
                  <Select<number>
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    className="w-full"
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    placeholder="Chọn nhân viên"
                    value={assignedStaffId}
                    onChange={setAssignedStaffId}
                    options={staffs.map((s) => ({ value: s.id, label: `${s.displayName} (${s.role})` }))}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold">Kết quả / Phương án xử lý</div>
                <Input.TextArea
                  rows={2}
                  value={resolutionSummary}
                  onChange={(e) => setResolutionSummary(e.target.value)}
                  placeholder="Ghi nhận hướng khắc phục (dặm bảo hành, đổi lịch, hoàn phí, nhắc nhở chuyên môn...)"
                />
              </div>

              {targetStage === 'VERIFIED_CLOSED' && (
                <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <AppIcon icon={ShieldCheck} size="sm" />
                    <span>Xác nhận khách hàng sau xử lý (Resolution Verification)</span>
                  </div>
                  <Radio.Group value={satisfied} onChange={(e) => setSatisfied(Boolean(e.target.value))}>
                    <Radio value={true}>Khách hài lòng sau xử lý</Radio>
                    <Radio value={false}>Khách chưa hài lòng</Radio>
                  </Radio.Group>
                  <Input
                    value={verificationNote}
                    onChange={(e) => setVerificationNote(e.target.value)}
                    placeholder="Ghi chú xác nhận của khách hàng trước khi đóng..."
                  />
                </div>
              )}

              <div>
                <div className="mb-1 text-xs font-semibold">Ghi chú Audit Log cho lần cập nhật này</div>
                <Input
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="VD: Đã chuyển Quản lý chi nhánh xác nhận lịch hẹn dặm..."
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="primary"
                  icon={<AppIcon icon={targetStage === 'VERIFIED_CLOSED' ? CheckCircle2 : Send} size="sm" />}
                  loading={saving}
                  onClick={() => void handleSaveTransition()}
                >
                  Cập nhật giai đoạn: {ISSUE_STAGE_META[targetStage].label}
                </Button>
              </div>
            </div>
          </DataSection>

          <DataSection title="Audit Log xử lý vấn đề">
            {audits.length === 0 ? (
              <div className="text-xs text-slate-500">Chưa có log thao tác.</div>
            ) : (
              <div className="space-y-2">
                {audits.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{a.action}</span>
                      <span className="ml-2 text-slate-500">bởi {a.actorName || 'Hệ thống'}</span>
                    </div>
                    <span className="tabular-nums text-slate-400">
                      {dayjs(a.createdAt).format('DD/MM/YYYY HH:mm:ss')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </DataSection>
        </div>
      )}
    </AdaptiveDrawer>
  );
}
