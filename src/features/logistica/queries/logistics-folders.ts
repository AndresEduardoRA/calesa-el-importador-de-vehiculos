import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern, quoteFilterValue } from '@/lib/search-pattern'
import {
  AFORO_NONE,
  resolveBoardStates,
  type LogisticsFilters,
} from '../lib/logistics-filters'
import { getBoardPhaseStates } from './board-states'
import {
  logisticsRelationFor,
  type LogisticsVehiclesRelation,
} from '../lib/vehicle-scope'
import type { VehicleState } from '@/types/database'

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
 * conteo real bajo el filtro activo. Un `count: 'exact', head: true` por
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
  const profile = await requireProfile()
  const relation = logisticsRelationFor(profile.role)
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

export interface GroupFolder {
  /** `null` = el bucket "Sin embarque"/"Sin declaración". */
  id: string | null
  label: string
  count: number
}

/**
 * Carpetas de nivel 2 (`/logistica/fase/{stateId}?por=embarque|dui`): una por
 * embarque o declaración con al menos un vehículo en esta fase bajo el
 * filtro activo, más el bucket "Sin embarque"/"Sin declaración". Mismo
 * patrón de conteo que `getLogisticsPhaseFolders` — un `count: 'exact',
 * head: true` por candidato.
 *
 * Los candidatos salen de `shipments`/`customs_declarations` (cardinalidad
 * "media, crece" según el catálogo real — no de contar vehículos, que es
 * justo lo que este conteo evita traer). No se filtran por fase de
 * antemano: los que no tengan ningún vehículo acá quedan en 0 y no se
 * muestran.
 */
export async function getLogisticsGroupFolders({
  stateId,
  groupBy,
  filters,
  q,
}: {
  stateId: string
  groupBy: 'embarque' | 'dui'
  filters: LogisticsFilters
  q: string | undefined
}): Promise<GroupFolder[]> {
  const supabase = await createClient()
  const profile = await requireProfile()
  const relation = logisticsRelationFor(profile.role)

  const candidates: { id: string; label: string }[] =
    groupBy === 'embarque'
      ? (
          (
            await supabase
              .from('shipments')
              .select('id, reference')
              .order('reference', { ascending: true, nullsFirst: false })
          ).data ?? []
        ).map((s) => ({ id: s.id, label: s.reference ?? 'Sin referencia' }))
      : (
          (
            await supabase
              .from('customs_declarations')
              .select('id, dui_number')
              .order('dui_number', { ascending: true, nullsFirst: false })
          ).data ?? []
        ).map((d) => ({ id: d.id, label: d.dui_number ?? 'Sin número de DUI' }))

  const column: 'active_shipment_id' | 'active_declaration_id' =
    groupBy === 'embarque' ? 'active_shipment_id' : 'active_declaration_id'

  const [candidateCounts, noneCount] = await Promise.all([
    Promise.all(
      candidates.map((c) =>
        countLogisticsVehicles(supabase, {
          relation,
          stateId,
          filters,
          q,
          groupColumn: column,
          groupValue: c.id,
        }),
      ),
    ),
    countLogisticsVehicles(supabase, {
      relation,
      stateId,
      filters,
      q,
      groupColumn: column,
      groupValue: null,
    }),
  ])

  const folders: GroupFolder[] = candidates
    .map((c, i) => ({
      id: c.id,
      label: c.label,
      count: candidateCounts[i] ?? 0,
    }))
    .filter((f) => f.count > 0)

  if (noneCount > 0) {
    folders.push({
      id: null,
      label: groupBy === 'embarque' ? 'Sin embarque' : 'Sin declaración',
      count: noneCount,
    })
  }

  return folders
}

/** Metadata de la fase para la cabecera/breadcrumb de los niveles 2 y 3. */
export async function getPhaseFolderMeta(
  stateId: string,
): Promise<VehicleState | null> {
  const states = await getBoardPhaseStates()
  return states.find((s) => s.id === stateId) ?? null
}

/** Metadata del embarque para la cabecera/breadcrumb de una hoja de nivel 3. */
export async function getShipmentFolderMeta(
  shipmentId: string,
): Promise<{ id: string; reference: string | null } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('shipments')
    .select('id, reference')
    .eq('id', shipmentId)
    .maybeSingle()
  return data
}

/** Metadata de la declaración para la cabecera/breadcrumb de una hoja de
 *  nivel 3. */
export async function getDeclarationFolderMeta(
  declarationId: string,
): Promise<{ id: string; duiNumber: string | null } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('customs_declarations')
    .select('id, dui_number')
    .eq('id', declarationId)
    .maybeSingle()
  return data ? { id: data.id, duiNumber: data.dui_number } : null
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * `count: 'exact', head: true` sobre `logistics_vehicles` para UNA fase con
 * el filtro activo (más `groupColumn`/`groupValue`, si se pasan — el
 * candidato de embarque/declaración que agrega `getLogisticsGroupFolders`,
 * o `null` para su bucket "Sin…"). Es el mismo conteo que ya hacían
 * `getOperationsBoardData`/`getLogisticsVehiclesList` por fase, extraído acá
 * porque `getLogisticsPhaseFolders` y `getLogisticsGroupFolders` lo
 * necesitan sin traer ninguna fila. `groupColumn`/`groupValue` van como
 * datos (no como función que transforma el builder) para no necesitar tipar
 * el builder intermedio de Supabase.
 */
async function countLogisticsVehicles(
  supabase: SupabaseServerClient,
  {
    relation,
    stateId,
    filters,
    q,
    groupColumn,
    groupValue,
  }: {
    /** Misma relación que usan el tablero y la lista, para que los conteos de
     *  las carpetas no cuenten vehículos que las filas de adentro no muestran
     *  (`logisticsRelationFor`). Hoy no hay diferencia visible porque el layout
     *  de `(logistica)` no deja entrar a ningún asesor; cuando ese gate se
     *  relaje, el número y la lista ya coinciden. */
    relation: LogisticsVehiclesRelation
    stateId: string
    filters: LogisticsFilters
    q: string | undefined
    groupColumn?: 'active_shipment_id' | 'active_declaration_id'
    groupValue?: string | null
  },
): Promise<number> {
  let query = supabase
    .from(relation)
    .select('id', { count: 'exact', head: true })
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
  if (filters.shipmentId) {
    query = query.eq('active_shipment_id', filters.shipmentId)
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
  if (groupColumn) {
    query =
      groupValue != null
        ? query.eq(groupColumn, groupValue)
        : query.is(groupColumn, null)
  }

  const { count } = await query
  return count ?? 0
}
