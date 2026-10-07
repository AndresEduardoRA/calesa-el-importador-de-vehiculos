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
--
-- ⚠ Editada en G11 (2026-09-08): el JOIN pasó de resolver por `name` a
-- resolver por id. Ver la nota al pie del bloque DO. No cambia ninguna fila
-- escrita mientras los nombres estén intactos; cambia que siga encontrándolas
-- cuando no lo estén.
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

  -- ⚠ Resuelve state_id y document_type_id POR ID, con el nombre al lado en
  -- comentario. La primera versión de este bloque los resolvía por `name`
  -- «para que el propio bloque documentara qué fase pide qué documento», y era
  -- un bug latente que G11 cerró: los dos nombres son EDITABLES —el de la fase
  -- desde /configuracion/flujos, el del tipo de documento desde la misma
  -- pantalla por la Decisión 2 del rediseño—, así que después de un renombre el
  -- JOIN no encuentra nada, inserta 0 filas sin error, y la cobertura vuelve a
  -- 7/12 en silencio. Los uuids los fija el seed con ON CONFLICT (id), o sea
  -- que son estables por construcción; los nombres no. Es la misma razón por la
  -- que lib/tax-payment.ts referencia sus dos catálogos por id.
  INSERT INTO public.vehicle_state_requirements (state_id, document_type_id, is_blocking, notes, created_by)
  SELECT vs.id, dt.id, false, req.notes, v_creator
  FROM (VALUES
      -- fase 016 «Grúa a patio USA»                → «Comprobante de retiro de subasta»
      ('b0000000-0000-0000-0000-000000000016'::uuid, 'e1000000-0000-0000-0000-000000000011'::uuid, 'Respalda el costo de grúa imputado sin evidencia hoy.'),
      -- fase 019 «Arribado a puerto Chile»         → «Aviso de llegada / descarga»
      ('b0000000-0000-0000-0000-000000000019'::uuid, 'e1000000-0000-0000-0000-000000000012'::uuid, 'Marca el inicio del plazo de almacenaje en puerto.'),
      -- fase 022 «En tránsito terrestre a Bolivia» → «Carta de porte terrestre»
      ('b0000000-0000-0000-0000-000000000022'::uuid, 'e1000000-0000-0000-0000-000000000013'::uuid, 'El tramo terrestre tiene transportista y documento propio.'),
      -- fase 009 «En patio»                        → «Acta de recepción en patio»
      ('b0000000-0000-0000-0000-000000000009'::uuid, 'e1000000-0000-0000-0000-000000000014'::uuid, 'Cierra la cadena de custodia en el patio local.'),
      -- fase 008 «Alistamiento / preparación final»→ «Checklist de alistamiento»
      ('b0000000-0000-0000-0000-000000000008'::uuid, 'e1000000-0000-0000-0000-000000000015'::uuid, 'Registro del control previo a la entrega.')
    ) AS req(state_id, doc_type_id, notes)
    JOIN public.vehicle_states vs ON vs.id = req.state_id
    JOIN public.document_types dt ON dt.id = req.doc_type_id
  ON CONFLICT (state_id, document_type_id) DO NOTHING;
END $$;

COMMIT;
