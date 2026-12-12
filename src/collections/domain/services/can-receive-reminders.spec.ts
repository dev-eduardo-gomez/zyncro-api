import { canReceiveReminders } from './can-receive-reminders.js';

describe('canReceiveReminders', () => {
  it.each(['PENDING', 'OVERDUE'] as const)('is true for %s', (status) => {
    expect(canReceiveReminders(status)).toBe(true);
  });

  it.each(['PAID', 'CANCELLED', 'DISPUTED'] as const)(
    'is false for %s',
    (status) => {
      expect(canReceiveReminders(status)).toBe(false);
    },
  );
});
