import { ProviderError } from '../errors';
import { FailureType } from '../types';
import { EmailPayload, EmailProvider, ProviderSendResult } from './types';

export interface SimulatedFailureConfig {
  failureType: FailureType;
  code?: string;
  message?: string;
  statusCode?: number;
}

export interface SimulatedEmailProviderOptions {
  /** Provider name recorded in audit logs. Defaults to "simulated-email". */
  name?: string;
  /**
   * Number of initial transient failures per idempotencyKey before succeeding.
   * Useful for testing and demonstrating retry recovery.
   */
  transientFailuresBeforeSuccess?: number;
  /** Optional permanent or transient failure returned on every attempt. */
  alwaysFail?: SimulatedFailureConfig;
  /** Optional custom handler for fine-grained test scenarios. */
  handler?: (
    payload: EmailPayload,
    attemptForKey: number
  ) => Promise<ProviderSendResult> | ProviderSendResult;
}

export interface SimulatedSentMessage {
  providerMessageId: string;
  acceptedAt: Date;
  payload: EmailPayload;
}

/**
 * In-memory simulated email provider for automated tests and offline sample runs.
 * Sends no external network requests and delivers nothing to real recipients.
 */
export class SimulatedEmailProvider implements EmailProvider {
  public readonly name: string;
  public readonly channel = 'email' as const;

  public readonly sentMessages: SimulatedSentMessage[] = [];
  public readonly receivedAttempts: EmailPayload[] = [];

  private readonly attemptsByKey = new Map<string, number>();
  private readonly transientFailuresBeforeSuccess: number;
  private readonly alwaysFail?: SimulatedFailureConfig;
  private readonly handler?: SimulatedEmailProviderOptions['handler'];
  private messageCounter = 0;

  constructor(options: SimulatedEmailProviderOptions = {}) {
    this.name = options.name ?? 'simulated-email';
    this.transientFailuresBeforeSuccess =
      options.transientFailuresBeforeSuccess ?? 0;
    this.alwaysFail = options.alwaysFail;
    this.handler = options.handler;
  }

  public async send(payload: EmailPayload): Promise<ProviderSendResult> {
    this.receivedAttempts.push({ ...payload });

    const attemptForKey = (this.attemptsByKey.get(payload.idempotencyKey) ?? 0) + 1;
    this.attemptsByKey.set(payload.idempotencyKey, attemptForKey);

    if (this.handler) {
      const result = await this.handler(payload, attemptForKey);
      this.sentMessages.push({
        providerMessageId: result.providerMessageId,
        acceptedAt: result.acceptedAt,
        payload: { ...payload },
      });
      return result;
    }

    if (this.alwaysFail) {
      throw new ProviderError(
        this.alwaysFail.message ?? `Simulated ${this.alwaysFail.failureType} provider failure.`,
        {
          failureType: this.alwaysFail.failureType,
          code: this.alwaysFail.code,
          statusCode: this.alwaysFail.statusCode,
        }
      );
    }

    if (attemptForKey <= this.transientFailuresBeforeSuccess) {
      throw new ProviderError(
        `Simulated transient provider outage (attempt ${attemptForKey}).`,
        {
          failureType: 'transient',
          code: 'SIMULATED_SERVICE_UNAVAILABLE',
          statusCode: 503,
        }
      );
    }

    this.messageCounter += 1;
    const result: ProviderSendResult = {
      providerMessageId: `sim-msg-${this.messageCounter}`,
      acceptedAt: new Date(),
    };

    this.sentMessages.push({
      providerMessageId: result.providerMessageId,
      acceptedAt: result.acceptedAt,
      payload: { ...payload },
    });

    return result;
  }

  public reset(): void {
    this.sentMessages.length = 0;
    this.receivedAttempts.length = 0;
    this.attemptsByKey.clear();
    this.messageCounter = 0;
  }
}
