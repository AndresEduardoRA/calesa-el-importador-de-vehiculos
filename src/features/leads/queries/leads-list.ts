import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadSafe, Profile, LeadTag } from '@/types/database'
import {
  buildLeadPredicates,
  parseLeadFilters,
  scopeSearchResults,
  LEAD_FILTER_PARAMS,
  NO_MATCH_LEAD_ID,
} from '@/features/leads/lib/leads-filter-schema'
import {
  getLeadIdsByTags,
  getMyLeadTags,
} from '@/features/leads/queries/lead-tags'
import { ownedLeadsOrFilter } from '@/features/leads/queries/lead-scope'
import { buildLeadsListRange } from '@/features/leads/lib/leads-list-range'
import type { FilterSearchParams } from '@/lib/filter-params'

export {
  LEADS_LIST_PAGE_SIZE,
  LEADS_LIST_MAX_JUMP_PAGES,
  buildLeadsListRange,
} from '@/features/leads/lib/leads-list-range'

/**
 * Techo de la rama de búsqueda. `search_leads` recorta `p_limit` a 100
 * (`least(coalesce(p_limit, 20), 100)`), así que pedir más no trae más:
 * subirlo de verdad exige tocar el RPC en una migración.
 */
const SEARCH_MAX_RESULTS = 100

export interface LeadsListFilters {
  /** searchParams crudos de la página: la URL es la fuente de verdad. */
  searchParams: FilterSearchParams
  page: number
  /**
   * Trae de una sola consulta todas las páginas desde `page` hasta ésta
   * (capado a `LEADS_LIST_MAX_JUMP_PAGES`). Solo lo usa el salto de restore
   * de posición (`loadLeadsUpToPage` en `actions.ts`); el resto de los
   * llamantes lo omite y obtiene el comportamiento de siempre, una sola
   * página.
   */
  toPage?: number
  isAdmin: boolean
  /**
   * Id del asesor al que hay que acotar el listado, o `null` para no acotar
   * (admin/owner). La RLS no alcanza: su bypass mira el rol REAL del usuario
   * (`get_my_role()`), así que una perspectiva simulada de asesor seguiría
   * recibiendo todos los leads. Ver `ownedLeadsOrFilter`.
   */
  advisorScopeId: string | null
}

export interface LeadsListResult {
  leads: LeadSafe[]
  total: number
  /** Si queda al menos un lote más después de éste. */
  hasMore: boolean
  /**
   * Última página realmente cubierta por esta lectura. Es igual a `page` en
   * un pedido de una sola página; con `toPage` puede ser menor si el salto se
   * capó — el llamante sigue desde acá con la paginación incremental normal.
   */
  page: number
  oppCountMap: Map<string, number>
  latestQuoteAmountMap: Map<string, number>
  creatorNames: Map<string, string>
  myTags: LeadTag[]
  tagsByLead: Map<string, LeadTag[]>
}

