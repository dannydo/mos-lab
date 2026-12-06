'use client';

import { Suspense } from 'react';
import { StatePanel } from '../../../components/ui';
import { BkReviewWorkspace } from './components/BkReviewWorkspace';

export default function TelesaleReviewPage() {
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Đang khởi tạo trang Booking Review..." />}>
      <BkReviewWorkspace embedded={false} />
    </Suspense>
  );
}
