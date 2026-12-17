import { MoreThanOrEqual } from 'typeorm'
import { AppDataSource } from '../../../database/data-source'
import { WhatsAppMessage } from '../../../entities/whatsapp/whatsapp-message.entity'
import type {
  MessageCreateData,
  MessageData,
  WhatsAppMessageRepositoryWidePort,
} from '../../leads/types/leads.types'

function toData(m: WhatsAppMessage): MessageData {
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    providerMessageId: m.providerMessageId,
    type: m.type,
    bodyText: m.bodyText,
    status: m.status,
    metadata: m.metadata,
    sentAt: m.sentAt,
    mediaUrl: m.mediaUrl,
    mediaType: m.mediaType,
    mediaCaption: m.mediaCaption,
    mediaFileName: m.mediaFileName,
  }
}

export function encodeMessageCursor(sentAt: string, id: string): string {
  return `${sentAt}|${id}`
}

export function decodeMessageCursor(cursor: string): { sentAt: string; id: string } {
  const idx = cursor.lastIndexOf('|')
  if (idx <= 0) throw new Error('Invalid cursor')
  return { sentAt: cursor.slice(0, idx), id: cursor.slice(idx + 1) }
}

export class WhatsAppMessageRepository implements WhatsAppMessageRepositoryWidePort {
  private get repo() {
    return AppDataSource.getRepository(WhatsAppMessage)
  }

  async create(data: MessageCreateData): Promise<MessageData> {
    const saved = await this.repo.save(
      this.repo.create({
        conversationId: data.conversationId,
        direction: data.direction,
        providerMessageId: data.providerMessageId,
        type: data.type,
        bodyText: data.bodyText,
        status: data.status,
        sentAt: data.sentAt,
        metadata: data.metadata,
        mediaUrl: data.mediaUrl ?? null,
        mediaType: data.mediaType ?? null,
        mediaCaption: data.mediaCaption ?? null,
        mediaFileName: data.mediaFileName ?? null,
        campaignDocumentId: data.campaignDocumentId ?? null,
      })
    )
    return toData(saved)
  }

  async findByProviderMessageId(providerMessageId: string): Promise<MessageData | null> {
    const m = await this.repo.findOne({ where: { providerMessageId } })
    return m ? toData(m) : null
  }

  async updateStatus(providerMessageId: string, status: string): Promise<void> {
    await this.repo.update({ providerMessageId }, { status })
  }

  async updateStatusAndMetadata(
    providerMessageId: string,
    status: string,
    metadata: Record<string, unknown>
  ): Promise<void> {
    const entity = await this.repo.findOne({ where: { providerMessageId } })
    if (!entity) return
    entity.status = status
    entity.metadata = metadata
    await this.repo.save(entity)
  }

  async listByConversation(
    conversationId: string,
    limit: number,
    cursor?: string
  ): Promise<MessageData[]> {
    const qb = this.repo
      .createQueryBuilder('m')
      .where('m.conversationId = :conversationId', { conversationId })
      .orderBy('m.sentAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .take(limit)
    if (cursor) {
      const { sentAt, id } = decodeMessageCursor(cursor)
      qb.andWhere('(m.sentAt < :cs OR (m.sentAt = :cs AND m.id < :cid))', { cs: sentAt, cid: id })
    }
    const rows = await qb.getMany()
    return rows.map(toData)
  }

  async updateMedia(messageId: string, media: { mediaUrl: string; mediaType: string; mediaFileName?: string }): Promise<void> {
    await this.repo.update(messageId, {
      mediaUrl: media.mediaUrl,
      mediaType: media.mediaType,
      mediaFileName: media.mediaFileName ?? null,
    })
  }

  async countInboundByConversation(conversationId: string): Promise<number> {
    return this.repo.count({ where: { conversationId, direction: 'inbound' } })
  }

  /**
   * Intentos de envío de plantilla desde `since` (para el tope global del
   * candado). Cuenta TODOS los outbound type='template' aunque Meta los
   * marque `failed` después: es un tope preventivo de costo, y conservador
   * (un reintentó fallido consume cupo).
   */
  async countOutboundTemplates(since: Date): Promise<number> {
    return this.repo.count({
      where: { direction: 'outbound', type: 'template', sentAt: MoreThanOrEqual(since) },
    })
  }
}
