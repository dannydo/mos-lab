'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Input, Popconfirm, Select, Space, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Edit3, Handshake, MessageSquarePlus, Plus, Trash2 } from 'lucide-react';
import {
  DEFAULT_PROJECT_OWNER_NAME,
  MARKETING_PARTNER_STAGE_LABELS,
  type MarketingPartnerDto,
  type MarketingPartnerLogDto,
  type MarketingPartnerPipelineStage,
} from '@mos-lab/shared';
import {
  AdaptiveDrawer,
  AppIcon,
  CollapsibleSearchField,
  DataTable,
  EntityFormDrawer,
  SectionCard,
  StatePanel,
  StatusTag,
} from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { formatCompactVND } from '~/lib/format-utils';

export function MarketingHubPartnersTab() {
  const [loading, setLoading] = useState(false);
  const [partners, setPartners] = useState<MarketingPartnerDto[]>([]);
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MarketingPartnerDto | null>(null);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactChannel, setContactChannel] = useState('');
  const [pipelineStage, setPipelineStage] = useState<MarketingPartnerPipelineStage>('LEAD');
  const [defaultOfferSummary, setDefaultOfferSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [logsOpen, setLogsOpen] = useState(false);
  const [selectedPartner, setSelectedPartner] = useState<MarketingPartnerDto | null>(null);
  const [partnerLogs, setPartnerLogs] = useState<MarketingPartnerLogDto[]>([]);
  const [logSummary, setLogSummary] = useState('');
  const [logType, setLogType] = useState('MEETING');

  const fetchPartners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.marketingHub.listPartners({
        stage: stageFilter === 'ALL' ? undefined : stageFilter,
        search: search.trim() || undefined,
      });
      setPartners(res.partners || []);
    } catch {
      message.error('Không thể tải danh sách đối tác.');
    } finally {
      setLoading(false);
    }
  }, [stageFilter, search]);

  useEffect(() => {
    void fetchPartners();
  }, [fetchPartners]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setIndustry('');
    setContactPerson('');
    setContactEmail('');
    setContactPhone('');
    setContactChannel('');
    setPipelineStage('LEAD');
    setDefaultOfferSummary('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (p: MarketingPartnerDto) => {
    setEditing(p);
    setName(p.name);
    setIndustry(p.industry || '');
    setContactPerson(p.contactPerson || '');
    setContactEmail(p.contactEmail || '');
    setContactPhone(p.contactPhone || '');
    setContactChannel(p.contactChannel || '');
    setPipelineStage(p.pipelineStage);
    setDefaultOfferSummary(p.defaultOfferSummary || '');
    setNotes(p.notes || '');
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      message.error('Vui lòng nhập tên đối tác.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        industry: industry.trim() || null,
        contactPerson: contactPerson.trim() || null,
        contactEmail: contactEmail.trim() || null,
        contactPhone: contactPhone.trim() || null,
        contactChannel: contactChannel.trim() || null,
        pipelineStage,
        defaultOfferSummary: defaultOfferSummary.trim() || null,
        notes: notes.trim() || null,
        ownerName: DEFAULT_PROJECT_OWNER_NAME,
      };
      if (editing) {
        await apiClient.marketingHub.updatePartner(editing.id, payload);
        message.success('Đã cập nhật hồ sơ đối tác.');
      } else {
        await apiClient.marketingHub.createPartner(payload);
        message.success('Đã tạo hồ sơ đối tác mới.');
      }
      setFormOpen(false);
      void fetchPartners();
    } catch {
      message.error('Không thể lưu hồ sơ đối tác.');
    } finally {
      setSaving(false);
    }
  };

  const openLogsDrawer = async (p: MarketingPartnerDto) => {
    setSelectedPartner(p);
    setLogsOpen(true);
    const res = await apiClient.marketingHub.listPartnerLogs(p.id);
    setPartnerLogs(res.logs || []);
  };

  const handleAddPartnerLog = async () => {
    if (!selectedPartner || !logSummary.trim()) return;
    await apiClient.marketingHub.createPartnerLog(selectedPartner.id, {
      logType,
      summary: logSummary.trim(),
      occurredAt: dayjs().format('YYYY-MM-DD'),
    });
    setLogSummary('');
    const res = await apiClient.marketingHub.listPartnerLogs(selectedPartner.id);
    setPartnerLogs(res.logs || []);
    message.success('Đã ghi nhận trao đổi với đối tác.');
  };

  const columns: ColumnsType<MarketingPartnerDto> = [
    {
      title: 'Đối tác',
      dataIndex: 'name',
      key: 'name',
      render: (val: string, row) => (
        <div>
          <div className="font-bold text-slate-900 dark:text-slate-100">{val}</div>
          <div className="text-xs text-slate-500">
            {row.code} {row.industry ? `· ${row.industry}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Liên hệ (PIC)',
      key: 'contact',
      render: (_, row) => (
        <div className="text-xs">
          <div className="font-medium">{row.contactPerson || '—'}</div>
          <div className="text-slate-500">{row.contactEmail || row.contactPhone || row.contactChannel || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Pipeline',
      dataIndex: 'pipelineStage',
      key: 'pipelineStage',
      width: 165,
      render: (stage: MarketingPartnerPipelineStage, row) => (
        <Select<MarketingPartnerPipelineStage>
          size="small"
          value={stage}
          className="w-40"
          onChange={async (next) => {
            await apiClient.marketingHub.updatePartner(row.id, { pipelineStage: next });
            void fetchPartners();
          }}
          options={Object.entries(MARKETING_PARTNER_STAGE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
      ),
    },
    {
      title: 'Chiến dịch',
      key: 'campaigns',
      align: 'right',
      width: 110,
      render: (_, row) => (
        <span className="tabular-nums font-semibold">
          {row.activeCampaignCount} / {row.campaignCount}
        </span>
      ),
    },
    {
      title: 'Doanh thu liên kết',
      dataIndex: 'totalRevenue',
      key: 'totalRevenue',
      align: 'right',
      width: 140,
      render: (v: number) => <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatCompactVND(v)}</span>,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 180,
      render: (_, row) => (
        <Space size="small">
          <Button size="small" icon={<AppIcon icon={MessageSquarePlus} size="disclosure" />} onClick={() => void openLogsDrawer(row)}>
            Log
          </Button>
          <Button size="small" icon={<AppIcon icon={Edit3} size="disclosure" />} onClick={() => openEdit(row)} />
          <Popconfirm
            title="Xóa đối tác này?"
            onConfirm={async () => {
              await apiClient.marketingHub.deletePartner(row.id);
              void fetchPartners();
            }}
          >
            <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SectionCard bodyPadding="12px 16px">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={stageFilter}
              onChange={setStageFilter}
              className="w-44"
              options={[
                { value: 'ALL', label: 'Mọi bước pipeline' },
                ...Object.entries(MARKETING_PARTNER_STAGE_LABELS).map(([k, v]) => ({ value: k, label: v })),
              ]}
            />
            <CollapsibleSearchField
              placeholder="Tìm tên, mã, người liên hệ..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              behavior="filter"
              expandedWidth={240}
            />
          </div>
          <Button type="primary" icon={<AppIcon icon={Plus} size="disclosure" />} onClick={openCreate}>
            Thêm Đối tác
          </Button>
        </div>
      </SectionCard>

      {loading && partners.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải danh sách đối tác..." />
      ) : (
        <DataTable rowKey="id" size="middle" dataSource={partners} columns={columns} pagination={{ pageSize: 12 }} />
      )}

      <EntityFormDrawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        width={560}
        title={
          <div className="flex items-center gap-2">
            <AppIcon icon={Handshake} size="action" className="text-sky-500" />
            <span className="font-bold">{editing ? `Sửa Đối tác: ${editing.name}` : 'Thêm Hồ sơ Đối tác Mới'}</span>
          </div>
        }
        footer={
          <Space>
            <Button onClick={() => setFormOpen(false)}>Hủy</Button>
            <Button type="primary" loading={saving} onClick={() => void handleSave()}>
              Lưu hồ sơ đối tác
            </Button>
          </Space>
        }
      >
        <div className="flex flex-col gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Tên đối tác *</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: IKONIC Studio" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Ngành nghề</label>
              <Input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Fitness, Spa, Cafe..." />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Pipeline</label>
              <Select<MarketingPartnerPipelineStage>
                value={pipelineStage}
                onChange={setPipelineStage}
                className="w-full"
                options={Object.entries(MARKETING_PARTNER_STAGE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Người phụ trách (PIC)</label>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email</label>
              <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold mb-1">SĐT</label>
              <Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Kênh liên hệ</label>
              <Input value={contactChannel} onChange={(e) => setContactChannel(e.target.value)} placeholder="Email / Zalo" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Ưu đãi mặc định</label>
            <Input value={defaultOfferSummary} onChange={(e) => setDefaultOfferSummary(e.target.value)} placeholder="VD: Ưu đãi 40% dịch vụ nối mi" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Ghi chú hợp tác</label>
            <Input.TextArea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
      </EntityFormDrawer>

      <AdaptiveDrawer
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        width={620}
        title={`Lịch sử trao đổi: ${selectedPartner?.name || ''}`}
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <Select
              className="md:col-span-3"
              value={logType}
              onChange={setLogType}
              options={[
                { value: 'MEETING', label: 'Họp / Call' },
                { value: 'EMAIL', label: 'Gửi Email' },
                { value: 'DELIVERABLE', label: 'Bàn giao Poster' },
                { value: 'CONTRACT', label: 'Ký thỏa thuận' },
              ]}
            />
            <Input
              className="md:col-span-7"
              value={logSummary}
              onChange={(e) => setLogSummary(e.target.value)}
              placeholder="Nội dung trao đổi với đối tác..."
            />
            <Button className="md:col-span-2" type="primary" onClick={() => void handleAddPartnerLog()}>
              Lưu
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            {partnerLogs.map((l) => (
              <div key={l.id} className="rounded-lg border border-slate-200 dark:border-white/10 p-2.5 text-xs">
                <div className="flex justify-between">
                  <StatusTag status="processing" label={l.logType} />
                  <span className="tabular-nums text-slate-400">{l.occurredAt}</span>
                </div>
                <div className="mt-1 font-medium">{l.summary}</div>
              </div>
            ))}
          </div>
        </div>
      </AdaptiveDrawer>
    </div>
  );
}
