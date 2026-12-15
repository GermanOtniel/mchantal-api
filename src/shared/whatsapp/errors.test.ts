import { describe, it, expect } from 'vitest'
import {
  WhatsAppProviderError,
  isUndeliverableError,
  isWindowClosedError,
  mapProviderError,
  parseMetaErrorPayload,
} from './errors'

describe('parseMetaErrorPayload', () => {
  it('extrae code, error_subcode y fbtrace_id', () => {
    const raw = JSON.stringify({
      error: { message: 'Re-engagement message', code: 131047, error_subcode: 2494010, fbtrace_id: 'AbC123' },
    })
    expect(parseMetaErrorPayload(raw)).toEqual({ code: 131047, subcode: 2494010, fbtraceId: 'AbC123' })
  })

  it('body no-JSON → objeto vacío', () => {
    expect(parseMetaErrorPayload('<html>502 Bad Gateway</html>')).toEqual({})
  })

  it('JSON sin error → objeto vacío', () => {
    expect(parseMetaErrorPayload('{"ok":true}')).toEqual({})
  })
})

describe('WhatsAppProviderError', () => {
  it('expone status y códigos de Meta', () => {
    const err = new WhatsAppProviderError('boom', 400, 131047, undefined, 'trace-1')
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('WhatsAppProviderError')
    expect(err.status).toBe(400)
    expect(err.metaCode).toBe(131047)
    expect(err.fbtraceId).toBe('trace-1')
  })
})

describe('isWindowClosedError / isUndeliverableError', () => {
  it('131047 y 470 son ventana cerrada', () => {
    expect(isWindowClosedError(new WhatsAppProviderError('x', 400, 131047))).toBe(true)
    expect(isWindowClosedError(new WhatsAppProviderError('x', 400, 470))).toBe(true)
  })

  it('131026 y 131049 son no entregable', () => {
    expect(isUndeliverableError(new WhatsAppProviderError('x', 400, 131026))).toBe(true)
    expect(isUndeliverableError(new WhatsAppProviderError('x', 400, 131049))).toBe(true)
  })

  it('otros errores no clasifican', () => {
    expect(isWindowClosedError(new Error('boom'))).toBe(false)
    expect(isUndeliverableError(new WhatsAppProviderError('x', 500, 131053))).toBe(false)
  })
})

describe('mapProviderError', () => {
  it('131047 → 409 WINDOW_CLOSED', () => {
    const mapped = mapProviderError(new WhatsAppProviderError('x', 400, 131047))
    expect(mapped).toMatchObject({ statusCode: 409, code: 'WINDOW_CLOSED' })
    expect(mapped?.message).toMatch(/24 h/)
  })

  it('470 → 409 WINDOW_CLOSED', () => {
    expect(mapProviderError(new WhatsAppProviderError('x', 400, 470))).toMatchObject({
      statusCode: 409,
      code: 'WINDOW_CLOSED',
    })
  })

  it('131026 → 422 UNDELIVERABLE', () => {
    expect(mapProviderError(new WhatsAppProviderError('x', 400, 131026))).toMatchObject({
      statusCode: 422,
      code: 'UNDELIVERABLE',
    })
  })

  it('token inválido (190) → 502 WHATSAPP_AUTH_ERROR', () => {
    expect(mapProviderError(new WhatsAppProviderError('x', 401, 190))).toMatchObject({
      statusCode: 502,
      code: 'WHATSAPP_AUTH_ERROR',
    })
  })

  it('otro error del provider (no clasificado) → null: el endpoint conserva su rama genérica', () => {
    expect(mapProviderError(new WhatsAppProviderError('x', 500))).toBeNull()
  })

  it('error no tipado → null (el controller conserva su rama actual)', () => {
    expect(mapProviderError(new Error('boom'))).toBeNull()
  })
})
