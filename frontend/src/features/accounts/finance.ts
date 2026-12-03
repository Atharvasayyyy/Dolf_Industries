import type { AccountInvoice, AccountJob } from '../../lib/types';

export interface AccountFilters { search: string; client: string; status: string; deliveryFrom: string; deliveryTo: string; invoiceFrom: string; invoiceTo: string; invoiced:string }
export const emptyFilters: AccountFilters = { search: '', client: '', status: '', deliveryFrom: '', deliveryTo: '', invoiceFrom: '', invoiceTo: '', invoiced:'' };

// Decimal currency travels over the API as strings. Sum integer paise, not floats.
export function paise(value: string | number): bigint {
  const match = /^(-?)([0-9]+)(?:[.]([0-9]{1,2}))?$/.exec(String(value));
  if (!match) throw new Error('Invalid financial amount');
  const amount = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -amount : amount;
}
export function decimal(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}
export function financialMoney(value: string | number): string {
  const amount = paise(value); const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? '-' : ''}\u20b9${new Intl.NumberFormat('en-IN').format(absolute / 100n)}.${String(absolute % 100n).padStart(2, '0')}`;
}
export function totals(rows: AccountJob[]) {
  let po = 0n; let invoiced = 0n; let remaining = 0n;
  for (const job of rows) {
    const value = paise(job.po_value); const billed = paise(job.invoiced_total);
    po += value; invoiced += billed;
    remaining += value > billed ? value - billed : 0n;
  }
  return { po: decimal(po), invoiced: decimal(invoiced), remaining: decimal(remaining) };
}
function inRange(value: string | null, from: string, to: string) {
  return (!from || !!value && value >= from) && (!to || !!value && value <= to);
}
export function filterAccounts(jobs: AccountJob[], invoices: AccountInvoice[], filters: AccountFilters) {
  const query = filters.search.trim().toLowerCase();
  const invoiceDateActive = Boolean(filters.invoiceFrom || filters.invoiceTo);
  const dated = invoices.filter(invoice => inRange(invoice.invoice_date, filters.invoiceFrom, filters.invoiceTo));
  const datesByJob = new Set(dated.map(invoice => invoice.job_id));
  const searchByJob = new Set(dated.filter(invoice => `${invoice.invoice_number} ${invoice.notes ?? ''}`.toLowerCase().includes(query)).map(invoice => invoice.job_id));
  const selectedJobs = jobs.filter(job =>
    (!filters.client || job.customer_name === filters.client) &&
    (!filters.status || job.status === filters.status) &&
    inRange(job.delivery_date, filters.deliveryFrom, filters.deliveryTo) &&
    (!invoiceDateActive || datesByJob.has(job.id)) &&
    (!query || `${job.job_number} ${job.customer_name} ${job.po_number ?? ''}`.toLowerCase().includes(query) || searchByJob.has(job.id)));
  const byId = new Map(selectedJobs.map(job => [job.id, job]));
  const selectedInvoices = dated.filter(invoice => {
    const job = byId.get(invoice.job_id);
    return job && (!query || `${invoice.invoice_number} ${invoice.job_number} ${invoice.customer_name} ${job.po_number ?? ''} ${invoice.notes ?? ''}`.toLowerCase().includes(query));
  });
  return { jobs: selectedJobs, invoices: selectedInvoices };
}
export function pageOf<T>(rows: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size)); const current = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((current - 1) * size, current * size), current, pages };
}
export function csvCell(value: string | number | null) {
  const text = String(value ?? '');
  return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
}
