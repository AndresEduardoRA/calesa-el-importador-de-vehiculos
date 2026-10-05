import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getLogisticsContactNames } from './catalogs'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern } from '@/lib/search-pattern'
import { boliviaToday } from '@/lib/dates'
import type {
  AforoChannel,
  CustomsDeclarationDetail,
  CustomsDeclarationsPage,
  CustomsListGroup,
  EntityVehicleRow,
} from '../types'
import {
  customsRowAction,
  type CustomsActionKind,
  type DeclarationTaxStatus,
} from '../lib/tax-payment'
import {
  getDeclarationsTaxStatus,
  getOverdueDeclarationsCount,
} from './customs-tax-status'

export interface CustomsDeclarationsListFilters {
  q?: string | undefined
  aforo?: string | undefined
  /** Con las terminadas (`?terminadas=1`): todos sus vehículos en fases finales. */
  includeFinished?: boolean | undefined
  /** Cuántas filas mostrar. El «Ver 20 más» del pie sube este número. */
  limit?: number | undefined
}

/** Tamaño de página del listado. El prototipo dibuja 6 filas, así que con los
 *  datos de hoy el pie no aparece nunca. */
export const CUSTOMS_PAGE_SIZE = 20

const LIST_GROUPS: readonly CustomsListGroup[] = [
  'en_fase',
  'otra',
  'terminada',
]

/**
 * Declaraciones aduaneras visibles para el caller, agrupadas (H8): primero las que tienen algún
 * vehículo en curso en una fase con la ventana de la declaración encendida, después las demás en
 * curso, y las terminadas sólo con `includeFinished`. Lo decide `customs_declaration_list`
 * (INVOKER): la RLS de `customs_declarations` ya resuelve el alcance por asesor, y el grupo se
 * arma con los vehículos que el caller ve. El orden es total —grupo, plazo de tributos (sin plazo
 * al final), id— para que el «Ver 20 más» no duplique ni saltee.
 */
export async function getCustomsDeclarationsListData(
  filters: CustomsDeclarationsListFilters,
): Promise<CustomsDeclarationsPage> {
  const supabase = await createClient()
  const limit = filters.limit ?? CUSTOMS_PAGE_SIZE
  const q = filters.q
    ? `%${escapeLikePattern(normalizeSearch(filters.q))}%`
    : null

  const [{ data: declarations, error }, overdue] = await Promise.all([
    supabase.rpc('customs_declaration_list', {
      ...(q ? { p_q: q } : {}),
      ...(filters.aforo ? { p_aforo: filters.aforo } : {}),
      p_include_finished: filters.includeFinished === true,
      p_limit: limit,
    }),
    getOverdueDeclarationsCount(supabase),
  ])
  if (error) {
    throw error
  }
  const rows = declarations ?? []
  const total = Number(rows[0]?.total_count ?? 0)
  const finished = Number(rows[0]?.finished_count ?? 0)
  if (rows.length === 0) {
    return { items: [], total: 0, finished, overdue }
  }

  // Acotado a los ids de ESTA página, como manda la regla del proyecto para
  // toda query de seguimiento. Además viaja por POST, así que el techo de la
  // línea de request ni siquiera está en el camino.
  const [taxByDeclaration, brokerNames] = await Promise.all([
    getDeclarationsTaxStatus(
      rows.map((d) => d.id),
      supabase,
    ),
    missingBrokerNames(
      supabase,
      rows.flatMap((d) => (d.broker_name == null ? [d.id] : [])),
    ),
  ])

  const items = rows.map((d) => {
    const tax = taxByDeclaration.get(d.id) ?? {
      declarationId: d.id,
      taxDueDate: d.tax_due_date,
      activeVehicles: 0,
      paidVehicles: 0,
      lastPaymentDate: null,
      amountUsd: null,
      vehiclesWithReceipt: 0,
      status: 'sin-vehiculos' as const,
    }
    return {
      id: d.id,
      duiNumber: d.dui_number,
      aforoChannel: d.aforo_channel as AforoChannel | null,
      acceptedAt: d.accepted_at,
      taxDueDate: d.tax_due_date,
      brokerName: d.broker_name ?? brokerNames.get(d.id) ?? null,
      customsWarehouse: d.customs_warehouse,
      // El conteo de vehículos ya no es una segunda query: sale del mismo
      // `active_vehicles` del RPC, así que la columna «Vehículos» y el
      // denominador de «2 de 3 pagados» son literalmente el mismo número.
      vehicleCount: tax.activeVehicles,
      tax,
      group: LIST_GROUPS.includes(d.list_group as CustomsListGroup)
        ? (d.list_group as CustomsListGroup)
        : 'otra',
    }
  })

  return { items, total, finished, overdue }
}

