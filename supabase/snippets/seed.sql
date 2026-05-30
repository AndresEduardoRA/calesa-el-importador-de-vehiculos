-- =============================================================================
-- SEED DE PRUEBAS — App de Importación de Vehículos
-- Compatible con Supabase v2.102.0
-- Ejecutar: supabase db reset (aplica migrations + seed automáticamente)
--           o manualmente: psql -f seed.sql
-- =============================================================================

-- ⚠️  IMPORTANTE: Este seed asume que auth.users NO tiene triggers de email.
--     En local, Supabase no envía emails reales, así que los usuarios se crean
--     directamente en auth.users con password hasheado (bcrypt de "password123").

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. LIMPIAR DATOS PREVIOS (orden inverso de dependencias)
-- -----------------------------------------------------------------------------
TRUNCATE TABLE
  public.notifications,
  public.audit_logs,
  public.vehicle_payments,
  public.vehicle_interests,
  public.vehicle_leads,
  public.vehicle_follow_ups,
  public.vehicle_state_history,
  public.vehicle_state_transitions,
  public.vehicle_states,
  public.vehicles,
  public.follow_ups,
  public.lead_phones,
  public.lead_state_history,
  public.lead_state_transitions,
  public.lead_states,
  public.lead_advisors,
  public.leads,
  public.quotes,
  public.events,
  public.profiles
CASCADE;

-- Limpiar usuarios de auth (local)
DELETE FROM auth.users;

-- -----------------------------------------------------------------------------
-- 0b. APP SETTINGS — debe existir ANTES de insertar auth.users
--     El trigger block_signup_when_closed() lee registration_open de esta tabla.
--     Si no existe el registro, COALESCE devuelve false y bloquea el INSERT.
-- -----------------------------------------------------------------------------
INSERT INTO public.app_settings (
  id, registration_open,
  quote_commission, quote_documentation, quote_official_dollar,
  quote_blue_dollar, quote_fees_percent, quote_transfer_percent,
  quote_gasoline_dp_factor, quote_sure_percent, quote_flete,
  quote_gto_pto, quote_gto_garage, quote_utility,
  quote_ga_percent, quote_iva_percent, quote_ice_percent,
  quote_policy_garage_invoice, quote_policy_agencia,
  quote_policy_gas_and_sao, quote_policy_sales_invoice,
  quote_policy_storage, quote_hybrid_export_cost,
  updated_at
) VALUES (
  1, true,  -- ← registration_open = true para que el trigger permita los INSERTs
  500, 700, 6.97,
  10.50, 0.13, 0.04,
  0.80, 0.02, 900,
  35, 200, 20,
  0.10, 0.1494, 0.15,
  100, 150,
  70, 300,
  160, 250,
  now()
)
ON CONFLICT (id) DO UPDATE SET
  registration_open        = true,  -- asegurar que está abierto durante el seed
  quote_blue_dollar        = EXCLUDED.quote_blue_dollar,
  quote_hybrid_export_cost = EXCLUDED.quote_hybrid_export_cost,
  updated_at               = EXCLUDED.updated_at;

-- -----------------------------------------------------------------------------
-- 1. USUARIOS EN AUTH.USERS
--    Supabase local requiere varios campos adicionales para que los usuarios
--    aparezcan correctamente en el Dashboard y funcionen en el cliente.
--    Se insertan uno a uno para mayor claridad.
--    Password para todos: "password123"
-- -----------------------------------------------------------------------------

-- Owner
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000001',
  'authenticated', 'authenticated',
  'owner@importadora.bo',
  crypt('password123', gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Carlos Mendoza"}',
  false, now(), now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
);

-- Admin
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000002',
  'authenticated', 'authenticated',
  'admin@importadora.bo',
  crypt('password123', gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Laura Quispe"}',
  false, now(), now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
);

-- Asesor 1 - Miguel Torrez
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000003',
  'authenticated', 'authenticated',
  'asesor1@importadora.bo',
  crypt('password123', gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Miguel Torrez"}',
  false, now(), now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
);

-- Asesor 2 - Sofía Ramos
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000004',
  'authenticated', 'authenticated',
  'asesor2@importadora.bo',
  crypt('password123', gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Sofía Ramos"}',
  false, now(), now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
);

-- Asesor 3 - Diego Vargas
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000005',
  'authenticated', 'authenticated',
  'asesor3@importadora.bo',
  crypt('password123', gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Diego Vargas"}',
  false, now(), now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
);

-- Asesor bloqueado - Pedro Bloqueo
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000006',
  'authenticated', 'authenticated',
  'bloqueado@importadora.bo',
  crypt('password123', gen_salt('bf', 10)),
  now(), NULL, '', NULL,
  '', NULL,
  '', '', NULL,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Pedro Bloqueo"}',
  false, now(), now(),
  NULL, NULL, '', '', NULL,
  '', 0,
  NULL, '', NULL,
  false, NULL
);


-- -----------------------------------------------------------------------------
-- 2. PERFILES
--    El trigger handle_new_user ya los creó al insertar en auth.users.
--    Solo necesitamos UPDATE para asignar roles, handles y datos extra.
-- -----------------------------------------------------------------------------
UPDATE public.profiles SET
  full_name  = 'Carlos Mendoza',
  handle     = 'carlos-mendoza',
  phone      = '+591 70012345',
  role       = 'owner',
  bio        = 'Dueño de Importadora Mendoza. 15 años en el rubro automotriz.',
  social_wa  = '+59170012345'
WHERE id = '00000000-0000-0000-0000-000000000001';

UPDATE public.profiles SET
  full_name  = 'Laura Quispe',
  handle     = 'laura-quispe',
  phone      = '+591 70023456',
  role       = 'admin',
  bio        = 'Administradora general. Gestión de operaciones y equipo.',
  social_wa  = '+59170023456'
