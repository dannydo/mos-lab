'use client';

import React, { useState } from 'react';
import { Button, Form, Input, Popconfirm, Select, Switch, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { BookOpenCheck, Edit3, Plus, Trash2 } from 'lucide-react';
import type { SocialKnowledgeCategory, SocialKnowledgeItemDto } from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, SectionCard, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { KNOWLEDGE_CATEGORY_LABELS } from './social-radar-helpers';

interface SocialKnowledgeTabProps {
  items: SocialKnowledgeItemDto[];
  onRefresh: () => Promise<void>;
}

export function SocialKnowledgeTab({ items, onRefresh }: SocialKnowledgeTabProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<SocialKnowledgeItemDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const openCreate = () => {
    setEditing(null);
    form.setFieldsValue({
      title: '',
      category: 'TECHNIQUE',
      keywords: '',
      expertAnswer: '',
      softCtaHint: '',
      isActive: true,
    });
    setDrawerOpen(true);
  };

  const openEdit = (row: SocialKnowledgeItemDto) => {
    setEditing(row);
    form.setFieldsValue({
      title: row.title,
      category: row.category,
      keywords: row.keywords,
      expertAnswer: row.expertAnswer,
      softCtaHint: row.softCtaHint || '',
      isActive: row.isActive,
    });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const payload = {
        title: values.title,
        category: values.category,
        keywords: values.keywords || '',
        expertAnswer: values.expertAnswer,
        softCtaHint: values.softCtaHint || null,
        isActive: Boolean(values.isActive),
      };
      if (editing) {
        await apiClient.academySocial.updateKnowledge(editing.id, payload);
        message.success('Đã cập nhật mục tri thức kỹ thuật mi.');
      } else {
        await apiClient.academySocial.createKnowledge(payload);
        message.success('Đã thêm mục tri thức mới vào Kho AI.');
      }
      setDrawerOpen(false);
      await onRefresh();
    } catch {
      message.error('Không thể lưu mục tri thức.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.academySocial.deleteKnowledge(id);
      message.success('Đã xóa mục tri thức.');
      await onRefresh();
    } catch {
      message.error('Không thể xóa mục tri thức.');
    }
  };

  const columns: ColumnsType<SocialKnowledgeItemDto> = [
    {
      title: 'Chủ đề Hỏi-Đáp Kỹ thuật Mi',
      dataIndex: 'title',
      width: 260,
      render: (val: string, row) => (
        <div className="space-y-0.5">
          <div className="font-medium text-slate-900 dark:text-slate-100">{val}</div>
          <div className="text-xs text-slate-500 truncate max-w-[250px]">{row.keywords}</div>
        </div>
      ),
    },
    {
      title: 'Nhóm chủ đề',
      dataIndex: 'category',
      width: 170,
      render: (val: SocialKnowledgeCategory) => (
        <StatusTag status="processing" label={KNOWLEDGE_CATEGORY_LABELS[val] || val} />
      ),
    },
    {
      title: 'Giải đáp chuyên môn (AI sử dụng)',
      dataIndex: 'expertAnswer',
      width: 340,
      render: (val: string) => <div className="text-xs line-clamp-2 max-w-[330px]">{val}</div>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'isActive',
      width: 110,
      align: 'center',
      render: (val: boolean) => <StatusTag status={val ? 'success' : 'default'} label={val ? 'Đang dùng' : 'Tạm ẩn'} />,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 110,
      align: 'right',
      render: (_val, row) => (
        <div className="inline-flex items-center gap-1">
          <Button size="small" icon={<AppIcon icon={Edit3} size={13} />} onClick={() => openEdit(row)} />
          <Popconfirm title="Xóa mục tri thức này?" onConfirm={() => void handleDelete(row.id)}>
            <Button size="small" danger icon={<AppIcon icon={Trash2} size={13} />} />
          </Popconfirm>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <SectionCard
        title={
          <span className="inline-flex items-center gap-2">
            <AppIcon icon={BookOpenCheck} size={16} />
            Kho Hỏi-Đáp Kỹ thuật Mi (Kết hợp tự động với Khóa học & Playbook Wings Academy)
          </span>
        }
        extra={
          <Button type="primary" icon={<AppIcon icon={Plus} size={14} />} onClick={openCreate}>
            Thêm kiến thức mới
          </Button>
        }
        className="p-4"
      >
        <DataTable<SocialKnowledgeItemDto>
          rowKey="id"
          columns={columns}
          dataSource={items}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 10, showSizeChanger: false }}
        />
      </SectionCard>

      <AdaptiveDrawer
        open={drawerOpen}
        intent="form"
        title={editing ? 'Chỉnh sửa kiến thức AI' : 'Thêm kiến thức kỹ thuật mi'}
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button type="primary" loading={saving} onClick={() => void handleSave()}>
            Lưu tri thức
          </Button>
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item name="title" label="Tiêu đề vấn đề" rules={[{ required: true, message: 'Nhập tiêu đề' }]}>
            <Input placeholder="VD: Xử lý độ bền keo nối mi theo độ ẩm phòng" />
          </Form.Item>
          <Form.Item name="category" label="Nhóm chủ đề" rules={[{ required: true }]}>
            <Select
              options={Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Form.Item>
          <Form.Item name="keywords" label="Từ khóa kích hoạt (cách nhau dấu phẩy)">
            <Input placeholder="keo nối mi, nhanh rụng, cay mắt, độ ẩm" />
          </Form.Item>
          <Form.Item
            name="expertAnswer"
            label="Nội dung giải đáp chuẩn Chuyên Viên (AI trích dẫn)"
            rules={[{ required: true, message: 'Nhập nội dung giải đáp' }]}
          >
            <Input.TextArea rows={5} placeholder="Chia sẻ mẹo xử lý chuyên sâu, tuyệt đối không dùng từ 'thợ'..." />
          </Form.Item>
          <Form.Item name="softCtaHint" label="Gợi ý mở lời kéo Inbox nhẹ nhàng">
            <Input.TextArea rows={2} placeholder="VD: Nếu cần checklist thông số độ ẩm, nhắn mình gửi PDF nhé." />
          </Form.Item>
          <Form.Item name="isActive" label="Đang kích hoạt cho AI" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </AdaptiveDrawer>
    </div>
  );
}
