import { getEnv } from '../../config/env'
import { MessageTemplateRepository } from './repositories/message-template.repository'
import { TemplateService } from './services/template.service'

let instance: TemplateService | null = null

/** Singleton del snapshot de plantillas (WABA del env). */
export function getTemplateService(): TemplateService {
  if (!instance) {
    const env = getEnv()
    instance = new TemplateService({
      templates: new MessageTemplateRepository(),
      wabaId: env.whatsapp.templates.wabaId,
      accessToken: env.whatsapp.meta.accessToken,
    })
  }
  return instance
}

export function resetTemplateService(): void {
  instance = null
}
