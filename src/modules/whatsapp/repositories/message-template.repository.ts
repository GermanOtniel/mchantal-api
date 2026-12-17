import { Repository } from 'typeorm'
import { AppDataSource } from '../../../database/data-source'
import { MessageTemplate } from '../../../entities/whatsapp/message-template.entity'
import type {
  MessageTemplateData,
  MessageTemplateRepositoryPort,
  MessageTemplateUpsertData,
} from '../types/templates.types'

function toData(t: MessageTemplate): MessageTemplateData {
  return {
    id: t.id,
    wabaId: t.wabaId,
    metaTemplateId: t.metaTemplateId,
    name: t.name,
    language: t.language,
    category: t.category,
    status: t.status,
    parameterFormat: t.parameterFormat,
    bodyText: t.bodyText,
    headerText: t.headerText,
    footerText: t.footerText,
    buttons: t.buttons,
    components: t.components,
    variablesCount: t.variablesCount,
    rejectedReason: t.rejectedReason,
    qualityScore: t.qualityScore,
    lastSyncedAt: t.lastSyncedAt,
  }
}

export class MessageTemplateRepository implements MessageTemplateRepositoryPort {
  private get repo() {
    return AppDataSource.getRepository(MessageTemplate)
  }

  /**
   * Upsert del snapshot de Meta, clave `meta_template_id` (id global de Graph).
   * `lastSyncedAt` queda a la hora del sync para TODAS las filas procesadas.
   */
  async upsertMany(wabaId: string, rows: MessageTemplateUpsertData[]): Promise<number> {
    if (rows.length === 0) return 0
    const entities = rows.map((row) =>
      this.repo.create({
        ...row,
        wabaId,
        lastSyncedAt: new Date(),
      })
    )
    // Cast: los tipos internos de upsert (_QueryDeepPartialEntity) no aceptan
    // instancias completas de entity con jsonb; el payload real es válido.
    await this.repo.upsert(
      entities as unknown as Parameters<Repository<MessageTemplate>['upsert']>[0],
      {
        conflictPaths: ['metaTemplateId'],
        skipUpdateIfNoValuesChanged: false,
      }
    )
    return entities.length
  }

  async findById(id: string): Promise<MessageTemplateData | null> {
    const t = await this.repo.findOne({ where: { id } })
    return t ? toData(t) : null
  }

  async listApproved(wabaId: string): Promise<MessageTemplateData[]> {
    const rows = await this.repo.find({
      where: { wabaId, status: 'APPROVED' },
      order: { name: 'ASC' },
    })
    return rows.map(toData)
  }

  async listAll(wabaId: string): Promise<MessageTemplateData[]> {
    const rows = await this.repo.find({ where: { wabaId }, order: { name: 'ASC' } })
    return rows.map(toData)
  }

  async remove(id: string): Promise<void> {
    await this.repo.delete({ id })
  }
}
