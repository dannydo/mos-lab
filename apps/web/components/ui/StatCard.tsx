'use client';

import React from 'react';
import { Card, theme } from 'antd';

const toneColors = {
  neutral: 'var(--mos-text-muted)',
  success: 'var(--mos-success-text)',
  warning: 'var(--mos-warning-text)',
  error: 'var(--mos-error-text)',
};

export interface StatCardProps {
  title: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  iconBgColor?: string;
  subValue?: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  trendText?: string;
  trendTone?: keyof typeof toneColors;
  loading?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function StatCard({
  title,
  value,
  icon,
  iconBgColor,
  subValue,
  trendText,
  trendTone = 'neutral',
  loading = false,
  className = '',
  style,
}: StatCardProps) {
  const { token } = theme.useToken();

  return (
    <Card
      loading={loading}
      variant="outlined"
      style={{
        background: token.colorBgContainer,
        borderColor: token.colorBorderSecondary,
        ...style,
      }}
      styles={{ body: { padding: 'var(--mos-surface-padding)' } }}
      className={`responsive-stat-card rounded-xl transition-all duration-200 hover:shadow-md ${className}`}
    >
      <div className="flex justify-between items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="mb-1 wrap-anywhere text-xs font-medium" style={{ color: 'var(--mos-text-muted)' }}>
            {title}
          </div>
          <div
            className="responsive-stat-value text-xl font-bold tabular-nums tracking-tight"
            style={{ color: token.colorText }}
          >
            {value}
          </div>
          {(subValue != null || trendText) && (
            <div
              className="mt-1 flex flex-wrap items-center gap-1.5 text-xs"
              style={{ color: 'var(--mos-text-muted)' }}
            >
              {subValue != null && <span className="tabular-nums">{subValue}</span>}
              {trendText && (
                <span className="font-medium tabular-nums" style={{ color: toneColors[trendTone] }}>
                  {trendText}
                </span>
              )}
            </div>
          )}
        </div>

        {icon && (
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-lg shadow-inner"
            style={{
              background: iconBgColor || 'var(--mos-accent-soft)',
              color: 'var(--mos-accent-text)',
            }}
          >
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}

export default React.memo(StatCard);
