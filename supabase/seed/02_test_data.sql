-- =============================================================================
-- SEED 2 — DATOS DE PRUEBA (transaccional)  ·  versión post-pipelines
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Requiere 01_base.sql (usuarios + embudos por usuario + estados de vehículos).
--
-- FIX de compatibilidad con el schema actualizado:
--   · La tabla public.vehicles ya NO tiene la columna `price`. Fue reescrita con
--     campos de scraper (buy_now_price, estimated_retail_value, mileage, vin,
--     sale_status, sale_flags, ...). Los valores que antes iban en `price` ahora
--     se cargan en `estimated_retail_value` (ver sección 4). Si prefieres otra
--     columna (p. ej. buy_now_price), solo cambia el nombre en ese INSERT.
--   · sale_status y sale_flags tienen DEFAULT (UNKNOWN / {}), así que no hace
--     falta especificarlos.
--
-- Resto del seed sin cambios respecto a la versión post-pipelines:
--   · leads ya no tiene current_state_id.
--   · El embudo de cada lead vive en una OPORTUNIDAD (opportunities), dentro del
--     "Embudo principal" del asesor dueño. La etapa se resuelve POR NOMBRE.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. LIMPIAR SOLO LO TRANSACCIONAL
--    (catálogo de vehículos, usuarios, app_settings y pipelines quedan intactos)
-- -----------------------------------------------------------------------------
TRUNCATE TABLE
  public.notifications,
  public.audit_logs,
  public.vehicle_payments,
  public.vehicle_reservations,
  public.vehicle_interests,
  public.vehicle_leads,
  public.vehicle_follow_ups,
  public.vehicle_state_history,
  public.opportunity_state_history,
  public.opportunities,
  public.follow_ups,
  public.lead_phones,
  public.lead_advisors,
  public.leads,
  public.quotes,
  public.event_recipients,
  public.events
CASCADE;

-- -----------------------------------------------------------------------------
-- 1. LEADS (triggers de log/owner/oportunidad desactivados en el seed)
-- -----------------------------------------------------------------------------
ALTER TABLE public.leads DISABLE TRIGGER trg_log_leads;
ALTER TABLE public.leads DISABLE TRIGGER trg_create_lead_owner_advisor;
ALTER TABLE public.leads DISABLE TRIGGER trg_create_lead_opportunity;

