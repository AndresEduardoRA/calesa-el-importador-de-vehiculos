-- =============================================================================
-- SEED 5 — LOGÍSTICA OPERATIVA
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Lo transaccional de logística: el rastro de estados de cada unidad, sus
-- documentos, sus gastos, los embarques y las declaraciones de aduana.
--
-- EL HISTORIAL SE SIEMBRA A MANO, no llamando a change_vehicle_state(): esa
-- función valida transiciones, requisitos documentales bloqueantes y permisos
-- con auth.uid(), que desde el seed es NULL. Acá se escribe directo en
-- vehicle_state_history el camino que la unidad YA recorrió, que es lo que
-- consultan las vistas logistics_state_spans y logistics_state_durations.
--
-- La cadena de fases es la granular (sort_order 30→54), no la vieja de tres
-- pasos: los estados 005/006/007 quedaron jubilados (is_active = false) en
-- 02_catalogos.sql y no se usan acá.
--
-- Depende de: 01-04. Los gastos externos necesitan contact_companies
-- (02_catalogos.sql) porque vehicle_expenses_kind_company_chk los exige.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. HISTORIAL DE ESTADOS
-- -----------------------------------------------------------------------------
-- Para cada vehículo se reconstruye el camino desde "En subasta" hasta su estado
-- actual, siguiendo el sort_order de la cadena granular. Las fechas se escalonan
-- hacia atrás desde ahora: cada salto queda 4-9 días antes que el siguiente, que
-- es lo que hace que las métricas de duración por fase den valores creíbles.
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_state_history (vehicle_id, from_state_id, to_state_id, changed_by, note, changed_at)
SELECT
  v.id,
  lag(step.state_id) OVER (PARTITION BY v.id ORDER BY step.ord),
  step.state_id,
  (ARRAY['00000000-0000-0000-0000-000000000002',
         '00000000-0000-0000-0000-000000000007'])[1 + (step.ord % 2)]::uuid,
  'Avance registrado desde el tablero de logística.',
  -- row_number()/count() devuelven bigint y make_interval solo acepta int.
  now() - make_interval(days => ((step.total - step.ord) * (4 + ((right(v.id::text, 4))::int % 6)))::int)
FROM public.vehicles v
CROSS JOIN LATERAL (
  SELECT s.id AS state_id,
         row_number() OVER (ORDER BY s.sort_order) AS ord,
         count(*)     OVER ()                      AS total
  FROM public.vehicle_states s
  WHERE s.is_active
    AND s.sort_order <= (SELECT cur.sort_order FROM public.vehicle_states cur WHERE cur.id = v.current_state_id)
    -- "Subasta perdida" y "Cancelado" son ramas laterales: no forman parte del
    -- camino de nadie salvo de quien terminó ahí.
    AND (NOT s.is_final OR s.id = v.current_state_id)
) AS step
WHERE v.deleted_at IS NULL;


-- -----------------------------------------------------------------------------
-- 2. DOCUMENTOS DEL VEHÍCULO
-- -----------------------------------------------------------------------------
-- Regla del ciclo: un documento se espera desde la fase que lo pide. Se siembra
-- uno por cada requisito (vehicle_state_requirements) que la unidad ya alcanzó,
-- con el estado de revisión repartido entre los 4 valores del CHECK.
--
-- storage_path apunta a objetos que NO existen en el bucket: los documentos son
-- privados y se sirven con createSignedUrl(), así que la ficha muestra la fila y
-- falla solo al abrir el archivo. Es el compromiso a propósito — subir binarios
-- de verdad desde un seed no es viable.
--
-- deleted_at en algunos: vehicle_documents es borrado SUAVE y no toca Storage
-- (un objeto puede estar compartido por N filas).
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_documents (
  vehicle_id, document_type_id, status, storage_path, filename, mime_type, size_bytes,
  issued_at, received_at, notes, uploaded_by, reviewed_by, reviewed_at, deleted_at, deleted_by
)
SELECT
  v.id,
  r.document_type_id,
  st.status,
  v.id::text || '/' || r.document_type_id::text || '.pdf',
  regexp_replace(lower(dt.name), '[^a-z0-9]+', '-', 'g') || '-' || right(v.id::text, 4) || '.pdf',
  'application/pdf',
  180000 + ((right(v.id::text, 4))::int * 977) % 4000000,
  (now() - make_interval(days => 30 + (right(v.id::text, 4))::int % 40))::date,
  CASE WHEN st.status <> 'pending' THEN (now() - make_interval(days => 20 + (right(v.id::text, 4))::int % 25))::date END,
  CASE WHEN st.status = 'rejected' THEN 'Rechazado: el escaneo está cortado, falta el pie del documento.' END,
  CASE WHEN st.status <> 'pending' THEN '00000000-0000-0000-0000-000000000007'::uuid END,
  CASE WHEN st.status IN ('approved', 'rejected') THEN '00000000-0000-0000-0000-000000000002'::uuid END,
  CASE WHEN st.status IN ('approved', 'rejected') THEN now() - make_interval(days => (right(v.id::text, 4))::int % 12) END,
  CASE WHEN (right(v.id::text, 4))::int % 17 = 0 THEN now() - interval '6 days' END,
  CASE WHEN (right(v.id::text, 4))::int % 17 = 0 THEN '00000000-0000-0000-0000-000000000002'::uuid END
