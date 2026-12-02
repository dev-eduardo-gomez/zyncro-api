import { deriveInvoiceStatus } from '../../../invoices/domain/services/derive-invoice-status.js';
import { reminderRangeFor } from './reminder-range-for.js';

describe('reminderRangeFor', () => {
  const today = '2026-11-10';

  it.each([
    ['2026-11-15', 'T_MINUS_5'],
    ['2026-11-12', 'T_MINUS_2'],
    ['2026-11-10', 'T_0'],
    ['2026-11-07', 'T_PLUS_3'],
    ['2026-11-03', 'T_PLUS_7'],
  ])('a due date of %s is %s', (dueDate, range) => {
    expect(reminderRangeFor(dueDate, today)).toBe(range);
  });

  it.each([
    '2026-11-16',
    '2026-11-14',
    '2026-11-11',
    '2026-11-09',
    '2026-11-02',
  ])('is null for a due date of %s, which is on no reminder day', (dueDate) => {
    expect(reminderRangeFor(dueDate, today)).toBeNull();
  });

  it('counts calendar days across a month boundary', () => {
    expect(reminderRangeFor('2026-12-03', '2026-11-28')).toBe('T_MINUS_5');
  });

  it('counts calendar days across a year boundary', () => {
    expect(reminderRangeFor('2027-01-02', '2026-12-31')).toBe('T_MINUS_2');
    expect(reminderRangeFor('2026-12-28', '2027-01-04')).toBe('T_PLUS_7');
  });

  it('sends T_MINUS_5 on the same day the invoice turns DUE_SOON', () => {
    const invoice = {
      status: 'PENDING' as const,
      dueDate: '2026-11-15',
      total: '1160.00',
      balance: '1160.00',
    };

    expect(deriveInvoiceStatus(invoice, today)).toBe('DUE_SOON');
    expect(reminderRangeFor(invoice.dueDate, today)).toBe('T_MINUS_5');
  });
});
