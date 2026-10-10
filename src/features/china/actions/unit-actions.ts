'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { conflictFlag } from '@/lib/db-conflict'
import {
  denyUnlessCanAdvanceChina,
  denyUnlessCanWriteChina,
} from '../queries/china-permissions'
import { toMoveOutcomes } from '../lib/batch-move'
import type { ChinaActionResult, MoveChinaUnitsResult } from '../types'

/** Tope de unidades por lote: lo que una persona selecciona a mano en una hoja. */
const MAX_BATCH = 200
const MAX_NOTE = 1000
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function revalidateChina(unitId?: string) {
  revalidatePath('/china')
  if (unitId) {
    revalidatePath(`/china/unidades/${unitId}`)
  } else {
    revalidatePath('/china/unidades/[id]', 'page')
  }
}

/**
 * Mueve varias unidades a una misma fase, **unidad por unidad** (`change_china_units_state`): cada
 * una corre en su propio sub-bloque, así que las que fallan —sin transición, sin un requisito, con
 * un rol que no alcanza, o movidas por otra persona (PT409)— no frenan a las demás, y la RPC
 * devuelve una fila por unidad con su SQLSTATE y su motivo.
 *
 * `expectedStateIds` es **paralelo** a `unitIds`: la fase en la que cada unidad estaba **cuando la
 * persona la vio** (el bloqueo optimista: si alguien la movió mientras tanto, la RPC no la mueve de
 * nuevo y devuelve PT409). Un fallo de la **llamada entera** (sin la clave, listas de otra longitud)
 * vuelve como `error` y ninguna se movió. Doble candado: el de afuera falla rápido y en castellano;
 * el de adentro es la RPC (`china.unit.advance`, 42501).
 */
