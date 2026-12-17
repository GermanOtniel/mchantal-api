import { HttpError } from '../../auth/http-error'

const GRAPH_BASE = 'https://graph.facebook.com'
const GRAPH_VERSION = 'v23.0'
const CACHE_TTL_MS = 15 * 60 * 1000

export type MetaUsagePoint = { date: string; volume: number; cost: number }
export type WhatsappMetaUsage = {
  granularity: 'DAILY'
  volume: number
  cost: number
  byDay: MetaUsagePoint[]
}

type DataPoint = { start: unknown; end: unknown; volume?: unknown; cost?: unknown }

function toEpochSeconds(iso: string): number {
  return Math.floor(Date.parse(iso) / 1000)
}

function pointToDay(p: DataPoint): MetaUsagePoint | null {
  const start = typeof p.start === 'number' ? p.start : Number(p.start)
  if (!Number.isFinite(start)) return null
  const volume = Number(p.volume ?? 0)
  const cost = Number(p.cost ?? 0)
  return {
    date: new Date(start * 1000).toISOString().slice(0, 10),
    volume: Number.isFinite(volume) ? volume : 0,
    cost: Number.isFinite(cost) ? cost : 0,
  }
}

/**
 * Tile de consumo OFICIAL de Meta (campo pricing_analytics), verificado contra
 * Graph el 2026-12-17:
 *   GET /{cuenta_mensajeria}?fields=pricing_analytics.metric_types(["COST","VOLUME"])
 *        .start({epoch}).end({epoch}).granularity(DAILY)
 * Respuesta: pricing_analytics.data[].data_points[{start,end,volume,cost}]
 * (costo en la moneda de la cuenta, MXN). Lookback máx: 1 año (desde
 * 2025-12-01 PT). Cache en memoria 15 min (el dato es del día, no en vivo).
 */
export class WhatsappMetaUsageService {
  private readonly cache = new Map<string, { at: number; data: WhatsappMetaUsage }>()

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async usage(fromIso: string, toIso: string): Promise<WhatsappMetaUsage> {
    const wabaId = process.env.WHATSAPP_WABA_ID
    const token = process.env.WHATSAPP_ACCESS_TOKEN
    if (!wabaId || !token) {
      throw new HttpError(
        'Env WHATSAPP_WABA_ID/WHATSAPP_ACCESS_TOKEN no configurado.',
        503,
        'META_USAGE_UNAVAILABLE'
      )
    }

    const key = `${wabaId}:${fromIso}:${toIso}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data

    const url =
      `${GRAPH_BASE}/${GRAPH_VERSION}/${encodeURIComponent(wabaId)}` +
      `?fields=pricing_analytics.metric_types(["COST","VOLUME"])` +
      `.start(${toEpochSeconds(fromIso)}).end(${toEpochSeconds(toIso)})` +
      `.granularity(DAILY)`

    let payload: { pricing_analytics?: { data?: Array<{ data_points?: DataPoint[] }> }; error?: { message?: string; fbtrace_id?: string; error_user_msg?: string } }
    try {
      const res = await this.fetchImpl(url, {
        headers: { Authorization: `Bearer ${token}` },
      })
      payload = (await res.json()) as typeof payload
    } catch (e) {
      throw new HttpError(
        `No se pudo leer pricing_analytics de Meta: ${(e as Error).message}`,
        503,
        'META_USAGE_UNAVAILABLE'
      )
    }

    if (payload.error) {
      const { message, error_user_msg, fbtrace_id } = payload.error
      throw new HttpError(
        `Meta rechazó pricing_analytics: ${error_user_msg ?? message ?? 'error desconocido'}${
          fbtrace_id ? ` (fbtrace: ${fbtrace_id})` : ''
        }`,
        503,
        'META_USAGE_UNAVAILABLE'
      )
    }

    const points = (payload.pricing_analytics?.data ?? []).flatMap((d) => d.data_points ?? [])
    const byDay = points
      .map(pointToDay)
      .filter((d): d is MetaUsagePoint => d !== null)
      .sort((a, b) => a.date.localeCompare(b.date))
    const data: WhatsappMetaUsage = {
      granularity: 'DAILY',
      volume: byDay.reduce((acc, d) => acc + d.volume, 0),
      cost: Math.round(byDay.reduce((acc, d) => acc + d.cost, 0) * 100) / 100,
      byDay,
    }
    this.cache.set(key, { at: Date.now(), data })
    return data
  }
}
