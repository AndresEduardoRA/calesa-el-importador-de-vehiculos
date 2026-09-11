import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ImportSource } from '@/types/database'

export type ConfigHubMetadata = {
  states: number | null
  transitions: number | null
  roles: number | null
  permissions: number | null
  team: number
  teamBlocked: number
  contactCompanies: number
  ports: number
  formulaVersions: { source: ImportSource; version: number }[]
  /** Visitantes que se quedaron con el WhatsApp general por falta de cupo, últimos 30 días. Ver `queries/cola-web.ts`. */
  unassignedLast30Days: number
}

async function countOrNull(
  enabled: boolean,
  run: () => PromiseLike<{ count: number | null }>,
): Promise<number | null> {
  if (!enabled) {
    return null
  }
  const { count } = await run()
  return count ?? 0
}

/**
 * Metadatos reales de las tarjetas del hub, en un solo `Promise.all` armado
 * según lo que el hub va a mostrar: no cuenta `vehicle_states` para un admin
 * que no va a ver la tarjeta de Flujos, ni `roles`/`permissions` para quien
 * no tiene `rbac.role.read`.
 */
export async function getConfigHubMetadata({
  isOwner,
  canReadRoles,
}: {
  isOwner: boolean
  canReadRoles: boolean
}): Promise<ConfigHubMetadata> {
  const supabase = await createClient()

  const [
    states,
    transitions,
    roles,
    permissions,
    team,
    teamBlocked,
    contactCompanies,
    ports,
    unassignedLast30Days,
    { data: formulaRows },
  ] = await Promise.all([
    countOrNull(isOwner, () =>
      supabase
        .from('vehicle_states')
        .select('id', { count: 'exact', head: true }),
    ),
    countOrNull(isOwner, () =>
      supabase
        .from('vehicle_state_transitions')
        .select('id', { count: 'exact', head: true }),
    ),
    countOrNull(canReadRoles, () =>
      supabase.from('roles').select('id', { count: 'exact', head: true }),
    ),
    countOrNull(canReadRoles, () =>
      supabase
        .from('permissions')
        .select('key', { count: 'exact', head: true }),
    ),
    countOrNull(true, () =>
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
    ),
    countOrNull(true, () =>
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('is_blocked', true),
    ),
    countOrNull(true, () =>
      supabase
        .from('contact_companies')
        .select('id', { count: 'exact', head: true }),
    ),
    countOrNull(true, () =>
      supabase.from('ports').select('id', { count: 'exact', head: true }),
    ),
    countOrNull(true, () =>
      supabase
        .from('web_contact_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'unassigned')
        .gte(
          'created_at',
          new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        ),
    ),
    supabase
      .from('quote_formula_versions')
      .select('import_source, version')
      .eq('status', 'published')
      .returns<{ import_source: ImportSource; version: number | null }[]>(),
  ])

  return {
    states,
    transitions,
    roles,
    permissions,
    team: team ?? 0,
    teamBlocked: teamBlocked ?? 0,
    contactCompanies: contactCompanies ?? 0,
    ports: ports ?? 0,
    unassignedLast30Days: unassignedLast30Days ?? 0,
    formulaVersions: (formulaRows ?? [])
      .filter((r) => r.version != null)
      .map((r) => ({ source: r.import_source, version: r.version! })),
  }
}
