import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  AforoChannel,
  CustomsDeclarationDetail,
  CustomsDeclarationsPage,
  EntityVehicleRow,
} from '../types'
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

export async function getCustomsDeclarationDetail(
  declarationId: string,
): Promise<CustomsDeclarationDetail | null> {
  const supabase = await createClient()

  const { data: declaration } = await supabase
    .from('customs_declarations')
    .select(
      'id, dui_number, aforo_channel, accepted_at, tax_due_date, broker_company_id, customs_warehouse, notes, broker:contact_companies(name)',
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
    acceptedAt: declaration.accepted_at,
    taxDueDate: declaration.tax_due_date,
    brokerCompanyId: declaration.broker_company_id,
    brokerName: broker?.name ?? null,
    customsWarehouse: declaration.customs_warehouse,
    notes: declaration.notes,
    vehicles,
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
