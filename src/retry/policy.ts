import { ValidationError } from '../errors';

export interface RetryPolicy {
  /** Maximum total delivery attempts (initial attempt + retries). Must be >= 1. */
  maxAttempts: number;
  /** Delay before the first retry in milliseconds. */
  initialDelayMs: number;
  /** Exponential multiplier applied per retry attempt. */
  backoffMultiplier: number;
  /** Upper bound on retry delay in milliseconds. */
  maxDelayMs: number;
  /**
   * Optional jitter ratio in [0, 1] applied to reduce retry storms.
   * For example, 0.1 adds +/-10% bounded by maxDelayMs. Set to 0 for deterministic delays.
   */
  jitterRatio: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  initialDelayMs: 250,
  backoffMultiplier: 2,
  maxDelayMs: 5000,
  jitterRatio: 0.1,
};

export function resolveRetryPolicy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  const policy: RetryPolicy = {
    ...DEFAULT_RETRY_POLICY,
    ...overrides,
  };

  if (!Number.isInteger(policy.maxAttempts) || policy.maxAttempts < 1) {
    throw new ValidationError('retryPolicy.maxAttempts must be an integer >= 1.');
  }
  if (policy.initialDelayMs < 0 || !Number.isFinite(policy.initialDelayMs)) {
    throw new ValidationError('retryPolicy.initialDelayMs must be a non-negative finite number.');
  }
  if (policy.backoffMultiplier < 1 || !Number.isFinite(policy.backoffMultiplier)) {
    throw new ValidationError('retryPolicy.backoffMultiplier must be >= 1.');
  }
  if (policy.maxDelayMs < policy.initialDelayMs || !Number.isFinite(policy.maxDelayMs)) {
    throw new ValidationError('retryPolicy.maxDelayMs must be >= initialDelayMs.');
  }
  if (policy.jitterRatio < 0 || policy.jitterRatio > 1 || !Number.isFinite(policy.jitterRatio)) {
    throw new ValidationError('retryPolicy.jitterRatio must be between 0 and 1.');
  }

  return policy;
}

/**
 * Computes the bounded exponential backoff delay before the next retry.
 * `failedAttemptNumber` is 1-based (1 means the first attempt just failed).
 */
export function calculateBackoffDelayMs(
  failedAttemptNumber: number,
  policy: RetryPolicy,
  randomFn: () => number = Math.random
): number {
  const exponent = Math.max(0, failedAttemptNumber - 1);
  const rawDelay = policy.initialDelayMs * Math.pow(policy.backoffMultiplier, exponent);
  const boundedDelay = Math.min(rawDelay, policy.maxDelayMs);

  if (policy.jitterRatio === 0 || boundedDelay === 0) {
    return Math.round(boundedDelay);
  }

  const jitterSpan = boundedDelay * policy.jitterRatio;
  const jitterOffset = (randomFn() * 2 - 1) * jitterSpan;
  const withJitter = Math.max(0, Math.min(policy.maxDelayMs, boundedDelay + jitterOffset));
  return Math.round(withJitter);
}

export function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}
