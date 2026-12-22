import { describe, expect, it } from 'vitest';
import {
  hashRecipient,
  isValidEmailAddress,
  normalizeRecipient,
  sanitizeErrorMessage,
} from '../src';

describe('Privacy helpers', () => {
  it('normalizes recipient email addresses consistently', () => {
    expect(normalizeRecipient('  User.Name@Vision71.EXAMPLE  ')).toBe(
      'user.name@vision71.example'
    );
  });

  it('validates email addresses and rejects CR/LF injection', () => {
    expect(isValidEmailAddress('qa@vision71.example')).toBe(true);
    expect(isValidEmailAddress('not-an-email')).toBe(false);
    expect(isValidEmailAddress('qa@vision71.example\r\nBcc: evil@example.com')).toBe(false);
    expect(isValidEmailAddress('')).toBe(false);
  });

  it('produces deterministic SHA-256 and HMAC-SHA256 hashes without exposing the email', () => {
    const email = 'Hassan@Vision71.example';
    const sha1 = hashRecipient(email);
    const sha2 = hashRecipient('  hassan@vision71.example ');
    expect(sha1).toBe(sha2);
    expect(sha1.startsWith('sha256:')).toBe(true);
    expect(sha1.toLowerCase()).not.toContain('hassan');

    const hmac1 = hashRecipient(email, 'secret-pepper');
    const hmac2 = hashRecipient('hassan@vision71.example', 'secret-pepper');
    const hmacOther = hashRecipient(email, 'different-pepper');
    expect(hmac1).toBe(hmac2);
    expect(hmac1).not.toBe(hmacOther);
    expect(hmac1.startsWith('hmac-sha256:')).toBe(true);
  });

  it('redacts raw email addresses and sensitive values from error messages', () => {
    const raw =
      'SMTP 550 User unknown for alice.smith@customer.example (reply-to: support@vision71.example)';
    const sanitized = sanitizeErrorMessage(raw, ['alice.smith@customer.example']);

    expect(sanitized).not.toContain('alice.smith@customer.example');
    expect(sanitized).not.toContain('support@vision71.example');
    expect(sanitized).toContain('[REDACTED]');
    expect(sanitized).toContain('[REDACTED_EMAIL]');
  });
});
