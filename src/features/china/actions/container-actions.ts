'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import {
  denyUnlessCanAdvanceChina,
  denyUnlessCanEditChinaContainers,
} from '../queries/china-permissions'
import { toMoveOutcomes } from '../lib/batch-move'
import {
  CONTAINER_TRANSPORT_FIELDS,
  isEmptyPatch,
  patchDateError,
  type ContainerTransportPatch,
} from '../lib/container-transport'
import type {
  ConfirmContainerArrivalResult,
  SaveContainerTransportResult,
} from '../types'

/** Tope de unidades por contenedor: lo que cabe en una hoja de llegada. */
const MAX_UNITS = 200
const MAX_NOTE = 1000
const MAX_TEXT = 200
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function revalidateContainers() {
  revalidatePath('/china/contenedores')
  revalidatePath('/china')
  revalidatePath('/china/unidades/[id]', 'page')
}

/**
 * «Marcar llegó» de un contenedor (`/china/contenedores`, C4): mueve **por lote** las unidades que
 * llegaron a la fase que eligió la persona (`change_china_units_state`, la misma RPC del lote de
 * `/china`), cada una con la misma nota en su historial («Llegó en contenedor X, <fecha>», editable
 * antes de confirmar). Las que **no** llegaron no se tocan: quedan donde están.
 *
 * El resultado se informa **unidad por unidad**: cada una corre en su propio sub-bloque, así que
 * las que fallan —sin transición, falta un requisito, un rol que no alcanza o la movió otra persona
 * (PT409)— no frenan a las demás, y el motivo de cada una es el de la base. `expectedStateId` de
 * cada una es la fase en la que la persona la vio.
 *
 * Mover pide `china.unit.advance` (la RPC lo vuelve a exigir, 42501).
 */
export async function confirmChinaContainerArrival(input: {
  toStateId: string
  note: string | null
  move: { unitId: string; expectedStateId: string }[]
}): Promise<ConfirmContainerArrivalResult> {
  const denied = await denyUnlessCanAdvanceChina()
  if (denied) {
    return { error: denied }
  }

  if (input.move.length === 0) {
    return { error: 'Marcá al menos una unidad que llegó.' }
  }
  if (input.move.length > MAX_UNITS) {
    return {
      error: `Se pueden confirmar hasta ${MAX_UNITS} unidades por vez.`,
    }
  }
  if (
    !UUID_RE.test(input.toStateId) ||
    !input.move.every(
      (m) => UUID_RE.test(m.unitId) && UUID_RE.test(m.expectedStateId),
    )
  ) {
    return { error: 'La selección no es válida. Recargá la hoja.' }
  }
  const note = input.note?.trim().slice(0, MAX_NOTE) || null

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('change_china_units_state', {
    p_unit_ids: input.move.map((m) => m.unitId),
    p_to_state_id: input.toStateId,
    p_expected_state_ids: input.move.map((m) => m.expectedStateId),
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateContainers()
  return { outcomes: toMoveOutcomes(data ?? []) }
}

/** Sólo las claves que la base acepta por contenedor, con el valor de la forma que corresponde. */
function validatePatch(patch: ContainerTransportPatch): string | null {
  const allowed = new Set<string>(CONTAINER_TRANSPORT_FIELDS.map((f) => f.key))
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.has(key)) {
      return 'El cambio no es válido. Recargá la hoja.'
    }
    if (value === null) {
      continue
    }
    if (typeof value !== 'string') {
      return 'El cambio no es válido. Recargá la hoja.'
    }
    if (key.endsWith('_id') && !UUID_RE.test(value)) {
      return 'La selección no es válida. Recargá la hoja.'
    }
    if ((key === 'departed_at' || key === 'eta') && !ISO_DAY_RE.test(value)) {
      return 'Una fecha no es válida.'
    }
    if (key === 'booking_reference' && value.length > MAX_TEXT) {
      return `La referencia es demasiado larga (máximo ${MAX_TEXT} caracteres).`
    }
  }
  return null
}

/**
 * Edita el transporte de un contenedor (`set_china_container_transport`, C4): naviera, puertos,
 * referencia y fechas, **en todas las unidades en curso** del contenedor, en una transacción y con
 * una fila de auditoría por unidad. Una clave con `null` limpia el campo; una ausente no lo toca.
 *
 * `expectedUpdatedAt` es la clave que devolvió la hoja (`last_updated_at`, el mayor `updated_at`
 * del grupo) y se manda **tal cual**, sin pasarla por `Date` (se perderían los microsegundos y una
 * edición sin conflicto daría `PT409`). Si alguien tocó una unidad mientras tanto, la base da
 * PT409, no escribe ninguna y vuelve `conflict: true` (se reconoce por el código, no por el texto).
 *
 * Doble candado: el de afuera falla rápido y en castellano (`china.unit.write` y `china.unit.read`);
 * el de adentro es la RPC.
 */
export async function saveChinaContainerTransport(input: {
  container: string
  patch: ContainerTransportPatch
  expectedUpdatedAt: string
}): Promise<SaveContainerTransportResult> {
  const denied = await denyUnlessCanEditChinaContainers()
  if (denied) {
    return { error: denied }
  }

  const container = input.container.trim()
  if (!container || container.length > MAX_TEXT) {
    return { error: 'El contenedor no es válido. Recargá la hoja.' }
  }
  if (
    !input.expectedUpdatedAt ||
    Number.isNaN(Date.parse(input.expectedUpdatedAt))
  ) {
    return {
      error: 'Recargá la hoja: no se sabe qué versión del contenedor viste.',
    }
  }
  if (isEmptyPatch(input.patch)) {
    return { error: 'No cambiaste nada.' }
  }
  const invalid = validatePatch(input.patch) ?? patchDateError(input.patch)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('set_china_container_transport', {
    p_container: container,
    p_patch: input.patch,
    p_expected_updated_at: input.expectedUpdatedAt,
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidateContainers()
  return { ok: true, written: data ?? 0 }
}
