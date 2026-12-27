'use client';

import React, { useEffect, useState } from 'react';
import { Alert, Button, Image, Input, InputNumber, Rate } from 'antd';
import type { ShampooCare, ShampooSession, ShampooStep, ShampooUpdate } from '@mos-lab/shared';
import { formatStepDuration } from '../../../pilot-dark-lashes/components/PilotStepTimer';

async function compressPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.65, 0.45]) {
      const photo = canvas.toDataURL('image/jpeg', quality);
      if (photo.length <= 400000) return photo;
    }
    throw new Error();
  } finally {
    bitmap.close();
  }
}

function StepTime({ step }: { step: ShampooStep }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!step.startedAt || step.finishedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step.startedAt, step.finishedAt]);
  if (!step.startedAt) return <span>Chờ</span>;
  const end = step.finishedAt ? Date.parse(step.finishedAt) : now;
  return (
    <span className="tabular-nums">
      {formatStepDuration(Math.max(0, Math.floor((end - Date.parse(step.startedAt)) / 1000)))}
    </span>
  );
}

const costs = [
  ['revenue', 'Doanh thu'],
  ['materialCost', 'Chi phí vật tư'],
  ['technicianCost', 'Chi phí CV'],
] as const;

export function ShampooCareForm({
  session,
  busy,
  onUpdate,
}: {
  session: ShampooSession;
  busy: boolean;
  onUpdate: (action: ShampooUpdate['action'], care: ShampooCare) => void;
}) {
  const {
    scalp,
    hair,
    beforePhoto,
    afterPhoto,
    materials,
    revenue,
    materialCost,
    technicianCost,
    rating,
    feedback,
    followUp,
  } = session;
  const [care, setCare] = useState<ShampooCare>({
    scalp,
    hair,
    beforePhoto,
    afterPhoto,
    materials,
    revenue,
    materialCost,
    technicianCost,
    rating,
    feedback,
    followUp,
  });
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const locked = session.status === 'COMPLETED' || session.status === 'CANCELLED';
  const disabled = busy || processing;
  const current = session.steps.findIndex((step) => !step.finishedAt);
  const assessed = Boolean(care.scalp.trim() && care.hair.trim());

  const attach = async (key: 'beforePhoto' | 'afterPhoto', file: File) => {
    setProcessing(true);
    setError('');
    try {
      const photo = await compressPhoto(file);
      setCare((previous) => ({ ...previous, [key]: photo }));
    } catch {
      setError('Không đọc được ảnh. Hãy chọn ảnh JPEG, PNG hoặc WebP nhỏ hơn.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <section className="grid grid-cols-1 gap-3">
        <h3 className="font-semibold">Đánh giá trước dịch vụ</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              ['scalp', 'Da đầu'],
              ['hair', 'Tóc'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <Input.TextArea
                rows={2}
                aria-label={label}
                disabled={locked || disabled}
                maxLength={2000}
                value={care[key]}
                onChange={(event) => setCare({ ...care, [key]: event.target.value })}
              />
            </label>
          ))}
          {(
            [
              ['beforePhoto', 'Ảnh trước'],
              ['afterPhoto', 'Ảnh sau'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="grid min-w-0 content-start gap-1">
              <span>{label}</span>
              {care[key] && <Image width={112} alt={label} src={care[key]} />}
              {!locked && (
                <input
                  type="file"
                  aria-label={label}
                  className="w-full text-xs"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={disabled}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void attach(key, file);
                    event.target.value = '';
                  }}
                />
              )}
              {!care[key] && locked && <span>Chưa có ảnh</span>}
            </div>
          ))}
        </div>
        {error && <Alert type="error" message={error} />}
      </section>
      <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <h3 className="mb-2 font-semibold">Quy trình SOP · {session.minutes} phút</h3>
        <ol className="grid gap-1.5">
          {session.steps.map((step, index) => (
            <li
              key={step.name}
              className={
                index === current && !locked
                  ? 'flex justify-between font-semibold text-teal-700 dark:text-teal-300'
                  : 'flex justify-between'
              }
            >
              <span>
                {index + 1}. {step.name}
              </span>
              <StepTime step={step} />
            </li>
          ))}
        </ol>
        {!locked && current >= 0 && (
          <Button
            type="primary"
            block
            className="mt-3"
            disabled={!assessed || disabled}
            onClick={() => onUpdate('NEXT', care)}
          >
            {session.status === 'CHECKED_IN'
              ? 'Bắt đầu SOP'
              : current === session.steps.length - 1
                ? 'Kết thúc SOP'
                : 'Chuyển công đoạn'}
          </Button>
        )}
      </section>
      <label>
        Vật tư và lượng sử dụng
        <Input.TextArea
          aria-label="Vật tư và lượng sử dụng"
          disabled={locked || disabled}
          maxLength={2000}
          value={care.materials}
          onChange={(e) => setCare({ ...care, materials: e.target.value })}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {costs.map(([key, label]) => (
          <label key={key}>
            {label} (đ)
            <InputNumber
              aria-label={label}
              className="!w-full tabular-nums"
              min={0}
              max={2147483647}
              precision={0}
              value={care[key]}
              disabled={locked || disabled}
              onChange={(value) => setCare({ ...care, [key]: value ?? 0 })}
            />
          </label>
        ))}
      </div>
      {session.status !== 'CANCELLED' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            Mức hài lòng
            <Rate
              disabled={disabled}
              value={care.rating ?? 0}
              onChange={(value) => setCare({ ...care, rating: value || null })}
            />
          </div>
          <label>
            Phản hồi của khách
            <Input.TextArea
              disabled={disabled}
              maxLength={2000}
              value={care.feedback}
              onChange={(e) => setCare({ ...care, feedback: e.target.value })}
            />
          </label>
          <label>
            Chăm sóc sau dịch vụ
            <Input.TextArea
              disabled={disabled}
              maxLength={2000}
              value={care.followUp}
              onChange={(e) => setCare({ ...care, followUp: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button disabled={disabled} onClick={() => onUpdate('SAVE', care)}>
              Lưu chăm sóc
            </Button>
            {!locked && current === -1 && (
              <Button type="primary" disabled={disabled || !assessed} onClick={() => onUpdate('COMPLETE', care)}>
                Hoàn tất ca
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
