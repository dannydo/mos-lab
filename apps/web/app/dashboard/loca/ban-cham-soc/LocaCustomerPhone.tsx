'use client';

import { useRef, useState } from 'react';
import { message } from 'antd';
import { Copy } from 'lucide-react';
import { AppIcon } from '~/components/ui';
import styles from './care.module.css';

export function LocaCustomerPhone({ phone, compact = false }: { phone?: string | null; compact?: boolean }) {
  const [manual, setManual] = useState(false);
  const label = useRef<HTMLSpanElement>(null);
  const number = phone?.replace(/[\s.()-]/g, '');
  if (!number || !/^\+?\d{7,15}$/.test(number)) return <span className={styles.muted}>Thiếu SĐT</span>;
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setManual(false);
      message.success('Đã sao chép SĐT.');
    } catch {
      setManual(true);
      requestAnimationFrame(() => {
        if (label.current) window.getSelection()?.selectAllChildren(label.current);
      });
      message.warning('Hãy sao chép số điện thoại đã chọn.');
    }
  }
  return (
    <button
      type="button"
      className={styles.copyPhone}
      onClick={() => copy(number)}
      onBlur={() => setManual(false)}
      aria-label={'Sao chép SĐT đuôi ' + number.slice(-6)}
      title="Sao chép SĐT"
    >
      <span ref={label}>{manual ? number : '•••• ' + number.slice(-6)}</span>
      <AppIcon icon={Copy} size={14} />
      {!compact && 'Sao chép SĐT'}
    </button>
  );
}
