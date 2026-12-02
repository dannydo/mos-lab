import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ComboIcon } from '../ComboIcon';
import { CUSTOM_ICONS, AVAILABLE_ICONS, getDefaultIcon, renderIconHelper } from '../../IconSystem';

describe('ComboIcon', () => {
  it('renders the canonical ComboCards+ SVG geometry with default violet brand classes', () => {
    const { container } = render(<ComboIcon />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.getAttribute('class')).toContain('text-purple-600');
    expect(svg?.getAttribute('class')).toContain('dark:text-purple-400');

    // Back card + centered "+" (3 paths) and front card (1 rect)
    expect(container.querySelectorAll('svg path')).toHaveLength(3);
    expect(container.querySelectorAll('svg rect')).toHaveLength(1);
  });

  it('respects tone="inherit" without forcing brand violet color classes', () => {
    const { container } = render(<ComboIcon tone="inherit" className="w-3.5 h-3.5" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg?.getAttribute('class')).not.toContain('text-purple-600');
    expect(svg?.getAttribute('class')).not.toContain('dark:text-purple-400');
    expect(svg?.getAttribute('class')).toContain('w-3.5');
    expect(svg).not.toHaveAttribute('width');
  });

  it('yields brand color automatically when caller passes an explicit Tailwind text-* class', () => {
    const { container } = render(<ComboIcon className="w-4 h-4 text-emerald-500" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg?.getAttribute('class')).toContain('text-emerald-500');
    expect(svg?.getAttribute('class')).not.toContain('text-purple-600');
    expect(svg?.getAttribute('class')).not.toContain('dark:text-purple-400');
  });

  it('supports accessible title with role="img" and <title>', () => {
    const { container } = render(<ComboIcon size={20} title="Gói Combo" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('role', 'img');
    expect(svg).not.toHaveAttribute('aria-hidden');
    expect(svg).toHaveAttribute('width', '20');
    expect(svg).toHaveAttribute('height', '20');
    expect(container.querySelector('svg title')?.textContent).toBe('Gói Combo');
  });
});

describe('IconSystem custom:combo integration', () => {
  it('registers custom:combo in CUSTOM_ICONS and AVAILABLE_ICONS', () => {
    expect(CUSTOM_ICONS).toContain('custom:combo');
    expect(AVAILABLE_ICONS.some((item) => item.value === 'custom:combo')).toBe(true);
  });

  it('maps combo column keys to custom:combo via getDefaultIcon', () => {
    expect(getDefaultIcon('comboRate')).toBe('custom:combo');
    expect(getDefaultIcon('comboLive')).toBe('custom:combo');
    expect(getDefaultIcon('comboCount')).toBe('custom:combo');
  });

  it('renders ComboIcon SVG via renderIconHelper("custom:combo")', () => {
    const { container } = render(<>{renderIconHelper('custom:combo')}</>);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
  });
});