INSERT INTO public.leads (
  id, full_name, primary_phone, type, address, age, notes,
  created_by, last_follow_up_at, created_at, updated_at
) VALUES
  (
    'c0000000-0000-0000-0000-000000000001',
    'Roberto Salinas Pedraza', '+591 77711001', 'prospect',
    'Av. Arce 1234, La Paz', 38,
    'Interesado en SUV grande. Tiene presupuesto de hasta $30,000. Prefiere automático.',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '2 days', now() - interval '15 days', now() - interval '2 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000002',
    'Ana María Villanueva', '+591 77722002', 'prospect',
    'Calle Potosí 567, Cochabamba', 32,
    'Quiere un híbrido o eléctrico. Muy interesada en Toyota RAV4 Hybrid.',
    '00000000-0000-0000-0000-000000000004',
    now() - interval '1 day', now() - interval '20 days', now() - interval '1 day'
  ),
  (
    'c0000000-0000-0000-0000-000000000003',
    'Jorge Luis Mamani', '+591 77733003', 'client',
    'Av. América 890, Cochabamba', 45,
    'Cliente recurrente. Ya compró 2 vehículos. Muy puntual con pagos.',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '5 days', now() - interval '60 days', now() - interval '5 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000004',
    'Carmen Beatriz Flores', '+591 77744004', 'prospect',
    'Zona Sur, La Paz', 29,
    'Busca sedan ejecutivo. Comparando entre BMW y Mercedes importados.',
    '00000000-0000-0000-0000-000000000004',
    now() - interval '3 days', now() - interval '10 days', now() - interval '3 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000005',
    'Luis Fernando Chávez', '+591 77755005', 'prospect',
    'Av. Bush 321, Santa Cruz', 52,
    'No prosperó. El cliente optó por comprar localmente un usado.',
    '00000000-0000-0000-0000-000000000005',
    now() - interval '30 days', now() - interval '45 days', now() - interval '30 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000006',
    'Paola Jiménez Rocha', '+591 77766006', 'prospect',
    'Calle Lanza 789, La Paz', 27,
    'Primer contacto por WhatsApp. Quiere pickup doble cabina.',
    '00000000-0000-0000-0000-000000000005',
    NULL, now() - interval '2 days', now() - interval '2 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000007',
    'Andrés Mamani Copa', '+591 77777007', 'prospect',
    'El Alto, La Paz', 41,
    'Espera que llegue el modelo 2024 de Toyota Fortuner.',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '7 days', now() - interval '25 days', now() - interval '7 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000008',
    'Elena Rodríguez Paz', '+591 77788008', 'prospect',
    'Tarija, Bolivia', 35,
    'Lead abandonado. Sin respuesta desde hace meses.',
    '00000000-0000-0000-0000-000000000005',
    now() - interval '4 months', now() - interval '5 months', now() - interval '4 months'
  ),
  (
    'c0000000-0000-0000-0000-000000000009',
    'Marco Antonio Vega', '+591 77799009', 'client',
    'Av. Montes 456, La Paz', 55,
    'Cliente VIP. Compra vehículos para su empresa de transporte ejecutivo.',
    '00000000-0000-0000-0000-000000000001',
    now() - interval '10 days', now() - interval '90 days', now() - interval '10 days'
  ),
  (
    'c0000000-0000-0000-0000-000000000010',
    'Isabel Condori Huanca', '+591 77700010', 'prospect',
    'Zona Central, Oruro', 33,
    'Interesada en minivan para familia numerosa. Hasta $25,000.',
    '00000000-0000-0000-0000-000000000004',
    now() - interval '4 days', now() - interval '8 days', now() - interval '4 days'
  );

ALTER TABLE public.leads ENABLE TRIGGER trg_log_leads;
ALTER TABLE public.leads ENABLE TRIGGER trg_create_lead_owner_advisor;
ALTER TABLE public.leads ENABLE TRIGGER trg_create_lead_opportunity;

