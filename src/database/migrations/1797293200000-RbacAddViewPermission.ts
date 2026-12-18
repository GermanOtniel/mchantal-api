import { MigrationInterface, QueryRunner } from 'typeorm'
import {
  PERMISSIONS,
  PERMISSION_CATALOG,
  SUPER_ADMIN_ROLE_SLUG,
} from '../../shared/rbac/permissions.catalog'

const SYSTEM_ROLE_SLUGS = [SUPER_ADMIN_ROLE_SLUG, 'general-admin']

/**
 * Añade el permiso `leads.view` («Ver lead»): abre la vista de atención en SOLO
 * LECTURA (ficha, respuestas del flujo, actividad, historial de WhatsApp en vivo)
 * sin habilitar respuestas, archivos ni plantillas — eso sigue siendo `leads.attend`.
 *
 * Se concede a los roles de sistema y a todo rol que ya tenga `leads.attend`
 * (`attend` implica `view` en los endpoints de lectura): así el editor de roles no
 * muestra un rol con «atender» pero sin «ver». Reversible: el `down` borra el permiso.
 */
export class RbacAddViewPermission1797293200000 implements MigrationInterface {
  name = 'RbacAddViewPermission1797293200000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const perm = PERMISSION_CATALOG.find((p) => p.key === PERMISSIONS.LEADS_VIEW)
    if (!perm) throw new Error('LEADS_VIEW no definido en el catálogo')

    await queryRunner.query(
      `INSERT INTO "permissions" ("key", "module", "description") VALUES ($1, $2, $3) ON CONFLICT ("key") DO NOTHING`,
      [perm.key, perm.module, perm.description]
    )

    // Roles de sistema: nacen con el catálogo completo.
    for (const slug of SYSTEM_ROLE_SLUGS) {
      await queryRunner.query(
        `INSERT INTO "role_permissions" ("role_id", "permission_id")
         SELECT r.id, p.id FROM "roles" r CROSS JOIN "permissions" p
          WHERE r.slug = $1 AND p.key = $2
         ON CONFLICT DO NOTHING`,
        [slug, perm.key]
      )
    }

    // Cualquier rol que hoy pueda atender un lead conserva la lectura explícita.
    await queryRunner.query(
      `INSERT INTO "role_permissions" ("role_id", "permission_id")
       SELECT rp.role_id, target.id
         FROM "role_permissions" rp
         JOIN "permissions" attend ON attend.id = rp.permission_id AND attend.key = $1
         JOIN "permissions" target ON target.key = $2
       ON CONFLICT DO NOTHING`,
      [PERMISSIONS.LEADS_ATTEND, perm.key]
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "permissions" WHERE "key" = $1`, [
      PERMISSIONS.LEADS_VIEW,
    ])
  }
}
