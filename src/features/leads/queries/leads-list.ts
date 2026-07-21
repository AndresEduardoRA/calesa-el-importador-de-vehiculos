import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  Constants,
  type LeadSafe,
  type LeadType,
  type LeadOrigin,
  type Profile,
  type LeadTag,
} from '@/types/database'
import { asEnum } from '@/lib/utils'
import { getMyLeadTags } from '@/features/leads/queries/lead-tags'
import type {
  LeadFollowUpPreview,
  LeadQuotePreview,
} from '@/features/leads/types'

export const LEADS_LIST_PAGE_SIZE = 20

export interface LeadsListFilters {
  q?: string | undefined
  tipo?: string | undefined
  origen?: string | undefined
  orden?: string | undefined
  frio?: string | undefined
  etiqueta?: string | undefined
  page: number
  isAdmin: boolean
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
  q,
  tipo,
  origen,
  orden,
  frio,
  etiqueta,
  page,
  isAdmin,
}: LeadsListFilters): Promise<LeadsListResult> {
  const from = (page - 1) * LEADS_LIST_PAGE_SIZE
  const to = from + LEADS_LIST_PAGE_SIZE - 1

  const supabase = await createClient()

  let leads: LeadSafe[] | null = null
  let total = 0

  if (q) {
    // Usa RPC search_leads para búsqueda sin acento y con acceso respetado
    const { data } = await supabase.rpc('search_leads', {
      p_q: q.trim(),
      p_limit: LEADS_LIST_PAGE_SIZE,
    })
    leads = (data as LeadSafe[] | null) ?? []
    total = leads.length
  } else {
    // ── Filtro: leads con una etiqueta propia ───────────────────
    let tagLeadIds: string[] | null = null
    if (etiqueta) {
      const { data: assignRows, error: assignErr } = await supabase
        .from('lead_tag_assignments')
        .select('lead_id')
        .eq('tag_id', etiqueta)
      if (assignErr) {
        console.error(
          '[leads] filtro por etiqueta: fallo leyendo lead_tag_assignments',
          assignErr,
        )
      }
      tagLeadIds = (assignRows ?? []).map((r) => r.lead_id)
      if (tagLeadIds.length === 0) {
        // Sin coincidencias (o sin acceso): centinela que no matchea ningún lead.
        tagLeadIds = ['00000000-0000-0000-0000-000000000000']
      }
    }

    let query = supabase.from('leads_safe').select('*', { count: 'exact' })

    const tipoEnum = asEnum<LeadType>(tipo, Constants.public.Enums.lead_type)
    if (tipoEnum) {
      query = query.eq('type', tipoEnum)
    }
    const origenEnum = asEnum<LeadOrigin>(
      origen,
      Constants.public.Enums.lead_origin,
    )
    if (origenEnum) {
      query = query.eq('origin', origenEnum)
    }
    if (tagLeadIds) {
      query = query.in('id', tagLeadIds)
    }

    // ── Filtro: leads fríos (sin contacto en N días) ────────────
    if (frio) {
      const days = parseInt(frio, 10)
      if (!isNaN(days)) {
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - days)
        query = query.or(
          `last_follow_up_at.is.null,last_follow_up_at.lte.${cutoff.toISOString()}`,
        )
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
