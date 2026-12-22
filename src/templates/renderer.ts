import { TemplateRenderError } from '../errors';
import { EmailTemplate, RenderedEmail } from './types';

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes HTML special characters to prevent markup injection / XSS in email bodies.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

/**
 * Strips CR/LF characters from email subjects to prevent header injection.
 */
function sanitizeSubject(subject: string): string {
  return subject.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Extracts all unique placeholder variable paths (e.g. "user.name") from a template string.
 */
export function extractPlaceholders(templateStr: string): string[] {
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  PLACEHOLDER_REGEX.lastIndex = 0;

  while ((match = PLACEHOLDER_REGEX.exec(templateStr)) !== null) {
    if (match[1]) {
      found.add(match[1]);
    }
  }

  return Array.from(found);
}

/**
 * Resolves a dot-delimited path safely against a plain variables object.
 * Blocks prototype-pollution keys (__proto__, constructor, prototype).
 */
function resolveVariablePath(
  variables: Record<string, unknown>,
  path: string
): unknown {
  const segments = path.split('.');
  let current: unknown = variables;

  for (const segment of segments) {
    if (
      segment === '__proto__' ||
      segment === 'constructor' ||
      segment === 'prototype'
    ) {
      return undefined;
    }
    if (
      current === null ||
      current === undefined ||
      typeof current !== 'object'
    ) {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

function formatValue(value: unknown): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : undefined;
  }
  if (typeof value === 'boolean') {
    return String(value);
  }
  // Reject raw objects/arrays/functions/symbols so templates never render "[object Object]".
  return undefined;
}

function interpolate(
  templateStr: string,
  resolvedValues: Map<string, string>,
  shouldEscapeHtml: boolean
): string {
  return templateStr.replace(PLACEHOLDER_REGEX, (_match, key: string) => {
    const raw = resolvedValues.get(key) ?? '';
    return shouldEscapeHtml ? escapeHtml(raw) : raw;
  });
}

/**
 * Strictly renders an EmailTemplate using {{variable}} placeholders.
 * - Throws TemplateRenderError if any required or referenced variable is missing, null, undefined, or non-primitive.
 * - HTML-escapes all values interpolated into the HTML body.
 * - Sanitizes CR/LF characters from the rendered subject line.
 */
export function renderEmailTemplate(
  template: EmailTemplate,
  variables: Record<string, unknown>
): RenderedEmail {
  const requiredKeys = new Set<string>([
    ...extractPlaceholders(template.subject),
    ...extractPlaceholders(template.html),
    ...extractPlaceholders(template.text),
    ...(template.requiredVariables ?? []),
  ]);

  const missing: string[] = [];
  const resolvedValues = new Map<string, string>();

  for (const key of requiredKeys) {
    const rawValue = resolveVariablePath(variables, key);
    const formatted = formatValue(rawValue);
    if (formatted === undefined) {
      missing.push(key);
    } else {
      resolvedValues.set(key, formatted);
    }
  }

  if (missing.length > 0) {
    throw new TemplateRenderError(template.id, missing.sort());
  }

  return {
    subject: sanitizeSubject(interpolate(template.subject, resolvedValues, false)),
    html: interpolate(template.html, resolvedValues, true),
    text: interpolate(template.text, resolvedValues, false),
  };
}
