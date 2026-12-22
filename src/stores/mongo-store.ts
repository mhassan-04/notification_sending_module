import { NotificationRecord } from '../types';
import { ClaimResult, NotificationStore } from './types';

/**
 * Minimal structural subset of the official MongoDB Collection API.
 * Keeping this structural allows seamless compatibility across MongoDB driver v5/v6
 * and makes unit testing with lightweight collection doubles straightforward.
 */
export interface MongoNotificationCollection {
  createIndex(
    indexSpec: Record<string, 1 | -1>,
    options?: { unique?: boolean; name?: string }
  ): Promise<string>;
  insertOne(doc: NotificationRecord): Promise<unknown>;
  replaceOne(
    filter: Partial<Pick<NotificationRecord, 'notificationId' | 'idempotencyKey'>>,
    replacement: NotificationRecord
  ): Promise<unknown>;
  findOne(
    filter: Partial<Pick<NotificationRecord, 'notificationId' | 'idempotencyKey'>>
  ): Promise<NotificationRecord | null>;
}

function isMongoDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === 11000;
}

function stripMongoId(doc: NotificationRecord & { _id?: unknown }): NotificationRecord {
  const { _id: _ignored, ...record } = doc;
  return record;
}

/**
 * MongoDB-backed NotificationStore.
 * Enforces duplicate prevention atomically via a unique index on `idempotencyKey`.
 *
 * Call `await store.ensureIndexes()` during service startup so MongoDB creates
 * the unique `idempotencyKey` index before notifications are sent.
 */
export class MongoNotificationStore implements NotificationStore {
  private readonly collection: MongoNotificationCollection;

  constructor(collection: MongoNotificationCollection) {
    this.collection = collection;
  }

  public async ensureIndexes(): Promise<void> {
    await this.collection.createIndex(
      { idempotencyKey: 1 },
      { unique: true, name: 'uniq_notification_idempotency_key' }
    );
    await this.collection.createIndex(
      { notificationId: 1 },
      { unique: true, name: 'uniq_notification_id' }
    );
    await this.collection.createIndex(
      { status: 1, createdAt: -1 },
      { name: 'idx_notification_status_created_at' }
    );
  }

  public async claim(record: NotificationRecord): Promise<ClaimResult> {
    try {
      await this.collection.insertOne({ ...record });
      return { acquired: true, record };
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        const existing = await this.getByIdempotencyKey(record.idempotencyKey);
        if (existing) {
          return { acquired: false, existing };
        }
      }
      throw error;
    }
  }

  public async update(record: NotificationRecord): Promise<NotificationRecord> {
    await this.collection.replaceOne(
      { notificationId: record.notificationId },
      { ...record }
    );
    return record;
  }

  public async getByIdempotencyKey(
    idempotencyKey: string
  ): Promise<NotificationRecord | null> {
    const doc = await this.collection.findOne({ idempotencyKey });
    return doc ? stripMongoId(doc) : null;
  }

  public async getById(notificationId: string): Promise<NotificationRecord | null> {
    const doc = await this.collection.findOne({ notificationId });
    return doc ? stripMongoId(doc) : null;
  }
}
