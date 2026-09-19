import type {
  Content,
  HideRule,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import {
  addressKey,
  labelOf,
  type FixedSection,
  type NodeAddress,
} from './address'

// ─────────────────────────────────────────────────────────────────────────
// Diagnósticos PROPIOS del editor (docs/rediseno/plantillas-tarjeta-plan.md
// §1, §10, §13) — no reemplazan ni relajan `validateCardDefinition`
// (`lib/card-template-validate.ts`) ni el validador SQL, y no corren en la
// action ni en la RPC: son avisos de PANTALLA para lo que esas dos capas NO
// miran, a propósito (§13):
//   - un `kind` de `Content`/`HideRule` que el esquema no declara (una
//     versión más nueva del editor, o un borrador escrito por fuera);
//   - un id de grupo o de fila repetido (nada valida su unicidad);
//   - una celda de ítem con contenido para una columna que ya no existe (el
//     validador arma la cobertura DESDE las columnas actuales, así que no la
//     ve — `card-template-validate.ts:276-280`);
//   - un `{{token}}` en un texto que no es ni un lookup ni una variable del
//     catálogo (el validador sólo mira la LONGITUD del texto, no sus tokens).
// Los spans colgantes/la sobrecobertura NO están acá: ya son errores de
// `validateCardDefinition` (`checkRowCoverage`), que el Resumen › Validación
// ya muestra — repetirlos sería la segunda copia de la verdad que el plan
// evita en otros lados.
//
// Sólo UN diagnóstico deshabilita Publicar (§1, §10 caso 1): "sin filas". El
// resto es informativo — la `severity` es para el color del aviso en
// pantalla, no un permiso.
// ─────────────────────────────────────────────────────────────────────────

export interface EditorDiagnostic {
  /** Estable entre llamadas para la misma definición — sirve de `key` en la
   *  UI y para que un test pida "¿sigue estando este diagnóstico?". */
  id: string
  address?: NodeAddress
  severity: 'error' | 'warning'
  message: string
  blocksPublish?: boolean
}

const KNOWN_CONTENT_KINDS = new Set<Content['kind']>([
  'text',
  'value',
  'logo',
  'blank',
])
const KNOWN_HIDE_RULE_KINDS = new Set<HideRule['kind']>([
  'zero',
  'absent',
  'flagFalse',
  'flagTrue',
])

/** Mismo grafo de `{{token}}` / `{{token|formato}}` que
 *  `quote-card-template/interpolate.ts` (que no lo exporta) — sólo para
 *  DETECTAR nombres de token, no para resolverlos: la resolución sigue
 *  siendo trabajo exclusivo del renderer. */
const TOKEN_RE = /\{\{([a-zA-Z0-9_]+)(?:\|[a-zA-Z0-9]+)?\}\}/g

interface AddressedContent {
  address: NodeAddress
  content: Content
}

interface AddressedHideRules {
  address: NodeAddress
  rules: HideRule[]
}

function fixedSectionRows(
  definition: QuoteCardDefinition,
  section: FixedSection,
) {
  return section === 'totals' ? definition.totals.rows : definition[section]
}

function collectContents(definition: QuoteCardDefinition): AddressedContent[] {
  const out: AddressedContent[] = []
  const sections: FixedSection[] = ['header', 'totals', 'footer']
  for (const section of sections) {
    for (const row of fixedSectionRows(definition, section)) {
      row.cells.forEach((cell, index) => {
        out.push({
          address: { kind: 'fixed-cell', section, rowId: row.id, index },
          content: cell.content,
        })
      })
    }
  }
  definition.totals.aside.forEach((cell, index) => {
    out.push({
      address: { kind: 'totals-aside', index },
      content: cell.content,
    })
  })
  for (const group of definition.groups) {
    group.aside.forEach((cell, index) => {
      out.push({
        address: { kind: 'group-aside', groupId: group.id, index },
        content: cell.content,
      })
    })
    for (const row of group.rows) {
      for (const [columnId, cell] of Object.entries(row.cells)) {
        out.push({
          address: {
            kind: 'item-cell',
            groupId: group.id,
            rowId: row.id,
            columnId,
          },
          content: cell.content,
        })
      }
    }
  }
  return out
}

function collectHideRuleGroups(
  definition: QuoteCardDefinition,
): AddressedHideRules[] {
  const out: AddressedHideRules[] = []
  const sections: FixedSection[] = ['header', 'totals', 'footer']
  for (const section of sections) {
    for (const row of fixedSectionRows(definition, section)) {
      if (row.hideWhen && row.hideWhen.length > 0) {
        out.push({
          address: { kind: 'fixed-row', section, rowId: row.id },
          rules: row.hideWhen,
        })
      }
    }
  }
  for (const group of definition.groups) {
    for (const row of group.rows) {
      if (row.hideWhen.length > 0) {
        out.push({
          address: { kind: 'item-row', groupId: group.id, rowId: row.id },
          rules: row.hideWhen,
        })
      }
    }
  }
  return out
}

function totalRowCount(definition: QuoteCardDefinition): number {
  return (
    definition.header.length +
    definition.footer.length +
    definition.totals.rows.length +
    definition.groups.reduce((n, g) => n + g.rows.length, 0)
  )
}

/** Caso 1 de §10: ninguna regla SQL/TS exige filas, así que una plantilla
 *  puede quedar totalmente vacía y publicable — y el rasterizador falla con
 *  `scrollHeight === 0`. Es el único diagnóstico que bloquea Publicar. */
function noRowsDiagnostics(
  definition: QuoteCardDefinition,
): EditorDiagnostic[] {
  if (totalRowCount(definition) > 0) {
    return []
  }
  return [
    {
      id: 'no-rows',
      address: { kind: 'card' },
      severity: 'error',
      message: 'La tarjeta no tiene filas.',
      blocksPublish: true,
    },
  ]
}

/** Caso 1b de §10: el renderer no emite un grupo sin filas visibles — acá
 *  "sin filas" a secas (0 filas, no sólo 0 visibles), que es lo que el
 *  gutter puede saber sin la cotización de referencia. */
function emptyGroupDiagnostics(
  definition: QuoteCardDefinition,
): EditorDiagnostic[] {
  return definition.groups
    .filter((g) => g.rows.length === 0)
    .map((g) => {
      const address: NodeAddress = { kind: 'group', groupId: g.id }
      return {
        id: `empty-group:${g.id}`,
        address,
        severity: 'warning',
        message: `El grupo «${labelOf(definition, address)}» no tiene filas: no se dibuja.`,
      }
    })
}

/** Caso 2a de §10: una celda con `span` que nombra una columna que ya no
 *  existe — pasa al quitar una columna, que a propósito no arregla spans
 *  (`columns.ts:9-12`). El renderer la degrada a `colSpan: 1` y corre a las
 *  demás (`grid.ts:22-24`); `validateCardDefinition` YA lo marca como error
 *  de cobertura (`checkRowCoverage`), pero como texto sin dirección — ésta
 *  es la misma detección, con la dirección que la capa (`CanvasOverlay`) y
 *  el inspector necesitan para marcar y explicar la celda puntual. */
function danglingSpanDiagnostics(
  definition: QuoteCardDefinition,
): EditorDiagnostic[] {
  const columnIds = new Set(definition.columns.map((c) => c.id))
  const out: EditorDiagnostic[] = []

  function checkSpan(address: NodeAddress, span: [string, string] | 'all') {
    if (span === 'all') {
      return
    }
    const missing = [...new Set(span)].filter((id) => !columnIds.has(id))
    if (missing.length === 0) {
      return
    }
    const label = missing.map((id) => `«${id}»`).join(' y ')
    out.push({
      id: `dangling-span:${addressKey(address)}`,
      address,
      severity: 'error',
      message: `Apunta a ${label}, que ya no existe.`,
    })
  }

  const sections: FixedSection[] = ['header', 'totals', 'footer']
  for (const section of sections) {
    for (const row of fixedSectionRows(definition, section)) {
      row.cells.forEach((cell, index) => {
        checkSpan(
          { kind: 'fixed-cell', section, rowId: row.id, index },
          cell.span,
        )
      })
    }
  }
  definition.totals.aside.forEach((cell, index) => {
    checkSpan({ kind: 'totals-aside', index }, cell.span)
  })
  for (const group of definition.groups) {
    group.aside.forEach((cell, index) => {
      checkSpan({ kind: 'group-aside', groupId: group.id, index }, cell.span)
    })
  }
  return out
}

/** Caso 2c de §10: una fila de ítem con contenido para una columna que ya no
 *  existe. El renderer la salta (`quote-card.tsx:166`) y el validador no la
 *  ve (arma la cobertura DESDE las columnas actuales). */
function orphanItemCellDiagnostics(
  definition: QuoteCardDefinition,
): EditorDiagnostic[] {
  const columnIds = new Set(definition.columns.map((c) => c.id))
  const out: EditorDiagnostic[] = []
  for (const group of definition.groups) {
    for (const row of group.rows) {
      for (const columnId of Object.keys(row.cells)) {
        if (columnIds.has(columnId)) {
          continue
        }
        const rowAddress: NodeAddress = {
          kind: 'item-row',
          groupId: group.id,
          rowId: row.id,
        }
        out.push({
          id: `orphan-item-cell:${group.id}/${row.id}/${columnId}`,
          address: {
            kind: 'item-cell',
            groupId: group.id,
            rowId: row.id,
            columnId,
          },
          severity: 'warning',
          message: `La fila «${labelOf(definition, rowAddress)}» guarda contenido para la columna «${columnId}», que no existe: no se dibuja.`,
        })
      }
    }
  }
  return out
}

/** Caso 3 de §10: ningún `kind` anidado (`Content`/`HideRule`) se valida hoy
 *  (§13) — ni el TS ni la RPC. El editor lo trata como nodo desconocido: se
 *  conserva, se puede seleccionar, no se edita. */
function unknownKindDiagnostics(
  definition: QuoteCardDefinition,
): EditorDiagnostic[] {
  const out: EditorDiagnostic[] = []
  for (const { address, content } of collectContents(definition)) {
    if (!KNOWN_CONTENT_KINDS.has(content.kind)) {
      out.push({
        id: `unknown-content:${addressKey(address)}`,
        address,
        severity: 'warning',
        message: `Este elemento lo escribió una versión más nueva del editor (contenido «${content.kind}»): se conserva, no se edita.`,
      })
    }
  }
  for (const { address, rules } of collectHideRuleGroups(definition)) {
    rules.forEach((rule, i) => {
      if (!KNOWN_HIDE_RULE_KINDS.has(rule.kind)) {
        out.push({
          id: `unknown-hide-rule:${addressKey(address)}:${i}`,
          address,
          severity: 'warning',
          message: `Esta fila tiene una regla de ocultar que este editor no reconoce («${rule.kind}»): se conserva, no se edita.`,
        })
      }
    })
  }
  return out
}

/** §13: "Ninguna capa valida... la unicidad de ids de grupo y fila." Los ids
 *  de fila sólo tienen que ser únicos dentro de su sección/grupo (§4.b). */
function duplicateIdDiagnostics(
  definition: QuoteCardDefinition,
): EditorDiagnostic[] {
  const out: EditorDiagnostic[] = []

  const duplicatesOf = (ids: string[]): Map<string, number> => {
    const counts = new Map<string, number>()
    for (const id of ids) {
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    for (const [id, count] of counts) {
      if (count <= 1) {
        counts.delete(id)
      }
    }
    return counts
  }

  for (const [id, count] of duplicatesOf(definition.groups.map((g) => g.id))) {
    out.push({
      id: `duplicate-group-id:${id}`,
      severity: 'error',
      message: `Hay ${count} grupos con el id «${id}».`,
    })
  }

  const sections: FixedSection[] = ['header', 'totals', 'footer']
  for (const section of sections) {
    const rows = fixedSectionRows(definition, section)
    for (const [id, count] of duplicatesOf(rows.map((r) => r.id))) {
      out.push({
        id: `duplicate-row-id:${section}/${id}`,
        address: { kind: 'fixed-row', section, rowId: id },
        severity: 'error',
        message: `Hay ${count} filas con el id «${id}» en ${labelOf(definition, { kind: 'section', section })}.`,
      })
    }
  }

  for (const group of definition.groups) {
    for (const [id, count] of duplicatesOf(group.rows.map((r) => r.id))) {
      out.push({
        id: `duplicate-item-row-id:${group.id}/${id}`,
        address: { kind: 'item-row', groupId: group.id, rowId: id },
        severity: 'error',
        message: `Hay ${count} filas con el id «${id}» en el grupo «${labelOf(definition, { kind: 'group', groupId: group.id })}».`,
      })
    }
  }

  return out
}

/** §13: "El validador no mira los `{{tokens}}` del texto." Un token que no
 *  matchea ningún lookup ni ninguna variable permitida interpola vacío en
 *  vivo (`interpolate.ts:51-53`) — nunca rompe el renderer, pero probablemente
 *  no es lo que el admin quiso escribir. */
function unknownTextTokenDiagnostics(
  definition: QuoteCardDefinition,
  allowedVariables: readonly string[],
): EditorDiagnostic[] {
  const allowed = new Set(allowedVariables)
  const lookups = new Set(Object.keys(definition.lookups))
  const out: EditorDiagnostic[] = []
  for (const { address, content } of collectContents(definition)) {
    if (content.kind !== 'text') {
      continue
    }
    for (const match of content.text.matchAll(TOKEN_RE)) {
      const token = match[1]!
      if (lookups.has(token) || allowed.has(token)) {
        continue
      }
      out.push({
        id: `unknown-token:${addressKey(address)}:${token}`,
        address,
        severity: 'warning',
        message: `«{{${token}}}» no es un lookup ni una variable del catálogo: se interpola vacío.`,
      })
    }
  }
  return out
}

export function diagnoseCardDefinition(
  definition: QuoteCardDefinition,
  allowedVariables: readonly string[],
): EditorDiagnostic[] {
  return [
    ...noRowsDiagnostics(definition),
    ...emptyGroupDiagnostics(definition),
    ...danglingSpanDiagnostics(definition),
    ...orphanItemCellDiagnostics(definition),
    ...unknownKindDiagnostics(definition),
    ...duplicateIdDiagnostics(definition),
    ...unknownTextTokenDiagnostics(definition, allowedVariables),
  ]
}
