import { describe, expect, it } from 'vitest';
import {
  InMemoryNotificationStore,
  Logger,
  NotificationService,
  ProviderError,
  SimulatedEmailProvider,
  TemplateRegistry,
  ValidationError,
} from '../src';
import { exampleEmailTemplates } from '../examples/templates';

function createTestHarness(options?: {
  provider?: SimulatedEmailProvider;
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
}) {
  const store = new InMemoryNotificationStore();
  const provider = options?.provider ?? new SimulatedEmailProvider();
  const templates = new TemplateRegistry(exampleEmailTemplates);
  const sleepCalls: number[] = [];
  const logEntries: Array<{
    level: string;
    message: string;
    context?: Record<string, unknown>;
  }> = [];

  const logger: Logger = {
    info(message, context) {
      logEntries.push({ level: 'info', message, context });
    },
    warn(message, context) {
      logEntries.push({ level: 'warn', message, context });
    },
    error(message, context) {
      logEntries.push({ level: 'error', message, context });
    },
  };

  const service = new NotificationService({
    provider,
    store,
    templates,
    defaultFrom: 'no-reply@sandbox.vision71.example',
    recipientHashSecret: 'test-pepper',
    retryPolicy: {
      maxAttempts: options?.maxAttempts ?? 3,
      initialDelayMs: options?.initialDelayMs ?? 100,
      backoffMultiplier: 2,
      maxDelayMs: options?.maxDelayMs ?? 250,
      jitterRatio: 0,
    },
    logger,
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
  });

  return { service, store, provider, sleepCalls, logEntries };
}

