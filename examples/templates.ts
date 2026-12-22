import {
  buildEmailLayoutHtml,
  EmailBrandingOptions,
  EmailTemplate,
} from '../src';

/**
 * Factory for the standard example email templates.
 * - White-label by default (`showV71Branding: false`) so client platforms never show Vision71 branding.
 * - Pass `branding.appLogoSrc` to replace the default application logo placeholder box.
 * - Pass `branding.showV71Branding: true` (and `branding.v71LogoSrc`) for Vision71 co-branded products.
 */
export function createExampleEmailTemplates(
  branding: EmailBrandingOptions = {}
): {
  welcomeEmailTemplate: EmailTemplate;
  passwordResetTemplate: EmailTemplate;
  orderConfirmationTemplate: EmailTemplate;
  all: EmailTemplate[];
} {
  const plainFooter = branding.footerAttribution
    ? ['', '----------------------------------------', branding.footerAttribution]
    : branding.showV71Branding
      ? ['', '----------------------------------------', 'Powered by Vision71 Technologies']
      : [];

  const welcomeEmailTemplate: EmailTemplate = {
    id: 'welcome-email',
    version: '1.1.0',
    subject: 'Welcome to {{productName}}, {{userName}}!',
    html: buildEmailLayoutHtml({
      eyebrow: 'WELCOME ONBOARD',
      heading: 'Welcome to {{productName}}',
      preheader: 'Your workspace {{workspaceName}} is ready to use.',
      branding: {
        appLogoPlaceholderLabel: 'YOUR APP LOGO',
        ...branding,
      },
      bodyHtml: [
        `<p style="margin:0 0 16px 0;">Hi <strong>{{userName}}</strong>,</p>`,
        `<p style="margin:0 0 20px 0;">Your account has been provisioned and your workspace is ready. Here is a quick summary of your setup:</p>`,
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">`,
        `  <tr>`,
        `    <td style="padding:16px 20px;">`,
        `      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;line-height:1.6;">`,
        `        <tr>`,
        `          <td style="padding:4px 0;color:#6b7280;width:40%;">Application</td>`,
        `          <td style="padding:4px 0;color:#111827;font-weight:600;">{{productName}}</td>`,
        `        </tr>`,
        `        <tr>`,
        `          <td style="padding:4px 0;color:#6b7280;">Workspace</td>`,
        `          <td style="padding:4px 0;color:#111827;font-weight:600;">{{workspaceName}}</td>`,
        `        </tr>`,
        `      </table>`,
        `    </td>`,
        `  </tr>`,
        `</table>`,
        `<p style="margin:0;">Use the button below to sign in and explore your dashboard.</p>`,
      ].join('\n'),
      cta: {
        label: 'Open Dashboard',
        urlPlaceholder: '{{dashboardUrl}}',
      },
      secondaryNoteHtml:
        'Need help getting started? Reach out to your workspace administrator.',
    }),
    text: [
      'WELCOME TO {{productName}}',
      '========================================',
      '',
      'Hi {{userName}},',
      '',
      'Your workspace "{{workspaceName}}" is ready.',
      '',
      'Summary:',
      '- Application: {{productName}}',
      '- Workspace:   {{workspaceName}}',
      '',
      'Open your dashboard:',
      '{{dashboardUrl}}',
      ...plainFooter,
    ].join('\n'),
  };

  const passwordResetTemplate: EmailTemplate = {
    id: 'password-reset',
    version: '1.1.0',
    subject: 'Reset your {{productName}} password',
    html: buildEmailLayoutHtml({
      eyebrow: 'ACCOUNT SECURITY',
      heading: 'Reset your password',
      preheader:
        'Use this link within {{expiresInMinutes}} minutes to reset your {{productName}} password.',
      branding: {
        appLogoPlaceholderLabel: 'YOUR APP LOGO',
        ...branding,
      },
      bodyHtml: [
        `<p style="margin:0 0 16px 0;">Hi <strong>{{userName}}</strong>,</p>`,
        `<p style="margin:0 0 16px 0;">We received a request to reset the password for your <strong>{{productName}}</strong> account. Click the button below to choose a new password.</p>`,
        `<p style="margin:0 0 8px 0;font-size:14px;line-height:1.6;color:#4b5563;"><strong>Time-sensitive link:</strong> For your security, this password reset link expires in <strong>{{expiresInMinutes}} minutes</strong> and can only be used once.</p>`,
      ].join('\n'),
      cta: {
        label: 'Reset Password',
        urlPlaceholder: '{{resetUrl}}',
      },
      secondaryNoteHtml:
        'If you did not request a password reset, no action is required—your current password remains unchanged.',
    }),
    text: [
      'RESET YOUR {{productName}} PASSWORD',
      '========================================',
      '',
      'Hi {{userName}},',
      '',
      'We received a request to reset your password for {{productName}}.',
      'This link expires in {{expiresInMinutes}} minutes:',
      '',
      '{{resetUrl}}',
      '',
      'If you did not request this, you can safely ignore this email.',
      ...plainFooter,
    ].join('\n'),
  };

  const orderConfirmationTemplate: EmailTemplate = {
    id: 'order-confirmation',
    version: '1.1.0',
    subject: 'Order {{order.number}} confirmed',
    html: buildEmailLayoutHtml({
      eyebrow: 'ORDER CONFIRMATION',
      heading: 'Thank you for your order',
      preheader:
        'Order {{order.number}} has been confirmed (Total: {{order.totalFormatted}}).',
      branding: {
        appLogoPlaceholderLabel: 'YOUR APP LOGO',
        ...branding,
      },
      bodyHtml: [
        `<p style="margin:0 0 16px 0;">Hi <strong>{{customer.firstName}}</strong>,</p>`,
        `<p style="margin:0 0 20px 0;">We have received and confirmed your order. A summary of your transaction is included below for your records.</p>`,
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">`,
        `  <tr>`,
        `    <td style="padding:18px 20px;">`,
        `      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;line-height:1.6;">`,
        `        <tr>`,
        `          <td style="padding:6px 0;color:#6b7280;border-bottom:1px solid #e5e7eb;">Order Number</td>`,
        `          <td align="right" style="padding:6px 0;color:#111827;font-weight:600;border-bottom:1px solid #e5e7eb;">{{order.number}}</td>`,
        `        </tr>`,
        `        <tr>`,
        `          <td style="padding:10px 0 2px 0;color:#111827;font-weight:700;">Total Charged</td>`,
        `          <td align="right" style="padding:10px 0 2px 0;color:#111827;font-size:16px;font-weight:700;">{{order.totalFormatted}}</td>`,
        `        </tr>`,
        `      </table>`,
        `    </td>`,
        `  </tr>`,
        `</table>`,
      ].join('\n'),
      secondaryNoteHtml:
        'Please retain this email as confirmation of your order reference number.',
    }),
    text: [
      'ORDER CONFIRMED',
      '========================================',
      '',
      'Hi {{customer.firstName}},',
      '',
      'Thank you for your order. Here is your summary:',
      '- Order Number:  {{order.number}}',
      '- Total Charged: {{order.totalFormatted}}',
      '',
      'Please retain this message for your records.',
      ...plainFooter,
    ].join('\n'),
  };

  return {
    welcomeEmailTemplate,
    passwordResetTemplate,
    orderConfirmationTemplate,
    all: [welcomeEmailTemplate, passwordResetTemplate, orderConfirmationTemplate],
  };
}

const defaultTemplates = createExampleEmailTemplates();

export const welcomeEmailTemplate = defaultTemplates.welcomeEmailTemplate;
export const passwordResetTemplate = defaultTemplates.passwordResetTemplate;
export const orderConfirmationTemplate = defaultTemplates.orderConfirmationTemplate;
export const exampleEmailTemplates = defaultTemplates.all;
