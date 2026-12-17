import { describe, it, expect } from 'vitest'
import { rateForCategory, WHATSAPP_RATES_MXN } from './pricing'

describe('pricing (rate card MXN oct-2026)', () => {
  it('tarifas conocidas', () => {
    expect(WHATSAPP_RATES_MXN.MARKETING).toBeCloseTo(0.7298)
    expect(WHATSAPP_RATES_MXN.UTILITY).toBeCloseTo(0.1565)
  })

  it('rateForCategory acepta el casing del webhook de Meta (lowercase)', () => {
    expect(rateForCategory('marketing')).toBeCloseTo(0.7298)
    expect(rateForCategory('service')).toBeCloseTo(0.1565)
    expect(rateForCategory('authentication')).toBeCloseTo(0.1565)
    expect(rateForCategory('group_service')).toBeCloseTo(0.1565)
  })

  it('categoría desconocida → null (no inventa tarifas)', () => {
    expect(rateForCategory('meta_business_agent')).toBeNull()
    expect(rateForCategory('')).toBeNull()
  })
})
