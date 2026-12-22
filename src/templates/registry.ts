import { TemplateNotFoundError, ValidationError } from '../errors';
import { renderEmailTemplate } from './renderer';
import { EmailTemplate, RenderedEmail } from './types';

export class TemplateRegistry {
  private readonly templates = new Map<string, EmailTemplate>();

  constructor(initialTemplates: EmailTemplate[] = []) {
    for (const template of initialTemplates) {
      this.register(template);
    }
  }

  public register(template: EmailTemplate): this {
    if (!template.id || template.id.trim().length === 0) {
      throw new ValidationError('Template id must be a non-empty string.');
    }
    this.templates.set(template.id, { ...template });
    return this;
  }

  public has(templateId: string): boolean {
    return this.templates.has(templateId);
  }

  public get(templateId: string): EmailTemplate {
    const template = this.templates.get(templateId);
    if (!template) {
      throw new TemplateNotFoundError(templateId);
    }
    return template;
  }

  public listIds(): string[] {
    return Array.from(this.templates.keys());
  }

  public render(
    templateId: string,
    variables: Record<string, unknown>
  ): { template: EmailTemplate; rendered: RenderedEmail } {
    const template = this.get(templateId);
    const rendered = renderEmailTemplate(template, variables);
    return { template, rendered };
  }
}
