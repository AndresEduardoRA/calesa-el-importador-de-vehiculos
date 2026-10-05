import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getBoardPhaseStates, getChainStates } from './board-states'
import type {
  DeclarationFilterOption,
  ShipmentFilterOption,
} from '../lib/logistics-filters'
import type { VehicleState } from '@/types/database'

export interface LogisticsFilterOptions {
  phases: VehicleState[]
  /** Los embarques (por referencia) con algún vehículo en la cadena. */
  shipments: ShipmentFilterOption[]
  /** Las declaraciones activas (no terminadas). */
  declarations: DeclarationFilterOption[]
}

/** Techo de opciones de cada selector. El de embarques es el de la propia RPC
 *  (`vehicle_shipment_groups` devuelve a lo sumo 100 grupos); el de
 *  declaraciones se alinea con él. Es una página, no el universo: los más
 *  próximos a llegar / a vencer van primero, y un selector de más de cien
 *  radios dejaría de servir de todos modos. */
const OPTIONS_LIMIT = 100

/**
 * Catálogos para el panel de filtros de `/logistica`
 * (`buildLogisticsFilterGroups`).
 *
 *  · `phases` reusa `getBoardPhaseStates()` — el mismo catálogo que define las
 *    columnas del tablero, para que el filtro "Fase" nunca ofrezca una fase que
 *    el tablero no pueda mostrar.
 *  · `shipments` sale de `vehicle_shipment_groups` (la RPC de la hoja de
 *    embarques, `SECURITY INVOKER`: manda la RLS) pedida con las fases de la
 *    cadena, así que sólo ofrece embarques que dejarían filas en La cadena, con
 *    la misma clave de grupo que `?embarque=`. Una sola página de
 *    `OPTIONS_LIMIT`, ordenada por llegada más próxima.
 *  · `declarations` sale de `customs_declaration_list` (también `INVOKER`) sin
 *    las terminadas, acotada al mismo techo y con el mismo orden que la hoja de
 *    declaraciones.
 *
 * Si una RPC falla, su lista queda vacía y el panel omite ese control: es un
 * filtro, no un dato — no tumba la pantalla.
 */
export async function getLogisticsFilterOptions(): Promise<LogisticsFilterOptions> {
  const supabase = await createClient()
  const [phases, chainStates] = await Promise.all([
    getBoardPhaseStates(),
    getChainStates(),
  ])

  const [{ data: groups }, { data: declarations }] = await Promise.all([
    supabase.rpc('vehicle_shipment_groups', {
      p_state_ids: chainStates.map((s) => s.id),
      // Sin búsqueda, `%` (todo): la RPC también acepta NULL, pero los tipos no.
      p_pattern: '%',
      p_limit: OPTIONS_LIMIT,
      p_offset: 0,
    }),
    supabase.rpc('customs_declaration_list', {
      p_include_finished: false,
      p_limit: OPTIONS_LIMIT,
    }),
  ])

  return {
    phases,
    shipments: (groups ?? []).map((g) => ({ reference: g.reference.trim() })),
    declarations: (declarations ?? []).map((d) => ({
      id: d.id,
      duiNumber: d.dui_number,
    })),
  }
}
