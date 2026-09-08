import { createClient } from '@/lib/supabase/client'
import type {
  AforoChannel,
  CustomsDeclarationDetail,
  EntityVehicleRow,
} from '../types'

/**
 * Detalle completo de una declaración aduanera, para cuando se abre el
 * drawer (fetch on demand, mismo patrón que `fetchShipmentDetail`). Espeja
 * `queries/customs.ts` → `getCustomsDeclarationDetail`, pero vía cliente
 * browser.
 */
export async function fetchCustomsDeclarationDetail(
  declarationId: string,
): Promise<CustomsDeclarationDetail | null> {
  const supabase = createClient()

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

  return {
    id: declaration.id,
    duiNumber: declaration.dui_number,
    aforoChannel: declaration.aforo_channel as AforoChannel | null,
    acceptedAt: declaration.accepted_at,
    taxDueDate: declaration.tax_due_date,
    brokerCompanyId: declaration.broker_company_id,
    brokerName:
      (Array.isArray(declaration.broker)
        ? declaration.broker[0]
        : declaration.broker
      )?.name ?? null,
    customsWarehouse: declaration.customs_warehouse,
    notes: declaration.notes,
    vehicles,
  }
}
