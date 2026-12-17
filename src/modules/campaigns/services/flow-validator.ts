// Modelo de nodos del flujo conversacional (interactive_buttons + text_message + text_input).
import { validateAssignmentDirective } from '../../executives/services/assignment-validator'
import type {
  FlowDefinition,
  FlowNode,
  InteractiveButtonsNode,
  ListMessageNode,
  TextInputNode,
  FreeTextNode,
  TextMessageNode,
  ValidationIssue,
} from '../types/flow.types'

export type {
  FlowDefinition,
  FlowNode,
  InteractiveButtonsNode,
  ListMessageNode,
  TextInputNode,
  TextMessageNode,
  ValidationIssue,
} from '../types/flow.types'

const MAX_BUTTONS = 3
const MAX_LIST_ROWS = 10

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

function issue(field: string, code: string, message: string, severity: 'error' | 'warning' = 'error'): ValidationIssue {
  return { field, code, message, severity }
}

/**
 * Valida la estructura y coherencia de un flowDefinition.
 * Devuelve [] si no hay errores; puede incluir warnings (severity 'warning').
 */
export function validateFlowDefinition(flow: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const nodes = (flow as { nodes?: unknown } | null)?.nodes
  if (!isPlainObject(nodes)) {
    issues.push(issue('nodes', 'NODES_NOT_OBJECT', 'flowDefinition.nodes debe ser un objeto.'))
    return issues
  }

  const nodeIds = new Set(Object.keys(nodes))
  const entries = Object.entries(nodes) as [string, unknown][]

  const entryNodeIdRaw = (flow as { entryNodeId?: unknown } | null)?.entryNodeId
  if (entryNodeIdRaw !== undefined) {
    const target = nodes[entryNodeIdRaw as string] as { type?: string } | undefined
    if (!target || (target.type !== 'interactive_buttons' && target.type !== 'list_message')) {
      issues.push(issue('flow.entryNodeId', 'ENTRY_NODE_INVALID', 'entryNodeId no apunta a un nodo interactive_buttons o list_message existente.'))
    }
  }

  for (const [key, raw] of entries) {
    const base = `flow.nodes.${key}`
    const node = raw as { id?: unknown; type?: unknown }
    if (!isPlainObject(node)) {
      issues.push(issue(base, 'NODES_NOT_OBJECT', `El nodo "${key}" no es un objeto.`))
      continue
    }
    if (node.id !== key) {
      issues.push(issue(`${base}.id`, 'ID_MISMATCH', `El id del nodo ("${String(node.id)}") no coincide con su clave ("${key}").`))
    }

    if (node.type === 'interactive_buttons') {
      validateInteractive(base, node as unknown as InteractiveButtonsNode, nodeIds, issues)
    } else if (node.type === 'list_message') {
      validateListMessage(base, node as unknown as ListMessageNode, nodeIds, issues)
    } else if (node.type === 'text_message') {
      validateText(base, node as unknown as TextMessageNode, nodeIds, issues)
    } else if (node.type === 'text_input') {
      validateTextInput(base, node as unknown as TextInputNode, nodeIds, issues)
    } else if (node.type === 'free_text') {
      validateFreeText(base, node as unknown as FreeTextNode, nodeIds, issues)
    }
  }

  const entry = resolveEntry(nodes, entryNodeIdRaw as string | undefined)
  if (!entry) {
    issues.push(issue('flow.nodes', 'ENTRY_NODE_MISSING', 'Debe existir al menos un nodo interactive_buttons o list_message (entrada).'))
  } else {
    detectCycles(nodes as Record<string, unknown>, entry, issues)
    detectAssignmentWarnings(nodes as Record<string, unknown>, entry, issues)
  }
  validateStoreAsKeys(nodes as Record<string, unknown>, nodeIds, issues)

  return issues
}

/** Formato válido para `answers[...]`: debe poder interpolarse en `{{answers.clave}}` (regex \w). */
const STOREAS_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * Valida las claves `storeAs` de los nodos de texto:
 * - formato inválido (acentos, espacios, guiones) → error: `{{answers.x}}` nunca interpola.
 * - clave repetida entre nodos → warning: cada captura pisa la anterior en `answers`.
 * - clave igual a un id de nodo → warning: los botones/listas ya guardan en `answers[<id de nodo>]`.
 */