WHERE id = '00000000-0000-0000-0000-000000000002';

UPDATE public.profiles SET
  full_name  = 'Miguel Torrez',
  handle     = 'miguel-torrez',
  phone      = '+591 70034567',
  role       = 'advisor',
  bio        = 'Asesor especialista en SUVs y pickups. 3 años de experiencia.',
  social_wa  = '+59170034567'
WHERE id = '00000000-0000-0000-0000-000000000003';

UPDATE public.profiles SET
  full_name  = 'Sofía Ramos',
  handle     = 'sofia-ramos',
  phone      = '+591 70045678',
  role       = 'advisor',
  bio        = 'Asesora de ventas, especialista en vehículos eléctricos e híbridos.',
  social_wa  = '+59170045678'
WHERE id = '00000000-0000-0000-0000-000000000004';

UPDATE public.profiles SET
  full_name  = 'Diego Vargas',
  handle     = 'diego-vargas',
  phone      = '+591 70056789',
  role       = 'advisor',
  bio        = 'Asesor junior. Especialidad en sedanes y vehículos económicos.',
  social_wa  = '+59170056789'
WHERE id = '00000000-0000-0000-0000-000000000005';

UPDATE public.profiles SET
  full_name      = 'Pedro Bloqueo',
  handle         = 'pedro-bloqueo',
  phone          = '+591 70067890',
  role           = 'advisor',
  is_blocked     = true,
  blocked_at     = now() - interval '10 days',
  blocked_by     = '00000000-0000-0000-0000-000000000001',
  blocked_reason = 'Incumplimiento de políticas internas de la empresa.'
WHERE id = '00000000-0000-0000-0000-000000000006';

-- -----------------------------------------------------------------------------
-- 3. APP SETTINGS — actualizar ahora que el owner ya existe como perfil
-- -----------------------------------------------------------------------------
UPDATE public.app_settings SET
  registration_open = false,  -- cerrar registro una vez terminado el seed
  updated_by        = '00000000-0000-0000-0000-000000000001',
  updated_at        = now()
WHERE id = 1;

-- -----------------------------------------------------------------------------
-- 4. ESTADOS DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_states (
  id, name, description, color, icon,
  is_initial, is_final, sort_order, created_by
) VALUES
  (
    'a0000000-0000-0000-0000-000000000001',
    'Nuevo Contacto', 'Lead recién registrado, sin seguimiento aún.',
    '#3b82f6', 'user-plus', true, false, 1,
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'a0000000-0000-0000-0000-000000000002',
    'En Seguimiento', 'Se está trabajando activamente con el lead.',
    '#f59e0b', 'phone', false, false, 2,
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'a0000000-0000-0000-0000-000000000003',
    'Cotización Enviada', 'Se envió una cotización formal al lead.',
    '#8b5cf6', 'file-text', false, false, 3,
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'a0000000-0000-0000-0000-000000000004',
    'Negociación', 'El lead está evaluando y negociando condiciones.',
    '#ec4899', 'handshake', false, false, 4,
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'a0000000-0000-0000-0000-000000000005',
    'Cliente Ganado', 'El lead se convirtió en cliente (compra confirmada).',
    '#10b981', 'check-circle', false, true, 5,
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'a0000000-0000-0000-0000-000000000006',
    'Perdido', 'El lead no concretó la compra.',
    '#6b7280', 'x-circle', false, true, 6,
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'a0000000-0000-0000-0000-000000000007',
    'En Espera', 'El lead está esperando disponibilidad de vehículo o financiamiento.',
    '#0ea5e9', 'clock', false, false, 7,
    '00000000-0000-0000-0000-000000000001'
  );

-- Transiciones de estados de leads
INSERT INTO public.lead_state_transitions (
  from_state_id, to_state_id, allowed_roles, created_by
) VALUES
  -- Desde Nuevo Contacto
  ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  -- Desde En Seguimiento
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000007', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  -- Desde Cotización Enviada
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000006', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002', NULL, '00000000-0000-0000-0000-000000000001'),
  -- Desde Negociación
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000006', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000007', NULL, '00000000-0000-0000-0000-000000000001'),
  -- Desde En Espera
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000002', NULL, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001');

-- -----------------------------------------------------------------------------
-- 5. ESTADOS DE VEHÍCULOS
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_states (
  id, name, description, color, icon,
  is_initial, is_final, sort_order, allowed_roles, created_by
) VALUES
  (
    'b0000000-0000-0000-0000-000000000001',
    'En Subasta', 'Vehículo participando activamente en subasta.',
    '#f59e0b', 'gavel', true, false, 1,
    ARRAY['owner','admin','advisor']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000002',
    'Subasta Ganada', 'Se ganó la subasta, en proceso de pago/trámites en USA.',
    '#3b82f6', 'trophy', false, false, 2,
    ARRAY['owner','admin']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000003',
    'Subasta Perdida', 'No se ganó la subasta.',
    '#6b7280', 'x-circle', false, true, 3,
    ARRAY['owner','admin']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000004',
    'En Tránsito', 'Vehículo en camino desde USA a Bolivia.',
    '#8b5cf6', 'truck', false, false, 4,
    ARRAY['owner','admin']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000005',
    'En Aduana', 'Vehículo retenido en aduana boliviana para despacho.',
    '#ec4899', 'clipboard', false, false, 5,
    ARRAY['owner','admin']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000006',
    'Disponible', 'Vehículo disponible para venta en stock.',
    '#10b981', 'check-circle', false, false, 6,
    ARRAY['owner','admin','advisor']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000007',
    'Reservado', 'Vehículo reservado para un cliente específico.',
    '#0ea5e9', 'lock', false, false, 7,
    ARRAY['owner','admin']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'b0000000-0000-0000-0000-000000000008',
    'Vendido', 'Vehículo vendido y entregado al cliente.',
    '#1d4ed8', 'star', false, true, 8,
    ARRAY['owner']::public.user_role[],
    '00000000-0000-0000-0000-000000000001'
  );

