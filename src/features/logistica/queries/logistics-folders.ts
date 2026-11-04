import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import {
  AFORO_NONE,
  EMBARQUE_NONE,
  resolveBoardStates,
  shipmentRefPattern,
  type LogisticsFilters,
} from '../lib/logistics-filters'
import { getBoardPhaseStates } from './board-states'
import {
  getLogisticsVehiclesRelation,
  type LogisticsVehiclesRelation,
} from '../lib/vehicle-scope'

const MS_PER_DAY = 1000 * 60 * 60 * 24

export interface PhaseFolder {
  stateId: string
  name: string
  color: string
  icon: string | null
  count: number
}

/**
 * Carpetas de nivel 1 (raíz de `/logistica`): una por fase logística, con el
 * conteo real bajo el filtro activo. Un `count: 'exact'` + `limit(0)` por
 * fase (~10 en paralelo, ninguna trae filas) — mismo criterio que el tablero
 * usaba para `totalByState`, pero sin traer ninguna tarjeta.
 *
 * Respeta `filters.fases` igual que el tablero y la lista: si el usuario ya
 * acotó el panel de filtros a ciertas fases, solo esas aparecen como carpeta.
 */
export async function getLogisticsPhaseFolders(
  filters: LogisticsFilters,
  q: string | undefined,
): Promise<PhaseFolder[]> {
  const supabase = await createClient()
  await requireProfile()
  const relation = await getLogisticsVehiclesRelation()
  const allBoardStates = await getBoardPhaseStates()
  const states = resolveBoardStates(allBoardStates, filters.fases)

  const counts = await Promise.all(
    states.map((state) =>
      countLogisticsVehicles(supabase, {
        relation,
        stateId: state.id,
        filters,
        q,
      }),
    ),
  )

  return states.map((state, i) => ({
    stateId: state.id,
    name: state.name,
    color: state.color,
    icon: state.icon,
    count: counts[i] ?? 0,
  }))
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * `count: 'exact'` + `limit(0)` sobre `logistics_vehicles` para UNA fase con el
 * filtro activo. Es el mismo conteo que hace `getLogisticsVehiclesList` por
 * fase, extraído acá porque `getLogisticsPhaseFolders` lo necesita sin traer
 * ninguna fila.
 *
 * G11 le sacó los parámetros `groupColumn`/`groupValue`: existían para el
 * segundo nivel del explorador (`?por=embarque|dui`), que se retiró junto con
 * el tablero — ese agrupado dejó de ser un nivel de navegación y es hoy la
 * columna «Pertenece a» de La cadena (§A.4).
 */
async function countLogisticsVehicles(
  supabase: SupabaseServerClient,
  {
    relation,
    stateId,
    filters,
    q,
  }: {
    /** Misma relación que usan el tablero y la lista, para que los conteos de
     *  las carpetas no cuenten vehículos que las filas de adentro no muestran
     *  (`logisticsRelationFor`, por la clave `logistics.read.all`). Desde que
     *  la sección se abre por clave (H11) un rol adicional sin esa clave entra
     *  recortado, y el número y la lista coinciden. */
    relation: LogisticsVehiclesRelation
    stateId: string
    filters: LogisticsFilters
    q: string | undefined
  },
): Promise<number> {
  let query = supabase
    .from(relation)
    .select('id', { count: 'exact' })
    .limit(0)
    .is('deleted_at', null)
    .eq('current_state_id', stateId)

  if (q) {
    const pattern = quoteFilterValue(
      `%${escapeLikePattern(normalizeSearch(q))}%`,
    )
    query = query.or(
      `name.ilike.${pattern},lot.ilike.${pattern},vin.ilike.${pattern}`,
    )
  }
  if (filters.minDays != null) {
    const cutoff = new Date(
      Date.now() - filters.minDays * MS_PER_DAY,
    ).toISOString()
    query = query.lte('state_entered_at', cutoff)
  }
  if (filters.shipmentRef === EMBARQUE_NONE) {
    query = query.is('shipment_reference', null)
  } else if (filters.shipmentRef) {
    query = query.ilike(
      'shipment_reference',
      shipmentRefPattern(filters.shipmentRef),
    )
  }
  if (filters.declarationId) {
    query = query.eq('active_declaration_id', filters.declarationId)
  }
  if (filters.aforo.length > 0) {
    const colors = filters.aforo.filter((a) => a !== AFORO_NONE)
    const wantsNone = filters.aforo.includes(AFORO_NONE)
    if (colors.length > 0 && wantsNone) {
      query = query.or(
        `active_declaration_aforo.in.(${colors.join(',')}),active_declaration_aforo.is.null`,
      )
    } else if (colors.length > 0) {
      query = query.in('active_declaration_aforo', colors)
    } else {
      query = query.is('active_declaration_aforo', null)
    }
  }
  if (filters.pendingDocsOnly === true) {
    query = query.gt('pending_docs_count', 0)
  } else if (filters.pendingDocsOnly === false) {
    query = query.eq('pending_docs_count', 0)
  }
  const { count } = await query
  return count ?? 0
}
