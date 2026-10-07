-- =============================================================================
-- SEED 7 — ACTIVIDAD
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Lo que la app va dejando como rastro: agenda, notificaciones, bitácora de
-- auditoría y suscripciones push.
--
-- Volumen por encima de los page size reales: agenda y notificaciones paginan
-- de a 20, actividad de a 10.
--
-- LOS AUDIT_LOGS SE SIEMBRAN A MANO. Los triggers que los escriben
-- (trg_log_leads, trg_log_vehicles, trg_log_quotes) van desactivados en 04 y 06
-- porque resuelven el actor con auth.uid(), que desde el seed es NULL. Acá se
-- escriben las filas con un actor real para que la pantalla de actividad tenga
-- algo que mostrar.
--
-- Depende de: 01-06 (las notificaciones y los logs referencian leads,
-- vehículos y cotizaciones por ref_id / target_id).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. EVENTOS DE AGENDA — 42
-- -----------------------------------------------------------------------------
-- Cubre las 3 visibilidades de event_visibility. Los 'selected' llevan además
-- filas en event_recipients: sin ellas nadie los vería, que es justo el bug que
-- conviene poder reproducir.
--
-- Mezcla de pasado y futuro: la agenda muestra los próximos, y el histórico
-- sirve para probar el filtro por rango.
-- -----------------------------------------------------------------------------
INSERT INTO public.events (
  id, title, description, starts_at, ends_at, location, status, visibility,
  created_by, created_at, updated_at, deleted_at
)
SELECT
  ('13000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  (ARRAY[
    'Entrega de unidad al cliente',
    'Reunión de equipo comercial',
    'Visita al patio con cliente',
    'Llamada de seguimiento programada',
    'Cierre de mes: revisión de márgenes',
    'Capacitación: nuevo cotizador China',
    'Inspección de unidades en chapería'
  ])[1 + (i % 7)] || ' #' || i,
  (ARRAY[
    'Coordinar transferencia y entrega de llaves.',
    'Revisión del embudo y de las oportunidades trabadas.',
    'El cliente quiere ver dos unidades antes de decidir.',
    NULL
  ])[1 + (i % 4)],
  now() + make_interval(days => i - 18, hours => 9 + (i % 8)),
  now() + make_interval(days => i - 18, hours => 10 + (i % 8)),
  (ARRAY['Oficina central','Patio norte','Showroom','Videollamada'])[1 + (i % 4)],
  (ARRAY['pending','completed','cancelled'])[1 + (i % 3)]::public.follow_up_status,
  (ARRAY['public','private','selected'])[1 + (i % 3)]::public.event_visibility,
  (ARRAY['00000000-0000-0000-0000-000000000001',
         '00000000-0000-0000-0000-000000000002',
         '00000000-0000-0000-0000-000000000003',
         '00000000-0000-0000-0000-000000000004',
         '00000000-0000-0000-0000-000000000008'])[1 + (i % 5)]::uuid,
  now() - make_interval(days => 30 - (i % 25)),
  now() - make_interval(days => (i % 6)),
  CASE WHEN i IN (11, 29) THEN now() - interval '4 days' END
FROM generate_series(1, 42) AS i;

-- Destinatarios de los eventos 'selected'.
INSERT INTO public.event_recipients (event_id, advisor_id)
SELECT e.id, a.advisor_id
FROM public.events e
CROSS JOIN LATERAL (VALUES
  ('00000000-0000-0000-0000-000000000003'::uuid),
  ('00000000-0000-0000-0000-000000000004'::uuid),
  ('00000000-0000-0000-0000-000000000008'::uuid)
) AS a(advisor_id)
WHERE e.visibility = 'selected'
  AND e.created_by <> a.advisor_id
ON CONFLICT DO NOTHING;


-- -----------------------------------------------------------------------------
-- 2. NOTIFICACIONES — 72
-- -----------------------------------------------------------------------------
-- Cubre 9 de los 13 notification_type, incluidos los de logística que dependen
-- de los umbrales de app_settings (customs_tax_due, shipment_eta_due,
-- vehicle_stalled). ref_table + ref_id apuntan a filas que existen de verdad:
-- la campanita enlaza a la ficha y un ref_id inventado daría 404.
--
-- Dos tercios sin leer, para que el badge tenga número.
-- -----------------------------------------------------------------------------
INSERT INTO public.notifications (recipient_id, type, title, body, ref_table, ref_id, is_read, read_at, created_at)
SELECT
  n.recipient_id, n.type, n.title, n.body, n.ref_table, n.ref_id,
  k % 3 = 0,
  CASE WHEN k % 3 = 0 THEN now() - make_interval(hours => k * 2) END,
  now() - make_interval(hours => k * 5 + (right(n.ref_id::text, 3))::int % 40)
