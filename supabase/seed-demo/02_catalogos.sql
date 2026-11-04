-- =============================================================================
-- SEED 2 — CATÁLOGOS
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- Todo lo que es "tabla de referencia": tipos de documento, categorías de gasto,
-- los estados logísticos granulares, factores de depreciación, puertos,
-- contactos de logística, impuestos, rutas de transporte, categorías del
-- catálogo China, etiquetas de leads y enlaces de ayuda.
--
-- POR QUÉ DUPLICA MIGRACIONES. `supabase db reset` aplica primero las
-- migraciones y DESPUÉS los seeds. 01_base.sql arranca con
-- `TRUNCATE ... public.vehicle_states, public.profiles ... CASCADE`, y TRUNCATE
-- CASCADE arrastra a toda tabla que las referencie por FK sin mirar el
-- ON DELETE — o sea, borra document_types, expense_categories,
-- vehicle_state_requirements, quote_depreciation_factors, lead_origins y los
-- estados que las migraciones sembraron. Este archivo los repone. En
-- producción no corre ningún seed: allá el trabajo lo hacen las migraciones y
-- nada las trunca.
--
-- Los bloques 1-4 son espejo de las migraciones 20260731090007_logistics_seed,
-- 20260731100001_logistics_reinstate_prep_state y
-- 20260822130000_logistics_expected_requirements; el bloque 5 lo es de
-- 20260824040745_quote_depreciation_factors_seed; el bloque 6 lo es del seed
-- de 20260828010000_lead_origins; el bloque 7 lo es de las migraciones
-- 20260912130000_vehicle_states_portal_config y
-- 20260912140000_vehicle_states_portal_config_fix. MANTENERLOS SINCRONIZADOS.
--
-- Depende de: 01_base.sql (perfiles y el catálogo base de estados).
-- =============================================================================

BEGIN;

-- 1. document_types
-- -----------------------------------------------------------------------------
-- Los 7 primeros salen de los requisitos que el diseño ya nombra. Los 4
-- siguientes se agregan porque el ciclo los necesita y no son bloqueantes de
-- ninguna transición (solo checklist y respaldo de costo):
--   · RUAT: empadronamiento y placa, esperado en "RUAT en trámite".
--   · Factura de compra (subasta): sustento del costo de adquisición, la base
--     contra la que se mide el margen real.
--   · Póliza de seguro de transporte: cubre el tramo marítimo; sin ella un
--     siniestro es pérdida total y no hay a quién reclamar.
--   · Comprobante de pago de tributos aduaneros: respalda el gasto de
--     nacionalización cargado en vehicle_expenses.
-- Los 5 últimos cubren las 5 fases que quedaban sin ningún requisito (G3 del
-- rediseño, 2026-09-07).
-- Todos is_blocking = false: ver el bloque 3.e de vehicle_state_requirements.
--
-- is_client_visible_allowed va explícito acá (no solo por default) porque es
-- ESPEJO OBLIGATORIO de 20260912150000_document_types_client_visible_allowlist.sql:
-- esa migración resuelve por nombre en tiempo de ejecución, pero corre ANTES
-- que este seed en un `supabase db reset` (ver su cabecera) — sin este
-- espejo, un reset limpio dejaría los 4 tipos permitidos en false.
INSERT INTO public.document_types (id, name, description, sort_order, is_client_visible_allowed) VALUES
  ('e1000000-0000-0000-0000-000000000001', 'Título de propiedad',                    'Título del vehículo emitido en el país de origen. Sin él no se embarca.', 10, true),
  ('e1000000-0000-0000-0000-000000000002', 'Bill of Lading',                          'Conocimiento de embarque emitido por la naviera.', 20, false),
  ('e1000000-0000-0000-0000-000000000003', 'Evidencia fotográfica pre-reparación',    'Fotos del estado del vehículo al ingresar a la chapería.', 30, false),
  ('e1000000-0000-0000-0000-000000000004', 'Evidencia fotográfica post-reparación',   'Fotos del vehículo terminado, para control de calidad y respaldo ante el cliente.', 40, true),
  ('e1000000-0000-0000-0000-000000000005', 'MIC/DTA',                                 'Manifiesto Internacional de Carga / Declaración de Tránsito Aduanero.', 50, false),
  ('e1000000-0000-0000-0000-000000000006', 'DUI',                                     'Declaración Única de Importación (aduana boliviana).', 60, false),
  ('e1000000-0000-0000-0000-000000000007', 'RUAT',                                    'Registro Único para la Administración Tributaria Municipal: placa y empadronamiento.', 70, true),
  ('e1000000-0000-0000-0000-000000000008', 'Factura de compra (subasta)',             'Comprobante de compra en la subasta de origen. Sustento del costo de adquisición.', 80, false),
  ('e1000000-0000-0000-0000-000000000009', 'Póliza de seguro de transporte',          'Póliza que cubre el tramo marítimo y terrestre.', 90, false),
  ('e1000000-0000-0000-0000-000000000010', 'Comprobante de pago de tributos aduaneros','Respalda el gasto de nacionalización imputado al vehículo.', 100, false),
  ('e1000000-0000-0000-0000-000000000011', 'Comprobante de retiro de subasta',        'Papel que entrega el yard al liberar la unidad hacia el patio/warehouse.', 110, false),
  ('e1000000-0000-0000-0000-000000000012', 'Aviso de llegada / descarga',             'Lo emite la naviera al arribar; dispara el plazo de almacenaje en puerto.', 120, false),
  ('e1000000-0000-0000-0000-000000000013', 'Carta de porte terrestre',                'Documento del tramo terrestre Chile–Bolivia, distinto del Bill of Lading marítimo.', 130, false),
  ('e1000000-0000-0000-0000-000000000014', 'Acta de recepción en patio',              'Cierra la cadena de custodia: quién recibió el vehículo y en qué estado.', 140, false),
  ('e1000000-0000-0000-0000-000000000015', 'Checklist de alistamiento',               'Control previo a la entrega: registro de que se hizo el alistamiento final.', 150, true)
ON CONFLICT (id) DO NOTHING;


