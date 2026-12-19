/**
 * La fila `flow_wait_lifted` de la bitácora (H10 de `docs/DECISIONES.md` › «Flujos por origen»): una espera «a otro
 * flujo» dejó de frenar sin que llegara lo esperado. La escribe la base (migración 20261005180000) en la
 * misma transacción que la acción:
 *
 *  · `project_closed`   se cerró el proyecto de repuestos de la entidad;
 *  · `parts_to_stock`   el repuesto que faltaba pasó a stock;
 *  · `vehicle_trashed`  el vehículo se mandó a la papelera y sus repuestos dejaron de esperarlo.
 *
 * `new_data.waits` lista, por espera, la fase que la lleva y la esperada, con los números de ANTES de actuar.
 * Esto sólo lo pasa a español para el detalle del registro; no calcula nada. Puro: sin I/O ni React.
 */

const CAUSE_LABEL: Record<string, string> = {
  project_closed: 'Se cerró el proyecto de repuestos',
  parts_to_stock: 'Un repuesto que faltaba pasó a stock',
  vehicle_trashed: 'El vehículo se mandó a la papelera',
}

/** La causa en español; una causa que no conoce se muestra cruda. */
export function liftCauseLabel(cause: unknown): string {
  return typeof cause === 'string' ? (CAUSE_LABEL[cause] ?? cause) : '—'
}

interface LiftedWait {
  state?: unknown
  waits_for?: unknown
  total?: unknown
  arrived?: unknown
  pending?: unknown
  items?: unknown
}

function text(v: unknown): string {
  return typeof v === 'string' && v !== '' ? v : '—'
}

/**
 * Una línea por espera levantada. Con `total` es una espera de una entidad a sus repuestos («Para entrar a
 * «Chapería finalizada» esperaba repuestos en «Instalado»: llegaron 0 de 2»); con `items`, la de los repuestos
 * al vehículo que se mandó a la papelera («2 repuestos de «En taller» esperaban al vehículo en «En chapería»»).
 * `null` si no es una lista de esperas.
 */
export function describeLiftedWaits(waits: unknown): string[] | null {
  if (!Array.isArray(waits)) {
    return null
  }
  return waits.map((w: LiftedWait) => {
    const state = text(w.state)
    const waitsFor = text(w.waits_for)
    if (typeof w.items === 'number') {
      return `${w.items} ${w.items === 1 ? 'repuesto' : 'repuestos'} de «${state}» ${w.items === 1 ? 'esperaba' : 'esperaban'} al vehículo en «${waitsFor}»`
    }
    const total = typeof w.total === 'number' ? w.total : null
    const arrived = typeof w.arrived === 'number' ? w.arrived : null
    const numbers =
      total != null && arrived != null
        ? `: llegaron ${arrived} de ${total}`
        : ''
    return `Para entrar a «${state}» esperaba repuestos en «${waitsFor}»${numbers}`
  })
}
