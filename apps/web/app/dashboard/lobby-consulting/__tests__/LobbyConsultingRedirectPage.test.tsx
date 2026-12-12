import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import LobbyConsultingRedirectPage from '../page';

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams('');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}));

describe('LobbyConsultingRedirectPage (MOS-FEAT-292)', () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockSearchParams = new URLSearchParams('');
    window.localStorage.clear();
  });

  it('redirects authorized CVL/CC/Admin users to /ios-app preserving query parameters', async () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 6, role: 'admin' }));
    mockSearchParams = new URLSearchParams('role=CC&step=1');

    render(<LobbyConsultingRedirectPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/ios-app?role=CC&step=1');
    });
  });

  it('blocks standard CV accounts outside Training Mentorship from redirecting to /ios-app', async () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 99, role: 'cv', isTrainingMentee: false }));

    render(<LobbyConsultingRedirectPage />);

    expect(await screen.findByText('Không có quyền truy cập Tư vấn tại sảnh')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
