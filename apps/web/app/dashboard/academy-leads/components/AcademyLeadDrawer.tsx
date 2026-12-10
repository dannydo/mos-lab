'use client';

import React from 'react';
import { Button, DatePicker, Divider, Form, Input, List, Select, Space, Tabs, Tag, Typography, message } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, CreditCardOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { buildAcademyCourseSelectOptions, matchesAcademyCourseOption } from '@mos-lab/shared';
import type {
  AcademyLead,
  AcademyLeadDetail,
  AcademyLeadStatus,
  AcademyLeadTaxonomyOption,
  AcademyCourse,
  AcademyStaffOption,
  CreateAcademyActivityRequest,
  CreateAcademyFollowUpRequest,
} from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import { formatVND } from '../../../../lib/format-utils';
import { EntityForm, EntityFormDrawer, EntityFormField, StatePanel, StatusTag } from '../../../../components/ui';
import AcademyLeadScripts from './AcademyLeadScripts';

const { Text, Paragraph } = Typography;

const STATUS_OPTIONS: Array<{ value: AcademyLeadStatus; label: string }> = [
  { value: 'NEW', label: 'Mới' },
  { value: 'WARM', label: 'Đang tư vấn' },
  { value: 'SCHEDULED', label: 'Đã hẹn test' },
  { value: 'TESTED', label: 'Đã test' },
  { value: 'WON', label: 'Đã chốt' },
  { value: 'LOST', label: 'Không phù hợp' },
];

const statusTone: Record<AcademyLeadStatus, React.ComponentProps<typeof StatusTag>['status']> = {
  NEW: 'default',
  WARM: 'warning',
  SCHEDULED: 'processing',
  TESTED: 'purple',
  WON: 'success',
  LOST: 'error',
};

type LeadFormValues = {
  name: string;
  phone?: string;
  email?: string;
  source?: string;
  sourceId?: number | null;
  sourceDetail?: string;
  categoryId?: number | null;
  course?: string;
  goal?: string;
  scheduledAt?: dayjs.Dayjs;
  flightDate?: dayjs.Dayjs;
  ownerStaffId?: number | null;
  status?: AcademyLeadStatus;
  isHot?: boolean;
  note?: string;
};

type ActivityFormValues = { type: CreateAcademyActivityRequest['type']; content: string };
type FollowUpFormValues = {
  content: string;
  dueAt?: dayjs.Dayjs;
  assigneeStaffId?: number | null;
  pancakeLink?: string;
};

export interface AcademyLeadDrawerProps {
  open: boolean;
  leadId: number | null;
  staff: AcademyStaffOption[];
  courses?: AcademyCourse[];
  sources?: AcademyLeadTaxonomyOption[];
  categories?: AcademyLeadTaxonomyOption[];
  showSalesScripts?: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  onOpenDirectEnrollment?: (lead: AcademyLead) => void;
}

function statusLabel(status: AcademyLeadStatus) {
  return STATUS_OPTIONS.find((item) => item.value === status)?.label || status;
}

function taskDueLabel(value: string | null) {
  if (!value) return 'Chưa đặt hạn';
  return dayjs(value).format('DD/MM/YYYY HH:mm');
}

