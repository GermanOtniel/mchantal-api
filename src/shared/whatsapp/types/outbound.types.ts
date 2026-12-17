export type SendTextMessageInput = {
  toWaId: string
  text: string
  replyToProviderMessageId?: string
}

export type SendTextMessageResult = {
  providerMessageId: string
}

export type SendInteractiveButtonsInput = {
  toWaId: string
  body: string
  buttons: Array<{ id: string; title: string }>
}

export type SendInteractiveButtonsResult = {
  providerMessageId: string
}

export type SendListMessageInput = {
  toWaId: string
  body: string
  buttonText: string
  header?: string
  footer?: string
  rows: Array<{ id: string; title: string; description?: string }>
}

export type SendListMessageResult = {
  providerMessageId: string
}

export type WebhookSubscriptionQuery = {
  mode?: string
  verifyToken?: string
  challenge?: string
}

export type SendMediaMessageInput = {
  toWaId: string
  mediaType: 'image' | 'document'
  mediaId: string
  caption?: string
  fileName?: string
}

export type SendMediaMessageResult = {
  providerMessageId: string
}

/**
 * Parámetros del BODY de una plantilla. POSITIONAL usa solo `text` (orden):
 * NAMED añade `parameterName` ({n}} -> {{nombre}}); el provider lo serializa
 * como `parameter_name` para Meta.
 */
export type SendTemplateBodyParameter = {
  type: 'text'
  text: string
  parameterName?: string
}

export type SendTemplateMessageInput = {
  toWaId: string
  /** name exacto de la plantilla en Meta. */
  name: string
  /** code de idioma EXACTO de la plantilla (`es` ≠ `es_MX`). */
  language: string
  bodyParameters: SendTemplateBodyParameter[]
}

export type SendTemplateMessageResult = {
  providerMessageId: string
}

export type UploadMediaInput = {
  mimeType: string
  buffer: Buffer
  fileName?: string
}

export type UploadMediaResult = {
  mediaId: string
}