FROM generate_series(1, 6) AS k
CROSS JOIN LATERAL (
  SELECT * FROM (VALUES
    ('00000000-0000-0000-0000-000000000003'::uuid, 'lead_inactive'::public.notification_type,       'Lead sin seguimiento',        'Hace más de 30 días que no registrás actividad en este lead.',                'leads',    'c0000000-0000-0000-0000-000000000041'::uuid),
    ('00000000-0000-0000-0000-000000000004'::uuid, 'follow_up_reminder'::public.notification_type,  'Recordatorio de seguimiento', 'Tenés un seguimiento programado para hoy.',                                   'leads',    'c0000000-0000-0000-0000-000000000012'::uuid),
    ('00000000-0000-0000-0000-000000000002'::uuid, 'vehicle_state_changed'::public.notification_type,'Cambio de estado',           'La unidad pasó a "En nacionalización (aduana Bolivia)".',                      'vehicles', 'd0000000-0000-0000-0000-000000000055'::uuid),
    ('00000000-0000-0000-0000-000000000007'::uuid, 'customs_tax_due'::public.notification_type,     'Tributos por vencer',         'La DUI 2026-C-105611 tiene los tributos vencidos desde ayer.',                 'vehicles', 'd0000000-0000-0000-0000-000000000056'::uuid),
    ('00000000-0000-0000-0000-000000000007'::uuid, 'shipment_eta_due'::public.notification_type,    'Embarque por arribar',        'El embarque MSCU-2026-0512 llega en 2 días a Iquique.',                        'vehicles', 'd0000000-0000-0000-0000-000000000042'::uuid),
    ('00000000-0000-0000-0000-000000000002'::uuid, 'vehicle_stalled'::public.notification_type,     'Unidad estancada',            'Esta unidad lleva más de 15 días en la misma fase.',                           'vehicles', 'd0000000-0000-0000-0000-000000000048'::uuid),
    ('00000000-0000-0000-0000-000000000003'::uuid, 'payment_confirmed'::public.notification_type,   'Pago confirmado',             'Se confirmó un pago de 1.500 USD.',                                           'vehicles', 'd0000000-0000-0000-0000-000000000064'::uuid),
    ('00000000-0000-0000-0000-000000000004'::uuid, 'lead_shared'::public.notification_type,         'Te compartieron un lead',     'Miguel Torrez te dio acceso a un lead.',                                       'leads',    'c0000000-0000-0000-0000-000000000007'::uuid),
    ('00000000-0000-0000-0000-000000000001'::uuid, 'auction_ending_soon'::public.notification_type, 'Subasta por cerrar',          'El lote cierra en menos de 24 horas.',                                         'vehicles', 'd0000000-0000-0000-0000-000000000028'::uuid),
    ('00000000-0000-0000-0000-000000000005'::uuid, 'auction_ended'::public.notification_type,       'Subasta cerrada',             'La subasta terminó. Falta confirmar si se ganó.',                              'vehicles', 'd0000000-0000-0000-0000-000000000031'::uuid),
    ('00000000-0000-0000-0000-000000000008'::uuid, 'general'::public.notification_type,             'Cotización comentada',        'Dejaron un comentario en una de tus cotizaciones.',                            'quotes',   'f0000000-0000-0000-0000-000000000002'::uuid),
    ('00000000-0000-0000-0000-000000000001'::uuid, 'expense_over_budget'::public.notification_type, 'Gasto sobre lo previsto',     'Los gastos de esta unidad superaron lo presupuestado.',                        'vehicles', 'd0000000-0000-0000-0000-000000000050'::uuid)
  ) AS t(recipient_id, type, title, body, ref_table, ref_id)
) AS n;


-- -----------------------------------------------------------------------------
-- 3. BITÁCORA DE AUDITORÍA — ~90
-- -----------------------------------------------------------------------------
-- old_data / new_data guardan el diff, que es lo que la pantalla de actividad
-- despliega al abrir una fila. Las acciones elegidas son las que de verdad
-- ocurrieron en este seed (creación de leads y vehículos, cambios de estado,
-- cotizaciones), no un muestreo suelto del enum log_action.
-- -----------------------------------------------------------------------------
INSERT INTO public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data, ip_address, user_agent, created_at)
SELECT
  'lead_created'::public.log_action,
  l.created_by,
  'leads',
  l.id,
  NULL,
  jsonb_build_object('full_name', l.full_name, 'type', l.type, 'origin', l.origin),
  ('190.129.' || (1 + (right(l.id::text, 4))::int % 200) || '.' || (1 + (right(l.id::text, 4))::int % 90))::inet,
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0',
  l.created_at
