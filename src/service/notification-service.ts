import { randomUUID } from 'crypto';
import {
  classifyError,
  InvalidRecipientError,
  ValidationError,
} from '../errors';
import {
  hashRecipient,
  isValidEmailAddress,
  sanitizeErrorMessage,
} from '../privacy';
import { EmailProvider } from '../providers/types';
import {
  calculateBackoffDelayMs,
  defaultSleep,
  resolveRetryPolicy,
  RetryPolicy,
} from '../retry/policy';
import { NotificationStore } from '../stores/types';
import { TemplateRegistry } from '../templates/registry';
import {
  Logger,
  NotificationAttempt,
  NotificationRecord,
  SendEmailNotificationInput,
  SendNotificationResult,
} from '../types';

export interface NotificationServiceOptions {
  /** Email delivery provider (v1 supports Email only; provider interface is extensible). */
  provider: EmailProvider;
  /** Persistence adapter enforcing unique idempotency keys (e.g. MongoNotificationStore or InMemoryNotificationStore). */
  store: NotificationStore;
  /** Registry of email templates. */
  templates: TemplateRegistry;
  /** Default sender email address used when input.from is not provided. */
  defaultFrom: string;
  /**
   * Optional secret (pepper) for HMAC-SHA256 recipient hashing.
   * Recommended in shared/staging environments so recipient hashes cannot be rainbow-tabled.
   */
  recipientHashSecret?: string;
  /** Retry and bounded exponential backoff configuration. */
  retryPolicy?: Partial<RetryPolicy>;
  /** Optional structured logger (receives privacy-safe metadata only). */
  logger?: Logger;
  /** Optional custom sleep function (primarily for fast deterministic tests). */
  sleep?: (ms: number) => Promise<void>;
  /** Optional clock override (primarily for deterministic tests). */
  now?: () => Date;
  /** Optional ID generator override. */
  generateId?: () => string;
  /** Optional random number generator override for backoff jitter. */
  random?: () => number;
}

export class NotificationService {
  private readonly provider: EmailProvider;
  private readonly store: NotificationStore;
  private readonly templates: TemplateRegistry;
  private readonly defaultFrom: string;
  private readonly recipientHashSecret?: string;
  private readonly retryPolicy: RetryPolicy;
  private readonly logger?: Logger;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => Date;
  private readonly generateId: () => string;
  private readonly random: () => number;

  constructor(options: NotificationServiceOptions) {
    if (!isValidEmailAddress(options.defaultFrom)) {
      throw new ValidationError('NotificationService defaultFrom must be a valid email address.');
    }

    this.provider = options.provider;
    this.store = options.store;
    this.templates = options.templates;
    this.defaultFrom = options.defaultFrom.trim();
    this.recipientHashSecret = options.recipientHashSecret;
    this.retryPolicy = resolveRetryPolicy(options.retryPolicy);
    this.logger = options.logger;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? (() => new Date());
    this.generateId = options.generateId ?? (() => randomUUID());
    this.random = options.random ?? Math.random;
  }

  /**
   * Sends an email notification safely with:
   * - Atomic idempotency check (prevents duplicate sends for the same idempotencyKey)
   * - Strict template validation and HTML escaping
   * - Privacy-safe status & attempt persistence (hashed recipient, no raw PII/body stored)
   * - Transient vs. permanent failure classification with bounded exponential backoff
   */
  public async sendEmail(
    input: SendEmailNotificationInput
  ): Promise<SendNotificationResult> {
    if (!input.idempotencyKey || input.idempotencyKey.trim().length === 0) {
      throw new ValidationError('idempotencyKey must be a non-empty string.');
    }

    const idempotencyKey = input.idempotencyKey.trim();
    const recipientHash = hashRecipient(
      typeof input.to === 'string' ? input.to : '',
      this.recipientHashSecret
    );
    const createdAt = this.now();

    const initialRecord: NotificationRecord = {
      notificationId: this.generateId(),
      idempotencyKey,
      channel: 'email',
      templateId: input.templateId,
      recipientHash,
      status: 'PENDING',
      attemptCount: 0,
      maxAttempts: this.retryPolicy.maxAttempts,
      providerName: this.provider.name,
      attempts: [],
      metadata: input.metadata ? { ...input.metadata } : undefined,
      createdAt,
      updatedAt: createdAt,
    };

    const claimResult = await this.store.claim(initialRecord);
    if (!claimResult.acquired) {
      this.logger?.info('Duplicate notification prevented by idempotency key.', {
        notificationId: claimResult.existing.notificationId,
        idempotencyKey,
        status: claimResult.existing.status,
        templateId: claimResult.existing.templateId,
      });
      return {
        record: claimResult.existing,
        deduplicated: true,
      };
    }

    let record = claimResult.record;
    const sensitiveValues = [input.to, input.from, input.replyTo].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );

    // 1. Validate addresses and render template strictly before contacting provider.
    let renderedSubject: string;
    let renderedHtml: string;
    let renderedText: string;
    const fromAddress = (input.from ?? this.defaultFrom).trim();

