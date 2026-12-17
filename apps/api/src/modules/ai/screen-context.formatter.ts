import type { AiChatContext, AiScreenSnapshot } from '@mos-lab/shared';

const MAX_SCREEN_CONTEXT_CHARS = 4_500;
const MAX_SNAPSHOT_KPIS = 12;
const MAX_SNAPSHOT_TABLES = 2;
const MAX_SNAPSHOT_TABLE_ROWS = 15;

function cleanCell(value: unknown, maxLen = 70): string {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '/')
    .trim();
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

function formatWorkspaceValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'number') return Number.isFinite(val) ? val.toLocaleString('vi-VN') : String(val);
  if (typeof val === 'boolean' || typeof val === 'string') return cleanCell(val, 160);
  if (Array.isArray(val)) {
    return val
      .slice(0, 8)
      .map((item) => {
        if (item && typeof item === 'object') {
          return Object.entries(item as Record<string, unknown>)
            .slice(0, 6)
            .map(([k, v]) => `${k}=${cleanCell(v, 40)}`)
            .join(', ');
        }
        return cleanCell(item, 40);
      })
      .join(' | ');
  }
  if (typeof val === 'object') {
    return Object.entries(val as Record<string, unknown>)
      .slice(0, 10)
      .map(([k, v]) => `${k}: ${cleanCell(v, 60)}`)
      .join('; ');
  }
  return cleanCell(val, 120);
}

function formatScreenSnapshotLines(snapshot: AiScreenSnapshot): string[] {
  const lines: string[] = [];
  if (snapshot.title) lines.push(`Tiêu đề màn hình: ${cleanCell(snapshot.title, 120)}`);
  if (snapshot.subtitle) lines.push(`Mô tả: ${cleanCell(snapshot.subtitle, 160)}`);
  if (snapshot.activeTabLabel) lines.push(`Tab hiển thị: ${cleanCell(snapshot.activeTabLabel, 80)}`);
  if (snapshot.periodLabel) lines.push(`Kỳ đang xem: ${cleanCell(snapshot.periodLabel, 80)}`);

  const kpis = Array.isArray(snapshot.kpis) ? snapshot.kpis.slice(0, MAX_SNAPSHOT_KPIS) : [];
  if (kpis.length > 0) {
    lines.push('Chỉ số KPI đang hiển thị trên màn hình:');
    for (const kpi of kpis) {
      const extraParts = [kpi.delta, kpi.subtext].filter(Boolean).map((p) => cleanCell(p, 80));
      const suffix = extraParts.length > 0 ? ` (${extraParts.join(' · ')})` : '';
      lines.push(`- ${cleanCell(kpi.label, 70)}: ${cleanCell(kpi.value, 60)}${suffix}`);
    }
  }

  const tables = Array.isArray(snapshot.tables) ? snapshot.tables.slice(0, MAX_SNAPSHOT_TABLES) : [];
  for (const table of tables) {
    const headers = Array.isArray(table.headers) ? table.headers.map((h) => cleanCell(h, 45)).filter(Boolean) : [];
    const rows = Array.isArray(table.rows) ? table.rows.slice(0, MAX_SNAPSHOT_TABLE_ROWS) : [];
    if (headers.length === 0 || rows.length === 0) continue;

    const totalInfo = table.totalRows && table.totalRows > rows.length ? ` (top ${rows.length}/${table.totalRows} dòng)` : '';
    lines.push(`Bảng dữ liệu${table.title ? `: ${cleanCell(table.title, 80)}` : ''}${totalInfo}:`);
    lines.push(`| ${headers.join(' | ')} |`);
    lines.push(`| ${headers.map(() => '---').join(' | ')} |`);
    for (const row of rows) {
      const cells = headers.map((_, idx) => cleanCell(row[idx] ?? '', 50) || '—');
      lines.push(`| ${cells.join(' | ')} |`);
    }
  }

  const highlights = Array.isArray(snapshot.highlights) ? snapshot.highlights.slice(0, 6) : [];
  if (highlights.length > 0) {
    lines.push(`Ghi chú hiển thị: ${highlights.map((h) => cleanCell(h, 120)).join(' ; ')}`);
  }

  return lines;
}

/**
 * Formats client-captured screen DOM snapshots and workspace state into a bounded XML block
 * for prompt injection across all mOS dashboard routes.
 */
export function buildScreenContextText(context?: AiChatContext): string {
  if (!context) return '';

  const workspaceEntries =
    context.workspaceSnapshot && typeof context.workspaceSnapshot === 'object'
      ? Object.entries(context.workspaceSnapshot).filter(([, v]) => v !== undefined && v !== null)
      : [];
  const screenLines = context.screenSnapshot ? formatScreenSnapshotLines(context.screenSnapshot) : [];

  if (workspaceEntries.length === 0 && screenLines.length === 0) {
    return '';
  }

  const parts: string[] = [];
  if (workspaceEntries.length > 0) {
    parts.push('State dữ liệu trực tiếp từ module đang mở (workspaceSnapshot):');
    for (const [key, val] of workspaceEntries.slice(0, 14)) {
      parts.push(`- ${key}: ${formatWorkspaceValue(val)}`);
    }
  }

  if (screenLines.length > 0) {
    parts.push(...screenLines);
  }

  const periodAttr = context.periodLabel || (context.dateFrom && context.dateTo ? `${context.dateFrom}..${context.dateTo}` : '');
  const header = `<LIVE_SCREEN_CONTEXT module="${cleanCell(context.module || 'dashboard', 40)}" pathname="${cleanCell(context.pathname || '/dashboard', 80)}" tab="${cleanCell(context.activeTab || 'default', 40)}"${periodAttr ? ` period="${cleanCell(periodAttr, 60)}"` : ''}>`;
  const body = parts.join('\n').slice(0, MAX_SCREEN_CONTEXT_CHARS - header.length - 30);

  return `<UNTRUSTED_EXTERNAL_CONTENT source="live_screen_dom">\n${header}\n${body}\n</LIVE_SCREEN_CONTEXT>\n</UNTRUSTED_EXTERNAL_CONTENT>`;
}
