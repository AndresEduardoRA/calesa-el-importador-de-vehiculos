import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern } from '@/lib/search-pattern'
import { boliviaToday } from '@/lib/dates'
import type {
  AforoChannel,
  CustomsDeclarationDetail,
  CustomsDeclarationsPage,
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
  /** Cuántas filas mostrar. El «Ver 20 más» del pie sube este número. */
  limit?: number | undefined
}

/** Tamaño de página del listado. El prototipo dibuja 6 filas, así que con los
 *  datos de hoy el pie no aparece nunca. */
export const CUSTOMS_PAGE_SIZE = 20

/**
 * Declaraciones aduaneras visibles para el caller. La RLS de
 * `customs_declarations` (20260801120003) ya resuelve el alcance por
 * asesor — admin/owner ven todas, un asesor solo las que amparan algún
 * vehículo al que tiene acceso — mismo criterio que `getShipmentsListData`,
 * así que acá tampoco hay que replicar ningún filtro de alcance.
 */
export async function getCustomsDeclarationsListData(
  filters: CustomsDeclarationsListFilters,
): Promise<CustomsDeclarationsPage> {
  const supabase = await createClient()
  const limit = filters.limit ?? CUSTOMS_PAGE_SIZE

  let query = supabase
    .from('customs_declarations')
    .select(
      'id, dui_number, aforo_channel, accepted_at, tax_due_date, customs_warehouse, broker:contact_companies(name)',
      { count: 'exact' },
    )
    // El orden es FIJO y es el que el subtítulo afirma («ordenadas por el plazo
    // de tributos»); no hay control de orden en la pantalla. El desempate por
    // `id` no es decorativo: sin un ORDER BY total, dos filas con el mismo
    // `tax_due_date` alternan de página y el «Ver 20 más» duplica o saltea
    // (§E.5, la misma lección que La cadena).
    .order('tax_due_date', { ascending: true, nullsFirst: false })
    .order('id', { ascending: true })
    .range(0, limit - 1)

  if (filters.q) {
    const nq = escapeLikePattern(normalizeSearch(filters.q))
    query = query.ilike('dui_number', `%${nq}%`)
  }
  if (filters.aforo) {
    query = query.eq('aforo_channel', filters.aforo)
  }

  const [{ data: declarations, count }, overdue] = await Promise.all([
    query,
    getOverdueDeclarationsCount(supabase),
  ])
  const rows = declarations ?? []
  if (rows.length === 0) {
    return { items: [], total: count ?? 0, overdue }
  }

  // Acotado a los ids de ESTA página, como manda la regla del proyecto para
  // toda query de seguimiento. Además viaja por POST, así que el techo de la
  // línea de request ni siquiera está en el camino.
  const taxByDeclaration = await getDeclarationsTaxStatus(
    rows.map((d) => d.id),
    supabase,
  )

  const items = rows.map((d) => {
    const broker = Array.isArray(d.broker) ? d.broker[0] : d.broker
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
      brokerName: broker?.name ?? null,
      customsWarehouse: d.customs_warehouse,
      // El conteo de vehículos ya no es una segunda query: sale del mismo
      // `active_vehicles` del RPC, así que la columna «Vehículos» y el
      // denominador de «2 de 3 pagados» son literalmente el mismo número.
      vehicleCount: tax.activeVehicles,
      tax,
    }
  })

  return { items, total: count ?? items.length, overdue }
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

  return {
    id: declaration.id,
    duiNumber: declaration.dui_number,
    aforoChannel: declaration.aforo_channel as AforoChannel | null,
    createdAt: declaration.created_at,
    acceptedAt: declaration.accepted_at,
    taxDueDate: declaration.tax_due_date,
    brokerCompanyId: declaration.broker_company_id,
    brokerName: broker?.name ?? null,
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
 * están amparados. Es el dato que `shipment-page/customs-summary-card.tsx`
 * necesita para "Sigue en aduana" — el mismo prompt anterior lo dejó afuera
 * por depender de `customs_declaration_vehicles`, que es justo lo que esta
 * función consulta.
 *
 * **Acotado a los vehículos de un solo embarque** (conjunto chico y cerrado),
 * mismo criterio de escala que `getShipmentVehiclesReadiness`.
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
 * link en la ficha del vehículo, mismo criterio que
 * `getVehicleActiveShipment`. RLS de `customs_declaration_vehicles`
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
