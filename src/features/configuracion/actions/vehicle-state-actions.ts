'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanConfigStates } from '@/features/configuracion/queries/state-config-permissions'
import { num, s } from './form-helpers'

/**
 * Escrituras de la pantalla `/configuracion/flujos`.
 *
 * **Las cinco pasan por RPC, no por PostgREST.** No es preferencia de estilo:
 * la policy `"audit_logs: nadie inserta directo"` (`WITH CHECK (false)`)
 * rechaza cualquier `insert` del rol `authenticated`, que es con el que corre
 * una server action. Auditar desde acá es imposible, así que la mutación y su
 * fila de `audit_logs` viven juntas dentro de una función `SECURITY DEFINER`,
 * en la misma transacción — el mismo reparto que `role-actions.ts`.
 *
 * Acá no se replica ninguna regla del servidor: el gate (la clave
 * `logistics.state_config.write`, la misma que exigen las policies
 * `vehicle_states: owner CRUD` y `vehicle_state_transitions: owner CRUD` —
 * nombre viejo, ya no es sólo owner desde
 * `20260912110000_admin_vehicle_state_config_write.sql`) y las validaciones
 * viven en la BD y se aplican igual si alguien llama la RPC por fuera de
 * esta UI.
 *
 * Ver `supabase/migrations/20260907140001_config_vehicle_state_rpcs.sql` y
 * `20260912110000_admin_vehicle_state_config_write.sql` (admin igualado a
 * owner).
 *
 * **Por qué revalidan `('/', 'layout')` y no sólo su propia ruta.** Un estado
 * de vehículo no es dato de esta pantalla: `vehicle_states` lo leen ~30
 * archivos, casi todos en `features/logistica` (el tablero, la lista, los
 * filtros, el stepper del vehículo, Medición…), más `src/components/ui/
 * filter-bar.tsx` y la ficha de vehículo — repartidos entre los grupos de ruta
 * `(dashboard)` y `(logistica)`. Con `revalidatePath('/configuracion/flujos')`
 * a secas, renombrar una fase dejaba el nombre viejo en todas esas pantallas
 * hasta que alguien recargara a mano. Es el mismo caso y el mismo remedio que
 * `settings-actions.ts` ya documenta para el tipo de cambio y para el TTL de
 * "visto": el dato vive en todas las rutas, no en una página.
 */

/**
 * Invalida la pantalla propia **y** todo lo que lee `vehicle_states`. Las dos
 * llamadas hacen falta: `('/', 'layout')` no alcanza a la propia ruta con
 * `dynamic = 'force-dynamic'` de forma fiable, y la ruta propia sola no alcanza
 * a logística.
 */
