-- =============================================================================
-- 20261007100000 — «un archivo» pasa a ser max_files = 1; NULL queda como «sin tope»
-- -----------------------------------------------------------------------------
-- En el paso guiado de /logistica/vehiculo/[id] un requisito que admite varios archivos se veía y
-- se comportaba como uno solo. La causa de fondo era de datos: `max_files NULL` significaba a la vez
-- «sin tope» (la base lo trata así) y «un archivo» (la forma con la que nació todo requisito de
-- documento: min_files = 1, max_files NULL). La pantalla no podía distinguir los dos significados.
--
-- Esta migración los separa: lo que hoy es min_files = 1 y max_files NULL —la forma de «un archivo»—
-- pasa a max_files = 1, y NULL queda reservado para lo que SÍ no tiene tope. Alcanza a las tres
-- tablas de requisitos que tienen esas columnas: vehicle_state_requirements (USA),
-- part_state_requirements (repuestos) y china_unit_state_requirements (China). Sólo `kind =
-- 'document'`: los de dato (`field`) nacen y se fuerzan con min_files = 1 y max_files NULL por el
-- trigger de forma (shape_guard), y no tienen cantidad de archivos.
--
-- LO QUE LA BASE HACE CON max_files (leído antes de escribir esto): las tres RPC de cambio de fase
-- (change_vehicle_state — 20261003200000—, change_part_item_state — 20261004140000— y
-- change_china_unit_state — 20261004130000—) y `_doc_requirement_shortfall` (20261005100000, el
-- «fuera de regla») dejan un requisito sin cumplir cuando `n_matching < min_files OR (max_files IS
-- NOT NULL AND n_matching > max_files)`, con n_matching = documentos aprobados, vivos y de un
-- formato permitido (mime_type NULL o fuera de la lista no excluye; ver 20261001160000). Es decir:
-- pasar de NULL a 1 SÍ puede frenar a quien hoy avanza —a todo vehículo/repuesto/unidad con 2 o más
-- aprobados del tipo, que pasaría a fallar con «(hay 2, máx. 1)»—. Por eso hay que medirlo antes.
-- Con 0 o 1 aprobado, el requisito se evalúa exactamente igual que con NULL.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar. Cada consulta cuenta, por
-- requisito de la forma que esta migración toca, las unidades con 2 o más aprobados (con el mismo
-- filtro de formato que las RPC). La primera lista cuántos requisitos tocaría. Todas tienen que dar
-- 0 filas en la segunda parte de cada bloque; si alguna da filas, NO aplicar: esas unidades quedarían
-- frenadas.
--
--   -- USA
--   select count(*) as requisitos_que_toca from vehicle_state_requirements
--    where kind = 'document' and min_files = 1 and max_files is null;
--   with matching as (
--     select req.id as requisito, vd.vehicle_id, count(*) as aprobados
--       from vehicle_state_requirements req
--       join vehicle_documents vd on vd.document_type_id = req.document_type_id
--      where req.kind = 'document' and req.min_files = 1 and req.max_files is null
--        and vd.status = 'approved' and vd.deleted_at is null
--        and (req.allowed_mime_types is null or vd.mime_type is null
--             or vd.mime_type = any(req.allowed_mime_types))
--      group by req.id, vd.vehicle_id
--   )
--   select requisito, count(*) as vehiculos_con_2_o_mas from matching where aprobados > 1 group by requisito;
--
--   -- Repuestos
--   select count(*) as requisitos_que_toca from part_state_requirements
--    where kind = 'document' and min_files = 1 and max_files is null;
--   with matching as (
--     select req.id as requisito, pd.item_id, count(*) as aprobados
--       from part_state_requirements req
--       join part_item_documents pd on pd.document_type_id = req.document_type_id
--      where req.kind = 'document' and req.min_files = 1 and req.max_files is null
--        and pd.status = 'approved' and pd.deleted_at is null
--        and (req.allowed_mime_types is null or pd.mime_type is null
--             or pd.mime_type = any(req.allowed_mime_types))
--      group by req.id, pd.item_id
--   )
--   select requisito, count(*) as repuestos_con_2_o_mas from matching where aprobados > 1 group by requisito;
--
--   -- China
--   select count(*) as requisitos_que_toca from china_unit_state_requirements
--    where kind = 'document' and min_files = 1 and max_files is null;
--   with matching as (
--     select req.id as requisito, pd.unit_id, count(*) as aprobados
--       from china_unit_state_requirements req
--       join china_unit_documents pd on pd.document_type_id = req.document_type_id
--      where req.kind = 'document' and req.min_files = 1 and req.max_files is null
--        and pd.status = 'approved' and pd.deleted_at is null
--        and (req.allowed_mime_types is null or pd.mime_type is null
--             or pd.mime_type = any(req.allowed_mime_types))
--      group by req.id, pd.unit_id
--   )
--   select requisito, count(*) as unidades_con_2_o_mas from matching where aprobados > 1 group by requisito;
--
-- RESULTADO MEDIDO EN PRODUCCIÓN (2026-10-07): 0 unidades afectadas en las tres. USA: 2 requisitos
-- con esta forma (fase «Puerto de Chile»: «Fotos de vehículo después de entrar a puerto chile» y
-- «SAT»), ninguno con vehículos de 2 o más aprobados. Repuestos y China: 0 requisitos con esta forma.
--
-- No toca ninguna función ni política: es sólo dato, y no cambia lo que las RPC `add_*_requirement`
-- / `set_*_requirement_shape` aceptan (p_max_files DEFAULT NULL sigue significando «sin tope»; el
-- alta de la pantalla de configuración manda ahora 1 explícito). Los cambios de fase en curso no se
-- reevalúan: el requisito se mira sólo al ENTRAR a la fase.
-- =============================================================================

BEGIN;

UPDATE public.vehicle_state_requirements
   SET max_files = 1
 WHERE kind = 'document' AND min_files = 1 AND max_files IS NULL;

UPDATE public.part_state_requirements
   SET max_files = 1
 WHERE kind = 'document' AND min_files = 1 AND max_files IS NULL;

UPDATE public.china_unit_state_requirements
   SET max_files = 1
 WHERE kind = 'document' AND min_files = 1 AND max_files IS NULL;

COMMIT;
