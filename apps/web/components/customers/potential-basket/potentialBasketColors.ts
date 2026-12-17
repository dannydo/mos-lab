import type { PotentialBasketColor } from '@mos-lab/shared';
import type { StatusType } from '~/components/ui/StatusTag';

export interface PotentialBasketColorMeta {
  key: PotentialBasketColor;
  label: string;
  dotClass: string;
  pillActiveClass: string;
  tagColor: StatusType;
}

export const POTENTIAL_BASKET_COLOR_OPTIONS: readonly PotentialBasketColorMeta[] = [
  {
    key: 'amber',
    label: 'Vàng VIP',
    dotClass: 'bg-amber-500',
    pillActiveClass:
      'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-300',
    tagColor: 'gold',
  },
  {
    key: 'emerald',
    label: 'Xanh lá',
    dotClass: 'bg-emerald-500',
    pillActiveClass:
      'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300',
    tagColor: 'success',
  },
  {
    key: 'sky',
    label: 'Xanh dương',
    dotClass: 'bg-sky-500',
    pillActiveClass:
      'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-300',
    tagColor: 'processing',
  },
  {
    key: 'rose',
    label: 'Hồng',
    dotClass: 'bg-rose-500',
    pillActiveClass:
      'border-rose-500 bg-rose-50 text-rose-800 dark:border-rose-400 dark:bg-rose-500/20 dark:text-rose-300',
    tagColor: 'error',
  },
  {
    key: 'purple',
    label: 'Tím',
    dotClass: 'bg-purple-500',
    pillActiveClass:
      'border-purple-500 bg-purple-50 text-purple-800 dark:border-purple-400 dark:bg-purple-500/20 dark:text-purple-300',
    tagColor: 'purple',
  },
  {
    key: 'cyan',
    label: 'Ngọc lam',
    dotClass: 'bg-cyan-500',
    pillActiveClass:
      'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-cyan-300',
    tagColor: 'cyan',
  },
  {
    key: 'orange',
    label: 'Cam',
    dotClass: 'bg-orange-500',
    pillActiveClass:
      'border-orange-500 bg-orange-50 text-orange-800 dark:border-orange-400 dark:bg-orange-500/20 dark:text-orange-300',
    tagColor: 'orange',
  },
  {
    key: 'indigo',
    label: 'Chàm',
    dotClass: 'bg-indigo-500',
    pillActiveClass:
      'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-300',
    tagColor: 'processing',
  },
] as const;

export function getPotentialBasketColorMeta(color?: string | null): PotentialBasketColorMeta {
  const normalized = String(color || '')
    .trim()
    .toLowerCase();
  return POTENTIAL_BASKET_COLOR_OPTIONS.find((item) => item.key === normalized) || POTENTIAL_BASKET_COLOR_OPTIONS[0];
}
