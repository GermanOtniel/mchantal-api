/**
 * Ventana de servicio al cliente de WhatsApp (customer service window).
 *
 * Meta solo permite mensajes NO-plantilla mientras la ventana está abierta: 24 h
 * que se abren y se reinician con cada mensaje del usuario. Fuera de ella solo se
 * pueden enviar plantillas aprobadas. Ver design
 * docs/plans/2026-12-08-ventana-24h-whatsapp-design.md.
 */

export const CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000
/** Debajo de este remanente la UI avisa "por cerrarse". */
export const WINDOW_CLOSING_MS = 60 * 60 * 1000
/**
 * Margen de cortesía del guard: si dudamos, dejamos intentar el envío y que Meta
 * decida (perder un envío legítimo por un reloj desfasado es peor que un 400).
 */
export const WINDOW_SEND_GRACE_MS = 5 * 60 * 1000

export type CustomerWindowStatus = 'open' | 'closing' | 'closed' | 'never'

export type CustomerWindow = {
  status: CustomerWindowStatus
  lastInboundAt: string | null
  expiresAt: string | null
  remainingMs: number
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (value == null) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function computeCustomerWindow(
  lastInboundAt: Date | string | null | undefined,
  now: Date = new Date()
): CustomerWindow {
  const date = toDate(lastInboundAt)
  if (!date) {
    return { status: 'never', lastInboundAt: null, expiresAt: null, remainingMs: 0 }
  }

  const expiresAt = new Date(date.getTime() + CUSTOMER_WINDOW_MS)
  // Recorte a [0, 24h]: un timestamp futuro (reloj desfasado) no debe reportar
  // "cierra en 30 horas".
  const rawRemaining = expiresAt.getTime() - now.getTime()
  const remainingMs = Math.max(0, Math.min(rawRemaining, CUSTOMER_WINDOW_MS))

  const status: CustomerWindowStatus =
    rawRemaining <= 0 ? 'closed' : remainingMs <= WINDOW_CLOSING_MS ? 'closing' : 'open'

  return {
    status,
    lastInboundAt: date.toISOString(),
    expiresAt: expiresAt.toISOString(),
    remainingMs,
  }
}

/**
 * true cuando el guard del API debe RECHAZAR un envío libre. Sólo la ventana
 * claramente cerrada (más el margen) bloquea; `never` no bloquea porque la falta
 * de dato no prueba que la ventana esté cerrada — Meta lo rechazará con 131047 y
 * ese error se mapea igual a WINDOW_CLOSED.
 */
export function isFreeFormBlocked(
  window: CustomerWindow,
  now: Date = new Date()
): boolean {
  if (window.status !== 'closed' || !window.expiresAt) return false
  return now.getTime() > new Date(window.expiresAt).getTime() + WINDOW_SEND_GRACE_MS
}
