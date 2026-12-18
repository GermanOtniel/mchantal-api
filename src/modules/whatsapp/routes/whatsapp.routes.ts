import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { getEnv } from '../../../config/env'
import { jwtAuthHook } from '../../../shared/auth/jwt-auth.hook'
import { PERMISSIONS } from '../../../shared/rbac/permissions.catalog'
import {
  loadPermissionsHook,
  requireAnyPermission,
  requirePermission,
  requireAllPermissions,
} from '../../../shared/rbac/rbac.hooks'
import { createWhatsAppProvider } from '../../../shared/whatsapp/create-whatsapp-provider'
import { HttpError } from '../../auth/http-error'
import { WhatsAppController } from '../controllers/whatsapp.controller'
import { RealtimeController } from '../controllers/realtime.controller'
import {
  ConversationIdParamsSchema,
  ErrorResponseSchema,
  ListMessagesQuerySchema,
  ListTemplatesQuerySchema,
  MessagesListResponseSchema,
  SendMessageBodySchema,
  SendMessageResponseSchema,
  SendMediaMessageBodySchema,
  SendTemplateMessageBodySchema,
  TemplateListResponseSchema,
  TemplateManageResultSchema,
  TemplateSyncResponseSchema,
  TemplateDeleteResultSchema,
  TemplateIdParamsSchema,
  CreateTemplateBodySchema,
  EditTemplateBodySchema,
} from '../schemas/whatsapp.schemas'
import { getConversationService } from '../create-conversation-service'
import { getTemplateService } from '../create-template-service'

/**
 * Endpoints de WhatsApp para la vista "Atender lead" (Fase 1, lead-attend).
 *   GET  /conversations/:id/messages  — historial (LECTURA: leads.view o leads.attend)
 *   GET  /events                      — SSE en tiempo real (LECTURA: leads.view o leads.attend)
 *   POST /messages                    — envío de texto (ESCRITURA: sólo leads.attend)
 *   POST /messages/media              — archivos (ESCRITURA: sólo leads.attend)
 *
 * No se exponen /conversations (listado) ni /conversations/:id/read (mark-read):
 * esos son de Fase 2 (panel de conversaciones).
 */
export const whatsappPlugin: FastifyPluginAsyncTypebox = async (app) => {
  const provider = createWhatsAppProvider(getEnv().whatsapp)
  const conversations = getConversationService()
  const templateService = getTemplateService()
  const controller = new WhatsAppController(conversations, provider, templateService)
  const realtimeController = new RealtimeController()

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send({
        error: error.message,
        code: error.code,
      })
    }
    throw error
  })

  app.addHook('preHandler', jwtAuthHook)
  app.addHook('preHandler', loadPermissionsHook)

  // Lectura del historial: el visor (`leads.view`) abre el chat sin poder responder.
  app.get(
    '/conversations/:id/messages',
    {
      preHandler: requireAnyPermission(PERMISSIONS.LEADS_VIEW, PERMISSIONS.LEADS_ATTEND),
      schema: {
        params: ConversationIdParamsSchema,
        querystring: ListMessagesQuerySchema,
        response: {
          200: MessagesListResponseSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          404: ErrorResponseSchema,
        },
      },
    },
    controller.listMessages
  )

  app.post(
    '/messages',
    {
      preHandler: requirePermission(PERMISSIONS.LEADS_ATTEND),
      schema: {
        body: SendMessageBodySchema,
        response: {
          201: SendMessageResponseSchema,
          400: ErrorResponseSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          404: ErrorResponseSchema,
          409: ErrorResponseSchema,
          422: ErrorResponseSchema,
          502: ErrorResponseSchema,
        },
      },
    },
    controller.sendMessage
  )

  app.post(
    '/messages/media',
    {
      preHandler: requirePermission(PERMISSIONS.LEADS_ATTEND),
      schema: {
        body: SendMediaMessageBodySchema,
        response: {
          201: SendMessageResponseSchema,
          400: ErrorResponseSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          404: ErrorResponseSchema,
          409: ErrorResponseSchema,
          422: ErrorResponseSchema,
          502: ErrorResponseSchema,
        },
      },
    },
    controller.sendMediaMessage
  )

  // ---------- Plantillas (design docs/plans/2026-12-15-plantillas-whatsapp-*) ----------

  app.get(
    '/templates',
    {
      preHandler: [
        requirePermission(PERMISSIONS.LEADS_ATTEND),
        requireAllPermissions(PERMISSIONS.WHATSAPP_TEMPLATES_SEND),
      ],
      schema: {
        querystring: ListTemplatesQuerySchema,
        response: {
          200: TemplateListResponseSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          502: ErrorResponseSchema,
          503: ErrorResponseSchema,
        },
      },
    },
    controller.listTemplates
  )

  app.post(
    '/templates',
    {
      preHandler: requirePermission(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE),
      schema: {
        body: CreateTemplateBodySchema,
        response: {
          201: TemplateManageResultSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          409: ErrorResponseSchema,
          422: ErrorResponseSchema,
          429: ErrorResponseSchema,
          502: ErrorResponseSchema,
          503: ErrorResponseSchema,
        },
      },
    },
    controller.createTemplate
  )

  app.post(
    '/templates/:id',
    {
      preHandler: requirePermission(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE),
      schema: {
        params: TemplateIdParamsSchema,
        body: EditTemplateBodySchema,
        response: {
          200: TemplateManageResultSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          404: ErrorResponseSchema,
          422: ErrorResponseSchema,
          429: ErrorResponseSchema,
          502: ErrorResponseSchema,
        },
      },
    },
    controller.editTemplate
  )

  app.delete(
    '/templates/:id',
    {
      preHandler: requirePermission(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE),
      schema: {
        params: TemplateIdParamsSchema,
        response: {
          200: TemplateDeleteResultSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          404: ErrorResponseSchema,
          422: ErrorResponseSchema,
          502: ErrorResponseSchema,
        },
      },
    },
    controller.deleteTemplate
  )

  app.post(
    '/templates/sync',
    {
      preHandler: requirePermission(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE),
      schema: {
        response: {
          200: TemplateSyncResponseSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          502: ErrorResponseSchema,
          503: ErrorResponseSchema,
        },
      },
    },
    controller.syncTemplates
  )

  app.post(
    '/messages/template',
    {
      preHandler: [
        requirePermission(PERMISSIONS.LEADS_ATTEND),
        requireAllPermissions(PERMISSIONS.WHATSAPP_TEMPLATES_SEND),
      ],
      schema: {
        body: SendTemplateMessageBodySchema,
        response: {
          201: SendMessageResponseSchema,
          400: ErrorResponseSchema,
          401: ErrorResponseSchema,
          403: ErrorResponseSchema,
          404: ErrorResponseSchema,
          409: ErrorResponseSchema,
          422: ErrorResponseSchema,
          429: ErrorResponseSchema,
          502: ErrorResponseSchema,
        },
      },
    },
    controller.sendTemplateMessage
  )

  // SSE: es lectura (avisar de mensajes nuevos no habilita responder).
  app.get(
    '/events',
    { preHandler: requireAnyPermission(PERMISSIONS.LEADS_VIEW, PERMISSIONS.LEADS_ATTEND) },
    realtimeController.subscribe
  )
}