-- Transiciones de estados de vehículos
INSERT INTO public.vehicle_state_transitions (
  from_state_id, to_state_id, allowed_roles, created_by
) VALUES
  ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000005', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000007', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000008', ARRAY['owner']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000006', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000008', ARRAY['owner']::public.user_role[], '00000000-0000-0000-0000-000000000001');

-- -----------------------------------------------------------------------------
-- 6. LEADS (sin trigger prepare_lead — insertamos hash directo)
--    Usamos INSERT INTO leads directo deshabilitando triggers temporalmente
--    porque prepare_lead genera password aleatorio que puede complicar pruebas.
-- -----------------------------------------------------------------------------

-- Desactivar trigger de prepare_lead temporalmente para controlar passwords
ALTER TABLE public.leads DISABLE TRIGGER trg_prepare_lead;
ALTER TABLE public.leads DISABLE TRIGGER trg_log_leads;
ALTER TABLE public.leads DISABLE TRIGGER trg_create_lead_owner_advisor;

INSERT INTO public.leads (
  id, full_name, primary_phone, type, address, age, notes,
  current_state_id,
  portal_password_hash, portal_password_expires_at,
  created_by, last_follow_up_at, created_at, updated_at
) VALUES
  -- Lead 1: Prospecto activo — Miguel (asesor1)
  (
    'c0000000-0000-0000-0000-000000000001',
    'Roberto Salinas Pedraza', '+591 77711001', 'prospect',
    'Av. Arce 1234, La Paz', 38,
    'Interesado en SUV grande. Tiene presupuesto de hasta $30,000. Prefiere automático.',
    'a0000000-0000-0000-0000-000000000002',
    crypt('LEAD0001', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '2 days', now() - interval '15 days', now() - interval '2 days'
  ),
  -- Lead 2: Prospecto con cotización — Sofía (asesor2)
  (
    'c0000000-0000-0000-0000-000000000002',
    'Ana María Villanueva', '+591 77722002', 'prospect',
    'Calle Potosí 567, Cochabamba', 32,
    'Quiere un híbrido o eléctrico. Muy interesada en Toyota RAV4 Hybrid.',
    'a0000000-0000-0000-0000-000000000003',
    crypt('LEAD0002', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000004',
    now() - interval '1 day', now() - interval '20 days', now() - interval '1 day'
  ),
  -- Lead 3: Cliente ganado — Miguel (asesor1)
  (
    'c0000000-0000-0000-0000-000000000003',
    'Jorge Luis Mamani', '+591 77733003', 'client',
    'Av. América 890, Cochabamba', 45,
    'Cliente recurrente. Ya compró 2 vehículos. Muy puntual con pagos.',
    'a0000000-0000-0000-0000-000000000005',
    crypt('LEAD0003', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '5 days', now() - interval '60 days', now() - interval '5 days'
  ),
  -- Lead 4: Prospecto en negociación — Sofía (asesor2)
  (
    'c0000000-0000-0000-0000-000000000004',
    'Carmen Beatriz Flores', '+591 77744004', 'prospect',
    'Zona Sur, La Paz', 29,
    'Busca sedan ejecutivo. Comparando entre BMW y Mercedes importados.',
    'a0000000-0000-0000-0000-000000000004',
    crypt('LEAD0004', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000004',
    now() - interval '3 days', now() - interval '10 days', now() - interval '3 days'
  ),
  -- Lead 5: Perdido — Diego (asesor3)
  (
    'c0000000-0000-0000-0000-000000000005',
    'Luis Fernando Chávez', '+591 77755005', 'prospect',
    'Av. Bush 321, Santa Cruz', 52,
    'No prosperó. El cliente optó por comprar localmente un usado.',
    'a0000000-0000-0000-0000-000000000006',
    crypt('LEAD0005', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000005',
    now() - interval '30 days', now() - interval '45 days', now() - interval '30 days'
  ),
  -- Lead 6: Nuevo contacto — Diego (asesor3)
  (
    'c0000000-0000-0000-0000-000000000006',
    'Paola Jiménez Rocha', '+591 77766006', 'prospect',
    'Calle Lanza 789, La Paz', 27,
    'Primer contacto por WhatsApp. Quiere pickup doble cabina.',
    'a0000000-0000-0000-0000-000000000001',
    crypt('LEAD0006', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000005',
    NULL, now() - interval '2 days', now() - interval '2 days'
  ),
  -- Lead 7: En espera — Miguel (asesor1), compartido con Sofía
  (
    'c0000000-0000-0000-0000-000000000007',
    'Andrés Mamani Copa', '+591 77777007', 'prospect',
    'El Alto, La Paz', 41,
    'Espera que llegue el modelo 2024 de Toyota Fortuner.',
    'a0000000-0000-0000-0000-000000000007',
    crypt('LEAD0007', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '7 days', now() - interval '25 days', now() - interval '7 days'
  ),
  -- Lead 8: Lead inactivo (sin actividad en más de 3 meses) — para probar acquire_inactive_lead
  (
    'c0000000-0000-0000-0000-000000000008',
    'Elena Rodríguez Paz', '+591 77788008', 'prospect',
    'Tarija, Bolivia', 35,
    'Lead abandonado. Sin respuesta desde hace meses.',
    'a0000000-0000-0000-0000-000000000001',
    crypt('LEAD0008', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000005',
    now() - interval '4 months', now() - interval '5 months', now() - interval '4 months'
  ),
  -- Lead 9: Cliente activo — owner directamente
  (
    'c0000000-0000-0000-0000-000000000009',
    'Marco Antonio Vega', '+591 77799009', 'client',
    'Av. Montes 456, La Paz', 55,
    'Cliente VIP. Compra vehículos para su empresa de transporte ejecutivo.',
    'a0000000-0000-0000-0000-000000000005',
    crypt('LEAD0009', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000001',
    now() - interval '10 days', now() - interval '90 days', now() - interval '10 days'
  ),
  -- Lead 10: Prospecto nuevo — Sofía (para probar acceso compartido)
  (
    'c0000000-0000-0000-0000-000000000010',
    'Isabel Condori Huanca', '+591 77700010', 'prospect',
    'Zona Central, Oruro', 33,
    'Interesada en minivan para familia numerosa. Hasta $25,000.',
    'a0000000-0000-0000-0000-000000000002',
    crypt('LEAD0010', gen_salt('bf', 8)), now() + interval '3 days',
    '00000000-0000-0000-0000-000000000004',
    now() - interval '4 days', now() - interval '8 days', now() - interval '4 days'
  );

-- Re-habilitar triggers
ALTER TABLE public.leads ENABLE TRIGGER trg_prepare_lead;
ALTER TABLE public.leads ENABLE TRIGGER trg_log_leads;
ALTER TABLE public.leads ENABLE TRIGGER trg_create_lead_owner_advisor;

-- -----------------------------------------------------------------------------
-- 7. LEAD_ADVISORS (acceso de asesores a leads)
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_advisors (lead_id, advisor_id, access_type, shared_by, acquired_at) VALUES
  -- Lead 1 → Miguel (owner del lead)
  ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'owner', NULL, now() - interval '15 days'),
  -- Lead 2 → Sofía (owner del lead)
  ('c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'owner', NULL, now() - interval '20 days'),
  -- Lead 3 → Miguel (owner del lead)
  ('c0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', 'owner', NULL, now() - interval '60 days'),
  -- Lead 4 → Sofía (owner del lead)
  ('c0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', 'owner', NULL, now() - interval '10 days'),
  -- Lead 5 → Diego (owner del lead)
  ('c0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000005', 'owner', NULL, now() - interval '45 days'),
  -- Lead 6 → Diego (owner del lead)
  ('c0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005', 'owner', NULL, now() - interval '2 days'),
  -- Lead 7 → Miguel (owner), compartido con Sofía
  ('c0000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000003', 'owner', NULL, now() - interval '25 days'),
  ('c0000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000004', 'shared', '00000000-0000-0000-0000-000000000003', now() - interval '20 days'),
  -- Lead 8 → Diego (owner, lead inactivo)
  ('c0000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000005', 'owner', NULL, now() - interval '5 months'),
  -- Lead 9 → Owner (owner del lead)
  ('c0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', 'owner', NULL, now() - interval '90 days'),
  -- Lead 10 → Sofía (owner), Miguel tiene acceso compartido
  ('c0000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000004', 'owner', NULL, now() - interval '8 days'),
  ('c0000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000003', 'shared', '00000000-0000-0000-0000-000000000004', now() - interval '6 days');

-- -----------------------------------------------------------------------------
-- 8. TELÉFONOS AUXILIARES DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_phones (lead_id, phone, label) VALUES
  ('c0000000-0000-0000-0000-000000000001', '+591 60011001', 'Trabajo'),
  ('c0000000-0000-0000-0000-000000000001', '+591 22211001', 'Fijo casa'),
  ('c0000000-0000-0000-0000-000000000003', '+591 60033003', 'Empresa'),
  ('c0000000-0000-0000-0000-000000000009', '+591 60099009', 'Secretaria'),
  ('c0000000-0000-0000-0000-000000000009', '+591 22299009', 'Oficina'),
  ('c0000000-0000-0000-0000-000000000004', '+591 60044004', 'WhatsApp negocios');

-- -----------------------------------------------------------------------------
-- 9. VEHÍCULOS
-- -----------------------------------------------------------------------------
ALTER TABLE public.vehicles DISABLE TRIGGER trg_log_vehicles;

INSERT INTO public.vehicles (
  id, lot, name, price, year, transmission, color, vin, location,
  auction_note, image_url, auction_date, auction_end_at,
  auction_auto_state_id, auction_processed_at,
  current_state_id, current_lead_id,
  created_by, created_at, updated_at
) VALUES
  -- Vehículo 1: Disponible, vinculado al Lead 3 (Jorge Mamani — cliente)
  (
    'd0000000-0000-0000-0000-000000000001',
    'LOT-2024-001', 'Toyota RAV4 XLE 2022',
    28500.00, 2022, 'automatic', 'Blanco perla',
    '2T3P1RFV5NW123456', 'COPART - Houston TX',
    'Sin daños estructurales. Motor OK. Airbags desplegados.',
    'https://placehold.co/800x500?text=RAV4+2022',
    '2024-03-15', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000006',
    'c0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '55 days', now() - interval '5 days'
  ),
  -- Vehículo 2: En tránsito
  (
    'd0000000-0000-0000-0000-000000000002',
    'LOT-2024-002', 'Ford F-150 XLT 2023',
    35000.00, 2023, 'automatic', 'Negro',
    '1FTFW1ET7NKE23456', 'IAAI - Dallas TX',
    'Daño frontal leve. Motor y caja en perfectas condiciones.',
    'https://placehold.co/800x500?text=F150+2023',
    '2024-04-01', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000004',
    NULL,
    '00000000-0000-0000-0000-000000000003',
    now() - interval '40 days', now() - interval '15 days'
  ),
  -- Vehículo 3: En subasta (termina pronto — para probar notificaciones)
  (
    'd0000000-0000-0000-0000-000000000003',
    'LOT-2024-003', 'Honda CR-V Hybrid 2023',
    31000.00, 2023, 'cvt', 'Azul marino',
    '7FARW2H53PE034567', 'COPART - Los Angeles CA',
    'Daño trasero cosmético. Sistema híbrido sin fallas.',
    'https://placehold.co/800x500?text=CRV+Hybrid',
    '2024-05-30', now() + interval '55 minutes',
    'b0000000-0000-0000-0000-000000000002',  -- auto-state: Subasta Ganada
    NULL,
    'b0000000-0000-0000-0000-000000000001',
    NULL,
    '00000000-0000-0000-0000-000000000004',
    now() - interval '5 days', now() - interval '1 day'
  ),
  -- Vehículo 4: Vendido — vinculado al Lead 9 (Marco Vega)
  (
    'd0000000-0000-0000-0000-000000000004',
    'LOT-2023-088', 'Mercedes-Benz GLE 350 2022',
    65000.00, 2022, 'automatic', 'Gris metálico',
    '4JGFB4KB2NA456789', 'IAAI - Miami FL',
    'Daño lateral derecho. Interior impecable. Garantía de fábrica vigente.',
    'https://placehold.co/800x500?text=GLE350',
    '2023-10-20', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000008',
    'c0000000-0000-0000-0000-000000000009',
    '00000000-0000-0000-0000-000000000001',
    now() - interval '180 days', now() - interval '30 days'
  ),
  -- Vehículo 5: Reservado — vinculado al Lead 4 (Carmen Flores)
  (
    'd0000000-0000-0000-0000-000000000005',
    'LOT-2024-005', 'BMW X5 xDrive40i 2023',
    72000.00, 2023, 'automatic', 'Azul tanzanita',
    '5UXCR6C56P9N78901', 'COPART - New Jersey',
    'Choque frontal moderado. Motor BMW N58 intacto.',
    'https://placehold.co/800x500?text=BMW+X5',
    '2024-04-10', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000007',
    'c0000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000001',
    now() - interval '30 days', now() - interval '10 days'
  ),
  -- Vehículo 6: En aduana
  (
    'd0000000-0000-0000-0000-000000000006',
    'LOT-2024-006', 'Toyota Hilux SR5 2024',
    42000.00, 2024, 'manual', 'Rojo',
    '3TMCZ5AN8PM145678', 'IAAI - Houston TX',
    'Volcamiento lateral. Estructura del chasis OK según inspección.',
    'https://placehold.co/800x500?text=Hilux+2024',
    '2024-03-25', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000005',
    NULL,
    '00000000-0000-0000-0000-000000000002',
    now() - interval '45 days', now() - interval '8 days'
  ),
  -- Vehículo 7: Subasta ganada — en proceso
  (
    'd0000000-0000-0000-0000-000000000007',
    'LOT-2024-007', 'Tesla Model Y Long Range 2023',
    48000.00, 2023, 'automatic', 'Blanco',
    '7SAYGDEE8PF890123', 'COPART - Phoenix AZ',
    'Sin daños. Batería al 98%. Cargador incluido.',
    'https://placehold.co/800x500?text=Tesla+ModelY',
    '2024-05-01', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000002',
    NULL,
    '00000000-0000-0000-0000-000000000004',
    now() - interval '10 days', now() - interval '2 days'
  ),
  -- Vehículo 8: Subasta perdida
  (
    'd0000000-0000-0000-0000-000000000008',
    'LOT-2024-008', 'Chevrolet Tahoe LT 2022',
    NULL, 2022, 'automatic', 'Plata',
    '1GNSKAKD3NR234567', 'IAAI - Chicago IL',
    'No se ganó. Precio final superó presupuesto por $3,000.',
    'https://placehold.co/800x500?text=Tahoe+2022',
    '2024-04-18', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000003',
    NULL,
    '00000000-0000-0000-0000-000000000003',
    now() - interval '20 days', now() - interval '20 days'
  );

ALTER TABLE public.vehicles ENABLE TRIGGER trg_log_vehicles;

-- -----------------------------------------------------------------------------
-- 10. VEHICLE_LEADS (vinculaciones históricas)
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, linked_at, notes) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', true,  '00000000-0000-0000-0000-000000000003', now() - interval '20 days', 'Cliente confirmó compra. Señado con $3,000.'),
  ('d0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000009', true,  '00000000-0000-0000-0000-000000000001', now() - interval '60 days', 'Venta directa. Pago completo al contado.'),
  ('d0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000004', true,  '00000000-0000-0000-0000-000000000001', now() - interval '12 days', 'Reservado con $5,000. Cliente pendiente de financiamiento.');

-- -----------------------------------------------------------------------------
-- 11. VEHICLE_INTERESTS (intereses sin vinculación)
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_interests (vehicle_id, lead_id, advisor_id, note, is_active) VALUES
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Roberto preguntó por la F-150. Espera cotización.', true),
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'Ana mostró mucho interés en el CR-V Hybrid.', true),
  ('d0000000-0000-0000-0000-000000000007', 'c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'También le interesa el Tesla Model Y como alternativa.', true),
  ('d0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005', 'Paola preguntó por la Hilux. Es lo que busca.', true);

-- -----------------------------------------------------------------------------
-- 12. FOLLOW-UPS DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.follow_ups (
  id, lead_id, advisor_id, type, visibility, status,
  summary, detail, happened_at, is_reminder, reminder_at
) VALUES
  -- Lead 1 (Roberto Salinas) — Miguel
  (
    'e0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    'whatsapp', 'public', 'completed',
    'Primer contacto por WhatsApp',
    'Cliente preguntó por opciones de SUV entre $25,000 y $30,000. Se le enviaron fotos del RAV4 y del CR-V.',
    now() - interval '15 days', false, NULL
  ),
  (
    'e0000000-0000-0000-0000-000000000002',
    'c0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    'call', 'public', 'completed',
    'Llamada de seguimiento',
    'Se aclararon dudas sobre el proceso de importación. Le interesa mucho la garantía y el tiempo de entrega.',
    now() - interval '10 days', false, NULL
  ),
  (
    'e0000000-0000-0000-0000-000000000003',
    'c0000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    'meeting', 'public', 'pending',
    'Reunión para presentar cotización',
    'Cita agendada en oficina para revisar cotización detallada del RAV4 2022.',
    now() - interval '2 days', true, now() + interval '2 days'
  ),
  -- Lead 2 (Ana Villanueva) — Sofía
  (
    'e0000000-0000-0000-0000-000000000004',
    'c0000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000004',
    'email', 'public', 'completed',
    'Cotización enviada por email',
    'Se envió cotización formal del Honda CR-V Hybrid 2023. Precio final: $31,000 + costos de importación.',
    now() - interval '5 days', false, NULL
  ),
  (
    'e0000000-0000-0000-0000-000000000005',
    'c0000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000004',
    'note', 'private', 'completed',
    'Nota interna: cliente muy analítica',
    'Ana es muy detallista. Comparó 5 opciones diferentes. Hay que darle tiempo.',
    now() - interval '1 day', false, NULL
  ),
  -- Lead 3 (Jorge Mamani) — Miguel
  (
    'e0000000-0000-0000-0000-000000000006',
    'c0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000003',
    'visit', 'public', 'completed',
    'Visita para entrega del RAV4',
    'Entrega exitosa del RAV4. Cliente muy satisfecho. Tomó fotos y compartió en sus redes sociales.',
    now() - interval '5 days', false, NULL
  ),
  -- Lead 4 (Carmen Flores) — Sofía
  (
    'e0000000-0000-0000-0000-000000000007',
    'c0000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000004',
    'whatsapp', 'public', 'completed',
    'Negociación por precio del BMW X5',
    'Carmen pide reducir el precio en $2,000. Se consultará con el dueño.',
    now() - interval '3 days', false, NULL
  ),
  (
    'e0000000-0000-0000-0000-000000000008',
    'c0000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000004',
    'call', 'private', 'pending',
    'Recordatorio: llamar para cerrar negociación',
    'Llamar el lunes para confirmar si acepta el precio final.',
    now() - interval '1 day', true, now() + interval '1 day'
  ),
  -- Lead 7 (Andrés Mamani) — compartido Miguel y Sofía
  (
    'e0000000-0000-0000-0000-000000000009',
    'c0000000-0000-0000-0000-000000000007',
    '00000000-0000-0000-0000-000000000003',
    'whatsapp', 'public', 'completed',
    'Actualización sobre disponibilidad Fortuner',
    'Se informó al cliente que el modelo 2024 llegará en 60-90 días.',
    now() - interval '7 days', false, NULL
  ),
  -- Lead 10 (Isabel Condori) — Sofía, visible para Miguel (acceso compartido)
  (
    'e0000000-0000-0000-0000-000000000010',
    'c0000000-0000-0000-0000-000000000010',
    '00000000-0000-0000-0000-000000000004',
    'call', 'public', 'completed',
    'Llamada inicial con Isabel',
    'Busca minivan para 7 personas. Le interesa Kia Carnival o Toyota Sienna.',
    now() - interval '4 days', false, NULL
  );

-- -----------------------------------------------------------------------------
-- 13. FOLLOW-UPS DE VEHÍCULOS
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_follow_ups (
  vehicle_id, created_by, type, visibility, status,
  summary, detail, happened_at, is_reminder, reminder_at
) VALUES
  (
    'd0000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000003',
    'note', 'public', 'completed',
    'Inspección en origen confirmada',
    'El inspector de COPART confirmó que el motor arranca sin problemas. Solo daño cosmético frontal.',
    now() - interval '30 days', false, NULL
  ),
  (
    'd0000000-0000-0000-0000-000000000006',
    '00000000-0000-0000-0000-000000000002',
    'call', 'public', 'completed',
    'Contacto con agente de aduana',
    'La Hilux está en Aduana de Desaguadero. Documentación completa. Estimado de despacho: 5 días hábiles.',
    now() - interval '3 days', false, NULL
  ),
  (
    'd0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000004',
    'note', 'public', 'pending',
    'Recordatorio: verificar resultado de subasta CR-V',
    'La subasta termina hoy. Verificar si ganamos y proceder con pago.',
    now() - interval '1 hour', true, now() + interval '30 minutes'
  );

-- -----------------------------------------------------------------------------
-- 14. HISTORIAL DE ESTADOS — LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_state_history (lead_id, from_state_id, to_state_id, changed_by, note) VALUES
  -- Lead 1
  ('c0000000-0000-0000-0000-000000000001', NULL, 'a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Lead creado'),
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'Primer contacto realizado'),
  -- Lead 2
  ('c0000000-0000-0000-0000-000000000002', NULL, 'a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'Lead creado'),
  ('c0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'Iniciado seguimiento activo'),
  ('c0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', 'Cotización enviada por email'),
  -- Lead 3
  ('c0000000-0000-0000-0000-000000000003', NULL, 'a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Lead creado'),
  ('c0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', NULL),
  ('c0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', NULL),
  ('c0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', NULL),
  ('c0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'Compra confirmada. Pago realizado.'),
  -- Lead 5 (perdido)
  ('c0000000-0000-0000-0000-000000000005', NULL, 'a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', NULL),
  ('c0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005', NULL),
  ('c0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'Cliente compró usado localmente.');

-- -----------------------------------------------------------------------------
-- 15. HISTORIAL DE ESTADOS — VEHÍCULOS
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, note) VALUES
  -- Vehículo 1 (RAV4 → Disponible)
  ('d0000000-0000-0000-0000-000000000001', NULL, 'b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Ingresado a subasta'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Subasta ganada en COPART'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Pagado. En tránsito marítimo.'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'Llegó a Desaguadero. En aduana.'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'Despacho de aduana completado.'),
  -- Vehículo 4 (GLE → Vendido)
  ('d0000000-0000-0000-0000-000000000004', NULL, 'b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000001', 'Venta completa al contado. Entregado.');

-- -----------------------------------------------------------------------------
-- 16. PAGOS DE VEHÍCULOS
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_payments (
  vehicle_id, lead_id, concept,
  amount_usd, amount_bob, payment_method, payment_date,
  reference, note, is_confirmed, confirmed_by, confirmed_at,
  created_by
) VALUES
  -- RAV4 (Lead 3 - Jorge Mamani)
  (
    'd0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-000000000003',
    'Señal de reserva', 3000.00, NULL, 'transfer',
    now() - interval '25 days',
    'TRF-2024-001', 'Transferencia bancaria BCP',
    true, '00000000-0000-0000-0000-000000000001', now() - interval '24 days',
    '00000000-0000-0000-0000-000000000003'
  ),
  (
    'd0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-000000000003',
    'Cuota 1 de financiamiento', 5000.00, NULL, 'transfer',
    now() - interval '15 days',
    'TRF-2024-002', NULL,
    true, '00000000-0000-0000-0000-000000000001', now() - interval '14 days',
    '00000000-0000-0000-0000-000000000003'
  ),
  (
    'd0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-000000000003',
    'Cuota 2 de financiamiento', 5000.00, NULL, 'transfer',
    now() - interval '5 days',
    'TRF-2024-010', NULL,
    false, NULL, NULL,
    '00000000-0000-0000-0000-000000000003'
  ),
  -- GLE 350 (Lead 9 - Marco Vega) — pago completo
  (
    'd0000000-0000-0000-0000-000000000004',
    'c0000000-0000-0000-0000-000000000009',
    'Pago total del vehículo', 65000.00, NULL, 'transfer',
    now() - interval '35 days',
    'TRF-VEGA-001', 'Pago completo al contado. Cliente VIP.',
    true, '00000000-0000-0000-0000-000000000001', now() - interval '34 days',
    '00000000-0000-0000-0000-000000000001'
  ),
  -- BMW X5 (Lead 4 - Carmen Flores) — señal
  (
    'd0000000-0000-0000-0000-000000000005',
    'c0000000-0000-0000-0000-000000000004',
    'Señal de reserva BMW X5', 5000.00, NULL, 'cash',
    now() - interval '10 days',
    NULL, 'Pago en efectivo en oficina.',
    true, '00000000-0000-0000-0000-000000000001', now() - interval '10 days',
    '00000000-0000-0000-0000-000000000001'
  );

-- -----------------------------------------------------------------------------
-- 17. COTIZACIONES
-- -----------------------------------------------------------------------------
INSERT INTO public.quotes (
  id, vehicle_id, lead_id, created_by,
  auction, crane, transport, fob_or_msrp,
  blue_dollar, official_dollar,
  commission, documentation, fees_percent, transfer_percent,
  computed_fees, computed_transfer_usa, computed_cif,
  computed_tax_ga, computed_tax_iva, computed_tax_ice,
  computed_tax_total, computed_policy, computed_total_usd,
  computed_total_bob, computed_total_usd_blue,
  constants_snapshot, view_count, hybrid_export_cost
) VALUES
  -- Cotización del RAV4 para Jorge Mamani
  (
    'f0000000-0000-0000-0000-000000000001',
    'd0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000003',
    18000.00, 350.00, 1200.00, 0,
    10.50, 6.97,
    500, 700, 0.13, 0.04,
    2537.00, 780.00, 23067.00,
    2306.70, 3445.50, 3460.05,
    9212.25, 330.00, 33109.25,
    347046.0325, 31532.25,
    '{"quote_commission":500,"quote_documentation":700,"quote_official_dollar":6.97}',
    3, 0
  ),
  -- Cotización del CR-V Hybrid para Ana Villanueva
  (
    'f0000000-0000-0000-0000-000000000002',
    'd0000000-0000-0000-0000-000000000003',
    'c0000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000004',
    19500.00, 320.00, 1100.00, 0,
    10.50, 6.97,
    500, 700, 0.13, 0.04,
    2756.00, 836.00, 24912.00,
    2491.20, 3720.54, 3736.80,
    9948.54, 330.00, 35490.54,
    372150.67, 33800.51,
    '{"quote_commission":500,"quote_documentation":700,"quote_official_dollar":6.97}',
    1, 250
  ),
  -- Cotización del BMW X5 para Carmen Flores
  (
    'f0000000-0000-0000-0000-000000000003',
    'd0000000-0000-0000-0000-000000000005',
    'c0000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000004',
    48000.00, 500.00, 1500.00, 0,
    10.50, 6.97,
    500, 700, 0.13, 0.04,
    6500.00, 2000.00, 59200.00,
    5920.00, 8840.25, 8880.00,
    23640.25, 330.00, 83770.25,
    878087.1, 79780.24,
    '{"quote_commission":500,"quote_documentation":700,"quote_official_dollar":6.97}',
    5, 0
  );

-- -----------------------------------------------------------------------------
-- 18. EVENTOS
-- -----------------------------------------------------------------------------
INSERT INTO public.events (
  id, title, description, starts_at, ends_at,
  location, status, created_by
) VALUES
  (
    'e1000000-0000-0000-0000-000000000001',
    'Feria Automotriz La Paz 2024',
    'Participación en la feria anual. Se mostrará el catálogo de importaciones disponibles.',
    now() + interval '15 days',
    now() + interval '18 days',
    'Chuquiago Marka, La Paz',
    'pending',
    '00000000-0000-0000-0000-000000000001'
  ),
  (
    'e1000000-0000-0000-0000-000000000002',
    'Reunión mensual de equipo',
    'Revisión de métricas del mes, pipeline de leads y objetivos de junio.',
    now() + interval '3 days',
    now() + interval '3 days' + interval '2 hours',
    'Oficina Importadora Mendoza, piso 3',
    'pending',
    '00000000-0000-0000-0000-000000000002'
  ),
  (
    'e1000000-0000-0000-0000-000000000003',
    'Entrenamiento: Nuevos modelos Toyota 2025',
    'Capacitación del equipo sobre especificaciones técnicas de la línea 2025.',
    now() - interval '5 days',
    now() - interval '5 days' + interval '3 hours',
    'Sala de capacitación - piso 2',
    'completed',
    '00000000-0000-0000-0000-000000000001'
  );

-- -----------------------------------------------------------------------------
-- 19. NOTIFICACIONES
-- -----------------------------------------------------------------------------
INSERT INTO public.notifications (
  recipient_id, type, title, body, ref_table, ref_id, is_read
) VALUES
  -- Para el owner: recordatorio de subasta
  (
    '00000000-0000-0000-0000-000000000001',
    'auction_ending_soon',
    'Subasta por terminar',
    'La subasta del vehículo "Honda CR-V Hybrid 2023" termina en menos de 1 hora.',
    'vehicles', 'd0000000-0000-0000-0000-000000000003', false
  ),
  -- Para el admin: cambio de estado de vehículo
  (
    '00000000-0000-0000-0000-000000000002',
    'vehicle_state_changed',
    'Estado de vehículo actualizado',
    'El vehículo "Toyota RAV4 XLE 2022" pasó de "En Aduana" a "Disponible".',
    'vehicles', 'd0000000-0000-0000-0000-000000000001', true
  ),
  -- Para Miguel: lead compartido
  (
    '00000000-0000-0000-0000-000000000003',
    'lead_shared',
    'Te compartieron un lead',
    'Sofía Ramos te compartió el lead de Isabel Condori Huanca.',
    'leads', 'c0000000-0000-0000-0000-000000000010', false
  ),
  -- Para Sofía: recordatorio de follow-up
  (
    '00000000-0000-0000-0000-000000000004',
    'follow_up_reminder',
    'Recordatorio de seguimiento',
    'Tienes una reunión pendiente para presentar cotización a Roberto Salinas.',
    'leads', 'c0000000-0000-0000-0000-000000000001', false
  ),
  -- Para el owner: pago confirmado
  (
    '00000000-0000-0000-0000-000000000001',
    'payment_confirmed',
    'Pago confirmado',
    'Se confirmó el pago de $5,000 de Carmen Flores para el BMW X5.',
    'vehicles', 'd0000000-0000-0000-0000-000000000005', true
  ),
  -- Notificación general no leída para el owner
  (
    '00000000-0000-0000-0000-000000000001',
    'general',
    'Recuerda actualizar el dólar blue',
    'El tipo de cambio blue actual puede estar desactualizado. Verifica en app_settings.',
    NULL, NULL, false
  );

-- -----------------------------------------------------------------------------
-- 20. AUDIT LOGS mínimos (solo algunos, los triggers generarán el resto)
-- -----------------------------------------------------------------------------
INSERT INTO public.audit_logs (action, actor_id, target_table, target_id, new_data) VALUES
  ('login', '00000000-0000-0000-0000-000000000001', 'profiles', '00000000-0000-0000-0000-000000000001', '{"method": "email"}'),
  ('login', '00000000-0000-0000-0000-000000000003', 'profiles', '00000000-0000-0000-0000-000000000003', '{"method": "email"}'),
  ('user_blocked', '00000000-0000-0000-0000-000000000001', 'profiles', '00000000-0000-0000-0000-000000000006', '{"reason": "Incumplimiento de políticas internas.", "blocked": true}'),
  ('quote_constants_updated', '00000000-0000-0000-0000-000000000001', 'app_settings', NULL, '{"quote_blue_dollar": 10.50, "quote_hybrid_export_cost": 250}');

COMMIT;

-- =============================================================================
-- RESUMEN DEL SEED
-- =============================================================================
-- 
-- USUARIOS (password: "password123" para todos):
--   owner@importadora.bo    → Carlos Mendoza (owner)
--   admin@importadora.bo    → Laura Quispe (admin)
--   asesor1@importadora.bo  → Miguel Torrez (advisor)
--   asesor2@importadora.bo  → Sofía Ramos (advisor)
--   asesor3@importadora.bo  → Diego Vargas (advisor)
--   bloqueado@importadora.bo → Pedro Bloqueo (advisor, BLOQUEADO)
--
-- ESTADOS DE LEADS (7): Nuevo Contacto → En Seguimiento → Cotización Enviada
--                        → Negociación → Cliente Ganado / Perdido / En Espera
--
-- ESTADOS DE VEHÍCULOS (8): En Subasta → Ganada/Perdida → En Tránsito
--                            → En Aduana → Disponible → Reservado → Vendido
--
-- LEADS (10): mezcla de prospectos, clientes, activos, inactivos y perdidos
-- VEHÍCULOS (8): en diferentes etapas del proceso de importación
-- FOLLOW-UPS (13): varios tipos (llamada, WhatsApp, reunión, nota, email)
-- PAGOS (5): señales, cuotas, pagos completos; algunos pendientes de confirmar
-- COTIZACIONES (3): con cálculos simulados
-- EVENTOS (3): feria, reunión, capacitación
-- NOTIFICACIONES (6): de varios tipos, algunas leídas y otras no
--
-- CASOS DE PRUEBA CUBIERTOS:
--   ✓ Acceso por rol (owner/admin/advisor)
--   ✓ Lead compartido entre asesores (lead 7 y 10)
--   ✓ Lead inactivo +3 meses (lead 8 — probar acquire_inactive_lead)
--   ✓ Subasta próxima a vencer (vehículo 3 — en ~55 min)
--   ✓ Usuario bloqueado
--   ✓ Teléfonos enmascarados (solo advisor con acceso ve el número completo)
--   ✓ Follow-ups con recordatorio activo
--   ✓ Pagos pendientes de confirmación
--   ✓ Historial completo de estados (lead 3 y vehículo 4)
-- =============================================================================