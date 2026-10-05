import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { boliviaToday } from '@/lib/dates'
import { cleanReference } from '../lib/shipment-groups'
import { taxDueLabel, type TaxDueLabel } from '../lib/tax-payment'
import { getVehicleActiveCustomsDeclaration } from './customs'
import { getDeclarationTaxStatus } from './customs-tax-status'

/** El grupo de embarque de UN vehículo, tal como lo dice su transporte. */
export interface VehicleShipmentGroup {
  /** La referencia (`vehicle_transport.booking_reference` recortada): la clave
   *  del grupo y lo que recibe `shipmentGroupHref`. */
  reference: string
  /** Llegada estimada (`vehicle_transport.eta`), si la tiene cargada. */
  eta: string | null
  /** Fecha de salida (`vehicle_transport.departed_at`), si la tiene. */
  departedAt: string | null
}

export interface VehicleBelongsTo {
  shipment: VehicleShipmentGroup | null
  /** La declaración activa que ampara al vehículo, si hay. */
  declaration: { id: string; duiNumber: string | null } | null
}

/**
 * El embarque de este vehículo: su fila 1:1 de `vehicle_transport`, acotada por
 * `vehicle_id`. Un embarque no es una entidad —es el grupo de vehículos con la
 * misma referencia—, así que «el embarque del vehículo» es su referencia, y
 * `null` si la tiene en blanco o la RLS no le deja ver el transporte
 * (`can_access_vehicle_logistics`). Reemplaza a la `getVehicleActiveShipment`
 * de la entidad `shipments`, que está congelada y ya no se lee.
 */
export async function getVehicleShipmentGroup(
  vehicleId: string,
): Promise<VehicleShipmentGroup | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicle_transport')
    .select('booking_reference, eta, departed_at')
    .eq('vehicle_id', vehicleId)
    .maybeSingle()
  const reference = cleanReference(data?.booking_reference)
  if (!data || !reference) {
    return null
  }
  return { reference, eta: data.eta, departedAt: data.departed_at }
}

/**
 * Dónde está agrupado el vehículo: su embarque (por referencia) y su
 * declaración activa. Las dos lecturas son por `vehicle_id` y la RLS resuelve
 * el alcance. La consumen la ficha de logística, la ficha USA y «¿Dónde está?».
 */
export async function getVehicleBelongsTo(
  vehicleId: string,
): Promise<VehicleBelongsTo> {
  const [shipment, declaration] = await Promise.all([
    getVehicleShipmentGroup(vehicleId),
    getVehicleActiveCustomsDeclaration(vehicleId),
  ])
  return { shipment, declaration }
}

/**
 * El plazo de tributos de una declaración, ya redactado: la fila «Declaración»
 * de `Pertenece a` lo muestra como sub-línea. Sale de `taxDueLabel()`, la MISMA
 * función que redacta la columna de `/logistica/declaraciones`, y del estado de
 * `logistics_customs_tax_status()` —que mira el pago—, así que las dos
 * superficies no pueden contar distinto ni pintar vencida una DUI ya pagada.
 *
 * El plazo de respaldo es `null` a propósito: `getVehicleActiveCustomsDeclaration`
 * no proyecta `tax_due_date`, y cuando la RPC no trae fila (declaración
 * escondida por RLS) «sin plazo cargado» es la verdad, no un plazo inventado.
 */
export async function getDeclarationTaxDueLabel(declaration: {
  id: string
  duiNumber: string | null
}): Promise<TaxDueLabel> {
  const tax = await getDeclarationTaxStatus(declaration.id, null)
  return taxDueLabel({ duiNumber: declaration.duiNumber, tax }, boliviaToday())
}
