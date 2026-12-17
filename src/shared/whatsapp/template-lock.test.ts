import { describe, it, expect, vi } from 'vitest'
import { computeTemplateLock } from './template-lock'

const hoursAgo = (h: number, minutes = 0) => new Date(Date.now() - (h * 60 + minutes) * 60 * 1000)

describe('computeTemplateLock', () => {
  it('envío hace 2 h con cooldown 24 h → blocked con expiresAt (~22 h)', async () => {
    const lock = await computeTemplateLock(hoursAgo(2), { cooldownHours: 24, dailyLimit: null })
    expect(lock.blocked).toBe(true)
    expect(new Date(lock.cooldownExpiresAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 21 * 60 * 60 * 1000)
    expect(lock.dailyRemaining).toBeNull()
  })

  it('envío hace 30 h → libre y sin expiresAt', async () => {
    const lock = await computeTemplateLock(hoursAgo(30), { cooldownHours: 24, dailyLimit: null })
    expect(lock.blocked).toBe(false)
    expect(lock.cooldownExpiresAt).toBeNull()
  })

  it('tope global alcanzado → blocked con dailyRemaining 0', async () => {
    const count = vi.fn(async () => 5)
    const lock = await computeTemplateLock(null, {
      cooldownHours: 24,
      dailyLimit: 5,
      countOutboundTemplates: count,
    })
    expect(lock.dailyRemaining).toBe(0)
    expect(lock.blocked).toBe(true)
    expect(count).toHaveBeenCalledWith(expect.any(Date))
  })

  it('aún hay cupo → no bloquea y descuenta', async () => {
    const lock = await computeTemplateLock(null, {
      cooldownHours: 24,
      dailyLimit: 5,
      countOutboundTemplates: vi.fn(async () => 2),
    })
    expect(lock.blocked).toBe(false)
    expect(lock.dailyRemaining).toBe(3)
  })

  it('sin datos de conteo y sin envío → libre, dailyRemaining null', async () => {
    const lock = await computeTemplateLock(null, { cooldownHours: 24, dailyLimit: 5 })
    expect(lock).toEqual({ blocked: false, cooldownExpiresAt: null, dailyRemaining: null })
  })

  it('acepta string ISO como ancla', async () => {
    const iso = hoursAgo(1).toISOString()
    const lock = await computeTemplateLock(iso, { cooldownHours: 24, dailyLimit: null })
    expect(lock.blocked).toBe(true)
  })
})
