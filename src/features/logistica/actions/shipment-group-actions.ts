'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { conflictFlag } from '@/lib/db-conflict'
import { boliviaToday } from '@/lib/dates'
import {
  buildBulkTransitionPreview,
  concurrencyConflict,
  OUT_OF_SCOPE_ERROR,
  readLiveVehicleStates,
  readVehiclesInScope,
} from '../queries/bulk-transition'
import {
  MAX_REFERENCE,
  cleanReference,
  freightNote,
  groupArrivalNote,
  shipmentGroupKey,
} from '../lib/shipment-groups'
import {
  SHIPMENT_GROUP_TRANSPORT_FIELDS,
  groupPatchDateError,
  isEmptyGroupPatch,
  type GroupTransportPatch,
} from '../lib/shipment-group-transport'
import type {
  ActionResult,
  BulkTransitionApplyInput,
  BulkTransitionPreviewRow,
  BulkTransitionResultRow,
  BulkTransitionVehicleInput,
  SaveShipmentGroupTransportResult,
} from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_NOTE = 1000

/**
 * La hoja y TODAS las páginas de grupo (`/logistica/embarques/grupo?ref=…` es una sola ruta, así
 * que alcanza con la del layout), más las fichas del vehículo, que muestran la referencia en su
 * tarjeta de transporte.
 */
function revalidateGroups(vehicleIds: readonly string[] = []): void {
  revalidatePath('/logistica/embarques', 'layout')
  for (const id of vehicleIds) {
    revalidatePath(`/logistica/vehiculo/${id}`)
    revalidatePath(`/vehiculos/usa/${id}`)
  }
}

/**
 * Mete un vehículo en un embarque o lo saca: escribe o vacía su **referencia de embarque**
 * (`vehicle_transport.booking_reference`), y nada más. Un embarque es el grupo de vehículos con la
 * misma referencia, así que pasar de uno a otro es cambiarla (H4 de `docs/DECISIONES.md` › «Flujos por origen»).
 *
 * Quien decide es la base, no esta action:
 *  - **H9** (`trg_vehicle_transport_container_window`): en una fase con «Se puede asignar
 *    contenedor» apagado la referencia no se pone, no se cambia ni se vacía (23514, con un mensaje
 *    que nombra el vehículo y la fase).
 *  - **H2** (`trg_vehicle_transport_phase_keep_*`): sacarlo vaciaría la referencia, y si la fase
 *    actual la pide de forma bloqueante se rechaza.
 *  - La RLS de `vehicle_transport` (`logistics.transport.write`).
 *
 * Meter copia SÓLO la referencia (la decisión del dueño): si la naviera o las fechas del vehículo
 * difieren del resto, el embarque las muestra como «Varía» y «Editar transporte» las unifica.
 */
export async function setVehicleShipmentReference(input: {
  vehicleId: string
  reference: string | null
}): Promise<ActionResult> {
  if (!UUID_RE.test(input.vehicleId)) {
    return { error: 'El vehículo no es válido. Recargá la página.' }
  }
  const reference =
    input.reference == null ? null : cleanReference(input.reference)
  if (input.reference != null && reference == null) {
    return {
      error: `La referencia no puede quedar vacía ni pasar de ${MAX_REFERENCE} caracteres.`,
    }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  // Sacar es vaciar la referencia de la fila que ya existe: no se crea una fila vacía.
  const { error } =
    reference == null
      ? await supabase
          .from('vehicle_transport')
          .update({ booking_reference: null, updated_by: user.id })
          .eq('vehicle_id', input.vehicleId)
      : await supabase.from('vehicle_transport').upsert(
          {
            vehicle_id: input.vehicleId,
            booking_reference: reference,
            updated_by: user.id,
          },
          { onConflict: 'vehicle_id' },
        )
  if (error) {
    return { error: error.message }
  }

  revalidateGroups([input.vehicleId])
  return { ok: true }
}

/** Sólo las claves que la base acepta por embarque, con el valor de la forma que corresponde. */
function validatePatch(patch: GroupTransportPatch): string | null {
  const allowed = new Set<string>(
    SHIPMENT_GROUP_TRANSPORT_FIELDS.map((f) => f.key),
  )
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.has(key)) {
      return 'El cambio no es válido. Recargá la página.'
    }
    if (value === null) {
      continue
    }
    if (typeof value !== 'string') {
      return 'El cambio no es válido. Recargá la página.'
    }
    if (key.endsWith('_id') && !UUID_RE.test(value)) {
      return 'La selección no es válida. Recargá la página.'
    }
    if ((key === 'departed_at' || key === 'eta') && !ISO_DAY_RE.test(value)) {
      return 'Una fecha no es válida.'
    }
  }
  return null
}

