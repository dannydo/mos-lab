import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BkAvatar from './BkAvatar';

vi.mock('../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'light' }),
}));

describe('BkAvatar', () => {
  it('preserves local Next.js /images/ paths without prefixing cdn.wingslashes.com', () => {
    const { container } = render(<BkAvatar name="Bích Phượng" src="/images/bk-games/racer-50670.webp" size={78} />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('/images/bk-games/racer-50670.webp');
  });

  it('still prefixes legacy relative avatar paths with cdn.wingslashes.com', () => {
    const { container } = render(<BkAvatar name="Bích Phượng" src="avatars/bk.jpg" size={36} />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('https://cdn.wingslashes.com/avatars/bk.jpg');
  });
});
