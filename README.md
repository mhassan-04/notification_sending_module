# Vision71 Notification Sending Module (`@vision71/notification-module`)

A reusable, privacy-safe Node.js notification module written in TypeScript and compiled to JavaScript with full `.d.ts` type definitions for both plain JS and TS consumers.

> **Current Scope (v1):** Email channel only, running with an in-memory `SimulatedEmailProvider` for offline development, automated testing, and supervisor review. No live provider account or credentials are connected until Vision71 sandbox access is approved.

---

## Features

- **TypeScript + JavaScript Ready:** Compiles to CommonJS JavaScript (`dist/`) with bundled `.d.ts` declarations.
- **Extensible Channel & Provider Contract:** v1 implements `EmailProvider` (`channel: 'email'`) on top of a generic `NotificationProvider<TChannel, TPayload>` interface so future channels can be added without breaking existing consumers.
- **Strict `{{variable}}` Templates:**
  - Supports flat keys (`{{userName}}`) and nested paths (`{{order.number}}`).
  - Fails fast with `TemplateRenderError` when any required variable is missing, `null`, `undefined`, or non-primitive.
  - Automatically HTML-escapes interpolated values in HTML bodies and strips CR/LF from subjects to prevent header injection.
- **Atomic Duplicate Prevention (Idempotency):**
  - Every send requires an `idempotencyKey`.
  - Pluggable `NotificationStore` interface with `InMemoryNotificationStore` (for tests) and `MongoNotificationStore` (enforcing a unique MongoDB index on `idempotencyKey` and handling `E11000` races atomically).
- **Safe Retries & Error Classification:**
  - Classifies errors into `transient` (e.g. timeouts, `429`, `5xx`) vs. `permanent` (e.g. missing template variables, invalid recipient, `4xx`).
  - Retries transient failures using bounded exponential backoff with optional jitter.
  - Stops immediately on permanent failures and records full attempt history.
- **Privacy by Design:**
  - Never stores raw recipient email addresses or rendered message bodies/subjects in notification records or logs.
  - Stores a deterministic one-way `recipientHash` (`hmac-sha256` with a configurable secret/pepper, or `sha256`).
  - Redacts email addresses from provider error messages before persistence.

---

## Module Structure

```text
src/
  index.ts                          # Public API exports
  types.ts                          # Core domain types & NotificationRecord
  errors.ts                         # Structured errors & transient/permanent classifier
  privacy.ts                        # Recipient hashing, email validation, PII redaction
  templates/
    types.ts                        # EmailTemplate & RenderedEmail interfaces
    renderer.ts                     # {{variable}} renderer, strict validation, HTML escaping
    registry.ts                     # TemplateRegistry
  stores/
    types.ts                        # Pluggable NotificationStore interface
    in-memory-store.ts              # InMemoryNotificationStore (tests & local demos)
    mongo-store.ts                  # MongoNotificationStore (unique idempotencyKey index)
  providers/
    types.ts                        # Extensible NotificationProvider & EmailProvider
    simulated-email-provider.ts     # SimulatedEmailProvider (zero external network calls)
  retry/
    policy.ts                       # Bounded exponential backoff policy & calculator
  service/
    notification-service.ts         # Core NotificationService orchestration
examples/
  templates.ts                      # Sample templates (welcome, password-reset, order-confirmation)
  sample-app.ts                     # Offline demo script using SimulatedEmailProvider
tests/
  templates.test.ts                 # Template rendering, escaping & validation tests
  privacy.test.ts                   # Hashing, validation & redaction tests
  stores.test.ts                    # In-memory & MongoDB store idempotency tests
  retry-policy.test.ts              # Bounded exponential backoff tests
  notification-service.test.ts      # End-to-end service tests with SimulatedEmailProvider
```

---

## Quick Start

### 1. Install & Build

For local development inside this repository:

```bash
npm install
npm run build
```

To plug this module into another Vision71 Node.js repository directly from Git (the `"prepare"` script builds `dist/` automatically on install):

```bash
npm install git+https://github.com/mhassan-04/notification_sending_module.git
```

### 2. Run Automated Tests

```bash
npm test
```

### 3. Run the Offline Sample App & HTML Previews

```bash
npm run example
npm run preview
```

`npm run preview` renders the sample templates into `dist-examples/previews/` (`welcome-email.html`, `password-reset.html`, `order-confirmation.html` in white-label mode, plus `welcome-email-v71-cobranded.html` with opt-in Vision71 co-branding) so you can inspect them directly in a browser.

---

## White-Label & Co-Branded Email Layout (`buildEmailLayoutHtml`)

Use `buildEmailLayoutHtml()` to wrap transactional templates in a responsive, table-based HTML layout compatible with Gmail, Outlook, and Apple Mail:

- **White-label by default (`showV71Branding: false`):** Displays only the consuming application's logo (or a dashed placeholder box until `appLogoSrc` is configured), with no Vision71 logo or footer attribution—safe for client-owned platforms.
- **Opt-in Vision71 co-branding (`showV71Branding: true`):** Adds the Vision71 Technologies logo (`assets/vision71-logo.png` or a hosted HTTPS URL/CID) on the right side of the header and `"Powered by Vision71 Technologies"` in the footer.

```ts
import { buildEmailLayoutHtml } from '@vision71/notification-module';

const html = buildEmailLayoutHtml({
  eyebrow: 'ACCOUNT SECURITY',
  heading: 'Verify your email',
  preheader: 'Complete your account setup.',
  bodyHtml: '<p>Hi {{userName}}, please verify your account.</p>',
  cta: { label: 'Verify Email', urlPlaceholder: '{{verifyUrl}}' },
  branding: {
    appLogoSrc: 'https://cdn.client.example/assets/app-logo.png',
    appLogoPlaceholderLabel: 'Client App',
    // Set to true only for internal Vision71-branded products:
    showV71Branding: false,
  },
});
```

