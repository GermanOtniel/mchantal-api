import { MigrationInterface, QueryRunner } from 'typeorm'
import {
  PERMISSIONS,
  PERMISSION_CATALOG,
  SUPER_ADMIN_ROLE_SLUG,
} from '../../shared/rbac/permissions.catalog'

const SYSTEM_ROLE_SLUGS = [SUPER_ADMIN_ROLE_SLUG, 'general-admin']

/**
 * Añade el permiso `whatsapp_templates.manage` y lo concede a los roles de
 * sistema (super-admin, general-admin). Nace con su feature (regla YAGNI):
 * la Fase 1 lo usa para el endpoint de sincronización de plantillas.
 */
export class RbacAddTemplatesPermission1797293000000 implements MigrationInterface {
  name = 'RbacAddTemplatesPermission1797293000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const perm = PERMISSION_CATALOG.find((p) => p.key === PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE)
    if (!perm) throw new Error('WHATSAPP_TEMPLATES_MANAGE no definido en el catálogo')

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
      PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE,
    ])
  }
}
