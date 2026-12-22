import { describe, expect, it } from 'vitest';
import {
  buildVision71EmailHtml,
  EmailTemplate,
  escapeHtml,
  extractPlaceholders,
  renderEmailTemplate,
  TemplateNotFoundError,
  TemplateRegistry,
  TemplateRenderError,
} from '../src';
import {
  createExampleEmailTemplates,
  orderConfirmationTemplate,
  welcomeEmailTemplate,
} from '../examples/templates';

describe('Template engine', () => {
  it('extracts unique placeholders including whitespace and nested paths', () => {
    const keys = extractPlaceholders(
      'Hello {{ user.firstName }}, order {{order.id}} for {{ user.firstName }}'
    );
    expect(keys).toEqual(['user.firstName', 'order.id']);
  });

  it('escapes HTML special characters safely', () => {
    expect(escapeHtml(`<script>alert("xss" & 'bad')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;bad&#39;)&lt;/script&gt;'
    );
  });

  it('renders subject, HTML (escaped), and plain text (unescaped)', () => {
    const rendered = renderEmailTemplate(welcomeEmailTemplate, {
      productName: 'Vision71 & Co',
      userName: '<b>Hassan</b>',
      workspaceName: 'Backend "Core"',
      dashboardUrl: 'https://sandbox.vision71.example/app?a=1&b=2',
    });

    expect(rendered.subject).toBe('Welcome to Vision71 & Co, <b>Hassan</b>!');
    expect(rendered.html).toContain('&lt;b&gt;Hassan&lt;/b&gt;');
    expect(rendered.html).toContain('Backend &quot;Core&quot;');
    expect(rendered.html).toContain('https://sandbox.vision71.example/app?a=1&amp;b=2');
    expect(rendered.text).toContain('Hi <b>Hassan</b>,');
    expect(rendered.text).toContain('Your workspace "Backend "Core"" is ready.');
  });

  it('supports nested variable paths', () => {
    const rendered = renderEmailTemplate(orderConfirmationTemplate, {
      customer: { firstName: 'Haroon' },
      order: { number: 'ORD-2026-01', totalFormatted: '$49.00' },
    });

    expect(rendered.subject).toBe('Order ORD-2026-01 confirmed');
    expect(rendered.html).toContain('Hi <strong>Haroon</strong>,');
    expect(rendered.text).toContain('Total Charged: $49.00');
  });

  it('strips CR/LF from rendered subjects to prevent header injection', () => {
    const template: EmailTemplate = {
      id: 'header-test',
      subject: 'Hello {{name}}',
      html: '<p>{{name}}</p>',
      text: '{{name}}',
    };

    const rendered = renderEmailTemplate(template, {
      name: 'User\r\nBcc: attacker@evil.example',
    });

    expect(rendered.subject).not.toContain('\r');
    expect(rendered.subject).not.toContain('\n');
    expect(rendered.subject).toBe('Hello User Bcc: attacker@evil.example');
  });

  it('throws TemplateRenderError listing all missing, null, undefined, or object values', () => {
    try {
      renderEmailTemplate(welcomeEmailTemplate, {
        productName: 'Vision71',
        userName: null,
        workspaceName: { nested: 'not-a-string' },
        // dashboardUrl missing
      });
      expect.fail('Expected TemplateRenderError to be thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(TemplateRenderError);
      const renderErr = error as TemplateRenderError;
      expect(renderErr.code).toBe('TEMPLATE_RENDER_ERROR');
      expect(renderErr.failureType).toBe('permanent');
      expect(renderErr.missingVariables).toEqual([
        'dashboardUrl',
        'userName',
        'workspaceName',
      ]);
    }
  });

  it('blocks prototype-chain keys during path resolution', () => {
    const template: EmailTemplate = {
      id: 'proto-test',
      subject: '{{constructor.name}}',
      html: '<p>{{__proto__.polluted}}</p>',
      text: '{{constructor.name}}',
    };

    expect(() => renderEmailTemplate(template, {})).toThrow(TemplateRenderError);
  });

  it('manages templates in TemplateRegistry and throws TemplateNotFoundError for unknown IDs', () => {
    const registry = new TemplateRegistry([welcomeEmailTemplate]);
    expect(registry.has('welcome-email')).toBe(true);
    expect(registry.listIds()).toEqual(['welcome-email']);
    expect(() => registry.get('non-existent')).toThrow(TemplateNotFoundError);
  });

  it('is white-label by default and supports opt-in Vision71 co-branding and custom appLogoSrc', () => {
    const whiteLabelHtml = buildVision71EmailHtml({
      preheader: 'Preview text',
      heading: 'Hello {{name}}',
      bodyHtml: '<p>Welcome {{name}}</p>',
    });

    expect(whiteLabelHtml).toContain('APPLICATION LOGO PLACEHOLDER');
    expect(whiteLabelHtml).toContain('APP LOGO');
    expect(whiteLabelHtml).not.toContain('vision71-logo.png');
    expect(whiteLabelHtml).not.toContain('Vision71 Technologies');

    const coBrandedTemplates = createExampleEmailTemplates({
      showV71Branding: true,
      v71LogoSrc: 'https://cdn.vision71.example/v71.png',
      appLogoSrc: 'https://cdn.vision71.example/crm-logo.png',
      appLogoPlaceholderLabel: 'Vision71 CRM',
    });
    const rendered = renderEmailTemplate(coBrandedTemplates.welcomeEmailTemplate, {
      productName: 'Vision71 CRM',
      userName: 'Haroon',
      workspaceName: 'Sales',
      dashboardUrl: 'https://crm.vision71.example',
    });

    expect(rendered.html).toContain('https://cdn.vision71.example/v71.png');
    expect(rendered.html).toContain('https://cdn.vision71.example/crm-logo.png');
    expect(rendered.html).toContain('Powered by Vision71 Technologies');
    expect(rendered.html).not.toContain('APPLICATION LOGO PLACEHOLDER');
  });
});
