export interface EmailBrandingOptions {
  /**
   * Optional URL or CID source for the consuming application's logo.
   * When omitted, a styled placeholder box is rendered so each application
   * can drop in its own logo.
   */
  appLogoSrc?: string;
  /** Label shown inside the application logo placeholder box (or as img alt text). */
  appLogoPlaceholderLabel?: string;
  /**
   * When true, displays Vision71 Technologies co-branding (header logo + footer attribution).
   * Defaults to false so client / white-label applications never leak Vision71 branding.
   */
  showV71Branding?: boolean;
  /**
   * URL or CID source for the Vision71 Technologies logo when `showV71Branding` is true
   * (e.g. "https://cdn.vision71.com/assets/vision71-logo.png" or "cid:vision71-logo").
   */
  v71LogoSrc?: string;
  /** Alt text for the Vision71 logo when images are blocked by email clients. */
  v71LogoAlt?: string;
  /** Optional automated-message or support note shown in the footer (not recipient PII). */
  footerNote?: string;
  /** Optional footer attribution line (e.g. "Acme Corp"). Ignored if showV71Branding is true unless provided. */
  footerAttribution?: string;
}

export interface EmailLayoutOptions {
  /** Short hidden preview text shown next to the subject line in inbox lists. */
  preheader: string;
  /** Main heading displayed at the top of the email body. */
  heading: string;
  /** Optional eyebrow / category label above the heading (e.g. "SECURITY", "WELCOME"). */
  eyebrow?: string;
  /** Inner HTML content of the email (may contain {{variable}} placeholders). */
  bodyHtml: string;
  /** Optional primary call-to-action button. */
  cta?: {
    label: string;
    urlPlaceholder: string;
  };
  /** Optional security or secondary note rendered below the main body/CTA. */
  secondaryNoteHtml?: string;
  /** Branding options (white-label by default; optional Vision71 co-branding). */
  branding?: EmailBrandingOptions;
}

const DEFAULT_V71_LOGO_SRC = '../../assets/vision71-logo.png';

