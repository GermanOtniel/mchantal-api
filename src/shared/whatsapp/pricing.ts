/**
 * Rate card de Meta para México, vigente desde 2026-10-01, en MXN (moneda de
 * la cuenta de messaging). Fuente: developers.facebook.com/docs/.../pricing +
 * PDFs de rate card; verificado 2026-12-15. Cambiar una tarifa = tocar aquí,
 * con comentario de vigencia (no env: el histórico de la proyección depende de
 * estas constantes).
 */
export const WHATSAPP_RATES_MXN = {
  MARKETING: 0.7298,
  UTILITY: 0.1565,
  AUTHENTICATION: 0.1565,
  SERVICE: 0.1565,
} as const

export const RATE_CARD_EFFECTIVE = '2026-10-01'

/** Tarifa MXN por categoría de pricing de Meta (lowercase en el webhook). */
export function rateForCategory(category: string): number | null {
  switch (String(category).toUpperCase()) {
    case 'MARKETING': return WHATSAPP_RATES_MXN.MARKETING
    case 'UTILITY': return WHATSAPP_RATES_MXN.UTILITY
    case 'AUTHENTICATION': return WHATSAPP_RATES_MXN.AUTHENTICATION
    case 'SERVICE':
    case 'GROUP_SERVICE': return WHATSAPP_RATES_MXN.SERVICE
    default: return null
  }
}
