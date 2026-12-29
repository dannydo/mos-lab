'use client';

import { useEffect, useState } from 'react';
import { Skeleton } from 'antd';
import { isAdminOrSuperAdminRole, type Staff } from '@mos-lab/shared';
import { readStoredCurrentUser } from '../hooks/use-loca-data/locaStorageHelpers';
import { LocaAccessDeniedCard } from '../loca-page-modules/LocaAccessDeniedCard';
import { LocaCareWorkspace } from './LocaCareWorkspace';

export default function LocaCarePage() {
  const [user, setUser] = useState<Staff | null | undefined>(undefined);

  useEffect(() => {
    setUser(readStoredCurrentUser());
  }, []);

  if (user === undefined) return <Skeleton active />;
  if (!user || !isAdminOrSuperAdminRole(user.role)) return <LocaAccessDeniedCard />;
  return <LocaCareWorkspace staffId={user.id} />;
}