    try {
      if (!isValidEmailAddress(input.to)) {
        throw new InvalidRecipientError('Recipient email address is invalid.');
      }
      if (!isValidEmailAddress(fromAddress)) {
        throw new ValidationError('Sender "from" email address is invalid.');
      }
      if (input.replyTo !== undefined && !isValidEmailAddress(input.replyTo)) {
        throw new ValidationError('Sender "replyTo" email address is invalid.');
      }

      const { template, rendered } = this.templates.render(
        input.templateId,
        input.variables ?? {}
      );
      record.templateVersion = template.version;
      renderedSubject = rendered.subject;
      renderedHtml = rendered.html;
      renderedText = rendered.text;
    } catch (error) {
      const classified = classifyError(error);
      const sanitizedMessage = sanitizeErrorMessage(classified.message, sensitiveValues);
      record = await this.store.update({
        ...record,
        status: 'FAILED',
        lastFailureType: 'permanent',
        lastErrorCode: classified.code,
        lastErrorMessage: sanitizedMessage,
        updatedAt: this.now(),
      });

      this.logger?.warn('Notification failed permanently before provider delivery.', {
        notificationId: record.notificationId,
        idempotencyKey: record.idempotencyKey,
        templateId: record.templateId,
        recipientHash: record.recipientHash,
        errorCode: classified.code,
      });

      return {
        record,
        deduplicated: false,
      };
    }

    // 2. Deliver via provider with bounded exponential backoff for transient failures.
    for (let attemptNumber = 1; attemptNumber <= this.retryPolicy.maxAttempts; attemptNumber += 1) {
      const attemptStartedAt = this.now();
      record = await this.store.update({
        ...record,
        status: attemptNumber === 1 ? 'SENDING' : 'RETRYING',
        updatedAt: attemptStartedAt,
      });

      try {
        const providerResult = await this.provider.send({
          notificationId: record.notificationId,
          idempotencyKey: record.idempotencyKey,
          from: fromAddress,
          to: input.to.trim(),
          replyTo: input.replyTo?.trim(),
          subject: renderedSubject,
          html: renderedHtml,
          text: renderedText,
        });

        const attemptFinishedAt = this.now();
        const successAttempt: NotificationAttempt = {
          attemptNumber,
          startedAt: attemptStartedAt,
          finishedAt: attemptFinishedAt,
          outcome: 'success',
          providerMessageId: providerResult.providerMessageId,
        };

        record = await this.store.update({
          ...record,
          status: 'SENT',
          attemptCount: attemptNumber,
          providerMessageId: providerResult.providerMessageId,
          lastFailureType: undefined,
          lastErrorCode: undefined,
          lastErrorMessage: undefined,
          attempts: [...record.attempts, successAttempt],
          sentAt: providerResult.acceptedAt,
          updatedAt: attemptFinishedAt,
        });

        this.logger?.info('Notification sent successfully.', {
          notificationId: record.notificationId,
          idempotencyKey: record.idempotencyKey,
          templateId: record.templateId,
          recipientHash: record.recipientHash,
          attemptCount: record.attemptCount,
          providerMessageId: record.providerMessageId,
        });

        return {
          record,
          deduplicated: false,
        };
      } catch (error) {
        const attemptFinishedAt = this.now();
        const classified = classifyError(error);
        const sanitizedMessage = sanitizeErrorMessage(
          classified.message,
          sensitiveValues
        );

        const failedAttempt: NotificationAttempt = {
          attemptNumber,
          startedAt: attemptStartedAt,
          finishedAt: attemptFinishedAt,
          outcome: 'failure',
          failureType: classified.failureType,
          errorCode: classified.code,
          errorMessage: sanitizedMessage,
        };

        const hasRemainingAttempts = attemptNumber < this.retryPolicy.maxAttempts;
        const willRetry =
          classified.failureType === 'transient' && hasRemainingAttempts;

        record = await this.store.update({
          ...record,
          status: willRetry ? 'RETRYING' : 'FAILED',
          attemptCount: attemptNumber,
          lastFailureType: classified.failureType,
          lastErrorCode: classified.code,
          lastErrorMessage: sanitizedMessage,
          attempts: [...record.attempts, failedAttempt],
          updatedAt: attemptFinishedAt,
        });

        if (willRetry) {
          const delayMs = calculateBackoffDelayMs(
            attemptNumber,
            this.retryPolicy,
            this.random
          );
          this.logger?.warn('Transient notification failure; scheduling retry.', {
            notificationId: record.notificationId,
            idempotencyKey: record.idempotencyKey,
            attemptNumber,
            maxAttempts: this.retryPolicy.maxAttempts,
            delayMs,
            errorCode: classified.code,
          });
          await this.sleep(delayMs);
          continue;
        }

        this.logger?.error('Notification failed permanently or exhausted retries.', {
          notificationId: record.notificationId,
          idempotencyKey: record.idempotencyKey,
          templateId: record.templateId,
          recipientHash: record.recipientHash,
          attemptCount: record.attemptCount,
          failureType: classified.failureType,
          errorCode: classified.code,
        });

        return {
          record,
          deduplicated: false,
        };
      }
    }

    return {
      record,
      deduplicated: false,
    };
  }

  public async getStatusByIdempotencyKey(
    idempotencyKey: string
  ): Promise<NotificationRecord | null> {
    return this.store.getByIdempotencyKey(idempotencyKey);
  }

  public async getStatusById(
    notificationId: string
  ): Promise<NotificationRecord | null> {
    return this.store.getById(notificationId);
  }
}
