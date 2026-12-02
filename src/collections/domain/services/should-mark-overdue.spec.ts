import { shouldMarkOverdue } from './should-mark-overdue.js';

describe('shouldMarkOverdue', () => {
  const today = '2026-11-10';

  it('is true for a pending invoice due yesterday', () => {
    expect(
      shouldMarkOverdue({ status: 'PENDING', dueDate: '2026-11-09' }, today),
    ).toBe(true);
  });

  it('is false for a pending invoice due today', () => {
    expect(
      shouldMarkOverdue({ status: 'PENDING', dueDate: today }, today),
    ).toBe(false);
  });

  it('is false for a pending invoice due tomorrow', () => {
    expect(
      shouldMarkOverdue({ status: 'PENDING', dueDate: '2026-11-11' }, today),
    ).toBe(false);
  });

  it.each(['OVERDUE', 'PAID', 'CANCELLED', 'DISPUTED'] as const)(
    'is false for a past-due %s invoice',
    (status) => {
      expect(shouldMarkOverdue({ status, dueDate: '2026-11-01' }, today)).toBe(
        false,
      );
    },
  );
});