FROM public.vehicles v
JOIN public.vehicle_state_requirements r ON true
JOIN public.vehicle_states rs ON rs.id = r.state_id
JOIN public.document_types dt ON dt.id = r.document_type_id
JOIN public.vehicle_states cur ON cur.id = v.current_state_id
CROSS JOIN LATERAL (
  SELECT (ARRAY['approved','approved','uploaded','pending','rejected'])
           [1 + (((right(v.id::text, 4))::int + rs.sort_order) % 5)] AS status
) AS st
WHERE v.deleted_at IS NULL
  AND rs.sort_order <= cur.sort_order;

-- Portal del cliente: 3 de los 4 documentos "permitidos" de la Ford F-150
-- (IPV-PRUEB) se marcan visibles para que el portal tenga algo que mostrar.
-- «Checklist de alistamiento» queda a propósito en is_client_visible = false:
-- es un documento existente, de tipo permitido, sin marcar — el caso negativo
-- del test 5 de portal.md (no aparece, y su URL firmada no se genera). No
-- "arreglar" esto prendiéndolo también.
UPDATE public.vehicle_documents d
SET is_client_visible = true
FROM public.document_types dt
WHERE d.document_type_id = dt.id
  AND d.vehicle_id = 'd0000000-0000-0000-0000-000000000060'
  AND dt.name IN ('Título de propiedad', 'Evidencia fotográfica post-reparación', 'RUAT');

-- La fórmula general de arriba (1 + ((right(v.id,4)::int + sort_order) % 5))
-- da a estos tres documentos concretos (sort_order 34/44/54 de la F-150) el
-- mismo status siempre, porque los tres son congruentes módulo 5 — hoy
-- 'rejected' los tres. No se toca la fórmula general (arrastra el resto del
-- dato de prueba); este UPDATE dirigido, igual que el de arriba, fija estos
-- tres a mano para que haya variedad Y ninguno quede 'rejected' (desde
-- 20260912190000_portal_snapshot_hides_rejected_documents.sql un documento
-- rechazado no sale en el portal — con los tres rechazados, IPV-PRUEB
-- mostraría la sección de documentos vacía).
UPDATE public.vehicle_documents d
SET status      = x.status,
    received_at = CASE WHEN x.status <> 'pending' THEN d.received_at END,
    notes       = NULL,
    reviewed_by = CASE WHEN x.status IN ('approved', 'rejected') THEN d.reviewed_by END,
    reviewed_at = CASE WHEN x.status IN ('approved', 'rejected') THEN d.reviewed_at END
FROM public.document_types dt
JOIN (VALUES
  ('Título de propiedad',                   'approved'),
  ('Evidencia fotográfica post-reparación', 'approved'),
  ('RUAT',                                  'pending')
) AS x(name, status) ON x.name = dt.name
WHERE d.document_type_id = dt.id
  AND d.vehicle_id = 'd0000000-0000-0000-0000-000000000060';

-- Un vehículo con muchos archivos, para que su pestaña pagine
-- (FILES_PAGE_SIZE = 24). Van todos contra el mismo tipo de documento porque lo
-- que se prueba es el listado, no el checklist.
INSERT INTO public.vehicle_documents (
  vehicle_id, document_type_id, status, storage_path, filename, mime_type, size_bytes,
  received_at, notes, uploaded_by
)
SELECT
  'd0000000-0000-0000-0000-000000000048',
  'e1000000-0000-0000-0000-000000000003',
  'uploaded',
  'd0000000-0000-0000-0000-000000000048/chaperia/foto-' || lpad(k::text, 3, '0') || '.jpg',
  'chaperia-ingreso-' || lpad(k::text, 3, '0') || '.jpg',
  'image/jpeg',
  1200000 + k * 31000,
  (now() - make_interval(days => 9))::date,
  'Evidencia fotográfica de ingreso a chapería, toma ' || k || '.',
  '00000000-0000-0000-0000-000000000007'