/**
 * Las cuatro tiles de `/logistica/declaraciones` (`docs/rediseno/logistica.dc.html`).
 * **No son los 5 "pasos" del prototipo** (`Sin número · Tributos por pagar ·
 * En aforo/levante · Lista para cerrar · Cerrada`): esos cinco no tienen los
 * cinco hechos reales que los distinguirían (ver `lib/customs-journey.ts`).
 * Lo que sí existe, ya resuelto y probado, es `customsRowAction()` — la MISMA
 * función que decide el botón «Siguiente» de cada fila de la tabla — así que
 * las tiles son ese mismo bucket, contado sobre TODO el alcance.
 *
 * Sobre TODO el alcance y no la página: son un resumen, y un resumen que
 * cambia con el «Ver 20 más» pendiente mentiría. `getDeclarationsTaxStatus`
 * viaja por POST (§E.5), así que pasarle todos los ids no toca el techo de la
 * línea de request.
 */
export type CustomsActionCounts = Record<CustomsActionKind, number>

export async function getCustomsActionCounts(): Promise<CustomsActionCounts> {
  const supabase = await createClient()
  const counts: CustomsActionCounts = {
    'cargar-numero': 0,
    'registrar-pago': 0,
    'cerrar-dui': 0,
    'ver-plazos': 0,
  }

  const { data } = await supabase
    .from('customs_declarations')
    .select('id, dui_number, tax_due_date')
  const rows = data ?? []
  if (rows.length === 0) {
    return counts
  }

  const taxByDeclaration = await getDeclarationsTaxStatus(
    rows.map((d) => d.id),
    supabase,
  )
  const today = boliviaToday()

  for (const row of rows) {
    const tax: DeclarationTaxStatus = taxByDeclaration.get(row.id) ?? {
      declarationId: row.id,
      taxDueDate: row.tax_due_date,
      activeVehicles: 0,
      paidVehicles: 0,
      lastPaymentDate: null,
      amountUsd: null,
      vehiclesWithReceipt: 0,
      status: 'sin-vehiculos',
    }
    const action = customsRowAction({ duiNumber: row.dui_number, tax }, today)
    counts[action.kind] += 1
  }

  return counts
}

export async function getCustomsDeclarationDetail(
  declarationId: string,
): Promise<CustomsDeclarationDetail | null> {
  const supabase = await createClient()

  const { data: declaration } = await supabase
    .from('customs_declarations')
    .select(
      'id, dui_number, aforo_channel, created_at, accepted_at, tax_due_date, broker_company_id, customs_warehouse, notes, broker:contact_companies(name)',
    )
    .eq('id', declarationId)
    .maybeSingle()
  if (!declaration) {
    return null
  }

  const { data: vehiclesRaw } = await supabase
    .from('customs_declaration_vehicles')
    .select(
      'id, vehicle:vehicles(id, lot, name, current_state_id, current_state:vehicle_states!vehicles_current_state_fk(name, color))',
    )
    .eq('declaration_id', declarationId)
    .is('removed_at', null)
    .order('added_at', { ascending: true })

  const vehicles: EntityVehicleRow[] = (vehiclesRaw ?? []).flatMap((row) => {
    const vehicle = Array.isArray(row.vehicle) ? row.vehicle[0] : row.vehicle
    if (!vehicle) {
      return []
    }
    const state = Array.isArray(vehicle.current_state)
      ? vehicle.current_state[0]
      : vehicle.current_state
    return [
      {
        entityVehicleId: row.id,
        vehicleId: vehicle.id,
        lot: vehicle.lot,
        name: vehicle.name,
        currentStateId: vehicle.current_state_id,
        currentStateName: state?.name ?? null,
        currentStateColor: state?.color ?? null,
      },
    ]
  })

  const broker = Array.isArray(declaration.broker)
    ? declaration.broker[0]
    : declaration.broker
  // `contact_companies` se lee por ROL: para quien entra por clave (H11) el
  // embed viene vacío y el nombre sale de `logistics_contact_names`.
  const brokerFallback =
    !broker?.name && declaration.broker_company_id
      ? (await getLogisticsContactNames([declaration.broker_company_id])).get(
          declaration.broker_company_id,
        )
      : undefined

  return {
    id: declaration.id,
    duiNumber: declaration.dui_number,
    aforoChannel: declaration.aforo_channel as AforoChannel | null,
    createdAt: declaration.created_at,
    acceptedAt: declaration.accepted_at,
    taxDueDate: declaration.tax_due_date,
    brokerCompanyId: declaration.broker_company_id,
    brokerName: broker?.name ?? brokerFallback ?? null,
    customsWarehouse: declaration.customs_warehouse,
    notes: declaration.notes,
    vehicles,
  }
}

