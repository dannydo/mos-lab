import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import { OmiCallProvider, useOmiCall } from '../OmiCallProvider';
import { CallConfirming } from '../../../components/omicall-widget/components/CallConfirming';

const mockAcquirePoolLease = vi.fn();
const mockHeartbeatPoolLease = vi.fn().mockResolvedValue({ ok: true });
const mockReleasePoolLease = vi.fn().mockResolvedValue({ released: true });
const mockRecordCallIntent = vi.fn().mockResolvedValue({ success: true });

vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    omicall: {
      acquirePoolLease: (...args: unknown[]) => mockAcquirePoolLease(...args),
      heartbeatPoolLease: (...args: unknown[]) => mockHeartbeatPoolLease(...args),
      releasePoolLease: (...args: unknown[]) => mockReleasePoolLease(...args),
      recordCallIntent: (...args: unknown[]) => mockRecordCallIntent(...args),
      getSipConfig: vi.fn(),
      getLatestLog: vi.fn().mockResolvedValue(null),
    },
  },
}));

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

vi.mock('../useSipConnection', async () => {
  const actual = await vi.importActual<typeof import('../useSipConnection')>('../useSipConnection');
  return {
    ...actual,
    prepareMicrophoneForOmiCall: vi.fn().mockResolvedValue({ getTracks: () => [] }),
    installPreparedMicrophonePatch: vi.fn().mockReturnValue({
      release: vi.fn(),
      releaseIfUnused: vi.fn(),
    }),
    refreshOmiCallMediaDevices: vi.fn().mockResolvedValue(undefined),
    unlockAudioPlayback: vi.fn().mockResolvedValue(undefined),
    scheduleOmiCallMediaBridgeSync: vi.fn(),
    reinforceOmiCallMicrophoneSender: vi.fn().mockResolvedValue(undefined),
    recordOmiCallAudioDiagnostics: vi.fn().mockResolvedValue(undefined),
  };
});

const wrapper = ({ children }: { children: React.ReactNode }) => <OmiCallProvider>{children}</OmiCallProvider>;

