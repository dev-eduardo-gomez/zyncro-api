import type { AuditEventContent } from '../models/audit-event.js';

const EXCLUDED_KEYS = ['sequence', 'hash'];
const canonicalize = (value: unknown): unknown => {
  if (value === null) return null;
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }

  return value;
};
export const canonicalizeAuditEvent = (event: AuditEventContent): string => {
  const content = Object.fromEntries(
    Object.entries(event).filter(([key]) => !EXCLUDED_KEYS.includes(key)),
  );

  return JSON.stringify(canonicalize(content));
};
