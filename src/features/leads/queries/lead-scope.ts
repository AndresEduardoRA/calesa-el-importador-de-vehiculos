import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { LEAD_FILTER_PARAMS } from '@/features/leads/lib/leads-filter-schema'
import type { FilterSearchParams } from '@/lib/filter-params'

/**
 * Tamaño de bloque de la paginación defensiva. Coincide con el `max-rows` por
 * defecto de PostgREST (1000): pedir más en un solo viaje no devuelve más.
 */
const SCOPE_PAGE_SIZE = 1000

/**
 * Acumula en `into` los `lead_id` de una consulta paginada por bloques hasta
 * que un bloque devuelve menos filas que el tamaño de bloque.
 *
 * Sin esto, un asesor con más leads que el `max-rows` de PostgREST recibiría
 * un set truncado **sin error**, y el `.in('id', …)` de `getLeadsList` le
 * escondería leads propios de forma silenciosa.
 *
 * Un fallo corta el barrido y deja el set incompleto: se falla cerrado (el
 * asesor ve menos, nunca más), pero queda registrado — mismo patrón de
 * `console.error('[leads] …')` que el filtro por etiqueta de `leads-list.ts`.
 */
async function collectLeadIds(
  label: string,
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: { lead_id: string | null }[] | null
    error: { message: string } | null
  }>,
  into: Set<string>,
): Promise<void> {
  for (let from = 0; ; from += SCOPE_PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + SCOPE_PAGE_SIZE - 1)
    if (error) {
      console.error(`[leads] ámbito del asesor: fallo leyendo ${label}`, error)
      return
    }
    const rows = data ?? []
    for (const row of rows) {
      if (row.lead_id != null) {
        into.add(row.lead_id)
      }
    }
    if (rows.length < SCOPE_PAGE_SIZE) {
      return
    }
  }
}

/**
 * Ids de los leads que le **pertenecen** a `advisorId`: los que creó
 * (`leads.created_by`) o los que tiene asignados con acceso vigente
 * (`lead_advisors` sin `revoked_at`).
 *
 * Es exactamente la política RLS `"leads: leer"` **sin** el bypass de
 * admin/owner — el mismo criterio que ya aplica `getAdvisorReminders` a los
 * eventos. Existe porque ese bypass mira `profiles.role` (el rol REAL, vía
 * `get_my_role()`) y no sabe nada de la perspectiva simulada: la cookie de
 * `getPerspective()` no viaja a la BD y no puede hacerlo, el JWT es el mismo.
 * Sin este filtro, un admin simulando asesor sigue recibiendo todos los leads.
 *
 * Consultar `created_by` además de `lead_advisors` es defensa en profundidad:
 * el trigger `trg_create_lead_owner_advisor` ya inserta la fila del creador,
 * así que en la práctica el segundo conjunto está contenido en el primero.
 *
 * `leadId` acota ambas consultas a un solo lead (caso detalle): devuelve
 * `[leadId]` o vacío, sin traer el universo entero. Es la misma regla, no una
 * segunda implementación.
 *
 * 🔴 **No usar la forma sin `leadId` para armar un `.in('id', …)`.** Ese era el
 * uso original (listado y tablero) y rompió en prod el 2026-10-12: con 628
 * leads, la URL de PostgREST medía ~24,5 KB, el gateway respondía `400` y el
 * listado —que no miraba el `error`— pintaba «Sin leads». Lo dejó de usar
 * cualquier listado: el ámbito viaja como predicado (`ownedLeadsOrFilter`) y
 * lo evalúa la base. Acá queda para el caso de UN lead (`canWriteLead`, el
 * detalle), donde el resultado es `[leadId]` o vacío.
 */
export async function getOwnedLeadIds(
  advisorId: string,
  leadId?: string,
): Promise<string[]> {
  const supabase = await createClient()
  const ids = new Set<string>()

  await Promise.all([
    collectLeadIds(
      'lead_advisors',
      (from, to) => {
        const q = supabase
          .from('lead_advisors')
          .select('lead_id')
          .eq('advisor_id', advisorId)
          .is('revoked_at', null)
        return (leadId != null ? q.eq('lead_id', leadId) : q).range(from, to)
      },
      ids,
    ),
    collectLeadIds(
      'leads_safe (created_by)',
      (from, to) => {
        // Alias `lead_id:id` para que ambas fuentes compartan la misma forma
        // de fila y el barrido sea uno solo.
        const q = supabase
          .from('leads_safe')
          .select('lead_id:id')
          .eq('created_by', advisorId)
        return (leadId != null ? q.eq('id', leadId) : q).range(from, to)
      },
      ids,
    ),
  ])

  return [...ids]
}