FROM public.leads l
WHERE (right(l.id::text, 4))::int % 2 = 0;

INSERT INTO public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data, ip_address, user_agent, created_at)
SELECT
  'vehicle_state_changed'::public.log_action,
  h.changed_by,
  'vehicles',
  h.vehicle_id,
  jsonb_build_object('state', fs.name),
  jsonb_build_object('state', ts.name),
  '190.129.44.18'::inet,
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/18.0',
  h.changed_at
FROM public.vehicle_state_history h
JOIN public.vehicle_states ts ON ts.id = h.to_state_id
LEFT JOIN public.vehicle_states fs ON fs.id = h.from_state_id
WHERE h.from_state_id IS NOT NULL
  AND (right(h.vehicle_id::text, 4))::int % 7 = 0;

INSERT INTO public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data, ip_address, user_agent, created_at)
SELECT
  'quote_created'::public.log_action,
  q.created_by,
  'quotes',
  q.id,
  NULL,
  jsonb_build_object('import_source', q.import_source, 'kind', q.kind, 'total_usd', q.computed_total_usd),
  '190.129.44.22'::inet,
  'Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile',
  q.created_at
FROM public.quotes q
WHERE (right(q.id::text, 4))::int % 3 = 0;

-- Acciones de administración, que son las que más interesa poder auditar.
INSERT INTO public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data, created_at) VALUES
  ('user_blocked'::public.log_action,          '00000000-0000-0000-0000-000000000001', 'profiles', '00000000-0000-0000-0000-000000000006', jsonb_build_object('is_blocked', false), jsonb_build_object('is_blocked', true, 'reason', 'Incumplimiento de políticas internas de la empresa.'), now() - interval '10 days'),
  ('user_role_changed'::public.log_action,     '00000000-0000-0000-0000-000000000001', 'profiles', '00000000-0000-0000-0000-000000000007', jsonb_build_object('role', 'advisor'),   jsonb_build_object('role', 'admin'),                            now() - interval '11 months'),
  ('quote_constants_updated'::public.log_action,'00000000-0000-0000-0000-000000000001','app_settings', NULL,                               jsonb_build_object('quote_official_dollar', 6.96), jsonb_build_object('quote_official_dollar', 6.97),     now() - interval '18 days'),
  ('state_updated'::public.log_action,         '00000000-0000-0000-0000-000000000002', 'vehicle_states', 'b0000000-0000-0000-0000-000000000008', jsonb_build_object('name', 'En reparación / preparación'), jsonb_build_object('name', 'Alistamiento / preparación final'), now() - interval '25 days'),
  ('lead_transferred'::public.log_action,      '00000000-0000-0000-0000-000000000002', 'leads',    'c0000000-0000-0000-0000-000000000014', jsonb_build_object('advisor', 'Diego Vargas'), jsonb_build_object('advisor', 'Miguel Torrez'),          now() - interval '4 days'),
  ('tag_created'::public.log_action,           '00000000-0000-0000-0000-000000000003', 'lead_tags','a8000000-0000-0000-0000-000000000001', NULL,                                    jsonb_build_object('name', 'Urgente', 'color', '#dc2626'),      now() - interval '60 days');


-- -----------------------------------------------------------------------------
-- 4. SUSCRIPCIONES PUSH
-- -----------------------------------------------------------------------------
-- Endpoints y claves FALSOS a propósito: sirven para que la pantalla liste
-- dispositivos y se pueda probar el alta/baja, pero cualquier envío real va a
-- fallar contra FCM. Generar claves VAPID válidas desde un seed no tiene
-- sentido — el navegador las emite al suscribirse.
-- -----------------------------------------------------------------------------
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'https://fcm.googleapis.com/fcm/send/seed-owner-desktop',   'BSeedKeyOwnerDesktop0000000000000000000000000000000000000000000000000000000000000000', 'seedAuthOwner01'),
  ('00000000-0000-0000-0000-000000000001', 'https://fcm.googleapis.com/fcm/send/seed-owner-mobile',    'BSeedKeyOwnerMobile00000000000000000000000000000000000000000000000000000000000000000', 'seedAuthOwner02'),
  ('00000000-0000-0000-0000-000000000003', 'https://fcm.googleapis.com/fcm/send/seed-asesor1-mobile',  'BSeedKeyAsesor1Mobile0000000000000000000000000000000000000000000000000000000000000000','seedAuthAsesor1'),
  ('00000000-0000-0000-0000-000000000007', 'https://fcm.googleapis.com/fcm/send/seed-admin2-desktop',  'BSeedKeyAdmin2Desktop0000000000000000000000000000000000000000000000000000000000000000','seedAuthAdmin02');

COMMIT;
