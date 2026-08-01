'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { computeTransitionBlock } from '../lib/state-transition'
import type {
  ActionResult,
  ShipmentTransitionPreviewRow,
  ShipmentTransitionResultRow,
} from '../types'

// Duplicados deliberadamente de vehiculos/actions/*.ts: un archivo 'use server'
// solo puede exportar funciones async, así que estos helpers de parseo no se
// pueden compartir importándolos desde ahí (y tampoco tiene sentido que
// `logistica` dependa de `vehiculos` para esto — la dependencia ya va en el
// sentido contrario, para los permisos).
function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

interface ShipmentFields {
  reference: string | null
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  status: string
  departure_at: string | null
  eta: string | null
  arrived_at: string | null
  notes: string | null
}

const VALID_STATUSES = new Set(['planned', 'in_transit', 'arrived', 'closed'])

function parseShipmentFields(
  formData: FormData,
): ShipmentFields | { error: string } {
  const status = s(formData.get('status')) ?? 'planned'
  if (!VALID_STATUSES.has(status)) {
    return { error: 'Estado inválido.' }
  }
  return {
    reference: s(formData.get('reference')),
    carrier_company_id: s(formData.get('carrier_company_id')),
    origin_port_id: s(formData.get('origin_port_id')),
    destination_port_id: s(formData.get('destination_port_id')),
    status,
    departure_at: s(formData.get('departure_at')),
    eta: s(formData.get('eta')),
    arrived_at: s(formData.get('arrived_at')),
    notes: s(formData.get('notes')),
  }
}

