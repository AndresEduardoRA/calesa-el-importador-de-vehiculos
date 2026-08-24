-- =============================================================================
-- SEED 6 — COMERCIAL
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Cotizaciones (los 3 orígenes), lo que las rodea (comentarios, adjuntos,
-- favoritos, reportes, comprobantes) y el cierre de la venta: reservas, pagos y
-- ventas registradas.
--
-- LOS TRES ORÍGENES NO SON INTERCAMBIABLES. quotes_final_requires_vehicle exige,
-- para kind = 'final':
--   · import_source = 'usa'    → vehicle_id NOT NULL
--   · import_source = 'china'  → catalog_vehicle_id o office_vehicle_id
--   · import_source = 'office' → office_vehicle_id NOT NULL
-- Las 'preliminary' pueden ir sin vehículo: son el cálculo exploratorio.
--
-- DOS TRIGGERS SE DESACTIVAN EN TODO EL ARCHIVO:
--   · trg_log_quotes escribe en audit_logs con auth.uid(), que acá es NULL.
--   · trg_quotes_enforce_final bloquea cualquier UPDATE de una cotización
--     'final' si get_my_role() no es admin/owner — y desde el seed no hay rol.
--     Los casos borde de más abajo (marcar 'reported' o 'invalid') son
--     exactamente eso: UPDATE de status sobre cotizaciones finales.
--     Desactivarlo NO relaja la validación de origen: quotes_final_requires_vehicle
--     es un CHECK de tabla y sigue vigente en cada INSERT.
--
-- Depende de: 01-05.
-- =============================================================================

BEGIN;

ALTER TABLE public.quotes DISABLE TRIGGER trg_log_quotes;
ALTER TABLE public.quotes DISABLE TRIGGER trg_quotes_enforce_final;