-- -----------------------------------------------------------------------------
-- 2. expense_categories
-- -----------------------------------------------------------------------------
INSERT INTO public.expense_categories (id, name, description, sort_order) VALUES
  ('e2000000-0000-0000-0000-000000000001', 'Grúa / traslado a patio USA',    'Retiro del vehículo de la subasta y traslado al patio o warehouse.', 10),
  ('e2000000-0000-0000-0000-000000000002', 'Almacenaje / warehouse USA',     'Días de estadía en el patio de origen antes de embarcar.', 20),
  ('e2000000-0000-0000-0000-000000000003', 'Flete marítimo',                 'Costo del tramo marítimo.', 30),
  ('e2000000-0000-0000-0000-000000000004', 'Comisión naviera / forwarder',   'Comisiones y handling de la naviera o agente de carga.', 40),
  ('e2000000-0000-0000-0000-000000000005', 'Seguro de transporte',           'Prima de la póliza que cubre el traslado.', 50),
  ('e2000000-0000-0000-0000-000000000006', 'Gastos portuarios (Chile)',      'Descarga, almacenaje y movimientos en el puerto de arribo.', 60),
  ('e2000000-0000-0000-0000-000000000007', 'Chapería — mano de obra',        'Costo INTERNO: horas de la chapería propia. Se carga con kind = internal.', 70),
  ('e2000000-0000-0000-0000-000000000008', 'Chapería — repuestos',           'Costo INTERNO: repuestos propios aplicados en la reparación. Se carga con kind = internal.', 80),
  ('e2000000-0000-0000-0000-000000000009', 'Transporte terrestre Chile–Bolivia', 'Tramo terrestre desde la chapería hasta la frontera/aduana.', 90),
  ('e2000000-0000-0000-0000-000000000010', 'Despachante de aduana',          'Honorarios del despachante.', 100),
  ('e2000000-0000-0000-0000-000000000011', 'Tributos aduaneros',             'GA, IVA, ICE y demás tributos de nacionalización.', 110),
  ('e2000000-0000-0000-0000-000000000012', 'Almacenaje en aduana',           'Días de permanencia en recinto aduanero.', 120),
  ('e2000000-0000-0000-0000-000000000013', 'RUAT y trámites de placa',       'Empadronamiento, placa y trámites municipales.', 130),
  ('e2000000-0000-0000-0000-000000000014', 'Otros',                          'Cajón de sastre. Si una categoría se repite acá, conviene crearla.', 999)
ON CONFLICT (id) DO NOTHING;

-- «Se usa como» (H13, 20261005160000): la categoría de tributos y el tipo del comprobante. La
-- migración marca estas mismas filas en producción; en un `db reset` corre antes que este seed y
-- no las encuentra, así que el seed las marca él. Sólo si nadie tiene ya la marca (único).
UPDATE public.expense_categories SET purpose_key = 'customs_taxes'
 WHERE id = 'e2000000-0000-0000-0000-000000000011'
   AND NOT EXISTS (SELECT 1 FROM public.expense_categories WHERE purpose_key = 'customs_taxes');
UPDATE public.document_types SET purpose_key = 'customs_tax_receipt'
 WHERE id = 'e1000000-0000-0000-0000-000000000010'
   AND NOT EXISTS (SELECT 1 FROM public.document_types WHERE purpose_key = 'customs_tax_receipt');


