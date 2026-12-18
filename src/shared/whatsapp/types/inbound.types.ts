export type NormalizedMessageType =
  | 'text'
  | 'image'
  | 'audio'
  | 'document'
  | 'video'
  | 'interactive'
  /** Respuesta rápida de una plantilla (`type: "button"` en el webhook de Meta). */
  | 'button'
  | 'unknown'

export type NormalizedMessage = {
  providerMessageId: string
  waId: string
  contactName?: string
  timestamp: Date
  type: NormalizedMessageType
  text?: string
  interactiveReplyId?: string
  interactiveReplyTitle?: string
  interactiveType?: 'button_reply' | 'list_reply'
  /** `button.payload` de una respuesta rápida de plantilla (se guarda en metadata). */
  buttonPayload?: string
  mediaId?: string
  mediaMimeType?: string
  mediaFileName?: string
}

export type NormalizedDeliveryStatus =
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'

export type NormalizedMessageStatus = {
  providerMessageId: string
  status: NormalizedDeliveryStatus
  timestamp: Date
  recipientWaId?: string
  errorMessage?: string
  /** Clasificación contable de Meta (status webhook, oct-2026+). */
  pricing?: MessagePricing
}

export type MessagePricing = {
  /** true = Meta lo cobró; false = dentro del tier gratis/free entry point. */
  billable: boolean
  /** free_customer_service | regular | free_entry_point */
  type: string
  /** service | marketing | utility | authentication | group_service */
  category: string
  subtype?: string
}

export type NormalizedInboundEvent =
  | { kind: 'message'; message: NormalizedMessage }
  | { kind: 'status'; status: NormalizedMessageStatus }

export type DownloadMediaResult = {
  buffer: Buffer
  mimeType: string
  fileName?: string
}