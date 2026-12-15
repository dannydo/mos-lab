'use client';

import React from 'react';

function renderInlineFormatted(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 text-[11px] font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.includes('|', 1);
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isNumericCell(cell: string): boolean {
  const plain = cell.replace(/\*\*/g, '').replace(/`/g, '').trim();
  return /^[~+-]?[\d.,]+(?:\s*(?:%|M|K|đ|VNĐ|lượt|gói|đơn|cuộc))?$/i.test(plain);
}

interface TableBlock {
  headers: string[];
  rows: string[][];
}

function parseTableBlock(lines: string[], startIndex: number): { table: TableBlock; nextIndex: number } | null {
  if (startIndex + 1 >= lines.length) return null;
  if (!isTableRow(lines[startIndex]) || !isTableSeparator(lines[startIndex + 1])) return null;

  const headers = splitTableRow(lines[startIndex]);
  const rows: string[][] = [];
  let idx = startIndex + 2;
  while (idx < lines.length && isTableRow(lines[idx])) {
    const rowCells = splitTableRow(lines[idx]);
    rows.push(headers.map((_, colIdx) => rowCells[colIdx] ?? '—'));
    idx += 1;
  }

  return { table: { headers, rows }, nextIndex: idx };
}

export interface MaiMarkdownRendererProps {
  content: string;
  isDark: boolean;
}

export const MaiMarkdownRenderer: React.FC<MaiMarkdownRendererProps> = ({ content, isDark }) => {
  const lines = content.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      nodes.push(<div key={`sp-${i}`} className="h-1" />);
      i += 1;
      continue;
    }

    const tableParsed = parseTableBlock(lines, i);
    if (tableParsed) {
      const { headers, rows } = tableParsed.table;
      nodes.push(
        <div
          key={`tbl-${i}`}
          className={`overflow-x-auto my-2 rounded-lg border ${
            isDark ? 'border-white/15 bg-[#121218]' : 'border-slate-200 bg-white'
          }`}
        >
          <table className="w-full border-collapse text-[11.5px]">
            <thead>
              <tr className={isDark ? 'bg-white/[0.06] text-slate-200' : 'bg-slate-100/90 text-slate-700'}>
                {headers.map((header, hIdx) => (
                  <th
                    key={hIdx}
                    className={`px-2.5 py-1.5 font-semibold whitespace-nowrap border-b ${
                      isDark ? 'border-white/10' : 'border-slate-200'
                    } ${hIdx > 0 && rows.some((r) => isNumericCell(r[hIdx] || '')) ? 'text-right' : 'text-left'}`}
                  >
                    {renderInlineFormatted(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={`border-b last:border-b-0 ${
                    isDark ? 'border-white/10 hover:bg-white/[0.03]' : 'border-slate-100 hover:bg-slate-50/80'
                  }`}
                >
                  {row.map((cell, cIdx) => {
                    const numeric = cIdx > 0 && isNumericCell(cell);
                    return (
                      <td
                        key={cIdx}
                        className={`px-2.5 py-1.5 whitespace-nowrap ${
                          numeric ? 'text-right tabular-nums font-medium' : 'text-left'
                        } ${isDark ? 'text-slate-200' : 'text-slate-700'}`}
                      >
                        {renderInlineFormatted(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      i = tableParsed.nextIndex;
      continue;
    }

    if (/^---+$|^\*\*\*+$/.test(trimmed)) {
      nodes.push(
        <hr key={`hr-${i}`} className={`my-2 border-0 border-t ${isDark ? 'border-white/10' : 'border-slate-200'}`} />
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      nodes.push(
        <blockquote
          key={`bq-${i}`}
          className={`my-1 pl-2.5 py-1 border-l-2 text-[12px] italic ${
            isDark ? 'border-amber-400/70 bg-amber-500/5 text-slate-300' : 'border-amber-500 bg-amber-50/60 text-slate-700'
          }`}
        >
          {renderInlineFormatted(trimmed.slice(2))}
        </blockquote>
      );
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? 'text-[14px] font-bold pt-1.5'
          : level === 2
            ? 'text-[13.5px] font-bold pt-1'
            : 'text-[13px] font-bold pt-1';
      nodes.push(
        <div key={`h-${i}`} className={cls}>
          {renderInlineFormatted(headingMatch[2])}
        </div>
      );
      i += 1;
      continue;
    }

    const orderedMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (orderedMatch) {
      nodes.push(
        <div key={`ol-${i}`} className="flex items-start gap-1.5 pl-1">
          <span className="font-semibold tabular-nums opacity-75 shrink-0">{orderedMatch[1]}.</span>
          <span>{renderInlineFormatted(orderedMatch[2])}</span>
        </div>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      nodes.push(
        <div key={`ul-${i}`} className="flex items-start gap-1.5 pl-1">
          <span className="mt-1.5 w-1 h-1 rounded-full bg-current opacity-60 shrink-0" />
          <span>{renderInlineFormatted(trimmed.replace(/^[-*•]\s+/, ''))}</span>
        </div>
      );
      i += 1;
      continue;
    }

    nodes.push(<div key={`p-${i}`}>{renderInlineFormatted(line)}</div>);
    i += 1;
  }

  return <div className="space-y-1.5 text-[12.5px] leading-relaxed break-words">{nodes}</div>;
};
