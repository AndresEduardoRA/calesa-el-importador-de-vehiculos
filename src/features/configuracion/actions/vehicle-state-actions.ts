'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { num, s } from './form-helpers'

/**
 * Escrituras de la pantalla `/configuracion/flujos`.
 *
 * **Las cuatro pasan por RPC, no por PostgREST.** No es preferencia de estilo:
 * la policy `"audit_logs: nadie inserta directo"` (`WITH CHECK (false)`)
 * rechaza cualquier `insert` del rol `authenticated`, que es con el que corre
 * una server action. Auditar desde acá es imposible, así que la mutación y su
 * fila de `audit_logs` viven juntas dentro de una función `SECURITY DEFINER`,
 * en la misma transacción — el mismo reparto que `role-actions.ts`.
 *
 * Acá no se replica ninguna regla del servidor: el gate (rol base `owner`, el
 * mismo que exigen las policies `vehicle_states: owner CRUD` y
 * `vehicle_state_transitions: owner CRUD`) y las validaciones viven en la BD y
 * se aplican igual si alguien llama la RPC por fuera de esta UI.
 *
 * Ver `supabase/migrations/20260907140001_config_vehicle_state_rpcs.sql`.
 */
export interface VehicleStateActionResult {
  ok?: boolean
  error?: string
}

/**
 * `FormData` se parsea acá porque es el borde del formulario; a la RPC van los
 * valores ya coercionados. Un `name` vacío lo rechaza la propia función con
 * `23514`, no el `NOT NULL` de la tabla.
 */
export async function createState(
  formData: FormData,
): Promise<VehicleStateActionResult> {
  const supabase = await createClient()

  const color = s(formData.get('color'))
  const description = s(formData.get('description'))

  const { error } = await supabase.rpc('create_vehicle_state', {
    p_name: s(formData.get('name')) ?? '',
    // Spreads condicionales por `exactOptionalPropertyTypes`: omitir el
    // parámetro deja que Postgres aplique su DEFAULT, que es justo lo que
    // queremos (color → '#6b7280', description → NULL).
    ...(color ? { p_color: color } : {}),
    ...(description ? { p_description: description } : {}),
    p_is_initial: formData.get('is_initial') === 'on',
    p_is_final: formData.get('is_final') === 'on',
    p_sort_order: num(formData.get('sort_order')),
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/configuracion/flujos')
  return { ok: true }
}

/**
 * El patch es parcial y **cada campo viaja como parámetro propio**: es la
 * allowlist en runtime que la versión anterior no tenía (mandaba al `.update()`
 * el objeto tal cual venía del cliente, con el tipo como única barrera, que es
 * compile-time). `undefined` → `null` → la RPC lo lee como "no lo toques".
 */
export async function updateState(
  id: string,
  patch: {
    name?: string
    color?: string
    is_initial?: boolean
    is_final?: boolean
    sort_order?: number
  },
): Promise<VehicleStateActionResult> {
  const supabase = await createClient()

  const { error } = await supabase.rpc('update_vehicle_state', {
    p_id: id,
    // La condición es `!== undefined`, no la verdad del valor: `is_final:
    // false` y `sort_order: 0` son ediciones reales y tienen que viajar. Un
    // parámetro omitido cae en el DEFAULT NULL de la RPC, que significa "no lo
    // toques".
    ...(patch.name !== undefined ? { p_name: patch.name } : {}),
    ...(patch.color !== undefined ? { p_color: patch.color } : {}),
    ...(patch.is_initial !== undefined
      ? { p_is_initial: patch.is_initial }
      : {}),
    ...(patch.is_final !== undefined ? { p_is_final: patch.is_final } : {}),
    ...(patch.sort_order !== undefined
      ? { p_sort_order: patch.sort_order }
      : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/configuracion/flujos')
  return { ok: true }
}

export async function addTransition(
  fromStateId: string,
  toStateId: string,
): Promise<VehicleStateActionResult> {
  const supabase = await createClient()

  const { error } = await supabase.rpc('add_vehicle_state_transition', {
    p_from_state_id: fromStateId,
    p_to_state_id: toStateId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/configuracion/flujos')
  return { ok: true }
}

export async function removeTransition(
  id: string,
): Promise<VehicleStateActionResult> {
  const supabase = await createClient()

  const { error } = await supabase.rpc('remove_vehicle_state_transition', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidatePath('/configuracion/flujos')
  return { ok: true }
}