describe('OmiCall 5-SIP Shared Pool & Strict Wait UX', () => {
  const listeners = new Map<string, Set<(data: any) => void>>();
  let mockRegister: ReturnType<typeof vi.fn>;
  let mockUnregister: ReturnType<typeof vi.fn>;
  let mockMakeCall: ReturnType<typeof vi.fn>;
  let sbState = 'offline';

  beforeEach(() => {
    window.localStorage.clear();
    listeners.clear();
    sbState = 'offline';
    mockAcquirePoolLease.mockReset();
    mockReleasePoolLease.mockClear();

    mockRegister = vi.fn().mockImplementation(async () => {
      sbState = 'online';
      listeners.get('register')?.forEach((fn) => fn({ status: 'connected' }));
      return { status: true };
    });
    mockUnregister = vi.fn().mockImplementation(() => {
      sbState = 'offline';
    });
    mockMakeCall = vi.fn().mockResolvedValue({ uuid: 'pool-call-uuid-1' });

    window.localStorage.setItem('mos_token', 'test-token');
    window.localStorage.setItem(
      'mos_user',
      JSON.stringify({
        id: 76,
        username: 'baominh',
        role: 'telesales',
        isGrowthMember: true,
        canAccessOmiCall: true,
        omicallEnabled: true,
        omicallAccessMode: 'SHARED_POOL',
        omicallPoolGroup: 'TELESALES_POOL',
        omicallHotlineMode: 'ROTATE',
      })
    );

    window.OMICallSDK = {
      init: vi.fn(),
      register: mockRegister,
      unregister: mockUnregister,
      makeCall: mockMakeCall,
      getSbState: () => sbState,
      on: (event: string, fn: (data: any) => void) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(fn);
      },
      off: (event: string, fn: (data: any) => void) => {
        listeners.get(event)?.delete(fn);
      },
    };
  });

  afterEach(() => {
    window.localStorage.clear();
    delete (window as any).OMICallSDK;
    delete (window as any).__omicall_initialized;
  });

  it('stays standby without auto-registering on mount, acquires on dial, and unregisters + releases on call end', async () => {
    const { result } = renderHook(() => useOmiCall(), { wrapper });

    expect(result.current.isSharedPoolMode).toBe(true);
    expect(result.current.isSimulationOnly).toBe(false);
    expect(result.current.isRegistered).toBe(false);
    expect(mockRegister).not.toHaveBeenCalled();

    mockAcquirePoolLease.mockResolvedValueOnce({
      leaseToken: 'lease-tok-1',
      sipRealm: 'quangnguyen2',
      sipUser: '101',
      sipPassword: 'secret',
      phoneNumber: '',
      outboundHotlineMode: 'ROTATE',
      teamCallHotlines: [],
      poolGroup: 'TELESALES_POOL',
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
    });

    await act(async () => {
      await result.current.makeCall('0901234567', 'Khách Pool');
    });
    expect(result.current.callState).toBe('confirming');
    expect(mockAcquirePoolLease).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.executeCall();
    });

    expect(mockAcquirePoolLease).toHaveBeenCalledTimes(1);
    expect(mockRegister).toHaveBeenCalledWith(expect.objectContaining({ sipUser: '101', sipPassword: 'secret' }));
    expect(mockMakeCall).toHaveBeenCalledTimes(1);
    expect(result.current.callState).toBe('ringing');
    expect(result.current.activeLeaseExtension).toBe('101');

    // Remote ended -> releases lease & unregisters SIP immediately
    await act(async () => {
      listeners.get('ended')?.forEach((fn) => fn({}));
    });
    expect(mockUnregister).toHaveBeenCalled();
    expect(mockReleasePoolLease).toHaveBeenCalledWith({ leaseToken: 'lease-tok-1', reason: 'call_ended' });
    expect(result.current.activeLeaseExtension).toBeNull();
  });

  it('enters strict wait state on 409 POOL_EXHAUSTED with no simulation fallback', async () => {
    mockAcquirePoolLease.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          code: 'POOL_EXHAUSTED',
          message: '3/3 bận',
          status: {
            poolGroup: 'TELESALES_POOL',
            totalSlots: 3,
            availableSlots: 0,
            busySlots: 3,
            activeCallers: [{ staffName: 'Ngọc Điệp', extension: '101', expiresAt: null }],
          },
        },
      },
    });

    const { result } = renderHook(() => useOmiCall(), { wrapper });

    await act(async () => {
      await result.current.makeCall('0909999999', 'Khách Chờ');
    });
    await act(async () => {
      await result.current.executeCall();
    });

    expect(result.current.isWaitingForPoolSlot).toBe(true);
    expect(result.current.isSimulated).toBe(false);
    expect(result.current.callState).toBe('confirming');
    expect(mockRegister).not.toHaveBeenCalled();

    render(
      <CallConfirming
        currentCall={{ phone: '0909999999', name: 'Khách Chờ', direction: 'outbound' }}
        isAdmin={false}
        isRegistered={false}
        isSimulated={false}
        isSimulationOnly={false}
        isSharedPoolMode={true}
        omicallPoolGroup="TELESALES_POOL"
        poolBusyInfo={result.current.poolBusyInfo}
        isWaitingForPoolSlot={true}
        cancelPoolWait={result.current.cancelPoolWait}
        isDark={false}
        textColor="#000"
        descColor="#666"
        subBg="#f4f4f5"
        borderColor="#e4e4e7"
        executeCall={vi.fn()}
        cancelConfirm={vi.fn()}
      />
    );

    expect(screen.getByText(/Đang bận 3\/3 đường dây/)).toBeTruthy();
    expect(screen.getByText(/Bắt buộc chờ đường dây OmiCall trống/)).toBeTruthy();
    expect(screen.queryByText(/Bắt đầu gọi \(ĐT ngoài\)/)).toBeNull();
  });
});
