import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CsTipCustomerCell } from './CsTipCustomerCell';

const makeCallMock = vi.fn();

vi.mock('../../../../context/OmiCallContext', () => ({
  useOmiCall: () => ({
    makeCall: makeCallMock,
    canAccessOmiCall: true,
    isAdmin: false,
    adminOmiCallEnabled: false,
  }),
}));

describe('CsTipCustomerCell phone access [MOS-BUG-284]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('allows manager role to view full phone, copy button, and OmiCall dial action', () => {
    localStorage.setItem('mos_user', JSON.stringify({ id: 47, role: 'manager' }));
    render(<CsTipCustomerCell customerName="Khách A" customerPhone="0901234567" />);

    const dialButton = screen.getByRole('button', { name: /gọi số 0901234567/i });
    expect(dialButton).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sao chép/i })).toBeInTheDocument();

    fireEvent.click(dialButton);
    expect(makeCallMock).toHaveBeenCalledWith('0901234567', 'Khách A');
  });

  it('masks customer phone and hides copy & OmiCall dial actions for cv role', () => {
    localStorage.setItem('mos_user', JSON.stringify({ id: 99, role: 'cv' }));
    render(<CsTipCustomerCell customerName="Khách B" customerPhone="0901234567" />);

    expect(screen.getByText('**** 234567')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /gọi số/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sao chép/i })).not.toBeInTheDocument();
  });
});
