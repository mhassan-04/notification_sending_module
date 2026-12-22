import { describe, expect, it } from 'vitest';
import {
  InMemoryNotificationStore,
  MongoNotificationCollection,
  MongoNotificationStore,
  NotificationRecord,
} from '../src';

function makeRecord(overrides: Partial<NotificationRecord> = {}): NotificationRecord {
  const now = new Date('2026-12-22T10:00:00.000Z');
  return {
    notificationId: 'notif-1',
    idempotencyKey: 'idem-1',
    channel: 'email',
    templateId: 'welcome-email',
    recipientHash: 'sha256:abc123',
    status: 'PENDING',
    attemptCount: 0,
    maxAttempts: 3,
    attempts: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('InMemoryNotificationStore', () => {
  it('enforces unique idempotencyKey atomically on claim', async () => {
    const store = new InMemoryNotificationStore();
    const first = makeRecord({ notificationId: 'notif-1', idempotencyKey: 'same-key' });
    const second = makeRecord({ notificationId: 'notif-2', idempotencyKey: 'same-key' });

    const [res1, res2] = await Promise.all([store.claim(first), store.claim(second)]);

    const acquired = [res1, res2].filter((r) => r.acquired);
    const rejected = [res1, res2].filter((r) => !r.acquired);
    expect(acquired).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    if (!rejected[0].acquired) {
      expect(rejected[0].existing.notificationId).toBe(
        acquired[0].acquired ? acquired[0].record.notificationId : ''
      );
    }
  });

  it('persists updates and returns defensive clones', async () => {
    const store = new InMemoryNotificationStore();
    const record = makeRecord();
    await store.claim(record);

    await store.update({ ...record, status: 'SENT', attemptCount: 1 });
    const fetched = await store.getByIdempotencyKey('idem-1');
    expect(fetched?.status).toBe('SENT');
    expect(fetched?.attemptCount).toBe(1);

    // Mutating returned object must not mutate stored copy
    if (fetched) {
      fetched.status = 'FAILED';
    }
    const fetchedAgain = await store.getById('notif-1');
    expect(fetchedAgain?.status).toBe('SENT');
  });
});

describe('MongoNotificationStore', () => {
  function createFakeMongoCollection() {
    const docs = new Map<string, NotificationRecord & { _id: string }>();
    const createdIndexes: Array<{
      spec: Record<string, 1 | -1>;
      options?: { unique?: boolean; name?: string };
    }> = [];

    const collection: MongoNotificationCollection = {
      async createIndex(spec, options) {
        createdIndexes.push({ spec, options });
        return options?.name ?? 'index';
      },
      async insertOne(doc) {
        for (const existing of docs.values()) {
          if (existing.idempotencyKey === doc.idempotencyKey) {
            const dupError = Object.assign(new Error('E11000 duplicate key error'), {
              code: 11000,
            });
            throw dupError;
          }
        }
        docs.set(doc.notificationId, { ...doc, _id: `mongo-${doc.notificationId}` });
        return { acknowledged: true };
      },
      async replaceOne(filter, replacement) {
        if (filter.notificationId && docs.has(filter.notificationId)) {
          docs.set(filter.notificationId, {
            ...replacement,
            _id: `mongo-${filter.notificationId}`,
          });
        }
        return { acknowledged: true };
      },
      async findOne(filter) {
        for (const doc of docs.values()) {
          if (
            filter.idempotencyKey !== undefined &&
            doc.idempotencyKey === filter.idempotencyKey
          ) {
            return { ...doc };
          }
          if (
            filter.notificationId !== undefined &&
            doc.notificationId === filter.notificationId
          ) {
            return { ...doc };
          }
        }
        return null;
      },
    };

    return { collection, createdIndexes };
  }

  it('creates a unique index on idempotencyKey via ensureIndexes()', async () => {
    const { collection, createdIndexes } = createFakeMongoCollection();
    const store = new MongoNotificationStore(collection);

    await store.ensureIndexes();

    const idempotencyIndex = createdIndexes.find(
      (idx) => idx.spec.idempotencyKey === 1
    );
    expect(idempotencyIndex).toBeDefined();
    expect(idempotencyIndex?.options?.unique).toBe(true);
  });

  it('handles MongoDB E11000 duplicate key errors cleanly and strips _id', async () => {
    const { collection } = createFakeMongoCollection();
    const store = new MongoNotificationStore(collection);

    const first = makeRecord({ notificationId: 'notif-1', idempotencyKey: 'mongo-idem-1' });
    const duplicate = makeRecord({
      notificationId: 'notif-2',
      idempotencyKey: 'mongo-idem-1',
    });

    const claim1 = await store.claim(first);
    expect(claim1.acquired).toBe(true);

    const claim2 = await store.claim(duplicate);
    expect(claim2.acquired).toBe(false);
    if (!claim2.acquired) {
      expect(claim2.existing.notificationId).toBe('notif-1');
      expect('_id' in claim2.existing).toBe(false);
    }

    await store.update({ ...first, status: 'SENT', attemptCount: 1 });
    const loaded = await store.getByIdempotencyKey('mongo-idem-1');
    expect(loaded?.status).toBe('SENT');
    expect(loaded && '_id' in loaded).toBe(false);
  });
});
