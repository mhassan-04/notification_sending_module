import { createHash, createHmac } from 'crypto';

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SIMPLE_EMAIL_VALIDATION = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalizes a recipient identifier before hashing so equivalent email addresses
 * (e.g. different casing or surrounding whitespace) produce the same hash.
 */
export function normalizeRecipient(recipient: string): string {
  return recipient.trim().toLowerCase();
}

/**
 * Basic structural validation for an email address.
 * Rejects control characters (CR/LF) to prevent header injection.
 */
export function isValidEmailAddress(email: string): boolean {
  if (typeof email !== 'string') {
    return false;
  }
  if (/[\r\n]/.test(email)) {
    return false;
  }
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > 254) {
    return false;
  }
  return SIMPLE_EMAIL_VALIDATION.test(trimmed);
}

/**
 * Produces a deterministic, one-way hash of a recipient address for privacy-safe storage.
 * Uses HMAC-SHA256 when a hashSecret (pepper) is provided; otherwise falls back to SHA-256.
 */
export function hashRecipient(recipient: string, hashSecret?: string): string {
  const normalized = normalizeRecipient(recipient);
  if (hashSecret && hashSecret.length > 0) {
    const digest = createHmac('sha256', hashSecret).update(normalized).digest('hex');
    return `hmac-sha256:${digest}`;
  }
  const digest = createHash('sha256').update(normalized).digest('hex');
  return `sha256:${digest}`;
}

/**
 * Redacts email addresses and any explicitly supplied sensitive values from error messages
 * or log strings so raw recipient PII is never persisted.
 */
export function sanitizeErrorMessage(
  message: string,
  sensitiveValues: string[] = []
): string {
  let sanitized = message;

  for (const value of sensitiveValues) {
    if (!value) continue;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    sanitized = sanitized.replace(new RegExp(escaped, 'gi'), '[REDACTED]');
  }

  sanitized = sanitized.replace(EMAIL_PATTERN, '[REDACTED_EMAIL]');

  // Bound length so oversized provider responses do not bloat storage records.
  if (sanitized.length > 500) {
    sanitized = `${sanitized.slice(0, 497)}...`;
  }

  return sanitized;
}
