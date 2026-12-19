import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { AforoChannel } from '../types'
import type { CustomsWindow } from '../lib/customs-window'
import { getLogisticsContactNames } from './catalogs'

/** La declaración activa del vehículo, con todo lo que la tarjeta de la ficha muestra y edita. */
export interface VehicleCustomsDeclaration {
  id: string
  /** La fila puente (`customs_declaration_vehicles.id`): lo que recibe `removeVehicleFromCustomsDeclaration`. */
  entityVehicleId: string
  duiNumber: string | null
  aforoChannel: AforoChannel | null
  acceptedAt: string | null
  taxDueDate: string | null
  brokerCompanyId: string | null
  brokerName: string | null
  customsWarehouse: string | null
  notes: string | null
  /** Cuántos vehículos activos ampara, el vehículo de la ficha incluido. */
  vehicleCount: number
  /**
   * Si quien mira puede editar los datos de la DUI. La política de editar pide `logistics.customs.write`
   * Y ver TODOS los vehículos de la DUI (`customs_declaration_in_full_scope`): el número, el plazo y el
   * despachante son de la DUI y cambiarlos cambia vehículos que quien edita quizá no ve. Sin esto el
   * `UPDATE` no falla: no toca ninguna fila.
   */
  canEdit: boolean
}

/** Una declaración a la que se puede sumar el vehículo: abierta (sin canal de aforo). */
export interface AddableCustomsDeclaration {
  id: string
  duiNumber: string | null
  createdAt: string
  vehicleCount: number
}

export interface VehicleCustomsCardData {
  declaration: VehicleCustomsDeclaration | null
  /** La ventana de la fase ACTUAL del vehículo. `null` sin permiso de escribir o sin fase. */
  customsWindow: CustomsWindow | null
  /** Las declaraciones abiertas a las que sumarlo. Vacío salvo que se pueda ofrecer sumar. */
  addable: AddableCustomsDeclaration[]
}

/** Tope de la lista de «sumar a una existente»: las más recientes. Una DUI abierta es el trámite en curso. */
export const ADDABLE_CUSTOMS_LIMIT = 50

/** La ventana de la fase actual del vehículo (H8), o `null` sin fase o con el vehículo fuera del alcance. */
async function getVehicleCustomsWindow(
  vehicleId: string,
): Promise<CustomsWindow | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select(
      'current_state:vehicle_states!vehicles_current_state_fk(name, allows_customs_declaration)',
    )
    .eq('id', vehicleId)
    .maybeSingle()
  const state = Array.isArray(data?.current_state)
    ? data.current_state[0]
    : data?.current_state
  if (!state) {
    return null
  }
  return { phaseName: state.name, allowed: state.allows_customs_declaration }
}

async function getVehicleCustomsDeclaration(
  vehicleId: string,
  canWrite: boolean,
): Promise<VehicleCustomsDeclaration | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('customs_declaration_vehicles')
    .select(
      'id, declaration:customs_declarations(id, dui_number, aforo_channel, accepted_at, tax_due_date, broker_company_id, customs_warehouse, notes, broker:contact_companies(name))',
    )
    .eq('vehicle_id', vehicleId)
    .is('removed_at', null)
    .maybeSingle()
  const declaration = Array.isArray(data?.declaration)
    ? data.declaration[0]
    : data?.declaration
  if (!data || !declaration) {
    return null
  }

  const [{ count }, inFullScope, brokerFallback] = await Promise.all([
    supabase
      .from('customs_declaration_vehicles')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('declaration_id', declaration.id)
      .is('removed_at', null),
    canWrite
      ? supabase.rpc('customs_declaration_in_full_scope', {
          p_declaration_id: declaration.id,
        })
      : Promise.resolve({ data: false }),
    // `contact_companies` se lee por ROL: para quien entra por clave (H11) el embed viene vacío.
    (async () => {
      const broker = Array.isArray(declaration.broker)
        ? declaration.broker[0]
        : declaration.broker
      if (broker?.name || !declaration.broker_company_id) {
        return broker?.name ?? null
      }
      return (
        (await getLogisticsContactNames([declaration.broker_company_id])).get(
          declaration.broker_company_id,
        ) ?? null
      )
    })(),
  ])

  return {
    id: declaration.id,
    entityVehicleId: data.id,
    duiNumber: declaration.dui_number,
    aforoChannel: declaration.aforo_channel as AforoChannel | null,
    acceptedAt: declaration.accepted_at,
    taxDueDate: declaration.tax_due_date,
    brokerCompanyId: declaration.broker_company_id,
    brokerName: brokerFallback,
    customsWarehouse: declaration.customs_warehouse,
    notes: declaration.notes,
    vehicleCount: count ?? 1,
    canEdit: canWrite && inFullScope.data === true,
  }
}

/**
 * Las declaraciones abiertas (sin canal de aforo) a las que se puede sumar un vehículo: las más
 * recientes, con cuántos vehículos activos tienen. La RLS recorta sola el alcance. El conteo es una
 * query de seguimiento ACOTADA a los ids de esta lista (`.claude/rules/datos.md`, «Acotar una query de
 * seguimiento»), no a todas las declaraciones.
 */
async function getAddableCustomsDeclarations(): Promise<
  AddableCustomsDeclaration[]
> {
  const supabase = await createClient()
  const { data: rows } = await supabase
    .from('customs_declarations')
    .select('id, dui_number, created_at')
    .is('aforo_channel', null)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(ADDABLE_CUSTOMS_LIMIT)
  const declarations = rows ?? []
  if (declarations.length === 0) {
    return []
  }
  const { data: links } = await supabase
    .from('customs_declaration_vehicles')
    .select('declaration_id')
    .in(
      'declaration_id',
      declarations.map((d) => d.id),
    )
    .is('removed_at', null)
  const counts = new Map<string, number>()
  for (const link of links ?? []) {
    counts.set(link.declaration_id, (counts.get(link.declaration_id) ?? 0) + 1)
  }
  return declarations.map((d) => ({
    id: d.id,
    duiNumber: d.dui_number,
    createdAt: d.created_at,
    vehicleCount: counts.get(d.id) ?? 0,
  }))
}

/**
 * Todo lo que necesita la tarjeta «Declaración de aduana» de `/logistica/vehiculo/[id]`, en una sola
 * llamada. Mismo patrón que `getVehicleTransportCard`: la ventana de la fase y la lista de
 * declaraciones a las que sumar sólo se piden con `canWrite` (a un lector no le sirven) y la lista,
 * además, sólo cuando se la va a ofrecer (sin declaración y con la ventana abierta).
 */
export async function getVehicleCustomsCard(
  vehicleId: string,
  canWrite: boolean,
): Promise<VehicleCustomsCardData> {
  const [declaration, customsWindow] = await Promise.all([
    getVehicleCustomsDeclaration(vehicleId, canWrite),
    canWrite ? getVehicleCustomsWindow(vehicleId) : Promise.resolve(null),
  ])
  const offerAdd =
    canWrite &&
    declaration == null &&
    (customsWindow == null || customsWindow.allowed)
  return {
    declaration,
    customsWindow,
    addable: offerAdd ? await getAddableCustomsDeclarations() : [],
  }
}
