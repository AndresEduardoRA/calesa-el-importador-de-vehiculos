import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  FollowUpType,
  Opportunity,
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import {
  buildLeadPredicates,
  parseLeadFilters,
  LEAD_FILTER_PARAMS,
  NO_MATCH_LEAD_ID,
} from '@/features/leads/lib/leads-filter-schema'
import { getLeadIdsByTags } from '@/features/leads/queries/lead-tags'
import { getOwnedLeadIds } from '@/features/leads/queries/lead-scope'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { OppForBoard } from '../types'

// El board muestra el ciclo completo: abiertas y también cerradas (ganadas /
// perdidas), que antes desaparecían al moverlas porque `change_opportunity_stage`
// les cambia el `status`. Solo se excluyen las canceladas.
const BOARD_STATUSES = ['open', 'won', 'lost']

type OppRow = Opportunity & {
  lead: {
    id: string
    full_name: string
    creator_seq: number | null
    primary_phone: string | null
    phone_visible: boolean | null
    created_by: string | null
    is_struck_by_me: boolean | null
    is_favorite_by_me: boolean | null
    last_follow_up_at: string | null
    last_follow_up_summary: string | null
    last_follow_up_type: FollowUpType | null
  } | null
  vehicle: { id: string; name: string } | null
}

export async function getPipelines(ownerId: string): Promise<Pipeline[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('pipelines')
    .select('*')
    .eq('owner_id', ownerId)
    .order('is_default', { ascending: false })
    .order('name')
    .returns<Pipeline[]>()
  return data ?? []
}

