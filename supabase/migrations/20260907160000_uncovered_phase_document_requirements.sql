-- =============================================================================
-- 20260907160000 — Requisitos documentales de las 5 fases sin cobertura
-- -----------------------------------------------------------------------------
-- Implementa la fase G3 de docs/logistica-redesign-v2.md §C.3, Decisión 1
-- (2026-09-07): el negocio confirmó los 5 requisitos documentales para las 5
-- fases que quedaban sin ningún requisito (016 Grúa a patio USA · 019
-- Arribado a puerto Chile · 022 En tránsito terrestre a Bolivia · 009 En
-- patio · 008 Alistamiento / preparación final). Sube la cobertura de
-- vehicle_state_requirements de 7/12 a 12/12 fases logísticas.
--
-- Los 5 tipos de documento son nuevos: reciclar uno existente repetiría un
-- document_type_id en dos fases, y computeDocumentProgress
-- (lib/document-progress.ts) itera por fila de requisito, no por tipo — dos
-- filas del mismo tipo en fases distintas duplicarían expected/approved.
--
-- Las 5 filas de requisito entran is_blocking = false, sin excepción:
-- promover a bloqueante es una decisión de negocio aparte y explícita (regla
-- heredada del v1 §F3 — un bloqueante de más traba change_vehicle_state() en
-- producción).
--
-- SOLO DATOS, el esquema no cambia.
--
-- ESPEJO OBLIGATORIO en supabase/seed/02_catalogos.sql (bloque 1 y bloque
-- 3.e): 01_base.sql hace TRUNCATE CASCADE sobre document_types y
-- vehicle_state_requirements, así que sin el espejo un `supabase db reset`
-- vuelve a dejar estas 5 fases sin requisito. Nota de orden: en un reset
-- limpio esta migración corre ANTES que el seed que crea los estados
-- 016/019/022 (bloque 3.a de 02_catalogos.sql), así que el JOIN de abajo no
-- encuentra esos state_id todavía e inserta 0 filas — es el bloque 3.e del
-- seed el que hace el trabajo real en local. Contra un ambiente donde los 12
-- estados ya existen (producción, o un local ya sembrado) sí inserta.
-- =============================================================================

BEGIN;

INSERT INTO public.document_types (id, name, description, sort_order) VALUES
  ('e1000000-0000-0000-0000-000000000011', 'Comprobante de retiro de subasta', 'Papel que entrega el yard al liberar la unidad hacia el patio/warehouse.', 110),
  ('e1000000-0000-0000-0000-000000000012', 'Aviso de llegada / descarga',      'Lo emite la naviera al arribar; dispara el plazo de almacenaje en puerto.', 120),
  ('e1000000-0000-0000-0000-000000000013', 'Carta de porte terrestre',         'Documento del tramo terrestre Chile–Bolivia, distinto del Bill of Lading marítimo.', 130),
  ('e1000000-0000-0000-0000-000000000014', 'Acta de recepción en patio',       'Cierra la cadena de custodia: quién recibió el vehículo y en qué estado.', 140),
  ('e1000000-0000-0000-0000-000000000015', 'Checklist de alistamiento',        'Control previo a la entrega: registro de que se hizo el alistamiento final.', 150)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_creator uuid;
BEGIN
  SELECT id INTO v_creator FROM public.profiles WHERE role = 'owner' ORDER BY created_at LIMIT 1;

  -- Resuelve state_id y document_type_id por nombre, no con uuids pegados a
  -- mano: así el propio bloque documenta qué fase pide qué documento.
  INSERT INTO public.vehicle_state_requirements (state_id, document_type_id, is_blocking, notes, created_by)
  SELECT vs.id, dt.id, false, req.notes, v_creator
  FROM (VALUES
      ('Grúa a patio USA',                 'Comprobante de retiro de subasta', 'Respalda el costo de grúa imputado sin evidencia hoy.'),
      ('Arribado a puerto Chile',          'Aviso de llegada / descarga',      'Marca el inicio del plazo de almacenaje en puerto.'),
      ('En tránsito terrestre a Bolivia',  'Carta de porte terrestre',         'El tramo terrestre tiene transportista y documento propio.'),
      ('En patio',                         'Acta de recepción en patio',       'Cierra la cadena de custodia en el patio local.'),
      ('Alistamiento / preparación final', 'Checklist de alistamiento',        'Registro del control previo a la entrega.')
    ) AS req(state_name, doc_name, notes)
    JOIN public.vehicle_states vs ON vs.name = req.state_name
    JOIN public.document_types dt ON dt.name = req.doc_name
  ON CONFLICT (state_id, document_type_id) DO NOTHING;
END $$;

COMMIT;