function buildAppLogoSlot(branding: EmailBrandingOptions): string {
  const label = branding.appLogoPlaceholderLabel ?? 'APP LOGO';

  if (branding.appLogoSrc) {
    return [
      `<img src="${branding.appLogoSrc}"`,
      ` alt="${label}"`,
      ` height="36"`,
      ` style="display:block;max-height:36px;max-width:160px;width:auto;border:0;outline:none;text-decoration:none;" />`,
    ].join('');
  }

  return [
    `<!-- APPLICATION LOGO PLACEHOLDER: Pass branding.appLogoSrc to replace this box with your app logo -->`,
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0">`,
    `  <tr>`,
    `    <td align="center" valign="middle" style="height:38px;min-width:128px;padding:0 14px;border:1.5px dashed #9ca3af;border-radius:6px;background-color:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:600;letter-spacing:0.08em;color:#6b7280;text-transform:uppercase;">`,
    `      ${label}`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function buildCtaBlock(cta: NonNullable<EmailLayoutOptions['cta']>): string {
  return [
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 16px 0;">`,
    `  <tr>`,
    `    <td align="center" bgcolor="#111827" style="border-radius:6px;">`,
    `      <a href="${cta.urlPlaceholder}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:6px;">`,
    `        ${cta.label}`,
    `      </a>`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
    `<p style="margin:0 0 20px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#6b7280;word-break:break-all;">`,
    `  If the button above does not work, copy and paste this link into your browser:<br />`,
    `  <a href="${cta.urlPlaceholder}" target="_blank" rel="noopener noreferrer" style="color:#111827;text-decoration:underline;">${cta.urlPlaceholder}</a>`,
    `</p>`,
  ].join('\n');
}

/**
 * Builds a responsive, email-client-safe HTML layout featuring:
 * - White-label default: displays only the consuming application's logo (or placeholder box)
 * - Optional Vision71 Technologies co-branding when `branding.showV71Branding` is true
 * - Hidden inbox preheader text
 * - Table-based inline styles compatible with Gmail, Outlook, and Apple Mail
 *
 * All `{{variable}}` placeholders inside the returned HTML remain intact for strict
 * rendering and HTML escaping by `renderEmailTemplate()`.
 */
export function buildEmailLayoutHtml(options: EmailLayoutOptions): string {
  const branding = options.branding ?? {};
  const showV71Branding = branding.showV71Branding === true;
  const v71LogoSrc = branding.v71LogoSrc ?? DEFAULT_V71_LOGO_SRC;
  const v71LogoAlt = branding.v71LogoAlt ?? 'Vision71 Technologies';

  const footerNote =
    branding.footerNote ??
    'This is an automated notification. Please do not reply directly to this message.';

  const attributionLine =
    branding.footerAttribution ??
    (showV71Branding ? 'Powered by Vision71 Technologies' : undefined);

  const v71HeaderCell = showV71Branding
    ? [
        `                  <td align="right" valign="middle">`,
        `                    <img src="${v71LogoSrc}" alt="${v71LogoAlt}" height="32" style="display:block;max-height:32px;width:auto;border:0;outline:none;text-decoration:none;" />`,
        `                  </td>`,
      ].join('\n')
    : '';

  const eyebrowBlock = options.eyebrow
    ? `<p style="margin:0 0 8px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6b7280;">${options.eyebrow}</p>`
    : '';

  const ctaBlock = options.cta ? buildCtaBlock(options.cta) : '';

  const secondaryNoteBlock = options.secondaryNoteHtml
    ? `<div style="margin-top:20px;padding-top:16px;border-top:1px solid #e5e7eb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.6;color:#6b7280;">${options.secondaryNoteHtml}</div>`
    : '';

  const attributionBlock = attributionLine
    ? `<p style="margin:6px 0 0 0;color:#9ca3af;">${attributionLine}</p>`
    : '';

  return [
    `<!DOCTYPE html>`,
    `<html lang="en">`,
    `<head>`,
    `  <meta charset="UTF-8" />`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `  <meta name="x-apple-disable-message-reformatting" />`,
    `  <title>${options.heading}</title>`,
    `</head>`,
    `<body style="margin:0;padding:0;background-color:#f4f5f7;-webkit-font-smoothing:antialiased;">`,
    `  <!-- Hidden inbox preheader -->`,
    `  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#f4f5f7;">`,
    `    ${options.preheader}`,
    `  </div>`,
    ``,
    `  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f5f7;padding:32px 16px;">`,
    `    <tr>`,
    `      <td align="center">`,
    `        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">`,
    `          <!-- Top accent bar -->`,
    `          <tr>`,
    `            <td style="height:4px;background-color:#111827;font-size:0;line-height:0;">&nbsp;</td>`,
    `          </tr>`,
    ``,
    `          <!-- Header: Application Logo (left) + optional Vision71 Logo (right) -->`,
    `          <tr>`,
    `            <td style="padding:24px 32px 20px 32px;border-bottom:1px solid #e5e7eb;background-color:#ffffff;">`,
    `              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">`,
    `                <tr>`,
    `                  <td align="left" valign="middle">`,
    `                    ${buildAppLogoSlot(branding)}`,
    `                  </td>`,
    ...(v71HeaderCell ? [v71HeaderCell] : []),
    `                </tr>`,
    `              </table>`,
    `            </td>`,
    `          </tr>`,
    ``,
    `          <!-- Main content -->`,
    `          <tr>`,
    `            <td style="padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#374151;">`,
    `              ${eyebrowBlock}`,
    `              <h1 style="margin:0 0 20px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:22px;font-weight:700;line-height:1.3;color:#111827;">`,
    `                ${options.heading}`,
    `              </h1>`,
    `              ${options.bodyHtml}`,
    `              ${ctaBlock}`,
    `              ${secondaryNoteBlock}`,
    `            </td>`,
    `          </tr>`,
    ``,
    `          <!-- Footer -->`,
    `          <tr>`,
    `            <td style="padding:20px 32px;background-color:#f9fafb;border-top:1px solid #e5e7eb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#6b7280;">`,
    `              <p style="margin:0;">${footerNote}</p>`,
    `              ${attributionBlock}`,
    `            </td>`,
    `          </tr>`,
    `        </table>`,
    `      </td>`,
    `    </tr>`,
    `  </table>`,
    `</body>`,
    `</html>`,
  ].join('\n');
}

/** Backwards-compatible alias for buildEmailLayoutHtml. */
export const buildVision71EmailHtml = buildEmailLayoutHtml;
