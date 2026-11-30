import { ValidateBy, type ValidationOptions } from 'class-validator';

export const encodeAuditEventCursor = (sequence: number): string =>
  Buffer.from(JSON.stringify({ sequence })).toString('base64url');

export const decodeAuditEventCursor = (cursor: string): number | null => {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (typeof payload !== 'object' || payload === null) return null;
    const { sequence } = payload as { sequence?: unknown };
    return typeof sequence === 'number' &&
      Number.isSafeInteger(sequence) &&
      sequence > 0
      ? sequence
      : null;
  } catch {
    return null;
  }
};

export const IsAuditEventCursor = (options?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'isAuditEventCursor',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && decodeAuditEventCursor(value) !== null,
        defaultMessage: () =>
          'cursor must be the nextCursor of a previous page',
      },
    },
    options,
  );
