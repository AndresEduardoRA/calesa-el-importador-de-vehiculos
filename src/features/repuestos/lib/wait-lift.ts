/**
 * «Destrabar una espera» (H10, docs/auditoria-coherencia.md): una espera (`kind = 'wait'`) frena a un
 * vehículo USA o a una unidad China mientras sus repuestos no llegaron a una fase de Repuestos, y deja de
 * aplicar cuando el proyecto del repuesto se cierra o cuando sus repuestos pasan a stock. Eso es diseño y
 * no cambia; lo que esta pantalla hace es DECIRLO y pedir confirmar antes de actuar, con lo que calcula la
 * base (`part_wait_lift_preview`).
 *
 * Puro, sin I/O ni React: convierte las filas de esa RPC en líneas y las líneas en la frase de la
 * confirmación. La base no exige la confirmación; es de la pantalla.
 */

export type WaitLiftKind = 'vehicle' | 'china_unit'

/** Una espera que la acción dejaría sin frenar: la entidad, su fase y los números de ANTES de actuar. */
export interface WaitLiftLine {
  entityKind: WaitLiftKind
  entityId: string
  /** El rótulo que la base arma de la entidad: «Hilux · 12345» (USA) o «Modelo (Cliente)» (China). */
  entityLabel: string
  /** La fase que lleva la espera, a la que la entidad quiere entrar. */
  stateName: string
  /** La fase de Repuestos que la espera pide. */
  waitStateName: string
  total: number
  arrived: number
  pending: number
  /** El motivo, redactado por la base («Repuestos en «Instalado» (llegaron 0 de 2)»). */
  label: string
}

/** La fila de `part_wait_lift_preview` tal como la devuelve PostgREST. */
export interface WaitLiftRow {
  entity_kind: string
  entity_id: string
  entity_label: string
  state_name: string
  wait_state_name: string
  total: number
  arrived: number
  pending: number
  label: string
}

/**
 * Filas de la RPC → líneas. La base sólo emite `'vehicle'` y `'china_unit'`; cualquier otro valor se
 * lee como vehículo antes que perder el aviso (la línea se muestra igual, con su rótulo).
 */
export function toWaitLiftLines(rows: readonly WaitLiftRow[]): WaitLiftLine[] {
  return rows.map((r) => ({
    entityKind: r.entity_kind === 'china_unit' ? 'china_unit' : 'vehicle',
    entityId: r.entity_id,
    entityLabel: r.entity_label,
    stateName: r.state_name,
    waitStateName: r.wait_state_name,
    total: Number(r.total),
    arrived: Number(r.arrived),
    pending: Number(r.pending),
    label: r.label,
  }))
}

/**
 * La frase de la confirmación, una por entidad:
 * «Destraba al vehículo X, que espera «Instalado» para pasar a «Embarcado»: llegaron 0 de 2.» (en China,
 * «Destraba a la unidad X, …»). El e2e busca estas palabras: no cambiarlas sin cambiarlo.
 */
export function waitLiftSentence(line: WaitLiftLine): string {
  const who =
    line.entityKind === 'china_unit'
      ? `a la unidad ${line.entityLabel}`
      : `al vehículo ${line.entityLabel}`
  return `Destraba ${who}, que espera «${line.waitStateName}» para pasar a «${line.stateName}»: llegaron ${line.arrived} de ${line.total}.`
}

/** Lo que se le agrega al mensaje de «Cerrar proyecto» cuando hay a quién destrabar. */
export const CLOSE_LIFT_NOTE =
  'Esto destraba a los que están en la lista: sus esperas dejan de frenar, y el vehículo o la unidad queda registrado en la bitácora.'

/** El mensaje de «Pasar a stock» cuando ese repuesto era el que faltaba. */
export const STOCK_LIFT_MESSAGE =
  'Este repuesto es el que faltaba: pasarlo a stock destraba a los que están en la lista. Sus esperas dejan de frenar, y el vehículo o la unidad queda registrado en la bitácora.'
