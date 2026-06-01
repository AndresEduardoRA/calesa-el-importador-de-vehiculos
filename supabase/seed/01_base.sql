-- =============================================================================
-- SEED 1 — DATOS BASE (catálogo + usuarios)
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Configuración fundacional del sistema:
--   · usuarios del staff (auth.users + profiles)
--   · app_settings (constantes de cotización)
--   · estados y transiciones de LEADS
--   · estados y transiciones de VEHÍCULOS
--
-- Ejecutar ANTES que 02_test_data.sql (que referencia estos IDs de estado).
-- Password de todos los usuarios: "password123"
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. LIMPIAR (orden inverso de dependencias)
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

DELETE FROM auth.users;

-- -----------------------------------------------------------------------------
-- 1. APP SETTINGS (registration_open = true para permitir los INSERT de usuarios)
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
  NULL, now()
)
ON CONFLICT (id) DO UPDATE SET
  registration_open = true,
  updated_at        = now();

-- -----------------------------------------------------------------------------
-- 2. USUARIOS (auth.users) — el trigger handle_new_user crea los profiles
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
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000001',
  'authenticated', 'authenticated',
  'owner@importadora.bo',
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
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
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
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
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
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
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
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
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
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
  extensions.crypt('password123', extensions.gen_salt('bf', 10)),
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
-- 3. PERFILES (roles, handles, datos extra; el bloqueado queda marcado)
-- -----------------------------------------------------------------------------
UPDATE public.profiles SET
  full_name = 'Carlos Mendoza', handle = 'carlos-mendoza', phone = '+591 70012345',
  role = 'owner',
  bio = 'Dueño de Importadora Mendoza. 15 años en el rubro automotriz.',
  social_wa = '+59170012345'
WHERE id = '00000000-0000-0000-0000-000000000001';

UPDATE public.profiles SET
  full_name = 'Laura Quispe', handle = 'laura-quispe', phone = '+591 70023456',
  role = 'admin',
  bio = 'Administradora general. Gestión de operaciones y equipo.',
  social_wa = '+59170023456'
WHERE id = '00000000-0000-0000-0000-000000000002';

UPDATE public.profiles SET
  full_name = 'Miguel Torrez', handle = 'miguel-torrez', phone = '+591 70034567',
  role = 'advisor',
  bio = 'Asesor especialista en SUVs y pickups. 3 años de experiencia.',
  social_wa = '+59170034567'
WHERE id = '00000000-0000-0000-0000-000000000003';

UPDATE public.profiles SET
  full_name = 'Sofía Ramos', handle = 'sofia-ramos', phone = '+591 70045678',
  role = 'advisor',
  bio = 'Asesora de ventas, especialista en vehículos eléctricos e híbridos.',
  social_wa = '+59170045678'
WHERE id = '00000000-0000-0000-0000-000000000004';

UPDATE public.profiles SET
  full_name = 'Diego Vargas', handle = 'diego-vargas', phone = '+591 70056789',
  role = 'advisor',
  bio = 'Asesor junior. Especialidad en sedanes y vehículos económicos.',
  social_wa = '+59170056789'
WHERE id = '00000000-0000-0000-0000-000000000005';

UPDATE public.profiles SET
  full_name = 'Pedro Bloqueo', handle = 'pedro-bloqueo', phone = '+591 70067890',
  role = 'advisor',
  is_blocked = true,
  blocked_at = now() - interval '10 days',
  blocked_by = '00000000-0000-0000-0000-000000000001',
  blocked_reason = 'Incumplimiento de políticas internas de la empresa.'
WHERE id = '00000000-0000-0000-0000-000000000006';

-- -----------------------------------------------------------------------------
-- 4. ESTADOS DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_states (
  id, name, description, color, icon,
  is_initial, is_final, allowed_roles, sort_order, created_by
) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'Nuevo', 'Lead recién creado, sin contacto aún.', '#3b82f6', 'user-plus', true, false, ARRAY['owner','admin','advisor']::public.user_role[], 10, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'Contactado', 'Se realizó el primer contacto. Se registró al menos un follow-up.', '#06b6d4', 'phone-call', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 20, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'Interesado', 'El lead mostró interés explícito en uno o más vehículos.', '#0d9488', 'heart', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 30, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'Calificado', 'Se validó capacidad de compra, intención real y plazo.', '#0891b2', 'user-check', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 40, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'En negociación', 'Se está discutiendo precio, forma de pago y condiciones.', '#f59e0b', 'messages', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 50, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'Cotización enviada', 'Se generó y envió una cotización formal. Se espera respuesta.', '#f97316', 'file-invoice', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 60, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'Esperando documentación', 'El cliente debe entregar documentos para continuar.', '#eab308', 'file-description', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 70, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000008', 'Compra confirmada', 'El cliente aceptó condiciones. Pendiente de formalizar pago.', '#16a34a', 'circle-check', false, false, ARRAY['owner','admin']::public.user_role[], 80, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000009', 'En proceso de pago', 'El cliente está realizando pagos.', '#15803d', 'credit-card', false, false, ARRAY['owner','admin']::public.user_role[], 90, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000010', 'Cerrado / ganado', 'Venta completada. El vehículo fue entregado y pagado. Estado final exitoso.', '#166534', 'trophy', false, true, ARRAY['owner','admin']::public.user_role[], 100, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000011', 'Cerrado / perdido', 'El lead no llegó a concretar la compra. Estado final.', '#dc2626', 'x-circle', false, true, ARRAY['owner','admin','advisor']::public.user_role[], 110, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000012', 'Inactivo', 'Sin actividad en los últimos 3 meses.', '#6b7280', 'sleep', false, false, ARRAY['owner','admin']::public.user_role[], 200, '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000013', 'Reactivado', 'Lead previamente inactivo que volvió a mostrar interés.', '#7c3aed', 'refresh', false, false, ARRAY['owner','admin','advisor']::public.user_role[], 210, '00000000-0000-0000-0000-000000000001');

-- -----------------------------------------------------------------------------
-- 5. TRANSICIONES DE ESTADOS DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_state_transitions (
  from_state_id, to_state_id, allowed_roles, created_by
) VALUES
  ('a0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000010', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000006', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000004', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000009', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000005', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000006', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000013', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000005', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000003', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000002', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000003', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000005', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000007', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000010', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000008', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000005', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000007', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000012', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000011', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004', ARRAY['owner','admin','advisor']::public.user_role[], '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000005', ARRAY['owner','admin']::public.user_role[], '00000000-0000-0000-0000-000000000001');

-- -----------------------------------------------------------------------------
-- 6. ESTADOS DE VEHÍCULOS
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
-- 7. TRANSICIONES DE ESTADOS DE VEHÍCULOS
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

-- -----------------------------------------------------------------------------
-- 8. Cerrar el registro de la app. Cambia a `true` si quieres dejarlo abierto.
-- -----------------------------------------------------------------------------
UPDATE public.app_settings SET
  registration_open = false,
  updated_by        = '00000000-0000-0000-0000-000000000001',
  updated_at        = now()
WHERE id = 1;

COMMIT;