export async function moveChinaUnitsToState(input: {
  unitIds: string[]
  toStateId: string
  note: string | null
  expectedStateIds: string[]
}): Promise<MoveChinaUnitsResult> {
  const denied = await denyUnlessCanAdvanceChina()
  if (denied) {
    return { error: denied }
  }

  const { unitIds, toStateId, expectedStateIds } = input
  if (unitIds.length === 0) {
    return { error: 'Elegí al menos una unidad.' }
  }
  if (unitIds.length > MAX_BATCH) {
    return { error: `Se pueden mover hasta ${MAX_BATCH} unidades por vez.` }
  }
  if (
    expectedStateIds.length !== unitIds.length ||
    ![...unitIds, ...expectedStateIds, toStateId].every((id) =>
      UUID_RE.test(id),
    )
  ) {
    return { error: 'La selección no es válida. Recargá la hoja.' }
  }
  const note = input.note?.trim().slice(0, MAX_NOTE) || null

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('change_china_units_state', {
    p_unit_ids: unitIds,
    p_to_state_id: toStateId,
    p_expected_state_ids: expectedStateIds,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateChina()
  return { outcomes: toMoveOutcomes(data ?? []) }
}

/**
 * Mueve **una** unidad de fase (`change_china_unit_state`), con su nota, desde la ficha. La fase no
 * se cambia editando un campo: ésta es la única puerta, y la base evalúa transición, roles de la
 * fase y requisitos. Si la fase destino pide algo que falta, el error vuelve con **el motivo de la
 * base** («Faltan datos obligatorios para «X»: VIN…») para mostrarlo tal cual.
 *
 * `expectedStateId` es la fase en la que la persona vio la unidad: si otra la movió mientras tanto,
 * la base da PT409 y vuelve `conflict: true` (se reconoce por el código, no por el texto).
 */
export async function moveChinaUnit(input: {
  unitId: string
  toStateId: string
  expectedStateId: string
  note: string | null
}): Promise<ChinaActionResult> {
  const denied = await denyUnlessCanAdvanceChina()
  if (denied) {
    return { error: denied }
  }
  if (
    ![input.unitId, input.toStateId, input.expectedStateId].every((id) =>
      UUID_RE.test(id),
    )
  ) {
    return { error: 'El movimiento no es válido. Recargá la página.' }
  }
  const note = input.note?.trim().slice(0, MAX_NOTE) || null

  const supabase = await createClient()
  const { error } = await supabase.rpc('change_china_unit_state', {
    p_unit_id: input.unitId,
    p_to_state_id: input.toStateId,
    p_expected_state_id: input.expectedStateId,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidateChina(input.unitId)
  return { ok: true }
}

function text(value: string | null | undefined): string | null {
  const t = value?.trim()
  return t ? t : null
}

/**
 * Edita los datos propios de la unidad: VIN, cliente (nombre y celular) y notas. El modelo, la venta
 * y la fase no se tocan por acá (sin `GRANT UPDATE` por columna). El candado de verdad es la RLS
 * (`china.unit.write`).
 */
export async function saveChinaUnitData(
  unitId: string,
  input: {
    vin: string | null
    clientName: string
    clientPhone: string | null
    notes: string | null
  },
): Promise<ChinaActionResult> {
  const denied = await denyUnlessCanWriteChina()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(unitId)) {
    return { error: 'La unidad no es válida. Recargá la página.' }
  }
  const clientName = text(input.clientName)
  if (!clientName) {
    return { error: 'La unidad necesita el nombre de su cliente.' }
  }
  if (clientName.length > 200) {
    return {
      error:
        'El nombre del cliente es demasiado largo (máximo 200 caracteres).',
    }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('china_units')
    .update({
      vin: text(input.vin),
      client_name: clientName,
      client_phone: text(input.clientPhone),
      notes: text(input.notes),
      updated_by: user.id,
    })
    .eq('id', unitId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if ((data ?? []).length === 0) {
    return {
      error:
        'No se pudo guardar: la unidad no existe o no tenés permiso para editarla.',
    }
  }

  revalidateChina(unitId)
  return { ok: true }
}

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

/**
 * Alta o edición del transporte de la unidad (`china_unit_transport`, 1:1, PK = `unit_id`). La fila
 * nace en la primera edición, como la de un vehículo. Se hace en dos pasos (primero el `UPDATE`, y
 * si no tocó ninguna fila el `INSERT`) en vez de un `upsert`: el `UPDATE` por columna no incluye la
 * PK, y un `ON CONFLICT … SET unit_id = …` pediría un privilegio que no se da. La RLS
 * (`china.unit.write`) es el candado real; esto sólo da un mensaje legible para las fechas invertidas.
 */
export async function upsertChinaUnitTransport(
  unitId: string,
  formData: FormData,
): Promise<ChinaActionResult> {
  const denied = await denyUnlessCanWriteChina()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(unitId)) {
    return { error: 'La unidad no es válida. Recargá la página.' }
  }
  const departedAt = s(formData.get('departed_at'))
  const eta = s(formData.get('eta'))
  if (departedAt && eta && eta < departedAt) {
    return { error: 'La llegada estimada no puede ser anterior a la salida.' }
  }
  const ids = [
    s(formData.get('carrier_company_id')),
    s(formData.get('origin_port_id')),
    s(formData.get('destination_port_id')),
  ]
  if (ids.some((id) => id != null && !UUID_RE.test(id))) {
    return { error: 'La selección no es válida. Recargá la página.' }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const fields = {
    carrier_company_id: ids[0] ?? null,
    origin_port_id: ids[1] ?? null,
    destination_port_id: ids[2] ?? null,
    container_number: s(formData.get('container_number')),
    booking_reference: s(formData.get('booking_reference')),
    departed_at: departedAt,
    eta,
    notes: s(formData.get('notes')),
    updated_by: user.id,
  }

  const updated = await supabase
    .from('china_unit_transport')
    .update(fields)
    .eq('unit_id', unitId)
    .select('unit_id')
  if (updated.error) {
    return { error: updated.error.message }
  }
  if ((updated.data ?? []).length === 0) {
    const inserted = await supabase
      .from('china_unit_transport')
      .insert({ unit_id: unitId, ...fields })
    if (inserted.error) {
      return { error: inserted.error.message }
    }
  }

  revalidateChina(unitId)
  return { ok: true }
}

/**
 * Borra una unidad (`delete_china_unit`): sólo una que no se movió (su historial es el de su alta)
 * y, desde C5 y C6, sin documentos ni proyecto de repuestos. Le devuelve su lugar a la venta. Si la
 * base la rechaza, el motivo vuelve tal cual.
 */
export async function deleteChinaUnit(
  unitId: string,
): Promise<ChinaActionResult> {
  const denied = await denyUnlessCanWriteChina()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(unitId)) {
    return { error: 'La unidad no es válida. Recargá la página.' }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_china_unit', { p_id: unitId })
  if (error) {
    return { error: error.message }
  }
  revalidateChina()
  revalidatePath('/cotizaciones')
  return { ok: true }
}
