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
  /** Estado de los 9 campos que edita `/configuracion/sitio-web`. `null` = la fila `id = 1` de `web_settings` no existe. */
  webSettings: { missing: number; whatsappMissing: boolean } | null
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
 * no tiene `rbac.role.read`, ni `formulaVersions` para quien no puede ver
 * fórmulas armadas (`canSeeQuoteFormulas()` — restricción de presentación,
 * no de permiso; ver docs/DECISIONES.md 2026-09-15).
 */
export async function getConfigHubMetadata({
  isOwner,
  canReadRoles,
  canSeeFormulas,
}: {
  isOwner: boolean
  canReadRoles: boolean
  /** Ver `canSeeQuoteFormulas()`. En falso, `formulaVersions` vuelve vacío. */
  canSeeFormulas: boolean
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
    { data: webSettingsRow },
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
    canSeeFormulas
      ? supabase
          .from('quote_formula_versions')
          .select('import_source, version')
          .eq('status', 'published')
          .returns<{ import_source: ImportSource; version: number | null }[]>()
      : Promise.resolve({
          data: [] as { import_source: ImportSource; version: number | null }[],
        }),
    supabase
      .from('web_settings')
      .select(
        'site_name, whatsapp_fallback, office_address, office_city, office_hours, facebook_url, tiktok_url, legal_business_name, tax_id',
      )
      .eq('id', 1)
      .maybeSingle<{
        site_name: string
        whatsapp_fallback: string | null
        office_address: string | null
        office_city: string | null
        office_hours: string | null
        facebook_url: string | null
        tiktok_url: string | null
        legal_business_name: string | null
        tax_id: string | null
      }>(),
  ])

  const webSettings =
    webSettingsRow == null
      ? null
      : {
          missing: [
            webSettingsRow.site_name === '',
            webSettingsRow.whatsapp_fallback == null,
            webSettingsRow.office_address == null,
            webSettingsRow.office_city == null,
            webSettingsRow.office_hours == null,
            webSettingsRow.facebook_url == null,
            webSettingsRow.tiktok_url == null,
            webSettingsRow.legal_business_name == null,
            webSettingsRow.tax_id == null,
          ].filter(Boolean).length,
          whatsappMissing: webSettingsRow.whatsapp_fallback == null,
        }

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
    webSettings,
  }
}