-- -----------------------------------------------------------------------------
-- 3 y 4. Estados logísticos, transiciones, requisitos y jubilación
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_creator uuid;
BEGIN
  SELECT id INTO v_creator FROM public.profiles WHERE role = 'owner' ORDER BY created_at LIMIT 1;

  IF v_creator IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.vehicle_states WHERE id = 'b0000000-0000-0000-0000-000000000003')
     OR NOT EXISTS (SELECT 1 FROM public.vehicle_states WHERE id = 'b0000000-0000-0000-0000-000000000009')
  THEN
    RAISE NOTICE 'Seed de logística omitido: falta el catálogo base de estados o un perfil owner. Lo cubre supabase/seed/02_catalogos.sql en local.';
    RETURN;
  END IF;

  -- 3.a Estados nuevos. allowed_roles vacío: ningún advisor transiciona
  -- logística; owner y admin siempre pueden por la regla ya existente en
  -- change_vehicle_state().
  INSERT INTO public.vehicle_states (
    id, name, description, color, icon, is_initial, is_final, allowed_roles, sort_order, created_by
  ) VALUES
    ('b0000000-0000-0000-0000-000000000016', 'Grúa a patio USA',                        'El vehículo fue adjudicado y se coordina el retiro de la subasta hacia el patio/warehouse.', '#f97316', 'truck-loading', false, false, ARRAY[]::public.user_role[], 32, v_creator),
    ('b0000000-0000-0000-0000-000000000017', 'En patio/warehouse USA',                  'El vehículo está en el patio de consolidación esperando embarque. Requiere título de propiedad.', '#fb923c', 'building-warehouse', false, false, ARRAY[]::public.user_role[], 34, v_creator),
    ('b0000000-0000-0000-0000-000000000018', 'Embarcado (naviera)',                     'El vehículo fue cargado y la naviera emitió el Bill of Lading.', '#0ea5e9', 'ship', false, false, ARRAY[]::public.user_role[], 36, v_creator),
    ('b0000000-0000-0000-0000-000000000019', 'Arribado a puerto Chile',                 'El buque descargó en el puerto de destino (Iquique/ZOFRI, Arica o Antofagasta).', '#38bdf8', 'anchor', false, false, ARRAY[]::public.user_role[], 38, v_creator),
    ('b0000000-0000-0000-0000-000000000020', 'En chapería (Chile)',                     'El vehículo está en la chapería propia en Chile. La reparación ocurre ANTES de cruzar a Bolivia.', '#0891b2', 'tool', false, false, ARRAY[]::public.user_role[], 42, v_creator),
    ('b0000000-0000-0000-0000-000000000021', 'Chapería finalizada / control de calidad','Reparación terminada, pendiente de control de calidad con evidencia fotográfica post-reparación.', '#14b8a6', 'checkup-list', false, false, ARRAY[]::public.user_role[], 44, v_creator),
    ('b0000000-0000-0000-0000-000000000022', 'En tránsito terrestre a Bolivia',         'El vehículo viaja por tierra desde la chapería hacia la frontera boliviana.', '#f59e0b', 'truck', false, false, ARRAY[]::public.user_role[], 46, v_creator),
    ('b0000000-0000-0000-0000-000000000023', 'En nacionalización (aduana Bolivia)',     'Trámite aduanero boliviano en curso: MIC/DTA y DUI.', '#eab308', 'building-bank', false, false, ARRAY[]::public.user_role[], 52, v_creator),
    ('b0000000-0000-0000-0000-000000000024', 'RUAT en trámite',                         'Empadronamiento y placa en trámite. Al cerrarse, el vehículo pasa a patio.', '#6366f1', 'license', false, false, ARRAY[]::public.user_role[], 54, v_creator)
  ON CONFLICT (id) DO NOTHING;

  -- 3.b Cadena lineal 003 -> 016 -> ... -> 024 -> 009.
  -- No se toca ninguna transición existente ni las 6 finales de venta.
  INSERT INTO public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by) VALUES
    ('b0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000016', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000016', 'b0000000-0000-0000-0000-000000000017', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000017', 'b0000000-0000-0000-0000-000000000018', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000018', 'b0000000-0000-0000-0000-000000000019', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000019', 'b0000000-0000-0000-0000-000000000020', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000020', 'b0000000-0000-0000-0000-000000000021', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000021', 'b0000000-0000-0000-0000-000000000022', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000022', 'b0000000-0000-0000-0000-000000000023', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000023', 'b0000000-0000-0000-0000-000000000024', ARRAY['owner','admin']::public.user_role[], v_creator),
    ('b0000000-0000-0000-0000-000000000024', 'b0000000-0000-0000-0000-000000000009', ARRAY['owner','admin']::public.user_role[], v_creator)
  ON CONFLICT (from_state_id, to_state_id) DO NOTHING;

  -- 3.c Requisitos documentales bloqueantes.
  INSERT INTO public.vehicle_state_requirements (state_id, document_type_id, is_blocking, notes, created_by) VALUES
    ('b0000000-0000-0000-0000-000000000017', 'e1000000-0000-0000-0000-000000000001', true, 'Sin título no se puede consolidar ni embarcar.', v_creator),
    ('b0000000-0000-0000-0000-000000000018', 'e1000000-0000-0000-0000-000000000002', true, 'El BL es la prueba de embarque.', v_creator),
    ('b0000000-0000-0000-0000-000000000020', 'e1000000-0000-0000-0000-000000000003', true, 'Estado del vehículo al ingresar a la chapería.', v_creator),
    ('b0000000-0000-0000-0000-000000000021', 'e1000000-0000-0000-0000-000000000004', true, 'Evidencia del trabajo terminado, base del control de calidad.', v_creator),
    ('b0000000-0000-0000-0000-000000000023', 'e1000000-0000-0000-0000-000000000005', true, 'MIC/DTA para el tránsito aduanero.', v_creator),
    ('b0000000-0000-0000-0000-000000000023', 'e1000000-0000-0000-0000-000000000006', true, 'DUI para la nacionalización.', v_creator)
  ON CONFLICT (state_id, document_type_id) DO NOTHING;

  -- 3.d Requisitos documentales esperados, NO bloqueantes (F3 del rediseño).
  -- Espejo de la migración
  -- 20260822130000_logistics_expected_requirements.sql — mismas 4 filas.
  -- No modifica ni reordena las 6 filas de 3.c.
  INSERT INTO public.vehicle_state_requirements (state_id, document_type_id, is_blocking, notes, created_by) VALUES
    ('b0000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-000000000008', false, 'Factura de compra (subasta): sustento del costo de adquisición, esperada desde que se gana la subasta.', v_creator),
    ('b0000000-0000-0000-0000-000000000018', 'e1000000-0000-0000-0000-000000000009', false, 'Póliza de seguro de transporte: cubre el tramo marítimo, esperada desde que se embarca.', v_creator),
    ('b0000000-0000-0000-0000-000000000023', 'e1000000-0000-0000-0000-000000000010', false, 'Comprobante de pago de tributos aduaneros: respalda el gasto de nacionalización.', v_creator),
    ('b0000000-0000-0000-0000-000000000024', 'e1000000-0000-0000-0000-000000000007', false, 'RUAT: empadronamiento y placa, en trámite en esta fase.', v_creator)
  ON CONFLICT (state_id, document_type_id) DO NOTHING;

  -- 4. Jubilar los 3 estados que el ciclo granular reemplaza. No se borran:
  -- vehicle_state_history los referencia y auction_auto_state_id es RESTRICT.
  -- Siguen siendo legibles y válidos como estado ACTUAL de vehículos históricos;
  -- solo dejan de poder elegirse como DESTINO.
  UPDATE public.vehicle_states
     SET is_active = false, updated_by = v_creator
   WHERE id IN (
     'b0000000-0000-0000-0000-000000000005',  -- En tránsito
     'b0000000-0000-0000-0000-000000000006',  -- En aduana
     'b0000000-0000-0000-0000-000000000007'   -- Liberado de aduana
   )
     AND is_active;

  -- 5. El estado ...008 NO se jubila: es el alistamiento en Bolivia (taller y
  -- detailing previos a la entrega), que la cadena granular no reemplaza — la
  -- chapería de Chile (...020/...021) es reparación estructural antes de cruzar
  -- la frontera, otra cosa. Se renombra porque el nombre viejo se confundía con
  -- ella. Espejo de la migración 20260731100001.
  UPDATE public.vehicle_states
     SET is_active   = true,
         name        = 'Alistamiento / preparación final',
         description = 'El vehículo ya está en Bolivia y pasa por taller/detailing antes de entregarse: ajustes, limpieza o algo detectado al llegar. NO es la chapería de Chile (esa es reparación estructural previa al cruce de frontera, estados "En chapería (Chile)" y "Chapería finalizada / control de calidad").',
         sort_order  = 85,
         color       = '#8b5cf6',
         updated_by  = v_creator
   WHERE id = 'b0000000-0000-0000-0000-000000000008';

  -- 3.e Requisitos documentales esperados, NO bloqueantes, de las 5 fases que
  -- quedaban sin ningún requisito (G3 del rediseño, 2026-09-07). Espejo de
  -- la migración 20260907160000_uncovered_phase_document_requirements.sql —
  -- mismas 5 filas. Resuelve state_id y document_type_id por nombre, no con
  -- uuids pegados a mano: tiene que ir DESPUÉS del bloque 5 de arriba, que es
  -- quien recién le pone a ...008 el nombre "Alistamiento / preparación
  -- final" — antes de ese UPDATE el JOIN no lo encuentra y la fila de esa
  -- fase queda sin insertar.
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

  -- 3.f «Un archivo» es max_files = 1, no NULL (NULL = sin tope). Espejo de la
  -- migración 20261007100000_requirement_single_file_max.sql: esa corre ANTES
  -- que los seeds y sólo ve la tabla vacía, así que los requisitos que insertan
  -- los bloques 3.c, 3.d y 3.e de arriba (min_files = 1, sin tope) se
  -- normalizan acá, como están en producción.
  UPDATE public.vehicle_state_requirements
     SET max_files = 1
   WHERE kind = 'document' AND min_files = 1 AND max_files IS NULL;

  -- 6. Marca las fases logísticas del tablero de operaciones. Espejo de la
  -- migración 20260801120002, y OBLIGATORIO acá: `01_base.sql` hace
  -- TRUNCATE de vehicle_states y las reinserta sin esta columna (queda en su
  -- default, false), así que el backfill de la migración —que corre ANTES que
  -- los seeds— se pierde en cada `supabase db reset`. Sin este bloque el
  -- tablero arranca sin ninguna columna.
  --
  -- El criterio es el mismo de la migración: el rango 30-85 reproduce lo que
  -- mostraba la heurística vieja, y los tres estados jubilados se marcan
  -- aparte porque son logística conceptualmente aunque is_active los excluya
  -- del tablero (ver ORTOGONALIDAD en la cabecera de 20260801120002).
  UPDATE public.vehicle_states
     SET is_logistics_phase = true
   WHERE sort_order BETWEEN 30 AND 85
     AND is_active
     AND NOT is_final
     AND NOT is_logistics_phase;

  UPDATE public.vehicle_states
     SET is_logistics_phase = true
   WHERE id IN (
     'b0000000-0000-0000-0000-000000000005',  -- En tránsito (jubilado)
     'b0000000-0000-0000-0000-000000000006',  -- En aduana (jubilado)
     'b0000000-0000-0000-0000-000000000007'   -- Liberado de aduana (jubilado)
   )
     AND NOT is_logistics_phase;
