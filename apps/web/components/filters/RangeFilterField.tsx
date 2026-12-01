import React from 'react';
import { Row, Col, Form, InputNumber } from 'antd';

interface RangeFilterFieldProps {
  minLabel: React.ReactNode;
  maxLabel: React.ReactNode;
  minPlaceholder?: string;
  maxPlaceholder?: string;
  minValue: number | undefined;
  maxValue: number | undefined;
  onChangeMin: (val: number | undefined) => void;
  onChangeMax: (val: number | undefined) => void;
  min?: number;
  max?: number;
  formatter?: (val: SafeAny) => string;
  parser?: (val: SafeAny) => SafeAny;
  disabled?: boolean;
  themeMode?: string;
}

export const RangeFilterField: React.FC<RangeFilterFieldProps> = ({
  minLabel,
  maxLabel,
  minPlaceholder,
  maxPlaceholder,
  minValue,
  maxValue,
  onChangeMin,
  onChangeMax,
  min = 0,
  max,
  formatter,
  parser,
  disabled = false,
}) => {
  return (
    <Row gutter={10}>
      <Col span={12}>
        <Form.Item
          label={<span className="text-xs font-medium text-slate-600 dark:text-slate-300">{minLabel}</span>}
          className="mb-0"
        >
          <InputNumber
            aria-label={typeof minLabel === 'string' ? minLabel : 'Giá trị tối thiểu'}
            className="w-full rounded-lg tabular-nums"
            controls={false}
            min={min}
            max={max}
            placeholder={minPlaceholder}
            value={minValue}
            disabled={disabled}
            onChange={(val) => onChangeMin(val ?? undefined)}
            formatter={formatter}
            parser={parser}
          />
        </Form.Item>
      </Col>
      <Col span={12}>
        <Form.Item
          label={<span className="text-xs font-medium text-slate-600 dark:text-slate-300">{maxLabel}</span>}
          className="mb-0"
        >
          <InputNumber
            aria-label={typeof maxLabel === 'string' ? maxLabel : 'Giá trị tối đa'}
            className="w-full rounded-lg tabular-nums"
            controls={false}
            min={min}
            max={max}
            placeholder={maxPlaceholder}
            value={maxValue}
            disabled={disabled}
            onChange={(val) => onChangeMax(val ?? undefined)}
            formatter={formatter}
            parser={parser}
          />
        </Form.Item>
      </Col>
    </Row>
  );
};
export default RangeFilterField;
