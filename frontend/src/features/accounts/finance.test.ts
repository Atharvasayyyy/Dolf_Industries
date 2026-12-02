import { describe, expect, test } from 'vitest';
import type { AccountInvoice, AccountJob } from '../../lib/types';
import { csvCell, emptyFilters, filterAccounts, financialMoney, pageOf, paise, totals } from './finance';

const jobs: AccountJob[] = [
  { id:'one',job_number:'JOB-1',customer_name:'Client A',po_number:'PO-1',po_value:'1000.00',payment_terms:null,invoiced_total:'500.30',invoice_count:4,balance_not_invoiced:'499.70',status:'active',delivery_date:'2026-12-10' },
  { id:'two',job_number:'JOB-2',customer_name:'Client B',po_number:'PO-2',po_value:'100.00',payment_terms:null,invoiced_total:'150.00',invoice_count:1,balance_not_invoiced:'0.00',status:'completed',delivery_date:'2026-12-20' },
  { id:'three',job_number:'JOB-3',customer_name:'Client A',po_number:null,po_value:'200.00',payment_terms:null,invoiced_total:'0.00',invoice_count:0,balance_not_invoiced:'200.00',status:'hold',delivery_date:null },
];
const invoices: AccountInvoice[] = [
  {id:'inv1',job_id:'one',invoice_number:'INV-1',invoice_date:'2026-11-01',amount:'250.00',job_number:'JOB-1',customer_name:'Client A',notes:'Stage 1'},
  {id:'inv2',job_id:'one',invoice_number:'INV-2',invoice_date:'2026-12-01',amount:'250.30',job_number:'JOB-1',customer_name:'Client A',notes:'Stage 2'},
  {id:'inv3',job_id:'two',invoice_number:'INV-3',invoice_date:'2026-12-01',amount:'150.00',job_number:'JOB-2',customer_name:'Client B',notes:null},
];

describe('Accounts financial calculations', () => {
  test('sums paise exactly and clamps each job independently', () => {
    expect(paise('0.10') + paise('0.20')).toBe(30n);
    expect(totals(jobs)).toEqual({po:'1300.00',invoiced:'650.30',remaining:'699.70'});
    // A single max(total PO - total invoiced, 0) would incorrectly return 649.70.
    expect(financialMoney('99999999999999.99')).toBe('\u20b99,99,99,99,99,99,999.99');
  });
  test('combines client, status and delivery filters across both views', () => {
    const result = filterAccounts(jobs,invoices,{...emptyFilters,client:'Client A',status:'active',deliveryFrom:'2026-12-10',deliveryTo:'2026-12-10'});
    expect(result.jobs.map(job => job.id)).toEqual(['one']);
    expect(result.invoices.map(invoice => invoice.id)).toEqual(['inv1','inv2']);
  });
  test('invoice-date filtering never rewrites the lifetime job balance', () => {
    const result = filterAccounts(jobs,invoices,{...emptyFilters,invoiceFrom:'2026-12-01',invoiceTo:'2026-12-01'});
    expect(result.invoices.map(invoice => invoice.id)).toEqual(['inv2','inv3']);
    expect(result.jobs).toHaveLength(2);
    expect(totals(result.jobs)).toEqual({po:'1100.00',invoiced:'650.30',remaining:'499.70'});
  });
  test('searches invoices, notes, clients and PO numbers', () => {
    expect(filterAccounts(jobs,invoices,{...emptyFilters,search:'inv-2'}).jobs.map(job => job.id)).toEqual(['one']);
    expect(filterAccounts(jobs,invoices,{...emptyFilters,search:'stage 2'}).invoices.map(invoice => invoice.id)).toEqual(['inv2']);
    expect(filterAccounts(jobs,invoices,{...emptyFilters,search:'po-2'}).jobs.map(job => job.id)).toEqual(['two']);
    expect(filterAccounts(jobs,invoices,{...emptyFilters,search:'client a'}).jobs).toHaveLength(2);
  });
  test('pagination clamps stale pages after a smaller result set', () => {
    expect(pageOf(jobs,9,2)).toEqual({rows:[jobs[2]],current:2,pages:2});
    expect(pageOf([],3,20)).toEqual({rows:[],current:1,pages:1});
  });
  test('CSV preserves notes and neutralizes spreadsheet formulas', () => {
    expect(csvCell('A, "quoted" note')).toBe('"A, ""quoted"" note"');
    expect(csvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(csvCell(null)).toBe('""');
  });
});
