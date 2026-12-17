import { AppDataSource } from '../../../database/data-source'
import { WhatsAppConversation } from '../../../entities/whatsapp/whatsapp-conversation.entity'
import type {
  ConversationData,
  WhatsAppConversationRepositoryWidePort,
} from '../../leads/types/leads.types'

function toData(c: WhatsAppConversation): ConversationData {
  return {
    id: c.id,
    contactId: c.contactId,
    contactWaId: '',
    status: c.status,
    leadId: c.leadId,
    lastMessageAt: c.lastMessageAt,
    lastMessageDirection: c.lastMessageDirection,
    needsReplyClearedAt: c.needsReplyClearedAt,
    lastInboundAt: c.lastInboundAt,
    lastTemplateSentAt: c.lastTemplateSentAt,
  }
}

export class WhatsAppConversationRepository
  implements WhatsAppConversationRepositoryWidePort
{
  private get repo() {
    return AppDataSource.getRepository(WhatsAppConversation)
  }

  async findById(id: string): Promise<ConversationData | null> {
    const c = await this.repo.findOne({
      where: { id },
      relations: ['contact'],
    })
    if (!c) return null
    return {
      id: c.id,
      contactId: c.contactId,
      contactWaId: c.contact?.waId ?? '',
      status: c.status,
      leadId: c.leadId,
      lastMessageAt: c.lastMessageAt,
      lastMessageDirection: c.lastMessageDirection,
      needsReplyClearedAt: c.needsReplyClearedAt,
      lastInboundAt: c.lastInboundAt,
      lastTemplateSentAt: c.lastTemplateSentAt,
    }
  }

  async setLead(conversationId: string, leadId: string): Promise<void> {
    await this.repo.update({ id: conversationId }, { leadId })
  }

  async findOpenByContactId(contactId: string): Promise<ConversationData | null> {
    const c = await this.repo.findOne({
      where: { contactId, status: 'open' },
      order: { createdAt: 'DESC' },
    })
    return c ? toData(c) : null
  }

  async findOpenByLeadId(leadId: string): Promise<ConversationData | null> {
    const c = await this.repo.findOne({
      where: { leadId, status: 'open' },
      order: { createdAt: 'DESC' },
      relations: ['contact'],
    })
    if (!c) return null
    return {
      id: c.id,
      contactId: c.contactId,
      contactWaId: c.contact?.waId ?? '',
      status: c.status,
      leadId: c.leadId,
      lastMessageAt: c.lastMessageAt,
      lastMessageDirection: c.lastMessageDirection,
      needsReplyClearedAt: c.needsReplyClearedAt,
      lastInboundAt: c.lastInboundAt,
      lastTemplateSentAt: c.lastTemplateSentAt,
    }
  }

  async createOpen(contactId: string): Promise<ConversationData> {
    const c = await this.repo.save(this.repo.create({ contactId, status: 'open' }))
    return toData(c)
  }

  async touchLastMessage(id: string, at: Date, direction: 'inbound' | 'outbound'): Promise<void> {
    // GREATEST: si Meta entrega dos mensajes fuera de orden, un UPDATE con el
    // timestamp viejo retrocedía last_inbound_at y ACORTABA la ventana de 24 h.
    // La dirección solo cambia si el mensaje es el más nuevo (las expresiones
    // del SET evalúan sobre los valores previos de la fila).
    await this.repo.query(
      `UPDATE "whatsapp_conversations"
          SET "last_message_direction" = CASE
                WHEN "last_message_at" IS NULL OR "last_message_at" <= $1 THEN $2
                ELSE "last_message_direction"
              END,
              "last_message_at" = GREATEST(COALESCE("last_message_at", $1), $1),
              "last_inbound_at" = CASE
                WHEN $2 = 'inbound' THEN GREATEST(COALESCE("last_inbound_at", $1), $1)
                ELSE "last_inbound_at"
              END
        WHERE "id" = $3`,
      [at, direction, id]
    )
  }

  /**
   * Ancla del candado de plantillas: la hora del último envío de plantilla
   * exitoso hacia la conversación. Se setea SIEMPRE con el envío más nuevo
   * (a diferencia de la ventana, aquí lo nuevo manda sin GREATEST: una re-
   * inscripción manual limpia... no, no lo limpia: solo se setea con éxito).
   */
  async setLastTemplateSentAt(id: string, at: Date): Promise<void> {
    await this.repo.update({ id }, { lastTemplateSentAt: at })
  }

  async clearNeedsReplyByLeadId(leadId: string): Promise<boolean> {
    const res = await this.repo.update(
      { leadId, status: 'open' },
      { needsReplyClearedAt: new Date() }
    )
    return (res.affected ?? 0) > 0
  }

  async clearNeedsReplyByContactId(contactId: string): Promise<boolean> {
    const res = await this.repo.update(
      { contactId, status: 'open' },
      { needsReplyClearedAt: new Date() }
    )
    return (res.affected ?? 0) > 0
  }
}
