import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getLeadPhones } from '@/features/leads/queries/lead-phones'
import {
  getMyLeadTags,
  getLeadTagAssignments,
} from '@/features/leads/queries/lead-tags'
import { getOwnedLeadIds } from '@/features/leads/queries/lead-scope'
import { getLeadPortalStatus } from '@/features/leads/queries/lead-portal-access'
import type {
  OppWithPipelineStage,
  PipelineOption,
} from '@/features/leads/types'
import type {
  LeadSafe,
  LeadAdvisor,
  Profile,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'

export interface GetLeadDetailParams {
  id: string
  profileId: string
  /**
   * Rol REAL (no la perspectiva simulada): `transfer_lead_ownership()` sigue
   * dejando pasar al owner del sistema aunque no sea el dueño del lead — es
   * la única escritura de lead ajeno que sobrevive al cierre de escritura por
   * rol (ver `20260905000000_lead_write_scope.sql`). Se usa acá solo para
   * decidir si vale la pena traer `transferAdvisors`/`advisors` aunque el
   * viewer no sea `isAdvisorOwner`.
   */
  isRealOwner: boolean
  /**
   * Mismo contrato que en `getLeadsList`: id del asesor al que acotar, o
   * `null` (admin/owner). Sin esto, el filtro del listado se esquiva
   * escribiendo la URL del detalle a mano.
   */
  advisorScopeId: string | null
}

/** Forma de datos que devuelve `getLeadDetail` (no nula). */
export type LeadDetail = NonNullable<Awaited<ReturnType<typeof getLeadDetail>>>

/**
 * Carga completa del detalle de un lead. Devuelve `null` cuando el lead no
 * existe o el usuario no tiene acceso (para que la página dispare `notFound`).
 */
export async function getLeadDetail({
  id,
  profileId,
  isRealOwner,
  advisorScopeId,
}: GetLeadDetailParams) {
  const supabase = await createClient()

  // Mismo predicado que el listado (`getOwnedLeadIds`), acotado a este lead.
  // Devolver `null` hace que la página dispare `notFound()`, igual que cuando
  // el lead no existe: un asesor simulado no debe poder distinguir los casos.
  if (advisorScopeId != null) {
    const owned = await getOwnedLeadIds(advisorScopeId, id)
    if (owned.length === 0) {
      return null
    }
  }

  const { data: lead } = await supabase
    .from('leads_safe')
    .select('*')
    .eq('id', id)
    .maybeSingle<LeadSafe>()

  if (!lead) {
    return null
  }

  // Ya no se gatea por perspectiva (`role === 'advisor'`): can_write_lead()
  // ignora el rol, así que esto tiene que salir siempre, también para un
  // admin — de lo contrario un admin abriendo un lead que además es suyo
  // como asesor (o donde el sistema lo dejó pasar por is_lead_owner en algún
  // RPC) vería isAdvisorOwner en false por defecto.
  const { data: ownerRow } = await supabase
    .from('lead_advisors')
    .select('id')
    .eq('lead_id', id)
    .eq('advisor_id', profileId)
    .eq('access_type', 'owner')
    .is('revoked_at', null)
    .maybeSingle()
  const isAdvisorOwner = !!ownerRow

  // Gate de FETCH (no de UI): trae advisors/sharedWith/transferAdvisors si el
  // viewer puede llegar a compartir (isAdvisorOwner) o transferir
  // (isAdvisorOwner || isRealOwner — ver transfer_lead_ownership()). La UI
  // decide canShare/canTransfer por separado en la page, con la misma
  // asimetría: compartir es solo del dueño del lead, transferir además deja
  // pasar al owner del sistema.
  const canManageSharing = isAdvisorOwner || isRealOwner

  const [{ data: pipelines }, { data: oppsRaw }] = await Promise.all([
    supabase
      .from('pipelines')
      .select('id, name, is_default')
      .eq('owner_id', profileId)
      .order('is_default', { ascending: false })
      .order('name')
      .returns<PipelineOption[]>(),
    supabase
      .from('opportunities')
      .select(
        '*, pipeline:pipelines(id, name), stage:pipeline_stages(id, name, color, is_won, is_lost)',
      )
      .eq('lead_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .returns<OppWithPipelineStage[]>(),
  ])

  const allPipelines = (pipelines ?? []) as PipelineOption[]
  const opportunities = oppsRaw ?? []

  // Fetch stages+transitions for all pipelines referenced by opportunities
  const pipelineIds = [...new Set(opportunities.map((o) => o.pipeline_id))]
  const allPipelineIds = [
    ...new Set([...pipelineIds, ...allPipelines.map((p) => p.id)]),
  ]

  const [{ data: stages }, { data: transitions }] =
    allPipelineIds.length > 0
      ? await Promise.all([
          supabase
            .from('pipeline_stages')
            .select('*')
            .in('pipeline_id', allPipelineIds)
            .order('sort_order')
            .returns<PipelineStage[]>(),
          supabase
            .from('pipeline_transitions')
            .select('*')
            .in('pipeline_id', allPipelineIds)
            .returns<PipelineTransition[]>(),
        ])
      : [{ data: [] as PipelineStage[] }, { data: [] as PipelineTransition[] }]

  let advisors: Pick<Profile, 'id' | 'full_name'>[] = []
  let sharedWith: { advisor_id: string; name: string }[] = []
  let transferAdvisors: Pick<Profile, 'id' | 'full_name'>[] = []
  if (canManageSharing) {
    const [{ data: profs }, { data: la }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name')
        .eq('is_active', true)
        .eq('is_blocked', false)
        .order('full_name')
        .returns<Pick<Profile, 'id' | 'full_name'>[]>(),
      supabase
        .from('lead_advisors')
        .select('*')
        .eq('lead_id', id)
        .is('revoked_at', null)
        .returns<LeadAdvisor[]>(),
    ])
    const allActive = la ?? []
    const profileNamesById = new Map(
      (profs ?? []).map((p) => [p.id, p.full_name]),
    )
    sharedWith = allActive
      .filter((row) => row.access_type === 'shared')
      .map((row) => ({
        advisor_id: row.advisor_id,
        name: profileNamesById.get(row.advisor_id) ?? 'Asesor',
      }))
    const activeIds = new Set(allActive.map((row) => row.advisor_id))
    advisors = (profs ?? []).filter((p) => !activeIds.has(p.id))

    // Para transferir: todos los activos no bloqueados excepto el dueño actual
    const ownerRow = allActive.find((row) => row.access_type === 'owner')
    const currentOwnerId = ownerRow?.advisor_id ?? lead.created_by
    transferAdvisors = (profs ?? []).filter((p) => p.id !== currentOwnerId)
  }

  const [
    { data: vehicles },
    leadPhones,
    { data: vehicleInterests },
    myTags,
    assignedTagIds,
    portalAccess,
    { data: creator },
  ] = await Promise.all([
    supabase
      .from('vehicles')
      .select('id, name, lot, image_url')
      .eq('current_lead_id', id)
      .is('deleted_at', null),
    getLeadPhones(id),
    supabase
      .from('vehicle_interests')
      .select(
        'id, vehicle_id, is_active, note, created_at, vehicle:vehicles(id, name, lot, image_url, source_url)',
      )
      .eq('lead_id', id)
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    getMyLeadTags(),
    getLeadTagAssignments(id),
    getLeadPortalStatus(id),
    // «Creado por» (sólo admin/owner, lead ajeno). Por id: la lista de activos
    // de arriba no se carga para un admin ni trae bajas ni bloqueados.
    advisorScopeId == null && lead.created_by !== profileId
      ? supabase
          .from('profiles')
          .select('full_name')
          .eq('id', lead.created_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  return {
    lead,
    isAdvisorOwner,
    allPipelines,
    opportunities,
    stages: stages ?? [],
    transitions: transitions ?? [],
    advisors,
    sharedWith,
    creatorName: creator?.full_name ?? null,
    transferAdvisors,
    vehicles: vehicles ?? [],
    leadPhones,
    vehicleInterests: vehicleInterests ?? [],
    myTags,
    assignedTagIds,
    portalAccess,
  }
}
