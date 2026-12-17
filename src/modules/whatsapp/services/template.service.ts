import { HttpError } from '../../auth/http-error'
import { buildTemplateComponents, TemplateValidationError } from '../../../shared/whatsapp/template-builder'
import type {
  CreateTemplateInput,
  EditTemplateInput,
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

  /** ---------------------------------------------------------------
   *  CRUD de plantillas (Fase 2). Todo gated whatsapp_templates.manage
   *  en las rutas; aquí solo las reglas de Meta y validación de forma.
   *  --------------------------------------------------------------- */

  private static readonly EDITABLE_STATUSES = new Set(['APPROVED', 'REJECTED', 'PAUSED'])
  private static readonly CREATE_CATEGORIES = new Set(['MARKETING', 'UTILITY'])
  private static readonly CREATE_LANGUAGES = new Set(['es', 'es_MX'])

  async create(input: CreateTemplateInput): Promise<{ id: string; status: string; category: string }> {
    this.assertWabaConfigured()

    const name = (input.name ?? '').trim()
    if (!/^[a-z0-9_]{1,512}$/.test(name)) {
      throw new HttpError(
        'El nombre solo admite minúsculas, números y guiones bajos (sin espacios).',
        422,
        'TEMPLATE_VALIDATION_FAILED'
      )
    }
    const category = (input.category ?? '').toUpperCase()
    if (!TemplateService.CREATE_CATEGORIES.has(category)) {
      throw new HttpError('La categoría debe ser MARKETING o UTILITY.', 422, 'TEMPLATE_VALIDATION_FAILED')
    }
    if (!TemplateService.CREATE_LANGUAGES.has(input.language)) {
      throw new HttpError('El idioma debe ser es o es_MX.', 422, 'TEMPLATE_VALIDATION_FAILED')
    }
    const built = this.buildOrThrow(input)

    const created = (await this.metaJson(
      'POST',
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.deps.wabaId}/message_templates`,
      {
        name,
        language: input.language,
        category,
        parameter_format: 'POSITIONAL',
        allow_category_change: true,
        components: built.components,
      }
    )) as { id?: string; status?: string; category?: string }

    await this.fetchAndUpsertOne(created.id ?? '')
    return { id: created.id ?? '', status: created.status ?? 'PENDING', category: created.category ?? category }
  }

  async edit(templateId: string, input: EditTemplateInput): Promise<{ id: string; status: string }> {
    this.assertWabaConfigured()
    const row = await this.deps.templates.findById(templateId)
    if (!row) {
      throw new HttpError('La plantilla no existe (sincroniza con Meta).', 404, 'TEMPLATE_NOT_FOUND')
    }
    if (!TemplateService.EDITABLE_STATUSES.has(row.status)) {
      throw new HttpError(
        `La plantilla en estatus ${row.status} no se puede editar.`,
        403,
        'TEMPLATE_STATUS_NOT_EDITABLE'
      )
    }
    const category = (input.category ?? '').toUpperCase()
    if (category && row.status === 'APPROVED' && category !== row.category) {
      throw new HttpError(
        'Una plantilla aprobada no permite cambiar de categoría.',
        403,
        'TEMPLATE_STATUS_NOT_EDITABLE'
      )
    }
    const built = this.buildOrThrow(input)

    await this.metaJson('POST', `https://graph.facebook.com/${GRAPH_API_VERSION}/${row.metaTemplateId}`, {
      ...(category ? { category, allow_category_change: true } : {}),
      components: built.components,
    })

    const refreshed = await this.fetchAndUpsertOne(row.metaTemplateId)
    return { id: templateId, status: refreshed?.status ?? row.status }
  }

  async remove(templateId: string): Promise<{ deleted: true }> {
    this.assertWabaConfigured()
    const row = await this.deps.templates.findById(templateId)
    if (!row) {
      throw new HttpError('La plantilla no existe (sincroniza con Meta).', 404, 'TEMPLATE_NOT_FOUND')
    }
    if (row.status === 'DISABLED') {
      throw new HttpError(
        'Las plantillas deshabilitadas por Meta no se pueden borrar.',
        422,
        'TEMPLATE_DELETE_DISABLED'
      )
    }
    await this.metaJson(
      'DELETE',
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.deps.wabaId}/message_templates?hsm_id=${row.metaTemplateId}&name=${encodeURIComponent(row.name)}`
    )
    await this.deps.templates.remove(templateId)
    return { deleted: true }
  }

  async listForManagement(): Promise<SendableTemplate[]> {
    const rows = await this.deps.templates.listAll(this.deps.wabaId)
    return rows.map((row) => ({
      ...row,
      sendSupported: this.isSendSupported(row.components),
    }))
  }

  private assertWabaConfigured(): void {
    if (!this.deps.wabaId) {
      throw new HttpError(
        'WHATSAPP_WABA_ID no configurado: no se puede operar plantillas.',
        503,
        'WABA_NOT_CONFIGURED'
      )
    }
  }

  private buildOrThrow(input: { body: string; examples?: string[]; headerText?: string | null; footerText?: string | null; buttons?: unknown[] }) {
    try {
      return buildTemplateComponents(
        input as Parameters<typeof buildTemplateComponents>[0]
      )
    } catch (err) {
      if (err instanceof TemplateValidationError) {
        throw new HttpError(err.message, 422, 'TEMPLATE_VALIDATION_FAILED')
      }
      throw err
    }
  }

  private async metaJson(method: 'POST' | 'DELETE', url: string, body?: unknown): Promise<unknown> {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.deps.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: body != null ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    if (!res.ok) throw this.manageError(res.status, text)
    try {
      return JSON.parse(text || '{}')
    } catch {
      return {}
    }
  }

  private manageError(status: number, raw: string): HttpError {
    let message = raw
    let code: number | undefined
    let subcode: number | undefined
    let fbtrace = ''
    try {
      const parsed = JSON.parse(raw) as {
        error?: {
          message?: string
          code?: number
          error_subcode?: number
          error_user_msg?: string
          error_user_title?: string
          fbtrace_id?: string
        }
      }
      const e = parsed.error
      if (e) {
        message = [e.message, e.error_user_title, e.error_user_msg].filter(Boolean).join(' | ')
        code = e.code
        subcode = e.error_subcode
        fbtrace = e.fbtrace_id ?? ''
      }
    } catch {
      // body no-JSON
    }

    const detail = `${message} (code: ${code ?? status}${subcode != null ? ` subcode: ${subcode}` : ''}) (fbtrace: ${fbtrace}) [waba_id=${this.deps.wabaId}]`

    if (subcode === 2388024) {
      return new HttpError(
        'Ya existe una plantilla con ese nombre en ese idioma. Usa otro nombre o elimina la existente.',
        409,
        'TEMPLATE_NAME_TAKEN'
      )
    }
    if (message && /too many|24 hours|edited.*ago/i.test(message)) {
      return new HttpError(
        `Meta límita las ediciones de una plantilla aprobada a 1 cada 24 h. Intenta mañana. (${detail})`,
        429,
        'TEMPLATE_EDIT_QUOTA'
      )
    }
    if (code === 100) {
      return new HttpError(`Meta rechazó la operación de la plantilla: ${detail}`, 422, 'TEMPLATE_VALIDATION_FAILED')
    }
    return new HttpError(`No se pudo completar la operación en Meta: ${detail}`, 502, 'TEMPLATE_MANAGE_FAILED')
  }

  private async fetchAndUpsertOne(metaTemplateId: string): Promise<MessageTemplateUpsertData | null> {
    if (!metaTemplateId) return null
    const fields = 'name,status,category,language,parameter_format,components,quality_score,rejected_reason,id'
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${metaTemplateId}?fields=${encodeURIComponent(fields)}`,
      { headers: { Authorization: `Bearer ${this.deps.accessToken}` } }
    )
    if (!res.ok) return null
    const data = (await res.json()) as MetaTemplateRow | { error?: unknown }
    if (!('id' in data)) return null
    const row = toUpsertRow(data as MetaTemplateRow)
    await this.deps.templates.upsertMany(this.deps.wabaId, [row])
    return row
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