/**
 * Edita el transporte de un embarque (`set_vehicle_shipment_transport`): naviera, puertos y
 * fechas, **en todos los vehículos en curso** del grupo, todo o nada, con una fila de auditoría
 * por vehículo. Una clave con `null` limpia el campo; una ausente no lo toca. Cierra H5 (una sola
 * fuente: `vehicle_transport`) y, con la oferta del flujo en el modal, H7.
 *
 * `expectedUpdatedAt` es la clave que devolvió la página (`last_updated_at`) y se manda **tal
 * cual**, sin pasarla por `Date` (se perderían los microsegundos). Si alguien tocó un vehículo
 * mientras tanto, la base da PT409, no escribe ninguno y vuelve `conflict: true`. H9 (un vehículo
 * en una fase sin asignación) y H2 (vaciar lo que la fase de alguno pide) los rechaza la base,
 * nombrando el vehículo.
 */
export async function saveShipmentGroupTransport(input: {
  reference: string
  patch: GroupTransportPatch
  expectedUpdatedAt: string
}): Promise<SaveShipmentGroupTransportResult> {
  const reference = cleanReference(input.reference)
  if (!reference) {
    return { error: 'El embarque no es válido. Recargá la página.' }
  }
  if (
    !input.expectedUpdatedAt ||
    Number.isNaN(Date.parse(input.expectedUpdatedAt))
  ) {
    return {
      error: 'Recargá la página: no se sabe qué versión del embarque viste.',
    }
  }
  if (isEmptyGroupPatch(input.patch)) {
    return { error: 'No cambiaste nada.' }
  }
  const invalid = validatePatch(input.patch) ?? groupPatchDateError(input.patch)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('set_vehicle_shipment_transport', {
    p_reference: reference,
    p_patch: input.patch,
    p_expected_updated_at: input.expectedUpdatedAt,
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidateGroups()
  return { ok: true, written: data ?? 0 }
}

/**
 * Los ids de `vehicleIds` que de verdad están en el embarque `reference` para quien llama (la RLS
 * de `vehicle_transport` manda): una operación masiva no se aplica a un vehículo que la pantalla
 * mandó pero que ya salió del grupo o que no se ve.
 */
async function groupMembers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  reference: string,
  vehicleIds: readonly string[],
): Promise<Set<string>> {
  const key = shipmentGroupKey(reference)
  const { data } = await supabase
    .from('vehicle_transport')
    .select('vehicle_id, booking_reference')
    .in('vehicle_id', [...vehicleIds])
  return new Set(
    (data ?? [])
      .filter(
        (r) =>
          r.booking_reference != null &&
          shipmentGroupKey(r.booking_reference) === key,
      )
      .map((r) => r.vehicle_id),
  )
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
 * Prorratea un flete entre los vehículos del embarque: una fila de `vehicle_expenses` por vehículo,
 * misma moneda, tipo de cambio, categoría y proveedor para todas, monto individual según `rows`.
 * La nota (`freightNote`) deja dicho que vino de un prorrateo y de qué embarque: `vehicle_expenses`
 * no tiene una columna que lo ate al grupo, así que la nota es el único rastro.
 *
 * Cada vehículo tiene que estar en el embarque (se relee): si uno salió mientras tanto, no se
 * registra nada.
 */
export async function prorateShipmentGroupFreight(
  reference: string,
  fields: FreightFields,
  rows: FreightRow[],
): Promise<ActionResult> {
  const ref = cleanReference(reference)
  if (!ref) {
    return { error: 'El embarque no es válido. Recargá la página.' }
  }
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
  const expenseDate = fields.expenseDate || boliviaToday()

  if (rows.length === 0) {
    return { error: 'El embarque no tiene vehículos.' }
  }
  if (rows.some((r) => !UUID_RE.test(r.vehicleId))) {
    return { error: 'La selección no es válida. Recargá la página.' }
  }
  const total = rows.reduce((a, r) => a + r.amount, 0)
  if (rows.some((r) => !(r.amount > 0))) {
    return { error: 'Cada vehículo debe tener un monto mayor a cero.' }
  }
  if (Math.abs(total - fields.targetTotal) > 0.01) {
    return { error: 'La suma de los montos no coincide con el total.' }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const members = await groupMembers(
    supabase,
    ref,
    rows.map((r) => r.vehicleId),
  )
  if (rows.some((r) => !members.has(r.vehicleId))) {
    return {
      error:
        'Algún vehículo ya no está en este embarque. Recargá la página: no se registró nada.',
    }
  }

  const note = freightNote(ref, currency, total, rows.length)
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
  revalidateGroups()
  return { ok: true }
}

/**
 * Previsualiza un cambio de fase en lote SIN ejecutar nada, para los vehículos del embarque. El
 * cuerpo vive en `queries/bulk-transition#buildBulkTransitionPreview`, compartido con
 * declaraciones.
 */
export async function previewShipmentGroupTransition(
  vehicles: BulkTransitionVehicleInput[],
  toStateId: string,
): Promise<BulkTransitionPreviewRow[]> {
  const supabase = await createClient()
  return buildBulkTransitionPreview(supabase, vehicles, toStateId)
}

/**
 * Mueve de fase, vehículo por vehículo, por `change_vehicle_state()` (la única puerta: grafo,
 * roles, requisitos y esperas). Reporta el resultado de cada uno: el rechazo del servidor sigue
 * siendo la fuente de verdad aunque el preview haya dicho que sí. La guarda de concurrencia
 * (`concurrencyConflict`) es la de declaraciones.
 */
async function moveVehicles(
  vehicles: BulkTransitionApplyInput[],
  toStateId: string,
  note: string | null,
): Promise<BulkTransitionResultRow[]> {
  const supabase = await createClient()
  const results: BulkTransitionResultRow[] = []
  if (vehicles.length === 0) {
    return results
  }

  const [liveById, inScope] = await Promise.all([
    readLiveVehicleStates(
      supabase,
      vehicles.map((v) => v.id),
    ),
    readVehiclesInScope(
      supabase,
      vehicles.map((v) => v.id),
    ),
  ])

  for (const v of vehicles) {
    if (!inScope.has(v.id)) {
      results.push({
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        ok: false,
        error: OUT_OF_SCOPE_ERROR,
      })
      continue
    }
    const conflict = concurrencyConflict(liveById.get(v.id), v.fromStateId)
    if (conflict) {
      results.push({
        vehicleId: v.id,
        lot: v.lot,
        name: v.name,
        ok: false,
        error: conflict,
      })
      continue
    }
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
  revalidateGroups()
  return results
}

/** «Avanzar en lote» del embarque: los vehículos elegidos, a la fase elegida. */
export async function applyShipmentGroupTransition(
  vehicles: BulkTransitionApplyInput[],
  toStateId: string,
  note: string | null,
): Promise<BulkTransitionResultRow[]> {
  return moveVehicles(vehicles, toStateId, note)
}

/**
 * «Marcar llegó» del embarque (cierra H6): mueve de fase a los vehículos que llegaron, por
 * `change_vehicle_state()`, con la nota «Llegó en el embarque X, <fecha>» si la persona no escribió
 * otra. Los destinos que ofrece la pantalla son sólo los que el grafo deja ir desde las fases de
 * esos vehículos (`offeredTargetStates`); la RPC vuelve a validar uno por uno.
 */
export async function applyShipmentGroupArrival(
  reference: string,
  vehicles: BulkTransitionApplyInput[],
  toStateId: string,
  note: string | null,
): Promise<BulkTransitionResultRow[]> {
  const ref = cleanReference(reference)
  const clean = note?.trim().slice(0, MAX_NOTE) || null
  return moveVehicles(
    vehicles,
    toStateId,
    clean ?? (ref ? groupArrivalNote(ref, boliviaToday()) : null),
  )
}