-- -----------------------------------------------------------------------------
-- 2. LEAD_ADVISORS (acceso de asesores a leads)
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_advisors (lead_id, advisor_id, access_type, shared_by, acquired_at) VALUES
  ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'owner', NULL, now() - interval '15 days'),
  ('c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'owner', NULL, now() - interval '20 days'),
  ('c0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', 'owner', NULL, now() - interval '60 days'),
  ('c0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', 'owner', NULL, now() - interval '10 days'),
  ('c0000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000005', 'owner', NULL, now() - interval '45 days'),
  ('c0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005', 'owner', NULL, now() - interval '2 days'),
  ('c0000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000003', 'owner', NULL, now() - interval '25 days'),
  ('c0000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000004', 'shared', '00000000-0000-0000-0000-000000000003', now() - interval '20 days'),
  ('c0000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000005', 'owner', NULL, now() - interval '5 months'),
  ('c0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', 'owner', NULL, now() - interval '90 days'),
  ('c0000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000004', 'owner', NULL, now() - interval '8 days'),
  ('c0000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000003', 'shared', '00000000-0000-0000-0000-000000000004', now() - interval '6 days');

-- -----------------------------------------------------------------------------
-- 3. TELÉFONOS AUXILIARES DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_phones (lead_id, phone, label) VALUES
  ('c0000000-0000-0000-0000-000000000001', '+591 60011001', 'Trabajo'),
  ('c0000000-0000-0000-0000-000000000001', '+591 22211001', 'Fijo casa'),
  ('c0000000-0000-0000-0000-000000000003', '+591 60033003', 'Empresa'),
  ('c0000000-0000-0000-0000-000000000009', '+591 60099009', 'Secretaria'),
  ('c0000000-0000-0000-0000-000000000009', '+591 22299009', 'Oficina'),
  ('c0000000-0000-0000-0000-000000000004', '+591 60044004', 'WhatsApp negocios');

-- -----------------------------------------------------------------------------
-- 4. VEHÍCULOS
--    FIX: `price` -> `estimated_retail_value` (la columna price ya no existe).
-- -----------------------------------------------------------------------------
ALTER TABLE public.vehicles DISABLE TRIGGER trg_log_vehicles;

INSERT INTO public.vehicles (
  id, lot, name, estimated_retail_value, year, transmission, color, location,
  auction_note, image_url, auction_date, auction_end_at,
  auction_auto_state_id, auction_processed_at,
  current_state_id, current_lead_id,
  created_by, created_at, updated_at
) VALUES
  (
    'd0000000-0000-0000-0000-000000000001',
    'LOT-2024-001', 'Toyota RAV4 XLE 2022',
    28500.00, 2022, 'automatic', 'Blanco perla',
    'COPART - Houston TX',
    'Sin daños estructurales. Motor OK. Airbags desplegados.',
    'https://placehold.co/800x500?text=RAV4+2022',
    '2024-03-15', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000009',
    'c0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000003',
    now() - interval '55 days', now() - interval '5 days'
  ),
  (
    'd0000000-0000-0000-0000-000000000002',
    'LOT-2024-002', 'Ford F-150 XLT 2023',
    35000.00, 2023, 'automatic', 'Negro',
    'IAAI - Dallas TX',
    'Daño frontal leve. Motor y caja en perfectas condiciones.',
    'https://placehold.co/800x500?text=F150+2023',
    '2024-04-01', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000018',  -- Embarcado (naviera): reemplaza al jubilado "En tránsito"
    NULL,
    '00000000-0000-0000-0000-000000000003',
    now() - interval '40 days', now() - interval '15 days'
  ),
  (
    'd0000000-0000-0000-0000-000000000003',
    'LOT-2024-003', 'Honda CR-V Hybrid 2023',
    31000.00, 2023, 'cvt', 'Azul marino',
    'COPART - Los Angeles CA',
    'Daño trasero cosmético. Sistema híbrido sin fallas.',
    'https://placehold.co/800x500?text=CRV+Hybrid',
    '2024-05-30', now() + interval '55 minutes',
    'b0000000-0000-0000-0000-000000000003',
    NULL,
    'b0000000-0000-0000-0000-000000000001',
    NULL,
    '00000000-0000-0000-0000-000000000004',
    now() - interval '5 days', now() - interval '1 day'
  ),
  (
    'd0000000-0000-0000-0000-000000000004',
    'LOT-2023-088', 'Mercedes-Benz GLE 350 2022',
    65000.00, 2022, 'automatic', 'Gris metálico',
    'IAAI - Miami FL',
    'Daño lateral derecho. Interior impecable. Garantía de fábrica vigente.',
    'https://placehold.co/800x500?text=GLE350',
    '2023-10-20', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000014',
    'c0000000-0000-0000-0000-000000000009',
    '00000000-0000-0000-0000-000000000001',
    now() - interval '180 days', now() - interval '30 days'
  ),
  (
    'd0000000-0000-0000-0000-000000000005',
    'LOT-2024-005', 'BMW X5 xDrive40i 2023',
    72000.00, 2023, 'automatic', 'Azul tanzanita',
    'COPART - New Jersey',
    'Choque frontal moderado. Motor BMW N58 intacto.',
    'https://placehold.co/800x500?text=BMW+X5',
    '2024-04-10', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000010',
    'c0000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000001',
    now() - interval '30 days', now() - interval '10 days'
  ),
  (
    'd0000000-0000-0000-0000-000000000006',
    'LOT-2024-006', 'Toyota Hilux SR5 2024',
    42000.00, 2024, 'manual', 'Rojo',
    'IAAI - Houston TX',
    'Volcamiento lateral. Estructura del chasis OK según inspección.',
    'https://placehold.co/800x500?text=Hilux+2024',
    '2024-03-25', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000023',  -- En nacionalización (aduana Bolivia): reemplaza al jubilado "En aduana"
    NULL,
    '00000000-0000-0000-0000-000000000002',
    now() - interval '45 days', now() - interval '8 days'
  ),
  (
    'd0000000-0000-0000-0000-000000000007',
    'LOT-2024-007', 'Tesla Model Y Long Range 2023',
    48000.00, 2023, 'automatic', 'Blanco',
    'COPART - Phoenix AZ',
    'Sin daños. Batería al 98%. Cargador incluido.',
    'https://placehold.co/800x500?text=Tesla+ModelY',
    '2024-05-01', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000003',
    NULL,
    '00000000-0000-0000-0000-000000000004',
    now() - interval '10 days', now() - interval '2 days'
  ),
  (
    'd0000000-0000-0000-0000-000000000008',
    'LOT-2024-008', 'Chevrolet Tahoe LT 2022',
    NULL, 2022, 'automatic', 'Plata',
    'IAAI - Chicago IL',
    'No se ganó. Precio final superó presupuesto por $3,000.',
    'https://placehold.co/800x500?text=Tahoe+2022',
    '2024-04-18', NULL, NULL, NULL,
    'b0000000-0000-0000-0000-000000000004',
    NULL,
    '00000000-0000-0000-0000-000000000003',
    now() - interval '20 days', now() - interval '20 days'
  );

ALTER TABLE public.vehicles ENABLE TRIGGER trg_log_vehicles;

-- -----------------------------------------------------------------------------
-- 5. VEHICLE_LEADS (vinculaciones históricas)
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, linked_at, notes) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', true,  '00000000-0000-0000-0000-000000000003', now() - interval '20 days', 'Cliente confirmó compra. Señado con $3,000.'),
  ('d0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000009', true,  '00000000-0000-0000-0000-000000000001', now() - interval '60 days', 'Venta directa. Pago completo al contado.'),
  ('d0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000004', true,  '00000000-0000-0000-0000-000000000001', now() - interval '12 days', 'Reservado con $5,000. Cliente pendiente de financiamiento.');

