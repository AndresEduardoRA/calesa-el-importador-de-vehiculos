import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { LeadSafe, Profile, LeadTag } from '@/types/database'
import {
  coldCutoff,
  matchesLeadFilters,
  parseLeadFilters,
  LEAD_FILTER_PARAMS,
} from '@/features/leads/lib/leads-filter-schema'
import { getMyLeadTags } from '@/features/leads/queries/lead-tags'
import { getOwnedLeadIds } from '@/features/leads/queries/lead-scope'
import type { FilterSearchParams } from '@/lib/filter-params'
import type {
  LeadFollowUpPreview,
  LeadQuotePreview,
} from '@/features/leads/types'

export const LEADS_LIST_PAGE_SIZE = 20

export interface LeadsListFilters {
  /** searchParams crudos de la página: la URL es la fuente de verdad. */
  searchParams: FilterSearchParams
  page: number
  isAdmin: boolean
  /**
   * Id del asesor al que hay que acotar el listado, o `null` para no acotar
   * (admin/owner). La RLS no alcanza: su bypass mira el rol REAL del usuario
   * (`get_my_role()`), así que una perspectiva simulada de asesor seguiría
   * recibiendo todos los leads. Ver `getOwnedLeadIds`.
   */
  advisorScopeId: string | null
}

export interface LeadsListResult {
  leads: LeadSafe[]
  total: number
  oppCountMap: Map<string, number>
  followUpsByLead: Map<string, LeadFollowUpPreview[]>
  quotesByLead: Map<string, LeadQuotePreview[]>
  creatorNames: Map<string, string>
  myTags: LeadTag[]
  tagsByLead: Map<string, LeadTag[]>
}

