import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WhatsappMetaUsageService } from './whatsapp-meta-usage.service'

const okPayload = {
  pricing_analytics: {
    data: [
      { data_points: [{ start: 1796087000, volume: 10, cost: 1.46 }] },
      { data_points: [{ start: 1796170000, volume: 5, cost: 0 }] },
    ],
  },
}

function fetchOk(payload: unknown, times = 1) {
  return vi.fn(async () => ({ json: async () => payload })) as unknown as typeof fetch
}

describe('WhatsappMetaUsageService', () => {
  const prevWaba = process.env.WHATSAPP_WABA_ID
  const prevTok = process.env.WHATSAPP_ACCESS_TOKEN
  beforeEach(() => {
    process.env.WHATSAPP_WABA_ID = '1472795741033450'
    process.env.WHATSAPP_ACCESS_TOKEN = 'tok'
  })
  afterEach(() => {
    process.env.WHATSAPP_WABA_ID = prevWaba
    process.env.WHATSAPP_ACCESS_TOKEN = prevTok
  })

  it('suma volume/cost de los data_points y ordena por día', async () => {
    const svc = new WhatsappMetaUsageService(fetchOk(okPayload))
    const res = await svc.usage('2026-12-01T00:00:00.000Z', '2026-12-18T00:00:00.000Z')
    expect(res.granularity).toBe('DAILY')
    expect(res.volume).toBe(15)
    expect(res.cost).toBeCloseTo(1.46)
    expect(res.byDay.map((d) => d.volume)).toEqual([10, 5])
    expect(res.byDay[0].date).toBe('2026-12-01')
  })

  it('la URL lleva la forma verificada de pricing_analytics', async () => {
    const f = vi.fn(async () => ({ json: async () => okPayload })) as unknown as typeof fetch
    const svc = new WhatsappMetaUsageService(f)
    await svc.usage('2026-12-01T00:00:00.000Z', '2026-12-18T00:00:00.000Z')
    const url = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    expect(url).toContain('/v23.0/1472795741033450?fields=pricing_analytics')
    expect(url).toContain('metric_types(["COST","VOLUME"])')
    expect(url).toContain('granularity(DAILY)')
  })

  it('error de Meta → 503 META_USAGE_UNAVAILABLE con el mensaje de Meta', async () => {
    const svc = new WhatsappMetaUsageService(fetchOk({
      error: { message: 'Invalid parameter', error_user_msg: 'Fuera de rango', fbtrace_id: 'X1' },
    }))
    await expect(svc.usage('2026-12-01T00:00:00.000Z', '2026-12-18T00:00:00.000Z'))
      .rejects.toMatchObject({ statusCode: 503, code: 'META_USAGE_UNAVAILABLE' })
  })

  it('sin envs → 503 sin llamar a la red', async () => {
    delete process.env.WHATSAPP_WABA_ID
    const f = vi.fn()
    const svc = new WhatsappMetaUsageService(f as unknown as typeof fetch)
    await expect(svc.usage('2026-12-01T00:00:00.000Z', '2026-12-18T00:00:00.000Z'))
      .rejects.toMatchObject({ statusCode: 503 })
    expect(f).not.toHaveBeenCalled()
  })

  it('cache: la segunda llamada en 15 min no vuelve a pedir a la red', async () => {
    const f = vi.fn(async () => ({ json: async () => okPayload })) as unknown as typeof fetch
    const svc = new WhatsappMetaUsageService(f)
    await svc.usage('2026-12-01T00:00:00.000Z', '2026-12-18T00:00:00.000Z')
    await svc.usage('2026-12-01T00:00:00.000Z', '2026-12-18T00:00:00.000Z')
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1)
  })
})