-- -----------------------------------------------------------------------------
-- 1. COTIZACIONES USA — 20
-- -----------------------------------------------------------------------------
-- Los campos computed_* se siembran ya calculados: el cotizador los guarda al
-- grabar, no los recalcula al leer. Los valores respetan el orden de magnitud
-- real (CIF ≈ subasta + grúa + transporte + flete; total ≈ CIF + tributos +
-- pólizas + comisión).
-- -----------------------------------------------------------------------------
INSERT INTO public.quotes (
  id, vehicle_id, lead_id, created_by, title, kind, status, import_source,
  auction, crane, transport, fob_or_msrp, blue_dollar, official_dollar, unified_dollar,
  commission, documentation, fees_percent, transfer_percent,
  computed_fees, computed_transfer_usa, computed_cif,
  computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total,
  computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue,
  exchange_mode, show_bob, view_count, last_viewed_at, reference_url,
  constants_snapshot, created_at, updated_at
)
SELECT
  ('f0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  CASE WHEN i % 2 = 0 THEN ('d0000000-0000-0000-0000-' || lpad(((i * 3) % 60 + 1)::text, 12, '0'))::uuid END,
  ('c0000000-0000-0000-0000-' || lpad(((i * 5) % 60 + 1)::text, 12, '0'))::uuid,
  (ARRAY['00000000-0000-0000-0000-000000000003',
         '00000000-0000-0000-0000-000000000004',
         '00000000-0000-0000-0000-000000000005',
         '00000000-0000-0000-0000-000000000008'])[1 + (i % 4)]::uuid,
  'Cotización USA #' || lpad(i::text, 3, '0'),
  -- Solo son 'final' las que tienen vehicle_id (el CHECK lo exige).
  CASE WHEN i % 2 = 0 THEN 'final' ELSE 'preliminary' END,
  'active',
  'usa',
  q.auction, 285.00, 950.00, q.auction, 10.0000, 6.9700, 6.9700,
  500.00, 700.00, 0.130000, 0.040000,
  round(q.auction * 0.13, 2),
  round(q.auction * 0.04, 2),
  q.cif,
  round(q.cif * 0.10, 2),
  round(q.cif * 0.1494, 2),
  round(q.cif * 0.15, 2),
  round(q.cif * (0.10 + 0.1494 + 0.15), 2),
  780.00,
  q.total,
  round(q.total * 6.97, 2),
  round(q.total * 10.00, 2),
  'both', true,
  (i * 7) % 40,
  now() - make_interval(days => i % 10),
  'https://www.copart.com/lot/' || (56000000 + i * 137)::text,
  jsonb_build_object('quote_official_dollar', 6.97, 'quote_blue_dollar', 10.0,
                     'quote_commission', 500, 'quote_ga_percent', 0.10),
  now() - make_interval(days => 60 - i * 2),
  now() - make_interval(days => (i % 9))
FROM generate_series(1, 20) AS i
CROSS JOIN LATERAL (
  SELECT
    (4200 + i * 640)::numeric AS auction,
    (4200 + i * 640 + 285 + 950)::numeric AS cif,
    round((4200 + i * 640 + 285 + 950) * 1.399 + 780 + 500 + 700, 2)::numeric AS total
) AS q;


-- -----------------------------------------------------------------------------
-- 2. COTIZACIONES CHINA — 10
-- -----------------------------------------------------------------------------
-- Se cotizan contra un modelo del catálogo (catalog_vehicle_id), no contra una
-- unidad física: en China se compra a fábrica.
-- -----------------------------------------------------------------------------
INSERT INTO public.quotes (
  id, catalog_vehicle_id, lead_id, created_by, title, kind, status, import_source,
  auction, crane, transport, fob_or_msrp, blue_dollar, official_dollar, unified_dollar,
  commission, documentation, fees_percent, transfer_percent,
  computed_cif, computed_tax_ga, computed_tax_iva, computed_tax_total,
  computed_total_usd, computed_total_bob, computed_total_unified,
  china_snapshot, exchange_mode, show_bob, view_count, created_at, updated_at
)
SELECT
  ('f1000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  cv.id,
  ('c0000000-0000-0000-0000-' || lpad(((i * 7) % 60 + 1)::text, 12, '0'))::uuid,
  (ARRAY['00000000-0000-0000-0000-000000000004',
         '00000000-0000-0000-0000-000000000003'])[1 + (i % 2)]::uuid,
  'Cotización China · ' || cv.model,
  'final',
  'active',
  'china',
  0, 1000.00, 1180.00, coalesce(cv.fob_usd, 12000.00), 10.0000, 6.9700, 6.9700,
  500.00, 700.00, 0.130000, 0.040000,
  coalesce(cv.fob_usd, 12000.00) + 1180.00,
  0,
  round((coalesce(cv.fob_usd, 12000.00) + 1180.00) * 0.1494, 2),
  round((coalesce(cv.fob_usd, 12000.00) + 1180.00) * 0.1494, 2),
  round((coalesce(cv.fob_usd, 12000.00) + 1180.00) * 1.1494 + 1500 + 1000 + 700, 2),
  round(((coalesce(cv.fob_usd, 12000.00) + 1180.00) * 1.1494 + 3200) * 6.97, 2),
  round((coalesce(cv.fob_usd, 12000.00) + 1180.00) * 1.1494 + 3200, 2),
  jsonb_build_object('export_docs', 1500, 'crane', 1000, 'logistics_commission', 1000,
                     'entry_docs', 700, 'qty_per_40hq', cv.qty_per_40hq),
  'official', true,
  (i * 5) % 25,
  now() - make_interval(days => 40 - i * 3),
  now() - make_interval(days => (i % 7))
FROM generate_series(1, 10) AS i
CROSS JOIN LATERAL (
  SELECT * FROM public.catalog_vehicles WHERE is_active ORDER BY sort_order, model OFFSET (i - 1) % 11 LIMIT 1
) AS cv;


-- -----------------------------------------------------------------------------
-- 3. COTIZACIONES OFICINA — 10
-- -----------------------------------------------------------------------------
-- Venta en plaza: no hay importación, así que no hay CIF ni tributos. El precio
-- sale del catálogo Oficina y lo único que se mueve es el descuento.
-- -----------------------------------------------------------------------------
INSERT INTO public.quotes (
  id, office_vehicle_id, lead_id, created_by, title, kind, status, import_source,
  auction, crane, transport, fob_or_msrp, blue_dollar, official_dollar, unified_dollar,
  commission, documentation, fees_percent, transfer_percent,
  discount_usd, computed_total_usd, computed_total_bob,
  exchange_mode, show_bob, show_participation_guarantee, view_count, created_at, updated_at
)
SELECT
  ('f2000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
  ov.id,
  ('c0000000-0000-0000-0000-' || lpad(((i * 11) % 60 + 1)::text, 12, '0'))::uuid,
  ov.created_by,
  'Venta en plaza · ' || ov.title,
  'final',
  'active',
  'office',
  0, 0, 0, ov.price_usd, 10.0000, 6.9700, 6.9700,
  0, 0, 0, 0,
  CASE WHEN i % 3 = 0 THEN 800.00 ELSE 0 END,
  ov.price_usd - CASE WHEN i % 3 = 0 THEN 800.00 ELSE 0 END,
  round((ov.price_usd - CASE WHEN i % 3 = 0 THEN 800.00 ELSE 0 END) * 6.97, 2),
  'official', true, false,
  (i * 3) % 18,
  now() - make_interval(days => 25 - i * 2),
  now() - make_interval(days => (i % 5))
FROM generate_series(1, 10) AS i
CROSS JOIN LATERAL (
  SELECT * FROM public.office_vehicles WHERE status = 'available' ORDER BY sort_order OFFSET (i - 1) % 14 LIMIT 1
) AS ov;


-- -----------------------------------------------------------------------------
-- 4. CASOS BORDE DE ESTADO
-- -----------------------------------------------------------------------------
-- quotes_status_check admite 'active' | 'reported' | 'invalid'.
-- -----------------------------------------------------------------------------
UPDATE public.quotes SET
  status        = 'reported',
  reported_by   = '00000000-0000-0000-0000-000000000002',
  reported_at   = now() - interval '5 days',
  report_reason = 'Los números no cuadran con el arancel vigente.',
  reports_count = 1
WHERE id IN ('f0000000-0000-0000-0000-000000000003',
             'f0000000-0000-0000-0000-000000000011');

UPDATE public.quotes SET status = 'invalid'
WHERE id IN ('f0000000-0000-0000-0000-000000000007',
             'f1000000-0000-0000-0000-000000000004');

-- Un lead y un vehículo con muchas cotizaciones, para que sus fichas paginen
-- (LEAD_QUOTE_HISTORY_PAGE_SIZE y VEHICLE_QUOTES_PAGE_SIZE = 10).
INSERT INTO public.quotes (
  id, vehicle_id, lead_id, created_by, title, kind, status, import_source,
  auction, crane, transport, fob_or_msrp, blue_dollar, official_dollar, unified_dollar,
  computed_total_usd, computed_total_bob, created_at, updated_at
)
SELECT
  ('f3000000-0000-0000-0000-' || lpad(k::text, 12, '0'))::uuid,
  'd0000000-0000-0000-0000-000000000061',
  'c0000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000003',
  'Revisión ' || k || ' de la misma unidad',
  'preliminary', 'active', 'usa',
  (5200 + k * 180)::numeric, 285.00, 950.00, (5200 + k * 180)::numeric,
  10.0000, 6.9700, 6.9700,
  round((5200 + k * 180 + 1235) * 1.399 + 1980, 2),
  round(((5200 + k * 180 + 1235) * 1.399 + 1980) * 6.97, 2),
  now() - make_interval(days => k * 2),
  now() - make_interval(days => k * 2)
FROM generate_series(1, 13) AS k;


-- -----------------------------------------------------------------------------
-- 5. ALREDEDOR DE LA COTIZACIÓN
-- -----------------------------------------------------------------------------
-- Comentarios (con un hilo anidado y uno borrado), adjuntos, favoritos y
-- reportes. favorites_count y reports_count se recalculan al final para que el
-- contador desnormalizado coincida con las filas reales.
-- -----------------------------------------------------------------------------
INSERT INTO public.quote_comments (id, quote_id, parent_id, author_id, body, created_at)
SELECT
  ('f4000000-0000-0000-0000-' || lpad(row_number() OVER (ORDER BY q.id, k)::text, 12, '0'))::uuid,
  q.id,
  NULL,
  (ARRAY['00000000-0000-0000-0000-000000000001',
         '00000000-0000-0000-0000-000000000002',
         '00000000-0000-0000-0000-000000000003'])[1 + (k % 3)]::uuid,
  (ARRAY['Revisar el flete, me parece alto para esa ruta.',
         'Confirmado con el cliente, avanza.',
         '¿Este precio incluye el traslado a Santa Cruz?'])[1 + (k % 3)],
  now() - make_interval(days => k, hours => 3)
FROM public.quotes q
CROSS JOIN generate_series(1, 2) AS k
WHERE q.id IN ('f0000000-0000-0000-0000-000000000002',
               'f0000000-0000-0000-0000-000000000004',
               'f0000000-0000-0000-0000-000000000006',
               'f1000000-0000-0000-0000-000000000001',
               'f2000000-0000-0000-0000-000000000001');

-- Una respuesta anidada, para probar el hilo.
INSERT INTO public.quote_comments (quote_id, parent_id, author_id, body, created_at)
VALUES (
  'f0000000-0000-0000-0000-000000000002',
  'f4000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004',
  'Ya lo consulté con la naviera: es el precio de temporada alta.',
  now() - interval '20 hours'
);

-- Un comentario borrado (soft delete): la app muestra el hueco, no lo esconde.
UPDATE public.quote_comments SET
  is_deleted = true,
  deleted_by = '00000000-0000-0000-0000-000000000002',
  deleted_at = now() - interval '2 days'
WHERE id = 'f4000000-0000-0000-0000-000000000003';

-- Adjuntos. storage_path apunta al bucket privado quote-files: la fila existe,
-- el objeto no. Se sirven con createSignedUrl(), así que solo falla al abrir.
INSERT INTO public.quote_attachments (quote_id, kind, storage_path, filename, mime_type, size_bytes, uploaded_by)
SELECT
  q.id,
  -- quote_attachments_kind_chk solo admite 'invoice' y 'other'.
  (ARRAY['invoice','other'])[1 + (k % 2)],
  q.id::text || '/adjunto-' || k || '.pdf',
  (ARRAY['factura-proforma.pdf','condiciones.pdf'])[1 + (k % 2)],
  'application/pdf',
  240000 + k * 51000,
  q.created_by
FROM public.quotes q
CROSS JOIN generate_series(1, 2) AS k
WHERE q.kind = 'final' AND q.import_source = 'usa';

INSERT INTO public.quote_favorites (quote_id, user_id)
SELECT q.id, q.created_by
FROM public.quotes q
WHERE (right(q.id::text, 4))::int % 3 = 0;

INSERT INTO public.quote_reports (quote_id, reporter_id, reason)
VALUES
  ('f0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'Los números no cuadran con el arancel vigente.'),
  ('f0000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000007', 'Está usando un tipo de cambio viejo.');

-- Contadores desnormalizados al día.
UPDATE public.quotes q SET
  favorites_count = (SELECT count(*) FROM public.quote_favorites f WHERE f.quote_id = q.id),
  reports_count   = (SELECT count(*) FROM public.quote_reports  r WHERE r.quote_id = q.id);


-- -----------------------------------------------------------------------------
-- 6. COMPROBANTES
-- -----------------------------------------------------------------------------
-- invoice_counters lleva el último número por serie y tiene que quedar coherente
-- con el number más alto emitido, o el siguiente comprobante chocaría.
--
-- quote_invoices_void_chk es todo-o-nada: voided_at, voided_by y void_reason van
-- los tres juntos o ninguno.
-- -----------------------------------------------------------------------------
INSERT INTO public.quote_invoices (
  quote_id, series, number, issued_at, customer_name, customer_tax_id,
  amount_usd, amount_bob, exchange_rate, notes, storage_path, created_by
)
SELECT
  q.id,
  'A',
  row_number() OVER (ORDER BY q.created_at),
  (now() - make_interval(days => 30 - (row_number() OVER (ORDER BY q.created_at))::int))::date,
  l.full_name,
  lpad((3000000 + (right(l.id::text, 4))::int * 137)::text, 9, '0'),
  q.computed_total_usd,
  round(q.computed_total_usd * 6.97, 2),
  6.9700,
  'Comprobante emitido al cierre de la venta.',
  q.id::text || '/comprobante.pdf',
  '00000000-0000-0000-0000-000000000002'
FROM public.quotes q
JOIN public.leads l ON l.id = q.lead_id
WHERE q.kind = 'final'
  AND q.status = 'active'
  AND q.computed_total_usd IS NOT NULL
ORDER BY q.created_at
LIMIT 9;

-- Caso borde: un comprobante anulado, con los tres campos de anulación.
UPDATE public.quote_invoices SET
  voided_at   = now() - interval '6 days',
  voided_by   = '00000000-0000-0000-0000-000000000001',
  void_reason = 'Se emitió a nombre equivocado. Se reemplazó por el siguiente.'
WHERE number = 4 AND series = 'A';

INSERT INTO public.invoice_counters (series, last_number)
SELECT series, max(number) FROM public.quote_invoices GROUP BY series
ON CONFLICT (series) DO UPDATE SET last_number = EXCLUDED.last_number, updated_at = now();

-- Un par de revisiones a mano: trg_quote_revisions solo las genera al UPDATE, y
-- acá interesa que haya historial visible desde el arranque.
INSERT INTO public.quote_revisions (quote_id, changed_by, changes, note, changed_at)
VALUES
  ('f0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003',
   jsonb_build_object('transport', jsonb_build_object('from', 890, 'to', 950)),
   'Se ajustó el flete al valor de temporada alta.', now() - interval '9 days'),
  ('f0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004',
   jsonb_build_object('commission', jsonb_build_object('from', 600, 'to', 500)),
   'Se bajó la comisión para cerrar la venta.', now() - interval '4 days');


ALTER TABLE public.quotes ENABLE TRIGGER trg_quotes_enforce_final;
ALTER TABLE public.quotes ENABLE TRIGGER trg_log_quotes;


-- -----------------------------------------------------------------------------
-- 7. RESERVAS, PAGOS Y VENTAS
-- -----------------------------------------------------------------------------
-- Cubre los 4 estados de vehicle_reservations_status_check. La reserva
-- confirmada apunta a su pago con deposit_payment_id, que es el enlace que crea
-- confirm_reservation() en producción.
-- -----------------------------------------------------------------------------
INSERT INTO public.vehicle_reservations (
  id, vehicle_id, lead_id, advisor_id, status,
  deposit_amount_usd, deposit_amount_bob, deposit_method, deposit_reference,
  deposit_paid_at, notes, created_by, confirmed_by, confirmed_at, released_at
) VALUES
  ('15000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000064', 'c0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', 'confirmed', 1500.00, 10455.00, 'transfer', 'BNB-778120', now() - interval '14 days', 'Depósito confirmado por el banco.',              '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', now() - interval '13 days', NULL),
  ('15000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000065', 'c0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000004', 'confirmed', 2000.00, 13940.00, 'cash',     'REC-00341',  now() - interval '21 days', 'Pagó en efectivo en oficina.',                   '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002', now() - interval '20 days', NULL),
  ('15000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000063', 'c0000000-0000-0000-0000-000000000016', '00000000-0000-0000-0000-000000000005', 'pending',   1000.00,  6970.00, 'transfer', 'BNB-779455', NULL,                       'Dijo que transfirió, falta que aparezca en cuenta.','00000000-0000-0000-0000-000000000005', NULL, NULL, NULL),
  ('15000000-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000062', 'c0000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000008', 'pending',    800.00,  5576.00, 'card',     NULL,         NULL,                       'Reserva tomada por teléfono, sin pago todavía.', '00000000-0000-0000-0000-000000000008', NULL, NULL, NULL),
  ('15000000-0000-0000-0000-000000000005', 'd0000000-0000-0000-0000-000000000061', 'c0000000-0000-0000-0000-000000000026', '00000000-0000-0000-0000-000000000003', 'released',  1200.00,  8364.00, 'transfer', 'BNB-771003', now() - interval '48 days', 'Se liberó: el cliente no completó el saldo.',    '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', now() - interval '47 days', now() - interval '30 days'),
  ('15000000-0000-0000-0000-000000000006', 'd0000000-0000-0000-0000-000000000060', 'c0000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000004', 'lost',      1500.00, 10455.00, 'transfer', 'BNB-770112', now() - interval '62 days', 'Perdida: el cliente compró en otro lado.',       '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002', now() - interval '61 days', now() - interval '52 days');

-- Pagos. is_confirmed = false en algunos: son los que la app muestra pendientes
-- de conciliación. Uno lleva devolución registrada.
INSERT INTO public.vehicle_payments (
  id, vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
  payment_date, reference, note, is_confirmed, confirmed_by, confirmed_at, created_by
)
SELECT
  ('16000000-0000-0000-0000-' || lpad(row_number() OVER (ORDER BY vl.vehicle_id, k)::text, 12, '0'))::uuid,
  vl.vehicle_id,
  vl.lead_id,
  (ARRAY['Reserva','Cuota 1','Cuota 2','Saldo final'])[1 + (k % 4)],
  (ARRAY[1500.00, 4000.00, 4000.00, 6500.00])[1 + (k % 4)],
  (ARRAY[1500.00, 4000.00, 4000.00, 6500.00])[1 + (k % 4)] * 6.97,
  (ARRAY['transfer','cash','transfer','check'])[1 + (k % 4)]::public.payment_method,
  (now() - make_interval(days => 40 - k * 8))::date,
  'BNB-' || (780000 + (right(vl.vehicle_id::text, 4))::int * 13 + k)::text,
  'Pago registrado en caja.',
  k < 4,
  CASE WHEN k < 4 THEN '00000000-0000-0000-0000-000000000002'::uuid END,
  CASE WHEN k < 4 THEN now() - make_interval(days => 39 - k * 8) END,
  '00000000-0000-0000-0000-000000000003'
FROM public.vehicle_leads vl
CROSS JOIN generate_series(1, 4) AS k
WHERE vl.is_active;

-- Enlace reserva ↔ pago del depósito (lo que hace confirm_reservation()).
UPDATE public.vehicle_reservations r SET deposit_payment_id = p.id
FROM public.vehicle_payments p
WHERE p.vehicle_id = r.vehicle_id
  AND p.lead_id = r.lead_id
  AND p.concept = 'Reserva'
  AND r.status = 'confirmed';

-- Caso borde: un pago devuelto.
UPDATE public.vehicle_payments SET
  refund_status      = 'refunded',
  refund_amount_usd  = 1500.00,
  refund_amount_bob  = 10455.00,
  refund_method      = 'transfer'::public.payment_method,
  refund_reference   = 'BNB-DEV-4471',
  refund_reason      = 'Se liberó la reserva y se devolvió el depósito.',
  refunded_by        = '00000000-0000-0000-0000-000000000002',
  refunded_at        = now() - interval '29 days'
WHERE id = '16000000-0000-0000-0000-000000000001';

-- Ventas cerradas. Incluye las del catálogo Oficina (vehicle_id NULL: esa venta
-- no pasa por public.vehicles).
INSERT INTO public.sales (lead_id, vehicle_id, advisor_id, sale_date, sale_price_usd, sale_price_bob, notes, created_by)
SELECT
  vl.lead_id,
  vl.vehicle_id,
  '00000000-0000-0000-0000-000000000003',
  (now() - make_interval(days => 10 + (right(vl.vehicle_id::text, 4))::int % 40))::date,
  (24000 + (right(vl.vehicle_id::text, 4))::int * 90)::numeric,
  (24000 + (right(vl.vehicle_id::text, 4))::int * 90)::numeric * 6.97,
  'Venta cerrada y entregada.',
  '00000000-0000-0000-0000-000000000003'
FROM public.vehicle_leads vl
WHERE vl.is_active;

INSERT INTO public.sales (lead_id, vehicle_id, advisor_id, sale_date, sale_price_usd, sale_price_bob, notes, created_by)
VALUES
  ('c0000000-0000-0000-0000-000000000013', NULL, '00000000-0000-0000-0000-000000000003', (now() - interval '38 days')::date, 31200.00, 217464.00, 'Venta en plaza: Volkswagen Amarok 2018.', '00000000-0000-0000-0000-000000000003'),
  ('c0000000-0000-0000-0000-000000000024', NULL, '00000000-0000-0000-0000-000000000005', (now() - interval '12 days')::date, 13900.00,  96883.00, 'Venta en plaza: Hyundai Accent 2020.',   '00000000-0000-0000-0000-000000000005');

-- Caso borde: una venta anulada (borrado suave, no cuenta en las métricas).
UPDATE public.sales SET deleted_at = now() - interval '3 days'
WHERE lead_id = 'c0000000-0000-0000-0000-000000000024';

COMMIT;
