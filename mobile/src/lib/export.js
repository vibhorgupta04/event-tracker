/**
 * Export helpers:
 *
 *   buildEventCsv(event, expenses, names)   build an RFC-4180 CSV of the event's
 *                                           expenses (date, title, category,
 *                                           amount, paid by, notes), followed
 *                                           by a summary of totals by person and
 *                                           by category.
 *   downloadCsv(filename, text)             trigger a browser download on web,
 *                                           or fall back to the native share
 *                                           sheet elsewhere. Returns a short
 *                                           status string ('downloaded'|'shared'
 *                                           |'copied'|'cancelled').
 *   copyCsv(text)                           copy the CSV text to the clipboard.
 *   csvFilename(event)                      a safe filename such as
 *                                           "goa-trip-expenses-2026-12-15.csv".
 *   buildEventPdfHtml(event, expenses, names, currency)   printable HTML
 *                                           document that mirrors the CSV plus
 *                                           a header and styled tables.
 *   exportPdf(event, html)                  open a print-ready preview (web)
 *                                           so the user can save as PDF; on
 *                                           native, returns 'unsupported'.
 */
import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { getCategory } from '@/lib/categories';
import { formatMoney } from '@/lib/format';

/**
 * Quote a value for RFC-4180 CSV: wrap in double quotes and escape any quotes.
 * Numbers go in as-is; null/undefined become an empty field.
 * @param {string|number|null|undefined} value
 */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

/**
 * Join cells into a CSV row.
 * @param {Array<string|number|null|undefined>} cells
 */
function csvRow(cells) {
  return cells.map(csvCell).join(',');
}

/** ISO date (YYYY-MM-DD) in the device time zone, for filenames and columns. */
function isoDate(value) {
  const d = value ? new Date(value) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Build the CSV for an event's expenses with a trailing summary.
 * @param {{ name?: string, date?: string, people?: Array<{ id: string, name: string }> }} event
 * @param {Array<object>} expenses
 * @param {Record<string, string>} names  person id -> display name
 * @returns {string}
 */
export function buildEventCsv(event, expenses, names = {}) {
  const lines = [];
  lines.push(csvRow(['Date', 'Title', 'Category', 'Amount', 'Paid by', 'Notes']));

  const sorted = [...(expenses || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
  let total = 0;
  const byPerson = new Map();
  const byCategory = new Map();

  for (const e of sorted) {
    const amount = Number(e.amount) || 0;
    const person = names[e.paidBy] || 'Unknown';
    const category = getCategory(e.category).label;
    lines.push(csvRow([isoDate(e.date), e.title, category, amount.toFixed(2), person, e.notes || '']));
    total += amount;
    byPerson.set(person, (byPerson.get(person) || 0) + amount);
    byCategory.set(category, (byCategory.get(category) || 0) + amount);
  }

  lines.push('');
  lines.push(csvRow(['Totals by person']));
  lines.push(csvRow(['Person', 'Total']));
  for (const [name, amt] of [...byPerson.entries()].sort((a, b) => b[1] - a[1])) {
    lines.push(csvRow([name, amt.toFixed(2)]));
  }

  lines.push('');
  lines.push(csvRow(['Totals by category']));
  lines.push(csvRow(['Category', 'Total']));
  for (const [cat, amt] of [...byCategory.entries()].sort((a, b) => b[1] - a[1])) {
    lines.push(csvRow([cat, amt.toFixed(2)]));
  }

  lines.push('');
  lines.push(csvRow(['Event', event?.name || '']));
  lines.push(csvRow(['Event date', event?.date ? isoDate(event.date) : '']));
  lines.push(csvRow(['Exported on', isoDate()]));
  lines.push(csvRow(['Expenses', sorted.length]));
  lines.push(csvRow(['Grand total', total.toFixed(2)]));

  return lines.join('\r\n') + '\r\n';
}

/**
 * Safe filename for an event's CSV, e.g. "goa-trip-expenses-2026-12-15.csv".
 * @param {{ name?: string }} event
 */
export function csvFilename(event) {
  const slug = String(event?.name || 'event')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'event';
  return `${slug}-expenses-${isoDate()}.csv`;
}

/**
 * Trigger a file download for CSV text. On web this creates a Blob and clicks
 * a temporary anchor; on native (where there's no filesystem helper wired up
 * yet) it hands the text to the share sheet so the user can save or send it.
 * @param {string} filename
 * @param {string} text
 * @returns {Promise<'downloaded'|'shared'|'copied'|'cancelled'>}
 */
export async function downloadCsv(filename, text) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    // BOM makes Excel open UTF-8 files correctly.
    const blob = new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Let the browser start the download before we revoke the URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  }

  try {
    const result = await Share.share({ message: text, title: filename });
    return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
  } catch {
    await copyCsv(text);
    return 'copied';
  }
}

/**
 * Copy CSV text to the clipboard, using the browser's API on web and
 * expo-clipboard elsewhere.
 * @param {string} text
 * @returns {Promise<'copied'>}
 */
export async function copyCsv(text) {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(text);
  } else {
    await Clipboard.setStringAsync(text);
  }
  return 'copied';
}

