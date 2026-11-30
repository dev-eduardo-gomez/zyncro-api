import { createHash } from 'node:crypto';
import type { AuditEventContent } from '../models/audit-event.js';
import { canonicalizeAuditEvent } from './canonicalize-audit-event.js';

export const hashAuditEvent = (event: AuditEventContent): string =>
  createHash('sha256')
    .update(event.prevHash + canonicalizeAuditEvent(event), 'utf8')
    .digest('hex');