END $$;

-- =============================================================================
-- 7. CONFIGURACIÓN DE PORTAL DE vehicle_states
-- -----------------------------------------------------------------------------
-- Espejo de las migraciones 20260912130000_vehicle_states_portal_config.sql y
-- 20260912140000_vehicle_states_portal_config_fix.sql. OBLIGATORIO acá, mismo
-- caso que el bloque 6 de arriba (is_logistics_phase): 01_base.sql hace
-- TRUNCATE de vehicle_states y las reinserta sin is_client_visible/
-- client_label/client_description (quedan en su default: false/NULL/NULL), y
-- esas dos migraciones —que corren ANTES que los seeds— se pierden en cada
-- `supabase db reset`. Sin este bloque el portal del cliente arranca sin
-- ninguna fase visible.
--
-- Resuelve por vehicle_states.name (nunca por uuid), igual que las
-- migraciones. Tiene que ir DESPUÉS del bloque 5 de arriba (el que renombra
-- ...008 a "Alistamiento / preparación final"): antes de ese UPDATE el JOIN
-- por nombre no encuentra esa fila y queda sin configurar — justo la fase
-- actual de la F-150 de prueba. MANTENER SINCRONIZADO con esas dos
-- migraciones.
-- =============================================================================
UPDATE public.vehicle_states AS vs
SET
  is_client_visible = cfg.is_client_visible,
  client_label = cfg.client_label,
  client_description = cfg.client_description,
  updated_at = now()
FROM (
  VALUES
    ('Subasta ganada', true, 'Vehículo confirmado', 'Tu vehículo quedó asegurado a tu nombre y empieza el proceso de importación.'),
    ('En patio/warehouse USA', true, 'Preparando el envío', 'Se completa la documentación y se coordina el embarque.'),
    ('Embarcado (naviera)', true, 'En viaje', 'Tu vehículo salió de origen y está en tránsito marítimo.'),
    ('Arribado a puerto Chile', true, 'Llegó a puerto', 'Desembarcó y empieza el tramo terrestre.'),
    ('Chapería finalizada / control de calidad', true, 'Control de calidad', 'Tu vehículo pasó la revisión final de condiciones.'),
    ('En tránsito terrestre a Bolivia', true, 'En camino a Bolivia', 'Viaja por tierra hacia la frontera.'),
    ('En nacionalización (aduana Bolivia)', true, 'En nacionalización', 'Trámites aduaneros de importación en curso.'),
    ('RUAT en trámite', true, 'Placa en trámite', 'Empadronamiento y placa en el municipio.'),
    ('En patio', true, 'Listo en patio', 'Tu vehículo está en nuestro patio, listo para la entrega.'),
    ('En proceso de entrega', true, 'Coordinando la entrega', 'Estamos cerrando la transferencia y el día de entrega.'),
    ('Entregado', true, 'Entregado', 'Tu vehículo fue entregado.'),
    ('En subasta', false, null, null),
    ('Pendiente de resultado', false, null, null),
    ('Grúa a patio USA', false, null, null),
    ('Alistamiento / preparación final', false, null, null),
    ('Subasta perdida', false, null, null),
    ('En tránsito', false, null, null),
    ('En aduana', false, null, null),
    ('Liberado de aduana', false, null, null),
    ('En chapería (Chile)', false, null, null),
    ('Reservado', false, null, null),
    ('Pago parcial', false, null, null),
    ('Pago completo', false, null, null),
    ('Cancelado', false, null, null)
) AS cfg(name, is_client_visible, client_label, client_description)
WHERE vs.name = cfg.name;

-- Corrección de 20260912140000_vehicle_states_portal_config_fix.sql:
-- "Alistamiento / preparación final" pasa a visible (había quedado en el
-- grupo de ocultas por error de clasificación) y "En patio" cambia de
-- etiqueta/descripción para no contradecirla («listo en patio» seguido de
-- «alistamiento final» no pueden ser verdad a la vez).
UPDATE public.vehicle_states AS vs
SET
  is_client_visible = cfg.is_client_visible,
  client_label = cfg.client_label,
  client_description = cfg.client_description,
  updated_at = now()
FROM (
  VALUES
    ('Alistamiento / preparación final', true, 'Alistamiento final', 'Limpieza, detalles y revisión final antes de entregártelo.'),
    ('En patio', true, 'Llegó a nuestro patio', 'Tu vehículo ya está en nuestro patio en Bolivia.')
) AS cfg(name, is_client_visible, client_label, client_description)
WHERE vs.name = cfg.name;


-- =============================================================================
-- 5. FACTORES DE DEPRECIACIÓN DEL COTIZADOR
-- -----------------------------------------------------------------------------
-- Espejo de la migración 20260824040745_quote_depreciation_factors_seed.sql.
-- Hace falta acá por lo mismo que document_types: la tabla tiene created_by con
-- FK a profiles, así que el TRUNCATE ... profiles CASCADE de 01_base.sql se
-- lleva las 27 filas que la migración sembró antes de los seeds. Sin ellas el
-- cotizador USA y el de China no encuentran el factor del año.
-- MANTENER SINCRONIZADO con esa migración.
-- =============================================================================
INSERT INTO public.quote_depreciation_factors (scope, year, factor, sort_order) VALUES
  ('usa',      2026, 1.0,   0), ('usa',      2025, 0.8,   1), ('usa',      2024, 0.64,  2),
  ('usa',      2023, 0.512, 3), ('usa',      2022, 0.41,  4), ('usa',      2021, 0.328, 5),
  ('usa',      2020, 0.328, 6), ('usa',      2019, 0.328, 7), ('usa',      2018, 0.326, 8),
  -- Motos: multiplicadores, no proporciones (ver el COMMENT de la columna).
  ('usa_moto', 2026, 5,     0), ('usa_moto', 2025, 10,    1), ('usa_moto', 2024, 20,    2),
  ('usa_moto', 2023, 25,    3), ('usa_moto', 2022, 30,    4), ('usa_moto', 2021, 30,    5),
  ('usa_moto', 2020, 30,    6), ('usa_moto', 2019, 30,    7), ('usa_moto', 2018, 30,    8),
  ('china',    2026, 1.0,   0), ('china',    2025, 0.8,   1), ('china',    2024, 0.64,  2),
  ('china',    2023, 0.512, 3), ('china',    2022, 0.41,  4), ('china',    2021, 0.328, 5),
  ('china',    2020, 0.328, 6), ('china',    2019, 0.328, 7), ('china',    2018, 0.326, 8)
ON CONFLICT (scope, year) DO NOTHING;


