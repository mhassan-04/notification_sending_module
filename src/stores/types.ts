import { NotificationRecord } from '../types';

export type ClaimResult =
  | { acquired: true; record: NotificationRecord }
  | { acquired: false; existing: NotificationRecord };

/**
 * Pluggable persistence interface for notification records and idempotency enforcement.
 * Implementations MUST enforce uniqueness on `idempotencyKey` atomically inside `claim`.
 */
export interface NotificationStore {
  /**
   * Optional initialization hook (e.g. creating unique indexes in MongoDB).
   */
  ensureIndexes?(): Promise<void>;

  /**
   * Atomically attempts to insert a new notification record for `record.idempotencyKey`.
   * Returns `{ acquired: true, record }` if created, or `{ acquired: false, existing }`
   * if a record with the same `idempotencyKey` already exists.
   */
  claim(record: NotificationRecord): Promise<ClaimResult>;

  /**
   * Persists updates to an existing notification record (status, attempts, timestamps, error info).
   */
  update(record: NotificationRecord): Promise<NotificationRecord>;

  /**
   * Retrieves a notification record by its unique idempotency key.
   */
  getByIdempotencyKey(idempotencyKey: string): Promise<NotificationRecord | null>;

  /**
   * Retrieves a notification record by its generated notificationId.
   */
  getById(notificationId: string): Promise<NotificationRecord | null>;
}
