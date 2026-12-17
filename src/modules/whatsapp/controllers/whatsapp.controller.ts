import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Static } from '@sinclair/typebox'
import { HttpError } from '../../auth/http-error'
import { mapProviderError, WhatsAppProviderError } from '../../../shared/whatsapp/errors'
import type { WhatsAppProvider } from '../../../shared/whatsapp/whatsapp-provider.interface'
import type { ConversationService } from '../services/conversation.service'
import type { TemplateService } from '../services/template.service'
import { encodeMessageCursor } from '../repositories/whatsapp-message.repository'
import type {
  CreateTemplateBodySchema,
  EditTemplateBodySchema,
} from '../schemas/whatsapp.schemas'

export class WhatsAppController {
  constructor(
    private readonly conversations: ConversationService,
    private readonly provider: WhatsAppProvider,
    private readonly templateService?: TemplateService
  ) {}

  listMessages = async (
    request: FastifyRequest<{
      Params: { id: string }
      Querystring: { limit?: number; cursor?: string }
    }>,
    reply: FastifyReply
  ) => {
    try {
      const limit = request.query.limit ?? 50
      await this.conversations.assertConversationInScope(
        request.params.id,
        request.permissions ?? new Set<string>(),
        request.user!.sub
      )
      const items = await this.conversations.listMessages(
        request.params.id,
        limit,
        request.query.cursor
      )
      const last = items[items.length - 1]
      const nextCursor =
        items.length === limit && last ? encodeMessageCursor(last.sentAt, last.id) : null
      return reply.send({ items, nextCursor })
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({
          error: err.message,
          code: err.code,
        })
      }
      throw err
    }
  }

  sendMessage = async (
    request: FastifyRequest<{
      Body: { conversationId?: string; toWaId?: string; text: string }
    }>,
    reply: FastifyReply
  ) => {
    const { conversationId, toWaId, text } = request.body

    if (!conversationId) {
      return reply.status(400).send({
        error: 'conversationId is required',
        code: 'INVALID_RECIPIENT',
      })
    }

    try {
      await this.conversations.assertConversationInScope(
        conversationId,
        request.permissions ?? new Set<string>(),
        request.user!.sub
      )
      const result = await this.conversations.sendTextMessage(this.provider, {
        conversationId,
        toWaId,
        text,
        actorUserId: request.user?.sub,
      })
      return reply.status(201).send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({
          error: err.message,
          code: err.code,
        })
      }
      const mapped = mapProviderError(err)
      if (mapped) {
        request.log.error(
          { metaCode: (err as WhatsAppProviderError).metaCode, fbtraceId: (err as WhatsAppProviderError).fbtraceId, err },
          '[whatsapp] Meta rechazó el envío'
        )
        return reply.status(mapped.statusCode).send({
          error: mapped.message,
          code: mapped.code,
        })
      }
      request.log.error(err)
      return reply.status(502).send({
        error: 'Failed to send WhatsApp message',
        code: 'WHATSAPP_SEND_FAILED',
      })
    }
  }

  sendMediaMessage = async (
    request: FastifyRequest<{
      Body: { conversationId: string; campaignDocumentId: string; caption?: string }
    }>,
    reply: FastifyReply
  ) => {
    const { conversationId, campaignDocumentId, caption } = request.body

    try {
      await this.conversations.assertConversationInScope(
        conversationId,
        request.permissions ?? new Set<string>(),
        request.user!.sub
      )
      const result = await this.conversations.sendMediaMessage(this.provider, {
        conversationId,
        campaignDocumentId,
        caption,
        actorUserId: request.user?.sub,
      })
      return reply.status(201).send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({
          error: err.message,
          code: err.code,
        })
      }
      const mapped = mapProviderError(err)
      if (mapped) {
        request.log.error(
          { metaCode: (err as WhatsAppProviderError).metaCode, fbtraceId: (err as WhatsAppProviderError).fbtraceId, err },
          '[whatsapp] Meta rechazó el envío del documento'
        )
        return reply.status(mapped.statusCode).send({
          error: mapped.message,
          code: mapped.code,
        })
      }
      request.log.error(err)
      return reply.status(502).send({
        error: 'Failed to send media message',
        code: 'MEDIA_SEND_FAILED',
      })
    }
  }

  /**
   * Lista del snapshot para el picker del operador (solo APPROVED y soportadas)
   * o vista de gestión completa con `?status=ALL`.
   */
  listTemplates = async (
    request: FastifyRequest<{ Querystring: { status?: 'APPROVED' | 'ALL' } }>,
    reply: FastifyReply
  ) => {
    try {
      if (!this.templateService) {
        return reply.status(503).send({ error: 'Plantillas no configuradas.', code: 'TEMPLATES_UNAVAILABLE' })
      }
      const templates =
        request.query.status === 'ALL'
          ? await this.templateService.listForManagement()
          : await this.templateService.listForSend()
      return reply.send({
        items: templates.map((t) => ({
          id: t.id,
          name: t.name,
          language: t.language,
          category: t.category,
          status: t.status,
          qualityScore: t.qualityScore,
          parameterFormat: t.parameterFormat,
          bodyText: t.bodyText,
          headerText: t.headerText,
          footerText: t.footerText,
          buttons: t.buttons,
          variablesCount: t.variablesCount,
          sendSupported: t.sendSupported,
          lastSyncedAt: t.lastSyncedAt.toISOString(),
        })),
      })
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(502).send({
        error: 'No se pudo listar las plantillas.',
        code: 'TEMPLATES_LIST_FAILED',
      })
    }
  }

  /** Sincroniza el snapshot con Meta. Gated `whatsapp_templates.manage`. */
  syncTemplates = async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      if (!this.templateService) {
        return reply.status(503).send({ error: 'Plantillas no configuradas.', code: 'TEMPLATES_UNAVAILABLE' })
      }
      const result = await this.templateService.syncFromMeta()
      return reply.send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(502).send({
        error: 'No se pudo sincronizar las plantillas con Meta.',
        code: 'TEMPLATE_SYNC_FAILED',
      })
    }
  }

  /** Crea la plantilla en Meta (queda PENDING hasta revisión). Gated manage. */
  createTemplate = async (
    request: FastifyRequest<{
      Body: Static<typeof CreateTemplateBodySchema>
    }>,
    reply: FastifyReply
  ) => {
    try {
      if (!this.templateService) {
        return reply.status(503).send({ error: 'Plantillas no configuradas.', code: 'TEMPLATES_UNAVAILABLE' })
      }
      const result = await this.templateService.create(request.body)
      return reply.status(201).send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(502).send({
        error: 'No se pudo crear la plantilla en Meta.',
        code: 'TEMPLATE_MANAGE_FAILED',
      })
    }
  }

  /** Edición con reemplazo total de componentes. Gated manage. */
  editTemplate = async (
    request: FastifyRequest<{
      Body: Static<typeof EditTemplateBodySchema>
      Params: { id: string }
    }>,
    reply: FastifyReply
  ) => {
    try {
      if (!this.templateService) {
        return reply.status(503).send({ error: 'Plantillas no configuradas.', code: 'TEMPLATES_UNAVAILABLE' })
      }
      const result = await this.templateService.edit(request.params.id, request.body)
      return reply.send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(502).send({
        error: 'No se pudo editar la plantilla en Meta.',
        code: 'TEMPLATE_MANAGE_FAILED',
      })
    }
  }

  /** Borrado en Meta + baja local. Gated manage. */
  deleteTemplate = async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) => {
    try {
      if (!this.templateService) {
        return reply.status(503).send({ error: 'Plantillas no configuradas.', code: 'TEMPLATES_UNAVAILABLE' })
      }
      const result = await this.templateService.remove(request.params.id)
      return reply.send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(502).send({
        error: 'No se pudo borrar la plantilla en Meta.',
        code: 'TEMPLATE_MANAGE_FAILED',
      })
    }
  }

  /** Envío de plantilla (re-engagement con candado). Gated `leads.attend`. */
  sendTemplateMessage = async (
    request: FastifyRequest<{
      Body: {
        conversationId: string
        templateId: string
        variables: string[] | Record<string, string>
      }
    }>,
    reply: FastifyReply
  ) => {
    const { conversationId, templateId, variables } = request.body
    try {
      await this.conversations.assertConversationInScope(
        conversationId,
        request.permissions ?? new Set<string>(),
        request.user!.sub
      )
      const result = await this.conversations.sendTemplateMessage(this.provider, {
        conversationId,
        templateId,
        variables,
        actorUserId: request.user?.sub,
      })
      return reply.status(201).send(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return reply.status(err.statusCode).send({
          error: err.message,
          code: err.code,
        })
      }
      const mapped = mapProviderError(err)
      if (mapped) {
        request.log.error(
          { metaCode: (err as WhatsAppProviderError).metaCode, fbtraceId: (err as WhatsAppProviderError).fbtraceId, err },
          '[whatsapp] Meta rechazó el envío de plantilla'
        )
        return reply.status(mapped.statusCode).send({
          error: mapped.message,
          code: mapped.code,
        })
      }
      request.log.error(err)
      return reply.status(502).send({
        error: 'No se pudo enviar la plantilla.',
        code: 'WHATSAPP_TEMPLATE_SEND_FAILED',
      })
    }
  }
}
