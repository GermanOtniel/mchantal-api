import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  monthBoundsUtc,
  WhatsappUsageService,
  type WhatsappUsageDeps,
} from './whatsapp-usage.service'
import type { WhatsappUsageCounts } from '../repositories/whatsapp-usage.repository'

function repo(overrides: Partial<WhatsappUsageDeps> = {}): WhatsappUsageDeps {
  const counts: WhatsappUsageCounts = {
    sent: 10,
    delivered: 8,
    charged: 3,
    free: 4,
    unclassified: 1,
    templatesSent: 5,
    templatesDelivered: 4,
    templatesCharged: 3,
  }
  return {
    counts: vi.fn(async () => counts),
    countsByChargedCategory: vi.fn(async () => [
      { category: 'marketing', count: 2 },
      { category: 'service', count: 1 },
      { category: 'meta_business_agent', count: 1 },
    ]),
    conversationCounts: vi.fn(async () => ({ ...counts, sent: 4, delivered: 3, charged: 2, free: 0, unclassified: 0, templatesSent: 2, templatesDelivered: 2, templatesCharged: 2 })),
    conversationChargedCategories: vi.fn(async () => [{ category: 'marketing', count: 2 }]),
    ...overrides,
  }
}

describe('WhatsappUsageService', () => {
  beforeEach(() => vi.clearAllMocks())

  it('month=2026-12 decodifica a bounds UTC del mes calendario', () => {
    const r = monthBoundsUtc('2026-12')
    expect(r.start.toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(r.end.toISOString()).toBe('2027-01-01T00:00:00.000Z')
  })

  it('usage() devuelve contadores y gasto estimado por categoría redondeado a 2 dec', async () => {
    const svc = new WhatsappUsageService(repo())
    const res = await svc.usage('2026-12')
    expect(res.outbound).toEqual({ sent: 10, delivered: 8, charged: 3, free: 4, unclassified: 1 })
    expect(res.templates).toEqual({ sent: 5, delivered: 4, charged: 3 })
    // Por categoría redondeada a 2 dec: marketing 2*0.7298=1.4596→1.46 ; service 0.1565→0.16 ; meta_business_agent sin tarifa → mxn null
    expect(res.spendEstimate.mxn).toBeCloseTo(1.46 + 0.16, 5)
    const unknown = res.spendEstimate.byCategory.find((c) => c.category === 'meta_business_agent')
    expect(unknown?.mxn).toBeNull()
  })

  it('usa el mes en curso cuando no se pasa nada', async () => {
    const r = repo()
    const svc = new WhatsappUsageService(r)
    await svc.usage()
    const now = new Date()
    const expected = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    expect(r.counts).toHaveBeenCalledWith(monthBoundsUtc(expected))
  })

  it('acepta from/to explícitos (to incluye el día completo)', async () => {
    const r = repo()
    const svc = new WhatsappUsageService(r)
    await svc.usage(undefined, '2026-12-01', '2026-12-05')
    const call = (r.counts as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(call.start.toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(call.end.toISOString()).toBe('2026-12-06T00:00:00.000Z')
  })

  it('rechaza month + from/to a la vez y fechas malformadas', async () => {
    const svc = new WhatsappUsageService(repo())
    await expect(svc.usage('2026-12', '2026-12-01')).rejects.toMatchObject({ statusCode: 400 })
    await expect(svc.usage('septiembre')).rejects.toMatchObject({ statusCode: 400 })
    await expect(svc.usage(undefined, '2026-12-05', '2026-12-01')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('conversationStats() calcula el costo del lead (2 marketing ≈ 1.46)', async () => {
    const svc = new WhatsappUsageService(repo())
    const stats = await svc.conversationStats('conv-1')
    expect(stats.outboundSent).toBe(4)
    expect(stats.charged).toBe(2)
    expect(stats.templatesSent).toBe(2)
    expect(stats.templateSpendMxn).toBeCloseTo(1.46, 5)
  })

  it('lead sin nada cobrado → costo 0', async () => {
    const svc = new WhatsappUsageService(repo({
      conversationCounts: async () => ({
        sent: 6, delivered: 6, charged: 0, free: 6, unclassified: 0,
        templatesSent: 0, templatesDelivered: 0, templatesCharged: 0,
      }),
      conversationChargedCategories: async () => [],
    }))
    const stats = await svc.conversationStats('conv-2')
    expect(stats.templateSpendMxn).toBe(0)
    expect(stats.charged).toBe(0)
  })
})
