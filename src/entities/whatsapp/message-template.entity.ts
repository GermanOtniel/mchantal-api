import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'

/**
 * Snapshot local de las plantillas de WhatsApp de Meta (NO fuente de verdad).
 * Se sincroniza con `GET /{waba_id}/message_templates` (template.service.ts).
 * Ver design docs/plans/2026-12-15-plantillas-whatsapp-design.md.
 */
@Entity({ name: 'message_templates' })
@Index('uq_message_templates_waba_name_language', ['wabaId', 'name', 'language'], {
  unique: true,
})
export class MessageTemplate {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  /** WABA dueño del snapshot: prueba o productivo (no se mezclan). */
  @Column({ type: 'varchar', length: 50, name: 'waba_id' })
  wabaId!: string

  /** id global de Meta (Graph API); clave del upsert del sync. */
  @Column({ type: 'varchar', length: 50, unique: true, name: 'meta_template_id' })
  metaTemplateId!: string

  @Column({ type: 'varchar', length: 255 })
  name!: string

  @Column({ type: 'varchar', length: 15 })
  language!: string

  @Column({ type: 'varchar', length: 20 })
  category!: string

  @Column({ type: 'varchar', length: 20 })
  status!: string

  @Column({ type: 'varchar', length: 12, default: 'POSITIONAL', name: 'parameter_format' })
  parameterFormat!: string

  @Column({ type: 'text', nullable: true, name: 'body_text' })
  bodyText!: string | null

  @Column({ type: 'text', nullable: true, name: 'header_text' })
  headerText!: string | null

  @Column({ type: 'text', nullable: true, name: 'footer_text' })
  footerText!: string | null

  @Column({ type: 'jsonb', nullable: true })
  buttons!: Array<Record<string, unknown>> | null

  /** Copia cruda de los componentes de Meta (re-envíos y Fase 2). */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  components!: Record<string, unknown>[]

  @Column({ type: 'integer', default: 0, name: 'variables_count' })
  variablesCount!: number

  @Column({ type: 'text', nullable: true, name: 'rejected_reason' })
  rejectedReason!: string | null

  /** GREEN | YELLOW | RED | UNKNOWN (solo APPROVED tiene score). */
  @Column({ type: 'varchar', length: 10, nullable: true, name: 'quality_score' })
  qualityScore!: string | null

  @Column({ type: 'timestamptz', default: () => 'now()', name: 'last_synced_at' })
  lastSyncedAt!: Date

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date
}