/** HTML-escape a string for safe interpolation into the printed document. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Printable HTML for the event's expenses. Same contents as the CSV with a
 * styled header, tables and totals, sized for A4 / Letter print.
 * @param {{ name?: string, date?: string, description?: string }} event
 * @param {Array<object>} expenses
 * @param {Record<string, string>} names
 * @param {string} [currency='INR']
 * @returns {string}
 */
export function buildEventPdfHtml(event, expenses, names = {}, currency = 'INR') {
  const sorted = [...(expenses || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
  let total = 0;
  const byPerson = new Map();
  const byCategory = new Map();

  const rows = sorted
    .map((e) => {
      const amount = Number(e.amount) || 0;
      const person = names[e.paidBy] || 'Unknown';
      const category = getCategory(e.category);
      total += amount;
      byPerson.set(person, (byPerson.get(person) || 0) + amount);
      byCategory.set(category.label, (byCategory.get(category.label) || 0) + amount);
      return `<tr>
        <td>${escapeHtml(isoDate(e.date))}</td>
        <td>${escapeHtml(e.title)}</td>
        <td><span class="cat" style="background:${category.color}22;color:${category.color}">${escapeHtml(category.label)}</span></td>
        <td>${escapeHtml(person)}</td>
        <td class="num">${escapeHtml(formatMoney(amount, currency))}</td>
      </tr>`;
    })
    .join('');

  const personRows = [...byPerson.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, amt]) => `<tr><td>${escapeHtml(name)}</td><td class="num">${escapeHtml(formatMoney(amt, currency))}</td></tr>`)
    .join('');

  const categoryRows = [...byCategory.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([cat, amt]) => `<tr><td>${escapeHtml(cat)}</td><td class="num">${escapeHtml(formatMoney(amt, currency))}</td></tr>`)
    .join('');

  const title = escapeHtml(event?.name || 'Event');
  const dateLine = event?.date
    ? new Date(event.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const description = event?.description ? `<p class="desc">${escapeHtml(event.description)}</p>` : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${title} — expenses</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif; color: #0F172A; margin: 32px; }
  h1 { margin: 0 0 4px; font-size: 24px; letter-spacing: -0.3px; }
  .meta { color: #64748B; font-size: 13px; margin-bottom: 16px; }
  .desc { color: #475569; font-size: 13px; margin: 0 0 20px; }
  .summary { display: flex; gap: 16px; margin-bottom: 28px; }
  .stat { flex: 1; border: 1px solid #E3E6EA; border-radius: 10px; padding: 14px 16px; }
  .stat .label { font-size: 11px; color: #64748B; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }
  .stat .value { font-size: 20px; font-weight: 700; margin-top: 4px; }
  h2 { font-size: 13px; color: #64748B; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; margin: 24px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid #E3E6EA; vertical-align: top; }
  th { background: #F6F7F9; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .cat { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
  .totals { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .footer { margin-top: 28px; color: #94A3B8; font-size: 11px; text-align: right; }
  @media print { body { margin: 20mm 16mm; } .summary, .totals { break-inside: avoid; } tr { break-inside: avoid; } }
</style>
</head>
<body>
  <h1>${title}</h1>
  <div class="meta">${escapeHtml(dateLine)}${dateLine && expenses.length ? ' · ' : ''}${expenses.length} ${expenses.length === 1 ? 'expense' : 'expenses'}</div>
  ${description}
  <div class="summary">
    <div class="stat"><div class="label">Total spent</div><div class="value">${escapeHtml(formatMoney(total, currency))}</div></div>
    <div class="stat"><div class="label">People</div><div class="value">${byPerson.size}</div></div>
    <div class="stat"><div class="label">Categories</div><div class="value">${byCategory.size}</div></div>
  </div>

  <h2>Expenses</h2>
  <table>
    <thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Paid by</th><th class="num">Amount</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="5" style="color:#94A3B8;text-align:center;padding:16px">No expenses</td></tr>`}</tbody>
  </table>

  <div class="totals">
    <div>
      <h2>By person</h2>
      <table>
        <thead><tr><th>Person</th><th class="num">Total</th></tr></thead>
        <tbody>${personRows || `<tr><td colspan="2" style="color:#94A3B8">—</td></tr>`}</tbody>
      </table>
    </div>
    <div>
      <h2>By category</h2>
      <table>
        <thead><tr><th>Category</th><th class="num">Total</th></tr></thead>
        <tbody>${categoryRows || `<tr><td colspan="2" style="color:#94A3B8">—</td></tr>`}</tbody>
      </table>
    </div>
  </div>

  <div class="footer">Exported ${escapeHtml(isoDate())}</div>
  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 250));</script>
</body>
</html>`;
}

/**
 * Open a print-ready PDF preview on web (new tab with the browser's print
 * dialog auto-opened; the user chooses "Save as PDF"). On native, no print
 * library is wired up yet, so this returns 'unsupported' and the caller
 * surfaces a message.
 * @param {{ name?: string }} event
 * @param {string} html
 * @returns {Promise<'opened'|'unsupported'|'blocked'>}
 */
export async function exportPdf(event, html) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'unsupported';

  const title = event?.name ? `${event.name} — expenses` : 'Expenses';
  const win = window.open('', '_blank');
  if (!win) return 'blocked';
  win.document.open();
  win.document.write(html);
  win.document.close();
  try {
    win.document.title = title;
  } catch {
    // Some browsers restrict title changes on written documents; the <title>
    // in the HTML handles it either way.
  }
  return 'opened';
}
