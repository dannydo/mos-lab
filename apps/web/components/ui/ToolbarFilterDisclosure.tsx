'use client';

import React, { useState } from 'react';
import { Badge, Button, Tooltip } from 'antd';
import { Filter } from 'lucide-react';
import { useResponsiveTier } from '../../hooks/useResponsiveTier';
import { AdaptiveDrawer } from './AdaptiveOverlay';

export interface ToolbarFilterDisclosureProps {
  children: React.ReactNode;
  title?: string;
  triggerLabel?: string;
  /** Number of non-default filters currently applied while the controls are hidden on mobile. */
  activeCount?: number;
  onClearFilters?: () => void;
}

/**
 * Keeps dense report filters visible on desktop, but moves them behind one
 * predictable filter action on phones so the primary period control stays in
 * view. The same disclosure can be used by every reporting toolbar.
 */
export function ToolbarFilterDisclosure({
  children,
  title = 'Bộ lọc báo cáo',
  triggerLabel = 'Mở bộ lọc',
  activeCount = 0,
  onClearFilters,
}: ToolbarFilterDisclosureProps) {
  const tier = useResponsiveTier();
  const [open, setOpen] = useState(false);
  const hasActiveFilters = activeCount > 0;

  const clearButton =
    hasActiveFilters && onClearFilters ? (
      <Button onClick={onClearFilters} className="tabular-nums">
        Xóa bộ lọc ({activeCount})
      </Button>
    ) : null;

  if (tier !== 'mobile')
    return (
      <>
        {children}
        {clearButton}
      </>
    );

  return (
    <>
      <Tooltip title={hasActiveFilters ? `${activeCount} bộ lọc đang áp dụng` : 'Bộ lọc'}>
        <Badge count={activeCount} size="small" offset={[-2, 4]} showZero={false}>
          <Button
            aria-expanded={open}
            aria-haspopup="dialog"
            data-ui="toolbar-filter-disclosure-trigger"
            aria-label={hasActiveFilters ? `${triggerLabel}, ${activeCount} bộ lọc đang áp dụng` : triggerLabel}
            icon={
              <span aria-hidden className="toolbar-filter-disclosure-icon">
                <Filter />
              </span>
            }
            onClick={() => setOpen(true)}
            className={`toolbar-filter-disclosure-trigger${hasActiveFilters ? ' is-active' : ''}`}
          />
        </Badge>
      </Tooltip>

      <AdaptiveDrawer
        intent="form"
        title={title}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {clearButton}
            <Button type="primary" onClick={() => setOpen(false)}>
              Xong
            </Button>
          </div>
        }
        destroyOnHidden
        className="toolbar-filter-disclosure-drawer"
      >
        <div className="toolbar-filter-disclosure-content">{children}</div>
      </AdaptiveDrawer>
    </>
  );
}

export default React.memo(ToolbarFilterDisclosure);