function validateStoreAsKeys(
  nodes: Record<string, unknown>,
  nodeIds: Set<string>,
  issues: ValidationIssue[]
): void {
  const seen = new Map<string, string>()
  for (const [key, raw] of Object.entries(nodes)) {
    if (!isPlainObject(raw)) continue
    const node = raw as { type?: unknown; storeAs?: unknown }
    if (node.type !== 'text_input' && node.type !== 'free_text') continue
    if (typeof node.storeAs !== 'string' || node.storeAs.trim() === '') continue
    const storeAs = node.storeAs
    const base = `flow.nodes.${key}.storeAs`

    if (!STOREAS_PATTERN.test(storeAs)) {
      issues.push(
        issue(
          base,
          'STOREAS_INVALID_FORMAT',
          `"${storeAs}" no sirve como clave: usa solo letras, números y guion bajo (ej. "estado"), porque se interpola como {{answers.${storeAs}}}.`
        )
      )
      continue
    }
    const previous = seen.get(storeAs)
    if (previous !== undefined) {
      issues.push(
        issue(
          base,
          'STOREAS_DUPLICATE',
          `"${storeAs}" ya lo usa el nodo "${previous}": las respuestas se sobrescriben entre sí. Usa una clave por dato.`,
          'warning'
        )
      )
      continue
    }
    seen.set(storeAs, key)
    if (nodeIds.has(storeAs)) {
      issues.push(
        issue(
          base,
          'STOREAS_NODE_ID_COLLISION',
          `"${storeAs}" es también el id de un nodo, que guarda su elección en answers.${storeAs}. Renombra la clave.`,
          'warning'
        )
      )
    }
  }
}

/** Resuelve el nodo de entrada: entryNodeId (válido) → 'welcome' (si es interactive/list) → primer interactive/list. */
function resolveEntry(nodes: Record<string, unknown>, entryNodeId?: string): string | null {
  if (entryNodeId) {
    const n = nodes[entryNodeId] as { type?: string } | undefined
    if (n && (n.type === 'interactive_buttons' || n.type === 'list_message')) return entryNodeId
  }
  const welcome = nodes['welcome'] as { type?: string } | undefined
  if (welcome && (welcome.type === 'interactive_buttons' || welcome.type === 'list_message')) return 'welcome'
  const first = (Object.values(nodes) as { id?: string; type?: string }[]).find(
    (n) => isPlainObject(n) && (n.type === 'interactive_buttons' || n.type === 'list_message')
  )
  return first?.id ?? null
}

function validateInteractive(
  base: string,
  node: InteractiveButtonsNode,
  nodeIds: Set<string>,
  issues: ValidationIssue[]
): void {
  const buttons = node.buttons
  if (!Array.isArray(buttons) || buttons.length === 0) {
    issues.push(issue(`${base}.buttons`, 'BUTTONS_EMPTY', 'La pregunta debe tener al menos 1 botón.'))
    return
  }
  if (buttons.length > MAX_BUTTONS) {
    issues.push(issue(`${base}.buttons`, 'BUTTONS_TOO_MANY', `La pregunta tiene ${buttons.length} botones; el máximo es ${MAX_BUTTONS}.`))
  }
  const seenBtn = new Set<string>()
  const transitions = node.transitions ?? {}
  for (const btn of buttons) {
    if (typeof btn.title !== 'string' || btn.title.trim() === '') {
      issues.push(issue(`${base}.buttons`, 'BUTTON_TITLE_EMPTY', 'Todo botón debe tener un título no vacío.'))
    }
    if (seenBtn.has(btn.id)) {
      issues.push(issue(`${base}.buttons`, 'BUTTON_ID_DUPLICATE', `El id de botón "${btn.id}" está repetido.`))
    }
    seenBtn.add(btn.id)
    const target = transitions[btn.id]
    if (target === undefined || target === '') {
      issues.push(issue(`${base}.transitions.${btn.id}`, 'BRANCH_NOT_TERMINATED', `El botón "${btn.id}" no conduce a ningún nodo (falta cierre).`))
    } else if (!nodeIds.has(target)) {
      issues.push(issue(`${base}.transitions.${btn.id}`, 'NODE_REF_NOT_FOUND', `La transición del botón "${btn.id}" apunta a un nodo inexistente ("${target}").`))
    }
  }
  if (node.onFreeText !== undefined && node.onFreeText !== 'reprompt') {
    issues.push(issue(`${base}.onFreeText`, 'ON_FREE_TEXT_UNSUPPORTED', `onFreeText "${String(node.onFreeText)}" no es soportado en este slice (solo "reprompt").`))
  }
}

