import type { SmsDeliveryStatus } from '../sms-provider.js';

const DELIVERED = new Set(['delivered', 'delivrd', 'delivered_to_handset', 'success']);
const FAILED = new Set([
  'failed',
  'undelivered',
  'undeliv',
  'undeliverable',
  'rejected',
  'rejectd',
  'expired',
  'error',
]);
const SENT = new Set(['sent', 'enroute', 'submitted', 'pending', 'accepted', 'queued', 'sending']);

/** Maps the many provider spellings (SMPP DLR states, Infobip groups, Twilio statuses) to ours. */
export function normaliseDeliveryStatus(raw: string | undefined): SmsDeliveryStatus | undefined {
  if (raw === undefined) return undefined;
  const key = raw.trim().toLowerCase();
  if (DELIVERED.has(key)) return 'delivered';
  if (FAILED.has(key)) return 'failed';
  if (SENT.has(key)) return 'sent';
  return undefined;
}

/** Accepts a single report object or an array/`results`/`messages` wrapper. */
export function reportItems(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (typeof payload !== 'object' || payload === null) return [];
  const record = payload as Record<string, unknown>;
  for (const key of ['results', 'messages', 'reports', 'Data']) {
    const nested = record[key];
    if (Array.isArray(nested)) return nested;
  }
  return [payload];
}
