import { AppDataSource } from '../../../database/data-source'
import type { DateRange } from '../types/analytics.types'

export type WhatsappUsageCounts = {
  sent: number
  delivered: number
  charged: number
  free: number
  unclassified: number
  templatesSent: number
  templatesDelivered: number
  templatesCharged: number
}

export type CategoryCount = { category: string; count: number }

/** "Con costo" = metadata.pricing.billable=true (bandera de Meta por mensaje). */
export class WhatsappUsageRepository {
  async counts(range: DateRange): Promise<WhatsappUsageCounts> {
    const rows = await AppDataSource.query(
      `
      SELECT
        COUNT(*)::int AS sent,
        COUNT(*) FILTER (WHERE status IN ('delivered','read'))::int AS delivered,
        COUNT(*) FILTER (WHERE status IN ('delivered','read') AND metadata->'pricing'->>'billable' = 'true')::int AS charged,
        COUNT(*) FILTER (WHERE status IN ('delivered','read') AND metadata->'pricing'->>'billable' = 'false')::int AS free,
        COUNT(*) FILTER (WHERE status IN ('delivered','read') AND metadata->'pricing' IS NULL)::int AS unclassified,
        COUNT(*) FILTER (WHERE type = 'template')::int AS templates_sent,
        COUNT(*) FILTER (WHERE type = 'template' AND status IN ('delivered','read'))::int AS templates_delivered,
        COUNT(*) FILTER (WHERE type = 'template' AND status IN ('delivered','read') AND metadata->'pricing'->>'billable' = 'true')::int AS templates_charged
      FROM whatsapp_messages
      WHERE direction = 'outbound'
        AND sent_at >= $1 AND sent_at < $2
      `,
      [range.start, range.end]
    )
    const r = rows[0]
    return {
      sent: Number(r?.sent ?? 0),
      delivered: Number(r?.delivered ?? 0),
      charged: Number(r?.charged ?? 0),
      free: Number(r?.free ?? 0),
      unclassified: Number(r?.unclassified ?? 0),
      templatesSent: Number(r?.templates_sent ?? 0),
      templatesDelivered: Number(r?.templates_delivered ?? 0),
      templatesCharged: Number(r?.templates_charged ?? 0),
    }
  }

  /** Conteo por categoría de pricing SOLO de mensajes cobrados (con costo). */
  async countsByChargedCategory(range: DateRange): Promise<CategoryCount[]> {
    const rows = await AppDataSource.query(
      `
      SELECT COALESCE(metadata->'pricing'->>'category', 'unclassified') AS category,
             COUNT(*)::int AS count
      FROM whatsapp_messages
      WHERE direction = 'outbound'
        AND status IN ('delivered','read')
        AND metadata->'pricing'->>'billable' = 'true'
        AND sent_at >= $1 AND sent_at < $2
      GROUP BY 1
      ORDER BY count DESC
      `,
      [range.start, range.end]
    )
    return rows.map((r: { category: string; count: number }) => ({
      category: String(r.category),
      count: Number(r.count),
    }))
  }

  /**
   * Stats de UN conversación (contador en el lead): históricos sin frontera de
   * fecha. El costo estimado se calcula en el service con el mismo patrón.
   */
  async conversationCounts(conversationId: string): Promise<WhatsappUsageCounts> {
    const rows = await AppDataSource.query(
      `
      SELECT
        COUNT(*)::int AS sent,
        COUNT(*) FILTER (WHERE status IN ('delivered','read'))::int AS delivered,
        COUNT(*) FILTER (WHERE status IN ('delivered','read') AND metadata->'pricing'->>'billable' = 'true')::int AS charged,
        0::int AS free,
        COUNT(*) FILTER (WHERE status IN ('delivered','read') AND metadata->'pricing' IS NULL)::int AS unclassified,
        COUNT(*) FILTER (WHERE type = 'template')::int AS templates_sent,
        COUNT(*) FILTER (WHERE type = 'template' AND status IN ('delivered','read'))::int AS templates_delivered,
        COUNT(*) FILTER (WHERE type = 'template' AND metadata->'pricing'->>'billable' = 'true')::int AS templates_charged
      FROM whatsapp_messages
      WHERE direction = 'outbound'
        AND conversation_id = $1
      `,
      [conversationId]
    )
    const r = rows[0]
    return {
      sent: Number(r?.sent ?? 0),
      delivered: Number(r?.delivered ?? 0),
      charged: Number(r?.charged ?? 0),
      free: 0,
      unclassified: Number(r?.unclassified ?? 0),
      templatesSent: Number(r?.templates_sent ?? 0),
      templatesDelivered: Number(r?.templates_delivered ?? 0),
      templatesCharged: Number(r?.templates_charged ?? 0),
    }
  }

  async conversationChargedCategories(conversationId: string): Promise<CategoryCount[]> {
    const rows = await AppDataSource.query(
      `
      SELECT COALESCE(metadata->'pricing'->>'category', 'unclassified') AS category,
             COUNT(*)::int AS count
      FROM whatsapp_messages
      WHERE direction = 'outbound'
        AND conversation_id = $1
        AND metadata->'pricing'->>'billable' = 'true'
      GROUP BY 1
      `,
      [conversationId]
    )
    return rows.map((r: { category: string; count: number }) => ({
      category: String(r.category),
      count: Number(r.count),
    }))
  }
}