FROM generate_series(1, 28) AS k;


-- -----------------------------------------------------------------------------
-- 3. GASTOS DEL VEHÍCULO
-- -----------------------------------------------------------------------------
-- Dos reglas duras del schema que el seed respeta al pie de la letra:
--   · vehicle_expenses_kind_company_chk — kind = 'external' EXIGE
--     contact_company_id; kind = 'internal' EXIGE que sea NULL.
--   · vehicle_expenses_rate_chk — si currency = 'bob' hace falta
--     exchange_rate_applied. Solo 'usd' puede ir sin tipo de cambio.
--
-- Las dos categorías de chapería (e2…007 y e2…008) son las únicas internas: es
-- taller propio, no hay proveedor a quién facturarle.
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_expenses (
  vehicle_id, expense_category_id, kind, contact_company_id, currency, amount,
  exchange_rate_applied, expense_date, receipt_storage_path, notes, created_by
)
SELECT
  v.id,
  c.cat_id,
  c.kind,
  c.company_id,
  c.currency,
  c.amount,
  CASE WHEN c.currency = 'bob' THEN 6.9700 END,
  (now() - make_interval(days => 25 + ((right(v.id::text, 4))::int % 30)))::date,
  v.id::text || '/gastos/' || c.cat_id::text || '.pdf',
  c.notes,
  '00000000-0000-0000-0000-000000000007'
FROM public.vehicles v
JOIN public.vehicle_states cur ON cur.id = v.current_state_id
CROSS JOIN LATERAL (VALUES
  ('e2000000-0000-0000-0000-000000000001'::uuid, 32, 'external', 'a3000000-0000-0000-0000-000000000006'::uuid, 'usd', 285.00::numeric,  'Retiro desde la subasta hasta el warehouse.'),
  ('e2000000-0000-0000-0000-000000000002'::uuid, 34, 'external', 'a3000000-0000-0000-0000-000000000008'::uuid, 'usd', 140.00::numeric,  'Estadía en galpón, 7 días.'),
  ('e2000000-0000-0000-0000-000000000003'::uuid, 36, 'external', 'a3000000-0000-0000-0000-000000000001'::uuid, 'usd', 950.00::numeric,  'Flete marítimo Long Beach – Iquique.'),
  ('e2000000-0000-0000-0000-000000000005'::uuid, 36, 'external', 'a3000000-0000-0000-0000-000000000001'::uuid, 'usd', 118.00::numeric,  'Prima del seguro de transporte.'),
  ('e2000000-0000-0000-0000-000000000006'::uuid, 38, 'external', 'a3000000-0000-0000-0000-000000000008'::uuid, 'usd', 220.00::numeric,  'Descarga y movimientos en puerto.'),
  ('e2000000-0000-0000-0000-000000000007'::uuid, 42, 'internal', NULL::uuid,                                   'bob', 4180.00::numeric, 'Mano de obra propia: 22 horas de chapería.'),
  ('e2000000-0000-0000-0000-000000000008'::uuid, 42, 'internal', NULL::uuid,                                   'bob', 2790.00::numeric, 'Repuestos de stock propio.'),
  ('e2000000-0000-0000-0000-000000000009'::uuid, 46, 'external', 'a3000000-0000-0000-0000-000000000011'::uuid, 'bob', 5230.00::numeric, 'Tramo terrestre Iquique – Santa Cruz.'),
  ('e2000000-0000-0000-0000-000000000010'::uuid, 52, 'external', 'a3000000-0000-0000-0000-000000000003'::uuid, 'usd', 380.00::numeric,  'Honorarios del despachante.'),
  ('e2000000-0000-0000-0000-000000000011'::uuid, 52, 'external', 'a3000000-0000-0000-0000-000000000003'::uuid, 'bob', 22400.00::numeric,'GA + IVA + ICE de nacionalización.'),
  ('e2000000-0000-0000-0000-000000000013'::uuid, 54, 'external', 'a3000000-0000-0000-0000-000000000003'::uuid, 'bob', 1850.00::numeric, 'Empadronamiento y placa.'),
  ('e2000000-0000-0000-0000-000000000014'::uuid, 85, 'external', 'a3000000-0000-0000-0000-000000000012'::uuid, 'bob', 980.00::numeric,  'Alistamiento final: lavado, pulido y detalles.')
) AS c(cat_id, from_sort, kind, company_id, currency, amount, notes)
WHERE v.deleted_at IS NULL
  AND cur.sort_order >= c.from_sort;

