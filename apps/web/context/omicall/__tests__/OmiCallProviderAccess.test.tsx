import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { OmiCallProvider, useOmiCall } from '../OmiCallProvider';

vi.mock('../useAudioManager', () => ({
  useAudioManager: () => ({
    audioInputDevices: [],
    audioOutputDevices: [],
    selectedAudioInputId: '',
    selectedAudioOutputId: '',
    setSelectedAudioInputId: vi.fn(),
    setSelectedAudioOutputId: vi.fn(),
    refreshAudioDevices: vi.fn().mockResolvedValue(undefined),
  }),
  playRingback: vi.fn(),
  stopRingback: vi.fn(),
  stopRingtone: vi.fn(),
}));

const wrapper = ({ children }: { children: React.ReactNode }) => <OmiCallProvider>{children}</OmiCallProvider>;

describe('OmiCallProvider role access & state sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('grants OmiCall access to regular admin accounts (off by default until enabled)', () => {
    window.localStorage.setItem(
      'mos_user',
      JSON.stringify({ id: 13, username: 'han.huynh@wingslashes.com', role: 'admin' })
    );

    const { result } = renderHook(() => useOmiCall(), { wrapper });

    expect(result.current.isAdmin).toBe(true);
    expect(result.current.canAccessOmiCall).toBe(true);
    expect(result.current.adminOmiCallEnabled).toBe(false);
    expect(result.current.floatingLauncherVisible).toBe(false);
  });

  it('grants OmiCall access to super_admin accounts', () => {
    window.localStorage.setItem(
      'mos_user',
      JSON.stringify({ id: 1, username: 'danhdo@gmail.com', role: 'super_admin' })
    );

    const { result } = renderHook(() => useOmiCall(), { wrapper });

    expect(result.current.isAdmin).toBe(true);
    expect(result.current.canAccessOmiCall).toBe(true);
  });

  it('grants simulation-only access to disabled telesales/booker (no SIP init) and real access once Admin enables them', async () => {
    window.localStorage.setItem(
      'mos_user',
      JSON.stringify({
        id: 18,
        username: 'dn2016438@gmail.com',
        role: 'telesales',
        isGrowthMember: true,
        canAccessOmiCall: true,
        omicallEnabled: false,
      })
    );

    const { result } = renderHook(() => useOmiCall(), { wrapper });

    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isGrowthMember).toBe(true);
    expect(result.current.canAccessOmiCall).toBe(true);
    expect(result.current.omicallEnabled).toBe(false);
    expect(result.current.isSimulationOnly).toBe(true);
    expect(result.current.isSimulated).toBe(true);
    expect(result.current.omicallReady).toBe(false);
    expect(result.current.floatingLauncherVisible).toBe(true);

    // Full simulated external phone call lifecycle: confirming -> immediately connected -> wrapup + CallLogModal
    await act(async () => {
      await result.current.makeCall('0901234567', 'Khách Test', 12345);
    });
    expect(result.current.callState).toBe('confirming');
    expect(result.current.omicallReady).toBe(false);

    await act(async () => {
      await result.current.executeCall();
    });
    expect(result.current.callState).toBe('connected');
    expect(result.current.currentCall?.callUuid).toBeNull();

    act(() => {
      result.current.hangUp();
    });
    expect(result.current.callState).toBe('wrapup');
    expect(result.current.isCallLogModalOpen).toBe(true);
    expect(result.current.callLogCustomerInfo?.legacyUserId).toBe(12345);

    act(() => {
      result.current.closeCallLogModal();
    });
    expect(result.current.callState).toBe('idle');
    expect(result.current.isCallLogModalOpen).toBe(false);

    // Switch to an Admin-enabled booker account -> switches cleanly from simulation-only to real OmiCall
    act(() => {
      window.localStorage.setItem(
        'mos_user',
        JSON.stringify({
          id: 22,
          username: 'phuongpb04@gmail.com',
          role: 'booker',
          isGrowthMember: true,
          canAccessOmiCall: true,
          omicallEnabled: true,
          omicallHotlineMode: '0968900390',
        })
      );
      window.dispatchEvent(new Event('mos_user_updated'));
    });

    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isGrowthMember).toBe(true);
    expect(result.current.canAccessOmiCall).toBe(true);
    expect(result.current.omicallEnabled).toBe(true);
    expect(result.current.isSimulationOnly).toBe(false);
    expect(result.current.isSimulated).toBe(false);
    expect(result.current.floatingLauncherVisible).toBe(true);
  });

  it('grants simulation-only access to disabled CSKH staff (coca/BK_CS) and real access once Admin enables them', () => {
    window.localStorage.setItem(
      'mos_user',
      JSON.stringify({
        id: 48,
        username: 'coca_user',
        role: 'coca',
        teamCodes: ['BK_CS'],
        omicallEnabled: false,
      })
    );

    const { result } = renderHook(() => useOmiCall(), { wrapper });

    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isGrowthMember).toBe(true);
    expect(result.current.canAccessOmiCall).toBe(true);
    expect(result.current.omicallEnabled).toBe(false);
    expect(result.current.isSimulationOnly).toBe(true);
    expect(result.current.isSimulated).toBe(true);
    expect(result.current.omicallReady).toBe(false);

    // Also matches by BK_CONTROL team code even when role is generic staff
    act(() => {
      window.localStorage.setItem(
        'mos_user',
        JSON.stringify({
          id: 49,
          username: 'control_user',
          role: 'staff',
          teamCodes: ['BK_CONTROL'],
          omicallEnabled: false,
        })
      );
      window.dispatchEvent(new Event('mos_user_updated'));
    });

    expect(result.current.isGrowthMember).toBe(true);
    expect(result.current.canAccessOmiCall).toBe(true);
    expect(result.current.isSimulationOnly).toBe(true);

    act(() => {
      window.localStorage.setItem(
        'mos_user',
        JSON.stringify({
          id: 48,
          username: 'coca_user',
          role: 'coca',
          teamCodes: ['BK_CS'],
          canAccessOmiCall: true,
          omicallEnabled: true,
        })
      );
      window.dispatchEvent(new Event('mos_user_updated'));
    });

    expect(result.current.canAccessOmiCall).toBe(true);
    expect(result.current.omicallEnabled).toBe(true);
    expect(result.current.isSimulationOnly).toBe(false);
    expect(result.current.isSimulated).toBe(false);
  });

  it('denies OmiCall access to non-admin, non-growth roles such as cv', () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 99, username: 'cv_user', role: 'cv' }));

    const { result } = renderHook(() => useOmiCall(), { wrapper });

    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isGrowthMember).toBe(false);
    expect(result.current.canAccessOmiCall).toBe(false);
    expect(result.current.omicallEnabled).toBe(false);
    expect(result.current.isSimulationOnly).toBe(false);
    expect(result.current.isSimulated).toBe(false);
    expect(result.current.floatingLauncherVisible).toBe(false);
  });
});
