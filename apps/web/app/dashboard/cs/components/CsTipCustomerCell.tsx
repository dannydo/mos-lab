'use client';

import React from 'react';
import { Tooltip } from 'antd';
import { Phone } from 'lucide-react';
import { maskPhoneNumber, shouldMaskCustomerPhone } from '@mos-lab/shared';
import { AppIcon, CopyPhoneButton } from '~/components/ui';
import { useOmiCall } from '../../../../context/OmiCallContext';

interface CsTipCustomerCellProps {
  customerName: string;
  customerPhone?: string | null;
}

/**
 * Renders customer name and phone cell in CS Tip table with role-aware masking,
 * copy action, and 1-click OmiCall dialing when unmasked access is permitted.
 */
export function CsTipCustomerCell({ customerName, customerPhone }: CsTipCustomerCellProps) {
  const { makeCall, canAccessOmiCall, isAdmin, adminOmiCallEnabled } = useOmiCall();
  const canMakeCall = canAccessOmiCall && (!isAdmin || adminOmiCallEnabled);

  const isMaskedRole = React.useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      const stored = localStorage.getItem('mos_user');
      return stored ? shouldMaskCustomerPhone(JSON.parse(stored)?.role) : false;
    } catch {
      return false;
    }
  }, []);

  const displayPhone = customerPhone ? (isMaskedRole ? maskPhoneNumber(customerPhone) : customerPhone) : '';
  const canDial = Boolean(canMakeCall && !isMaskedRole && displayPhone && !displayPhone.includes('*'));

  return (
    <div>
      <div className="font-semibold text-slate-900 dark:text-white text-sm">{customerName}</div>
      {displayPhone && (
        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-1 mt-0.5">
          {canDial ? (
            <Tooltip title="Gọi khách hàng (OmiCall / ĐT ngoài)">
              <button
                type="button"
                aria-label={`Gọi số ${displayPhone}`}
                className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline cursor-pointer font-medium bg-transparent border-0 p-0"
                onClick={(e) => {
                  e.stopPropagation();
                  void makeCall(customerPhone!, customerName);
                }}
              >
                <AppIcon icon={Phone} size={11} />
                <span>{displayPhone}</span>
              </button>
            </Tooltip>
          ) : (
            <span>{displayPhone}</span>
          )}
          {!isMaskedRole && <CopyPhoneButton phone={customerPhone} size="xs" />}
        </div>
      )}
    </div>
  );
}