function validateListMessage(
  base: string,
  node: ListMessageNode,
  nodeIds: Set<string>,
  issues: ValidationIssue[]
): void {
  // body
  if (typeof node.body !== 'string' || node.body.trim() === '') {
    issues.push(issue(`${base}.body`, 'LIST_BODY_EMPTY', 'El body de list_message no puede estar vacío.'))
  } else if (node.body.length > 1024) {
    issues.push(issue(`${base}.body`, 'LIST_BODY_TOO_LONG', 'El body excede 1024 caracteres.'))
  }

  // buttonText
  if (typeof node.buttonText !== 'string' || node.buttonText.trim() === '') {
    issues.push(issue(`${base}.buttonText`, 'LIST_BUTTON_TEXT_EMPTY', 'buttonText no puede estar vacío.'))
  } else if (node.buttonText.length > 20) {
    issues.push(issue(`${base}.buttonText`, 'LIST_BUTTON_TEXT_TOO_LONG', 'buttonText excede 20 caracteres.'))
  }

  // header
  if (node.header !== undefined && typeof node.header === 'string' && node.header.length > 60) {
    issues.push(issue(`${base}.header`, 'LIST_HEADER_TOO_LONG', 'header excede 60 caracteres.'))
  }

  // footer
  if (node.footer !== undefined && typeof node.footer === 'string' && node.footer.length > 60) {
    issues.push(issue(`${base}.footer`, 'LIST_FOOTER_TOO_LONG', 'footer excede 60 caracteres.'))
  }

  // rows
  const rows = node.rows
  if (!Array.isArray(rows) || rows.length === 0) {
    issues.push(issue(`${base}.rows`, 'LIST_ROWS_EMPTY', 'La lista debe tener al menos 1 opción.'))
    // Still validate onFreeText and transitions if possible
  } else {
    if (rows.length > MAX_LIST_ROWS) {
      issues.push(issue(`${base}.rows`, 'LIST_ROWS_TOO_MANY', `La lista tiene ${rows.length} opciones; el máximo es ${MAX_LIST_ROWS}.`))
    }
    const seenRowIds = new Set<string>()
    for (const row of rows) {
      if (typeof row.title !== 'string' || row.title.trim() === '') {
        issues.push(issue(`${base}.rows`, 'LIST_ROW_TITLE_EMPTY', 'Toda opción debe tener un título no vacío.'))
      } else if (row.title.length > 24) {
        issues.push(issue(`${base}.rows`, 'LIST_ROW_TITLE_TOO_LONG', 'El título de la opción excede 24 caracteres.'))
      }
      if (row.description !== undefined && typeof row.description === 'string' && row.description.length > 72) {
        issues.push(issue(`${base}.rows`, 'LIST_ROW_DESCRIPTION_TOO_LONG', 'La descripción de la opción excede 72 caracteres.'))
      }
      if (seenRowIds.has(row.id)) {
        issues.push(issue(`${base}.rows`, 'LIST_ROW_ID_DUPLICATE', `El id de opción "${row.id}" está repetido.`))
      }
      seenRowIds.add(row.id)
    }
  }

  // transitions — each row must have a transition pointing to an existing node
  const transitions = node.transitions ?? {}
  const rowsForTransitions = Array.isArray(rows) ? rows : []
  for (const row of rowsForTransitions) {
    const target = transitions[row.id]
    if (target === undefined || target === '') {
      issues.push(issue(`${base}.transitions.${row.id}`, 'BRANCH_NOT_TERMINATED', `La opción "${row.id}" no conduce a ningún nodo (falta cierre).`))
    } else if (!nodeIds.has(target)) {
      issues.push(issue(`${base}.transitions.${row.id}`, 'NODE_REF_NOT_FOUND', `La transición de la opción "${row.id}" apunta a un nodo inexistente ("${target}").`))
    }
  }

  // onFreeText
  if (node.onFreeText !== undefined && node.onFreeText !== 'reprompt') {
    issues.push(issue(`${base}.onFreeText`, 'ON_FREE_TEXT_UNSUPPORTED', `onFreeText "${String(node.onFreeText)}" no es soportado en este slice (solo "reprompt").`))
  }
}

