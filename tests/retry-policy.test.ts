import { describe, expect, it } from 'vitest';
import {
  calculateBackoffDelayMs,
  resolveRetryPolicy,
  ValidationError,
} from '../src';

describe('Retry policy & bounded exponential backoff', () => {
  it('computes exponential backoff bounded by maxDelayMs when jitter is 0', () => {
    const policy = resolveRetryPolicy({
      maxAttempts: 5,
      initialDelayMs: 100,
      backoffMultiplier: 2,
      maxDelayMs: 350,
      jitterRatio: 0,
    });

    expect(calculateBackoffDelayMs(1, policy)).toBe(100);
    expect(calculateBackoffDelayMs(2, policy)).toBe(200);
    expect(calculateBackoffDelayMs(3, policy)).toBe(350);
    expect(calculateBackoffDelayMs(4, policy)).toBe(350);
  });

  it('keeps jittered delays within [0, maxDelayMs]', () => {
    const policy = resolveRetryPolicy({
      initialDelayMs: 200,
      backoffMultiplier: 2,
      maxDelayMs: 500,
      jitterRatio: 0.2,
    });

    const minJitter = calculateBackoffDelayMs(1, policy, () => 0);
    const maxJitter = calculateBackoffDelayMs(1, policy, () => 1);
    const cappedMax = calculateBackoffDelayMs(5, policy, () => 1);

    expect(minJitter).toBe(160);
    expect(maxJitter).toBe(240);
    expect(cappedMax).toBeLessThanOrEqual(500);
  });

  it('rejects invalid retry policy configurations', () => {
    expect(() => resolveRetryPolicy({ maxAttempts: 0 })).toThrow(ValidationError);
    expect(() => resolveRetryPolicy({ backoffMultiplier: 0.5 })).toThrow(ValidationError);
    expect(() =>
      resolveRetryPolicy({ initialDelayMs: 500, maxDelayMs: 100 })
    ).toThrow(ValidationError);
    expect(() => resolveRetryPolicy({ jitterRatio: 1.5 })).toThrow(ValidationError);
  });
});
