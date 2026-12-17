import { HttpError } from '../../auth/http-error'
import type {
  MessageTemplateData,
  MessageTemplateRepositoryPort,
  MessageTemplateUpsertData,
  TemplateComponent,
  TemplateParameterFormat,
} from '../types/templates.types'

const GRAPH_API_VERSION = 'v23.0'
const MAX_SYNC_PAGES = 20

export type TemplateServiceDeps = {
  templates: MessageTemplateRepositoryPort
  /** WABA dueño del snapshot (`WHATSAPP_WABA_ID`): '' = no configurado. */
  wabaId: string
  accessToken: string
}

export type SendableTemplate = MessageTemplateData & { sendSupported: boolean }

/**
 * Servicio del snapshot de plantillas: sincronización con Meta
 * (`GET /{waba_id}/message_templates`), listado para el picker y resolución
 * para el guard del envío. La fuente de verdad del ESTADO es Meta; esta tabla
 * es snapshot local con `last_synced_at`.
 */
export class TemplateService {
  constructor(private readonly deps: TemplateServiceDeps) {}

  isSendSupported(components: TemplateComponent[]): boolean {
    if (!Array.isArray(components) || components.length === 0) return false
    for (const comp of components) {
      const type = typeof comp.type === 'string' ? comp.type : ''
      if (type === 'HEADER') {
        const format = typeof comp.format === 'string' ? comp.format.toUpperCase() : 'TEXT'
        if (format !== 'TEXT') return false // media header: Fase 1 no envía
        const text = typeof comp.text === 'string' ? comp.text : ''
        if (text.includes('{{')) return false // variables en header: Fase 1 no
      }
      if (type === 'BUTTONS') {
        const buttons = Array.isArray(comp.buttons) ? comp.buttons : []
        for (const btn of buttons as Record<string, unknown>[]) {
          const url = typeof btn.url === 'string' ? btn.url : ''
          if (btn.type === 'URL' && url.includes('{{')) return false
        }
      }
    }
    const body = components.find((c) => c.type === 'BODY')
    return body != null && typeof body.text === 'string'
  }

  async listForSend(): Promise<SendableTemplate[]> {
    const rows = await this.deps.templates.listApproved(this.deps.wabaId)
    return rows
      .filter((row) => this.isSendSupported(row.components))
      .map((row) => ({ ...row, sendSupported: true as const }))
  }

  /**
   * Guard del envío: 404 si no existe, 422 si no está APPROVED, 422 si no es
   * soportada por la Fase 1. La validez final la reafirma Meta al enviar.
   */
  async resolveTemplate(templateId: string): Promise<MessageTemplateData> {
    const row = await this.deps.templates.findById(templateId)
    if (!row) {
      throw new HttpError('La plantilla no existe (sincroniza con Meta).', 404, 'TEMPLATE_NOT_FOUND')
    }
    if (row.status !== 'APPROVED') {
      throw new HttpError(
        'La plantilla no está aprobada por Meta y no se puede enviar.',
        422,
        'TEMPLATE_NOT_APPROVED'
      )
    }
    return row
  }

  async syncFromMeta(): Promise<{ synced: number }> {
    if (!this.deps.wabaId) {
      throw new HttpError(
        'WHATSAPP_WABA_ID no configurado: no se puede sincronizar plantillas.',
        503,
        'WABA_NOT_CONFIGURED'
      )
    }

    const fields = 'name,status,category,language,parameter_format,components,quality_score,rejected_reason,id'
    let url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.deps.wabaId}/message_templates?fields=${encodeURIComponent(fields)}&limit=100`
    const rows: MessageTemplateUpsertData[] = []

    for (let page = 0; page < MAX_SYNC_PAGES; page++) {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${this.deps.accessToken}` },
      })
      if (!res.ok) {
        const raw = await res.text()
        throw this.syncError(res.status, raw)
      }
      const data = (await res.json()) as {
        data?: MetaTemplateRow[]
        paging?: { next?: string }
      }
      rows.push(...(data.data ?? []).map((t) => toUpsertRow(t)))
      const next = data.paging?.next
      if (!next) break
      url = next
    }

    await this.deps.templates.upsertMany(this.deps.wabaId, rows)
    return { synced: rows.length }
  }

  private syncError(status: number, raw: string): HttpError {
    let detail = raw
    try {
      const parsed = JSON.parse(raw) as {
        error?: {
          message?: string
          code?: number
          error_subcode?: number
          error_user_msg?: string
          fbtrace_id?: string
          error_data?: { details?: string }
        }
      }
      const e = parsed.error
      if (e) {
        const parts = [e.message, e.error_user_msg, e.error_data?.details].filter(
          (p): p is string => typeof p === 'string' && p.length > 0
        )
        if (e.code != null) parts.push(`code: ${e.code}${e.error_subcode != null ? ` subcode: ${e.error_subcode}` : ''}`)
        detail = `${parts.join(' | ')} (fbtrace: ${e.fbtrace_id ?? ''}) [waba_id=${this.deps.wabaId}]`
      }
    } catch {
      // body no-JSON: se deja el crudo
    }
    return new HttpError(
      `No se pudo sincronizar con Meta: ${detail}`,
      502,
      'TEMPLATE_SYNC_FAILED'
    )
  }
}

type MetaTemplateRow = {
  id?: string
  name?: string
  language?: string
  status?: string
  category?: string
  parameter_format?: string
  components?: TemplateComponent[]
  quality_score?: string | { score?: string }
  rejected_reason?: string
}

function toUpsertRow(t: MetaTemplateRow): MessageTemplateUpsertData {
  const components = Array.isArray(t.components) ? t.components : []
  const bodyComponent = components.find((c) => c.type === 'BODY')
  const bodyText = bodyComponent && typeof bodyComponent.text === 'string' ? bodyComponent.text : null
  const header = components.find((c) => c.type === 'HEADER')
  const headerText = header && typeof header.text === 'string' ? header.text : null
  const footer = components.find((c) => c.type === 'FOOTER')
  const footerText = footer && typeof footer.text === 'string' ? footer.text : null
  const buttonsComp = components.find((c) => c.type === 'BUTTONS')
  const buttons = Array.isArray(buttonsComp?.buttons) && buttonsComp !== undefined
    ? (buttonsComp.buttons as Record<string, unknown>[])
    : null
  const quality =
    typeof t.quality_score === 'string'
      ? t.quality_score
      : (t.quality_score?.score ?? null)

  return {
    metaTemplateId: t.id ?? '',
    name: t.name ?? '',
    language: t.language ?? '',
    category: t.category ?? '',
    status: t.status ?? '',
    parameterFormat: normalizeFormat(t.parameter_format),
    bodyText,
    headerText,
    footerText,
    buttons,
    components,
    variablesCount: countVariables(bodyText),
    rejectedReason: t.rejected_reason ?? null,
    qualityScore: quality ?? null,
    lastSyncedAt: new Date(),
  }
}

function normalizeFormat(value: string | undefined): TemplateParameterFormat {
  return value === 'NAMED' ? 'NAMED' : value === 'POSITIONAL' ? 'POSITIONAL' : (value ?? 'POSITIONAL')
}

/** Cuenta placeholders distintos: {{1}} / {{nombre}} ({{1}} repetida cuenta 1). */
export function countVariables(text: string | null): number {
  if (!text) return 0
  const matches = text.match(/\{\{\s*([^}]+?)\s*\}\}/g)
  if (!matches) return 0
  return new Set(matches).size
}
