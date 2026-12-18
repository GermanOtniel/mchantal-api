import { describe, it, expect } from 'vitest'
import { parseMetaInboundPayload } from './meta-webhook.parser'

describe('parseMetaInboundPayload', () => {
  it('parsea un mensaje de texto con contacto', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        messaging_product: 'whatsapp',
        contacts: [{ wa_id: '123', profile: { name: 'Ana' } }],
        messages: [{ id: 'm1', from: '123', timestamp: '1700000000', type: 'text', text: { body: 'Hola mi folio es MC-ABCDE' } }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events).toHaveLength(1)
    expect(events[0].kind).toBe('message')
    const m = events[0].message
    expect(m.providerMessageId).toBe('m1')
    expect(m.waId).toBe('123')
    expect(m.contactName).toBe('Ana')
    expect(m.type).toBe('text')
    expect(m.text).toBe('Hola mi folio es MC-ABCDE')
    expect(m.timestamp).toEqual(new Date(1700000000 * 1000))
  })

  it('parsea una respuesta de botón (interactive button_reply)', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        messages: [{ id: 'm2', from: '521234567890', timestamp: '1700000001', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'comprar', title: 'Quiero comprar' } } }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events[0].message.type).toBe('interactive')
    expect(events[0].message.interactiveReplyId).toBe('comprar')
    expect(events[0].message.interactiveReplyTitle).toBe('Quiero comprar')
    expect(events[0].message.interactiveType).toBe('button_reply')
    expect(events[0].message.text).toBe('Quiero comprar')
    expect(events[0].message.waId).toBe('521234567890')
  })

  it('parsea una respuesta rápida de plantilla (type button) como texto escrito por el lead', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        contacts: [{ wa_id: '521234567890', profile: { name: 'Ana' } }],
        messages: [{
          id: 'm-btn',
          from: '521234567890',
          timestamp: '1700000005',
          type: 'button',
          button: { payload: 'quiero-informacion', text: 'Quiero información' },
        }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events).toHaveLength(1)
    const m = events[0].message
    expect(m.type).toBe('button')
    expect(m.text).toBe('Quiero información')
    expect(m.buttonPayload).toBe('quiero-informacion')
    // NO se marca como interactive: el flujo no debe avanzar con el payload de la plantilla
    expect(m.interactiveReplyId).toBeUndefined()
    expect(m.interactiveType).toBeUndefined()
  })

  it('quick reply sin text: usa el payload como texto visible', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        messages: [{ id: 'm-btn2', from: '123', timestamp: '1700000006', type: 'button', button: { payload: 'Solo payload' } }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events[0].message.type).toBe('button')
    expect(events[0].message.text).toBe('Solo payload')
  })

  it('parsea un evento de status (delivered)', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        statuses: [{ id: 'm3', status: 'delivered', timestamp: '1700000002', recipient_id: '123' }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events[0].kind).toBe('status')
    expect(events[0].status.providerMessageId).toBe('m3')
    expect(events[0].status.status).toBe('delivered')
    expect(events[0].status.recipientWaId).toBe('123')
  })

  it('parsea status failed con errorMessage', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        statuses: [{ id: 'm4', status: 'failed', timestamp: '1700000003', errors: [{ message: 'user blocked' }] }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events[0].status.status).toBe('failed')
    expect(events[0].status.errorMessage).toBe('user blocked')
  })

  it('ignora payload que no es whatsapp_business_account', () => {
    expect(parseMetaInboundPayload({ object: 'other' })).toEqual([])
    expect(parseMetaInboundPayload({})).toEqual([])
  })

  it('ignora mensaje sin id o sin from', () => {
    const payload = { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { messages: [{ type: 'text', text: { body: 'x' } }] } }] }] }
    expect(parseMetaInboundPayload(payload)).toEqual([])
  })

  it('devuelve [] si no hay entry/changes', () => {
    expect(parseMetaInboundPayload({ object: 'whatsapp_business_account' })).toEqual([])
  })

  it('parsea mensaje image con mediaId y mimeType', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        contacts: [{ wa_id: '123', profile: { name: 'Test' } }],
        messages: [{
          id: 'msg-img',
          from: '123',
          timestamp: '1700000000',
          type: 'image',
          image: { id: 'media-123', mime_type: 'image/jpeg', caption: 'Mira esto' },
        }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events).toHaveLength(1)
    expect(events[0].message.type).toBe('image')
    expect(events[0].message.mediaId).toBe('media-123')
    expect(events[0].message.mediaMimeType).toBe('image/jpeg')
    expect(events[0].message.text).toBe('Mira esto')
  })

  it('parsea mensaje document con mediaId, mimeType y filename', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        contacts: [{ wa_id: '123', profile: { name: 'Test' } }],
        messages: [{
          id: 'msg-doc',
          from: '123',
          timestamp: '1700000000',
          type: 'document',
          document: { id: 'media-456', mime_type: 'application/pdf', filename: 'contrato.pdf' },
        }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events[0].message.type).toBe('document')
    expect(events[0].message.mediaId).toBe('media-456')
    expect(events[0].message.mediaMimeType).toBe('application/pdf')
    expect(events[0].message.mediaFileName).toBe('contrato.pdf')
  })

  it('mensaje image sin caption: text es undefined', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        messages: [{
          id: 'msg-img2',
          from: '123',
          timestamp: '1700000000',
          type: 'image',
          image: { id: 'media-789', mime_type: 'image/png' },
        }],
      } }] }],
    }
    const events = parseMetaInboundPayload(payload)
    expect(events[0].message.mediaId).toBe('media-789')
    expect(events[0].message.text).toBeUndefined()
  })
})

