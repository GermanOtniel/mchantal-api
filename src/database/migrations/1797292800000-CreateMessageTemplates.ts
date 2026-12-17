import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateMessageTemplates1797292800000 implements MigrationInterface {
  name = 'CreateMessageTemplates1797292800000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "message_templates" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "waba_id" varchar(50) NOT NULL,
        "meta_template_id" varchar(50) NOT NULL,
        "name" varchar(255) NOT NULL,
        "language" varchar(15) NOT NULL,
        "category" varchar(20) NOT NULL,
        "status" varchar(20) NOT NULL,
        "parameter_format" varchar(12) NOT NULL DEFAULT 'POSITIONAL',
        "body_text" text,
        "header_text" text,
        "footer_text" text,
        "buttons" jsonb,
        "components" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "variables_count" integer NOT NULL DEFAULT 0,
        "rejected_reason" text,
        "quality_score" varchar(10),
        "last_synced_at" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_message_templates_meta_template_id" UNIQUE ("meta_template_id"),
        CONSTRAINT "uq_message_templates_waba_name_language" UNIQUE ("waba_id", "name", "language")
      )
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "message_templates"`)
  }
}
