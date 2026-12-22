import { NotificationRecord } from '../types';
import { ClaimResult, NotificationStore } from './types';

function cloneRecord(record: NotificationRecord): NotificationRecord {
  return {
    ...record,
    createdAt: new Date(record.createdAt.getTime()),
    updatedAt: new Date(record.updatedAt.getTime()),
    sentAt: record.sentAt ? new Date(record.sentAt.getTime()) : undefined,
    metadata: record.metadata ? { ...record.metadata } : undefined,
    attempts: record.attempts.map((attempt) => ({
      ...attempt,
      startedAt: new Date(attempt.startedAt.getTime()),
      finishedAt: new Date(attempt.finishedAt.getTime()),
    })),
  };
}

/**
 * In-memory NotificationStore implementation intended for automated tests
 * and local offline demos. Enforces unique idempotencyKey atomically.
 */
export class InMemoryNotificationStore implements NotificationStore {
  private readonly byIdempotencyKey = new Map<string, NotificationRecord>();
  private readonly byId = new Map<string, NotificationRecord>();

  public async claim(record: NotificationRecord): Promise<ClaimResult> {
    const existing = this.byIdempotencyKey.get(record.idempotencyKey);
    if (existing) {
      return { acquired: false, existing: cloneRecord(existing) };
    }

    const stored = cloneRecord(record);
    this.byIdempotencyKey.set(stored.idempotencyKey, stored);
    this.byId.set(stored.notificationId, stored);

    return { acquired: true, record: cloneRecord(stored) };
  }

  public async update(record: NotificationRecord): Promise<NotificationRecord> {
    const stored = cloneRecord(record);
    this.byIdempotencyKey.set(stored.idempotencyKey, stored);
    this.byId.set(stored.notificationId, stored);
    return cloneRecord(stored);
  }

  public async getByIdempotencyKey(
    idempotencyKey: string
  ): Promise<NotificationRecord | null> {
    const existing = this.byIdempotencyKey.get(idempotencyKey);
    return existing ? cloneRecord(existing) : null;
  }

  public async getById(notificationId: string): Promise<NotificationRecord | null> {
    const existing = this.byId.get(notificationId);
    return existing ? cloneRecord(existing) : null;
  }

  /** Helper for tests: returns snapshots of all stored records. */
  public getAll(): NotificationRecord[] {
    return Array.from(this.byId.values()).map(cloneRecord);
  }

  /** Helper for tests: clears all stored records. */
  public clear(): void {
    this.byIdempotencyKey.clear();
    this.byId.clear();
  }
}
