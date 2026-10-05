import { fmtDate } from '@/lib/dates'

/**
 * El panel de esperas de la ficha de una entidad (H10, docs/auditoria-coherencia.md): un vehículo USA o
 * una unidad China que pasa por una fase que **espera** a sus repuestos (`kind = 'wait'`) y, sobre todo,
 * por qué una espera NO frena: el proyecto de repuestos se cerró, sus repuestos pasaron a stock, o la
 * entidad ya estaba en la fase cuando se agregó el repuesto. Es diseño (docs/flujos-por-origen.md §3.3 y
 * §3.4) y no cambia: lo que faltaba era que alguna pantalla lo dijera.
 *
 * **No evalúa nada.** Cada fila la arma la base (`vehicle_wait_status`, `china_unit_wait_status`) con los
 * mismos hechos que las RPC de cambio de fase —`_vehicle_parts_wait_facts` y su gemela de China—, y trae
 * el motivo redactado (`label`: «Repuestos en «Instalado» (llegaron 0 de 2)»), los números y, cuando una
 * espera no aplica, por qué, cuándo y quién. Este módulo sólo **clasifica** cada fila en una de cinco
 * clases y la pone en una frase, en el mismo lenguaje de «Para pasar a…».
 *
 * Puro: sin I/O ni React. Lo comparten las dos páginas del vehículo USA y la ficha de la unidad China.
 */

/**
 * Una fila de `vehicle_wait_status()` / `china_unit_wait_status()`, con los nombres de la base (el tipo
 * generado no se importa: lo trae quien lee, y los nulos de una columna `RETURNS TABLE` se declaran acá).
 * Las filas del vehículo traen además `vehicle_id` y las de la unidad `unit_id`: no se usan.
 */
export interface EntityWaitRow {
  /** El requisito (`*_state_requirements.id`): identifica la espera. */
  requirement_id: string
  /** La fase que lleva la espera: a la que la entidad quiere entrar. */
  state_id: string
  state_name: string
  /** La fase de Repuestos esperada. */
  wait_state_id: string
  wait_state_name: string
  /** `false`: la espera sólo avisa y no frena. */
  is_blocking: boolean
  /** La entidad frente a la fase que lleva la espera: `arrived` | `passed` | `pending`. */
  reached: string
  /** La espera se evalúa hoy (proyecto abierto con repuestos en curso). */
  applies: boolean
  /** `null` si aplica; si no `no_project` | `closed` | `all_stock` | `no_parts`. */
  reason: string | null
  total: number
  arrived: number
  ended: number
  pending: number
  /** El motivo redactado por la base; `null` cuando la espera no aplica. */
  label: string | null
  closed_at: string | null
  closed_by_name: string | null
  stock_count: number
  event_at: string | null
  event_by_name: string | null
}

/**
 * Las cinco clases de entrada, de la más urgente a la menos:
 * - `blocks`: aplica, es bloqueante y faltan repuestos — la entidad no entra a la fase todavía.
 * - `late-pending`: la entidad ya pisó o pasó la fase y hoy faltan repuestos (D7: se cumplió y después se
 *   agregó uno que no llegó). No frena nada: la espera se evalúa sólo al entrar.
 * - `warns`: aplica pero la espera sólo avisa.
 * - `not-applicable`: no aplica, con su motivo.
 * - `met`: aplica, es bloqueante y no falta ninguno.
 */
export type WaitEntryKind =
  'blocks' | 'late-pending' | 'warns' | 'not-applicable' | 'met'

/** Lo que dice el panel por espera. */
export interface WaitEntry {
  /** El id del requisito: una entrada por espera. */
  id: string
  kind: WaitEntryKind
  title: string
  detail: string
}

/** El orden del panel: lo que frena primero, lo ya cumplido al final. */
const KIND_ORDER: Record<WaitEntryKind, number> = {
  blocks: 0,
  'late-pending': 1,
  warns: 2,
  'not-applicable': 3,
  met: 4,
}

/** Cuándo y quién, en una frase corta: « el 05 oct 2026 por Ana» (vacía si no hay nada que decir). */
function onDate(at: string | null, by: string | null): string {
  const parts: string[] = []
  if (at) {
    parts.push(` el ${fmtDate(at)}`)
  }
  if (by) {
    parts.push(` por ${by}`)
  }
  return parts.join('')
}

