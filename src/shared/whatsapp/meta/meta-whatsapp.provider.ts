import { createHmac, timingSafeEqual } from 'crypto'
import type { AppEnv } from '../../../config/env'
import type { NormalizedInboundEvent, DownloadMediaResult } from '../types/inbound.types'
import type {
  SendInteractiveButtonsInput,
  SendInteractiveButtonsResult,
  SendListMessageInput,
  SendListMessageResult,
  SendMediaMessageInput,
  SendMediaMessageResult,
  SendTemplateMessageInput,
  SendTemplateMessageResult,
  SendTextMessageInput,
  SendTextMessageResult,
  UploadMediaInput,
  UploadMediaResult,
  WebhookSubscriptionQuery,
} from '../types/outbound.types'
import type { WebhookHeaders, WhatsAppProvider } from '../whatsapp-provider.interface'
import { WhatsAppProviderError, parseMetaErrorPayload } from '../errors'
import { parseMetaInboundPayload } from './meta-webhook.parser'

const GRAPH_API_VERSION = 'v23.0'

export type WhatsAppEnv = AppEnv['whatsapp']

export class MetaWhatsAppProvider implements WhatsAppProvider {
  readonly kind = 'meta' as const

  constructor(private readonly env: WhatsAppEnv) {}

  verifySubscription(query: WebhookSubscriptionQuery): string | null {
    if (query.mode !== 'subscribe') return null
    if (query.verifyToken !== this.env.verifyToken) return null
    return query.challenge ?? null
  }

  validateWebhookSignature(rawBody: Buffer, headers: WebhookHeaders): boolean {
    const signature = headers['x-hub-signature-256']
    if (typeof signature !== 'string' || !signature.startsWith('sha256=')) return false

    const expected = createHmac('sha256', this.env.meta.appSecret).update(rawBody).digest('hex')
    const received = signature.slice('sha256='.length)
    try {
      return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'))
    } catch {
      return false
    }
  }

  parseInboundPayload(body: unknown): NormalizedInboundEvent[] {
    return parseMetaInboundPayload(body)
  }

