export interface EmailTemplate {
  /** Unique template identifier, e.g. "welcome-email" or "order-confirmation". */
  id: string;
  /** Optional semantic version for audit tracking, e.g. "1.0.0". */
  version?: string;
  /** Subject line template supporting {{variable}} placeholders. */
  subject: string;
  /** HTML body template supporting {{variable}} placeholders (values are HTML-escaped). */
  html: string;
  /** Plain-text body template supporting {{variable}} placeholders. */
  text: string;
  /**
   * Optional explicit list of required variables.
   * Any {{variable}} referenced in subject/html/text is always required automatically.
   */
  requiredVariables?: string[];
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}
