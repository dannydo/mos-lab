'use client';

import React from 'react';
import { Button, Space, Tooltip, Typography } from 'antd';
import { Download, Maximize2, MessageSquare, Minimize2, Monitor, MoveHorizontal, ZoomIn, ZoomOut } from 'lucide-react';
import { StatusTag } from '../StatusTag';

const { Text } = Typography;

export interface MermaidToolbarProps {
  title: string;
  zoom: number;
  isFullscreen: boolean;
  totalCommentsCount: number;
  onOpenComments: () => void;
  onFitToScreen: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onOpen4KWindow: () => void;
  onToggleFullscreen: () => void;
  onDownloadSvg: () => void;
}

export const MermaidToolbar: React.FC<MermaidToolbarProps> = ({
  title,
  zoom,
  isFullscreen,
  totalCommentsCount,
  onOpenComments,
  onFitToScreen,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onOpen4KWindow,
  onToggleFullscreen,
  onDownloadSvg,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 max-h-[50dvh] overflow-y-auto p-2 sm:p-3 border-b border-[var(--mos-surface-border)] bg-[var(--mos-surface)] z-20 shrink-0 [&_button]:min-h-11">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Text className="font-extrabold text-sm text-[var(--mos-text)] [overflow-wrap:anywhere]">📊 {title}</Text>
        <StatusTag
          status="cyan"
          bordered={false}
          className="font-semibold text-xs"
          label={<span className="tabular-nums">{Math.round(zoom * 100)}%</span>}
        />
        <Button
          size="small"
          type="primary"
          icon={<MessageSquare size={13} />}
          onClick={onOpenComments}
          className="font-medium text-xs inline-flex items-center"
        >
          Ghi chú (<span className="tabular-nums">{totalCommentsCount}</span>)
        </Button>
      </div>

      <Space wrap size="small" className="min-w-0 mermaid-viewer-toolbar-actions">
        <Tooltip title="Fit to Screen (Tự động co vừa 100% màn 4K)">
          <Button
            size="small"
            type="primary"
            icon={<Minimize2 size={13} />}
            onClick={onFitToScreen}
            className="font-medium text-xs inline-flex items-center"
          >
            Vừa khung
          </Button>
        </Tooltip>

        <Tooltip title="Phóng to (Zoom In)">
          <Button size="small" icon={<ZoomIn size={13} />} onClick={onZoomIn} aria-label="Phóng to" />
        </Tooltip>
        <Tooltip title="Thu nhỏ (Zoom Out)">
          <Button size="small" icon={<ZoomOut size={13} />} onClick={onZoomOut} aria-label="Thu nhỏ" />
        </Tooltip>
        <Tooltip title="Về chuẩn 100%">
          <Button
            size="small"
            icon={<MoveHorizontal size={13} />}
            onClick={onResetZoom}
            className="inline-flex items-center"
          >
            Reset
          </Button>
        </Tooltip>

        <div className="h-4 w-px bg-[var(--mos-surface-border)] mx-1" />

        <Tooltip title="Mở Cửa Sổ Độc Lập Kéo Sang Màn 4K Thứ 2">
          <Button
            size="small"
            type="primary"
            icon={<Monitor size={13} />}
            onClick={onOpen4KWindow}
            className="font-medium text-xs inline-flex items-center"
          >
            Cửa sổ riêng
          </Button>
        </Tooltip>

        <Tooltip title={isFullscreen ? 'Thoát Toàn Màn Hình' : 'Toàn Màn Hình 4K'}>
          <Button
            size="small"
            icon={isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Thoát Toàn Màn Hình' : 'Toàn Màn Hình 4K'}
          />
        </Tooltip>

        <Tooltip title="Tải File SVG Sắc Nét">
          <Button size="small" icon={<Download size={13} />} onClick={onDownloadSvg} aria-label="Tải File SVG" />
        </Tooltip>
      </Space>
    </div>
  );
};
