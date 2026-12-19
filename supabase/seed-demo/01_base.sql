-- =============================================================================
-- SEED 1 — BASE: usuarios, ajustes y motor de estados
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Es el único archivo que TRUNCA. Los otros seis solo insertan, en el orden que
-- fija supabase/config.toml (el número del archivo ES el orden).
--
-- Lo que NO trunca, a propósito: public.permissions, public.roles y
-- public.role_permissions. Son catálogo de código, los siembra la migración
-- 20260824040743_rbac_catalog_seed.sql y se dejaron SIN FK hacia profiles
-- justamente para que el CASCADE de acá no se los lleve.
-- Si se truncaran, el primer INSERT en auth.users abortaría: el trigger
-- rbac_sync_user_primary_role() busca el rol por `key` y no lo encontraría.
--
-- Todo lo demás SÍ se trunca, incluido lo que siembran otras migraciones
-- (document_types, expense_categories, quote_depreciation_factors, los estados
-- logísticos): TRUNCATE ... CASCADE arrastra a toda tabla con FK hacia
-- vehicle_states o profiles sin mirar el ON DELETE. 02_catalogos.sql los repone.
--
-- Password de todos los usuarios: "password123"
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. LIMPIAR
-- -----------------------------------------------------------------------------
TRUNCATE TABLE
  public.app_settings,
  public.audit_logs,
  public.catalog_categories,
  public.catalog_vehicle_images,
  public.catalog_vehicles,
  public.contact_categories,
  public.contact_companies,
  public.contact_company_categories,
  public.contact_people,
  public.contact_person_categories,
  public.customs_declaration_vehicles,
  public.customs_declarations,
  public.document_types,
  public.event_recipients,
  public.events,
  public.expense_categories,
  public.follow_ups,
  public.help_link_hidden,
  public.help_links,
  public.invoice_counters,
  public.lead_advisors,
  public.lead_favorites,
  public.lead_phones,
  public.lead_tag_assignments,
  public.lead_tags,
  public.leads,
  public.notifications,
  public.office_vehicle_images,
  public.office_vehicles,
  public.opportunities,
  public.opportunity_state_history,
  public.pipeline_stages,
  public.pipeline_transitions,
  public.pipelines,
  public.ports,
  public.profiles,
  public.push_subscriptions,
  public.quote_attachments,
  public.quote_comments,
  public.quote_depreciation_factors,
  public.quote_favorites,
  public.quote_invoices,
  public.quote_reports,
  public.quote_revisions,
  public.quotes,
  public.sales,
  public.shipment_vehicles,
  public.shipments,
  public.tax_ice_brackets,
  public.tax_vehicle_types,
  public.transport_rates,
  public.transport_routes,
  public.user_roles,
  public.vehicle_documents,
  public.vehicle_expenses,
  public.vehicle_follow_ups,
  public.vehicle_interests,
  public.vehicle_leads,
  public.vehicle_payments,
  public.vehicle_reservations,
  public.vehicle_state_history,
  public.vehicle_state_requirements,
  public.vehicle_state_transitions,
  public.vehicle_states,
  public.vehicles,
  public.visited_items
CASCADE;

DELETE FROM auth.users;

-- -----------------------------------------------------------------------------
-- 1. APP SETTINGS
--    (Sin interruptor de registro: el alta es sólo por invitación.)
-- -----------------------------------------------------------------------------
INSERT INTO public.app_settings (
  id,
  quote_commission, quote_documentation, quote_official_dollar,
  quote_fees_percent, quote_transfer_percent, quote_gasoline_dp_factor,
  quote_sure_percent, quote_flete, quote_gto_pto, quote_gto_garage, quote_utility,
  quote_ga_percent, quote_iva_percent, quote_ice_percent,
  quote_policy_garage_invoice, quote_policy_agencia, quote_policy_gas_and_sao,
  quote_policy_sales_invoice, quote_policy_storage,
  quote_blue_dollar, quote_hybrid_export_cost,
  quote_china_export_docs, quote_china_crane, quote_china_logistics_commission,
  quote_china_entry_docs, quote_china_ga_percent, quote_china_iva_percent,
  quote_china_ice_percent,
  quote_unified_dollar,
  quote_exchange_mode_usa, quote_exchange_mode_china, quote_exchange_mode_office,
  quote_show_bob_usa, quote_show_bob_china, quote_show_bob_office,
  quote_show_exchange_mode_official_usa, quote_show_exchange_mode_blue_usa, quote_show_exchange_mode_unified_usa, quote_show_exchange_mode_both_usa,
  quote_show_exchange_mode_official_china, quote_show_exchange_mode_blue_china, quote_show_exchange_mode_unified_china, quote_show_exchange_mode_both_china,
  quote_show_exchange_mode_official_office, quote_show_exchange_mode_blue_office, quote_show_exchange_mode_unified_office, quote_show_exchange_mode_both_office,
  quote_participation_guarantee_percent, quote_special_usa_account,
  logistics_tax_due_warn_days, logistics_eta_warn_days, logistics_stale_days_default,
  company_legal_name, company_tax_id, company_address, company_phone,
  updated_by, updated_at
) VALUES (
  1,
  500.00, 700.00, 6.9700,
  0.130000, 0.040000, 0.800000,
  0.020000, 900.00, 35.00, 200.00, 20.00,
  0.100000, 0.149400, 0.150000,
  100.00, 150.00, 70.00,
  300.00, 160.00,
  10.0000, 0.00,
  1500.00, 1000.00, 1000.00,
  700.00, 0.000000, 0.149400,
  0.000000,
  6.9700,
  'both', 'blue', 'both',
  true, true, true,
  true, true, true, true,
  true, true, true, true,
  true, true, true, true,
  0.150000, 1000.00,
  2, 3, 15,
  'Importadora Mendoza S.R.L.', '1023456789', 'Av. Banzer 3er anillo #450, Santa Cruz de la Sierra', '+591 3 3456789',
  NULL, now()
)
ON CONFLICT (id) DO UPDATE SET
  updated_at        = now();

