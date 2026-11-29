'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getLoadedKatex, isMathValid, loadKatex } from './loadKatex';

export { isMathValid };

export interface KatexMathProps {
  math: string;
  block?: boolean;
  className?: string;
}

/**
 * Component hiển thị công thức Toán học KaTeX chuẩn:
 * Hỗ trợ cả Inline Math ($...$) và Display/Block Math ($$...$$).
 */
export const KatexMath: React.FC<KatexMathProps> = ({ math, block = false, className = '' }) => {
  const [katexMod, setKatexMod] = useState(() => getLoadedKatex());

  const cleanMath = useMemo(() => {
    let text = String(math || '').trim();
    if (block) {
      if (text.startsWith('$$') && text.endsWith('$$') && text.length > 2) {
        text = text.slice(2, -2).trim();
      }
    } else {
      if (text.startsWith('$') && text.endsWith('$') && text.length > 1) {
        text = text.slice(1, -1).trim();
      }
    }
    return text;
  }, [math, block]);

  useEffect(() => {
    if (katexMod || !cleanMath) return;
    let active = true;
    void loadKatex().then((mod) => {
      if (active && mod) setKatexMod(() => mod);
    });
    return () => {
      active = false;
    };
  }, [cleanMath, katexMod]);

  const html = useMemo(() => {
    if (!cleanMath || !katexMod) return null;
    try {
      return katexMod.renderToString(cleanMath, {
        displayMode: block,
        throwOnError: false,
        strict: 'ignore',
        trust: true,
      });
    } catch {
      return null;
    }
  }, [cleanMath, block, katexMod]);

  if (!html) {
    return (
      <span className={`font-mono text-[0.875em] ${className}`}>{block ? `$$${cleanMath}$$` : `$${cleanMath}$`}</span>
    );
  }

  if (block) {
    return (
      <div
        className={`my-2 py-2 px-3 overflow-x-auto text-center rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10 select-text ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className={`inline-block align-baseline px-0.5 select-text mx-0.5 ${className}`}
      title={`LaTeX: ${cleanMath}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
