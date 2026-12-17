import { Type } from '@sinclair/typebox'

export const ErrorResponseSchema = Type.Object({
  error: Type.String(),
  code: Type.String(),
})

export const MessageDirectionSchema = Type.Union([
  Type.Literal('inbound'),
  Type.Literal('outbound'),
])

export const MessageDeliveryStatusSchema = Type.Union([
  Type.Literal('pending'),
  Type.Literal('sent'),
  Type.Literal('delivered'),
  Type.Literal('read'),
  Type.Literal('failed'),
])

export const MessageItemSchema = Type.Object({
  id: Type.String({ format: 'uuid' }),
  conversationId: Type.String({ format: 'uuid' }),
  direction: Type.Union([Type.Literal('inbound'), Type.Literal('outbound')]),
  providerMessageId: Type.String(),
  type: Type.String(),
  bodyText: Type.Union([Type.String(), Type.Null()]),
  status: MessageDeliveryStatusSchema,
  sentAt: Type.String({ format: 'date-time' }),
  mediaUrl: Type.Union([Type.String(), Type.Null()]),
  mediaType: Type.Union([Type.String(), Type.Null()]),
  mediaCaption: Type.Union([Type.String(), Type.Null()]),
  mediaFileName: Type.Union([Type.String(), Type.Null()]),
})

export const MessagesListResponseSchema = Type.Object({
  items: Type.Array(MessageItemSchema),
  nextCursor: Type.Union([Type.String(), Type.Null()]),
})

export const ListMessagesQuerySchema = Type.Object({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 50 })),
  cursor: Type.Optional(Type.String()),
})

export const SendMessageBodySchema = Type.Object(
  {
    conversationId: Type.Optional(Type.String({ format: 'uuid' })),
    toWaId: Type.Optional(Type.String({ minLength: 8, maxLength: 20 })),
    text: Type.String({ minLength: 1, maxLength: 4096 }),
  },
  {
    additionalProperties: false,
  }
)

export const SendMessageResponseSchema = Type.Object({
  providerMessageId: Type.String(),
  conversationId: Type.String({ format: 'uuid' }),
})

export const SendMediaMessageBodySchema = Type.Object(
  {
    conversationId: Type.String({ format: 'uuid' }),
    campaignDocumentId: Type.String({ format: 'uuid' }),
    caption: Type.Optional(Type.String({ maxLength: 4096 })),
  },
  {
    additionalProperties: false,
  }
)

export const ConversationIdParamsSchema = Type.Object({
  id: Type.String({ format: 'uuid' }),
})

/** ---------- Plantillas (message templates, design 2026-12-15) ---------- */

export const TemplateListItemSchema = Type.Object({
  id: Type.String({ format: 'uuid' }),
  name: Type.String(),
  language: Type.String(),
  category: Type.String(),
  status: Type.String(),
  qualityScore: Type.Union([Type.String(), Type.Null()]),
  parameterFormat: Type.String(),
  bodyText: Type.Union([Type.String(), Type.Null()]),
  headerText: Type.Union([Type.String(), Type.Null()]),
  footerText: Type.Union([Type.String(), Type.Null()]),
  buttons: Type.Union([Type.Array(Type.Unknown()), Type.Null()]),
  variablesCount: Type.Integer(),
  sendSupported: Type.Boolean(),
  lastSyncedAt: Type.String({ format: 'date-time' }),
})

export const TemplateListResponseSchema = Type.Object({
  items: Type.Array(TemplateListItemSchema),
})

export const TemplateSyncResponseSchema = Type.Object({
  synced: Type.Integer(),
})

export const SendTemplateMessageBodySchema = Type.Object(
  {
    conversationId: Type.String({ format: 'uuid' }),
    templateId: Type.String({ format: 'uuid' }),
    /** POSITIONAL: array en orden → {{1}}, {{2}}... · NAMED: record {nombre: valor}. */
    variables: Type.Union([
      Type.Array(Type.String({ minLength: 1, maxLength: 500 }), { maxItems: 10 }),
      Type.Record(
        Type.String({ minLength: 1, maxLength: 100 }),
        Type.String({ minLength: 1, maxLength: 500 })
      ),
    ]),
  },
  {
    additionalProperties: false,
  }
)
