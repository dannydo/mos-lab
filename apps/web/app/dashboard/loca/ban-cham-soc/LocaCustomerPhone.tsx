import { ExternalLink } from 'lucide-react';
import { AppIcon } from '~/components/ui';
import styles from './care.module.css';

export function LocaCustomerPhone({ phone }: { phone?: string | null }) {
  const number = phone?.replace(/[\s.()-]/g, '');
  if (!number || !/^\+?\d{7,15}$/.test(number)) return <span className={styles.muted}>Thiếu SĐT</span>;
  return (
    <a
      className={styles.wingsPhone}
      href={'https://wingslashes.com/admin/online-consultant/user/customer?phone=' + encodeURIComponent(number)}
      target="_blank"
      rel="noopener noreferrer"
      title={'Mở hồ sơ Wings · ' + number}
    >
      {number} <AppIcon icon={ExternalLink} size={13} /> Wings
    </a>
  );
}
