import { bodyPlaceholders } from './templates'
import type { TemplateButtonInput, TemplateComponent } from '../../modules/whatsapp/types/templates.types'

/**
 * Arma los componentes de una plantilla (crear/editar) aplicando las reglas de
 * forma de Meta: header TEXT ≤60 (sin variables), body ≤1024 con {{1}}..
 * consecutivas + examples, footer ≤60, ≤3 botones sin media.
 * Design: docs/plans/2026-12-17-plantillas-fase2-crud-design.md.
 */
export type { TemplateButtonInput } from '../../modules/whatsapp/types/templates.types'

export type BuildTemplateComponentsInput = {
  body: string
  /** Un valor de ejemplo por `{{n}}` (Meta los exige al crear/editar). */
  examples?: string[]
  headerText?: string | null
  footerText?: string | null
  buttons?: TemplateButtonInput[]
}

export type BuiltTemplate = {
  components: TemplateComponent[]
  examples: string[]
}

export class TemplateValidationError extends Error {}

function fail(message: string): never {
  throw new TemplateValidationError(message)
}

export function buildTemplateComponents(input: BuildTemplateComponentsInput): BuiltTemplate {
  const body = (input.body ?? '').trim()
  if (body.length === 0) fail('El texto del cuerpo (body) es obligatorio.')
  if (body.length > 1024) fail('El body excede 1024 caracteres.')

  const placeholders = bodyPlaceholders(body)
  if (placeholders.length > 10) fail('Máximo 10 variables por plantilla.')
  for (let i = 0; i < placeholders.length; i++) {
    if (placeholders[i] !== String(i + 1)) {
      fail('Las variables deben ser consecutivas {{1}}, {{2}}, … en orden de aparición.')
    }
  }
  const examplesInput = (input.examples ?? []).map((e) => (e ?? '').trim())
  if (placeholders.length > 0) {
    if (examplesInput.length !== placeholders.length || examplesInput.some((e) => e.length === 0)) {
      fail('Cada {{variable}} necesita su valor de ejemplo (sin dejar vacíos).')
    }
  }
  const examples = examplesInput

  const headerText = (input.headerText ?? '').trim()
  if (headerText.length > 60) fail('La cabecera (header) excede 60 caracteres.')
  if (headerText.length > 0 && headerText.includes('{{')) {
    fail('El header no admite variables en Fase 2 (solo texto fijo).')
  }

  const footerText = (input.footerText ?? '').trim()
  if (footerText.length > 60) fail('El pie (footer) excede 60 caracteres.')

  const buttons = input.buttons ?? []
  if (buttons.length > 3) fail('Máximo 3 botones por plantilla.')

  for (const btn of buttons) {
    const text = (btn.text ?? '').trim()
    if (text.length === 0) fail('Cada botón necesita texto.')
    if (text.length > 25) fail('El texto de cada botón no excede 25 caracteres.')
    if (btn.type === 'URL') {
      const url = (btn.url ?? '').trim()
      if (!/^https:\/\//.test(url)) fail('La URL del botón debe iniciar con https://')
    } else if (btn.type === 'PHONE_NUMBER') {
      const phone = (btn.phone_number ?? '').trim()
      if (!/^\+[0-9]{8,15}$/.test(phone)) fail('El teléfono del botón debe estar en formato internacional (+52…) sin espacios.')
    } else if (btn.type === 'QUICK_REPLY') {
      // ok
    } else {
      fail('Tipo de botón inválido (usa URL, PHONE_NUMBER o QUICK_REPLY).')
    }
  }

  const components: TemplateComponent[] = []
  if (headerText.length > 0) {
    components.push({ type: 'HEADER', format: 'TEXT', text: headerText })
  }
  const bodyComponent: TemplateComponent = { type: 'BODY', text: body }
  if (examples.length > 0) {
    ;(bodyComponent as Record<string, unknown>).example = { body_text: [examples] }
  }
  components.push(bodyComponent)
  if (footerText.length > 0) components.push({ type: 'FOOTER', text: footerText })
  if (buttons.length > 0) {
    components.push({ type: 'BUTTONS', buttons: buttons })
  }

  return { components, examples }
}
