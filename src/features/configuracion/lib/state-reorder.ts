/**
 * El lado cliente del reordenamiento de fases por arrastre.
 *
 * **La escritura autoritativa es `reorder_vehicle_states`**
 * (`supabase/migrations/20260915140000_reorder_vehicle_states.sql`), que hace
 * la permutación en una transacción, la audita y la gatea. Esto de acá es el
 * mismo cálculo, en puro, para que la lista pueda repintarse apenas se suelta
 * el ítem sin esperar el viaje al servidor, y para que
 * `state-reorder.sql-parity.test.ts` pueda fijar los dos contra el catálogo:
 * si un día divergen, el arrastre mostraría un orden y la base guardaría otro.
 *
 * LA REGLA, EN UNA LÍNEA: los ids reciben, en el orden pedido, los `sort_order`
 * que ESE MISMO conjunto ya ocupaba. No se renumera a 0,1,2… ni se reparten
 * huecos nuevos. El porqué está en la cabecera de la migración y se resume así:
 * la pantalla arrastra UNO de los tres grupos de `buildFlowModel()` (cadena,
 * salidas, jubilados), pero los tres comparten una sola secuencia de
 * `sort_order` y están entrelazados —«Subasta perdida» vive en 35, entre las
 * fases 34 y 36 de la cadena—, así que renumerar el grupo arrastrado correría
 * de lugar, en silencio, a todo lo que nadie tocó.
 */

/** Lo mínimo que una fase necesita exponer para entrar en un arrastre. */
export interface ReorderableState {
  id: string
  sort_order: number
  updated_at: string
}

export type ReorderResult =
  | { ok: true; changes: { id: string; sortOrder: number }[] }
  | { ok: false; error: string }

/**
 * `sort_order` que le toca a cada id, en el orden pedido. Devuelve **sólo las
 * filas que cambian**, igual que el `where vs.sort_order is distinct from …`
 * de la RPC: soltar el ítem donde estaba no es un cambio y no tiene que
 * disparar ni un repintado ni una fila de auditoría.
 *
 * `rows` es el grupo tal como se está mostrando; `orderedIds` es ese mismo
 * grupo en el orden nuevo (lo que deja `useReorderableList`). Que `orderedIds`
 * no incluya las 24 fases es lo normal, no un error: se arrastra dentro de un
 * grupo.
 *
 * Los dos rechazos son los mismos que los de la RPC, y por las mismas razones:
 * un id repetido no define una permutación (una fase se quedaría sin lugar y
 * otra ocuparía dos), y un id que no está en `rows` no tiene hueco que ocupar.
 */
export function reorderToSlots(
  rows: readonly ReorderableState[],
  orderedIds: readonly string[],
): ReorderResult {
  if (orderedIds.length < 2) {
    return { ok: true, changes: [] }
  }

  if (new Set(orderedIds).size !== orderedIds.length) {
    return {
      ok: false,
      error: 'La lista de fases a reordenar tiene ids repetidos.',
    }
  }

  const byId = new Map(rows.map((r) => [r.id, r]))
  const picked: ReorderableState[] = []
  for (const id of orderedIds) {
    const row = byId.get(id)
    if (!row) {
      return { ok: false, error: `La fase ${id} no existe.` }
    }
    picked.push(row)
  }

  // Los huecos que el conjunto ya ocupa, ordenados. El desempate por `id`
  // replica el `row_number() over (order by sort_order, id)` de la RPC: hoy no
  // hay empates, pero `sort_order` no tiene UNIQUE y el orden tiene que ser el
  // mismo de los dos lados aunque los haya.
  const slots = picked
    .map((r) => ({ sortOrder: r.sort_order, id: r.id }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .map((s) => s.sortOrder)

  const changes: { id: string; sortOrder: number }[] = []
  orderedIds.forEach((id, i) => {
    const sortOrder = slots[i] as number
    if (byId.get(id)?.sort_order !== sortOrder) {
      changes.push({ id, sortOrder })
    }
  })

  return { ok: true, changes }
}

/**
 * El «esperado» que viaja a la RPC: el `updated_at` más nuevo de las filas que
 * se reordenan, tal como el cliente las vio.
 *
 * Es el análogo a nivel LISTA del `p_expected_updated_at` de una sola fila que
 * ya usa el inspector. Cualquier escritura sobre cualquiera de esas filas mueve
 * este máximo (vía `trg_vehicle_states_upd`), así que un solo escalar alcanza
 * para detectar que la lista quedó vieja.
 *
 * Compara por instante y no por texto: dos `timestamptz` con offsets distintos
 * ordenan mal como strings, y lo que vuelve de PostgREST es texto.
 */
export function expectedListVersion(
  rows: readonly ReorderableState[],
): string | undefined {
  let best: string | undefined
  let bestMs = -Infinity
  for (const row of rows) {
    const ms = Date.parse(row.updated_at)
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms
      best = row.updated_at
    }
  }
  return best
}
