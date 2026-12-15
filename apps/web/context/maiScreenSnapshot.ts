import type { AiScreenKpiSnapshot, AiScreenSnapshot, AiScreenTableSnapshot } from '@mos-lab/shared';

const MAX_KPIS = 12;
const MAX_TABLES = 2;
const MAX_TABLE_ROWS = 15;
const MAX_CELL_CHARS = 60;

function cleanText(raw: string | null | undefined, maxLen = 100): string {
  const normalized = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

function isIgnoredElement(el: Element | null): boolean {
  if (!el) return true;
  if (
    el.closest(
      '[data-testid="global-mai-sidebar"], [data-mai-ignore="true"], [aria-hidden="true"], .ant-select-dropdown, .ant-tooltip, .ant-popover'
    )
  ) {
    return true;
  }
  const tag = el.tagName.toLowerCase();
  return tag === 'script' || tag === 'style' || tag === 'svg' || (tag === 'input' && (el as HTMLInputElement).type === 'password');
}

function isElementVisible(el: Element): boolean {
  if (el.closest('[hidden]')) return false;
  const htmlEl = el as HTMLElement;
  if (htmlEl.style?.display === 'none' || htmlEl.style?.visibility === 'hidden') return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function extractReadableLines(container: Element): string[] {
  const lines: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const text = cleanText(node.textContent, 120);
      if (text) lines.push(text);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (isIgnoredElement(el) || !isElementVisible(el)) return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'button') return;

    const childElements = Array.from(el.children);
    if (childElements.length === 0) {
      const text = cleanText(el.textContent, 120);
      if (text) lines.push(text);
      return;
    }
    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }
  };
  walk(container);
  return lines;
}

function extractKpis(root: Element): AiScreenKpiSnapshot[] {
  const cards = Array.from(root.querySelectorAll('.ant-card, [data-mai-kpi-card="true"]'));
  const seen = new Set<string>();
  const kpis: AiScreenKpiSnapshot[] = [];

  for (const card of cards) {
    if (kpis.length >= MAX_KPIS) break;
    if (isIgnoredElement(card) || !isElementVisible(card)) continue;
    if (card.querySelector('table, .ant-table')) continue;

    const statTitle = cleanText(card.querySelector('.ant-statistic-title')?.textContent, 70);
    const statValue = cleanText(card.querySelector('.ant-statistic-content')?.textContent, 60);
    if (statTitle && statValue && /\d/.test(statValue)) {
      const key = `${statTitle}::${statValue}`;
      if (!seen.has(key)) {
        seen.add(key);
        kpis.push({ label: statTitle, value: statValue });
      }
      continue;
    }

    const rawLines = extractReadableLines(card);
    const filtered = rawLines.filter((l) => l.length > 0 && l !== '🔮');
    if (filtered.length < 2) continue;

    // Locate the first line containing digits that looks like a primary KPI value (not a long explanatory paragraph)
    const valueIdx = filtered.findIndex(
      (line, idx) => idx > 0 && /\d/.test(line) && line.length <= 36 && !/^Kỳ trước/i.test(line)
    );
    if (valueIdx === -1) continue;

    const label = cleanText(filtered[0], 70);
    const value = cleanText(filtered[valueIdx], 50);
    if (!label || !value || label === value) continue;

    const remaining = filtered.slice(valueIdx + 1).filter((l) => l !== value);
    const delta = remaining.find((l) => /^[+-]\d|%|\bKỳ trước\b/i.test(l));
    const subtext = remaining
      .filter((l) => l !== delta)
      .slice(0, 2)
      .join(' · ');

    const key = `${label}::${value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kpis.push({
      label,
      value,
      ...(delta ? { delta: cleanText(delta, 60) } : {}),
      ...(subtext ? { subtext: cleanText(subtext, 80) } : {}),
    });
  }

  return kpis;
}

function extractTables(root: Element): AiScreenTableSnapshot[] {
  const tableEls = Array.from(root.querySelectorAll('table'));
  const tables: AiScreenTableSnapshot[] = [];

  for (const tableEl of tableEls) {
    if (tables.length >= MAX_TABLES) break;
    if (isIgnoredElement(tableEl) || !isElementVisible(tableEl)) continue;

    const headerCells = Array.from(tableEl.querySelectorAll('thead tr:first-child th'));
    if (headerCells.length === 0) continue;

    const keepIndices: number[] = [];
    const headers: string[] = [];
    headerCells.forEach((th, idx) => {
      const label = cleanText(th.textContent, 45);
      if (label) {
        keepIndices.push(idx);
        headers.push(label);
      }
    });
    if (headers.length === 0) continue;

    const bodyRows = Array.from(tableEl.querySelectorAll('tbody tr')).filter((tr) => {
      if (tr.classList.contains('ant-table-measure-row') || tr.classList.contains('ant-table-placeholder')) {
        return false;
      }
      return isElementVisible(tr);
    });

    const rows: string[][] = [];
    for (const tr of bodyRows) {
      if (rows.length >= MAX_TABLE_ROWS) break;
      const cells = Array.from(tr.querySelectorAll('td'));
      if (cells.length === 0) continue;
      const rowValues = keepIndices.map((colIdx) => cleanText(cells[colIdx]?.textContent, MAX_CELL_CHARS) || '—');
      if (rowValues.some((v) => v !== '—')) {
        rows.push(rowValues);
      }
    }
    if (rows.length === 0) continue;

    const card = tableEl.closest('.ant-card');
    const cardTitle = cleanText(card?.querySelector('h3, h4, .ant-card-head-title')?.textContent, 80);

    tables.push({
      ...(cardTitle ? { title: cardTitle } : {}),
      headers,
      rows,
      totalRows: bodyRows.length,
    });
  }

  return tables;
}

/**
 * Captures a compact, sanitized snapshot of visible KPI cards, active tab, period, and tables
 * inside the active dashboard workspace while strictly excluding MAI Sidebar and hidden inputs.
 */
export function captureActiveScreenSnapshot(rootSelector = '.dashboard-content'): AiScreenSnapshot | null {
  if (typeof document === 'undefined') return null;

  const root = document.querySelector(rootSelector) || document.querySelector('main');
  if (!root) return null;

  const headingEl = Array.from(root.querySelectorAll('h1, h2')).find(
    (el) => !isIgnoredElement(el) && isElementVisible(el) && cleanText(el.textContent, 100).length > 0
  );
  const title = headingEl ? cleanText(headingEl.textContent, 100) : undefined;

  const activeTabEl = root.querySelector('.ant-tabs-tab-active');
  const activeTabLabel = activeTabEl && !isIgnoredElement(activeTabEl) ? cleanText(activeTabEl.textContent, 60) : undefined;

  const periodBtn = Array.from(root.querySelectorAll('button, [data-testid="report-period-label"]')).find((el) => {
    if (isIgnoredElement(el) || !isElementVisible(el)) return false;
    const text = cleanText(el.textContent, 60);
    return /^(?:Tháng \d|Tuần \d|\d{2}\/\d{2}\/\d{4})/i.test(text);
  });
  const periodLabel = periodBtn ? cleanText(periodBtn.textContent, 60) : undefined;

  const kpis = extractKpis(root);
  const tables = extractTables(root);

  if (!title && !activeTabLabel && kpis.length === 0 && tables.length === 0) {
    return null;
  }

  return {
    capturedAt: new Date().toISOString(),
    ...(title ? { title } : {}),
    ...(activeTabLabel ? { activeTabLabel } : {}),
    ...(periodLabel ? { periodLabel } : {}),
    kpis,
    tables,
  };
}