  async sendTextMessage(input: SendTextMessageInput): Promise<SendTextMessageResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.env.meta.phoneNumberId}/messages`
    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.toWaId,
      type: 'text',
      text: { body: input.text },
    }
    if (input.replyToProviderMessageId) {
      payload.context = { message_id: input.replyToProviderMessageId }
    }
    return this.sendMessage(url, payload)
  }

  async sendInteractiveButtons(
    input: SendInteractiveButtonsInput
  ): Promise<SendInteractiveButtonsResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.env.meta.phoneNumberId}/messages`
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.toWaId,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: input.body },
        action: {
          buttons: input.buttons.slice(0, 3).map((button) => ({
            type: 'reply',
            reply: { id: button.id, title: button.title.slice(0, 20) },
          })),
        },
      },
    }
    return this.sendMessage(url, payload)
  }

  async sendListMessage(input: SendListMessageInput): Promise<SendListMessageResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.env.meta.phoneNumberId}/messages`
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.toWaId,
      type: 'interactive',
      interactive: {
        type: 'list',
        ...(input.header ? { header: { type: 'text', text: input.header.slice(0, 60) } } : {}),
        body: { text: input.body },
        ...(input.footer ? { footer: { type: 'text', text: input.footer.slice(0, 60) } } : {}),
        action: {
          button: input.buttonText.slice(0, 20),
          sections: [{
            rows: input.rows.slice(0, 10).map(r => ({
              id: r.id,
              title: r.title.slice(0, 24),
              ...(r.description ? { description: r.description.slice(0, 72) } : {}),
            })),
          }],
        },
      },
    }
    return this.sendMessage(url, payload)
  }

  async sendMediaMessage(input: SendMediaMessageInput): Promise<SendMediaMessageResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.env.meta.phoneNumberId}/messages`
    const mediaObj: Record<string, unknown> = { id: input.mediaId }
    if (input.caption) mediaObj.caption = input.caption
    if (input.fileName && input.mediaType === 'document') {
      mediaObj.filename = input.fileName
    }
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.toWaId,
      type: input.mediaType,
      [input.mediaType]: mediaObj,
    }
    return this.sendMessage(url, payload)
  }

  /**
   * Envío de plantilla (message templates). Requiere status APPROVED en Meta y
   * el `language.code` EXACTO con el que se creó la plantilla (`es` ≠ `es_MX`).
   * Fuera de la ventana este es el único tipo que Meta acepta (131047), pero el
   * guard de ventana del service no aplica aquí (las plantillas son legales
   * en cualquier estado de la ventana). Ver design
   * docs/plans/2026-12-15-plantillas-whatsapp-design.md.
   */
  async sendTemplateMessage(input: SendTemplateMessageInput): Promise<SendTemplateMessageResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.env.meta.phoneNumberId}/messages`
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.toWaId,
      type: 'template',
      template: {
        name: input.name,
        language: { code: input.language },
        components: [
          {
            type: 'body',
            parameters: input.bodyParameters.map((p) =>
              p.parameterName != null
                ? { type: 'text', parameter_name: p.parameterName, text: p.text }
                : { type: 'text', text: p.text }
            ),
          },
        ],
      },
    }
    return this.sendMessage(url, payload)
  }

  async uploadMedia(input: UploadMediaInput): Promise<UploadMediaResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.env.meta.phoneNumberId}/media`
    const formData = new FormData()
    formData.append('messaging_product', 'whatsapp')
    formData.append('type', input.mimeType)
    const blob = new Blob([new Uint8Array(input.buffer)], { type: input.mimeType })
    formData.append('file', blob, input.fileName ?? 'file')

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.env.meta.accessToken}`,
      },
      body: formData,
    })
    if (!res.ok) {
      const errText = await res.text()
      throw this.metaError('uploadMedia', res.status, errText)
    }
    const data = (await res.json()) as { id?: string }
    if (!data.id) throw new Error('Meta uploadMedia did not return an id')
    return { mediaId: data.id }
  }

  async downloadMedia(mediaId: string): Promise<DownloadMediaResult> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${this.env.meta.accessToken}`,
      },
    })
    if (!res.ok) {
      const errText = await res.text()
      throw new Error(`Meta WhatsApp downloadMedia error (${res.status}): ${errText}`)
    }
    const meta = (await res.json()) as {
      url?: string
      mime_type?: string
      filename?: string
    }
    if (!meta.url) throw new Error('Meta downloadMedia did not return a URL')

    const mediaRes = await fetch(meta.url, {
      headers: {
        Authorization: `Bearer ${this.env.meta.accessToken}`,
      },
    })
    if (!mediaRes.ok) {
      throw new Error(`Meta downloadMedia file fetch error (${mediaRes.status})`)
    }
    const buffer = Buffer.from(await mediaRes.arrayBuffer())
    return {
      buffer,
      mimeType: meta.mime_type ?? 'application/octet-stream',
      fileName: meta.filename,
    }
  }

  private metaError(op: string, status: number, raw: string): WhatsAppProviderError {
    const meta = parseMetaErrorPayload(raw)
    return new WhatsAppProviderError(
      `Meta WhatsApp ${op} error (${status}): ${raw}`,
      status,
      meta.code,
      meta.subcode,
      meta.fbtraceId
    )
  }

  private async sendMessage(url: string, payload: Record<string, unknown>): Promise<{ providerMessageId: string }> {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.env.meta.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      const errText = await res.text()
      throw this.metaError('API', res.status, errText)
    }
    const data = (await res.json()) as { messages?: Array<{ id?: string }> }
    const providerMessageId = data.messages?.[0]?.id
    if (!providerMessageId) throw new Error('Meta WhatsApp API did not return a message id')
    return { providerMessageId }
  }
}