-- =============================================================================
-- 6. PUERTOS
-- -----------------------------------------------------------------------------
-- Origen (USA, subastas Copart/IAAI) y destino (Chile, por donde entra la carga
-- que después cruza por tierra a Bolivia). Coordenadas reales: el panel de
-- configuración los dibuja en un mapa.
-- =============================================================================
INSERT INTO public.ports (id, name, code, country, city, address, latitude, longitude, is_available, color, notes, created_by) VALUES
  ('a1000000-0000-0000-0000-000000000001', 'Puerto de Iquique',     'CLIQQ', 'Chile',         'Iquique',      'Terminal Portuario ITI, Iquique',        -20.208700, -70.152600, true,  '#0ea5e9', 'Destino principal. ZOFRI al lado, que es donde se consolida casi todo.', '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000002', 'Puerto de Arica',       'CLARI', 'Chile',         'Arica',        'Terminal Puerto Arica, Arica',           -18.475400, -70.323400, true,  '#38bdf8', 'Alternativa a Iquique cuando hay congestión. Más cerca de La Paz por tierra.', '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000003', 'Puerto de Antofagasta', 'CLANF', 'Chile',         'Antofagasta',  'Terminal ATI, Antofagasta',              -23.650100, -70.398800, true,  '#7dd3fc', 'Se usa poco: el tramo terrestre a Bolivia es más largo y caro.', '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000004', 'Port of Long Beach',    'USLGB', 'Estados Unidos','Long Beach',   '925 Harbor Plaza, Long Beach, CA',        33.754200, -118.216100, true, '#f97316', 'Salida de la costa oeste. Subastas de California y Nevada.', '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000005', 'Port of Savannah',      'USSAV', 'Estados Unidos','Savannah',     '2 Main St, Garden City, GA',              32.130600, -81.147800, true,  '#fb923c', 'Salida de la costa este. Subastas de Georgia, Florida y las Carolinas.', '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000006', 'Port of Houston',       'USHOU', 'Estados Unidos','Houston',      '111 East Loop N, Houston, TX',            29.746400, -95.267800, true,  '#fdba74', 'Salida del golfo. Subastas de Texas.', '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000007', 'Puerto de San Antonio', 'CLSAI', 'Chile',         'San Antonio',  'Av. Ramón Barros Luco, San Antonio',     -33.593400, -71.612300, false, '#94a3b8', 'Deshabilitado: no se opera por acá desde 2025. Queda para consultar el histórico.', '00000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- 7. CONTACTOS (empresas y personas de logística)
-- -----------------------------------------------------------------------------
-- vehicle_expenses.kind = 'external' EXIGE contact_company_id
-- (vehicle_expenses_kind_company_chk), así que sin estas empresas no se puede
-- cargar ni un gasto externo. shipments.carrier_company_id y
-- customs_declarations.broker_company_id también apuntan acá.
-- =============================================================================
INSERT INTO public.contact_categories (id, name, description, sort_order, created_by) VALUES
  ('a2000000-0000-0000-0000-000000000001', 'Naviera',            'Líneas navieras y agentes de carga marítima.', 10, '00000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000002', 'Despachante',        'Agencias despachantes de aduana.', 20, '00000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000003', 'Chapería / taller',  'Talleres de reparación y preparación.', 30, '00000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000004', 'Grúa / transporte',  'Grúas, plataformas y transporte terrestre.', 40, '00000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000005', 'Warehouse / patio',  'Patios de consolidación y almacenaje.', 50, '00000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000006', 'Subasta',            'Casas de subasta de origen.', 60, '00000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.contact_companies (id, name, relation, city, country, address, phone, email, notes, visibility, owner_id) VALUES
  ('a3000000-0000-0000-0000-000000000001', 'Mediterranean Shipping Company', 'company',      'Iquique',     'Chile',          'Av. Arturo Prat 1250, of. 802', '+56 57 241 5500', 'ops.iquique@mscbo.example',   'Naviera principal. Zarpes semanales desde Long Beach.',                        'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000002', 'Hapag-Lloyd Chile',              'company',      'Valparaíso',  'Chile',          'Blanco 1199, piso 5',           '+56 32 227 8800', 'chile@hapag.example',         'Alternativa cuando MSC no tiene espacio. Un poco más cara.',                   'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000003', 'Aduanera del Sur SRL',           'intermediary', 'Santa Cruz',  'Bolivia',        'Av. Cristóbal de Mendoza 245',  '+591 3 355 8890', 'tramites@aduanerasur.example','Despachante de cabecera. Maneja el 80% de las DUI.',                           'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000004', 'Despachos Andinos',              'intermediary', 'La Paz',      'Bolivia',        'Calle Loayza 233, of. 12',      '+591 2 231 4477', 'info@andinos.example',        'Se usa para lo que entra por Arica.',                                          'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000005', 'Chapería Iquique Norte',         'both',         'Iquique',     'Chile',          'Manzana 12, sitio 4, ZOFRI',    '+56 9 8877 2211', 'taller@chnorte.example',      'Chapería propia asociada. Es donde se repara antes de cruzar la frontera.',    'private', '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000006', 'Grúas Pacífico',                 'company',      'Long Beach',  'Estados Unidos', '1440 W Anaheim St',             '+1 562 555 0142', 'dispatch@gpacific.example',   'Retiro desde subastas de California al warehouse.',                            'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000007', 'Southeast Auto Transport',       'company',      'Savannah',    'Estados Unidos', '210 Bourne Ave',                '+1 912 555 0188', 'ops@seat.example',            'Grúa para las subastas de la costa este.',                                     'shared',  '00000000-0000-0000-0000-000000000002'),
  ('a3000000-0000-0000-0000-000000000008', 'ZOFRI Warehouse 214',            'company',      'Iquique',     'Chile',          'Recinto ZOFRI, galpón 214',     '+56 57 240 1122', 'bodega214@zofri.example',     'Patio de consolidación. Cobra por día de estadía.',                            'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000009', 'Copart Inc.',                    'company',      'Dallas',      'Estados Unidos', '14185 Dallas Pkwy, Suite 300',  '+1 972 555 0100', 'support@copart.example',      'Casa de subasta. La mayoría del inventario sale de acá.',                      'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000010', 'IAAI',                           'company',      'Westchester','Estados Unidos',  '2 Westbrook Corporate Ctr',     '+1 708 555 0155', 'support@iaai.example',        'Segunda casa de subasta.',                                                     'shared',  '00000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000011', 'Transportes Altiplano',          'both',         'Oruro',       'Bolivia',        'Av. 6 de Octubre 1890',         '+591 2 527 3344', 'cargas@altiplano.example',    'Tramo terrestre Iquique–Santa Cruz. Trabaja con plataforma para 3 unidades.',  'shared',  '00000000-0000-0000-0000-000000000002'),
  ('a3000000-0000-0000-0000-000000000012', 'Detailing Premium SCZ',          'company',      'Santa Cruz',  'Bolivia',        'Av. Roca y Coronado 780',       '+591 3 344 9911', 'hola@detailingscz.example',   'Alistamiento final antes de entregar: limpieza, pulido, detalles.',            'private', '00000000-0000-0000-0000-000000000003')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.contact_company_categories (company_id, category_id) VALUES
  ('a3000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000002'),
  ('a3000000-0000-0000-0000-000000000004', 'a2000000-0000-0000-0000-000000000002'),
  ('a3000000-0000-0000-0000-000000000005', 'a2000000-0000-0000-0000-000000000003'),
  ('a3000000-0000-0000-0000-000000000006', 'a2000000-0000-0000-0000-000000000004'),
  ('a3000000-0000-0000-0000-000000000007', 'a2000000-0000-0000-0000-000000000004'),
  ('a3000000-0000-0000-0000-000000000008', 'a2000000-0000-0000-0000-000000000005'),
  ('a3000000-0000-0000-0000-000000000009', 'a2000000-0000-0000-0000-000000000006'),
  ('a3000000-0000-0000-0000-000000000010', 'a2000000-0000-0000-0000-000000000006'),
  ('a3000000-0000-0000-0000-000000000011', 'a2000000-0000-0000-0000-000000000004'),
  ('a3000000-0000-0000-0000-000000000012', 'a2000000-0000-0000-0000-000000000003')
ON CONFLICT (company_id, category_id) DO NOTHING;

INSERT INTO public.contact_people (id, company_id, full_name, position, relation, phone, email, notes, sort_order) VALUES
  ('a4000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', 'Rodrigo Alcayaga', 'Ejecutivo de cuenta',      'company', '+56 9 7766 1100', 'r.alcayaga@mscbo.example',    'Confirma espacio de bodega. Responde rápido por WhatsApp.', 10),
  ('a4000000-0000-0000-0000-000000000002', 'a3000000-0000-0000-0000-000000000001', 'Camila Fuentes',   'Documentación',            'company', '+56 9 7766 1101', 'c.fuentes@mscbo.example',     'Emite el Bill of Lading.', 20),
  ('a4000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000003', 'Javier Montaño',   'Despachante titular',      'both',    '+591 7 1234 5566', 'j.montano@aduanerasur.example', 'Firma las DUI. Avisa el canal de aforo apenas sale.', 10),
  ('a4000000-0000-0000-0000-000000000004', 'a3000000-0000-0000-0000-000000000003', 'Nadia Roca',       'Asistente de trámites',    'company', '+591 7 1234 5567', 'n.roca@aduanerasur.example',  'Seguimiento del día a día del trámite.', 20),
  ('a4000000-0000-0000-0000-000000000005', 'a3000000-0000-0000-0000-000000000005', 'Luis Paredes',     'Jefe de taller',           'both',    '+56 9 5544 8877', 'l.paredes@chnorte.example',   'Manda las fotos de pre y post reparación.', 10),
  ('a4000000-0000-0000-0000-000000000006', 'a3000000-0000-0000-0000-000000000006', 'Mike Donnelly',    'Dispatcher',               'company', '+1 562 555 0143', 'mike@gpacific.example',       'Coordina el retiro. Solo habla inglés.', 10),
  ('a4000000-0000-0000-0000-000000000007', 'a3000000-0000-0000-0000-000000000008', 'Paola Vega',       'Encargada de bodega',      'company', '+56 9 3322 7788', 'p.vega@zofri.example',        'Confirma ingreso al galpón y días de estadía.', 10),
  ('a4000000-0000-0000-0000-000000000008', 'a3000000-0000-0000-0000-000000000011', 'Freddy Mamani',    'Dueño',                    'both',    '+591 7 3344 2211', 'f.mamani@altiplano.example', 'Se le paga en bolivianos, siempre al contado.', 10),
  ('a4000000-0000-0000-0000-000000000009', 'a3000000-0000-0000-0000-000000000012', 'Gabriela Áñez',    'Encargada',                'company', '+591 7 5566 3344', 'g.anez@detailingscz.example', 'Alistamiento final. Entrega en 48 h.', 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.contact_person_categories (person_id, category_id) VALUES
  ('a4000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001'),
  ('a4000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001'),
  ('a4000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000002'),
  ('a4000000-0000-0000-0000-000000000004', 'a2000000-0000-0000-0000-000000000002'),
  ('a4000000-0000-0000-0000-000000000005', 'a2000000-0000-0000-0000-000000000003'),
  ('a4000000-0000-0000-0000-000000000006', 'a2000000-0000-0000-0000-000000000004'),
  ('a4000000-0000-0000-0000-000000000007', 'a2000000-0000-0000-0000-000000000005'),
  ('a4000000-0000-0000-0000-000000000008', 'a2000000-0000-0000-0000-000000000004'),
  ('a4000000-0000-0000-0000-000000000009', 'a2000000-0000-0000-0000-000000000003')
ON CONFLICT (person_id, category_id) DO NOTHING;


-- =============================================================================
-- 8. TABLAS DE REFERENCIA DE IMPUESTOS
-- -----------------------------------------------------------------------------
-- Las lee el modal de referencia del cotizador (fetchTaxReference). Los valores
-- reproducen el arancel boliviano de importación de vehículos: GA e IVA fijos
-- por tipo, e ICE por antigüedad y cilindrada.
-- =============================================================================
-- body_styles/fuel_types: mapeo a resolveTaxVehicleType
-- (configuracion/lib/tax-transport-resolver.ts). El combustible manda sobre
-- la carrocería, así que híbrido/eléctrico solo llevan fuel_types. UTV/ATV
-- solo están cubiertos por la fila derogada (inactiva) a propósito: hoy no
-- hay bracket fiscal vigente para esa categoría — caso de test "fila
-- desactivada que sería el único match".
INSERT INTO public.tax_vehicle_types (id, label, ga, iva, ice, sort_order, is_active, created_by, body_styles, fuel_types) VALUES
  ('a5100000-0000-0000-0000-000000000001', 'Automóvil / station wagon',        0.100000, 0.149400, 0.150000, 10, true,  '00000000-0000-0000-0000-000000000001', ARRAY['auto','vagoneta']::public.catalog_body_style[],                            ARRAY[]::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000002', 'Camioneta / SUV',                  0.100000, 0.149400, 0.150000, 20, true,  '00000000-0000-0000-0000-000000000001', ARRAY['crossover','camioneta','vagoneta_grande']::public.catalog_body_style[],    ARRAY[]::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000003', 'Pickup de trabajo',                0.050000, 0.149400, 0.000000, 30, true,  '00000000-0000-0000-0000-000000000001', ARRAY['camioneta_grande']::public.catalog_body_style[],                           ARRAY[]::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000004', 'Vehículo híbrido',                 0.050000, 0.149400, 0.000000, 40, true,  '00000000-0000-0000-0000-000000000001', ARRAY[]::public.catalog_body_style[],                                              ARRAY['hybrid','plugin_hybrid']::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000005', 'Vehículo eléctrico',               0.000000, 0.149400, 0.000000, 50, true,  '00000000-0000-0000-0000-000000000001', ARRAY[]::public.catalog_body_style[],                                              ARRAY['electric']::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000006', 'Motocicleta',                      0.100000, 0.149400, 0.180000, 60, true,  '00000000-0000-0000-0000-000000000001', ARRAY['motocicleta']::public.catalog_body_style[],                                ARRAY[]::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000007', 'Camión / transporte de carga',     0.050000, 0.149400, NULL,     70, true,  '00000000-0000-0000-0000-000000000001', ARRAY['camion','tracto_camion']::public.catalog_body_style[],                     ARRAY[]::public.catalog_fuel_type[]),
  ('a5100000-0000-0000-0000-000000000008', 'Bus / minibús',                    0.050000, 0.149400, NULL,     80, true,  '00000000-0000-0000-0000-000000000001', ARRAY[]::public.catalog_body_style[],                                              ARRAY[]::public.catalog_fuel_type[]),
  -- Caso borde: fila desactivada. Solo la ven admin/owner (includeInactive).
  -- utv/atv solo aparecen acá: sin cobertura fiscal activa a propósito.
  ('a5100000-0000-0000-0000-000000000009', 'Cuadratrack / UTV (derogado 2025)',0.100000, 0.149400, 0.180000, 90, false, '00000000-0000-0000-0000-000000000001', ARRAY['utv','atv']::public.catalog_body_style[],                                  ARRAY[]::public.catalog_fuel_type[])
ON CONFLICT (id) DO NOTHING;

-- year_offset = años de antigüedad respecto del año en curso (0 = del año).
INSERT INTO public.tax_ice_brackets (id, year_offset, displacement, ice, sort_order, is_active, created_by) VALUES
  ('a5200000-0000-0000-0000-000000000001', 0, 'Hasta 1500 cc',        0.180000,  10, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000002', 0, '1501 a 2000 cc',       0.180000,  20, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000003', 0, '2001 a 3000 cc',       0.240000,  30, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000004', 0, 'Más de 3000 cc',       0.320000,  40, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000005', 2, 'Hasta 1500 cc',        0.150000,  50, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000006', 2, '1501 a 2000 cc',       0.150000,  60, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000007', 2, '2001 a 3000 cc',       0.200000,  70, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000008', 2, 'Más de 3000 cc',       0.280000,  80, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000009', 4, 'Hasta 1500 cc',        0.120000,  90, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000010', 4, '1501 a 2000 cc',       0.120000, 100, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000011', 4, '2001 a 3000 cc',       0.180000, 110, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000012', 4, 'Más de 3000 cc',       0.250000, 120, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000013', 6, 'Cualquier cilindrada', 0.100000, 130, true, '00000000-0000-0000-0000-000000000001'),
  ('a5200000-0000-0000-0000-000000000014', 8, 'Cualquier cilindrada', 0.080000, 140, true, '00000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- 9. RUTAS Y TARIFAS DE TRANSPORTE
-- -----------------------------------------------------------------------------
-- `key` NO es libre: fetchTransportRoute() la consulta por los literales del
-- tipo TransportRouteKey ('china' | 'usa_chile' | 'usa_bolivia' | 'dealer').
-- Cambiarlos deja al cotizador sin tarifas y sin error visible.
-- office_price = lo que paga la empresa · client_price = lo que se cobra.
-- La ruta `dealer` no usa ninguno de los dos: cada destino (category) trae su
-- precio para 20 pies (price_20) y para 40 pies (price_40).
-- =============================================================================
INSERT INTO public.transport_routes (id, key, name, origins, note, sort_order, is_active, created_by) VALUES
  ('a6000000-0000-0000-0000-000000000001', 'usa_chile',   'USA → Chile (marítimo)',        ARRAY['California','Nevada','Arizona','Texas','Georgia','Florida'], 'Flete marítimo hasta Iquique. No incluye el tramo terrestre a Bolivia.', 10, true, '00000000-0000-0000-0000-000000000001'),
  ('a6000000-0000-0000-0000-000000000002', 'usa_bolivia', 'USA → Bolivia (puerta a puerta)', ARRAY['California','Nevada','Texas','Georgia','Florida'],          'Marítimo + terrestre hasta Santa Cruz, con nacionalización aparte.', 20, true, '00000000-0000-0000-0000-000000000001'),
  ('a6000000-0000-0000-0000-000000000003', 'china',       'China → Bolivia',                 ARRAY['Shanghái','Guangzhou','Qingdao'],                            'Consolidado en contenedor 40 HQ. El precio se reparte por unidad.', 30, true, '00000000-0000-0000-0000-000000000001'),
  ('a6000000-0000-0000-0000-000000000004', 'dealer',      'Transporte dealer USA',           ARRAY['Miami','Houston','Los Ángeles'],                             'Contenedor completo hasta Santa Cruz. El precio es por contenedor.', 40, true, '00000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

-- body_styles: mapeo a resolveTransportRate (configuracion/lib/tax-transport-resolver.ts).
-- camion/tracto_camion solo están cubiertos por la fila inactiva "Furgón" de
-- la ruta china, y utv/atv solo existen en la ruta china (no en
-- usa_chile/usa_bolivia) — cubre el caso "ruta que no cubre esa carrocería"
-- con datos reales de seed.
INSERT INTO public.transport_rates (route_id, category, office_price, client_price, sort_order, is_active, body_styles) VALUES
  ('a6000000-0000-0000-0000-000000000001', 'Sedán / hatchback',        850.00,  1050.00, 10, true,  ARRAY['auto','vagoneta']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000001', 'SUV / camioneta',          950.00,  1200.00, 20, true,  ARRAY['crossover','camioneta','vagoneta_grande']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000001', 'Pickup doble cabina',     1050.00,  1300.00, 30, true,  ARRAY['camioneta_grande']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000001', 'Motocicleta',              320.00,   450.00, 40, true,  ARRAY['motocicleta']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000001', 'Vehículo siniestrado',    1150.00,  1450.00, 50, true,  ARRAY[]::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000002', 'Sedán / hatchback',       1450.00,  1800.00, 10, true,  ARRAY['auto','vagoneta']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000002', 'SUV / camioneta',         1600.00,  1980.00, 20, true,  ARRAY['crossover','camioneta','vagoneta_grande']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000002', 'Pickup doble cabina',     1750.00,  2150.00, 30, true,  ARRAY['camioneta_grande']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000002', 'Motocicleta',              540.00,   720.00, 40, true,  ARRAY['motocicleta']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000003', 'Auto eléctrico compacto',  980.00,  1250.00, 10, true,  ARRAY['auto','vagoneta']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000003', 'SUV eléctrica',           1180.00,  1480.00, 20, true,  ARRAY['crossover','camioneta','vagoneta_grande']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000003', 'Motocicleta eléctrica',    260.00,   390.00, 30, true,  ARRAY['motocicleta']::public.catalog_body_style[]),
  ('a6000000-0000-0000-0000-000000000003', 'Triciclo de carga',        310.00,   470.00, 40, true,  ARRAY['utv','atv']::public.catalog_body_style[]),
  -- Caso borde: tarifa desactivada, para probar el filtro is_active. También
  -- es la única cobertura de camion/tracto_camion en toda la tabla.
  ('a6000000-0000-0000-0000-000000000003', 'Furgón (descontinuado)',  1400.00,  1750.00, 50, false, ARRAY['camion','tracto_camion']::public.catalog_body_style[])
ON CONFLICT (route_id, category) DO NOTHING;

-- Ruta dealer: destino → precio por contenedor. Houston no tiene precio de 40 pies
-- a propósito: es el caso «destino deshabilitado con su motivo» del modal.
INSERT INTO public.transport_rates (route_id, category, price_20, price_40, sort_order, is_active) VALUES
  ('a6000000-0000-0000-0000-000000000004', 'Miami → Santa Cruz',        9600.00, 5800.00, 10, true),
  ('a6000000-0000-0000-0000-000000000004', 'Houston → Santa Cruz',      9900.00,    NULL, 20, true),
  ('a6000000-0000-0000-0000-000000000004', 'Los Ángeles → Santa Cruz', 10400.00, 6300.00, 30, true)
ON CONFLICT (route_id, category) DO NOTHING;


-- =============================================================================
-- 10. CATEGORÍAS DEL CATÁLOGO CHINA
-- -----------------------------------------------------------------------------
-- Los vehículos de cada categoría se siembran en 03_inventario.sql.
-- =============================================================================
INSERT INTO public.catalog_categories (id, name, description, sort_order, is_active, created_by) VALUES
  ('a7000000-0000-0000-0000-000000000001', 'Autos eléctricos',      'Sedanes y hatchbacks 100% eléctricos.', 10, true, '00000000-0000-0000-0000-000000000001'),
  ('a7000000-0000-0000-0000-000000000002', 'SUV y camionetas',      'SUV eléctricas, híbridas y a combustión.', 20, true, '00000000-0000-0000-0000-000000000001'),
  ('a7000000-0000-0000-0000-000000000003', 'Motos y triciclos',     'Motocicletas eléctricas y triciclos de carga.', 30, true, '00000000-0000-0000-0000-000000000001'),
  ('a7000000-0000-0000-0000-000000000004', 'Maquinaria ligera',     'Montacargas, minicargadores y utilitarios de patio.', 40, true, '00000000-0000-0000-0000-000000000001'),
  ('a7000000-0000-0000-0000-000000000005', 'Descontinuados',        'Modelos que ya no se traen. Se mantiene para consultar el histórico.', 90, false, '00000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- 11. ETIQUETAS DE LEADS (por dueño) y ENLACES DE AYUDA
-- -----------------------------------------------------------------------------
-- lead_tags.owner_id: cada asesor tiene las suyas, no son globales.
-- help_links con owner_id NULL = enlaces globales de la empresa; con owner_id
-- = enlaces privados de esa persona.
-- =============================================================================
INSERT INTO public.lead_tags (id, owner_id, name, color) VALUES
  ('a8000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Urgente',           '#dc2626'),
  ('a8000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'Financiamiento',    '#2563eb'),
  ('a8000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', 'Recompra',          '#059669'),
  ('a8000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000004', 'Eléctricos',        '#10b981'),
  ('a8000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000004', 'Referido',          '#8b5cf6'),
  ('a8000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000005', 'Primer contacto',   '#f59e0b'),
  ('a8000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000005', 'Sin presupuesto',   '#6b7280'),
  ('a8000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000008', 'Flota corporativa', '#0891b2'),
  ('a8000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000008', 'Contado',           '#16a34a'),
  ('a8000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000001', 'VIP',               '#c026d3')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.help_links (id, owner_id, name, url, sort_order, created_by) VALUES
  ('a9000000-0000-0000-0000-000000000001', NULL, 'Copart — búsqueda de lotes',      'https://www.copart.com/lotSearchResults', 10, '00000000-0000-0000-0000-000000000001'),
  ('a9000000-0000-0000-0000-000000000002', NULL, 'IAAI — búsqueda',                 'https://www.iaai.com/Search',             20, '00000000-0000-0000-0000-000000000001'),
  ('a9000000-0000-0000-0000-000000000003', NULL, 'Aduana Bolivia — arancel',        'https://www.aduana.gob.bo',               30, '00000000-0000-0000-0000-000000000001'),
  ('a9000000-0000-0000-0000-000000000004', NULL, 'Tipo de cambio BCB',              'https://www.bcb.gob.bo',                  40, '00000000-0000-0000-0000-000000000001'),
  ('a9000000-0000-0000-0000-000000000005', NULL, 'Tracking MSC',                    'https://www.msc.com/track-a-shipment',    50, '00000000-0000-0000-0000-000000000001'),
  ('a9000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', 'Mi planilla de comisiones', 'https://docs.google.com/spreadsheets', 10, '00000000-0000-0000-0000-000000000003'),
  ('a9000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000004', 'Comparador de autos eléctricos', 'https://ev-database.org', 10, '00000000-0000-0000-0000-000000000004')
ON CONFLICT (id) DO NOTHING;

-- Caso borde: un usuario oculta dos de los enlaces globales.
INSERT INTO public.help_link_hidden (link_id, user_id) VALUES
  ('a9000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004'),
  ('a9000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000005')
ON CONFLICT (link_id, user_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. lead_origins
-- -----------------------------------------------------------------------------
-- Espejo del seed de las migraciones 20260828010000_lead_origins.sql (las 8
-- originales) y 20260901000000_web_publicacion.sql (agrega "web"). Hace falta
-- acá por lo mismo que quote_depreciation_factors: la tabla tiene created_by
-- con FK a profiles, así que el TRUNCATE ... profiles CASCADE de 01_base.sql
-- se lleva las filas que esas migraciones sembraron antes de los seeds. Sin
-- ellas 04_crm.sql no puede insertar ningún lead con origen (la FK
-- leads_origin_fkey lo impide). MANTENER SINCRONIZADO con esas migraciones.
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_origins (key, label, color, icon_name, sort_order) VALUES
  ('facebook',     'Facebook',     '#1877f2', 'FaFacebook',      0),
  ('instagram',    'Instagram',    '#e1306c', 'FaInstagram',     1),
  ('tiktok',       'TikTok',       '#25F4EE', 'FaTiktok',        2),
  ('x',            'X',            '#536471', 'FaXTwitter',      3),
  ('whatsapp',     'WhatsApp',     '#25d366', 'FaWhatsapp',      4),
  ('youtube',      'YouTube',      '#ff0000', 'FaYoutube',       5),
  ('referido',     'Referido',     '#7c3aed', 'FaUserGroup',     6),
  ('paracaidista', 'Paracaidista', '#0891b2', 'FaPersonFalling', 7),
  ('web',          'Sitio web',    '#12527E', 'FaGlobe',         8)
ON CONFLICT (key) DO NOTHING;

COMMIT;
