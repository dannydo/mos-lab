import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Screen07LashProgressBefore } from '../Screen07LashProgressBefore';
import { Screen07bLashProgressCleaned } from '../Screen07bLashProgressCleaned';
import { Screen09LashProgressAfter } from '../Screen09LashProgressAfter';
import { BookingItem } from '../../../state/mockData';

vi.mock('../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

vi.mock('../../../state/offlineSync', () => ({
  saveLocalProgressSnapshot: vi.fn(),
  getLocalProgressSnapshot: vi.fn(() => ({})),
  getLocalProgressSnapshotAsync: vi.fn(() => Promise.resolve({})),
}));

const baseBooking: BookingItem = {
  id: 880011,
  orderNumber: 'ORD-880011',
  customerName: 'Marina Tran-Vu',
  customerPhone: '0901.234.567',
  customerId: 431777,
  customerVisits: 12,
  customerNote: '',
  serviceDuration: 90,
  serviceName: 'UltraLight 5D 990',
  serviceType: 'Normal',
  servicePrice: 990000,
  timeSlot: '09:00 - 10:30',
  time12h: '09:00 am',
  branchName: 'Đề Thám',
  status: 'SERVICING',
  progress: {
    elapsedSeconds: 0,
    timerRunning: false,
  },
};

describe('Servicing 4:3 Viewfinder Camera Tap & Lightbox Zoom', () => {
  let inputClickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    inputClickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    inputClickSpy.mockRestore();
  });

  it('triggers hidden camera input when clicking empty 4:3 eye/viewfinder box on Screen07 Before', () => {
    render(<Screen07LashProgressBefore booking={baseBooking} onBack={vi.fn()} onSavePhoto={vi.fn()} />);

    fireEvent.click(screen.getByTestId('before-photo-viewfinder'));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(/Ảnh Before Mắt Mộc Marina Tran-Vu/i));
    expect(inputClickSpy).toHaveBeenCalledTimes(2);
  });

  it('triggers hidden camera input when clicking empty 4:3 viewfinder box on Screen07b Cleaned', () => {
    render(<Screen07bLashProgressCleaned booking={baseBooking} onBack={vi.fn()} onSavePhoto={vi.fn()} />);

    fireEvent.click(screen.getByTestId('cleaned-photo-viewfinder'));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(/Ảnh Vệ Sinh & Dán Gel Pad/i));
    expect(inputClickSpy).toHaveBeenCalledTimes(2);
  });

  it('triggers hidden camera input when clicking empty 4:3 viewfinder box on Screen09 After', () => {
    render(<Screen09LashProgressAfter booking={baseBooking} onBack={vi.fn()} onSavePhoto={vi.fn()} />);

    fireEvent.click(screen.getByTestId('after-photo-viewfinder'));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(/Ảnh Mi Hoàn Thiện Sau Nối/i));
    expect(inputClickSpy).toHaveBeenCalledTimes(2);
  });

  it('opens Lightbox Zoom when tapping captured preview on Before, Cleaned & After, while recapture CTA still opens camera', () => {
    const withPhotos: BookingItem = {
      ...baseBooking,
      progress: {
        beforePhotoUrl: 'data:image/jpeg;base64,beforeSample',
        cleanedPhotoUrl: 'data:image/jpeg;base64,cleanedSample',
        afterPhotoUrl: 'data:image/jpeg;base64,afterSample',
        elapsedSeconds: 1800,
        timerRunning: false,
      },
    };

    const { unmount: unmountBefore } = render(
      <Screen07LashProgressBefore booking={withPhotos} onBack={vi.fn()} onSavePhoto={vi.fn()} />
    );
    fireEvent.click(screen.getByTestId('before-photo-viewfinder'));
    expect(inputClickSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: /Ảnh 1: Mắt Mộc Ban Đầu \(Before\)/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đóng Ảnh Phóng To/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Chụp lại Camera/i }));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);
    unmountBefore();

    inputClickSpy.mockClear();
    const { unmount: unmountCleaned } = render(
      <Screen07bLashProgressCleaned booking={withPhotos} onBack={vi.fn()} onSavePhoto={vi.fn()} />
    );
    fireEvent.click(screen.getByTestId('cleaned-photo-viewfinder'));
    expect(inputClickSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: /Ảnh 2: Vệ Sinh Mi & Dán Gel Pad/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đóng Ảnh Phóng To/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Chụp lại Camera/i }));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);
    unmountCleaned();

    inputClickSpy.mockClear();
    render(<Screen09LashProgressAfter booking={withPhotos} onBack={vi.fn()} onSavePhoto={vi.fn()} />);
    fireEvent.click(screen.getByTestId('after-photo-viewfinder'));
    expect(inputClickSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: /Ảnh 3: Mi Hoàn Thiện Sau Nối \(After\)/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đóng Ảnh Phóng To/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Chụp lại After/i }));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);
  });
});