export function AcademyLeadDrawer({
  open,
  leadId,
  staff,
  courses = [],
  sources = [],
  categories = [],
  showSalesScripts = false,
  onClose,
  onSaved,
  onOpenDirectEnrollment,
}: AcademyLeadDrawerProps) {
  const [lead, setLead] = React.useState<AcademyLeadDetail | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [addingActivity, setAddingActivity] = React.useState(false);
  const [addingFollowUp, setAddingFollowUp] = React.useState(false);
  const [form] = Form.useForm<LeadFormValues>();
  const [activityForm] = Form.useForm<ActivityFormValues>();
  const [followUpForm] = Form.useForm<FollowUpFormValues>();

  const leadCourse = lead?.course;
  const courseOptions = React.useMemo(
    () => buildAcademyCourseSelectOptions(courses, { extraCourseName: leadCourse }),
    [courses, leadCourse]
  );

  const loadLead = React.useCallback(async () => {
    if (!leadId) {
      setLead(null);
      form.resetFields();
      form.setFieldsValue({ status: 'NEW', isHot: false });
      return;
    }
    setLoading(true);
    try {
      const detail = await apiClient.academySales.getLead(leadId);
      setLead(detail);
      form.setFieldsValue({
        name: detail.name,
        phone: detail.phone ?? undefined,
        email: detail.email ?? undefined,
        source: detail.source,
        sourceId: detail.sourceId ?? null,
        sourceDetail: detail.sourceDetail ?? undefined,
        categoryId: detail.categoryId ?? null,
        course: detail.course ?? undefined,
        goal: detail.goal ?? undefined,
        ownerStaffId: detail.owner?.id ?? null,
        status: detail.status,
        isHot: detail.isHot,
        note: detail.note ?? undefined,
        scheduledAt: detail.scheduledAt ? dayjs(detail.scheduledAt) : undefined,
        flightDate: detail.flightDate ? dayjs(detail.flightDate) : undefined,
      });
    } catch {
      message.error('Không thể tải hồ sơ khách hàng Academy.');
    } finally {
      setLoading(false);
    }
  }, [form, leadId]);

  React.useEffect(() => {
    if (open) void loadLead();
  }, [loadLead, open]);

  const submitLead = async (values: LeadFormValues) => {
    setSaving(true);
    try {
      const payload = {
        ...values,
        scheduledAt: values.scheduledAt?.toISOString() || null,
        flightDate: values.flightDate?.format('YYYY-MM-DD') || null,
      };
      if (leadId) await apiClient.academySales.updateLead(leadId, payload);
      else await apiClient.academySales.createLead(payload);
      message.success(leadId ? 'Đã cập nhật khách hàng Academy.' : 'Đã tạo khách hàng Academy.');
      await onSaved();
      if (leadId) await loadLead();
      else onClose();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể lưu khách hàng Academy.');
    } finally {
      setSaving(false);
    }
  };

  const submitActivity = async (values: ActivityFormValues) => {
    if (!leadId) return;
    setAddingActivity(true);
    try {
      await apiClient.academySales.addActivity(leadId, values);
      activityForm.resetFields();
      message.success('Đã ghi nhận hoạt động.');
      await loadLead();
      await onSaved();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể ghi nhận hoạt động.');
    } finally {
      setAddingActivity(false);
    }
  };

  const submitFollowUp = async (values: FollowUpFormValues) => {
    if (!leadId) return;
    setAddingFollowUp(true);
    try {
      const payload: CreateAcademyFollowUpRequest = {
        leadId,
        content: values.content,
        dueAt: values.dueAt?.toISOString() || null,
        assigneeStaffId: values.assigneeStaffId ?? null,
        pancakeLink: values.pancakeLink || null,
      };
      await apiClient.academySales.createFollowUp(payload);
      followUpForm.resetFields();
      message.success('Đã tạo task follow-up.');
      await loadLead();
      await onSaved();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể tạo task follow-up.');
    } finally {
      setAddingFollowUp(false);
    }
  };

  const completeTask = async (id: number) => {
    try {
      await apiClient.academySales.updateFollowUp(id, { status: 'DONE' });
      message.success('Đã hoàn thành follow-up.');
      await loadLead();
      await onSaved();
    } catch {
      message.error('Không thể cập nhật follow-up.');
    }
  };

  const recordNoShow = async () => {
    if (!leadId || !lead?.scheduledAt) return;
    try {
      await apiClient.academySales.recordNoShow(leadId);
      message.warning('Đã ghi nhận khách hàng không đến lịch test.');
      await loadLead();
      await onSaved();
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Không thể ghi nhận không đến.');
    }
  };

  const title = leadId ? `Hồ sơ khách hàng Academy${lead ? ` · ${lead.name}` : ''}` : 'Tạo khách hàng Academy';

  return (
    <EntityFormDrawer
      open={open}
      onClose={onClose}
      title={title}
      width={760}
      footer={
        <Space>
          {lead && onOpenDirectEnrollment && (
            <Button
              icon={<CreditCardOutlined />}
              onClick={() => {
                onClose();
                onOpenDirectEnrollment(lead);
              }}
            >
              Đăng ký &amp; Thu phí
            </Button>
          )}
          <Button onClick={onClose}>Đóng</Button>
          <Button type="primary" loading={saving} onClick={() => form.submit()}>
            {leadId ? 'Lưu thay đổi' : 'Tạo khách hàng'}
          </Button>
        </Space>
      }
    >
      {loading ? (
        <StatePanel kind="loading" surface={false} minHeight={340} />
      ) : (
        <Tabs
          items={[
            {
              key: 'profile',
              label: 'Hồ sơ & pipeline',
              children: (
                <div className="flex flex-col gap-4">
                  <EntityForm form={form} onFinish={submitLead} columns={2}>
                    <EntityFormField
                      label="Tên khách hàng"
                      name="name"
                      rules={[{ required: true, message: 'Nhập tên khách hàng' }]}
                    >
                      <Input autoFocus placeholder="Họ tên khách hàng / học viên tiềm năng" />
                    </EntityFormField>
                    <EntityFormField label="Số điện thoại" name="phone">
                      <Input inputMode="tel" placeholder="0xxx…" />
                    </EntityFormField>
                    {sources.length > 0 ? (
                      <EntityFormField label="Nguồn chuẩn hóa" name="sourceId">
                        <Select
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          placeholder="Chọn nguồn Lead"
                          options={sources.map((s) => ({ value: s.id, label: s.name }))}
                          getPopupContainer={(n) => n.parentElement || document.body}
                        />
                      </EntityFormField>
                    ) : (
                      <EntityFormField label="Nguồn" name="source">
                        <Input placeholder="Facebook, TikTok, POS…" />
                      </EntityFormField>
                    )}
                    <EntityFormField label="Chi tiết nguồn" name="sourceDetail">
                      <Input placeholder="Tên người giới thiệu / Tên bài Ads…" />
                    </EntityFormField>
                    {categories.length > 0 && (
                      <EntityFormField label="Thể loại" name="categoryId">
                        <Select
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          placeholder="Chọn phân khúc / thể loại"
                          options={categories.map((c) => ({ value: c.id, label: c.name }))}
                          getPopupContainer={(n) => n.parentElement || document.body}
                        />
                      </EntityFormField>
                    )}
                    <EntityFormField label="Khóa học quan tâm" name="course">
                      <Select
                        allowClear
                        showSearch
                        placeholder="Chọn khóa học"
                        options={courseOptions}
                        filterOption={matchesAcademyCourseOption}
                      />
                    </EntityFormField>
                    <EntityFormField label="Trạng thái pipeline" name="status" rules={[{ required: true }]}>
                      <Select options={STATUS_OPTIONS} />
                    </EntityFormField>
                    <EntityFormField label="Người phụ trách" name="ownerStaffId">
                      <Select allowClear options={staff.map((item) => ({ value: item.id, label: item.displayName }))} />
                    </EntityFormField>
                    <EntityFormField label="Lịch test (ICT)" name="scheduledAt">
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" />
                    </EntityFormField>
                    <EntityFormField label="Ngày bay dự kiến" name="flightDate">
                      <DatePicker format="DD/MM/YYYY" className="w-full" />
                    </EntityFormField>
                    <EntityFormField label="Doanh thu đã xác nhận (Sổ phiếu)">
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3 py-1.5">
                        <div className="min-w-0">
                          <div
                            data-testid="lead-confirmed-revenue"
                            className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums"
                          >
                            {formatVND(lead?.confirmedPaidVnd ?? lead?.revenueVnd ?? 0)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Tự động đồng bộ từ sổ phiếu thu học phí
                          </div>
                        </div>
                        {lead && onOpenDirectEnrollment && (
                          <Button
                            size="small"
                            type="primary"
                            ghost
                            icon={<CreditCardOutlined />}
                            onClick={() => {
                              onClose();
                              onOpenDirectEnrollment(lead);
                            }}
                          >
                            Đăng ký &amp; Thu phí
                          </Button>
                        )}
                      </div>
                    </EntityFormField>
                    <EntityFormField label="Ưu tiên Hot" name="isHot">
                      <Select
                        options={[
                          { value: false, label: 'Không' },
                          { value: true, label: 'Đánh dấu Hot' },
                        ]}
                      />
                    </EntityFormField>
                    <EntityFormField fullWidth label="Mục tiêu / ghi chú" name="goal">
                      <Input.TextArea rows={2} placeholder="Mục tiêu học, thời điểm phù hợp…" />
                    </EntityFormField>
                    <EntityFormField fullWidth label="Ghi chú nội bộ" name="note">
                      <Input.TextArea rows={3} placeholder="Thông tin tư vấn quan trọng" />
                    </EntityFormField>
                  </EntityForm>
                  {showSalesScripts && leadId && lead?.scheduledAt && (
                    <Button danger icon={<CloseCircleOutlined />} onClick={() => void recordNoShow()}>
                      Ghi nhận không đến lịch test
                    </Button>
                  )}
                </div>
              ),
            },
            ...(leadId
              ? [
                  {
                    key: 'timeline',
                    label: `Hoạt động (${lead?.activities.length || 0})`,
                    children: (
                      <div className="flex flex-col gap-4">
                        <Form form={activityForm} layout="vertical" onFinish={submitActivity}>
                          <Space.Compact className="w-full">
                            <Form.Item name="type" initialValue="NOTE" noStyle>
                              <Select
                                style={{ width: 128 }}
                                options={[
                                  { value: 'NOTE', label: 'Ghi chú' },
                                  { value: 'CALL', label: 'Gọi điện' },
                                  { value: 'ZALO', label: 'Zalo' },
                                  { value: 'NO_SHOW', label: 'No-show' },
                                ]}
                              />
                            </Form.Item>
                            <Form.Item name="content" noStyle rules={[{ required: true, message: 'Nhập nội dung' }]}>
                              <Input
                                placeholder="Ghi nhận trao đổi với khách hàng"
                                onPressEnter={() => activityForm.submit()}
                              />
                            </Form.Item>
                            <Button
                              type="primary"
                              loading={addingActivity}
                              icon={<PlusOutlined />}
                              onClick={() => activityForm.submit()}
                            >
                              Ghi
                            </Button>
                          </Space.Compact>
                        </Form>
                        <List
                          dataSource={lead?.activities || []}
                          locale={{ emptyText: 'Chưa có hoạt động.' }}
                          renderItem={(item) => (
                            <List.Item>
                              <List.Item.Meta
                                title={
                                  <Space size={6} wrap>
                                    <Tag>{item.type}</Tag>
                                    <Text>{item.actor?.displayName || 'Hệ thống'}</Text>
                                    <Text type="secondary">{dayjs(item.occurredAt).format('DD/MM/YYYY HH:mm')}</Text>
                                  </Space>
                                }
                                description={item.content || '—'}
                              />
                            </List.Item>
                          )}
                        />
                      </div>
                    ),
                  },
                  {
                    key: 'tasks',
                    label: `Follow-up (${lead?.followUpTasks.filter((task) => task.status === 'PENDING').length || 0})`,
                    children: (
                      <div className="flex flex-col gap-4">
                        <Form form={followUpForm} layout="vertical" onFinish={submitFollowUp}>
                          <Form.Item
                            name="content"
                            label="Nội dung follow-up"
                            rules={[{ required: true, message: 'Nhập việc cần làm' }]}
                          >
                            <Input placeholder="Ví dụ: Gọi xác nhận lịch test" />
                          </Form.Item>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Form.Item name="dueAt" label="Hạn xử lý (ICT)">
                              <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" />
                            </Form.Item>
                            <Form.Item name="assigneeStaffId" label="Người thực hiện">
                              <Select
                                allowClear
                                options={staff.map((item) => ({ value: item.id, label: item.displayName }))}
                              />
                            </Form.Item>
                          </div>
                          <Form.Item name="pancakeLink" label="Link chat Pancake">
                            <Input placeholder="https://…" />
                          </Form.Item>
                          <Button
                            type="primary"
                            loading={addingFollowUp}
                            icon={<PlusOutlined />}
                            onClick={() => followUpForm.submit()}
                          >
                            Tạo follow-up
                          </Button>
                        </Form>
                        <Divider className="my-0" />
                        <List
                          dataSource={lead?.followUpTasks || []}
                          locale={{ emptyText: 'Chưa có follow-up task.' }}
                          renderItem={(item) => (
                            <List.Item
                              actions={
                                item.status === 'PENDING'
                                  ? [
                                      <Button
                                        key="done"
                                        type="link"
                                        icon={<CheckCircleOutlined />}
                                        onClick={() => void completeTask(item.id)}
                                      >
                                        Hoàn thành
                                      </Button>,
                                    ]
                                  : []
                              }
                            >
                              <List.Item.Meta
                                title={
                                  <Space wrap>
                                    <Text delete={item.status === 'DONE'}>{item.content}</Text>
                                    <StatusTag
                                      status={item.status === 'DONE' ? 'success' : 'processing'}
                                      label={item.status === 'DONE' ? 'Xong' : 'Đang chờ'}
                                    />
                                  </Space>
                                }
                                description={`${taskDueLabel(item.dueAt)} · ${item.assignee?.displayName || 'Chưa giao'}`}
                              />
                            </List.Item>
                          )}
                        />
                      </div>
                    ),
                  },
                  ...(showSalesScripts
                    ? [
                        {
                          key: 'scripts',
                          label: 'Kịch bản gợi ý',
                          children: lead ? (
                            <AcademyLeadScripts lead={lead} />
                          ) : (
                            <StatePanel kind="loading" surface={false} />
                          ),
                        },
                      ]
                    : []),
                ]
              : []),
          ]}
        />
      )}
      {lead && lead.status === 'WON' && (
        <Paragraph type="secondary" className="mt-2 tabular-nums">
          Giá trị chốt: {formatVND(lead.revenueVnd)} · {statusLabel(lead.status)}
        </Paragraph>
      )}
    </EntityFormDrawer>
  );
}

export default AcademyLeadDrawer;
