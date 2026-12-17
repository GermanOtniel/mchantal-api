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
}

/** Guard del envío (lo implementa TemplateService). 404/422 según estado. */
export interface TemplateResolverPort {
  resolveTemplate(templateId: string): Promise<MessageTemplateData>
}