export async function getLeadsList({
  searchParams,
  page,
  toPage,
  isAdmin,
  advisorScopeId,
}: LeadsListFilters): Promise<LeadsListResult> {
  // `page`/`toPage` pueden venir de un estado de cliente; `buildLeadsListRange`
  // sanea como el resto de las lecturas paginadas del repo para no armar un
  // offset negativo.
  const { from, to, page: reachedPage } = buildLeadsListRange(page, toPage)

  const q = searchParams[LEAD_FILTER_PARAMS.search]
  const orden = searchParams[LEAD_FILTER_PARAMS.sort]
  const f = parseLeadFilters(searchParams)

  const supabase = await createClient()

  // Ámbito del asesor y «solo favoritos» NO viajan como listas de ids: son
  // predicados sobre columnas de `leads_safe` (`phone_visible`/`created_by` e
  // `is_favorite_by_me`, ambas correlacionadas con `auth.uid()`). Una lista de
  // ids en la URL crece con los leads del usuario y, pasado cierto tamaño, el
  // gateway la rechaza — así dejó de ver sus 628 leads un usuario en prod
  // (2026-10-12). Ver `ownedLeadsOrFilter`.

  let leads: LeadSafe[] | null = null
  let total = 0

  if (q) {
    // Usa RPC search_leads para búsqueda sin acento y con acceso respetado.
    // Se pide de una sola vez el techo del RPC y se pagina en memoria: el
    // RPC no acepta offset, así que un segundo viaje devolvería lo mismo.
    const { data, error } = await supabase.rpc('search_leads', {
      p_q: q.trim(),
      p_limit: SEARCH_MAX_RESULTS,
    })
    if (error) {
      // Sin esto un fallo se ve como «Sin leads»: el usuario cree que perdió
      // sus datos. Mejor la pantalla de error, que dice la verdad.
      console.error('[leads] listado: fallo en search_leads', error)
      throw new Error('No se pudo cargar el listado de leads')
    }
    const found = (data as LeadSafe[] | null) ?? []

    // Mismas dos reglas que la rama sin búsqueda, leídas de la fila que ya
    // trae el RPC (devuelve `SETOF leads_safe`) en vez de pedir listas aparte.
    const scopedIds =
      advisorScopeId != null
        ? found
            .filter((l) => l.phone_visible || l.created_by === advisorScopeId)
            .map((l) => l.id)
        : null
    const favoriteIds = f.favoritesOnly
      ? found.filter((l) => l.is_favorite_by_me).map((l) => l.id)
      : null

    // El RPC no acepta filtros extra, así que el panel se aplica en memoria
    // sobre su resultado — que ya pasó por la RLS del propio RPC.
    const tagIdsByLead =
      f.tags.length > 0
        ? await getTagIdsByLead(
            supabase,
            found.map((l) => l.id),
          )
        : new Map<string, string[]>()
    // El ámbito del asesor (o del admin/owner con «solo los míos») y los
    // favoritos se aplican acá, ANTES de calcular `total`: si se contara
    // sobre `found`, la paginación quedaría inflada y con lotes vacíos.
    const matched = scopeSearchResults(
      found,
      f,
      tagIdsByLead,
      scopedIds,
      favoriteIds,
    )
    total = matched.length
    leads = matched.slice(from, to + 1)
  } else {
    // ── Filtro: leads con alguna de las etiquetas propias ───────
    const tagLeadIds = f.tags.length > 0 ? await getLeadIdsByTags(f.tags) : null

    let query = supabase.from('leads_safe').select('*', { count: 'exact' })

    // ── Ámbito del asesor (o admin/owner con «solo los míos») ───────
    // Predicado de tamaño fijo, evaluado en la base — nunca una lista de ids.
    if (advisorScopeId != null) {
      query = query.or(ownedLeadsOrFilter(advisorScopeId))
    }

    // ── «Solo favoritos» ─────────────────────────────────────────────
    if (f.favoritesOnly) {
      query = query.eq('is_favorite_by_me', true)
    }

    // ── Etiquetas ───────────────────────────────────────────────────
    // Único filtro que sigue viajando como lista: vive en la tabla puente.
    // Sin coincidencias → centinela que no matchea ningún lead.
    // ⚠️ Mismo límite de tamaño de URL si una etiqueta llegara a cientos de
    // leads; si pasa, moverlo a una columna/RPC como los dos de arriba.
    if (tagLeadIds != null) {
      query = query.in(
        'id',
        tagLeadIds.length > 0 ? tagLeadIds : [NO_MATCH_LEAD_ID],
      )
    }

    // El resto del panel son predicados sobre columnas de `leads_safe`, y los
    // define el esquema: acá se aplican tal cual, sin prefijo. El tablero de
    // oportunidades aplica exactamente los mismos sobre el lead embebido.
    for (const p of buildLeadPredicates(f)) {
      switch (p.kind) {
        case 'in':
          query = query.in(p.column, p.values)
          break
        case 'eq':
          query = query.eq(p.column, p.value)
          break
        case 'gte':
          query = query.gte(p.column, p.value)
          break
        case 'lte':
          query = query.lte(p.column, p.value)
          break
        case 'or':
          query = query.or(p.expr)
          break
      }
    }

    // ── Ordenamiento ─────────────────────────────────────────────
    switch (orden) {
      case 'reciente':
        query = query.order('created_at', { ascending: false })
        break
      case 'antiguo':
        query = query.order('created_at', { ascending: true })
        break
      // 'sin_contacto' y 'temperatura' comparten criterio a propósito:
      // ordenar por last_follow_up_at ASC (más viejo primero) es lo mismo
      // que ordenar por días-sin-contacto DESC, que por la monotonía de
      // leadTemperature() (lead-card-vm.ts) da el mismo orden relativo que
      // "frío primero" sin traducir sus umbrales a SQL. NULLS FIRST: un
      // lead sin ningún seguimiento es el caso más urgente, va primero.
      case 'sin_contacto':
      case 'temperatura':
        query = query.order('last_follow_up_at', {
          ascending: true,
          nullsFirst: true,
        })
        break
      // 'ultimo_contacto' y 'temperatura_calida' son el inverso exacto del
      // grupo de arriba: NULLS LAST, el lead sin seguimiento nunca es "el
      // más caliente".
      case 'ultimo_contacto':
      case 'temperatura_calida':
        query = query.order('last_follow_up_at', {
          ascending: false,
          nullsFirst: false,
        })
        break
      case 'numero':
        query = query.order('creator_seq', { ascending: true })
        break
      default:
        query = query.order('created_at', { ascending: false })
    }

    // Desempate estable: imprescindible al paginar por offset. Ninguna de las
    // columnas de arriba es única (`creator_seq` lo es solo por `created_by`),
    // así que sin esto dos leads empatados pueden repetirse en un lote y
    // faltar en el siguiente — invisible al cambiar de página, evidente al
    // acumular lotes en pantalla.
    query = query.order('id', { ascending: true })

    const { data, count, error } = await query
      .range(from, to)
      .returns<LeadSafe[]>()
    // PGRST103 = offset más allá del total (un lote pedido de más): es «no hay
    // más», no un fallo. Cualquier otro error antes se tragaba y la pantalla
    // decía «Sin leads» — que un usuario lee como «perdí mis datos».
    if (error && error.code !== 'PGRST103') {
      console.error('[leads] listado: fallo leyendo leads_safe', error)
      throw new Error('No se pudo cargar el listado de leads')
    }
    leads = data ?? []
    total = count ?? 0
  }

  const hasMore = from + leads.length < total

  // Batch fetches de la card
  const leadIds = leads.map((l) => l.id)
  const oppCountMap: Map<string, number> = new Map()

  if (leadIds.length > 0) {
    const { data: oppRows } = await supabase
      .from('opportunities')
      .select('lead_id')
      .in('lead_id', leadIds)
      .eq('status', 'open')
      .is('deleted_at', null)

    for (const row of oppRows ?? []) {
      oppCountMap.set(row.lead_id, (oppCountMap.get(row.lead_id) ?? 0) + 1)
    }
  }

  // Monto de la cotización más reciente por lead (por `created_at`, no suma
  // ni mayor monto). Sin filtro por `status`, igual que `lead-quote-history.ts`.
  const latestQuoteAmountMap: Map<string, number> = new Map()

  if (leadIds.length > 0) {
    const { data: quoteRows } = await supabase
      .from('quotes')
      .select('lead_id, created_at, computed_total_usd_blue')
      .in('lead_id', leadIds)
      .order('created_at', { ascending: false })

    const seenQuoteLeads = new Set<string>()
    for (const row of quoteRows ?? []) {
      // `lead_id` es nullable en el schema (cotizaciones sin lead), pero acá
      // solo llegan filas que matchearon `.in('lead_id', leadIds)`.
      if (row.lead_id == null || seenQuoteLeads.has(row.lead_id)) {
        continue
      }
      seenQuoteLeads.add(row.lead_id)
      // La cotización más reciente sin monto se trata como sin monto, no
      // como 0: no entra al Map y la card simplemente omite la línea.
      if (row.computed_total_usd_blue != null) {
        latestQuoteAmountMap.set(row.lead_id, row.computed_total_usd_blue)
      }
    }
  }

  // Solo los creadores del lote: con carga progresiva, traer la tabla entera
  // de perfiles se pagaría una vez por lote.
  let creatorNames: Map<string, string> = new Map()
  const creatorIds = isAdmin ? [...new Set(leads.map((l) => l.created_by))] : []
  if (creatorIds.length > 0) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', creatorIds)
      .returns<Pick<Profile, 'id' | 'full_name'>[]>()
    creatorNames = new Map((profs ?? []).map((p) => [p.id, p.full_name]))
  }

  const [myTags, { data: tagAssignmentsRaw }] = await Promise.all([
    getMyLeadTags(),
    leadIds.length > 0
      ? supabase
          .from('lead_tag_assignments')
          .select('lead_id, tag_id')
          .in('lead_id', leadIds)
      : Promise.resolve({ data: [] as { lead_id: string; tag_id: string }[] }),
  ])
  const tagMap = new Map<string, LeadTag>(myTags.map((t) => [t.id, t]))
  const tagsByLead = new Map<string, LeadTag[]>()
  for (const row of tagAssignmentsRaw ?? []) {
    const tag = tagMap.get(row.tag_id)
    if (!tag) {
      continue
    }
    const arr = tagsByLead.get(row.lead_id) ?? []
    arr.push(tag)
    tagsByLead.set(row.lead_id, arr)
  }

  return {
    leads,
    total,
    hasMore,
    page: reachedPage,
    oppCountMap,
    latestQuoteAmountMap,
    creatorNames,
    myTags,
    tagsByLead,
  }
}

/** Etiquetas asignadas a cada lead — solo se consulta si hay filtro por tag. */
async function getTagIdsByLead(
  supabase: Awaited<ReturnType<typeof createClient>>,
  leadIds: string[],
): Promise<Map<string, string[]>> {
  const byLead = new Map<string, string[]>()
  if (leadIds.length === 0) {
    return byLead
  }
  const { data } = await supabase
    .from('lead_tag_assignments')
    .select('lead_id, tag_id')
    .in('lead_id', leadIds)
  for (const row of data ?? []) {
    const arr = byLead.get(row.lead_id) ?? []
    arr.push(row.tag_id)
    byLead.set(row.lead_id, arr)
  }
  return byLead
}
