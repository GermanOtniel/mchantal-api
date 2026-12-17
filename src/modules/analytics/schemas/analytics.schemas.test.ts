import { Value } from '@sinclair/typebox/value'
import { describe, expect, it } from 'vitest'
import { WhatsappUsageQuerySchema } from './analytics.schemas'

describe('WhatsappUsageQuerySchema — patrón de month/from/to', () => {
  it('acepta YYYY-MM y YYYY-MM-DD (regresión del escape \\d en pattern)', () => {
    expect(Value.Check(WhatsappUsageQuerySchema, { month: '2026-12' })).toBe(true)
    expect(Value.Check(WhatsappUsageQuerySchema, { from: '2026-12-01', to: '2026-12-18' })).toBe(true)
  })

  it('rechaza valores sin el formato (si el pattern pierde los \\, este test explota)', () => {
    expect(Value.Check(WhatsappUsageQuerySchema, { month: 'diciembre' })).toBe(false)
    expect(Value.Check(WhatsappUsageQuerySchema, { month: '2026-1' })).toBe(false)
    expect(Value.Check(WhatsappUsageQuerySchema, { month: 'x2026-12y' })).toBe(false)
    expect(Value.Check(WhatsappUsageQuerySchema, { from: '2026-12-01', to: 'ayer' })).toBe(false)
  })
})