function revalidateFlujos() {
  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
}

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
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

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

  revalidateFlujos()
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
    /**
     * "Jubilar" (`false`) / reactivar (`true`). Es el único camino de
     * escritura que `20260912110000` dejó pendiente a propósito para esta
     * columna; lo estrena `20260917100000_delete_vehicle_state_rpc.sql`, que
     * lo ofrece como alternativa cuando `deleteState` rechaza el borrado.
     */
    is_active?: boolean
  },
  /**
   * `updated_at` que el cliente tenía cuando dibujó el formulario. Si en la
   * base cambió, la RPC aborta con 40001 en vez de pisar el cambio ajeno: es
   * el caso de dos pestañas abiertas sobre la misma fase, donde el `onBlur`
   * del inspector reenvía el valor viejo. Omitirlo desactiva el chequeo.
   */
  expectedUpdatedAt?: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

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
    ...(expectedUpdatedAt !== undefined
      ? { p_expected_updated_at: expectedUpdatedAt }
      : {}),
    ...(patch.is_active !== undefined ? { p_is_active: patch.is_active } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Reordenar por arrastre. **Una llamada, una transacción, una fila de
 * auditoría** — no N `updateState`.
 *
 * Es el punto entero de que exista `reorder_vehicle_states`: arrastrar una fase
 * entre 24 mueve muchas a la vez, y hacerlo con `update_vehicle_state` serían N
 * transacciones (cada una con su ventana para que otro escriba en el medio), N
 * filas de auditoría por UN gesto del usuario, y un bloqueo optimista por fila
 * que no dice nada sobre lo único que importa acá: si la LISTA quedó vieja.
 *
 * `orderedIds` es el grupo que se arrastró, en su orden nuevo — la cadena, las
 * salidas o los jubilados, no las 24 fases. Que la lista sea parcial es el caso
 * normal: la RPC permuta los `sort_order` que esos ids ya ocupaban y no toca
 * ninguna fila de afuera.
 *
 * Acá no se valida nada de eso: los ids repetidos (23514), los inexistentes
 * (23503) y el permiso (42501) los decide la RPC, que se aplica igual si
 * alguien la llama por PostgREST salteándose esta UI. Ver el comentario de
 * archivo.
 */
export async function reorderStates(
  orderedIds: string[],
  /**
   * El `updated_at` más nuevo de las filas reordenadas, tal como el cliente las
   * vio (`expectedListVersion()` de `lib/state-reorder`). Es el bloqueo
   * optimista a nivel LISTA: si en la base cambió cualquiera de ellas, la RPC
   * aborta con 40001 en vez de pisar el arrastre ajeno. Omitirlo desactiva el
   * chequeo.
   */
  expectedUpdatedAt?: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('reorder_vehicle_states', {
    p_ids: orderedIds,
    ...(expectedUpdatedAt !== undefined
      ? { p_expected_updated_at: expectedUpdatedAt }
      : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * A diferencia de `updateState`, esta va **directo a la tabla**, sin pasar
 * por `update_vehicle_state`. No es un descuido: la RPC existe para que la
 * mutación y su fila de `audit_logs` viajen juntas en una transacción
 * `SECURITY DEFINER` (ver comentario de archivo), y estos tres campos no
 * tienen requisito de auditoría — la policy `"vehicle_states: owner CRUD"`
 * (`FOR ALL`, gateada por `has_permission('logistics.state_config.write')`
 * desde `20260912110000_admin_vehicle_state_config_write.sql`; el nombre
 * quedó del gate viejo) ya alcanza para el `UPDATE` completo de la fila.
 * Antes de "corregir" esto a la RPC, extenderla implicaría sumarle
 * parámetros que nadie audita.
 */
export async function updateStateClientVisibility(
  id: string,
  patch: {
    is_client_visible?: boolean
    client_label?: string | null
    client_description?: string | null
  },
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  // `.select()` + comprobar la fila NO es decorativo: la policy de escritura
  // es `"vehicle_states: owner CRUD"` (gateada por
  // `has_permission('logistics.state_config.write')`, hoy owner y admin) y
  // la de lectura es `USING (true)` — cualquier autenticado puede releer, así
  // que `!data` acá sólo puede significar que el UPDATE fue rechazado por
  // RLS, sin filas afectadas y sin error. Sin esto, alguien que pasa
  // `denyUnlessCanConfigStates()` pero perdió la clave entre medio (o la
  // regla cambia) vería "Guardado" sin que nada se guardara.
  const { data, error } = await supabase
    .from('vehicle_states')
    .update({
      ...(patch.is_client_visible !== undefined
        ? { is_client_visible: patch.is_client_visible }
        : {}),
      ...(patch.client_label !== undefined
        ? { client_label: patch.client_label }
        : {}),
      ...(patch.client_description !== undefined
        ? { client_description: patch.client_description }
        : {}),
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: no tenés permiso para editar la visibilidad de este estado.',
    }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * `vehicle_states.is_public_listing`: qué fases son **vitrina** del sitio
 * público.
 *
 * Mismo reparto que `updateStateClientVisibility`, y por las mismas dos
 * razones: va directo a la tabla (la policy `"vehicle_states: owner CRUD"`,
 * gateada por `has_permission('logistics.state_config.write')`, ya alcanza
 * para el `UPDATE` completo de la fila, y esta columna no tiene requisito de
 * auditoría que obligue a pasar por `update_vehicle_state`), y lleva
 * `.select()` + comprobar la fila porque la lectura es `USING (true)`: un
 * `UPDATE` rechazado por RLS vuelve sin error y sin filas, así que sin este
 * chequeo alguien que perdió la clave entre medio vería «Guardado» sin que
 * nada se hubiera guardado.
 *
 * Es una columna distinta de `is_client_visible` y no hay que confundirlas:
 * aquélla es el **portal del cliente** (una persona con su vehículo, que ya
 * compró); ésta es el **catálogo público** (`web.vehiculos_usa`, cualquier
 * anónimo). Una fase puede ser una y no la otra, y de hecho lo normal es que
 * casi ninguna sea vitrina: sólo las fases en las que un vehículo todavía se
 * puede vender.
 */
export async function updateStatePublicListing(
  id: string,
  isPublicListing: boolean,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('vehicle_states')
    .update({ is_public_listing: isPublicListing })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: no tenés permiso para editar la vitrina de este estado.',
    }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function addTransition(
  fromStateId: string,
  toStateId: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('add_vehicle_state_transition', {
    p_from_state_id: fromStateId,
    p_to_state_id: toStateId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removeTransition(
  id: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('remove_vehicle_state_transition', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Borrado real de una fase. Sólo se cumple si `delete_vehicle_state` (RPC)
 * confirma las cuatro condiciones de negocio (sin vehículos, sin
 * autoclasificación de subasta, sin historial, no inicial) — acá no se
 * replica ninguna, la RPC las reafirma igual si alguien la llama por fuera de
 * esta UI. `flujos-screen.tsx` calcula la vista previa del motivo con
 * `stateDeletionBlockers()` antes de llegar hasta acá, pero el rechazo real
 * (y su mensaje con el número concreto) siempre sale de la RPC.
 */
export async function deleteState(
  id: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('delete_vehicle_state', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}
