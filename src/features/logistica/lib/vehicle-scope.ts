import 'server-only'

import { cache } from 'react'
import { getRealPermissions } from '@/features/auth/lib/permissions'
import type { createClient } from '@/lib/supabase/server'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * Las dos relaciones que sirven el tablero, la lista y las carpetas.
 * `logistics_vehicles_scoped` es la MISMA vista con el recorte del asesor ya
 * aplicado en SQL (migración `20260823120000`).
 *
 * ⚠ Las dos tienen que proyectar las mismas columnas: cuando el nombre de
 * relación es una unión de literales (`from(cond ? 'a' : 'b')`), `postgrest-js`
 * resuelve el `select` contra la UNIÓN de los dos `Row`, así que una columna
 * que exista en una sola envenena el tipo de la fila. Es un cable trampa útil
 * —`pnpm typecheck` falla si divergen— pero el mensaje culpa a la vista
 * equivocada; si aparece, mirar primero la migración.
 */
export type LogisticsVehiclesRelation =
  'logistics_vehicles' | 'logistics_vehicles_scoped'

/**
 * El alcance, en un solo lugar: **por clave**, no por rol. Desde el paso que
 * abre Logística por clave (H11, `20261005200000`) a la sección entra un rol
 * adicional sobre un asesor, y lo que decide «propios o todos» es
 * `logistics.read.all` —la misma clave que miran la RLS (`can_access_vehicle_logistics`)
 * y `logistics_chain_scope`—, no que su rol base sea `'advisor'`. Antes un
 * aditivo con `read.all` quedaba recortado acá y no en las tablas.
 *
 * Contra los permisos REALES (`getRealPermissions()`), nunca contra la
 * perspectiva simulada: el recorte espeja lo que la base hace con el rol real
 * (ver README de `logistica`, «Alcance por vehículo»).
 */
export function logisticsRelationFor(
  readsAll: boolean,
): LogisticsVehiclesRelation {
  return readsAll ? 'logistics_vehicles' : 'logistics_vehicles_scoped'
}

/** ¿Quien mira ve la logística de todos? `cache()`: una consulta por request. */
export const getLogisticsReadsAll = cache(async (): Promise<boolean> => {
  const permissions = await getRealPermissions()
  return permissions.has('logistics.read.all')
})

/** La relación de quien mira (ver `logisticsRelationFor`). */
export async function getLogisticsVehiclesRelation(): Promise<LogisticsVehiclesRelation> {
  return logisticsRelationFor(await getLogisticsReadsAll())
}

export interface AdvisorVehicleScope {
  /** De qué relación leer. */
  relation: LogisticsVehiclesRelation
  /** false solo si el asesor no tiene NINGÚN vehículo accesible (sin leads
   *  propios ni vehículos registrados por él) — distingue "sin acceso" de
   *  "sin vehículos en esta fase/página todavía". Sin filtrar por fase ni por
   *  el resto de los filtros activos: es "¿tiene algo, alguna vez?", no
   *  "¿tiene algo con estos filtros?". */
  hasAnyAccessibleVehicle: boolean
}

/**
 * Alcance de un asesor sobre vehículos de logística.
 *
 * **Antes armaba un `.or()` en TypeScript** con todos los ids de sus leads y de
 * sus vínculos. Sin cota: medido contra este stack, 218 uuids ya devuelven
 * `414 URI Too Long` — el asesor no veía una lista corta, veía el tablero
 * vacío. Y las dos lecturas que alimentaban ese filtro tampoco paginaban, así
 * que por encima de `db-max-rows` perdía vehículos sin ningún error. Hoy el
 * mismo predicado vive en la vista `logistics_vehicles_scoped`
 * (`20260823120000`), que lo resuelve en SQL bajo la RLS del que consulta: la
 * request pasa a ser de tamaño constante y esta función solo elige relación.
 *
 * **La regla no cambió.** El recorte sigue resuelto contra el rol REAL del
 * caller (`requireProfile()`), nunca contra la perspectiva simulada —
 * perspective-blind a propósito, mismo criterio que `can_access_vehicle_logistics()`
 * en SQL, que tampoco mira la perspectiva (ver README de `logistica`, "Alcance
 * por vehículo"). Si ese criterio cambia alguna vez, es una decisión de
 * perspectiva a nivel de proyecto, no un parche acá. Por eso mismo la vista no
 * lleva ninguna cláusula de rol: la decisión admin/owner vs. asesor se queda
 * acá arriba, en TypeScript.
 *
 * No recibe el id del asesor: `auth.uid()` lo resuelve la vista, y es el mismo
 * valor que `profile.id` (`getCurrentProfile()` busca el perfil por `user.id`).
 * Con `logistics.read.all` no consulta nada: devuelve la relación base.
 */
export async function getAdvisorVehicleScope(
  supabase: SupabaseServerClient,
): Promise<AdvisorVehicleScope> {
  const relation = await getLogisticsVehiclesRelation()
  if (relation === 'logistics_vehicles') {
    return { relation, hasAnyAccessibleVehicle: true }
  }

  // `limit(1)` y no `count: 'exact'`: la pregunta es "¿existe alguno?", y un
  // count exacto obliga a evaluar el predicado sobre la tabla entera para
  // devolver un número que nadie usa.
  const { data } = await supabase
    .from(relation)
    .select('id')
    .is('deleted_at', null)
    .limit(1)

  return { relation, hasAnyAccessibleVehicle: (data ?? []).length > 0 }
}