-- -----------------------------------------------------------------------------
-- 6. VEHICLE_INTERESTS (intereses sin vinculación)
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_interests (vehicle_id, lead_id, advisor_id, note, is_active) VALUES
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Roberto preguntó por la F-150. Espera cotización.', true),
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'Ana mostró mucho interés en el CR-V Hybrid.', true),
  ('d0000000-0000-0000-0000-000000000007', 'c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'También le interesa el Tesla Model Y como alternativa.', true),
  ('d0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005', 'Paola preguntó por la Hilux. Es lo que busca.', true);

-- -----------------------------------------------------------------------------
-- 7. OPORTUNIDADES
--    Una por lead, en el "Embudo principal" del asesor dueño.
--    pipeline_id / stage_id se resuelven por NOMBRE de etapa vía JOIN
--    (los UUID de pipeline_stages son aleatorios por usuario).
--    Etapas válidas: 'Cotización','Seguimiento','Confirmación',
--                    'Cerrado Ganado','Cerrado Perdido'.
-- -----------------------------------------------------------------------------
INSERT INTO public.opportunities (
  id, lead_id, vehicle_id, advisor_id, pipeline_id, stage_id, status, title, notes,
  last_activity_at, created_by, created_at, updated_at
)
SELECT
  v.id, v.lead_id, v.vehicle_id, v.advisor_id,
  p.id, s.id, v.status, v.title, v.notes,
  v.last_activity_at, v.advisor_id, v.created_at, v.created_at
FROM (
  VALUES
    ('a1000000-0000-0000-0000-000000000001'::uuid, 'c0000000-0000-0000-0000-000000000001'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000003'::uuid, 'Seguimiento',     'open', 'SUV para Roberto Salinas',   'Interesado en RAV4 / CR-V.'::text,            now() - interval '2 days',   now() - interval '15 days'),
    ('a1000000-0000-0000-0000-000000000002'::uuid, 'c0000000-0000-0000-0000-000000000002'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000004'::uuid, 'Confirmación',    'open', 'Honda CR-V Hybrid para Ana', 'Cotización enviada por email.',               now() - interval '1 day',    now() - interval '20 days'),
    ('a1000000-0000-0000-0000-000000000003'::uuid, 'c0000000-0000-0000-0000-000000000003'::uuid, 'd0000000-0000-0000-0000-000000000001'::uuid,     '00000000-0000-0000-0000-000000000003'::uuid, 'Cerrado Ganado',  'won',  'Venta RAV4 a Jorge Mamani',  'Cliente recurrente. Entregado.',              now() - interval '5 days',   now() - interval '60 days'),
    ('a1000000-0000-0000-0000-000000000004'::uuid, 'c0000000-0000-0000-0000-000000000004'::uuid, 'd0000000-0000-0000-0000-000000000005'::uuid,     '00000000-0000-0000-0000-000000000004'::uuid, 'Seguimiento',     'open', 'BMW X5 para Carmen',         'En negociación de precio.',                   now() - interval '3 days',   now() - interval '10 days'),
    ('a1000000-0000-0000-0000-000000000005'::uuid, 'c0000000-0000-0000-0000-000000000005'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000005'::uuid, 'Cerrado Perdido', 'lost', 'Sedán para Luis Chávez',     'Compró un usado localmente.',                 now() - interval '30 days',  now() - interval '45 days'),
    ('a1000000-0000-0000-0000-000000000006'::uuid, 'c0000000-0000-0000-0000-000000000006'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000005'::uuid, 'Cotización',      'open', 'Pickup para Paola',          NULL,                                          now() - interval '2 days',   now() - interval '2 days'),
    ('a1000000-0000-0000-0000-000000000007'::uuid, 'c0000000-0000-0000-0000-000000000007'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000003'::uuid, 'Seguimiento',     'open', 'Toyota Fortuner 2024',       'Espera llegada del modelo 2024.',             now() - interval '7 days',   now() - interval '25 days'),
    ('a1000000-0000-0000-0000-000000000008'::uuid, 'c0000000-0000-0000-0000-000000000008'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000005'::uuid, 'Cotización',      'open', 'Lead inactivo (Elena)',      'Sin respuesta hace meses.',                   now() - interval '4 months', now() - interval '5 months'),
    ('a1000000-0000-0000-0000-000000000009'::uuid, 'c0000000-0000-0000-0000-000000000009'::uuid, 'd0000000-0000-0000-0000-000000000004'::uuid,     '00000000-0000-0000-0000-000000000001'::uuid, 'Cerrado Ganado',  'won',  'GLE 350 para Marco Vega',    'Cliente VIP. Pago al contado.',               now() - interval '10 days',  now() - interval '90 days'),
    ('a1000000-0000-0000-0000-000000000010'::uuid, 'c0000000-0000-0000-0000-000000000010'::uuid, NULL::uuid,                                       '00000000-0000-0000-0000-000000000004'::uuid, 'Cotización',      'open', 'Minivan para Isabel',        'Kia Carnival o Toyota Sienna.',               now() - interval '4 days',   now() - interval '8 days')
) AS v(id, lead_id, vehicle_id, advisor_id, stage_name, status, title, notes, last_activity_at, created_at)
JOIN public.pipelines p
  ON p.owner_id = v.advisor_id AND p.is_default
JOIN public.pipeline_stages s
  ON s.pipeline_id = p.id AND s.name = v.stage_name;

-- -----------------------------------------------------------------------------
-- 8. HISTORIAL DE OPORTUNIDADES (genérico, sin UUID de etapa hardcodeados)
--    8a) Fila de creación: NULL -> etapa inicial del embudo.
--    8b) Para las que ya no están en la etapa inicial: inicial -> etapa actual.
-- -----------------------------------------------------------------------------
INSERT INTO public.opportunity_state_history (opportunity_id, from_state_id, to_state_id, changed_by, note, changed_at)
SELECT o.id, NULL, init.id, o.created_by, 'Oportunidad creada', o.created_at
FROM public.opportunities o
JOIN public.pipeline_stages init
  ON init.pipeline_id = o.pipeline_id AND init.is_initial;

INSERT INTO public.opportunity_state_history (opportunity_id, from_state_id, to_state_id, changed_by, note, changed_at)
SELECT o.id, init.id, o.stage_id, o.advisor_id, 'Avance de etapa', o.last_activity_at
FROM public.opportunities o
JOIN public.pipeline_stages init
  ON init.pipeline_id = o.pipeline_id AND init.is_initial
WHERE o.stage_id <> init.id;

-- -----------------------------------------------------------------------------
-- 9. FOLLOW-UPS DE LEADS
-- -----------------------------------------------------------------------------
INSERT INTO public.follow_ups (
  id, lead_id, advisor_id, type, visibility, status,
  summary, detail, happened_at, is_reminder, reminder_at
) VALUES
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
  (
    'e0000000-0000-0000-0000-000000000006',
    'c0000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000003',
    'visit', 'public', 'completed',
    'Visita para entrega del RAV4',
    'Entrega exitosa del RAV4. Cliente muy satisfecho. Tomó fotos y compartió en sus redes sociales.',
    now() - interval '5 days', false, NULL
  ),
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
  (
    'e0000000-0000-0000-0000-000000000009',
    'c0000000-0000-0000-0000-000000000007',
    '00000000-0000-0000-0000-000000000003',
    'whatsapp', 'public', 'completed',
    'Actualización sobre disponibilidad Fortuner',
    'Se informó al cliente que el modelo 2024 llegará en 60-90 días.',
    now() - interval '7 days', false, NULL
  ),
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
-- 10. FOLLOW-UPS DE VEHÍCULOS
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
-- 11. HISTORIAL DE ESTADOS — VEHÍCULOS
-- -----------------------------------------------------------------------------
-- `changed_at` va EXPLÍCITO y escalonado. Sin él la columna cae en su default
-- `now()`, las 11 filas comparten timestamp y toda estadía mide 0 días: la
-- vista `logistics_state_durations` (migración 20260822140000) devuelve
-- promedios en cero y el panel de `/logistica/panel` no se puede verificar en
-- local. Los tramos de abajo son las duraciones que ese panel grafica.
--
-- Los dos últimos tránsitos de cada vehículo se alinean con el `updated_at`
-- que la sección 4 ya les puso (−5 d y −30 d), para que `state_entered_at` no
-- contradiga a la propia fila del vehículo.
--
-- Los estados jubilados ...005 (En tránsito) y ...006 (En aduana) se reemplazan
-- por sus equivalentes de la cadena granular, ...018 (Embarcado (naviera)) y
-- ...023 (En nacionalización) — el mismo repunte que la sección 4 ya hace en
-- `vehicles.current_state_id`. `03_logistica.sql` los desactiva, y un estado
-- inactivo no es fase logística: dejarlos acá tiraría a la basura 4 de las 8
-- estadías cerradas del seed.
--
-- OJO: esta tabla es un LOG, no valida contra `vehicle_state_transitions`.
-- 003→018 y 023→009 saltan estados intermedios de la cadena granular a
-- propósito: se redistribuyen las filas que ya había, no se inventan nuevas.
INSERT INTO public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, changed_at, note) VALUES
  -- RAV4 (creado hace 55 d, hoy en "En patio"): 001 8 d · 003 12 d · 018 18 d · 023 12 d · 009 abierta
  ('d0000000-0000-0000-0000-000000000001', NULL,                                   'b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', now() - interval '55 days', 'Ingresado a subasta'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', now() - interval '47 days', 'Subasta ganada en COPART'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000000001', now() - interval '35 days', 'Pagado. Embarcado, BL emitido.'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000018', 'b0000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000000001', now() - interval '17 days', 'Llegó a Desaguadero. Nacionalización en curso.'),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000023', 'b0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', now() - interval '5 days',  'Despacho de aduana completado.'),
  -- GLE (creado hace 180 d, hoy "Entregado"): 001 6 d · 003 21 d · 018 26 d · 023 44 d · 009 53 d · 014 abierta
  ('d0000000-0000-0000-0000-000000000004', NULL,                                   'b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', now() - interval '180 days', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', now() - interval '174 days', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000000001', now() - interval '153 days', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000018', 'b0000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000000001', now() - interval '127 days', NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000023', 'b0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', now() - interval '83 days',  NULL),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000000001', now() - interval '30 days',  'Venta completa al contado. Entregado.');

-- -----------------------------------------------------------------------------
-- 12. PAGOS DE VEHÍCULOS
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_payments (
  vehicle_id, lead_id, concept,
  amount_usd, amount_bob, payment_method, payment_date,
  reference, note, is_confirmed, confirmed_by, confirmed_at,
  created_by
) VALUES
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
  (
    'd0000000-0000-0000-0000-000000000004',
    'c0000000-0000-0000-0000-000000000009',
    'Pago total del vehículo', 65000.00, NULL, 'transfer',
    now() - interval '35 days',
    'TRF-VEGA-001', 'Pago completo al contado. Cliente VIP.',
    true, '00000000-0000-0000-0000-000000000001', now() - interval '34 days',
    '00000000-0000-0000-0000-000000000001'
  ),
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
-- 13. COTIZACIONES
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
-- 14. EVENTOS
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
-- 15. NOTIFICACIONES
-- -----------------------------------------------------------------------------
INSERT INTO public.notifications (
  recipient_id, type, title, body, ref_table, ref_id, is_read
) VALUES
  (
    '00000000-0000-0000-0000-000000000001',
    'auction_ending_soon',
    'Subasta por terminar',
    'La subasta del vehículo "Honda CR-V Hybrid 2023" termina en menos de 1 hora.',
    'vehicles', 'd0000000-0000-0000-0000-000000000003', false
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    'vehicle_state_changed',
    'Estado de vehículo actualizado',
    'El vehículo "Toyota RAV4 XLE 2022" pasó de "En Aduana" a "En patio".',
    'vehicles', 'd0000000-0000-0000-0000-000000000001', true
  ),
  (
    '00000000-0000-0000-0000-000000000003',
    'lead_shared',
    'Te compartieron un lead',
    'Sofía Ramos te compartió el lead de Isabel Condori Huanca.',
    'leads', 'c0000000-0000-0000-0000-000000000010', false
  ),
  (
    '00000000-0000-0000-0000-000000000004',
    'follow_up_reminder',
    'Recordatorio de seguimiento',
    'Tienes una reunión pendiente para presentar cotización a Roberto Salinas.',
    'leads', 'c0000000-0000-0000-0000-000000000001', false
  ),
  (
    '00000000-0000-0000-0000-000000000001',
    'payment_confirmed',
    'Pago confirmado',
    'Se confirmó el pago de $5,000 de Carmen Flores para el BMW X5.',
    'vehicles', 'd0000000-0000-0000-0000-000000000005', true
  ),
  (
    '00000000-0000-0000-0000-000000000001',
    'general',
    'Recuerda actualizar el dólar blue',
    'El tipo de cambio blue actual puede estar desactualizado. Verifica en app_settings.',
    NULL, NULL, false
  );

-- -----------------------------------------------------------------------------
-- 16. AUDIT LOGS mínimos
-- -----------------------------------------------------------------------------
INSERT INTO public.audit_logs (action, actor_id, target_table, target_id, new_data) VALUES
  ('login', '00000000-0000-0000-0000-000000000001', 'profiles', '00000000-0000-0000-0000-000000000001', '{"method": "email"}'),
  ('login', '00000000-0000-0000-0000-000000000003', 'profiles', '00000000-0000-0000-0000-000000000003', '{"method": "email"}'),
  ('user_blocked', '00000000-0000-0000-0000-000000000001', 'profiles', '00000000-0000-0000-0000-000000000006', '{"reason": "Incumplimiento de políticas internas.", "blocked": true}'),
  ('quote_constants_updated', '00000000-0000-0000-0000-000000000001', 'app_settings', NULL, '{"quote_blue_dollar": 10.50, "quote_hybrid_export_cost": 250}');

COMMIT;