export type NotificationChannel = 'email';

export type NotificationStatus =
  | 'PENDING'
  | 'SENDING'
  | 'RETRYING'
  | 'SENT'
  | 'FAILED';

export type FailureType = 'transient' | 'permanent';

export interface NotificationAttempt {
  attemptNumber: number;
  startedAt: Date;
  finishedAt: Date;
  outcome: 'success' | 'failure';
  providerMessageId?: string;
  failureType?: FailureType;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Privacy-safe notification record persisted in storage.
 * Raw recipient addresses and rendered message content are intentionally excluded.
 */
export interface NotificationRecord {
  notificationId: string;
  idempotencyKey: string;
  channel: NotificationChannel;
  templateId: string;
  templateVersion?: string;
  recipientHash: string;
  status: NotificationStatus;
  attemptCount: number;
  maxAttempts: number;
  providerName?: string;
  providerMessageId?: string;
  lastFailureType?: FailureType;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  attempts: NotificationAttempt[];
  metadata?: Record<string, string | number | boolean>;
  createdAt: Date;
  updatedAt: Date;
  sentAt?: Date;
}

export interface SendEmailNotificationInput {
  /** Unique key per logical notification to prevent duplicate sends. */
  idempotencyKey: string;
  /** Recipient email address (hashed before storage; never persisted raw). */
  to: string;
  /** Registered template identifier. */
  templateId: string;
  /** Variables used to render the template. */
  variables: Record<string, unknown>;
  /** Optional sender override; falls back to service defaultFrom. */
  from?: string;
  /** Optional reply-to email address. */
  replyTo?: string;
  /** Optional non-PII metadata (e.g., correlationId, tenantId, orderId). */
  metadata?: Record<string, string | number | boolean>;
}

export interface SendNotificationResult {
  record: NotificationRecord;
  /** True when the send was skipped because a record with this idempotencyKey already existed. */
  deduplicated: boolean;
}

export interface Logger {
  debug?(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}
