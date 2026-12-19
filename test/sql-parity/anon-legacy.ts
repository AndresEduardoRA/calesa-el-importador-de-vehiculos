import type { AnonViolation } from './anon-grants'

/**
 * Lo legado que el aplastado del 2026-10-07 reproduce tal cual y que la red
 * «anon cerrado» (`anon-grants.test.ts`) deja pasar SÓLO en los archivos del
 * aplastado (`SQUASH_FILES`), por nombre exacto y con el GRANT exacto.
 *
 * Por qué existe. Antes del aplastado la red analizaba las migraciones desde
 * `20261002160000`; lo anterior era historia aplicada y no se miraba. El
 * aplastado mete todo el esquema en un solo archivo, así que la red pasó a
 * mirar CADA objeto, y aparecen los residuos de antes del corte, que el
 * aplastado tiene que dejar idénticos (no es el momento de cambiar permisos).
 * Esta lista es esos residuos y nada más:
 *
 *  - no puede nombrar nada que la red ya cubría antes del aplastado: lo
 *    comprueba `anon-grants.test.ts` contra el historial;
 *  - no puede tener entradas de más: cada una tiene que hacer falta;
 *  - no vale para migraciones nuevas: una que reemplace uno de estos objetos
 *    tiene que cerrarlo a anon como cualquier otra.
 *
 * Su estado en producción lo mira `scripts/auditoria-anon-produccion.sql`.
 */

/**
 * Tablas que quedaron con MAINTAIN para anon (`anon=m`). El bootstrap local le
 * concede a anon `Dxtm` en cada tabla nueva de public, y el aplastado del
 * 2026-09-07 (`20260907123007`) le revocó TRUNCATE, REFERENCES y TRIGGER tabla
 * por tabla, pero no MAINTAIN (privilegio nuevo de Postgres 17). No da lectura
 * ni escritura: VACUUM, ANALYZE, REINDEX, CLUSTER, LOCK TABLE —nada que
 * PostgREST exponga—.
 */
export const LEGACY_ANON_MAINTAIN_TABLES: readonly string[] = [
  'public.app_settings',
  'public.audit_logs',
  'public.catalog_categories',
  'public.catalog_vehicle_files',
  'public.catalog_vehicle_images',
  'public.catalog_vehicles',
  'public.chat_conversation_members',
  'public.chat_conversations',
  'public.chat_messages',
  'public.contact_categories',
  'public.contact_companies',
  'public.contact_company_categories',
  'public.contact_people',
  'public.contact_person_categories',
  'public.customs_declaration_vehicles',
  'public.customs_declarations',
  'public.document_types',
  'public.event_recipients',
  'public.events',
  'public.expense_categories',
  'public.follow_ups',
  'public.help_link_hidden',
  'public.help_links',
  'public.invoice_counters',
  'public.lead_advisors',
  'public.lead_favorites',
  'public.lead_origins',
  'public.lead_phones',
  'public.lead_portal_access',
  'public.lead_strikethroughs',
  'public.lead_tag_assignments',
  'public.lead_tags',
  'public.leads',
  'public.notifications',
  'public.office_vehicle_images',
  'public.office_vehicles',
  'public.opportunities',
  'public.opportunity_state_history',
  'public.permissions',
  'public.pipeline_stages',
  'public.pipeline_transitions',
  'public.pipelines',
  'public.ports',
  'public.profiles',
  'public.push_subscriptions',
  'public.quote_attachments',
  'public.quote_comments',
  'public.quote_depreciation_factors',
  'public.quote_favorites',
  'public.quote_formula_versions',
  'public.quote_invoices',
  'public.quote_reports',
  'public.quote_revisions',
  'public.quotes',
  'public.role_permissions',
  'public.roles',
  'public.sales',
  'public.share_templates',
  'public.shipment_vehicles',
  'public.shipments',
  'public.tasks',
  'public.tax_ice_brackets',
  'public.tax_vehicle_types',
  'public.transport_rates',
  'public.transport_routes',
  'public.user_roles',
  'public.vehicle_documents',
  'public.vehicle_expenses',
  'public.vehicle_follow_ups',
  'public.vehicle_interests',
  'public.vehicle_leads',
  'public.vehicle_payments',
  'public.vehicle_reservations',
  'public.vehicle_state_history',
  'public.vehicle_state_requirements',
  'public.vehicle_state_transitions',
  'public.vehicle_states',
  'public.vehicles',
  'public.visited_items',
  'public.web_advisor_queue',
  'public.web_articles',
  'public.web_contact_requests',
  'public.web_events',
  'public.web_faqs',
  'public.web_settings',
  'public.web_testimonials',
]

