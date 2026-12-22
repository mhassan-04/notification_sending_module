import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { renderEmailTemplate } from '../src';
import { createExampleEmailTemplates } from './templates';

/**
 * Renders example templates to standalone HTML files under `dist-examples/previews/`
 * so both white-label (default) and Vision71 co-branded layouts can be reviewed in a browser.
 */
function main(): void {
  const outDir = join(process.cwd(), 'dist-examples', 'previews');
  mkdirSync(outDir, { recursive: true });

  // White-label defaults (no Vision71 logo or attribution)
  const whiteLabelTemplates = createExampleEmailTemplates({
    appLogoPlaceholderLabel: 'APP LOGO PLACEHOLDER',
  });

  // Opt-in Vision71 co-branded example (for internal Vision71 products)
  const v71CoBrandedTemplates = createExampleEmailTemplates({
    appLogoPlaceholderLabel: 'APP LOGO PLACEHOLDER',
    showV71Branding: true,
    v71LogoSrc: '../../assets/vision71-logo.png',
  });

  const previews = [
    {
      filename: 'welcome-email.html',
      rendered: renderEmailTemplate(whiteLabelTemplates.welcomeEmailTemplate, {
        productName: 'Client Portal',
        userName: 'Amina',
        workspaceName: 'Backend Engineering',
        dashboardUrl: 'https://sandbox.vision71.example/dashboard',
      }),
    },
    {
      filename: 'password-reset.html',
      rendered: renderEmailTemplate(whiteLabelTemplates.passwordResetTemplate, {
        productName: 'Client Portal',
        userName: 'Amina',
        expiresInMinutes: 15,
        resetUrl: 'https://sandbox.vision71.example/reset?token=sample-preview-token',
      }),
    },
    {
      filename: 'order-confirmation.html',
      rendered: renderEmailTemplate(whiteLabelTemplates.orderConfirmationTemplate, {
        customer: { firstName: 'Amina' },
        order: { number: 'ORD-2026-1042', totalFormatted: '$149.00' },
      }),
    },
    {
      filename: 'welcome-email-v71-cobranded.html',
      rendered: renderEmailTemplate(v71CoBrandedTemplates.welcomeEmailTemplate, {
        productName: 'Vision71 Portal',
        userName: 'Amina',
        workspaceName: 'Backend Engineering',
        dashboardUrl: 'https://sandbox.vision71.example/dashboard',
      }),
    },
  ];

  for (const item of previews) {
    const filePath = join(outDir, item.filename);
    writeFileSync(filePath, item.rendered.html, 'utf8');
    console.log(`Generated preview: ${filePath}`);
  }
}

main();
