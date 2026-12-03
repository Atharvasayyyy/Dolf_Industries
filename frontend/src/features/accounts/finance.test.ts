import { describe, expect, test } from 'vitest';
import { decimal, financialMoney, pageOf, paise } from './finance';

// Aggregation/filtering/CSV regressions now exercise the server against PostgreSQL.
describe('financial presentation and client pagination',()=>{
  test('preserves paise and displays large ledger amounts without losing precision',()=>{
    expect(paise('0.10')+paise('0.20')).toBe(30n);
    expect(financialMoney('99999999999999.99')).toBe('\u20b99,99,99,99,99,99,999.99');
  });
  test('always displays two fractional digits for zero and partial paise input',()=>{
    expect(financialMoney('0')).toBe('\u20b90.00');
    expect(financialMoney('12.5')).toBe('\u20b912.50');
  });
  test('formats negative amounts with Indian grouping',()=>{
    expect(financialMoney('-123456.78')).toBe('-\u20b91,23,456.78');
  });
  test('rejects unsupported precision and non-financial strings',()=>{
    for(const input of ['1.001','1e3','NaN','Infinity',''])expect(()=>financialMoney(input)).toThrow('Invalid financial amount');
  });
  test('pagination clamps stale pages after a smaller result set',()=>{
    const rows=['one','two','three'];
    expect(pageOf(rows,9,2)).toEqual({rows:['three'],current:2,pages:2});
    expect(pageOf([],3,20)).toEqual({rows:[],current:1,pages:1});
  });
  test('decimal conversion round-trips positive and negative ledger values',()=>{
    for(const value of ['0.00','0.01','-0.01','123456789.99'])expect(decimal(paise(value))).toBe(value);
  });
});