describe('parseMetaInboundPayload — pricing en status webhook (Fase 3)', () => {
  function statusPayload(pricing: unknown, extra: Record<string, unknown> = {}) {
    return {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        statuses: [{ id: 'wamid-p1', status: 'delivered', timestamp: '1700000000', pricing, ...extra }],
      } }] }],
    }
  }

  it('extrae pricing billable con type/category/subtype', () => {
    const events = parseMetaInboundPayload(statusPayload({
      billable: false,
      pricing_model: 'PMP',
      type: 'free_customer_service',
      category: 'service',
      subtype: 'free_tier',
    }))
    expect(events[0].status.pricing).toEqual({
      billable: false,
      type: 'free_customer_service',
      category: 'service',
      subtype: 'free_tier',
    })
  })

  it('extrae pricing de plantilla cobrada (regular)', () => {
    const events = parseMetaInboundPayload(statusPayload({
      billable: true,
      pricing_model: 'PMP',
      type: 'regular',
      category: 'marketing',
    }))
    expect(events[0].status.pricing).toEqual({
      billable: true,
      type: 'regular',
      category: 'marketing',
    })
  })

  it('sin pricing → el campo no existe', () => {
    const events = parseMetaInboundPayload(statusPayload(undefined))
    expect(events[0].status.pricing).toBeUndefined()
  })

  it('pricing malformado (sin billable/category) → el campo no existe, no truena', () => {
    expect(parseMetaInboundPayload(statusPayload({ pricing_model: 'PMP' }))[0].status.pricing).toBeUndefined()
    expect(parseMetaInboundPayload(statusPayload({ billable: 'sí', category: null }))[0].status.pricing).toBeUndefined()
    expect(parseMetaInboundPayload(statusPayload('raro'))[0].status.pricing).toBeUndefined()
  })

  it('failed con pricing Y error → errorMessage y pricing juntos', () => {
    const events = parseMetaInboundPayload(statusPayload(
      { billable: false, type: 'regular', category: 'utility' },
      { status: 'failed', errors: [{ message: 'número inválido' }] },
    ))
    expect(events[0].status.status).toBe('failed')
    expect(events[0].status.errorMessage).toBe('número inválido')
    expect(events[0].status.pricing?.category).toBe('utility')
  })
})