---

## Usage Examples

### TypeScript Consumer

```ts
import {
  InMemoryNotificationStore,
  NotificationService,
  SimulatedEmailProvider,
  TemplateRegistry,
} from '@vision71/notification-module';

const templates = new TemplateRegistry([
  {
    id: 'welcome-email',
    version: '1.0.0',
    subject: 'Welcome to {{productName}}, {{userName}}!',
    html: '<p>Hi {{userName}}, welcome to <strong>{{productName}}</strong>.</p>',
    text: 'Hi {{userName}}, welcome to {{productName}}.',
  },
]);

const service = new NotificationService({
  provider: new SimulatedEmailProvider(),
  store: new InMemoryNotificationStore(),
  templates,
  defaultFrom: 'no-reply@sandbox.vision71.example',
  recipientHashSecret: process.env.NOTIFICATION_HASH_SECRET,
  retryPolicy: {
    maxAttempts: 3,
    initialDelayMs: 250,
    backoffMultiplier: 2,
    maxDelayMs: 5000,
    jitterRatio: 0.1,
  },
});

const result = await service.sendEmail({
  idempotencyKey: 'welcome:user-42',
  to: 'qa-user@vision71.example',
  templateId: 'welcome-email',
  variables: {
    productName: 'Vision71',
    userName: 'Amina',
  },
  metadata: {
    tenantId: 'vision71-sandbox',
  },
});

console.log(result.record.status, result.deduplicated);
```

### Plain JavaScript (CommonJS) Consumer

```js
const {
  InMemoryNotificationStore,
  NotificationService,
  SimulatedEmailProvider,
  TemplateRegistry,
} = require('@vision71/notification-module');

const templates = new TemplateRegistry([
  {
    id: 'password-reset',
    version: '1.0.0',
    subject: 'Reset your {{productName}} password',
    html: '<p>Hi {{userName}}, reset here: <a href="{{resetUrl}}">Reset</a></p>',
    text: 'Hi {{userName}}, reset here: {{resetUrl}}',
  },
]);

const service = new NotificationService({
  provider: new SimulatedEmailProvider(),
  store: new InMemoryNotificationStore(),
  templates,
  defaultFrom: 'no-reply@sandbox.vision71.example',
});
```

---

## Using `MongoNotificationStore`

Pass a MongoDB `Collection<NotificationRecord>` from the official `mongodb` driver and call `ensureIndexes()` once at startup so MongoDB enforces uniqueness on `idempotencyKey`:

```ts
import { MongoClient } from 'mongodb';
import {
  MongoNotificationStore,
  NotificationRecord,
} from '@vision71/notification-module';

const client = new MongoClient(process.env.MONGODB_URI!);
await client.connect();

const collection = client
  .db('vision71_sandbox')
  .collection<NotificationRecord>('notifications');

const store = new MongoNotificationStore(collection);
await store.ensureIndexes();
```

---

## Notification Record Schema (Privacy-Safe)

Stored records contain operational metadata only—never raw email addresses or rendered message content:

```json
{
  "notificationId": "a1b2c3d4-...",
  "idempotencyKey": "welcome:user-101",
  "channel": "email",
  "templateId": "welcome-email",
  "templateVersion": "1.0.0",
  "recipientHash": "hmac-sha256:9f86d081...",
  "status": "SENT",
  "attemptCount": 2,
  "maxAttempts": 3,
  "providerName": "vision71-simulated-email",
  "providerMessageId": "sim-msg-1",
  "attempts": [
    {
      "attemptNumber": 1,
      "startedAt": "2026-12-22T07:00:00.000Z",
      "finishedAt": "2026-12-22T07:00:00.005Z",
      "outcome": "failure",
      "failureType": "transient",
      "errorCode": "SIMULATED_SERVICE_UNAVAILABLE",
      "errorMessage": "Simulated transient provider outage (attempt 1)."
    },
    {
      "attemptNumber": 2,
      "startedAt": "2026-12-22T07:00:00.030Z",
      "finishedAt": "2026-12-22T07:00:00.032Z",
      "outcome": "success",
      "providerMessageId": "sim-msg-1"
    }
  ],
  "createdAt": "2026-12-22T07:00:00.000Z",
  "updatedAt": "2026-12-22T07:00:00.032Z",
  "sentAt": "2026-12-22T07:00:00.032Z"
}
```

---

## Plugging In a Vision71 Sandbox Provider Later

Once Haroon confirms the Vision71-owned sandbox email provider and credentials, implement the `EmailProvider` interface in a new file under `src/providers/` without modifying `NotificationService`:

```ts
import {
  EmailPayload,
  EmailProvider,
  ProviderError,
  ProviderSendResult,
} from '@vision71/notification-module';

export class Vision71SandboxEmailProvider implements EmailProvider {
  public readonly name = 'vision71-sandbox-email';
  public readonly channel = 'email' as const;

  public async send(payload: EmailPayload): Promise<ProviderSendResult> {
    // Call the approved Vision71 sandbox provider API/SMTP here.
    // Throw ProviderError with failureType: 'transient' for 429/5xx/timeouts
    // or failureType: 'permanent' for 4xx/invalid-recipient errors.
    throw new ProviderError('Sandbox provider not yet configured.', {
      failureType: 'permanent',
      code: 'PROVIDER_NOT_CONFIGURED',
    });
  }
}
```