export async function getLeadsList({
  searchParams,
  page,
  isAdmin,
  advisorScopeId,
}: LeadsListFilters): Promise<LeadsListResult> {
  const from = (page - 1) * LEADS_LIST_PAGE_SIZE
  const to = from + LEADS_LIST_PAGE_SIZE - 1

  const q = searchParams.q
  const orden = searchParams[LEAD_FILTER_PARAMS.sort]
  const f = parseLeadFilters(searchParams)

  const supabase = await createClient()

  const scopedIds =
    advisorScopeId != null ? await getOwnedLeadIds(advisorScopeId) : null

  let leads: LeadSafe[] | null = null
  let total = 0

  if (q) {
    // Usa RPC search_leads para búsqueda sin acento y con acceso respetado
    const { data } = await supabase.rpc('search_leads', {
      p_q: q.trim(),
      p_limit: LEADS_LIST_PAGE_SIZE,
    })
    const found = (data as LeadSafe[] | null) ?? []

    // El RPC no acepta filtros extra, así que el panel se aplica en memoria
    // sobre su resultado — que ya pasó por la RLS del propio RPC.
    const tagIdsByLead =
      f.tags.length > 0
        ? await getTagIdsByLead(
            supabase,
            found.map((l) => l.id),
          )
        : new Map<string, string[]>()
    // El ámbito del asesor se aplica acá, en el mismo `.filter()` que las
    // etiquetas y ANTES de calcular `total`: si se contara sobre `found`, la
    // paginación quedaría inflada y con páginas vacías.
    const scoped = scopedIds != null ? new Set(scopedIds) : null
    leads = found.filter(
      (lead) =>
        (scoped == null || scoped.has(lead.id)) &&
        matchesLeadFilters(lead, f, tagIdsByLead.get(lead.id) ?? []),
    )
    total = leads.length
  } else {
    // ── Filtro: leads con alguna de las etiquetas propias ───────
    let tagLeadIds: string[] | null = null
    if (f.tags.length > 0) {
      const { data: assignRows, error: assignErr } = await supabase
        .from('lead_tag_assignments')
        .select('lead_id')
        .in('tag_id', f.tags)
      if (assignErr) {
        console.error(
          '[leads] filtro por etiqueta: fallo leyendo lead_tag_assignments',
          assignErr,
        )
      }
      tagLeadIds = [...new Set((assignRows ?? []).map((r) => r.lead_id))]
    }

    // ── Ámbito del asesor ∩ filtro por etiquetas ────────────────────
    // Los dos acotan por id, así que se intersectan acá y viajan como un
    // único `.in('id', …)`. El centinela se aplica una sola vez y DESPUÉS de
    // intersectar: aplicado antes, la intersección lo descartaría y el filtro
    // se caería entero.
    let idFilter: string[] | null
    if (scopedIds != null && tagLeadIds != null) {
      const scoped = new Set(scopedIds)
      idFilter = tagLeadIds.filter((id) => scoped.has(id))
    } else {
      idFilter = scopedIds ?? tagLeadIds
    }
    if (idFilter != null && idFilter.length === 0) {
      // Sin coincidencias (o sin acceso): centinela que no matchea ningún lead.
      idFilter = ['00000000-0000-0000-0000-000000000000']
    }

    let query = supabase.from('leads_safe').select('*', { count: 'exact' })

    if (f.types.length > 0) {
      query = query.in('type', f.types)
    }
    if (f.origins.length > 0) {
      query = query.in('origin', f.origins)
    }
    if (idFilter) {
      query = query.in('id', idFilter)
    }
    if (f.cities.length > 0) {
      query = query.in('city', f.cities)
    }
    if (f.countries.length > 0) {
      query = query.in('country', f.countries)
    }
    if (f.genders.length > 0) {
      query = query.in('gender', f.genders)
    }
    if (f.ageMin != null) {
      query = query.gte('age', f.ageMin)
    }
    if (f.ageMax != null) {
      query = query.lte('age', f.ageMax)
    }
    if (f.followUpFrom) {
      query = query.gte('last_follow_up_at', f.followUpFrom)
    }
    if (f.followUpTo) {
      query = query.lte('last_follow_up_at', f.followUpTo)
    }
    if (f.createdFrom) {
      query = query.gte('created_at', f.createdFrom)
    }
    if (f.createdTo) {
      query = query.lte('created_at', f.createdTo)
    }

    // ── Filtro: leads fríos (sin contacto en N días) ────────────
    const cutoff = coldCutoff(f.cold)
    if (cutoff) {
      query = query.or(
        `last_follow_up_at.is.null,last_follow_up_at.lte.${cutoff}`,
      )
    }

    // ── Ordenamiento ─────────────────────────────────────────────
    switch (orden) {
      case 'reciente':
        query = query.order('created_at', { ascending: false })
        break
      case 'antiguo':
        query = query.order('created_at', { ascending: true })
        break
      case 'ultimo_contacto':
        query = query.order('last_follow_up_at', {
          ascending: false,
          nullsFirst: false,
        })
        break
      case 'sin_contacto':
        query = query.order('last_follow_up_at', {
          ascending: true,
          nullsFirst: true,
        })
        break
      case 'numero':
        query = query.order('creator_seq', { ascending: true })
        break
      default:
        query = query.order('created_at', { ascending: false })
    }

    const { data, count } = await query.range(from, to).returns<LeadSafe[]>()
    leads = data ?? []
    total = count ?? 0
  }

  // Batch fetches for drawer previews
  const leadIds = (leads ?? []).map((l) => l.id)
  const oppCountMap: Map<string, number> = new Map()
  const followUpsByLead: Map<string, LeadFollowUpPreview[]> = new Map()
  const quotesByLead: Map<string, LeadQuotePreview[]> = new Map()

  if (leadIds.length > 0) {
    const [oppResult, fuResult, quotesResult] = await Promise.all([
      supabase
        .from('opportunities')
        .select('lead_id')
        .in('lead_id', leadIds)
        .eq('status', 'open')
        .is('deleted_at', null),
      supabase
        .from('follow_ups')
        .select(
          'id, lead_id, advisor_id, type, summary, detail, happened_at, is_reminder, reminder_at',
        )
        .in('lead_id', leadIds)
        .is('deleted_at', null)
        .order('happened_at', { ascending: false })
        .returns<LeadFollowUpPreview[]>(),
      supabase
        .from('quotes')
        .select(
          'id, lead_id, created_at, computed_total_usd, computed_total_bob, kind, status, title, vehicle:vehicles(id, name, lot)',
        )
        .in('lead_id', leadIds)
        .order('created_at', { ascending: false })
        .returns<LeadQuotePreview[]>(),
    ])

    for (const row of oppResult.data ?? []) {
      oppCountMap.set(row.lead_id, (oppCountMap.get(row.lead_id) ?? 0) + 1)
    }
    for (const fu of fuResult.data ?? []) {
      const arr = followUpsByLead.get(fu.lead_id) ?? []
      if (arr.length < 3) {
        arr.push(fu)
        followUpsByLead.set(fu.lead_id, arr)
      }
    }
    for (const quote of quotesResult.data ?? []) {
      if (!quote.lead_id) {
        continue
      }
      const arr = quotesByLead.get(quote.lead_id) ?? []
      if (arr.length < 3) {
        arr.push(quote)
        quotesByLead.set(quote.lead_id, arr)
      }
    }
  }

  let creatorNames: Map<string, string> = new Map()
  if (isAdmin) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, full_name')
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
    leads: leads ?? [],
    total,
    oppCountMap,
    followUpsByLead,
    quotesByLead,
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