/** Por qué una espera no aplica: el motivo de la base, dicho con quién y cuándo si se sabe. */
function notApplicableDetail(row: EntityWaitRow): string {
  switch (row.reason) {
    case 'closed':
      return `No aplica: el proyecto de repuestos se cerró${onDate(row.closed_at, row.closed_by_name)}.`
    case 'all_stock': {
      const last = onDate(row.event_at, row.event_by_name)
      return `No aplica: sus repuestos pasaron a stock${last ? ` (el último${last})` : ''}; ya no espera a nadie.`
    }
    case 'no_project':
      return 'No aplica: no tiene proyecto de repuestos.'
    case 'no_parts':
      return 'No aplica: su proyecto de repuestos todavía no tiene repuestos en curso.'
    default:
      return 'No aplica.'
  }
}

/** Una fila → su entrada. La clase depende de `reached` primero y del veredicto de la base después. */
function entryOf(row: EntityWaitRow): WaitEntry {
  const counts = `${row.arrived} de ${row.total}`
  const base = { id: row.requirement_id }

  if (row.reached === 'arrived' || row.reached === 'passed') {
    return {
      ...base,
      kind: 'late-pending',
      title: `«${row.state_name}» espera repuestos en «${row.wait_state_name}»`,
      detail: `Hoy faltan ${row.pending} de ${row.total} (llegaron ${row.arrived}): se agregó o volvió un repuesto que todavía no llegó. No lo frena: la espera se evalúa al entrar a la fase, y esta entidad ya está o pasó por ahí.`,
    }
  }

  const title = `Para entrar a «${row.state_name}»`
  if (!row.applies) {
    return {
      ...base,
      kind: 'not-applicable',
      title,
      detail: notApplicableDetail(row),
    }
  }
  if (!row.is_blocking) {
    return {
      ...base,
      kind: 'warns',
      title,
      detail: `Sólo avisa, no frena: llegaron ${counts}.`,
    }
  }
  if (row.pending > 0) {
    return {
      ...base,
      kind: 'blocks',
      title,
      detail: `Frena: ${row.label ?? `Repuestos en «${row.wait_state_name}» (llegaron ${counts})`}.`,
    }
  }
  return {
    ...base,
    kind: 'met',
    title,
    detail: `Se cumple: llegaron ${counts}.`,
  }
}

/**
 * Las filas de la base → TODAS sus entradas, ordenadas: lo que frena, lo que ya no frena pero hoy tiene
 * repuestos pendientes, lo que sólo avisa, lo que no aplica y lo cumplido; dentro de cada clase, el orden
 * en que la base las trajo (por fase y por nombre de la fase esperada). Sin filas, sin entradas. El panel
 * no muestra todas: ver `buildWaitEntries`.
 */
export function classifyWaits(rows: readonly EntityWaitRow[]): WaitEntry[] {
  return rows
    .map((row, index) => ({ row, entry: entryOf(row), index }))
    .sort(
      (a, b) =>
        KIND_ORDER[a.entry.kind] - KIND_ORDER[b.entry.kind] ||
        a.index - b.index,
    )
    .map(({ entry }) => entry)
}

/**
 * ¿Esta fila le dice algo a quien mira la ficha que la pantalla no diga ya? El panel es para **lo que
 * cambia el cuadro**, no un inventario de toda espera configurada (la ficha de un vehículo con esperas por
 * todas partes se llenaría de «se cumple» y de «sin proyecto», y dejaría de verse igual que sin ellas):
 *
 * - lo que **frena** (`blocks`) y lo que ya está adentro con un repuesto pendiente (`late-pending`, D7);
 * - lo que **no aplica por un atajo del otro flujo**: una espera BLOQUEANTE a la que el proyecto cerrado
 *   (`closed`) o los repuestos a stock (`all_stock`) le sacaron el freno — H10. «Sin proyecto» y «sin
 *   repuestos» son la entidad que nunca tuvo qué esperar: no hay nada que explicar;
 * - nada de lo ya cumplido (`met`) ni de lo que sólo avisa (`warns`): no frenan ni frenaron.
 */
function isNews(row: EntityWaitRow, entry: WaitEntry): boolean {
  switch (entry.kind) {
    case 'blocks':
    case 'late-pending':
      return true
    case 'not-applicable':
      return (
        row.is_blocking &&
        (row.reason === 'closed' || row.reason === 'all_stock')
      )
    default:
      return false
  }
}

/** Las entradas del panel: las de `classifyWaits` que `isNews`, en el mismo orden. */
export function buildWaitEntries(rows: readonly EntityWaitRow[]): WaitEntry[] {
  const keep = new Set(
    rows
      .filter((row) => isNews(row, entryOf(row)))
      .map((r) => r.requirement_id),
  )
  return classifyWaits(rows.filter((row) => keep.has(row.requirement_id)))
}
