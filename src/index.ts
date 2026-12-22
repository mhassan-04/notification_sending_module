export {
  NotificationChannel,
  NotificationStatus,
  FailureType,
  NotificationAttempt,
  NotificationRecord,
  SendEmailNotificationInput,
  SendNotificationResult,
  Logger,
} from './types';

export {
  NotificationError,
  NotificationErrorOptions,
  TemplateNotFoundError,
  TemplateRenderError,
  InvalidRecipientError,
  ValidationError,
  ProviderError,
  ClassifiedError,
  classifyError,
} from './errors';

export {
  normalizeRecipient,
  isValidEmailAddress,
  hashRecipient,
  sanitizeErrorMessage,
} from './privacy';

export { EmailTemplate, RenderedEmail } from './templates/types';
export {
  EmailBrandingOptions,
  EmailLayoutOptions,
  buildEmailLayoutHtml,
  buildVision71EmailHtml,
} from './templates/layout';
export {
  escapeHtml,
  extractPlaceholders,
  renderEmailTemplate,
} from './templates/renderer';
export { TemplateRegistry } from './templates/registry';

export { ClaimResult, NotificationStore } from './stores/types';
export { InMemoryNotificationStore } from './stores/in-memory-store';
export {
  MongoNotificationCollection,
  MongoNotificationStore,
} from './stores/mongo-store';

export {
  ProviderSendResult,
  NotificationProvider,
  EmailPayload,
  EmailProvider,
} from './providers/types';
export {
  SimulatedFailureConfig,
  SimulatedEmailProviderOptions,
  SimulatedSentMessage,
  SimulatedEmailProvider,
} from './providers/simulated-email-provider';

export {
  RetryPolicy,
  DEFAULT_RETRY_POLICY,
  resolveRetryPolicy,
  calculateBackoffDelayMs,
  defaultSleep,
} from './retry/policy';

export {
  NotificationServiceOptions,
  NotificationService,
} from './service/notification-service';
