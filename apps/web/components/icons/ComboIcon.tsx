import React from 'react';

export interface ComboIconProps extends Omit<React.SVGProps<SVGSVGElement>, 'children'> {
  size?: number | string;
  strokeWidth?: number;
  tone?: 'brand' | 'inherit';
  title?: string;
}

const EXPLICIT_TEXT_COLOR_RE =
  /(?:^|\s)(?:dark:|hover:|group-hover:)?text-(?:black|white|current|inherit|transparent|\[|[a-z]+-\d{2,3})(?=\s|$)/;
const TAILWIND_SIZE_RE = /(?:^|\s)(?:w|h|size)-/;

/**
 * Canonical mOS Combo Icon ("ComboCards+": 2 overlapping rounded cards + centered "+").
 * Defaults to brand violet (`text-purple-600 dark:text-purple-400`) unless `tone="inherit"`
 * or an explicit Tailwind `text-*` color class is provided in `className`.
 */
export const ComboIcon: React.FC<ComboIconProps> = ({
  size,
  strokeWidth = 2,
  tone = 'brand',
  title,
  className = '',
  width,
  height,
  ...restProps
}) => {
  const hasExplicitTextColor = EXPLICIT_TEXT_COLOR_RE.test(className);
  const hasTailwindSize = TAILWIND_SIZE_RE.test(className);

  const classes = [
    'inline-block shrink-0',
    tone === 'brand' && !hasExplicitTextColor ? 'text-purple-600 dark:text-purple-400' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const resolvedWidth = size !== undefined ? size : width !== undefined ? width : hasTailwindSize ? undefined : 16;
  const resolvedHeight = size !== undefined ? size : height !== undefined ? height : hasTailwindSize ? undefined : 16;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      width={resolvedWidth}
      height={resolvedHeight}
      className={classes}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      {...restProps}
    >
      {title ? <title>{title}</title> : null}
      {/* Back card tucked top-left */}
      <path d="M6 16H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1" />
      {/* Front card */}
      <rect x="6" y="8" width="15" height="11" rx="2" />
      {/* Centered "+" on front card (center 13.5, 13.5) */}
      <path d="M13.5 11v5" />
      <path d="M11 13.5h5" />
    </svg>
  );
};

export default ComboIcon;
