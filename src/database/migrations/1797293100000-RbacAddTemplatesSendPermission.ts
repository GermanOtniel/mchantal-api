import { MigrationInterface, QueryRunner } from 'typeorm'
import {
  PERMISSIONS,
  PERMISSION_CATALOG,
  SUPER_ADMIN_ROLE_SLUG,
} from '../../shared/rbac/permissions.catalog'

const SYSTEM_ROLE_SLUGS = [SUPER_ADMIN_ROLE_SLUG, 'general-admin']

/**
 * Añade el permiso `whatsapp_templates.send` y lo concede a los roles de
 * sistema. Separa el ENVOÍO de plantillas (este permiso, junto a leads.attend
 * en el chat) de la GESTIÓN (whatsapp_templates.manage): un rol de operador
 * con leads.attend ya no hereda la posibilidad de mandar plantillas.
 */
export class RbacAddTemplatesSendPermission1797293100000 implements MigrationInterface {
  name = 'RbacAddTemplatesSendPermission1797293100000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const perm = PERMISSION_CATALOG.find((p) => p.key === PERMISSIONS.WHATSAPP_TEMPLATES_SEND)
    if (!perm) throw new Error('WHATSAPP_TEMPLATES_SEND no definido en el catálogo')

    await queryRunner.query(
      `INSERT INTO "permissions" ("key", "module", "description") VALUES ($1, $2, $3) ON CONFLICT ("key") DO NOTHING`,
      [perm.key, perm.module, perm.description]
    )

    const permRows = (await queryRunner.query(
      `SELECT id FROM "permissions" WHERE key = $1`,
      [perm.key]
    )) as { id: string }[]
    const permId = permRows[0]?.id
    if (!permId) return

    for (const slug of SYSTEM_ROLE_SLUGS) {
      const roleRows = (await queryRunner.query(
        `SELECT id FROM "roles" WHERE slug = $1`,
        [slug]
      )) as { id: string }[]
      const roleId = roleRows[0]?.id
      if (!roleId) continue
      await queryRunner.query(
        `INSERT INTO "role_permissions" ("role_id", "permission_id") VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [roleId, permId]
      )
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "permissions" WHERE "key" = $1`, [
      PERMISSIONS.WHATSAPP_TEMPLATES_SEND,
    ])
  }
}