-- -----------------------------------------------------------------------------
-- 1b. FÓRMULA DE COTIZACIÓN — 3 versiones v1 publicadas (usa/china/office)
--     Espejo EXACTO del INSERT ... SELECT de la migración
--     20260827000000_quote_formula_versions.sql. MANTENERLOS SINCRONIZADOS
--     (mismo criterio que 02_catalogos.sql con quote_depreciation_factors).
--
--     Por qué hace falta acá y no alcanza con la migración: `supabase db
--     reset` corre las migraciones ANTES que este seed, así que cuando la
--     migración intentó este mismo INSERT ... SELECT, app_settings todavía no
--     tenía la fila id=1 (recién insertada arriba) y no sembró nada. Acá sí la
--     tiene, así que este es quien realmente puebla las 3 versiones en local.
--     En producción es al revés (nunca corre un seed): la migración encuentra
--     la fila real y siembra ahí; este bloque de acá vuelve a correr sobre una
--     fila que ya tiene sus 3 versiones y el WHERE NOT EXISTS lo vuelve no-op.
-- -----------------------------------------------------------------------------
WITH s AS (SELECT * FROM public.app_settings WHERE id = 1)
INSERT INTO public.quote_formula_versions
  (import_source, version, status, params, note, published_at)
SELECT
  'usa', 1, 'published',
  jsonb_build_object(
    'quote_commission', s.quote_commission,
    'quote_documentation', s.quote_documentation,
    'quote_fees_percent', s.quote_fees_percent,
    'quote_hybrid_export_cost', s.quote_hybrid_export_cost,
    'quote_special_usa_account', s.quote_special_usa_account,
    'quote_ga_percent', s.quote_ga_percent,
    'quote_iva_percent', s.quote_iva_percent,
    'quote_ice_percent', s.quote_ice_percent,
    'quote_participation_guarantee_percent', s.quote_participation_guarantee_percent,
    'quote_gasoline_dp_factor', s.quote_gasoline_dp_factor,
    'quote_transfer_percent', s.quote_transfer_percent,
    'quote_sure_percent', s.quote_sure_percent,
    'quote_flete', s.quote_flete,
    'quote_gto_pto', s.quote_gto_pto,
    'quote_gto_garage', s.quote_gto_garage,
    'quote_utility', s.quote_utility,
    'quote_policy_garage_invoice', s.quote_policy_garage_invoice,
    'quote_policy_agencia', s.quote_policy_agencia,
    'quote_policy_gas_and_sao', s.quote_policy_gas_and_sao,
    'quote_policy_sales_invoice', s.quote_policy_sales_invoice,
    'quote_policy_storage', s.quote_policy_storage
  ),
  'Versión inicial: migrada desde app_settings al crear el versionado (20260827000000).',
  now()
FROM s
WHERE NOT EXISTS (SELECT 1 FROM public.quote_formula_versions WHERE import_source = 'usa')

UNION ALL

SELECT
  'china', 1, 'published',
  jsonb_build_object(
    'quote_china_export_docs', s.quote_china_export_docs,
    'quote_china_crane', s.quote_china_crane,
    'quote_china_deconsolidation', s.quote_china_deconsolidation,
    'quote_china_land_transport', s.quote_china_land_transport,
    'quote_china_logistics_commission', s.quote_china_logistics_commission,
    'quote_china_entry_docs', s.quote_china_entry_docs,
    'quote_china_ga_percent', s.quote_china_ga_percent,
    'quote_china_iva_percent', s.quote_china_iva_percent,
    'quote_china_ice_percent', s.quote_china_ice_percent,
    'quote_gasoline_dp_factor', s.quote_gasoline_dp_factor,
    'quote_transfer_percent', s.quote_transfer_percent,
    'quote_sure_percent', s.quote_sure_percent,
    'quote_flete', s.quote_flete,
    'quote_gto_pto', s.quote_gto_pto,
    'quote_gto_garage', s.quote_gto_garage,
    'quote_utility', s.quote_utility,
    'quote_policy_garage_invoice', s.quote_policy_garage_invoice,
    'quote_policy_agencia', s.quote_policy_agencia,
    'quote_policy_gas_and_sao', s.quote_policy_gas_and_sao,
    'quote_policy_sales_invoice', s.quote_policy_sales_invoice,
    'quote_policy_storage', s.quote_policy_storage
  ),
  'Versión inicial: migrada desde app_settings al crear el versionado (20260827000000).',
  now()
FROM s
WHERE NOT EXISTS (SELECT 1 FROM public.quote_formula_versions WHERE import_source = 'china')

UNION ALL

SELECT
  'office', 1, 'published', '{}'::jsonb,
  'Versión inicial: Oficina no tiene parámetros versionables (una venta en plaza no importa nada).',
  now()
FROM s
WHERE NOT EXISTS (SELECT 1 FROM public.quote_formula_versions WHERE import_source = 'office');

