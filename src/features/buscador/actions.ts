'use server'

import { getLeadsListScope } from '@/features/leads/queries/lead-scope'
import { normalizeSearchTerm } from '@/features/buscador/lib/search-term'
import {
  EMPTY_GLOBAL_SEARCH,
  getGlobalSearchResults,
} from '@/features/buscador/queries/global-search'
import type { GlobalSearchResult } from '@/features/buscador/types'

/**
 * Punto de entrada del buscador global.
 *
 * **El término viaja en el cuerpo de un POST y nunca en la URL.** Es una
 * excepción explícita a la regla del repo de que el estado de filtros vive en la
 * URL con nuqs: esa regla existe para que un
 * enlace reproduzca una pantalla, y acá el «enlace» sería un nombre y apellido
 * completos en el historial del navegador, en el `Referer` de cada imagen de
 * resultado y en el access log de cualquier proxy en el medio. Las server
 * actions de Next son POST, así que el panel puede ser un overlay sin ruta
 * propia con el término en `useState`.
 *
 * **El término no se loguea nunca.** Ni acá, ni en `audit_logs`, ni en los
 * `console.error` de la capa de consulta. Un log de términos es una base de
 * datos de «qué teléfono estuvo tratando de encontrar cada asesor», que es peor
 * que la fuga que se está evitando.
 *
 * **El ámbito se deriva en el servidor**, igual que en `loadMoreLeads`: si
 * `ownOnly` viajara desde el browser, un asesor podría pedirse el listado
 * completo. La RLS no lo frenaría por sí sola en el caso del admin simulando,
 * porque su bypass mira el rol REAL (`get_my_role()`) y la cookie de
 * perspectiva ni siquiera llega a la BD. `includeInactive` (archivados del
 * catálogo China) se deriva del mismo `advisorScopeId`, en sentido opuesto:
 * también viajaría de más si el browser lo pidiera, y tampoco alcanzaría por
 * sí solo como gate — eso lo exige `get_my_role()` dentro de la propia RPC.
 *
 * ⚠️ Next encola las server actions concurrentes de una misma página, así que
 * las pulsaciones se sirven de a una. Con el debounce de 250 ms de la fase de
 * UI alcanza; lo que esa fase **sí** tiene que hacer es descartar las respuestas
 * viejas por id de petición, porque abortar del lado del cliente no cancela el
 * trabajo del servidor y sin descarte el resultado de «toy» pisa al de
 * «toyota». Si la cola llegara a molestar, el reemplazo es un Route Handler
 * POST, que da la misma garantía de que el término no toca la URL.
 */
export async function searchGlobal(
  rawTerm: string,
): Promise<GlobalSearchResult> {
  const term = normalizeSearchTerm(rawTerm)
  // Menos del piso de caracteres: se corta acá, sin un solo viaje a la base.
  if (term == null) {
    return EMPTY_GLOBAL_SEARCH
  }

  // `{}`: el buscador global no expone el toggle admin "solo los míos" de
  // `/leads` — su propio `ownOnly` de abajo sigue derivándose solo de
  // `advisorScopeId != null`, igual que antes.
  const { advisorScopeId } = await getLeadsListScope({})
  return getGlobalSearchResults({
    term,
    // `advisorScopeId` es null sólo para admin/owner SIN simular; bajo
    // simulación vale el id del propio llamante y el buscador recorta como
    // recortan /leads y el tablero.
    ownOnly: advisorScopeId != null,
    // Mismo `advisorScopeId`, sentido opuesto: null sólo para admin/owner
    // SIN simular, que es también a quien la RPC deja pedir archivados.
    includeInactive: advisorScopeId == null,
  })
}
