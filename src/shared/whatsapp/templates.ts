/**
 * Helpers puros para los parámetros del BODY de una plantilla.
 * POSITIONAL: {{1}}, {{2}}... (orden de aparición) · NAMED: {{nombre}}.
 * Ver design docs/plans/2026-12-15-plantillas-whatsapp-design.md.
 */

/** Placeholders únicos del body, en orden de primera aparición ('1', 'nombre'...). */
export function bodyPlaceholders(bodyText: string | null): string[] {
  if (!bodyText) return []
  const seen = new Set<string>()
  const order: string[] = []
  for (const match of bodyText.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) {
    const token = match[1]
    if (!seen.has(token)) {
      seen.add(token)
      order.push(token)
    }
  }
  return order
}

/**
 * Sustituye los placeholders del body. POSITIONAL usa el array por posición
 * ({{1}} → vars[0]); NAMED usa el record por nombre. Devuelve null si falta
 * una variable (el service valida antes y responde 400 con detalle).
 */
export function substituteBodyParameters(
  bodyText: string | null,
  parameterFormat: string,
  variables: string[] | Record<string, string>
): string | null {
  if (bodyText == null) return null
  const placeholders = bodyPlaceholders(bodyText)
  const isNamed = String(parameterFormat).toUpperCase() === 'NAMED'
  let result = bodyText
  for (const token of placeholders) {
    const pattern = new RegExp(`\\{\\{\\s*${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}\\}`, 'g')
    const value = isNamed
      ? token in (variables as Record<string, string>)
        ? (variables as Record<string, string>)[token]
        : null
      : (variables as string[])[Number(token) - 1] ?? null
    if (value == null) return null
    result = result.replace(pattern, value)
  }
  return result
}
