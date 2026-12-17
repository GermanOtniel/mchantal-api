import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddLastTemplateSentAt1797292900000 implements MigrationInterface {
  name = 'AddLastTemplateSentAt1797292900000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "whatsapp_conversations" ADD COLUMN "last_template_sent_at" timestamptz`
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "whatsapp_conversations" DROP COLUMN "last_template_sent_at"`
    )
  }
}