-- Caso borde: un gasto borrado (soft delete) que no debe contar en el margen.
UPDATE public.vehicle_expenses SET deleted_at = now() - interval '3 days'
WHERE vehicle_id = 'd0000000-0000-0000-0000-000000000055'
  AND expense_category_id = 'e2000000-0000-0000-0000-000000000002';


-- -----------------------------------------------------------------------------
-- 4. EMBARQUES
-- -----------------------------------------------------------------------------
-- Cubre los 4 valores de shipments_status_chk. El que está 'in_transit' con eta
-- dentro de los próximos días es el que dispara el aviso de ETA
-- (app_settings.logistics_eta_warn_days = 3).
-- -----------------------------------------------------------------------------
INSERT INTO public.shipments (
  id, reference, carrier_company_id, origin_port_id, destination_port_id, status,
  departure_at, eta, arrived_at, notes, created_by, updated_by
) VALUES
  ('10000000-0000-0000-0000-000000000001', 'MSCU-2026-0431', 'a3000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000001', 'closed',     now() - interval '78 days', now() - interval '52 days', now() - interval '50 days', 'Cerrado. Las 5 unidades ya salieron de ZOFRI.',              '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('10000000-0000-0000-0000-000000000002', 'MSCU-2026-0468', 'a3000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000001', 'arrived',    now() - interval '46 days', now() - interval '21 days', now() - interval '19 days', 'Descargado. Falta retirar dos unidades del puerto.',         '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('10000000-0000-0000-0000-000000000003', 'HLCU-2026-1120', 'a3000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000005', 'a1000000-0000-0000-0000-000000000002', 'arrived',    now() - interval '40 days', now() - interval '15 days', now() - interval '14 days', 'Llegó a Arica. Se despacha por Despachos Andinos.',          '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  -- ETA dentro de la ventana de aviso: es el caso que enciende la alerta.
  ('10000000-0000-0000-0000-000000000004', 'MSCU-2026-0512', 'a3000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000001', 'in_transit', now() - interval '22 days', now() + interval '2 days',  NULL,                        'En navegación. ETA confirmada por la naviera.',              '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('10000000-0000-0000-0000-000000000005', 'HLCU-2026-1188', 'a3000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000006', 'a1000000-0000-0000-0000-000000000001', 'in_transit', now() - interval '12 days', now() + interval '14 days', NULL,                        'Salió de Houston con 3 unidades.',                           '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('10000000-0000-0000-0000-000000000006', 'MSCU-2026-0530', 'a3000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000001', 'planned',    NULL,                       now() + interval '38 days', NULL,                        'Reserva de espacio pedida, falta confirmación de la naviera.','00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000007', 'MSCU-2026-0545', 'a3000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000005', 'a1000000-0000-0000-0000-000000000003', 'planned',    NULL,                       now() + interval '52 days', NULL,                        'Consolidado tentativo para las unidades de la costa este.',  '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002');

-- Asignación de unidades a embarques. Solo las que ya pasaron por "Embarcado"
-- (sort_order 36) tienen sentido acá.
INSERT INTO public.shipment_vehicles (shipment_id, vehicle_id, added_by, added_at)
SELECT
  ('10000000-0000-0000-0000-' || lpad((1 + ((right(v.id::text, 4))::int % 5))::text, 12, '0'))::uuid,
  v.id,
  '00000000-0000-0000-0000-000000000007',
  now() - make_interval(days => 30 + ((right(v.id::text, 4))::int % 20))
FROM public.vehicles v
JOIN public.vehicle_states cur ON cur.id = v.current_state_id
WHERE v.deleted_at IS NULL
  AND cur.sort_order >= 36
  AND cur.sort_order < 999;

-- Caso borde: una unidad que se sacó del embarque (removed_at).
UPDATE public.shipment_vehicles SET removed_at = now() - interval '31 days'
WHERE vehicle_id = 'd0000000-0000-0000-0000-000000000053';

-- vehicle_transport (20261001130000_vehicle_transport.sql) se backfillea
-- UNA vez por migración, desde el embarque activo de cada vehículo — pero acá
-- los seeds corren DESPUÉS de las migraciones, así que ese backfill no
-- encuentra todavía ningún shipment_vehicles. Se repite el mismo INSERT acá
-- (idéntico al de la migración, mismo DISTINCT ON determinista) para que
-- `supabase db reset` deje vehicle_transport con el mismo conteo que
-- shipment_vehicles activos, igual que en producción el día que corra la
-- migración de verdad.
INSERT INTO public.vehicle_transport
  (vehicle_id, carrier_company_id, origin_port_id, destination_port_id, booking_reference, departed_at, eta)
SELECT DISTINCT ON (sv.vehicle_id)
  sv.vehicle_id, s.carrier_company_id, s.origin_port_id, s.destination_port_id,
  s.reference,
  (s.departure_at AT TIME ZONE 'America/La_Paz')::date,
  (s.eta AT TIME ZONE 'America/La_Paz')::date
FROM public.shipment_vehicles sv
JOIN public.shipments s ON s.id = sv.shipment_id
WHERE sv.removed_at IS NULL
ORDER BY sv.vehicle_id, sv.added_at DESC
ON CONFLICT (vehicle_id) DO NOTHING;


-- -----------------------------------------------------------------------------
-- 5. DECLARACIONES DE ADUANA
-- -----------------------------------------------------------------------------
-- Cubre los 3 canales de aforo. La declaración con tax_due_date ya vencida es la
-- que enciende el aviso de tributos por pagar
-- (app_settings.logistics_tax_due_warn_days = 2).
-- -----------------------------------------------------------------------------
INSERT INTO public.customs_declarations (
  id, dui_number, aforo_channel, accepted_at, tax_due_date, broker_company_id,
  customs_warehouse, notes, created_by, updated_by
) VALUES
  ('11000000-0000-0000-0000-000000000001', '2026-C-104588', 'green',  (now() - interval '58 days')::date, (now() - interval '55 days')::date, 'a3000000-0000-0000-0000-000000000003', 'Recinto ALBO Santa Cruz',   'Canal verde, salió el mismo día.',                       '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('11000000-0000-0000-0000-000000000002', '2026-C-105012', 'yellow', (now() - interval '34 days')::date, (now() - interval '30 days')::date, 'a3000000-0000-0000-0000-000000000003', 'Recinto ALBO Santa Cruz',   'Revisión documental. Pidieron el título original.',      '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('11000000-0000-0000-0000-000000000003', '2026-C-105340', 'red',    (now() - interval '21 days')::date, (now() - interval '18 days')::date, 'a3000000-0000-0000-0000-000000000004', 'Recinto DAB Oruro',         'Canal rojo: aforo físico. Demoró 6 días extra.',         '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  -- Tributos vencidos: es el caso que enciende la alerta de customs_tax_due.
  ('11000000-0000-0000-0000-000000000004', '2026-C-105611', 'yellow', (now() - interval '9 days')::date,  (now() - interval '1 day')::date,   'a3000000-0000-0000-0000-000000000003', 'Recinto ALBO Santa Cruz',   'TRIBUTOS VENCIDOS. Hay que pagar hoy o corre multa.',     '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('11000000-0000-0000-0000-000000000005', '2026-C-105702', 'green',  (now() - interval '5 days')::date,  (now() + interval '2 days')::date,  'a3000000-0000-0000-0000-000000000003', 'Recinto ALBO Santa Cruz',   'Dentro de plazo, se paga esta semana.',                   '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007'),
  ('11000000-0000-0000-0000-000000000006', NULL,            NULL,     NULL,                               NULL,                               'a3000000-0000-0000-0000-000000000004', NULL,                        'Trámite recién abierto: todavía no hay DUI ni canal.',    '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002');

INSERT INTO public.customs_declaration_vehicles (declaration_id, vehicle_id, added_by, added_at)
SELECT
  ('11000000-0000-0000-0000-' || lpad((1 + ((right(v.id::text, 4))::int % 6))::text, 12, '0'))::uuid,
  v.id,
  '00000000-0000-0000-0000-000000000007',
  now() - make_interval(days => 10 + ((right(v.id::text, 4))::int % 15))
FROM public.vehicles v
JOIN public.vehicle_states cur ON cur.id = v.current_state_id
WHERE v.deleted_at IS NULL
  AND cur.sort_order >= 52
  AND cur.sort_order < 999;

COMMIT;
