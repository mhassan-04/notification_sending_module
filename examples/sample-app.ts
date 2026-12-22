import {
  InMemoryNotificationStore,
  NotificationService,
  SimulatedEmailProvider,
  TemplateRegistry,
} from '../src';
import { exampleEmailTemplates } from './templates';

async function main(): Promise<void> {
  const store = new InMemoryNotificationStore();
  const provider = new SimulatedEmailProvider({
    name: 'vision71-simulated-email',
    // Simulate 1 transient failure before succeeding so retry behavior is visible.
    transientFailuresBeforeSuccess: 1,
  });
  const templates = new TemplateRegistry(exampleEmailTemplates);

  const notifications = new NotificationService({
    provider,
    store,
    templates,
    defaultFrom: 'no-reply@sandbox.vision71.example',
    recipientHashSecret: 'sample-local-pepper-only',
    retryPolicy: {
      maxAttempts: 3,
      initialDelayMs: 25,
      backoffMultiplier: 2,
      maxDelayMs: 200,
      jitterRatio: 0,
    },
  });

  // 1. Send a welcome email (fails once transiently, then succeeds on retry #2)
  const firstSend = await notifications.sendEmail({
    idempotencyKey: 'welcome:user-101',
    to: 'qa-sandbox-user@vision71.example',
    templateId: 'welcome-email',
    variables: {
      productName: 'Vision71 Portal',
      userName: 'Amina <QA>',
      workspaceName: 'Sandbox Team',
      dashboardUrl: 'https://sandbox.vision71.example/dashboard',
    },
    metadata: {
      tenantId: 'vision71-sandbox',
    },
  });

  console.log('1) First send result:', {
    status: firstSend.record.status,
    deduplicated: firstSend.deduplicated,
    attemptCount: firstSend.record.attemptCount,
    recipientHash: firstSend.record.recipientHash,
    providerMessageId: firstSend.record.providerMessageId,
  });

  // 2. Duplicate send with the same idempotencyKey is safely skipped
  const duplicateSend = await notifications.sendEmail({
    idempotencyKey: 'welcome:user-101',
    to: 'qa-sandbox-user@vision71.example',
    templateId: 'welcome-email',
    variables: {
      productName: 'Vision71 Portal',
      userName: 'Amina <QA>',
      workspaceName: 'Sandbox Team',
      dashboardUrl: 'https://sandbox.vision71.example/dashboard',
    },
  });

  console.log('2) Duplicate send result:', {
    status: duplicateSend.record.status,
    deduplicated: duplicateSend.deduplicated,
    totalDeliveredByProvider: provider.sentMessages.length,
  });

  // 3. Missing template variable fails permanently without calling the provider
  const missingVarSend = await notifications.sendEmail({
    idempotencyKey: 'order:ord-500',
    to: 'qa-sandbox-user@vision71.example',
    templateId: 'order-confirmation',
    variables: {
      customer: { firstName: 'Amina' },
      order: { number: 'ORD-500' },
      // order.totalFormatted intentionally omitted
    },
  });

  console.log('3) Missing variable send result:', {
    status: missingVarSend.record.status,
    lastFailureType: missingVarSend.record.lastFailureType,
    lastErrorCode: missingVarSend.record.lastErrorCode,
    lastErrorMessage: missingVarSend.record.lastErrorMessage,
    attemptCount: missingVarSend.record.attemptCount,
  });
}

main().catch((error) => {
  console.error('Sample run failed:', error);
  process.exitCode = 1;
});