describe('NotificationService', () => {
  it('sends an email using a template and records status and attempt history', async () => {
    const { service, provider, store } = createTestHarness();

    const result = await service.sendEmail({
      idempotencyKey: 'welcome:user-1',
      to: 'qa-user@vision71.example',
      templateId: 'welcome-email',
      variables: {
        productName: 'Vision71',
        userName: 'Hassan',
        workspaceName: 'Engineering',
        dashboardUrl: 'https://sandbox.vision71.example/dashboard',
      },
      metadata: { source: 'unit-test' },
    });

    expect(result.deduplicated).toBe(false);
    expect(result.record.status).toBe('SENT');
    expect(result.record.channel).toBe('email');
    expect(result.record.templateId).toBe('welcome-email');
    expect(result.record.templateVersion).toBe('1.1.0');
    expect(result.record.attemptCount).toBe(1);
    expect(result.record.attempts).toHaveLength(1);
    expect(result.record.attempts[0].outcome).toBe('success');
    expect(result.record.providerMessageId).toBe('sim-msg-1');
    expect(result.record.sentAt).toBeInstanceOf(Date);

    expect(provider.sentMessages).toHaveLength(1);
    expect(provider.sentMessages[0].payload.subject).toBe('Welcome to Vision71, Hassan!');

    const persisted = await store.getByIdempotencyKey('welcome:user-1');
    expect(persisted?.status).toBe('SENT');
  });

  it('prevents duplicate sends sequentially and concurrently for the same idempotencyKey', async () => {
    const { service, provider } = createTestHarness();

    const input = {
      idempotencyKey: 'order:ord-100',
      to: 'qa-user@vision71.example',
      templateId: 'order-confirmation',
      variables: {
        customer: { firstName: 'Haroon' },
        order: { number: 'ORD-100', totalFormatted: '$25.00' },
      },
    };

    // Concurrent calls
    const [r1, r2] = await Promise.all([
      service.sendEmail(input),
      service.sendEmail(input),
    ]);
    // Subsequent sequential call
    const r3 = await service.sendEmail(input);

    const nonDeduplicated = [r1, r2, r3].filter((r) => !r.deduplicated);
    const deduplicated = [r1, r2, r3].filter((r) => r.deduplicated);

    expect(nonDeduplicated).toHaveLength(1);
    expect(deduplicated).toHaveLength(2);
    expect(provider.sentMessages).toHaveLength(1);
    expect(provider.receivedAttempts).toHaveLength(1);
  });

  it('retries transient failures with bounded exponential backoff and succeeds on recovery', async () => {
    const provider = new SimulatedEmailProvider({
      transientFailuresBeforeSuccess: 2,
    });
    const { service, sleepCalls } = createTestHarness({
      provider,
      maxAttempts: 4,
      initialDelayMs: 100,
      maxDelayMs: 150,
    });

    const result = await service.sendEmail({
      idempotencyKey: 'retry-success-1',
      to: 'qa-user@vision71.example',
      templateId: 'password-reset',
      variables: {
        productName: 'Vision71',
        userName: 'Hassan',
        expiresInMinutes: 15,
        resetUrl: 'https://sandbox.vision71.example/reset/abc',
      },
    });

    expect(result.record.status).toBe('SENT');
    expect(result.record.attemptCount).toBe(3);
    expect(result.record.attempts).toHaveLength(3);
    expect(result.record.attempts[0].outcome).toBe('failure');
    expect(result.record.attempts[0].failureType).toBe('transient');
    expect(result.record.attempts[1].outcome).toBe('failure');
    expect(result.record.attempts[2].outcome).toBe('success');
    expect(result.record.lastErrorCode).toBeUndefined();

    // 1st retry: 100ms, 2nd retry: min(200, 150) = 150ms
    expect(sleepCalls).toEqual([100, 150]);
    expect(provider.sentMessages).toHaveLength(1);
  });

  it('records FAILED when transient failures exhaust maxAttempts', async () => {
    const provider = new SimulatedEmailProvider({
      alwaysFail: {
        failureType: 'transient',
        code: 'RATE_LIMITED',
        statusCode: 429,
        message: 'Too many requests',
      },
    });
    const { service, sleepCalls } = createTestHarness({
      provider,
      maxAttempts: 3,
      initialDelayMs: 50,
      maxDelayMs: 500,
    });

    const result = await service.sendEmail({
      idempotencyKey: 'retry-exhausted-1',
      to: 'qa-user@vision71.example',
      templateId: 'password-reset',
      variables: {
        productName: 'Vision71',
        userName: 'Hassan',
        expiresInMinutes: 15,
        resetUrl: 'https://sandbox.vision71.example/reset/abc',
      },
    });

    expect(result.record.status).toBe('FAILED');
    expect(result.record.attemptCount).toBe(3);
    expect(result.record.lastFailureType).toBe('transient');
    expect(result.record.lastErrorCode).toBe('RATE_LIMITED');
    expect(result.record.attempts).toHaveLength(3);
    expect(sleepCalls).toEqual([50, 100]);
  });

  it('stops immediately without retrying on permanent provider failures', async () => {
    const provider = new SimulatedEmailProvider({
      alwaysFail: {
        failureType: 'permanent',
        code: 'MAILBOX_REJECTED',
        statusCode: 400,
        message: 'Recipient rejected by provider',
      },
    });
    const { service, sleepCalls } = createTestHarness({
      provider,
      maxAttempts: 3,
    });

    const result = await service.sendEmail({
      idempotencyKey: 'permanent-fail-1',
      to: 'qa-user@vision71.example',
      templateId: 'password-reset',
      variables: {
        productName: 'Vision71',
        userName: 'Hassan',
        expiresInMinutes: 15,
        resetUrl: 'https://sandbox.vision71.example/reset/abc',
      },
    });

    expect(result.record.status).toBe('FAILED');
    expect(result.record.attemptCount).toBe(1);
    expect(result.record.lastFailureType).toBe('permanent');
    expect(result.record.lastErrorCode).toBe('MAILBOX_REJECTED');
    expect(result.record.attempts).toHaveLength(1);
    expect(sleepCalls).toEqual([]);
    expect(provider.receivedAttempts).toHaveLength(1);
  });

  it('fails permanently without calling the provider when template variables are missing', async () => {
    const { service, provider, sleepCalls } = createTestHarness();

    const result = await service.sendEmail({
      idempotencyKey: 'missing-var-1',
      to: 'qa-user@vision71.example',
      templateId: 'welcome-email',
      variables: {
        productName: 'Vision71',
        // userName, workspaceName, dashboardUrl missing
      },
    });

    expect(result.record.status).toBe('FAILED');
    expect(result.record.lastFailureType).toBe('permanent');
    expect(result.record.lastErrorCode).toBe('TEMPLATE_RENDER_ERROR');
    expect(result.record.attemptCount).toBe(0);
    expect(provider.receivedAttempts).toHaveLength(0);
    expect(sleepCalls).toEqual([]);
  });

  it('fails permanently without calling the provider for unknown template or invalid recipient', async () => {
    const { service, provider } = createTestHarness();

    const unknownTemplate = await service.sendEmail({
      idempotencyKey: 'unknown-tpl-1',
      to: 'qa-user@vision71.example',
      templateId: 'does-not-exist',
      variables: {},
    });
    expect(unknownTemplate.record.status).toBe('FAILED');
    expect(unknownTemplate.record.lastErrorCode).toBe('TEMPLATE_NOT_FOUND');

    const invalidRecipient = await service.sendEmail({
      idempotencyKey: 'invalid-rcpt-1',
      to: 'not-a-valid-email',
      templateId: 'welcome-email',
      variables: {
        productName: 'Vision71',
        userName: 'Hassan',
        workspaceName: 'Eng',
        dashboardUrl: 'https://sandbox.vision71.example',
      },
    });
    expect(invalidRecipient.record.status).toBe('FAILED');
    expect(invalidRecipient.record.lastErrorCode).toBe('INVALID_RECIPIENT');
    expect(provider.receivedAttempts).toHaveLength(0);
  });

  it('rejects empty idempotencyKey with ValidationError', async () => {
    const { service } = createTestHarness();
    await expect(
      service.sendEmail({
        idempotencyKey: '   ',
        to: 'qa-user@vision71.example',
        templateId: 'welcome-email',
        variables: {},
      })
    ).rejects.toThrow(ValidationError);
  });

  it('never stores raw recipient email or rendered content in records or logs (even on provider error)', async () => {
    const sensitiveEmail = 'private.customer@secret-domain.example';
    const secretToken = 'SUPER_SECRET_RESET_TOKEN_9999';

    const provider = new SimulatedEmailProvider({
      handler: () => {
        throw new ProviderError(
          `Provider rejected delivery to ${sensitiveEmail} with code 400`,
          {
            failureType: 'permanent',
            code: 'PROVIDER_REJECTED',
            statusCode: 400,
          }
        );
      },
    });

    const { service, store, logEntries } = createTestHarness({ provider });

    await service.sendEmail({
      idempotencyKey: 'privacy-check-1',
      to: sensitiveEmail,
      templateId: 'password-reset',
      variables: {
        productName: 'Vision71',
        userName: 'Confidential User',
        expiresInMinutes: 10,
        resetUrl: `https://sandbox.vision71.example/reset/${secretToken}`,
      },
    });

    const storedRecord = await store.getByIdempotencyKey('privacy-check-1');
    const serializedRecord = JSON.stringify(storedRecord);
    const serializedLogs = JSON.stringify(logEntries);

    expect(storedRecord?.recipientHash.startsWith('hmac-sha256:')).toBe(true);
    expect(serializedRecord).not.toContain(sensitiveEmail);
    expect(serializedRecord).not.toContain(secretToken);
    expect(serializedRecord).not.toContain('Confidential User');
    expect(serializedRecord).not.toContain('Reset your Vision71 password');

    expect(serializedLogs).not.toContain(sensitiveEmail);
    expect(serializedLogs).not.toContain(secretToken);
    expect(serializedLogs).not.toContain('Confidential User');
  });
});