export async function getPipelineBoardData(
  pipelineId: string,
  /**
   * Id del asesor al que acotar las oportunidades, o `null` (admin/owner).
   * Mismo contrato que `getLeadsList`: la RLS de `opportunities` tiene el
   * mismo bypass por rol REAL, así que la perspectiva simulada no la afecta.
   */
  advisorScopeId: string | null,
  /**
   * `searchParams` crudos de la página. El parseo vive acá adentro —y no en el
   * llamador— para que el tablero y el listado de `/leads` no puedan
   * desincronizarse: los dos leen el mismo esquema.
   */
  searchParams: FilterSearchParams,
  /**
   * Id real del perfil actual (no la perspectiva simulada), para calcular
   * `canWriteLead` por oportunidad — mismo idioma barato que ya usan las
   * páginas que tienen la fila del lead a mano (`phone_visible || created_by
   * === profileId`), sin una query aparte.
   */
  profileId: string,
): Promise<{
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  opportunities: OppForBoard[]
}> {
  const supabase = await createClient()

  const f = parseLeadFilters(searchParams)
  const q = searchParams[LEAD_FILTER_PARAMS.search]?.trim()

  // `!inner` convierte el lead embebido en un join: filtrar sobre `lead.<col>`
  // descarta la oportunidad entera, que es lo que queremos. El orden del board
  // (`orden`) no se aplica: las tarjetas se agrupan por etapa y dentro de cada
  // columna mandan la última actividad — por eso la página tampoco ofrece el
  // selector de orden en esta vista.
  let oppsQuery = supabase
    .from('opportunities')
    .select(
      '*, lead:leads_safe!inner(id, full_name, creator_seq, primary_phone, phone_visible, created_by, is_struck_by_me, is_favorite_by_me, last_follow_up_at, last_follow_up_summary, last_follow_up_type), vehicle:vehicles(id, name)',
    )
    .eq('pipeline_id', pipelineId)
    .in('status', BOARD_STATUSES)
    .is('deleted_at', null)

  // ── Ámbito del asesor ───────────────────────────────────────────────────
  // Unión: las oportunidades propias MÁS las de sus leads. Es la policy
  // `opportunities: leer` sin el bypass de admin/owner — la app tenía un
  // criterio más angosto (`advisor_id` a secas) que la propia RLS, así que un
  // asesor no veía en el tablero oportunidades de sus leads asignadas a otro
  // aunque la base sí se las permitía leer. Mismo criterio que usa el listado
  // vía `getOwnedLeadIds`.
  //
  // ⚠️ Hereda la advertencia de escala de `getOwnedLeadIds`: el set de ids
  // viaja en la URL de PostgREST y crece con la cantidad de leads del asesor.
  if (advisorScopeId != null) {
    const ownedLeadIds = await getOwnedLeadIds(advisorScopeId)
    oppsQuery =
      ownedLeadIds.length > 0
        ? oppsQuery.or(
            `advisor_id.eq.${advisorScopeId},lead_id.in.(${ownedLeadIds.join(',')})`,
          )
        : // Sin leads propios no hay nada que sumar, y un `in.()` vacío es
          // sintaxis inválida en PostgREST.
          oppsQuery.eq('advisor_id', advisorScopeId)
  }

  // ── Filtro por etiqueta ─────────────────────────────────────────────────
  // Único predicado que no se puede expresar sobre `leads_safe`: vive en la
  // tabla puente, así que se resuelve a ids.
  if (f.tags.length > 0) {
    const tagLeadIds = await getLeadIdsByTags(f.tags)
    oppsQuery = oppsQuery.in(
      'lead_id',
      tagLeadIds.length > 0 ? tagLeadIds : [NO_MATCH_LEAD_ID],
    )
  }

  // ── Resto del panel ─────────────────────────────────────────────────────
  for (const p of buildLeadPredicates(f)) {
    switch (p.kind) {
      case 'in':
        oppsQuery = oppsQuery.in(`lead.${p.column}`, p.values)
        break
      case 'eq':
        oppsQuery = oppsQuery.eq(`lead.${p.column}`, p.value)
        break
      case 'gte':
        oppsQuery = oppsQuery.gte(`lead.${p.column}`, p.value)
        break
      case 'lte':
        oppsQuery = oppsQuery.lte(`lead.${p.column}`, p.value)
        break
      case 'or':
        // Sobre el embebido el OR no lleva prefijo en las columnas: se apunta
        // con `referencedTable`.
        oppsQuery = oppsQuery.or(p.expr, { referencedTable: 'lead' })
        break
    }
  }

  // La lista usa el RPC `search_leads` (unaccent, nombre + ciudad), que no
  // admite filtros extra ni sirve para acotar otra tabla. Acá la búsqueda es
  // un `ilike` sobre el nombre del lead: misma intención, distinto motor.
  if (q) {
    oppsQuery = oppsQuery.ilike('lead.full_name', `%${escapeLikePattern(q)}%`)
  }

  const [{ data: stages }, { data: transitions }, { data: oppsRaw }] =
    await Promise.all([
      supabase
        .from('pipeline_stages')
        .select('*')
        .eq('pipeline_id', pipelineId)
        .order('sort_order')
        .returns<PipelineStage[]>(),
      supabase
        .from('pipeline_transitions')
        .select('*')
        .eq('pipeline_id', pipelineId)
        .returns<PipelineTransition[]>(),
      oppsQuery
        .order('last_activity_at', { ascending: false, nullsFirst: false })
        .returns<OppRow[]>(),
    ])

  const opportunities: OppForBoard[] = (oppsRaw ?? []).map((opp) => ({
    ...opp,
    leadName: opp.lead?.full_name ?? 'Lead desconocido',
    leadId: opp.lead?.id ?? opp.lead_id,
    leadSeq: opp.lead?.creator_seq ?? null,
    // `leads_safe` ya oculta el teléfono según permisos; `phone_visible` indica
    // si el valor que llega es el real o está enmascarado.
    leadPhone: opp.lead?.phone_visible
      ? (opp.lead.primary_phone ?? null)
      : null,
    // Mismo predicado que `can_write_lead()` en la base, en su versión barata
    // (la fila del lead ya está acá): gatea el drag&drop en el board.
    canWriteLead:
      (opp.lead?.phone_visible ?? false) || opp.lead?.created_by === profileId,
    isStruckByMe: opp.lead?.is_struck_by_me ?? false,
    isFavoriteByMe: opp.lead?.is_favorite_by_me ?? false,
    lastFollowUpAt: opp.lead?.last_follow_up_at ?? null,
    lastFollowUpSummary: opp.lead?.last_follow_up_summary ?? null,
    lastFollowUpType: opp.lead?.last_follow_up_type ?? null,
    vehicleName: opp.vehicle?.name ?? null,
    vehicleId: opp.vehicle?.id ?? null,
  }))

  return {
    stages: stages ?? [],
    transitions: transitions ?? [],
    opportunities,
  }
}
