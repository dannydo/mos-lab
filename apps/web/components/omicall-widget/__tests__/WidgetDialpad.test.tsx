import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import WidgetDialpad from '../components/WidgetDialpad';

vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    customers: {
      list: vi.fn().mockResolvedValue({ data: [] }),
    },
  },
}));

describe('WidgetDialpad', () => {
  const defaultProps = {
    isAdmin: false,
    isRegistered: false,
    isSharedPoolMode: true,
    isSimulated: false,
    availableHotlines: [],
    selectedHotline: 'ROTATE',
    setSelectedHotline: vi.fn(),
    lastCallError: null,
    clearLastCallError: vi.fn(),
    onDial: vi.fn(),
    borderColor: '#333',
    descColor: '#888',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enables dialing in SHARED_POOL mode even when SIP is not pre-registered', () => {
    render(<WidgetDialpad {...defaultProps} />);

    const input = screen.getByPlaceholderText('Nhập số ĐT gọi đi (VD: 0989...)');
    fireEvent.change(input, { target: { value: '+84 909.123.456' } });

    const dialButton = screen.getByRole('button', { name: /Gọi/i });
    expect(dialButton).not.toBeDisabled();

    fireEvent.click(dialButton);
    expect(defaultProps.onDial).toHaveBeenCalledWith({
      phone: '0909123456',
      customer: null,
      dialSource: 'DIALPAD',
    });
  });

  it('blocks 1900, international, and invalid short phone numbers with inline error', () => {
    render(<WidgetDialpad {...defaultProps} />);
    const input = screen.getByPlaceholderText('Nhập số ĐT gọi đi (VD: 0989...)');
    const dialButton = screen.getByRole('button', { name: /Gọi/i });

    for (const invalidPhone of ['19001234', '+14155550123', '0084909123456', '12345']) {
      fireEvent.change(input, { target: { value: invalidPhone } });
      expect(dialButton).toBeDisabled();
      fireEvent.click(dialButton);
      expect(defaultProps.onDial).not.toHaveBeenCalled();
    }

    expect(screen.getByText(/Số điện thoại không hợp lệ/)).toBeInTheDocument();
  });

  it('tags call as ALTERNATE_PHONE and passes attached customer when opened with presetCustomer', () => {
    const presetCustomer = {
      id: 43554,
      name: 'Chị Minh Anh',
      phone: '0901111222',
      avatar: null,
    };

    render(<WidgetDialpad {...defaultProps} presetCustomer={presetCustomer} presetRequestId={123456} />);

    expect(screen.getByText('Chị Minh Anh')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('Nhập số ĐT gọi đi (VD: 0989...)');
    fireEvent.change(input, { target: { value: '0987654321' } });

    const dialButton = screen.getByRole('button', { name: /Gọi/i });
    expect(dialButton).not.toBeDisabled();

    fireEvent.click(dialButton);
    expect(defaultProps.onDial).toHaveBeenCalledWith({
      phone: '0987654321',
      customer: presetCustomer,
      dialSource: 'ALTERNATE_PHONE',
    });
  });
});