-- -----------------------------------------------------------------------------
-- 1b2. PLANTILLAS DE TARJETA DE COTIZACIÓN — 3 versiones v1 publicadas
--      (usa/china/office). GENERADO por `pnpm gen:card-seed`
--      (scripts/gen-card-seed.ts) desde la fuente de verdad ÚNICA:
--      src/features/cotizaciones/lib/card-templates/seed/{usa,china,office}.ts
--      — `docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta». NO EDITAR A MANO el bloque entre
--      los marcadores GEN:CARD-SEED: `card-seed-freshness.test.ts` compara el
--      sha256 grabado en el marcador contra el de esos tres archivos TS y
--      falla en rojo si no coincide (misma mecánica que
--      `snapshot-freshness.test.ts` con el catálogo SQL).
--
--      La migración 20260917190000_quote_card_template_versions.sql tiene su
--      propio literal, escrito a mano — es historia, no se regenera.
--      Los dos NO coinciden en contenido — esto era falso y quedó sin
--      detectar porque el WHERE NOT EXISTS de más abajo hace que el literal
--      de ESTE archivo nunca entre en una base que ya corrió esa migración
--      (todas, hoy): en diez roles (usa ×4, china ×3, office ×3) las
--      semillas TS fijan "wrap":false y el literal de la migración no.
--      `docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta» decisión 11 (2026-09-19):
--      el golden (61 fixtures) fija el HTML de ESTE literal TS, no el de la
--      v1 real que sembró la migración — en esos diez roles la v1 real no
--      emite `white-space: nowrap`. No se corrige achicando la diferencia acá
--      (esto es historia, no se reescribe): si algún día se quiere el
--      `nowrap` real, se publica una v2 con esos roles; si se prefiere que
--      las semillas TS dejen de mentir, se les sacan esos `wrap:false`. Ver
--      `docs/DECISIONES.md` (2026-09-19) para el detalle completo.
--
--      A diferencia de 1b, este INSERT no depende de app_settings (definition
--      es un literal jsonb autocontenido, no algo migrado de una columna) —
--      hace falta igual acá por el mismo motivo: `supabase db reset` corre
--      las migraciones ANTES que este seed, y en producción es al revés (la
--      migración encuentra la tabla vacía y siembra ahí; este bloque, sobre
--      una tabla que ya tiene sus 3 versiones, es no-op por el WHERE NOT
--      EXISTS).
-- -----------------------------------------------------------------------------
-- ── Semilla: las tres v1, publicadas, una sola vez ──────────────────────────
-- WHERE NOT EXISTS por import_source (idempotente): sobrevive a una
-- reaplicación manual y a que supabase/seed/01_base.sql repita el MISMO
-- literal (db reset corre las migraciones antes que el seed — ver esa
-- sección para el motivo completo). Las tres nacen 'published' versión 1
-- directamente (no 'draft'): son la definición con la que el fallback de
-- lectura de `docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta» resuelve toda cotización sin
-- card_template_version_id, así que tienen que existir publicadas desde el
-- primer momento, no esperar a que un admin las publique a mano.

-- GEN:CARD-SEED sha256:83fa8ca049d67a171d80e21bafbf414f17c200b55fe71e86d37bc766f1f52c64
INSERT INTO "public"."quote_card_template_versions"
  ("import_source", "version", "status", "definition", "note", "published_at")
SELECT
  'usa', 1, 'published',
  $usa_def${"schema":1,"source":"usa","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"teal":"#31869b","teal-light":"#4BACC6","pale-blue":"#daeef3","green":"#92d050","yellow":"#ffff99","orange":"#ffc000","yellow-bright":"#FFFF00","maroon":"#963634","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":270,"label":"Concepto"},{"id":"value","width":110,"label":"Monto"},{"id":"description","width":290,"label":"Descripción"},{"id":"exchange","width":95,"label":"Tipo de cambio"},{"id":"rate","width":70,"label":"TC"},{"id":"term","width":125,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10],"wrap":false},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisorLabel":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"right","padding":[5,10],"wrap":false},"headerAdvisorValue":{"bg":"white","fg":"ink-soft","fontSize":18,"fontWeight":700,"align":"center","padding":[5,10],"wrap":false},"title":{"bg":"teal","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambioHeader":{"bg":"teal","fg":"white","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"plazosHeader":{"bg":"teal","fg":"white","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"itemLabel":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green","fg":"ink","fontSize":16,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true,"wrap":false},"itemDescription":{"bg":"teal","fg":"white","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10]},"exchange":{"bg":"green","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"totalLabel":{"bg":"yellow-bright","fg":"ink-soft","fontSize":19,"fontWeight":900,"align":"center","padding":[14,10]},"totalValue":{"bg":"yellow-bright","fg":"ink-soft","fontSize":19,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"pale-blue","fg":"ink-soft","fontSize":14,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.25},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"bobLabel":{"bg":"maroon","fg":"white","fontSize":14,"fontWeight":900,"align":"center","padding":[5,10]},"bobValue":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"note":{"bg":"teal","fg":"white","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.35},"blank":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"left","padding":[5,10]},"garantiaLabel":{"bg":"pale-blue","fg":"ink-soft","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"garantiaValue":{"bg":"pale-blue","fg":"ink-soft","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true}},"lookups":{"category":{"by":"vehicle_type","values":{"auto":"COTIZACIÓN VEHÍCULOS A GASOLINA EEUU - BOLVIA","moto":"COTIZACIÓN MOTO EEUU - BOLIVIA","hybrid":"COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS EEUU - BOL","usa_chile":"COTIZACIÓN VEHÍCULOS EEUU - CHILE"},"default":"COTIZACIÓN"},"precioLabel":{"by":"kind","values":{"final":"Precio","preliminary":"Remate (costo aprox.)"},"default":"Remate (costo aprox.)"},"precioDesc":{"by":"kind","values":{"final":"Costo adquirido en subasta Copart/IAAI","preliminary":"Probabilidad de compra en subasta"},"default":"Probabilidad de compra en subasta"},"transporteDesc":{"by":"vehicle_type","values":{"usa_chile":"USA - Chile"},"default":"USA - Chile / Chile - Bolivia (Cbba.)"},"totalNote":{"by":"vehicle_type","values":{"usa_chile":"No incluye reparación"},"default":"Todo con papeles, fuera de Aduana Nacional Cochabamba (No incluye reparación)"}},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"{{category}}"}},{"span":["exchange","exchange"],"style":"headerAdvisorLabel","content":{"kind":"text","text":"Asesor:"}},{"span":["rate","term"],"style":"headerAdvisorValue","content":{"kind":"text","text":"{{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{title}}"}},{"span":["exchange","rate"],"style":"tipoCambioHeader","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazosHeader","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"primer-pago","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"2 días"}}],"rows":[{"id":"precio","hideWhen":[],"cells":{"label":{"content":{"kind":"text","text":"{{precioLabel}}"}},"value":{"content":{"kind":"value","variable":"auction","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"{{precioDesc}}"}}}},{"id":"cuenta-especial","hideWhen":[{"kind":"flagFalse","variable":"special_usa_account_enabled"},{"kind":"zero","variable":"special_usa_account"}],"cells":{"label":{"content":{"kind":"text","text":"Cuenta especial USA"}},"value":{"content":{"kind":"value","variable":"special_usa_account","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Cargo adicional USA"}}}},{"id":"fees","hideWhen":[{"kind":"zero","variable":"fees"}],"cells":{"label":{"content":{"kind":"text","text":"Fees / Tarifa USA"}},"value":{"content":{"kind":"value","variable":"fees","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión de subasta USA (aprox.)"}}}},{"id":"transferencia-usa","hideWhen":[{"kind":"zero","variable":"transfer_usa"}],"cells":{"label":{"content":{"kind":"text","text":"Transferencia a USA"}},"value":{"content":{"kind":"value","variable":"transfer_usa","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión giro {{transfer_percent|pct0}} %"}}}}]},{"id":"segundo-pago","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"yellow"},"content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"yellow"},"content":{"kind":"text","text":"7 días"}}],"rows":[{"id":"grua","hideWhen":[{"kind":"zero","variable":"crane"}],"cells":{"label":{"content":{"kind":"text","text":"Grúa"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"crane","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Traslado al puerto (USA)"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"hybrid-export","hideWhen":[{"kind":"flagFalse","variable":"show_hybrid_export"},{"kind":"zero","variable":"hybrid_export_cost"}],"cells":{"label":{"content":{"kind":"text","text":"Costo Export. Hybrid"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"hybrid_export_cost","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Trámite en USA"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"transporte","hideWhen":[{"kind":"zero","variable":"transport"}],"cells":{"label":{"content":{"kind":"text","text":"Transporte"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"transport","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"{{transporteDesc}}"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"comision","hideWhen":[{"kind":"zero","variable":"commission"}],"cells":{"label":{"content":{"kind":"text","text":"Comisión"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"commission","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Servicio de logística"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"documentacion","hideWhen":[{"kind":"flagFalse","variable":"show_documentation"},{"kind":"zero","variable":"documentation"}],"cells":{"label":{"content":{"kind":"text","text":"Documentación de ingreso"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"documentation","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Facturas y documentos de ingreso"},"override":{"bg":"teal-light","fg":"ink"}}}}]},{"id":"poliza","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"orange"},"content":{"kind":"text","text":"Oficial"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"orange"},"content":{"kind":"text","text":"4 meses"}}],"rows":[{"id":"nacionalizacion","hideWhen":[{"kind":"flagFalse","variable":"show_policy"},{"kind":"zero","variable":"nationalization"}],"cells":{"label":{"content":{"kind":"text","text":"Nacionalización"},"override":{"bg":"orange"}},"value":{"content":{"kind":"value","variable":"nationalization","format":"usd-suffix"},"override":{"bg":"orange"}},"description":{"content":{"kind":"text","text":"Póliza y gastos aduaneros"}}}}]}],"totals":{"aside":[{"span":["description","description"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"{{totalNote}}"}},{"span":["exchange","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL DÓLARES:"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd_display","format":"usd-prefix"}}]},{"id":"bob","hideWhen":[{"kind":"flagFalse","variable":"show_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Está es una cotización referencial. Los valores deben ajustarse según el resultado final de la subasta y el tipo de cambio del día."}}]},{"id":"garantia","hideWhen":[{"kind":"flagFalse","variable":"show_participation_guarantee"}],"cells":[{"span":["label","value"],"style":"blank","content":{"kind":"blank"}},{"span":["description","exchange"],"style":"garantiaLabel","content":{"kind":"text","text":"GARANTÍA PARA LA PARTICIPACIÓN:"}},{"span":["rate","term"],"style":"garantiaValue","content":{"kind":"value","variable":"garantia_value","format":"usd-prefix"}}]}]}$usa_def$::jsonb,
  'Versión inicial: traducción literal de usa/components/quote/client-quote-result-image.tsx (docs/plantillas-cotizacion.md).',
  now()
WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = 'usa')

UNION ALL

SELECT
  'china', 1, 'published',
  $china_def${"schema":1,"source":"china","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"navy":"#17365D","red":"#C00000","yellow":"#FFFF00","green":"#92D050","cream":"#FCE4D6","gold":"#E7B717","maroon":"#953734","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":325,"label":"Concepto"},{"id":"value","width":113,"label":"Monto"},{"id":"description","width":309,"label":"Descripción"},{"id":"exchange","width":72,"label":"Tipo de cambio"},{"id":"rate","width":50,"label":"TC"},{"id":"term","width":91,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"center","padding":[5,10],"wrap":false},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisor":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10],"wrap":false},"title":{"bg":"navy","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambio":{"bg":"red","fg":"white","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"plazos":{"bg":"yellow","fg":"ink-soft","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"itemLabel":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true,"wrap":false},"itemDescription":{"bg":"green","fg":"ink","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.2},"exchange":{"bg":"green","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"totalLabel":{"bg":"navy","fg":"white","fontSize":18,"fontWeight":900,"align":"left","padding":[12,10]},"totalValue":{"bg":"navy","fg":"yellow","fontSize":18,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"navy","fg":"white","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.25},"bobLabel":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"left","padding":[5,10]},"bobValue":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"note":{"bg":"red","fg":"white","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.3},"blank":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"left","padding":[5,10]}},"lookups":{},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"COTIZACIÓN ELECTRICOS CHINA"}},{"span":["exchange","term"],"style":"headerAdvisor","content":{"kind":"text","text":"Asesor: {{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{title}}"}},{"span":["exchange","rate"],"style":"tipoCambio","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazos","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"primer-pago","band":"green","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"1er pago"}}],"rows":[{"id":"compra","hideWhen":[{"kind":"zero","variable":"purchase_china"}],"cells":{"label":{"content":{"kind":"text","text":"COMPRA EN CHINA"}},"value":{"content":{"kind":"value","variable":"purchase_china","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Precio de compra en China"}}}},{"id":"docs-export","hideWhen":[{"kind":"zero","variable":"export_docs"}],"cells":{"label":{"content":{"kind":"text","text":"DOCUMENTOS DE EXPORTACIÓN"}},"value":{"content":{"kind":"value","variable":"export_docs","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Documentos de exportacion China"}}}},{"id":"transferencia","hideWhen":[{"kind":"zero","variable":"transfer"}],"cells":{"label":{"content":{"kind":"text","text":"TRANSFERENCIA A CHINA"}},"value":{"content":{"kind":"value","variable":"transfer","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión + 4% (transferencia a China)"}}}}]},{"id":"segundo-pago","band":"cream","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"cream"},"content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"cream"},"content":{"kind":"text","text":"2do pago"}}],"rows":[{"id":"grua","hideWhen":[{"kind":"zero","variable":"crane"}],"cells":{"label":{"content":{"kind":"text","text":"GRUA"}},"value":{"content":{"kind":"value","variable":"crane","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Traslado al puerto (China)"}}}},{"id":"maritimo","hideWhen":[{"kind":"zero","variable":"transport"}],"cells":{"label":{"content":{"kind":"text","text":"TRANSPORTE MARITIMO"}},"value":{"content":{"kind":"value","variable":"transport","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"CHINA / CHILE - IQUIQUE"}}}},{"id":"desconsolidacion","hideWhen":[{"kind":"zero","variable":"deconsolidation"}],"cells":{"label":{"content":{"kind":"text","text":"DESCONSOLIDACION"}},"value":{"content":{"kind":"value","variable":"deconsolidation","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Cargos de manipuleo / Contenedor"}}}},{"id":"terrestre","hideWhen":[{"kind":"zero","variable":"land_transport"}],"cells":{"label":{"content":{"kind":"text","text":"TRANSPORTE TERRESTRE"}},"value":{"content":{"kind":"value","variable":"land_transport","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"CHILE - IQUIQUE / BOLIVIA - CBBA"}}}},{"id":"comision","hideWhen":[{"kind":"zero","variable":"logistics_commission"}],"cells":{"label":{"content":{"kind":"text","text":"COMISION"}},"value":{"content":{"kind":"value","variable":"logistics_commission","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Servicio de logistica"}}}},{"id":"docs-ingreso","hideWhen":[{"kind":"zero","variable":"entry_docs"}],"cells":{"label":{"content":{"kind":"text","text":"DOCUMENTOS DE INGRESO"}},"value":{"content":{"kind":"value","variable":"entry_docs","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Facturas y documento de ingreso"}}}}]},{"id":"poliza","band":"gold","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"gold"},"content":{"kind":"text","text":"Oficial/Flex"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"gold"},"content":{"kind":"text","text":"4 meses"}}],"rows":[{"id":"poliza","hideWhen":[{"kind":"zero","variable":"policy_usd"}],"cells":{"label":{"content":{"kind":"text","text":"PÓLIZA"}},"value":{"content":{"kind":"value","variable":"policy_usd","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Costo de la Póliza y gastos aduaneros"}}}}]}],"totals":{"aside":[{"span":["description","exchange"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"Todo con papeles, fuera de Aduana Nacional CBBA"}},{"span":["rate","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL APROX. DÓLARES AMERICANOS:"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd_display","format":"usd-prefix"}}]},{"id":"bob","hideWhen":[{"kind":"flagFalse","variable":"show_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Está es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos."}}]}]}$china_def$::jsonb,
  'Versión inicial: traducción literal de china/components/quote/client-quote-result-image.tsx (docs/plantillas-cotizacion.md).',
  now()
WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = 'china')

UNION ALL

SELECT
  'office', 1, 'published',
  $office_def${"schema":1,"source":"office","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"green":"#1E6B3A","green-light":"#E3F5E9","green-dark":"#14512B","yellow":"#FFFF00","gray":"#D8D8D8","orange":"#F4B183","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":325,"label":"Concepto"},{"id":"value","width":113,"label":"Monto"},{"id":"description","width":309,"label":"Descripción"},{"id":"exchange","width":72,"label":"Tipo de cambio"},{"id":"rate","width":50,"label":"TC"},{"id":"term","width":91,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"center","padding":[5,10],"wrap":false},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisor":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10],"wrap":false},"title":{"bg":"green","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambio":{"bg":"green","fg":"white","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"plazos":{"bg":"yellow","fg":"ink-soft","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"itemLabel":{"bg":"green-light","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green-light","fg":"ink","fontSize":17,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true,"wrap":false},"itemDescription":{"bg":"green-light","fg":"ink","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.2},"exchange":{"bg":"green-light","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green-light","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.15},"totalLabel":{"bg":"green-light","fg":"ink-soft","fontSize":18,"fontWeight":900,"align":"left","padding":[12,10]},"totalValue":{"bg":"green-light","fg":"ink-soft","fontSize":18,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"gray","fg":"ink-soft","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10],"lineHeight":1.25},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"bobLabel":{"bg":"green-dark","fg":"white","fontSize":16,"fontWeight":900,"align":"left","padding":[5,10]},"bobValue":{"bg":"green-dark","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"note":{"bg":"green","fg":"white","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.3},"blank":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"left","padding":[5,10]}},"lookups":{},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"VENTA EN OFICINA"}},{"span":["exchange","term"],"style":"headerAdvisor","content":{"kind":"text","text":"Asesor: {{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{title}}"}},{"span":["exchange","rate"],"style":"tipoCambio","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazos","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"contado","band":"green-light","hideWhenEmpty":true,"aside":[{"span":["exchange","exchange"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["rate","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"value","variable":"rate","format":"rate"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"Contado"}}],"rows":[{"id":"precio-acordado","hideWhen":[],"cells":{"label":{"content":{"kind":"text","text":"PRECIO ACORDADO"}},"value":{"content":{"kind":"value","variable":"agreed_price","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Precio de venta del vehículo"}}}},{"id":"descuento","hideWhen":[{"kind":"zero","variable":"discount"}],"cells":{"label":{"content":{"kind":"text","text":"DESCUENTO"}},"value":{"content":{"kind":"value","variable":"discount","format":"usd-suffix"},"override":{"bg":"orange"}},"description":{"content":{"kind":"text","text":"Rebaja aplicada, ya restada del total"}}}}]}],"totals":{"aside":[{"span":["description","exchange"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"Vehículo disponible en oficina, con papeles al día"}},{"span":["rate","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL DÓLARES:"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd","format":"usd-prefix"}}]},{"id":"bob-simple","hideWhen":[{"kind":"flagFalse","variable":"show_bob"},{"kind":"flagTrue","variable":"has_official_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]},{"id":"bob-paralelo","hideWhen":[{"kind":"flagFalse","variable":"show_bob"},{"kind":"flagFalse","variable":"has_official_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS (PARALELO):"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]},{"id":"bob-oficial","hideWhen":[{"kind":"flagFalse","variable":"show_bob"},{"kind":"flagFalse","variable":"has_official_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS (OFICIAL):"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob_official","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos."}}]}]}$office_def$::jsonb,
  'Versión inicial: traducción literal de office/components/quote/client-quote-result-image.tsx (docs/plantillas-cotizacion.md).',
  now()
WHERE NOT EXISTS (SELECT 1 FROM "public"."quote_card_template_versions" WHERE import_source = 'office');
-- /GEN:CARD-SEED

-- -----------------------------------------------------------------------------
-- 1c. WEB_SETTINGS — mismo problema que app_settings: el TRUNCATE de arriba
--     no la lista, pero la arrastra igual (web_settings.updated_by → profiles
--     por FK, y profiles sí está truncada). Sin este INSERT, después de
--     `supabase db reset` la fila singleton (id = 1) que crea la propia
--     migración 20260901000000_web_publicacion.sql queda vacía, y las tres
--     vistas públicas (web.vehiculos_usa/china/oficina) devuelven cero filas
--     para siempre: su WHERE exige web_settings.show_usa/show_china/
--     show_office, que sale NULL sin esta fila.
--
--     updated_by se deja NULL a propósito (mismo truco que usa app_settings
--     arriba): así no depende de que profiles ya exista en este punto del
--     archivo. show_usa/show_china/show_office/show_prices_bob/
--     contact_ttl_minutes/sticky_days/max_open_requests_default no se listan:
--     sus defaults de columna (true/true/true/true/30/30/3) ya son los
--     valores "razonables para desarrollo" que sugiere docs/web-publica.md.
-- -----------------------------------------------------------------------------
INSERT INTO public.web_settings (
  id, whatsapp_fallback, office_address, office_city, office_hours
) VALUES (
  1, '+59170000000', 'Av. Banzer 3er anillo #450, Santa Cruz de la Sierra',
  'Santa Cruz de la Sierra', 'Lunes a sábado, 8:30 a 18:30'
)
ON CONFLICT (id) DO UPDATE SET
  whatsapp_fallback = EXCLUDED.whatsapp_fallback,
  office_address    = EXCLUDED.office_address,
  office_city       = EXCLUDED.office_city,
  office_hours      = EXCLUDED.office_hours,
  updated_at        = now();

-- El trigger de auth.users sólo admite altas con una invitación pendiente (alta sólo por invitación). Los seeds insertan
-- por SQL y pasan con este permiso explícito, de esta transacción: GoTrue nunca lo fija.
SET LOCAL ip.alta_sin_invitacion = 'on';

-- -----------------------------------------------------------------------------
-- 2. USUARIOS (auth.users) — 9
--    El trigger handle_new_user crea el profile, rbac_sync_user_primary_role le
--    asigna el rol primario en user_roles y trg_seed_pipeline_on_profile le crea
--    su embudo por defecto con 5 etapas. Nada de eso se siembra a mano.
--
--    No se insertan filas en auth.identities: GoTrue autentica por email/password
--    contra auth.users y el login funciona sin ellas (verificado contra el
--    endpoint /auth/v1/token del stack local).
-- -----------------------------------------------------------------------------
INSERT INTO auth.users (
  instance_id, id, aud, role,
  email, encrypted_password,
  email_confirmed_at, invited_at, confirmation_token, confirmation_sent_at,
  recovery_token, recovery_sent_at,
  email_change_token_new, email_change, email_change_sent_at,
  last_sign_in_at, raw_app_meta_data, raw_user_meta_data,
  is_super_admin, created_at, updated_at,
  phone, phone_confirmed_at, phone_change, phone_change_token, phone_change_sent_at,
  email_change_token_current, email_change_confirm_status,
  banned_until, reauthentication_token, reauthentication_sent_at,
  is_sso_user, deleted_at
)
SELECT
  '00000000-0000-0000-0000-000000000000',
  u.id, 'authenticated', 'authenticated',
  u.email,
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  u.last_sign_in_at,
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object('full_name', u.full_name),
  false, u.created_at, now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
FROM (VALUES
  ('00000000-0000-0000-0000-000000000001'::uuid, 'owner@importadora.bo',     'Carlos Mendoza',  now() - interval '2 hours', now() - interval '3 years'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'admin@importadora.bo',     'Laura Quispe',    now() - interval '5 hours', now() - interval '2 years'),
  ('00000000-0000-0000-0000-000000000003'::uuid, 'asesor1@importadora.bo',   'Miguel Torrez',   now() - interval '1 hour',  now() - interval '18 months'),
  ('00000000-0000-0000-0000-000000000004'::uuid, 'asesor2@importadora.bo',   'Sofía Ramos',     now() - interval '3 hours', now() - interval '14 months'),
  ('00000000-0000-0000-0000-000000000005'::uuid, 'asesor3@importadora.bo',   'Diego Vargas',    now() - interval '1 day',   now() - interval '9 months'),
  ('00000000-0000-0000-0000-000000000006'::uuid, 'bloqueado@importadora.bo', 'Pedro Bloqueo',   now() - interval '12 days', now() - interval '2 years'),
  ('00000000-0000-0000-0000-000000000007'::uuid, 'admin2@importadora.bo',    'Andrea Peñaloza', now() - interval '8 hours', now() - interval '11 months'),
  ('00000000-0000-0000-0000-000000000008'::uuid, 'asesor4@importadora.bo',   'Ricardo Suárez',  now() - interval '2 days',  now() - interval '6 months'),
  ('00000000-0000-0000-0000-000000000009'::uuid, 'asesor5@importadora.bo',   'Valeria Ortiz',   now() - interval '4 days',  now() - interval '3 months')
) AS u(id, email, full_name, last_sign_in_at, created_at);

-- -----------------------------------------------------------------------------
-- 3. PERFILES
--    Los creó handle_new_user con el full_name del metadata; acá se completan
--    rol, contacto y los casos borde (bloqueado, inactivo, sin avatar).
--
--    El UPDATE de `role` vuelve a disparar rbac_sync_user_primary_role, que
--    reemplaza el rol primario en user_roles. Por eso no hace falta —ni hay que—
--    tocar user_roles a mano.
-- -----------------------------------------------------------------------------
UPDATE public.profiles p SET
  handle    = d.handle,
  phone     = d.phone,
  role      = d.role,
  bio       = d.bio,
  social_wa = d.social_wa,
  address   = d.address,
  avatar_url = d.avatar_url
FROM (VALUES
  ('00000000-0000-0000-0000-000000000001'::uuid, 'carlos-mendoza',  '+591 70012345', 'owner'::public.user_role,   'Dueño de Importadora Mendoza. 15 años en el rubro automotriz.',              '+59170012345', 'Santa Cruz de la Sierra', 'https://picsum.photos/seed/carlos/200/200'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'laura-quispe',    '+591 70023456', 'admin'::public.user_role,   'Administradora general. Gestión de operaciones y equipo.',                     '+59170023456', 'Santa Cruz de la Sierra', 'https://picsum.photos/seed/laura/200/200'),
  ('00000000-0000-0000-0000-000000000003'::uuid, 'miguel-torrez',   '+591 70034567', 'advisor'::public.user_role, 'Asesor especialista en SUVs y pickups. 3 años de experiencia.',                '+59170034567', 'Santa Cruz de la Sierra', 'https://picsum.photos/seed/miguel/200/200'),
  ('00000000-0000-0000-0000-000000000004'::uuid, 'sofia-ramos',     '+591 70045678', 'advisor'::public.user_role, 'Asesora de ventas, especialista en vehículos eléctricos e híbridos.',          '+59170045678', 'Cochabamba',              'https://picsum.photos/seed/sofia/200/200'),
  ('00000000-0000-0000-0000-000000000005'::uuid, 'diego-vargas',    '+591 70056789', 'advisor'::public.user_role, 'Asesor junior. Especialidad en sedanes y vehículos económicos.',               '+59170056789', 'La Paz',                  NULL),
  ('00000000-0000-0000-0000-000000000006'::uuid, 'pedro-bloqueo',   '+591 70067890', 'advisor'::public.user_role, 'Asesor con acceso suspendido.',                                                '+59170067890', 'Santa Cruz de la Sierra', NULL),
  ('00000000-0000-0000-0000-000000000007'::uuid, 'andrea-penaloza', '+591 70078901', 'admin'::public.user_role,   'Administradora de logística e importaciones. Coordina embarques y aduana.',    '+59170078901', 'Iquique, Chile',          'https://picsum.photos/seed/andrea/200/200'),
  ('00000000-0000-0000-0000-000000000008'::uuid, 'ricardo-suarez',  '+591 70089012', 'advisor'::public.user_role, 'Asesor de camionetas de trabajo y flotas corporativas.',                       '+59170089012', 'Santa Cruz de la Sierra', 'https://picsum.photos/seed/ricardo/200/200'),
  ('00000000-0000-0000-0000-000000000009'::uuid, 'valeria-ortiz',   '+591 70090123', 'advisor'::public.user_role, 'Asesora recién incorporada. En periodo de inducción.',                         '+59170090123', 'Tarija',                  NULL)
) AS d(id, handle, phone, role, bio, social_wa, address, avatar_url)
WHERE p.id = d.id;

-- Caso borde: usuario BLOQUEADO (no puede operar; assert_not_blocked lo frena).
UPDATE public.profiles SET
  is_blocked     = true,
  blocked_at     = now() - interval '10 days',
  blocked_by     = '00000000-0000-0000-0000-000000000001',
  blocked_reason = 'Incumplimiento de políticas internas de la empresa.'
WHERE id = '00000000-0000-0000-0000-000000000006';

-- Caso borde: usuario INACTIVO (dado de baja, distinto de bloqueado — no
-- aparece en selectores de asesor pero conserva su histórico).
UPDATE public.profiles SET is_active = false
WHERE id = '00000000-0000-0000-0000-000000000009';

-- El importador de la empresa, para las cotizaciones que lo muestran.
UPDATE public.app_settings SET importer_profile_id = '00000000-0000-0000-0000-000000000001' WHERE id = 1;

-- -----------------------------------------------------------------------------
-- 4. ESTADOS DE VEHÍCULOS  (el embudo de vehículos sigue siendo global)
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_states (
  id, name, description, color, icon,
  is_initial, is_final, allowed_roles, sort_order, created_by
) VALUES
  ('b0000000-0000-0000-0000-000000000001', 'En subasta', 'El vehículo está siendo subastado. Se monitorea auction_end_at para procesar automáticamente cuando concluya.', '#4f46e5', 'gavel', true, false, ARRAY['owner','admin','advisor']::public.user_role[], 10, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'Pendiente de resultado', 'La subasta concluyó. Se espera confirmar si fue ganada o perdida.', '#7c3aed', 'clock-question', false, false, ARRAY['owner','admin']::public.user_role[], 20, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000003', 'Subasta ganada', 'La subasta fue ganada. El vehículo pasa al flujo de importación.', '#059669', 'circle-check', false, false, ARRAY['owner','admin']::public.user_role[], 30, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000004', 'Subasta perdida', 'La subasta fue perdida. Estado final: el vehículo no se importará.', '#dc2626', 'circle-x', false, true, ARRAY['owner','admin']::public.user_role[], 35, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000005', 'En tránsito', 'El vehículo está siendo transportado desde el país de origen.', '#f97316', 'ship', false, false, ARRAY['owner','admin']::public.user_role[], 40, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000006', 'En aduana', 'El vehículo llegó al puerto/aduana. Se están tramitando declaraciones y pagos arancelarios.', '#f59e0b', 'building-bank', false, false, ARRAY['owner','admin']::public.user_role[], 50, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000007', 'Liberado de aduana', 'Los trámites aduaneros están aprobados. El vehículo espera transporte al patio.', '#eab308', 'clipboard-check', false, false, ARRAY['owner','admin']::public.user_role[], 60, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000008', 'En reparación / preparación', 'El vehículo está en el taller para reparaciones o acondicionamiento previo a la venta.', '#0891b2', 'tool', false, false, ARRAY['owner','admin']::public.user_role[], 70, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000009', 'En patio', 'El vehículo está disponible en el patio de ventas.', '#0d9488', 'parking', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 80, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000010', 'Reservado', 'Un cliente específico tiene reservado el vehículo.', '#9333ea', 'bookmark', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 90, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000011', 'Pago parcial', 'El cliente realizó al menos un pago pero no el monto total.', '#15803d', 'coin', false, false, ARRAY['owner','admin']::public.user_role[], 100, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000012', 'Pago completo', 'El vehículo está 100% pagado. Pendiente de entrega formal.', '#166534', 'credit-card', false, false, ARRAY['owner','admin']::public.user_role[], 110, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000013', 'En proceso de entrega', 'Se están coordinando los trámites finales de transferencia y entrega física.', '#0284c7', 'truck-delivery', false, false, ARRAY['owner','admin']::public.user_role[], 120, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000014', 'Entregado', 'El vehículo fue entregado físicamente al cliente. Estado final exitoso.', '#6b7280', 'flag-check', false, true, ARRAY['owner']::public.user_role[], 130, '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000015', 'Cancelado', 'La operación fue cancelada antes de completarse. Estado final.', '#991b1b', 'ban', false, true, ARRAY['owner','admin']::public.user_role[], 999, '00000000-0000-0000-0000-000000000001');

-- -----------------------------------------------------------------------------
-- 5. TRANSICIONES DE ESTADOS DE VEHÍCULOS
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_state_transitions (
  from_state_id, to_state_id, allowed_roles, created_by
) VALUES
  ('b0000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000012', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000011', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000013', 'b0000000-0000-0000-0000-000000000014', ARRAY['owner']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000009', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000009', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000013', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000013', 'b0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000007', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000009', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000005', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000015', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000004', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000011', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000010', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000012', 'b0000000-0000-0000-0000-000000000013', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000010', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001');

-- Vitrina: qué estados son "vistos por el público" en la web
-- (vehicle_states.is_public_listing, 20260901000000_web_publicacion.sql).
-- Arranca en false por columna para los 15 sembrados arriba a propósito; sin
-- este UPDATE, web.vehiculos_usa devuelve cero filas pase lo que pase con
-- web_settings.show_usa. 'En patio' es el estado final real tras
-- nacionalización (no 'En patio/warehouse USA', sembrado en 02_catalogos.sql:
-- ese es un estado temprano, el vehículo todavía ni salió de EE. UU. — no
-- corresponde publicarlo como disponible). 'En subasta' suma las unidades que
-- todavía se están importando.
UPDATE public.vehicle_states SET is_public_listing = true
 WHERE id IN (
   'b0000000-0000-0000-0000-000000000001', -- En subasta
   'b0000000-0000-0000-0000-000000000009'  -- En patio
 );

-- -----------------------------------------------------------------------------
-- 6. Autor del último cambio de ajustes.
-- -----------------------------------------------------------------------------
UPDATE public.app_settings SET
  updated_by        = '00000000-0000-0000-0000-000000000001',
  updated_at        = now()
WHERE id = 1;

COMMIT;
