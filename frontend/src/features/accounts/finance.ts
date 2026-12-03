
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
export function pageOf<T>(rows: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size)); const current = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((current - 1) * size, current * size), current, pages };
}
