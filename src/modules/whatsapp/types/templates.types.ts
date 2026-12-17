/**
 * Tipos del snapshot de plantillas de WhatsApp (message_templates) y su puerto
 * de repositorio. Ver design docs/plans/2026-12-15-plantillas-whatsapp-design.md.
 */

/** POSITIONAL: {{1}}.. / NAMED: {{nombre}}. Meta devuelve el formato en mayúsculas. */
export type TemplateParameterFormat = 'POSITIONAL' | 'NAMED' | (string & {})

export type TemplateComponent = Record<string, unknown>

export type TemplateButton = Record<string, unknown>

export type MessageTemplateData = {
  id: string
  wabaId: string
  metaTemplateId: string
  name: string
  language: string
  /** MARKETING | UTILITY | AUTHENTICATION (más valores que Meta pueda añadir). */
  category: string
  /** APPROVED | PENDING | REJECTED | PAUSED | DISABLED | ARCHIVED | ... */
  status: string
  parameterFormat: TemplateParameterFormat
  bodyText: string | null
  headerText: string | null
  footerText: string | null
  buttons: TemplateButton[] | null
  components: TemplateComponent[]
  variablesCount: number
  rejectedReason: string | null
  qualityScore: string | null
  lastSyncedAt: Date
}

export type MessageTemplateUpsertData = Omit<MessageTemplateData, 'id' | 'wabaId'>

export interface MessageTemplateRepositoryPort {
  /** Upsert del snapshot de Meta por `meta_template_id`; devuelve filas procesadas. */
  upsertMany(wabaId: string, rows: MessageTemplateUpsertData[]): Promise<number>
  findById(id: string): Promise<MessageTemplateData | null>
  listApproved(wabaId: string): Promise<MessageTemplateData[]>
  /** Vista de gestión: todas las plantillas del waba, cualquier estatus. */
  listAll(wabaId: string): Promise<MessageTemplateData[]>
  /** Baja local tras DELETE en Meta. */
  remove(id: string): Promise<void>
}

/** Guard del envío (lo implementa TemplateService). 404/422 según estado. */
export interface TemplateResolverPort {
  resolveTemplate(templateId: string): Promise<MessageTemplateData>
}

export type TemplateButtonSpec =
  | { type: 'URL'; text: string; url: string }
  | { type: 'PHONE_NUMBER'; text: string; phone_number: string }
  | { type: 'QUICK_REPLY'; text: string }

export type CreateTemplateInput = {
  name: string
  category: string
  language: string
  body: string
  examples?: string[]
  headerText?: string | null
  footerText?: string | null
  buttons?: TemplateButtonSpec[]
}

export type EditTemplateInput = Omit<CreateTemplateInput, 'name' | 'language'> & {
  category?: string
}
