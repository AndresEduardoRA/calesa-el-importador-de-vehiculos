import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  AforoChannel,
  CustomsDeclarationDetail,
  CustomsDeclarationListItem,
  EntityVehicleRow,
} from '../types'

export interface CustomsDeclarationsListFilters {
  q?: string | undefined
  aforo?: string | undefined
}

/**
 * Declaraciones aduaneras visibles para el caller. La RLS de
 * `customs_declarations` (20260801120003) ya resuelve el alcance por
 * asesor — admin/owner ven todas, un asesor solo las que amparan algún
 * vehículo al que tiene acceso — mismo criterio que `getShipmentsListData`,
 * así que acá tampoco hay que replicar ningún filtro de alcance.
 */
export async function getCustomsDeclarationsListData(
  filters: CustomsDeclarationsListFilters,
): Promise<CustomsDeclarationListItem[]> {
  const supabase = await createClient()

  let query = supabase
    .from('customs_declarations')
    .select(
      'id, dui_number, aforo_channel, accepted_at, tax_due_date, customs_warehouse, broker:contact_companies(name)',
    )
    .order('tax_due_date', { ascending: true, nullsFirst: false })

  if (filters.q) {
    const nq = escapeLikePattern(normalizeSearch(filters.q))
    query = query.ilike('dui_number', `%${nq}%`)
  }
  if (filters.aforo) {
    query = query.eq('aforo_channel', filters.aforo)
  }

  const { data: declarations } = await query
  const rows = declarations ?? []
  if (rows.length === 0) {
    return []
  }

  const declarationIds = rows.map((d) => d.id)
  const { data: counts } = await supabase
    .from('customs_declaration_vehicles')
    .select('declaration_id')
    .in('declaration_id', declarationIds)
    .is('removed_at', null)

  const countByDeclaration = new Map<string, number>()
  for (const row of counts ?? []) {
    countByDeclaration.set(
      row.declaration_id,
      (countByDeclaration.get(row.declaration_id) ?? 0) + 1,
    )
  }

  return rows.map((d) => {
    const broker = Array.isArray(d.broker) ? d.broker[0] : d.broker
    return {
      id: d.id,
      duiNumber: d.dui_number,
      aforoChannel: d.aforo_channel as AforoChannel | null,
      acceptedAt: d.accepted_at,
      taxDueDate: d.tax_due_date,
      brokerName: broker?.name ?? null,
      customsWarehouse: d.customs_warehouse,
      vehicleCount: countByDeclaration.get(d.id) ?? 0,
    }
  })
}

export async function getCustomsDeclarationDetail(
  declarationId: string,
): Promise<CustomsDeclarationDetail | null> {
  const supabase = await createClient()

  const { data: declaration } = await supabase
    .from('customs_declarations')
    .select(
      'id, dui_number, aforo_channel, accepted_at, tax_due_date, broker_company_id, customs_warehouse, notes',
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

  return {
    id: declaration.id,
    duiNumber: declaration.dui_number,
    aforoChannel: declaration.aforo_channel as AforoChannel | null,
    acceptedAt: declaration.accepted_at,
    taxDueDate: declaration.tax_due_date,
    brokerCompanyId: declaration.broker_company_id,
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
