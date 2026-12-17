/**
 * Errores de la WhatsApp Cloud API de Meta.
 *
 * El provider lanza `WhatsAppProviderError` con el código de error de Meta
 * (`error.code`) para que el controller pueda traducirlo a una respuesta
 * accionable en vez de un 502 genérico. Ver design
 * docs/plans/2026-12-08-ventana-24h-whatsapp-design.md.
 */

/** Fuera de la ventana de 24 h sin plantilla (re-engagement). */
const WINDOW_CLOSED_CODES = new Set([131047, 470])
/** El mensaje no puede entregarse: número sin WhatsApp, sin opt-in, límite marketing. */
const UNDELIVERABLE_CODES = new Set([131026, 131049, 131030])
/** Token de acceso vencido o inválido. */
const AUTH_CODES = new Set([190])
/** Plantilla inválida al enviar: no existe, parámetros mal armados, formato. */
const TEMPLATE_INVALID_CODES = new Set([132000, 132001, 132018])

export class WhatsAppProviderError extends Error {
  readonly status: number
  readonly metaCode?: number
  readonly metaSubcode?: number
  readonly fbtraceId?: string

  constructor(
    message: string,
    status: number,
    metaCode?: number,
    metaSubcode?: number,
    fbtraceId?: string
  ) {
    super(message)
    this.name = 'WhatsAppProviderError'
    this.status = status
    this.metaCode = metaCode
    this.metaSubcode = metaSubcode
    this.fbtraceId = fbtraceId
  }
}

export type MetaErrorInfo = { code?: number; subcode?: number; fbtraceId?: string }

/** Tolera bodies que no son JSON (proxies, HTML de error, texto plano). */
export function parseMetaErrorPayload(raw: string): MetaErrorInfo {
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: unknown; error_subcode?: unknown; fbtrace_id?: unknown }
    }
    const error = parsed?.error
    if (!error) return {}
    return {
      code: typeof error.code === 'number' ? error.code : undefined,
      subcode: typeof error.error_subcode === 'number' ? error.error_subcode : undefined,
      fbtraceId: typeof error.fbtrace_id === 'string' ? error.fbtrace_id : undefined,
    }
  } catch {
    return {}
  }
}

function metaCodeOf(err: unknown): number | undefined {
  return err instanceof WhatsAppProviderError ? err.metaCode : undefined
}

export function isTemplateInvalidError(err: unknown): boolean {
  const code = metaCodeOf(err)
  return code != null && TEMPLATE_INVALID_CODES.has(code)
}

export function isWindowClosedError(err: unknown): boolean {
  const code = metaCodeOf(err)
  return code != null && WINDOW_CLOSED_CODES.has(code)
}

export function isUndeliverableError(err: unknown): boolean {
  const code = metaCodeOf(err)
  return code != null && UNDELIVERABLE_CODES.has(code)
}

export type MappedProviderError = { statusCode: number; code: string; message: string }

/**
 * Traduce un error del provider a la respuesta HTTP. `null` = no es un error del
 * provider y el controller debe seguir con su rama genérica.
 */
export function mapProviderError(err: unknown): MappedProviderError | null {
  if (!(err instanceof WhatsAppProviderError)) return null

  if (isWindowClosedError(err)) {
    return {
      statusCode: 409,
      code: 'WINDOW_CLOSED',
      message:
        'La ventana de 24 h de WhatsApp se cerró: fuera de la ventana solo puedes enviar plantillas aprobadas por Meta.',
    }
  }

  if (isUndeliverableError(err)) {
    return {
      statusCode: 422,
      code: 'UNDELIVERABLE',
      message:
        'WhatsApp no pudo entregar el mensaje (número sin WhatsApp, sin opt-in o límite de mensajes de marketing).',
    }
  }

  if (isTemplateInvalidError(err)) {
    return {
      statusCode: 422,
      code: 'TEMPLATE_INVALID',
      message:
        'Meta rechazó la plantilla (inexistente o con parámetros inválidos). Sincroniza las plantillas y revisa las variables.',
    }
  }

  if ((err.metaCode != null && AUTH_CODES.has(err.metaCode)) || err.status === 401 || err.status === 403) {
    return {
      statusCode: 502,
      code: 'WHATSAPP_AUTH_ERROR',
      message: 'El token de WhatsApp Cloud API es inválido o expiró. Revisa la configuración de Meta.',
    }
  }

  // No clasificado: cada endpoint conserva su rama genérica (502 con su propio
  // código), así no se cambia el contrato de errores existente.
  return null
}