function validateText(
  base: string,
  node: TextMessageNode,
  nodeIds: Set<string>,
  issues: ValidationIssue[]
): void {
  const next = node.nextNodeId
  if (next !== undefined && next !== '' && !nodeIds.has(next)) {
    issues.push(issue(`${base}.nextNodeId`, 'NODE_REF_NOT_FOUND', `nextNodeId apunta a un nodo inexistente ("${next}").`))
  }
  if (node.assignment) {
    if (validateAssignmentDirective(node.assignment).length > 0) {
      issues.push(issue(`${base}.assignment`, 'ASSIGNMENT_INVALID', 'La directiva de asignación es inválida.'))
    }
  }
}

function validateFreeText(
  base: string,
  node: FreeTextNode,
  nodeIds: Set<string>,
  issues: ValidationIssue[]
): void {
  if (typeof node.body !== 'string' || node.body.trim() === '') {
    issues.push(issue(`${base}.body`, 'FREE_TEXT_BODY_EMPTY', 'El prompt de free_text no puede estar vacío.'))
  }
  if (typeof node.storeAs !== 'string' || node.storeAs.trim() === '') {
    issues.push(issue(`${base}.storeAs`, 'FREE_TEXT_STOREAS_EMPTY', 'storeAs no puede estar vacío.'))
  }
  const next = node.nextNodeId
  if (next !== undefined && next !== '' && !nodeIds.has(next)) {
    issues.push(issue(`${base}.nextNodeId`, 'NODE_REF_NOT_FOUND', `nextNodeId apunta a un nodo inexistente ("${next}").`))
  }
  if (node.assignment) {
    if (validateAssignmentDirective(node.assignment).length > 0) {
      issues.push(issue(`${base}.assignment`, 'ASSIGNMENT_INVALID', 'La directiva de asignación es inválida.'))
    }
  }
}

function validateTextInput(
  base: string,
  node: TextInputNode,
  nodeIds: Set<string>,
  issues: ValidationIssue[]
): void {
  if (typeof node.body !== 'string' || node.body.trim() === '') {
    issues.push(issue(`${base}.body`, 'TEXT_INPUT_BODY_EMPTY', 'El prompt de text_input no puede estar vacío.'))
  }
  if (typeof node.storeAs !== 'string' || node.storeAs.trim() === '') {
    issues.push(issue(`${base}.storeAs`, 'TEXT_INPUT_STOREAS_EMPTY', 'storeAs no puede estar vacío.'))
  }
  if (!node.matcher || typeof node.matcher.dictionaryId !== 'string' || node.matcher.dictionaryId.trim() === '') {
    issues.push(issue(`${base}.matcher`, 'TEXT_INPUT_DICTIONARY_MISSING', 'matcher.dictionaryId es obligatorio.'))
  }
  const transitions = node.transitions ?? {}
  for (const [catId, target] of Object.entries(transitions)) {
    if (!target || !nodeIds.has(target)) {
      issues.push(issue(`${base}.transitions.${catId}`, 'NODE_REF_NOT_FOUND', `La transición de la categoría "${catId}" apunta a un nodo inexistente ("${target}").`))
    }
  }
  const fallback = node.fallback
  if (typeof fallback === 'object' && fallback !== null) {
    const t = fallback.transition
    if (!t || !nodeIds.has(t)) {
      issues.push(issue(`${base}.fallback.transition`, 'NODE_REF_NOT_FOUND', `fallback.transition apunta a un nodo inexistente ("${String(t)}").`))
    }
  }
  if (node.defaultTransition !== undefined && node.defaultTransition !== '' && !nodeIds.has(node.defaultTransition)) {
    issues.push(issue(`${base}.defaultTransition`, 'NODE_REF_NOT_FOUND', `defaultTransition apunta a un nodo inexistente ("${node.defaultTransition}").`))
  }
  if (node.assignment) {
    const a = validateAssignmentDirective(node.assignment)
    if (a.length > 0) {
      issues.push(issue(`${base}.assignment`, 'ASSIGNMENT_INVALID', 'La directiva de asignación es inválida.'))
    }
  }
  if (node.assignmentOverrides) {
    for (const [catId, directive] of Object.entries(node.assignmentOverrides)) {
      const a = validateAssignmentDirective(directive)
      if (a.length > 0) {
        issues.push(issue(`${base}.assignmentOverrides.${catId}`, 'ASSIGNMENT_INVALID', `El override de asignación para "${catId}" es inválido.`))
      }
    }
  }
}

