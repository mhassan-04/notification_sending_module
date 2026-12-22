import { NotificationChannel } from '../types';

export interface ProviderSendResult {
  providerMessageId: string;
  acceptedAt: Date;
}

/**
 * Extensible provider contract designed to support future notification channels
 * (e.g. SMS, push, in-app) without changing the core provider abstraction.
 * In v1, only the "email" channel is implemented.
 */
export interface NotificationProvider<
  TChannel extends string = NotificationChannel,
  TPayload = unknown,
> {
  readonly name: string;
  readonly channel: TChannel;
  send(payload: TPayload): Promise<ProviderSendResult>;
}

export interface EmailPayload {
  notificationId: string;
  idempotencyKey: string;
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailProvider = NotificationProvider<'email', EmailPayload>;
