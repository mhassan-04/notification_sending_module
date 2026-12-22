import { FailureType } from './types';

export interface NotificationErrorOptions {
  code: string;
  failureType: FailureType;
  statusCode?: number;
  cause?: unknown;
}

export class NotificationError extends Error {
  public readonly code: string;
  public readonly failureType: FailureType;
  public readonly statusCode?: number;
  public readonly cause?: unknown;

  constructor(message: string, options: NotificationErrorOptions) {
    super(message);
    this.name = new.target.name;
    this.code = options.code;
    this.failureType = options.failureType;
    this.statusCode = options.statusCode;
    this.cause = options.cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public get isRetryable(): boolean {
    return this.failureType === 'transient';
  }
}

export class TemplateNotFoundError extends NotificationError {
  public readonly templateId: string;

  constructor(templateId: string) {
    super(`Notification template "${templateId}" was not found.`, {
      code: 'TEMPLATE_NOT_FOUND',
      failureType: 'permanent',
    });
    this.templateId = templateId;
  }
}

export class TemplateRenderError extends NotificationError {
  public readonly templateId: string;
  public readonly missingVariables: string[];

  constructor(templateId: string, missingVariables: string[], detail?: string) {
    const summary =
      detail ??
      `Template "${templateId}" is missing required variable(s): ${missingVariables.join(', ')}.`;
    super(summary, {
      code: 'TEMPLATE_RENDER_ERROR',
      failureType: 'permanent',
    });
    this.templateId = templateId;
    this.missingVariables = missingVariables;
  }
}

export class InvalidRecipientError extends NotificationError {
  constructor(reason = 'Recipient email address is invalid.') {
    super(reason, {
      code: 'INVALID_RECIPIENT',
      failureType: 'permanent',
    });
  }
}

export class ValidationError extends NotificationError {
  constructor(message: string) {
    super(message, {
      code: 'VALIDATION_ERROR',
      failureType: 'permanent',
    });
  }
}

export class ProviderError extends NotificationError {
  constructor(
    message: string,
    options: {
      code?: string;
      failureType: FailureType;
      statusCode?: number;
      cause?: unknown;
    }
  ) {
    super(message, {
      code: options.code ?? (options.failureType === 'transient' ? 'PROVIDER_TRANSIENT_ERROR' : 'PROVIDER_PERMANENT_ERROR'),
      failureType: options.failureType,
      statusCode: options.statusCode,
      cause: options.cause,
    });
  }
}

const TRANSIENT_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504]);
const TRANSIENT_NETWORK_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

export interface ClassifiedError {
  failureType: FailureType;
  code: string;
  message: string;
}

/**
 * Classifies an unknown error into transient (retryable) or permanent (non-retryable).
 */
export function classifyError(error: unknown): ClassifiedError {
  if (error instanceof NotificationError) {
    return {
      failureType: error.failureType,
      code: error.code,
      message: error.message,
    };
  }

  if (error && typeof error === 'object') {
    const errObj = error as {
      code?: unknown;
      statusCode?: unknown;
      status?: unknown;
      message?: unknown;
    };
    const rawCode = typeof errObj.code === 'string' ? errObj.code : undefined;
    const rawStatus =
      typeof errObj.statusCode === 'number'
        ? errObj.statusCode
        : typeof errObj.status === 'number'
          ? errObj.status
          : undefined;
    const message =
      typeof errObj.message === 'string' && errObj.message.length > 0
        ? errObj.message
        : 'Unknown notification error';

    if (rawStatus !== undefined) {
      if (TRANSIENT_STATUS_CODES.has(rawStatus) || rawStatus >= 500) {
        return {
          failureType: 'transient',
          code: rawCode ?? `HTTP_${rawStatus}`,
          message,
        };
      }
      if (rawStatus >= 400 && rawStatus < 500) {
        return {
          failureType: 'permanent',
          code: rawCode ?? `HTTP_${rawStatus}`,
          message,
        };
      }
    }

    if (rawCode && TRANSIENT_NETWORK_CODES.has(rawCode)) {
      return {
        failureType: 'transient',
        code: rawCode,
        message,
      };
    }

    return {
      failureType: 'permanent',
      code: rawCode ?? 'UNKNOWN_ERROR',
      message,
    };
  }

  return {
    failureType: 'permanent',
    code: 'UNKNOWN_ERROR',
    message: typeof error === 'string' ? error : 'Unknown notification error',
  };
}
