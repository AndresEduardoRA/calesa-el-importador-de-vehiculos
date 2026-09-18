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
-- justamente para que el CASCADE de acá no se los lleve (docs/rbac/README.md
-- §4.1). Si se truncaran, el primer INSERT en auth.users abortaría: el trigger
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
--    registration_open = true de arranque: el trigger block_signup_when_closed
--    aborta TODO INSERT en auth.users si está cerrado. Se cierra al final.
-- -----------------------------------------------------------------------------
INSERT INTO public.app_settings (
  id, registration_open,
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
  quote_participation_guarantee_percent, quote_special_usa_account,
  logistics_tax_due_warn_days, logistics_eta_warn_days, logistics_stale_days_default,
  company_legal_name, company_tax_id, company_address, company_phone,
  updated_by, updated_at
) VALUES (
  1, true,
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
  0.150000, 1000.00,
  2, 3, 15,
  'Importadora Mendoza S.R.L.', '1023456789', 'Av. Banzer 3er anillo #450, Santa Cruz de la Sierra', '+591 3 3456789',
  NULL, now()
)
ON CONFLICT (id) DO UPDATE SET
  registration_open = true,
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
-- 6. Cerrar el registro de la app. Cambia a `true` si quieres dejarlo abierto.
-- -----------------------------------------------------------------------------
UPDATE public.app_settings SET
  registration_open = false,
  updated_by        = '00000000-0000-0000-0000-000000000001',
  updated_at        = now()
WHERE id = 1;

COMMIT;
