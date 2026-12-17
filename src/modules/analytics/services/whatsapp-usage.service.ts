import { HttpError } from '../../auth/http-error'
import { rateForCategory } from '../../../shared/whatsapp/pricing'
import {
  WhatsappUsageRepository,
  type CategoryCount,
  type WhatsappUsageCounts,
} from '../repositories/whatsapp-usage.repository'
import type { DateRange } from '../types/analytics.types'

export type WhatsappUsageResponse = {
  period: { from: string; to: string }
  outbound: {
    sent: number
    delivered: number
    charged: number
    free: number
    unclassified: number
  }
  templates: { sent: number; delivered: number; charged: number }
  spendEstimate: {
    mxn: number
    byCategory: Array<{ category: string; count: number; mxn: number | null }>
  }
}

export type LeadMessageStats = {
  outboundSent: number
  delivered: number
  charged: number
  templatesSent: number
  templateSpendMxn: number
}

export type WhatsappUsageDeps = {
  counts(range: DateRange): Promise<WhatsappUsageCounts>
  countsByChargedCategory(range: DateRange): Promise<CategoryCount[]>
  conversationCounts(conversationId: string): Promise<WhatsappUsageCounts>
  conversationChargedCategories(conversationId: string): Promise<CategoryCount[]>
}

const MONTH_RE = /^\d{4}-\d{2}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function round2(x: number): number {
  return Math.round(x * 100) / 100
}

function spendOf(categories: CategoryCount[]): {
  mxn: number
  byCategory: WhatsappUsageResponse['spendEstimate']['byCategory']
} {
  let mxn = 0
  const byCategory = categories.map((c) => {
    const rate = rateForCategory(c.category)
    const categoryMxn = rate === null ? null : round2(rate * c.count)
    if (categoryMxn !== null) mxn += categoryMxn
    return { category: c.category, count: c.count, mxn: categoryMxn }
  })
  return { mxn: round2(mxn), byCategory }
}

/** Rango de fechas para el mes calendario YYYY-MM (bounds UTC, como el resto de Analytics). */
export function monthBoundsUtc(month: string): DateRange {
  const [year, m] = month.split('-').map(Number)
  return {
    start: new Date(Date.UTC(year, m - 1, 1)),
    end: new Date(Date.UTC(year, m, 1)),
  }
}

function resolveRange(month?: string, from?: string, to?: string): DateRange {
  if (month) {
    if (from || to) {
      throw new HttpError(
        'Usa month o from/to, no ambas combinaciones.',
        400,
        'VALIDATION_ERROR'
      )
    }
    if (!MONTH_RE.test(month)) {
      throw new HttpError('month debe ser YYYY-MM.', 400, 'VALIDATION_ERROR')
    }
    return monthBoundsUtc(month)
  }
  if (!from || !to) {
    // Default: mes calendario en curso.
    const now = new Date()
    return monthBoundsUtc(
      `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    )
  }
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    throw new HttpError('from/to deben ser YYYY-MM-DD.', 400, 'VALIDATION_ERROR')
  }
  if (from > to) {
    throw new HttpError('from debe ser anterior o igual a to.', 400, 'VALIDATION_ERROR')
  }
  const start = new Date(`${from}T00:00:00.000Z`)
  const toDate = new Date(`${to}T00:00:00.000Z`)
  toDate.setUTCDate(toDate.getUTCDate() + 1)
  return { start, end: toDate }
}

export class WhatsappUsageService {
  constructor(private readonly repo: WhatsappUsageDeps = new WhatsappUsageRepository()) {}

  async usage(month?: string, from?: string, to?: string): Promise<WhatsappUsageResponse> {
    const range = resolveRange(month, from, to)
    const [counts, categories] = await Promise.all([
      this.repo.counts(range),
      this.repo.countsByChargedCategory(range),
    ])
    const spend = spendOf(categories)
    return {
      period: { from: range.start.toISOString(), to: range.end.toISOString() },
      outbound: {
        sent: counts.sent,
        delivered: counts.delivered,
        charged: counts.charged,
        free: counts.free,
        unclassified: counts.unclassified,
      },
      templates: {
        sent: counts.templatesSent,
        delivered: counts.templatesDelivered,
        charged: counts.templatesCharged,
      },
      spendEstimate: spend,
    }
  }

  /** Contadores del lead (C5): históricos del conversación, sin frontera de fecha. */
  async conversationStats(conversationId: string): Promise<LeadMessageStats> {
    const [counts, categories] = await Promise.all([
      this.repo.conversationCounts(conversationId),
      this.repo.conversationChargedCategories(conversationId),
    ])
    // El costo por plantilla: solo categorías COBRADAS ligadas a mensajes del
    // lead. Approx: todo lo cobrado va a templateSpend (las plantillas son el
    // único tráfico cobrado post-ventana; el free service no cuesta).
    const spend = spendOf(categories).mxn
    return {
      outboundSent: counts.sent,
      delivered: counts.delivered,
      charged: counts.charged,
      templatesSent: counts.templatesSent,
      templateSpendMxn: spend,
    }
  }
}