/**
 * Espejo de `can_write_lead()` para las server actions: no tienen la fila del
 * lead a mano (solo un id), así que no pueden reusar el idioma barato
 * `phone_visible || created_by === profile.id` que usan las páginas que ya
 * cargaron esa fila. Único punto de verdad para "es mío" a nivel de action —
 * todo lo que gatea una escritura sobre un lead concreto lo consume acá en
 * vez de reimplementar el predicado.
 */
export async function canWriteLead(
  profileId: string,
  leadId: string,
): Promise<boolean> {
  const ids = await getOwnedLeadIds(profileId, leadId)
  return ids.length > 0
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * El ámbito de `getOwnedLeadIds` como **predicado** de PostgREST sobre
 * `leads_safe`, para `.or(…)` (o `.or(…, { referencedTable })` sobre un
 * `leads_safe` embebido). Tamaño fijo: no crece con la cantidad de leads, que
 * es justo lo que rompió el `.in('id', …)` anterior (ver `getOwnedLeadIds`).
 *
 * Misma regla, sin segunda implementación:
 * - `phone_visible` es, en la vista, `EXISTS lead_advisors` vigente para
 *   `auth.uid()` — la rama `lead_advisors` de `getOwnedLeadIds`.
 * - `created_by.eq.<id>` es su rama `created_by`.
 *
 * ⚠️ `phone_visible` se evalúa contra `auth.uid()`, no contra `advisorScopeId`.
 * Coinciden siempre porque `resolveAdvisorScopeId` sólo devuelve el id del
 * propio llamante (o `null`); si algún día pudiera devolver el de OTRA persona,
 * este predicado dejaría de ser correcto. Lo fija `lead-scope.test.ts`.
 *
 * Valida el uuid porque se interpola en el texto del filtro.
 */
export function ownedLeadsOrFilter(advisorScopeId: string): string {
  if (!UUID_RE.test(advisorScopeId)) {
    throw new Error('[leads] ámbito del asesor: id inválido')
  }
  return `phone_visible.is.true,created_by.eq.${advisorScopeId}`
}

/** Ámbito de lectura del listado de leads, derivado siempre en el servidor. */
export interface LeadsListScope {
  profileId: string
  isAdmin: boolean
  advisorScopeId: string | null
}

/**
 * Ámbito final a partir de rol + preferencia («solo los míos», admin/owner).
 *
 * Nunca amplía a un no-admin: un asesor —real o con perspectiva simulada—
 * siempre recibe su propio id, escriba o no el param a mano en la URL. El
 * ternario solo decide si el ADMIN/OWNER se acota o no; `mineOnly` es la
 * única rama que puede cambiar el resultado, y solo achica, nunca ensancha.
 */
export function resolveAdvisorScopeId(
  profileId: string,
  isAdmin: boolean,
  mineOnly: boolean,
): string | null {
  if (!isAdmin) {
    return profileId
  }
  return mineOnly ? profileId : null
}

/**
 * Quién consulta y hasta dónde llega, para el listado de `/leads`.
 *
 * Lo comparten la página, las server actions que traen los lotes siguientes
 * y el buscador global: el cliente pide un número de lote (o un término) y
 * nada más. Si `isAdmin`/`advisorScopeId` viajaran desde el browser, un
 * asesor podría pedirse el listado completo — la RLS no lo frenaría, porque
 * su bypass mira el rol REAL (`get_my_role()`) y la perspectiva simulada ni
 * siquiera llega a la BD.
 *
 * `searchParams` solo se usa para leer `?solo_mios=` (toggle admin/owner de
 * "ver todos" vs "ver solo lo mío", mismo criterio que ya aplica
 * `getOwnedLeadIds` a un asesor). Un llamante sin ese param en su URL (el
 * buscador global) pasa `{}`.
 */
export async function getLeadsListScope(
  searchParams: FilterSearchParams,
): Promise<LeadsListScope> {
  // Independientes entre sí: en serie agregaban un viaje de ida y vuelta.
  const [profile, { role }] = await Promise.all([
    requireProfile(),
    getPerspective(),
  ])
  const isAdmin = role === 'admin' || role === 'owner'
  const mineOnly = searchParams[LEAD_FILTER_PARAMS.mineOnly] === '1'
  return {
    profileId: profile.id,
    isAdmin,
    advisorScopeId: resolveAdvisorScopeId(profile.id, isAdmin, mineOnly),
  }
}
