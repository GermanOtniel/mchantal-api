/**
 * Candado de costo de plantillas (proyección en lectura, sin persistir):
 * cooldown por conversación + tope global diario. Ver design
 * docs/plans/2026-12-15-plantillas-whatsapp-design.md.
 */

export type TemplateLock = {
  /** true si un envío ahora mismo sería rechazado (cooldown o tope). */
  blocked: boolean
  /** Cuando vence el cooldown por lead (ISO) tras el último envío; null si libre. */
  cooldownExpiresAt: string | null
  /** Envíos restantes en 24 h; null si el tope está desactivado o sin datos. */
  dailyRemaining: number | null
}

export type TemplateLockOptions = {
  cooldownHours: number
  /** null = sin tope configurado (queda fuera del cálculo). */
  dailyLimit: number | null
  countOutboundTemplates?: (since: Date) => Promise<number>
}

export async function computeTemplateLock(
  lastTemplateSentAt: Date | string | null | undefined,
  opts: TemplateLockOptions,
  now: Date = new Date()
): Promise<TemplateLock> {
  let blocked = false
  let cooldownExpiresAt: string | null = null

  if (lastTemplateSentAt != null && opts.cooldownHours > 0) {
    const last =
      lastTemplateSentAt instanceof Date
        ? lastTemplateSentAt
        : new Date(lastTemplateSentAt)
    if (!Number.isNaN(last.getTime())) {
      const expiresAt = new Date(last.getTime() + opts.cooldownHours * 3_600_000)
      if (now < expiresAt) {
        blocked = true
        cooldownExpiresAt = expiresAt.toISOString()
      }
    }
  }

  let dailyRemaining: number | null = null
  if (opts.dailyLimit != null && opts.countOutboundTemplates) {
    const sent = await opts.countOutboundTemplates(new Date(now.getTime() - 24 * 60 * 60 * 1000))
    dailyRemaining = Math.max(0, opts.dailyLimit - sent)
    if (dailyRemaining <= 0) blocked = true
  }

  return { blocked, cooldownExpiresAt, dailyRemaining }
}