/** Una declaración que ampara al menos un vehículo del embarque consultado. */
export interface ShipmentCustomsGroup {
  id: string
  duiNumber: string | null
  /** Cuántos vehículos DE ESTE EMBARQUE ampara — no el total de la
   *  declaración, que puede tener vehículos de otros embarques también. */
  vehicleCount: number
}

export interface ShipmentCustomsSummary {
  declarations: ShipmentCustomsGroup[]
  /** Vehículos activos del embarque sin ninguna declaración activa todavía. */
  vehiclesWithoutDeclaration: number
}

/**
 * Para los vehículos de UN embarque: en qué declaraciones (si alguna) ya
 * están amparados. Es el dato que `shipment-group/customs-summary-card.tsx`
 * necesita para "Sigue en aduana" — el mismo prompt anterior lo dejó afuera
 * por depender de `customs_declaration_vehicles`, que es justo lo que esta
 * función consulta.
 *
 * **Acotado a los vehículos de un solo embarque** (conjunto chico y cerrado),
 * mismo criterio de escala que `getShipmentGroupReadiness`.
 */
export async function getShipmentVehiclesCustomsSummary(
  vehicleIds: string[],
): Promise<ShipmentCustomsSummary> {
  if (vehicleIds.length === 0) {
    return { declarations: [], vehiclesWithoutDeclaration: 0 }
  }

  const supabase = await createClient()
  const { data } = await supabase
    .from('customs_declaration_vehicles')
    .select('vehicle_id, declaration:customs_declarations(id, dui_number)')
    .in('vehicle_id', vehicleIds)
    .is('removed_at', null)

  const byDeclaration = new Map<string, ShipmentCustomsGroup>()
  const withDeclaration = new Set<string>()
  for (const row of data ?? []) {
    const declaration = Array.isArray(row.declaration)
      ? row.declaration[0]
      : row.declaration
    if (!declaration) {
      continue
    }
    withDeclaration.add(row.vehicle_id)
    const existing = byDeclaration.get(declaration.id)
    byDeclaration.set(declaration.id, {
      id: declaration.id,
      duiNumber: declaration.dui_number,
      vehicleCount: (existing?.vehicleCount ?? 0) + 1,
    })
  }

  return {
    declarations: [...byDeclaration.values()],
    vehiclesWithoutDeclaration: vehicleIds.length - withDeclaration.size,
  }
}

/**
 * La declaración activa (si hay) que ampara un vehículo — para mostrarla con
 * link en las fichas y en «¿Dónde está?» (`getVehicleBelongsTo`).
 * RLS de `customs_declaration_vehicles`
 * (`can_access_vehicle_logistics(vehicle_id)`) ya resuelve el alcance.
 */
export async function getVehicleActiveCustomsDeclaration(
  vehicleId: string,
): Promise<{ id: string; duiNumber: string | null } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('customs_declaration_vehicles')
    .select('declaration:customs_declarations(id, dui_number)')
    .eq('vehicle_id', vehicleId)
    .is('removed_at', null)
    .maybeSingle()
  if (!data) {
    return null
  }
  const declaration = Array.isArray(data.declaration)
    ? data.declaration[0]
    : data.declaration
  return declaration
    ? { id: declaration.id, duiNumber: declaration.dui_number }
    : null
}

/**
 * El despachante de las declaraciones de una página cuyo nombre la lista no
 * trajo (`customs_declaration_list` hace join a `contact_companies`, que se lee
 * por ROL: para quien entra por clave, H11, sale `null`). Acotado a los ids de
 * la página. Devuelve `declarationId → nombre`.
 */
async function missingBrokerNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  declarationIds: string[],
): Promise<Map<string, string>> {
  if (declarationIds.length === 0) {
    return new Map()
  }
  const { data } = await supabase
    .from('customs_declarations')
    .select('id, broker_company_id')
    .in('id', declarationIds)
  const withBroker = (data ?? []).flatMap((d) =>
    d.broker_company_id ? [{ id: d.id, brokerId: d.broker_company_id }] : [],
  )
  const names = await getLogisticsContactNames(
    withBroker.map((d) => d.brokerId),
  )
  const out = new Map<string, string>()
  for (const d of withBroker) {
    const name = names.get(d.brokerId)
    if (name) {
      out.set(d.id, name)
    }
  }
  return out
}
