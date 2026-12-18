import type {
  MessagePricing,
  NormalizedInboundEvent,
  NormalizedMessage,
  NormalizedMessageStatus,
  NormalizedMessageType,
} from '../types/inbound.types'

type MetaWebhookPayload = {
  object?: string
  entry?: Array<{ changes?: Array<{ value?: MetaChangeValue }> }>
}

type MetaChangeValue = {
  messaging_product?: string
  contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>
  messages?: MetaInboundMessage[]
  statuses?: MetaStatus[]
}

type MetaInboundMessage = {
  id?: string
  from?: string
  timestamp?: string
  type?: string
  text?: { body?: string }
  interactive?: {
    type?: string
    button_reply?: { id?: string; title?: string }
    list_reply?: { id?: string; title?: string }
  }
  image?: { id?: string; mime_type?: string; caption?: string }
  document?: { id?: string; mime_type?: string; caption?: string; filename?: string }
  /** Respuesta rápida de una plantilla: `text` es el label y `payload` el valor del botón. */
  button?: { payload?: string; text?: string }
}

type MetaStatus = {
  id?: string
  status?: string
  timestamp?: string
  recipient_id?: string
  errors?: Array<{ title?: string; message?: string }>
  pricing?: {
    billable?: unknown
    pricing_model?: string
    type?: unknown
    category?: unknown
    subtype?: unknown
  }
}

function parsePricing(st: MetaStatus): MessagePricing | undefined {
  const p = st.pricing
  if (!p || typeof p !== 'object') return undefined
  if (typeof p.billable !== 'boolean') return undefined
  if (typeof p.category !== 'string' || p.category.length === 0) return undefined
  if (typeof p.type !== 'string' || p.type.length === 0) return undefined
  const pricing: MessagePricing = { billable: p.billable, type: p.type, category: p.category }
  if (typeof p.subtype === 'string' && p.subtype.length > 0) pricing.subtype = p.subtype
  return pricing
}

function parseTimestamp(ts: string | undefined): Date {
  if (!ts) return new Date()
  const n = Number.parseInt(ts, 10)
  if (Number.isNaN(n)) return new Date()
  return new Date(n * 1000)
}

function mapMessageType(type: string | undefined): NormalizedMessageType {
  switch (type) {
    case 'text': return 'text'
    case 'interactive': return 'interactive'
    case 'button': return 'button'
    case 'image': return 'image'
    case 'audio': return 'audio'
    case 'document': return 'document'
    case 'video': return 'video'
    default: return 'unknown'
  }
}

function normalizeMessage(msg: MetaInboundMessage, contactName?: string): NormalizedMessage | null {
  if (!msg.id || !msg.from) return null

  const type = mapMessageType(msg.type)
  let text: string | undefined
  let interactiveReplyId: string | undefined
  let interactiveReplyTitle: string | undefined
  let interactiveType: 'button_reply' | 'list_reply' | undefined
  let mediaId: string | undefined
  let mediaMimeType: string | undefined
  let mediaFileName: string | undefined
  let buttonPayload: string | undefined

  if (type === 'text') {
    text = msg.text?.body
  } else if (type === 'interactive') {
    if (msg.interactive?.type === 'button_reply') {
      interactiveType = 'button_reply'
      interactiveReplyId = msg.interactive.button_reply?.id
      interactiveReplyTitle = msg.interactive.button_reply?.title
      text = interactiveReplyTitle
    } else if (msg.interactive?.type === 'list_reply') {
      interactiveType = 'list_reply'
      interactiveReplyId = msg.interactive.list_reply?.id
      interactiveReplyTitle = msg.interactive.list_reply?.title
      text = interactiveReplyTitle
    }
  } else if (type === 'button') {
    // Quick reply de plantilla: se trata como si el lead hubiera escrito el label.
    // NO se marca como interactive: el flujo no debe avanzar por el payload del botón.
    buttonPayload = msg.button?.payload
    text = msg.button?.text ?? msg.button?.payload
  } else if (type === 'image' && msg.image) {
    mediaId = msg.image.id
    mediaMimeType = msg.image.mime_type
    text = msg.image.caption
  } else if (type === 'document' && msg.document) {
    mediaId = msg.document.id
    mediaMimeType = msg.document.mime_type
    mediaFileName = msg.document.filename
    text = msg.document.caption
  }

  return {
    providerMessageId: msg.id,
    waId: msg.from.replace(/\D/g, ''),
    contactName,
    timestamp: parseTimestamp(msg.timestamp),
    type,
    text,
    interactiveReplyId,
    interactiveReplyTitle,
    interactiveType,
    buttonPayload,
    mediaId,
    mediaMimeType,
    mediaFileName,
  }
}

function normalizeStatus(st: MetaStatus): NormalizedMessageStatus | null {
  if (!st.id || !st.status) return null
  const map: Record<string, NormalizedMessageStatus['status'] | undefined> = {
    sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed',
  }
  const mapped = map[st.status]
  if (!mapped) return null
  const err = st.errors?.[0]
  const pricing = parsePricing(st)
  return {
    providerMessageId: st.id,
    status: mapped,
    timestamp: parseTimestamp(st.timestamp),
    recipientWaId: st.recipient_id?.replace(/\D/g, ''),
    errorMessage: err?.message ?? err?.title,
    pricing,
  }
}

export function parseMetaInboundPayload(body: unknown): NormalizedInboundEvent[] {
  const payload = body as MetaWebhookPayload
  if (payload?.object !== 'whatsapp_business_account') return []

  const events: NormalizedInboundEvent[] = []
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value
      if (!value) continue
      const contactName = value.contacts?.[0]?.profile?.name
      for (const msg of value.messages ?? []) {
        const normalized = normalizeMessage(msg, contactName)
        if (normalized) events.push({ kind: 'message', message: normalized })
      }
      for (const st of value.statuses ?? []) {
        const normalized = normalizeStatus(st)
        if (normalized) events.push({ kind: 'status', status: normalized })
      }
    }
  }
  return events
}