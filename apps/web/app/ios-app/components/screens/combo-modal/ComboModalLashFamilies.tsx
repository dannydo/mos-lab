'use client';

import React from 'react';
import { Eye, Feather, Layers, Leaf, Sparkles, Zap, Crown } from 'lucide-react';
import type { WingsComboCategoryId } from '@mos-lab/shared';

export const LASH_FAMILIES: Array<{
  familyKey: string;
  name: string;
  renderIcon: (active: boolean) => React.ReactNode;
  defaultCategory: WingsComboCategoryId;
  categories: WingsComboCategoryId[];
}> = [
  {
    familyKey: 'Classic',
    name: 'Classic',
    renderIcon: (active) => <Eye className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-500' : 'text-neutral-500'}`} />,
    defaultCategory: 'Classic_1D',
    categories: ['Classic_1D', 'Classic_Volume'],
  },
  {
    familyKey: 'Volume',
    name: 'Volume',
    renderIcon: (active) => (
      <Layers className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-teal-500' : 'text-neutral-500'}`} />
    ),
    defaultCategory: 'Volume_2D',
    categories: ['Volume_2D', 'Volume_3D'],
  },
  {
    familyKey: 'Mink',
    name: 'Mink 𝓜',
    renderIcon: (active) => (
      <Sparkles className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-400' : 'text-neutral-500'}`} />
    ),
    defaultCategory: 'FlawlessMink',
    categories: ['FlawlessMink'],
  },
  {
    familyKey: 'IvyLight',
    name: 'IvyLight',
    renderIcon: (active) => (
      <Leaf className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-600' : 'text-neutral-500'}`} />
    ),
    defaultCategory: 'IvyLight_4L',
    categories: ['IvyLight_3L', 'IvyLight_4L', 'IvyLight_5L'],
  },
  {
    familyKey: 'HyperLight',
    name: 'HyperLight',
    renderIcon: (active) => (
      <Zap className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-500' : 'text-neutral-500'}`} />
    ),
    defaultCategory: 'HyperLight_4X',
    categories: ['HyperLight_2X', 'HyperLight_3X', 'HyperLight_4X', 'HyperLight_5X'],
  },
  {
    familyKey: 'UltraLight',
    name: 'UltraLight',
    renderIcon: (active) => (
      <Feather className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-500' : 'text-neutral-500'}`} />
    ),
    defaultCategory: 'UltraLight_4D',
    categories: ['UltraLight_3D', 'UltraLight_4D', 'UltraLight_5D'],
  },
  {
    familyKey: 'VVIP',
    name: 'VVIP',
    renderIcon: (active) => (
      <Crown className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-500' : 'text-neutral-500'}`} />
    ),
    defaultCategory: 'VVIP',
    categories: ['VVIP'],
  },
];

export function formatCompactVnd(amount: number): string {
  if (!amount || amount <= 0) return '0đ';
  if (amount >= 1_000_000) {
    const millions = amount / 1_000_000;
    const formatted = millions % 1 === 0 ? millions.toFixed(0) : millions.toFixed(2).replace(/\.?0+$/, '');
    return `${formatted}M`;
  }
  return `${Math.round(amount / 1_000)}K`;
}