export async function createShipment(
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseShipmentFields(formData)
  if ('error' in parsed) {
    return parsed
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { error } = await supabase
    .from('shipments')
    .insert({ ...parsed, created_by: user.id })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/logistica/embarques')
  return { ok: true }
}

export async function updateShipment(
  shipmentId: string,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseShipmentFields(formData)
  if ('error' in parsed) {
    return parsed
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }
  const { error } = await supabase
    .from('shipments')
    .update({ ...parsed, updated_by: user.id })
    .eq('id', shipmentId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/logistica/embarques')
  return { ok: true }
}

/**
 * Asigna un vehículo al embarque. Restringido a embarques `planned` por la
 * misma razón que `removeVehicleFromShipment`: agregar un vehículo a un
 * contenedor que ya partió no tiene contraparte física real (no se puede
 * meter un auto en un barco que ya salió).
 */
export async function addVehicleToShipment(
  shipmentId: string,
  vehicleId: string,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data: shipment } = await supabase
    .from('shipments')
    .select('status')
    .eq('id', shipmentId)
    .maybeSingle()
  if (shipment?.status !== 'planned') {
    return {
      error: 'El embarque ya partió: no se pueden asignar más vehículos.',
    }
  }

  const { error } = await supabase.from('shipment_vehicles').insert({
    shipment_id: shipmentId,
    vehicle_id: vehicleId,
    added_by: user.id,
  })
  if (error) {
    // shipment_vehicles_active_vehicle_uq: índice único parcial que impide un
    // vehículo activo en dos embarques a la vez (ver migración de embarques).
    if (error.code === '23505') {
      return { error: 'Ese vehículo ya está en otro embarque activo.' }
    }
    return { error: error.message }
  }
  revalidatePath('/logistica/embarques')
  return { ok: true }
}

/**
 * Quita un vehículo del embarque (soft-removal). Solo mientras el embarque
 * no haya partido: una vez `in_transit`/`arrived`/`closed`, el vehículo ya
 * viaja físicamente ahí y desvincularlo sería falsear el historial, no
 * corregir un error de carga. Regla atada a `status`, no a `departure_at`
 * (puede estar vacío aunque el estado ya haya avanzado a mano).
 */
export async function removeVehicleFromShipment(
  shipmentVehicleId: string,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data: row } = await supabase
    .from('shipment_vehicles')
    .select('shipment_id, shipment:shipments(status)')
    .eq('id', shipmentVehicleId)
    .maybeSingle()
  if (!row) {
    return { error: 'No encontrado' }
  }
  const shipment = Array.isArray(row.shipment) ? row.shipment[0] : row.shipment
  if (shipment?.status !== 'planned') {
    return {
      error: 'El embarque ya partió: no se puede quitar un vehículo de acá.',
    }
  }

  const { error } = await supabase
    .from('shipment_vehicles')
    .update({ removed_at: new Date().toISOString() })
    .eq('id', shipmentVehicleId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/logistica/embarques')
  return { ok: true }
}

interface FreightRow {
  vehicleId: string
  amount: number
}

interface FreightFields {
  expenseCategoryId: string
  contactCompanyId: string
  currency: 'usd' | 'bob'
  exchangeRateApplied: number | null
  expenseDate: string
  /** Monto total ingresado en el modal — se revalida server-side que la suma
   *  de `rows` coincida, además del chequeo ya hecho en el cliente. */
  targetTotal: number
}

/**
 * Prorratea un flete entre los vehículos activos del embarque: una fila de
 * `vehicle_expenses` por vehículo, mismo monto de moneda/tipo de
 * cambio/categoría/proveedor para todas, monto individual según `rows`. La
 * nota deja explícito que vino de un prorrateo, para que se entienda el
 * origen al mirar la ficha del vehículo — `vehicle_expenses` no tiene una
 * columna para asociar el gasto a un embarque, así que la nota es el único
 * lugar donde queda ese rastro.
 *
 * Se llama directo (no vía `<form action>`) porque `rows` es un array
 * calculado en el cliente (edición manual por vehículo), no serializable
 * como `FormData` plano — los server actions aceptan cualquier argumento
 * serializable cuando se invocan como función normal.
 */
export async function prorateShipmentFreight(
  shipmentId: string,
  shipmentReference: string | null,
  fields: FreightFields,
  rows: FreightRow[],
): Promise<ActionResult> {
  const { expenseCategoryId, contactCompanyId, currency, exchangeRateApplied } =
    fields
  if (!expenseCategoryId) {
    return { error: 'La categoría es obligatoria' }
  }
  if (!contactCompanyId) {
    return { error: 'El proveedor (naviera) es obligatorio' }
  }
  if (
    currency === 'bob' &&
    (exchangeRateApplied == null || exchangeRateApplied <= 0)
  ) {
    return {
      error: 'El tipo de cambio aplicado es obligatorio en gastos en BOB',
    }
  }
  const expenseDate =
    fields.expenseDate || new Date().toISOString().slice(0, 10)

  if (rows.length === 0) {
    return { error: 'El embarque no tiene vehículos activos.' }
  }
  const total = rows.reduce((a, r) => a + r.amount, 0)
  if (rows.some((r) => !(r.amount > 0))) {
    return { error: 'Cada vehículo debe tener un monto mayor a cero.' }
  }
  if (Math.abs(total - fields.targetTotal) > 0.01) {
    return { error: 'La suma de los montos no coincide con el total.' }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const note = `Prorrateo de flete del embarque ${shipmentReference ?? shipmentId} (total ${currency.toUpperCase()} ${total.toFixed(2)} entre ${rows.length} vehículo(s)).`

  const { error } = await supabase.from('vehicle_expenses').insert(
    rows.map((r) => ({
      vehicle_id: r.vehicleId,
      expense_category_id: expenseCategoryId,
      kind: 'external' as const,
      contact_company_id: contactCompanyId,
      currency,
      amount: r.amount,
      exchange_rate_applied: currency === 'bob' ? exchangeRateApplied : null,
      expense_date: expenseDate,
      notes: note,
      created_by: user.id,
    })),
  )
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/logistica/embarques')
  return { ok: true }
}

interface VehicleForPreview {
  id: string
  lot: string
  name: string
  currentStateId: string | null
  currentStateName: string | null
}

/**
 * Previsualiza un cambio de estado en lote SIN ejecutar nada: para cada
 * vehículo activo del embarque, determina si la transición a `toStateId`
 * pasaría — mismas reglas que `change_vehicle_state()` en lo que se puede
 * anticipar sin llamarlo (transición configurada + requisitos documentales
 * bloqueantes; ver `computeTransitionBlock`, compartido con el tablero).
 * No repite la validación de rol: esta acción ya está detrás de
 * `canWriteShipments` en la UI.
 */
export async function previewShipmentTransition(
  vehicles: VehicleForPreview[],
  toStateId: string,
): Promise<ShipmentTransitionPreviewRow[]> {
  if (vehicles.length === 0) {
    return []
  }
  const supabase = await createClient()
  const vehicleIds = vehicles.map((v) => v.id)
  const fromStateIds = [
    ...new Set(
      vehicles.flatMap((v) => (v.currentStateId ? [v.currentStateId] : [])),
    ),
  ]

  const [
    { data: transitions },
    { data: requirements },
    { data: approvedDocs },
  ] = await Promise.all([
    fromStateIds.length > 0
      ? supabase
          .from('vehicle_state_transitions')
          .select('from_state_id, to_state_id')
          .in('from_state_id', fromStateIds)
          .eq('to_state_id', toStateId)
      : Promise.resolve({
          data: [] as { from_state_id: string; to_state_id: string }[],
        }),
    supabase
      .from('vehicle_state_requirements')
      .select('document_type_id, document_type:document_types(name)')
      .eq('state_id', toStateId)
      .eq('is_blocking', true),
    supabase
      .from('vehicle_documents')
      .select('vehicle_id, document_type_id')
      .in('vehicle_id', vehicleIds)
      .eq('status', 'approved')
      .is('deleted_at', null),
  ])

  const transitionsFrom = new Map<string, Set<string>>()
  for (const t of transitions ?? []) {
    const set = transitionsFrom.get(t.from_state_id) ?? new Set<string>()
    set.add(t.to_state_id)
    transitionsFrom.set(t.from_state_id, set)
  }

  const requirementsByState = new Map<
    string,
    { document_type_id: string; name: string }[]
  >()
  const reqList = (requirements ?? []).map((r) => {
    const docType = Array.isArray(r.document_type)
      ? r.document_type[0]
      : r.document_type
    return {
      document_type_id: r.document_type_id,
      name: docType?.name ?? 'Documento',
    }
  })
  if (reqList.length > 0) {
    requirementsByState.set(toStateId, reqList)
  }

  const approvedByVehicle = new Map<string, Set<string>>()
  for (const row of approvedDocs ?? []) {
    const set = approvedByVehicle.get(row.vehicle_id) ?? new Set<string>()
    set.add(row.document_type_id)
    approvedByVehicle.set(row.vehicle_id, set)
  }

  return vehicles.map((v) => {
    if (!v.currentStateId) {
      return {
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        currentStateName: v.currentStateName,
        blocked: true,
        reason: 'El vehículo no tiene un estado actual.',
      }
    }
    const reason = computeTransitionBlock({
      fromStateId: v.currentStateId,
      toStateId,
      transitionsFrom,
      requirementsByState,
      approvedTypeIds: approvedByVehicle.get(v.id) ?? new Set<string>(),
    })
    return {
      vehicleId: v.id,
      lot: v.lot,
      name: v.name,
      currentStateName: v.currentStateName,
      blocked: reason != null,
      reason,
    }
  })
}

interface VehicleForApply {
  id: string
  lot: string
  name: string
}

/**
 * Ejecuta el cambio de estado SOLO para los vehículos que el usuario decidió
 * avanzar (ya filtrados fuera de esta función, tras ver el preview). Una
 * nota para todo el lote, no una por vehículo. Reporta el resultado de
 * `change_vehicle_state()` vehículo por vehículo — el rechazo del servidor
 * sigue siendo la fuente de verdad aunque el preview haya dicho que sí (pudo
 * cambiar algo entre medio).
 */
export async function applyShipmentTransition(
  vehicles: VehicleForApply[],
  toStateId: string,
  note: string | null,
): Promise<ShipmentTransitionResultRow[]> {
  const supabase = await createClient()
  const results: ShipmentTransitionResultRow[] = []
  for (const v of vehicles) {
    const { error } = await supabase.rpc('change_vehicle_state', {
      p_vehicle_id: v.id,
      p_to_state_id: toStateId,
      ...(note != null ? { p_note: note } : {}),
    })
    results.push({
      vehicleId: v.id,
      lot: v.lot,
      name: v.name,
      ok: !error,
      error: error?.message ?? null,
    })
  }
  revalidatePath('/logistica')
  revalidatePath('/logistica/embarques')
  return results
}
