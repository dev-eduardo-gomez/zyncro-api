import type { ReminderDelivery } from '../models/reminder-delivery.js';
import type { ReminderRange } from '../models/reminder.js';
import { buildReminderEmail } from './build-reminder-email.js';

const delivery = (range: ReminderRange): ReminderDelivery => ({
  reminderId: 'reminder-1',
  range,
  sentAt: null,
  invoiceStatus: 'PENDING',
  folio: 1042,
  dueDate: '2026-11-15',
  balance: '1160.00',
  currency: 'MXN',
  customerName: 'Acme Logistics',
  customerEmail: 'billing@acme.example',
});

describe('buildReminderEmail(delivery), solved rung by rung from top to bottom', () => {
  describe('rung 1: return an object whose "to" is delivery.customerEmail', () => {
    it('addresses the email to the customer contact email', () => {
      expect(buildReminderEmail(delivery('T_MINUS_5')).to).toBe(
        'billing@acme.example',
      );
    });
  });

  describe('rung 2: pick the subject by delivery.range, with the folio after "Invoice #"', () => {
    it.each<[ReminderRange, string]>([
      ['T_MINUS_5', 'Invoice #1042 is due in 5 days'],
      ['T_MINUS_2', 'Invoice #1042 is due in 2 days'],
      ['T_0', 'Invoice #1042 is due today'],
      ['T_PLUS_3', 'Invoice #1042 is 3 days overdue'],
      ['T_PLUS_7', 'Invoice #1042 is 7 days overdue'],
    ])('uses the %s subject "%s"', (range, subject) => {
      expect(buildReminderEmail(delivery(range)).subject).toBe(subject);
    });
  });

  describe('rung 3: write a text that names the customer, the folio, the due date and the balance with its currency', () => {
    it('includes every fact the customer needs to pay', () => {
      const { text } = buildReminderEmail(delivery('T_MINUS_2'));

      expect(text).toContain('Acme Logistics');
      expect(text).toContain('#1042');
      expect(text).toContain('2026-11-15');
      expect(text).toContain('1160.00 MXN');
    });
  });
});
