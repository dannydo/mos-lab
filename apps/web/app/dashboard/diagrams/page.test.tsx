import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import DiagramHubPage from './page';

const params = new URLSearchParams('standalone=true');
vi.mock('next/navigation', () => ({ useSearchParams: () => params }));
vi.mock('../../../context/ThemeContext', () => ({ useTheme: () => ({ themeMode: 'light' }) }));
vi.mock('next/dynamic', () => ({
  default:
    () =>
    ({ diagramId, height }: { diagramId: string; height: string }) => (
      <div>
        {diagramId} {height}
      </div>
    ),
}));

it.each([
  ['omicall-sip', 'omicall-sip'],
  ['unknown', 'cs-warranty'],
])('opens standalone diagram %s with a safe fallback', (id, expected) => {
  params.set('id', id);
  render(<DiagramHubPage />);
  expect(screen.getByText(expected + ' 100vh')).toBeInTheDocument();
});
