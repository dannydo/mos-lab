'use client';
import { Input, Alert, Button } from 'antd';
import { validMissionBrief, type MissionBrief } from '@mos-lab/shared';

export function MissionBriefEditor({
  brief,
  onChange,
}: {
  brief: MissionBrief;
  onChange: (next: MissionBrief) => void;
}) {
  const update = (fields: Partial<MissionBrief>) => onChange({ ...brief, ...fields });
  return (
    <div className="space-y-3 text-sm">
      {brief.warning && <Alert type="warning" message={brief.warning} />}
      <label className="block">
        Mục tiêu
        <Input.TextArea
          autoSize
          maxLength={180}
          value={brief.outcome}
          onChange={(e) => update({ outcome: e.target.value })}
        />
      </label>
      <label className="block">
        Người dùng và phạm vi dữ liệu
        <Input.TextArea
          autoSize
          maxLength={240}
          value={brief.audience}
          onChange={(e) => update({ audience: e.target.value })}
        />
      </label>
      <label className="block">
        Màn hình nghiệm thu
        <Input
          placeholder="/dashboard/…"
          maxLength={180}
          value={brief.path}
          onChange={(e) => update({ path: e.target.value.trim() })}
        />
      </label>
      {brief.questions.map((q, i) => (
        <label key={i} className="block">
          {q}
          <Input.TextArea
            autoSize
            maxLength={240}
            placeholder="Cần xác nhận trước khi giao"
            value={brief.answers[i]}
            onChange={(e) => update({ answers: brief.answers.map((a, n) => (i === n ? e.target.value : a)) })}
          />
        </label>
      ))}
      <div className="font-semibold">Tiêu chí nghiệm thu</div>
      {brief.criteria.map((c, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="tabular-nums">{i + 1}</span>
          <Input.TextArea
            aria-label={'Tiêu chí ' + (i + 1)}
            autoSize
            maxLength={240}
            value={c}
            onChange={(e) => update({ criteria: brief.criteria.map((v, n) => (n === i ? e.target.value : v)) })}
          />
          <Button
            aria-label={'Xóa tiêu chí ' + (i + 1)}
            disabled={brief.criteria.length === 1}
            type="text"
            onClick={() => update({ criteria: brief.criteria.filter((_, n) => i !== n) })}
          >
            ×
          </Button>
        </div>
      ))}
      <Button
        size="small"
        disabled={brief.criteria.length >= 12}
        onClick={() => update({ criteria: [...brief.criteria, ''] })}
      >
        Thêm tiêu chí
      </Button>
      {!validMissionBrief(brief) && (
        <div role="status">Điền đủ các mục, dùng đường dẫn nội bộ và tiêu chí riêng biệt.</div>
      )}
    </div>
  );
}