export interface LegacyAnonGrant {
  object: string
  grant: string
  motivo: string
}

export const LEGACY_ANON_GRANTS: readonly LegacyAnonGrant[] = [
  {
    object: 'public.get_registration_open/0',
    grant: 'GRANT ALL ON FUNCTION public.get_registration_open() TO anon',
    motivo:
      'la única función de public con EXECUTE para anon: la consulta el login antes de que haya sesión (lista del sitio público de verify:leaks, F10)',
  },
]

/**
 * Políticas `TO public`. Las de `public` son las RESTRICTIVE de la papelera
 * anteriores al corte (`vehicle_transport`, posterior, ya estaba en
 * `RESTRICTIVE_PUBLIC_EXCEPTIONS`): no conceden nada, restan filas a todos los
 * roles, anon incluido. Las de `storage.objects` son la lectura de los buckets
 * públicos (avatars, catalog, office, web-articles): material que tiene que
 * llegar sin sesión (.claude/rules/imagenes.md, «Imágenes subidas por el usuario»).
 */
export const LEGACY_PUBLIC_POLICIES: readonly string[] = [
  'public.catalog_vehicles: catalog_vehicles: fuera de la papelera',
  'public.customs_declaration_vehicles: customs_declaration_vehicles: vehículo fuera de la papelera',
  'public.office_vehicles: office_vehicles: fuera de la papelera',
  'public.quote_reports: quote_reports: cotización fuera de la papelera',
  'public.quotes: quotes: fuera de la papelera',
  'public.shipment_vehicles: shipment_vehicles: vehículo fuera de la papelera',
  'public.vehicle_documents: vehicle_documents: vehículo fuera de la papelera',
  'public.vehicle_expenses: vehicle_expenses: vehículo fuera de la papelera',
  'public.vehicle_follow_ups: vehicle_follow_ups: vehículo fuera de la papelera',
  'public.vehicle_interests: vehicle_interests: vehículo fuera de la papelera',
  'public.vehicle_payments: vehicle_payments: vehículo fuera de la papelera',
  'public.vehicle_reservations: vehicle_reservations: vehículo fuera de la papelera',
  'public.vehicle_state_history: vehicle_state_history: vehículo fuera de la papelera',
  'public.vehicles: vehicles: fuera de la papelera',
  'storage.objects: avatar_select_public',
  'storage.objects: avatars_select_public',
  'storage.objects: catalog_read_public',
  'storage.objects: catalog_select_public',
  'storage.objects: office_select_public',
  'storage.objects: web_articles_select_public',
]

/** La clave de la excepción que cubre la violación, o `null` si ninguna. */
export function legacyAnonException(v: AnonViolation): string | null {
  if (v.object == null) {
    return null
  }
  if (
    v.kind === 'policy-abierta' &&
    LEGACY_PUBLIC_POLICIES.includes(v.object)
  ) {
    return `policy:${v.object}`
  }
  if (v.kind !== 'reabre-anon') {
    return null
  }
  if (
    LEGACY_ANON_MAINTAIN_TABLES.includes(v.object) &&
    v.reopenedBy === `GRANT MAINTAIN ON TABLE ${v.object} TO anon`
  ) {
    return `maintain:${v.object}`
  }
  const g = LEGACY_ANON_GRANTS.find(
    (e) => e.object === v.object && e.grant === v.reopenedBy,
  )
  return g ? `grant:${g.object}` : null
}

/** Todas las claves que `legacyAnonException` puede devolver. */
export const LEGACY_ANON_KEYS: readonly string[] = [
  ...LEGACY_ANON_MAINTAIN_TABLES.map((t) => `maintain:${t}`),
  ...LEGACY_ANON_GRANTS.map((g) => `grant:${g.object}`),
  ...LEGACY_PUBLIC_POLICIES.map((p) => `policy:${p}`),
]
