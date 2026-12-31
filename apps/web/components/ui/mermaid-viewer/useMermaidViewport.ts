'use client';

import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PanPosition } from './mermaidViewerTypes';

export interface UseMermaidViewportOptions {
  diagramId: string;
}

export interface UseMermaidViewportResult {
  containerRef: React.RefObject<HTMLDivElement | null>;
  svgWrapperRef: React.RefObject<HTMLDivElement | null>;
  zoom: number;
  pan: PanPosition;
  isDragging: boolean;
  isFullscreen: boolean;
  handleZoomIn: () => void;
  handleZoomOut: () => void;
  handleResetZoom: () => void;
  handleFitToScreen: () => void;
  handlePointerDown: (e: React.PointerEvent) => void;
  handlePointerMove: (e: React.PointerEvent) => void;
  handlePointerUp: () => void;
  handlePanKey: (e: React.KeyboardEvent) => void;
  toggleFullscreen: () => void;
  openIn4KWindow: () => void;
}

export function useMermaidViewport({ diagramId }: UseMermaidViewportOptions): UseMermaidViewportResult {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgWrapperRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<PanPosition>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<PanPosition>({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current && !!containerRef.current);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleZoomIn = useCallback(() => setZoom((prev) => Math.min(prev + 0.2, 3)), []);
  const handleZoomOut = useCallback(() => setZoom((prev) => Math.max(prev - 0.2, 0.02)), []);
  const handleResetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleFitToScreen = useCallback(() => {
    if (!containerRef.current || !svgWrapperRef.current) return;
    const svgEl = svgWrapperRef.current.querySelector('svg');
    if (!svgEl) return;

    const canvas = svgWrapperRef.current.parentElement;
    if (!canvas) return;
    const containerWidth = canvas.clientWidth - 32;
    const containerHeight = canvas.clientHeight - 40;

    let svgWidth = 1000;
    let svgHeight = 1200;

    const viewBox = svgEl.getAttribute('viewBox');
    if (viewBox) {
      const parts = viewBox.split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        svgWidth = parts[2];
        svgHeight = parts[3];
      }
    }

    const scaleX = containerWidth / svgWidth;
    const scaleY = containerHeight / svgHeight;
    const fitScale = Math.min(scaleX, scaleY);

    setZoom(Math.min(3, Math.max(fitScale, 0.02)));
    setPan({ x: 0, y: 0 });
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest && target.closest('.node')) {
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    },
    [pan.x, pan.y]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging || !e.isPrimary) return;
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    },
    [dragStart.x, dragStart.y, isDragging]
  );

  const handlePointerUp = useCallback(() => setIsDragging(false), []);

  const handlePanKey = useCallback((event: React.KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const x = event.key === 'ArrowLeft' ? 48 : event.key === 'ArrowRight' ? -48 : 0;
    const y = event.key === 'ArrowUp' ? 48 : event.key === 'ArrowDown' ? -48 : 0;
    if (!x && !y) return;
    event.preventDefault();
    setPan((previous) => ({ x: previous.x + x, y: previous.y + y }));
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const zoomWithWheel = (event: WheelEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-diagram-canvas]')) return;
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      setZoom((previous) => Math.max(0.02, Math.min(3, previous - Math.sign(event.deltaY) * 0.1)));
    };
    container.addEventListener('wheel', zoomWithWheel, { passive: false });
    return () => container.removeEventListener('wheel', zoomWithWheel);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!containerRef.current.requestFullscreen || !document.fullscreenEnabled) {
      window.open(`/dashboard/diagrams?standalone=true&id=${encodeURIComponent(diagramId)}`, '_blank', 'noopener');
      return;
    }
    if (!document.fullscreenElement) {
      containerRef.current
        .requestFullscreen()
        .then(() => {
          setIsFullscreen(true);
          setTimeout(handleFitToScreen, 150);
        })
        .catch(console.error);
    } else {
      document
        .exitFullscreen()
        .then(() => {
          setIsFullscreen(false);
          setTimeout(handleFitToScreen, 150);
        })
        .catch(console.error);
    }
  }, [diagramId, handleFitToScreen]);

  const openIn4KWindow = useCallback(() => {
    const standaloneUrl = `/dashboard/diagrams?standalone=true&id=${encodeURIComponent(diagramId)}`;
    window.open(standaloneUrl, '_blank', 'width=3840,height=2160,menubar=no,toolbar=no,location=no,status=no');
  }, [diagramId]);

  return {
    containerRef,
    svgWrapperRef,
    zoom,
    pan,
    isDragging,
    isFullscreen,
    handleZoomIn,
    handleZoomOut,
    handleResetZoom,
    handleFitToScreen,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePanKey,
    toggleFullscreen,
    openIn4KWindow,
  };
}
