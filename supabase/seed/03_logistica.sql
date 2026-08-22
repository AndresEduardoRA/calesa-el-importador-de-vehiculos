-- =============================================================================
-- SEED 3 — LOGÍSTICA (catálogos + estados logísticos)
-- App de Importación de Vehículos · Supabase
-- -----------------------------------------------------------------------------
-- ESPEJO de las migraciones supabase/migrations/20260731090007_logistics_seed.sql
-- y 20260731100001_logistics_reinstate_prep_state.sql (el bloque 5, que
-- reinstala el estado de alistamiento en Bolivia).
-- MANTENER LOS ARCHIVOS SINCRONIZADOS.
--
-- Por qué existe la duplicación: `supabase db reset` aplica primero las
-- migraciones y DESPUÉS los seeds. 01_base.sql arranca con
-- `TRUNCATE ... public.vehicle_states, public.profiles ... CASCADE`, y TRUNCATE
-- CASCADE arrastra a toda tabla que las referencie por FK sin mirar el
-- ON DELETE — es decir, borra document_types, expense_categories,
-- vehicle_state_requirements y los estados que la migración 090007 sembró.
-- Este archivo los repone. En producción no corre ningún seed: allá el trabajo
-- lo hace la migración.
--
-- Ejecutar DESPUÉS de 01_base.sql y ANTES de 02_test_data.sql (así lo ordena
-- supabase/config.toml, a pesar de la numeración): los datos de prueba apuntan
-- a estados granulares que se siembran acá, y vehicles.current_state_id tiene
-- FK a vehicle_states. Este archivo no depende de 02_test_data.sql.
-- =============================================================================

BEGIN;

-- 1. document_types
-- -----------------------------------------------------------------------------
-- Los 7 primeros salen de los requisitos que el diseño ya nombra. Los 3 últimos
-- se agregan porque el ciclo los necesita y no son bloqueantes de ninguna
-- transición (solo checklist y respaldo de costo):
--   · Factura de compra (subasta): sustento del costo de adquisición, la base
--     contra la que se mide el margen real.
--   · Póliza de seguro de transporte: cubre el tramo marítimo; sin ella un
--     siniestro es pérdida total y no hay a quién reclamar.
--   · Comprobante de pago de tributos aduaneros: respalda el gasto de
--     nacionalización cargado en vehicle_expenses.
INSERT INTO public.document_types (id, name, description, sort_order) VALUES
  ('e1000000-0000-0000-0000-000000000001', 'Título de propiedad',                    'Título del vehículo emitido en el país de origen. Sin él no se embarca.', 10),
  ('e1000000-0000-0000-0000-000000000002', 'Bill of Lading',                          'Conocimiento de embarque emitido por la naviera.', 20),
  ('e1000000-0000-0000-0000-000000000003', 'Evidencia fotográfica pre-reparación',    'Fotos del estado del vehículo al ingresar a la chapería.', 30),
  ('e1000000-0000-0000-0000-000000000004', 'Evidencia fotográfica post-reparación',   'Fotos del vehículo terminado, para control de calidad y respaldo ante el cliente.', 40),
  ('e1000000-0000-0000-0000-000000000005', 'MIC/DTA',                                 'Manifiesto Internacional de Carga / Declaración de Tránsito Aduanero.', 50),
  ('e1000000-0000-0000-0000-000000000006', 'DUI',                                     'Declaración Única de Importación (aduana boliviana).', 60),
  ('e1000000-0000-0000-0000-000000000007', 'RUAT',                                    'Registro Único para la Administración Tributaria Municipal: placa y empadronamiento.', 70),
  ('e1000000-0000-0000-0000-000000000008', 'Factura de compra (subasta)',             'Comprobante de compra en la subasta de origen. Sustento del costo de adquisición.', 80),
  ('e1000000-0000-0000-0000-000000000009', 'Póliza de seguro de transporte',          'Póliza que cubre el tramo marítimo y terrestre.', 90),
  ('e1000000-0000-0000-0000-000000000010', 'Comprobante de pago de tributos aduaneros','Respalda el gasto de nacionalización imputado al vehículo.', 100)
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
    RAISE NOTICE 'Seed de logística omitido: falta el catálogo base de estados o un perfil owner. Lo cubre supabase/seed/03_logistica.sql en local.';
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

  -- 3.d Requisitos documentales esperados, NO bloqueantes (F3 del rediseño,
  -- docs/logistica-redesign.md 2.4.4). Espejo de la migración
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

COMMIT;