/** DFS desde la entrada; detecta ciclos. */
function detectCycles(
  nodes: Record<string, unknown>,
  entryId: string,
  issues: ValidationIssue[]
): void {
  const WHITE = 0, GRAY = 1, BLACK = 2
  const color = new Map<string, number>()

  const dfs = (id: string): boolean => {
    const node = nodes[id] as { type?: string; buttons?: { id: string }[]; rows?: { id: string }[]; transitions?: Record<string, string>; nextNodeId?: string; fallback?: { transition: string } | string; defaultTransition?: string } | undefined
    if (!node || !isPlainObject(node)) return false
    const c = color.get(id) ?? WHITE
    if (c === GRAY) {
      issues.push(issue(`flow.nodes.${id}`, 'CYCLE', `Se detectó un ciclo que incluye el nodo "${id}".`))
      return true
    }
    if (c === BLACK) return false
    color.set(id, GRAY)
    let cycle = false
    if (node.type === 'interactive_buttons') {
      for (const btn of node.buttons ?? []) {
        const t = node.transitions?.[btn.id]
        if (t && nodes[t] && dfs(t)) { cycle = true; break }
      }
    } else if (node.type === 'list_message') {
      for (const row of node.rows ?? []) {
        const t = node.transitions?.[row.id]
        if (t && nodes[t] && dfs(t)) { cycle = true; break }
      }
    } else if (node.type === 'text_message') {
      if (node.nextNodeId && nodes[node.nextNodeId] && dfs(node.nextNodeId)) cycle = true
    } else if (node.type === 'free_text') {
      if (node.nextNodeId && nodes[node.nextNodeId] && dfs(node.nextNodeId)) cycle = true
    } else if (node.type === 'text_input') {
      const transitions = node.transitions ?? {}
      for (const t of Object.values(transitions)) {
        if (t && nodes[t] && dfs(t)) { cycle = true; break }
      }
      if (!cycle) {
      const fb = node.fallback
      if (typeof fb === 'object' && fb !== null && nodes[fb.transition] && dfs(fb.transition)) cycle = true
      }
      if (!cycle) {
        const dt = node.defaultTransition
        if (dt && nodes[dt] && dfs(dt)) cycle = true
      }
    }
    color.set(id, BLACK)
    return cycle
  }

  dfs(entryId)
}

/**
 * DFS top-down para avisos de asignación (no bloqueantes):
 * - BRANCH_WITHOUT_ASSIGNMENT: una rama termina sin asignación (ni propia ni heredada).
 * - ASSIGNMENT_REDUNDANT: un nodo define asignación cuando un ancestro ya la tiene.
 *
 * Recorre por camino (sin visited global) usando clave (nodeId, hasAssignment) para
 * evitar emisión duplicada y recursion infinita en ciclos (detectCycles ya reportó).
 */
