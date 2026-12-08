import { describe, it, expect } from 'vitest'
import {
  CUSTOMER_WINDOW_MS,
  computeCustomerWindow,
} from './customer-window'

const NOW = new Date('2026-12-08T12:00:00.000Z')

function minutesAgo(minutes: number): Date {
  return new Date(NOW.getTime() - minutes * 60 * 1000)
}

describe('computeCustomerWindow', () => {
  it('sin inbound → never', () => {
    expect(computeCustomerWindow(null, NOW)).toEqual({
      status: 'never',
      lastInboundAt: null,
      expiresAt: null,
      remainingMs: 0,
    })
    expect(computeCustomerWindow(undefined, NOW).status).toBe('never')
  })

  it('fecha inválida → never', () => {
    expect(computeCustomerWindow(new Date('not-a-date'), NOW).status).toBe('never')
  })

  it('inbound hace 1 h → open con expiresAt = inbound + 24 h', () => {
    const last = minutesAgo(60)
    const w = computeCustomerWindow(last, NOW)
    expect(w.status).toBe('open')
    expect(w.lastInboundAt).toBe(last.toISOString())
    expect(w.expiresAt).toBe(new Date(last.getTime() + CUSTOMER_WINDOW_MS).toISOString())
    expect(w.remainingMs).toBe(23 * 60 * 60 * 1000)
  })

  it('inbound hace 23 h 30 min → closing', () => {
    expect(computeCustomerWindow(minutesAgo(23 * 60 + 30), NOW).status).toBe('closing')
  })

  it('inbound hace exactamente 24 h → closed', () => {
    const w = computeCustomerWindow(new Date(NOW.getTime() - CUSTOMER_WINDOW_MS), NOW)
    expect(w.status).toBe('closed')
    expect(w.remainingMs).toBe(0)
    expect(w.expiresAt).toBe(NOW.toISOString())
  })

  it('inbound hace 25 h → closed', () => {
    expect(computeCustomerWindow(minutesAgo(25 * 60), NOW).status).toBe('closed')
  })

  it('acepta string ISO igual que Date', () => {
    const last = minutesAgo(90)
    expect(computeCustomerWindow(last.toISOString(), NOW)).toEqual(
      computeCustomerWindow(last, NOW)
    )
  })

  it('timestamp futuro (reloj desfasado) → open con remainingMs recortado a 24 h', () => {
    const future = new Date(NOW.getTime() + 3 * 60 * 60 * 1000)
    const w = computeCustomerWindow(future, NOW)
    expect(w.status).toBe('open')
    expect(w.remainingMs).toBe(CUSTOMER_WINDOW_MS)
  })
})
