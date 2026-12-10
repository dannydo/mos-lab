'use client';

import React, { useEffect, useState } from 'react';
import { Form, Input, message } from 'antd';
import type { SocialQuestionDto } from '@mos-lab/shared';
import { AdaptiveModal } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

interface PromoteLeadModalProps {
  question: SocialQuestionDto | null;
  open: boolean;
  onClose: () => void;
  onPromoted: (updated: SocialQuestionDto) => void;
}

export function PromoteLeadModal({ question, open, onClose, onPromoted }: PromoteLeadModalProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !question) return;
    form.setFieldsValue({
      name: question.authorName || question.authorHandle || `Học viên từ ${question.platform}`,
      phone: '',
      course: question.marketSegment === 'OVERSEAS_VIET' ? 'Khóa Nối Mi Thực Chiến Việt Kiều' : '',
      goal: question.aiSummary || question.content.slice(0, 220),
      flightDate: '',
      note: `Nguồn câu hỏi ${question.platform}: ${question.postUrl}`,
    });
  }, [open, question, form]);

  const handleSubmit = async () => {
    if (!question) return;
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const updated = await apiClient.academySocial.promoteToLead(question.id, {
        name: values.name,
        phone: values.phone || null,
        course: values.course || null,
        goal: values.goal || null,
        flightDate: values.flightDate || null,
        note: values.note || null,
      });
      message.success('Đã chuyển câu hỏi thành Academy Lead và gắn liên kết đo doanh thu!');
      onPromoted(updated);
      onClose();
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Không thể chuyển đổi sang Academy Lead.';
      message.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdaptiveModal
      open={open}
      intent="form"
      title="Chuyển thành Academy Lead"
      okText="Xác nhận tạo Lead"
      cancelText="Đóng"
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical" className="pt-2">
        <Form.Item
          name="name"
          label="Tên học viên tiềm năng"
          rules={[{ required: true, message: 'Vui lòng nhập tên học viên' }]}
        >
          <Input placeholder="Ví dụ: Ngọc Thảo (Facebook Group)" />
        </Form.Item>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Form.Item name="phone" label="Số điện thoại / Zalo (nếu đã xin được)">
            <Input placeholder="09xx xxx xxx" />
          </Form.Item>
          <Form.Item name="flightDate" label="Ngày dự kiến bay (Việt kiều, YYYY-MM-DD)">
            <Input placeholder="2027-02-15" />
          </Form.Item>
        </div>
        <Form.Item name="course" label="Khóa học quan tâm">
          <Input placeholder="VD: Khóa Master Nối Mi Chuyên Nghiệp" />
        </Form.Item>
        <Form.Item name="goal" label="Mục tiêu / Nhu cầu chính">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú nguồn gốc câu hỏi">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </AdaptiveModal>
  );
}