function detectAssignmentWarnings(
  nodes: Record<string, unknown>,
  entryId: string,
  issues: ValidationIssue[]
): void {
  const visited = new Set<string>()

  const selfAssigns = (node: unknown): boolean => {
    if (!isPlainObject(node)) return false
    const t = node.type
    if (t === 'text_message' || t === 'free_text') return !!node.assignment
    // text_input cuenta como auto-asignador para la propagación de hasAssignment
    // SOLO si tiene un `assignment` por defecto (cubre toda categoría).
    // Con sólo `assignmentOverrides` (sin default) NO propaga: cada rama se evalúa
    // independientemente, para no silenciar (falso negativo) ramas cuya categoría
    // no tiene override. Esto puede sobre-avisar en ramas que sí tienen override
    // (están asignadas en runtime) — dirección conservadora: sobre-avisar > falso negativo.
    if (t === 'text_input') return !!node.assignment
    return false // interactive_buttons / list_message no lleva asignación
  }

  const isTerminal = (node: unknown): boolean => {
    if (!isPlainObject(node)) return false
    const t = node.type
    if (t === 'text_message' || t === 'free_text') return !node.nextNodeId
    if (t === 'text_input') {
      // Terminal si no progresa por defecto ni por fallback en no-coincidencia.
      const hasDefault = !!node.defaultTransition
      const hasFallbackTransition =
        isPlainObject(node.fallback) && typeof (node.fallback as { transition?: unknown }).transition === 'string' && !!(node.fallback as { transition?: string }).transition
      return !hasDefault && !hasFallbackTransition
    }
    return false
  }

  const childTargets = (node: unknown): string[] => {
    if (!isPlainObject(node)) return []
    const t = node.type
    const out: string[] = []
    if (t === 'interactive_buttons') {
      const trans = node.transitions
      if (Array.isArray(node.buttons) && isPlainObject(trans)) {
        for (const btn of node.buttons as { id: string }[]) {
          const tgt = trans[btn.id]
          if (typeof tgt === 'string') out.push(tgt)
        }
      }
    } else if (t === 'list_message') {
      const trans = node.transitions
      if (Array.isArray(node.rows) && isPlainObject(trans)) {
        for (const row of node.rows as { id: string }[]) {
          const tgt = trans[row.id]
          if (typeof tgt === 'string') out.push(tgt)
        }
      }
    } else if (t === 'text_message' || t === 'free_text') {
      if (typeof node.nextNodeId === 'string') out.push(node.nextNodeId)
    } else if (t === 'text_input') {
      if (isPlainObject(node.transitions)) {
        for (const tgt of Object.values(node.transitions as Record<string, unknown>)) {
          if (typeof tgt === 'string') out.push(tgt)
        }
      }
      if (typeof node.defaultTransition === 'string') out.push(node.defaultTransition)
      const fb = node.fallback
      if (isPlainObject(fb) && typeof fb.transition === 'string') out.push(fb.transition)
    }
    return out
  }

  const dfs = (id: string, hasAssignment: boolean): void => {
    const key = `${id}:${hasAssignment}`
    if (visited.has(key)) return
    visited.add(key)

    const node = nodes[id]
    if (!isPlainObject(node)) return

    const base = `flow.nodes.${id}`
    const self = selfAssigns(node)
    if (self && hasAssignment) {
      issues.push(issue(base, 'ASSIGNMENT_REDUNDANT', 'Asignación redundante: ya hay una en un ancestro; el motor la ignorará.', 'warning'))
    }
    const childHas = hasAssignment || self

    if (isTerminal(node) && !childHas) {
      issues.push(issue(base, 'BRANCH_WITHOUT_ASSIGNMENT', 'Esta rama termina sin asignación automática.', 'warning'))
    }

    for (const tgt of childTargets(node)) {
      if (nodes[tgt] !== undefined) dfs(tgt, childHas)
    }
  }

  dfs(entryId, false)
}

/** Issues de validación no bloqueantes (severity 'warning') para un flowDefinition. */
export function flowWarnings(flow: unknown): ValidationIssue[] {
  return validateFlowDefinition(flow).filter((i) => i.severity === 'warning')
}

/** Valida el mensaje de entrada (el que el lead envía). Debe contener {{folio}}. */
export function validateEntryMessage(entryMessage: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  if (typeof entryMessage !== 'string' || entryMessage.trim() === '') {
    issues.push(issue('entryMessage', 'ENTRY_MESSAGE_EMPTY', 'El mensaje de entrada no puede estar vacío.'))
    return issues
  }
  if (!entryMessage.includes('{{folio}}')) {
    issues.push(issue('entryMessage', 'ENTRY_MESSAGE_NO_FOLIO', 'El mensaje de entrada debe contener {{folio}}.'))
  }
  return issues
}