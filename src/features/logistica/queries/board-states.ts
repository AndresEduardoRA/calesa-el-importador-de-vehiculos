import 'server-only'
import { cache } from 'react'

import { createClient } from '@/lib/supabase/server'
import type { VehicleState } from '@/types/database'
import { isBoardPhaseState } from '../lib/board-phases'

/**
 * Los estados de la cadena logística (ver `isBoardPhaseState`), ordenados
 * por `sort_order`. Compartido por el tablero de operaciones y el selector
 * de fase destino del cambio de estado en lote de embarques.
 *
 * El filtro se aplica en JS, no en SQL, para que `isBoardPhaseState` siga
 * siendo el único lugar donde vive la definición de "columna del tablero" —
 * `vehicle_states` tiene 24 filas, traerlas todas no cuesta nada.
 */
export async function getBoardPhaseStates(): Promise<VehicleState[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicle_states')
    .select('*')
    .order('sort_order')
    .returns<VehicleState[]>()
  return (data ?? []).filter(isBoardPhaseState)
}

/**
 * Los estados que La cadena agrupa: las fases de tablero **más las jubiladas**
 * (`is_logistics_phase ∧ ¬is_final`, sin exigir `is_active`).
 *
 * Los tres jubilados —005 En tránsito, 006 En aduana, 007 Liberado de aduana—
 * siguen siendo estado actual válido de vehículos históricos y están marcados
 * `is_logistics_phase = true` a propósito. §E.1 del rediseño manda mostrarlos
 * en un grupo «Fuera de la cadena» y no esconderlos: sin él, un vehículo
 * jubilado no aparece en ninguna parte de la pantalla que promete mostrar
 * todos los vehículos en importación, y el total del encabezado deja de
 * cerrar. No se amplía a los estados de venta («Reservado», «Entregado»):
 * esos nunca estuvieron en el universo de esta lista.
 *
 * Mismo criterio de traer las 24 filas y filtrar en JS que
 * `getBoardPhaseStates`, por el mismo motivo.
 *
 * `cache()`: La cadena la pide desde varias queries del mismo render
 * (página, opciones del filtro, lista). El arreglo es compartido: quien lo
 * recibe no lo muta.
 */
export const getChainStates = cache(async (): Promise<VehicleState[]> => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicle_states')
    .select('*')
    .order('sort_order')
    .returns<VehicleState[]>()
  return (data ?? []).filter((s) => s.is_logistics_phase && !s.is_final)
})
