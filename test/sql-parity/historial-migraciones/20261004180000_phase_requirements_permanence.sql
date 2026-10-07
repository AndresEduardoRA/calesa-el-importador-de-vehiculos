-- =============================================================================
-- 20261004180000 — H2 de la auditoría de coherencia: el requisito es condición de permanencia
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md, H2 (sondas a5, ea5, ra5 y x2) y la decisión del dueño del
-- 2026-10-04 (docs/DECISIONES.md): lo que la fase ACTUAL pide de forma BLOQUEANTE no se puede
-- vaciar desde la propia entidad. Mientras un vehículo, una unidad o un repuesto está en una
-- fase, la base rechaza —con un mensaje que nombra la fase y el requisito—
--   · dejar vacío un dato que esa fase pide (kind = 'field', is_blocking), y
--   · dejar por debajo de lo pedido un documento que esa fase exige (kind = 'document',
--     is_blocking: menos archivos aprobados de los que pide min_files).
-- Cambiar el valor sigue permitido (de «Maersk» a «MSC» no vacía nada). Lo que «sólo avisa»
-- (is_blocking = false) no frena.
--
-- CÓMO: se compara «qué requisitos de la fase actual se cumplen» ANTES y DESPUÉS de la escritura y
-- se rechaza si alguno dejó de cumplirse. Por TRIGGERS (BEFORE y AFTER) sobre las tablas de las que
-- sale un dato, y sobre vehicle_documents; y, para los documentos de China y de Repuestos, DENTRO de
-- la RPC de borrado suave (delete_china_unit_document, delete_part_item_document), que es su ÚNICA
-- puerta: el cliente sólo escribe `notes` y `status` de esas tablas (sin GRANT de deleted_*, de
-- document_type_id ni de mime_type) y no hay política de DELETE. Un trigger sobre esas dos tablas
-- no cubriría nada que la RPC no cubra, y sus tests de estructura (china-documents y
-- part-item-documents) fijan la lista EXACTA de triggers de la tabla. «Se cumple» lo decide EL
-- MISMO evaluador que usa la RPC de cambio de fase, no una copia:
--   · datos:      _vehicle_field_is_set / _china_unit_field_is_set / _part_item_field_is_set
--                 (se llaman; no se reescriben);
--   · documentos: _vehicle_doc_requirement_counts / _china_unit_doc_requirement_counts /
--                 _part_item_doc_requirement_counts, que son el CTE `doc_reqs` de
--                 change_vehicle_state / change_china_unit_state / change_part_item_state
--                 LÍNEA POR LÍNEA (un test del repo compara los dos textos). Las tres RPC de
--                 cambio de fase NO se tocan: lo que decide el cuerpo vigente de cada una es
--                 lo que decidió siempre.
-- La única diferencia, a propósito, es el piso: el trigger sólo mira que el requisito siga
-- llegando a min_files (no vacíes, no bajes de lo pedido); el tope max_files lo hace cumplir
-- la RPC al ENTRAR, y subir un archivo de más no es «vaciar».
--
-- QUÉ SE RECHAZA Y QUÉ NO (decisión del dueño, 2026-10-04):
--   SE RECHAZA, en los tres flujos:
--     USA        vehicle_transport (UPDATE a NULL/vacío, DELETE de la fila), vehicles.vin y
--                vehicles.current_lead_id, y vehicle_documents (borrado suave, borrado físico,
--                cambio de tipo o de formato).
--     China      china_unit_transport (UPDATE), china_units.vin y delete_china_unit_document.
--                Incluye set_china_container_transport: si UNA unidad del contenedor queda sin
--                un dato que su fase pide, la RPC entera se rechaza nombrando la unidad (la
--                transacción se deshace: ninguna unidad queda escrita).
--     Repuestos  part_items (cualquier columna que lea el evaluador, incluido pasar «Viaja con
--                el vehículo» cuando el vehículo no tiene el dato: es el propio repuesto el que
--                lo vacía) y delete_part_item_document.
--   NO SE RECHAZA, porque queda «fuera de regla» (H3, el paso siguiente):
--     · un documento RECHAZADO en la revisión (el cambio de status no dispara el trigger);
--     · un requisito agregado o vuelto bloqueante con gente adentro (antes de la escritura ya
--       no se cumplía: sólo se mira lo que se cumplía y deja de cumplirse);
--     · el transporte HEREDADO que vacía otro flujo (el vehículo de un repuesto que viaja con
--       él): se escribe en vehicle_transport/china_unit_transport, y sólo se evalúa a la
--       entidad dueña de esa fila;
--     · los requisitos `project.*` de un repuesto (el vehículo llegó, el cliente pagó): no son
--       datos del repuesto sino hechos de otras tablas;
--     · un repuesto EN STOCK (surplus_at): está fuera del flujo, como lo trata la espera;
--     · las ESPERAS (kind = 'wait'): son de H10.
--
-- LO QUE NO PUEDE ROMPERSE:
--   · Los borrados en cascada (la purga de la papelera, el ON DELETE CASCADE del vehículo y de
--     la unidad hacia su transporte y sus documentos) y las acciones referenciales
--     (ON DELETE SET NULL de una naviera o un puerto): corren DENTRO de otro trigger
--     (pg_trigger_depth() > 1) y no son «vaciar desde la propia entidad». Además, una entidad
--     en la papelera o ya borrada no tiene fase que mantener (el snapshot da NULL).
--   · El borrado físico de documentos de China y de Repuestos (la limpieza de
--     e2e/fixtures/db.ts, que corre como postgres): no pasa por ningún trigger ni por la RPC, y la
--     API no puede hacerlo (no hay política de DELETE). Un test del repo falla si alguien agrega esa
--     política, o un GRANT UPDATE de deleted_at / document_type_id / mime_type, sin decidir. El de
--     vehicle_documents SÍ tiene trigger (UPDATE y DELETE): su política de DELETE existe y el
--     cliente puede cambiarle el tipo.
--   · La seed y los fixtures: sólo insertan; los triggers son de UPDATE/DELETE.
--   · Un registro que YA estaba fuera de regla se sigue editando: sólo se rechaza lo que
--     se cumplía y deja de cumplirse.
--
-- ⚠ ESTA MIGRACIÓN AGREGA TRIGGERS A TABLAS EN PRODUCCIÓN (vehicles, vehicle_transport,
-- vehicle_documents). No cambia ninguna columna ni política; sólo agrega funciones y triggers, y
-- de las funciones que ya existen toca el cuerpo de DOS —delete_china_unit_document y
-- delete_part_item_document, de la tanda de repuestos y de China, todavía sin desplegar—, que
-- ganan dos líneas cada una (la sección 3b). Las tres RPC de cambio de fase y los tres evaluadores
-- de dato no se tocan. El trigger de `vehicles` sólo se dispara al escribir `vin` o
-- `current_lead_id` (UPDATE OF … + WHEN). Lo único que cambia para el usuario es lo que el dueño
-- decidió: lo que la fase pide ya no se puede vaciar. Un vehículo que hoy está en una fase sin los
-- datos que pide (H3) se sigue editando igual.
--
-- ⚠ El snapshot pendiente entre el trigger BEFORE y el AFTER viaja en una variable de sesión
-- LOCAL a la transacción (`phase_keep.<flujo>_<id>`): BEFORE la escribe, AFTER la lee y la
-- vacía. Una sola transacción, sin tabla ni columna nueva.
-- =============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 0. Piezas puras, comunes a los tres flujos
-- ─────────────────────────────────────────────────────────────────────────────

-- Une el snapshot pendiente de una entidad con el que se acaba de calcular. Hace falta porque
-- un UPDATE de VARIAS filas de la misma entidad (los documentos de un vehículo, a la vez) corre
-- los BEFORE fila por fila, intercalados con las escrituras: el segundo ya ve el primero
-- aplicado y, sin unir, pisaría lo que el primero vio. Formato: NULL o '' = nada pendiente,
-- '-' = pendiente sin nada que mantener (la entidad no está viva o no tiene fase), o el jsonb
-- {"state": <fase>, "kept": [<requisito>, …]}.
CREATE OR REPLACE FUNCTION public._phase_keep_merge(p_pending text, p_now jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
declare
  v_pending jsonb;
begin
  if p_now is null then
    return coalesce(nullif(p_pending, ''), '-');
  end if;
  if p_pending is null or p_pending in ('', '-') then
    return p_now::text;
  end if;
  v_pending := p_pending::jsonb;
  if (v_pending -> 'state') is distinct from (p_now -> 'state') then
    return p_now::text;
  end if;
  return jsonb_build_object(
    'state', p_now -> 'state',
    'kept', (
      select coalesce(jsonb_agg(distinct u.e), '[]'::jsonb)
        from (
          select jsonb_array_elements(v_pending -> 'kept') as e
          union
          select jsonb_array_elements(p_now -> 'kept')
        ) u
    )
  )::text;
end;
$$;

-- Los requisitos que se cumplían ANTES y ya no se cumplen DESPUÉS. NULL = no hay nada que
-- comparar (no había snapshot, la entidad ya no está viva, o cambió de fase: entrar a una fase
-- es de la RPC, no de esta regla). Un arreglo vacío = no se perdió nada.
CREATE OR REPLACE FUNCTION public._phase_keep_lost(p_before text, p_after jsonb)
RETURNS uuid[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
declare
  v_before jsonb;
begin
  if p_before is null or p_before in ('', '-') or p_after is null then
    return null;
  end if;
  v_before := p_before::jsonb;
  if (v_before -> 'state') is distinct from (p_after -> 'state') then
    return null;
  end if;
  return array(
    select e::uuid from jsonb_array_elements_text(v_before -> 'kept') e
    except
    select e::uuid from jsonb_array_elements_text(p_after -> 'kept') e
  );
end;
$$;

-- El mensaje, una sola redacción para los tres flujos. Nombra la entidad, la fase y el
-- requisito, dice que no se guardó nada y qué hacer.
CREATE OR REPLACE FUNCTION public._phase_keep_message(
  p_kind   text,
  p_entity text,
  p_phase  text,
  p_fields text[],
  p_docs   text[]
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
declare
  v_noun   text := case p_kind when 'vehicle' then 'El vehículo' when 'china_unit' then 'La unidad' else 'El repuesto' end;
  v_move   text := case p_kind when 'vehicle' then 'el vehículo' when 'china_unit' then 'la unidad' else 'el repuesto' end;
  v_has_f  boolean := coalesce(cardinality(p_fields), 0) > 0;
  v_has_d  boolean := coalesce(cardinality(p_docs), 0) > 0;
  v_asks   text;
  v_verb   text;
  v_advice text;
begin
  v_asks := concat_ws(' y ',
    case when v_has_f then 'pide '
           || case when cardinality(p_fields) = 1 then 'el dato ' else 'los datos ' end
           || array_to_string(p_fields, ', ') end,
    case when v_has_d then 'exige '
           || case when cardinality(p_docs) = 1 then 'el documento ' else 'los documentos ' end
           || array_to_string(p_docs, ', ') end);
  v_verb := case
    when v_has_f and v_has_d then 'dejar vacío ni quitar'
    when v_has_d then 'quitar'
    else 'dejar vacío'
  end;
  v_advice := concat_ws(' ',
    case when v_has_f then 'Cargá otro valor, o mové ' || v_move || ' de fase antes.' end,
    case when v_has_d then 'Subí el reemplazo y aprobalo antes de borrar este, o mové ' || v_move || ' de fase.' end);
  return format('%s %s está en «%s», que %s: no se puede %s mientras siga en esa fase. No se guardó el cambio. %s',
                v_noun, p_entity, p_phase, v_asks, v_verb, v_advice);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. USA
-- ─────────────────────────────────────────────────────────────────────────────

-- La cuenta de documentos de change_vehicle_state (A5b), igual, por requisito. Es el CTE
-- `doc_reqs` del cuerpo vigente, con p_state_id donde la RPC tiene p_to_state_id.
CREATE OR REPLACE FUNCTION public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid)
RETURNS TABLE (
  requirement_id uuid,
  doc_name text,
  min_files integer,
  max_files integer,
  allowed_mime_types text[],
  n_matching bigint
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    select req.id, dt.name, req.min_files, req.max_files, req.allowed_mime_types,
           count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (req.allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(req.allowed_mime_types))
           )
      from public.vehicle_state_requirements req
      join public.document_types dt on dt.id = req.document_type_id
      left join public.vehicle_documents vd
             on vd.vehicle_id = p_vehicle_id
            and vd.document_type_id = req.document_type_id
     where req.state_id = p_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
$$;

-- Qué requisitos bloqueantes de la fase ACTUAL del vehículo se cumplen hoy. NULL si no está
-- vivo (papelera o borrado) o no tiene fase. DEFINER: ve todo, como la RPC; la RLS de quien
-- escribe no puede esconderle al trigger el dato que se está vaciando.
CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_state uuid;
  v_kept  uuid[];
begin
  select v.current_state_id into v_state
    from public.vehicles v
   where v.id = p_vehicle_id and v.deleted_at is null;
  if not found or v_state is null then
    return null;
  end if;
  select coalesce(array_agg(k.id order by k.id), '{}') into v_kept
    from (
      select req.id
        from public.vehicle_state_requirements req
        join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v_state
         and req.is_blocking
         and req.kind = 'field'
         and public._vehicle_field_is_set(p_vehicle_id, req.field_key)
      union all
      select dc.requirement_id
        from public._vehicle_doc_requirement_counts(p_vehicle_id, v_state) dc
       where dc.n_matching >= dc.min_files
    ) k;
  return jsonb_build_object('state', v_state, 'kept', to_jsonb(v_kept));
end;
$$;

CREATE OR REPLACE FUNCTION public.vehicle_phase_keep_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_id  uuid;
  v_key text;
begin
  -- Una acción referencial (el CASCADE del vehículo, el SET NULL de una naviera o un puerto)
  -- corre dentro de otro trigger: no es vaciar desde la propia entidad.
  if pg_trigger_depth() = 1 then
    v_id  := (to_jsonb(old) ->> tg_argv[0])::uuid;
    v_key := 'phase_keep.v_' || replace(v_id::text, '-', '');
    perform set_config(v_key,
      public._phase_keep_merge(current_setting(v_key, true), public._vehicle_phase_kept(v_id)), true);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- La comprobación de «después», compartida por el trigger AFTER y, en China y Repuestos, por la RPC de
-- borrado suave de documentos. p_before es el snapshot de ANTES ('' o '-' = nada que comparar).
CREATE OR REPLACE FUNCTION public._vehicle_phase_keep_check(p_vehicle_id uuid, p_before text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_after  jsonb;
  v_lost   uuid[];
  v_state  uuid;
  v_fields text[];
  v_docs   text[];
begin
  v_after := public._vehicle_phase_kept(p_vehicle_id);
  v_lost  := public._phase_keep_lost(p_before, v_after);
  if v_lost is null or cardinality(v_lost) = 0 then
    return;
  end if;

  v_state := (v_after ->> 'state')::uuid;
  select coalesce(array_agg(cat.label order by cat.label), '{}') into v_fields
    from public.vehicle_state_requirements req
    join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.id = any (v_lost) and req.kind = 'field';
  select coalesce(array_agg(dc.doc_name || format(' (quedaría en %s de %s)', dc.n_matching, dc.min_files)
                            order by dc.doc_name), '{}') into v_docs
    from public._vehicle_doc_requirement_counts(p_vehicle_id, v_state) dc
   where dc.requirement_id = any (v_lost);

  raise exception '%', public._phase_keep_message(
    'vehicle',
    (select format('«%s» (lote %s)', v.name, v.lot) from public.vehicles v
      where v.id = p_vehicle_id and v.deleted_at is null),
    (select s.name from public.vehicle_states s where s.id = v_state),
    v_fields, v_docs)
    using errcode = '23514';
end;
$$;

CREATE OR REPLACE FUNCTION public.vehicle_phase_keep_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_id     uuid;
  v_key    text;
  v_before text;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  v_id     := (to_jsonb(old) ->> tg_argv[0])::uuid;
  v_key    := 'phase_keep.v_' || replace(v_id::text, '-', '');
  v_before := current_setting(v_key, true);
  perform set_config(v_key, '', true);
  perform public._vehicle_phase_keep_check(v_id, v_before);
  return null;
end;
$$;

-- vehicle_transport: UPDATE (lo que hace «Editar» en blanco) y DELETE de la fila.
CREATE TRIGGER trg_vehicle_transport_phase_keep_b
  BEFORE UPDATE OR DELETE ON public.vehicle_transport
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_phase_keep_before('vehicle_id');
CREATE TRIGGER trg_vehicle_transport_phase_keep_a
  AFTER UPDATE OR DELETE ON public.vehicle_transport
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_phase_keep_after('vehicle_id');

-- vehicles: sólo las dos columnas que lee _vehicle_field_is_set (vin y current_lead_id). El
-- UPDATE de la papelera (deleted_at + current_lead_id NULL) lo dispara y no rechaza: un vehículo
-- en la papelera no tiene fase que mantener.
CREATE TRIGGER trg_vehicles_phase_keep_b
  BEFORE UPDATE OF vin, current_lead_id ON public.vehicles
  FOR EACH ROW
  WHEN (OLD.vin IS DISTINCT FROM NEW.vin OR OLD.current_lead_id IS DISTINCT FROM NEW.current_lead_id)
  EXECUTE FUNCTION public.vehicle_phase_keep_before('id');
CREATE TRIGGER trg_vehicles_phase_keep_a
  AFTER UPDATE OF vin, current_lead_id ON public.vehicles
  FOR EACH ROW
  WHEN (OLD.vin IS DISTINCT FROM NEW.vin OR OLD.current_lead_id IS DISTINCT FROM NEW.current_lead_id)
  EXECUTE FUNCTION public.vehicle_phase_keep_after('id');

-- vehicle_documents: lo que baja la cuenta (borrado suave, cambio de tipo o de formato, mover
-- el archivo a otro vehículo) y el DELETE físico. El cambio de `status` NO dispara el trigger:
-- un documento rechazado en la revisión queda fuera de regla (H3).
CREATE TRIGGER trg_vehicle_documents_phase_keep_b
  BEFORE UPDATE ON public.vehicle_documents
  FOR EACH ROW
  WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
     OR OLD.document_type_id IS DISTINCT FROM NEW.document_type_id
     OR OLD.mime_type IS DISTINCT FROM NEW.mime_type
     OR OLD.vehicle_id IS DISTINCT FROM NEW.vehicle_id)
  EXECUTE FUNCTION public.vehicle_phase_keep_before('vehicle_id');
CREATE TRIGGER trg_vehicle_documents_phase_keep_a
  AFTER UPDATE ON public.vehicle_documents
  FOR EACH ROW
  WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
     OR OLD.document_type_id IS DISTINCT FROM NEW.document_type_id
     OR OLD.mime_type IS DISTINCT FROM NEW.mime_type
     OR OLD.vehicle_id IS DISTINCT FROM NEW.vehicle_id)
  EXECUTE FUNCTION public.vehicle_phase_keep_after('vehicle_id');
CREATE TRIGGER trg_vehicle_documents_phase_keep_del_b
  BEFORE DELETE ON public.vehicle_documents
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_phase_keep_before('vehicle_id');
CREATE TRIGGER trg_vehicle_documents_phase_keep_del_a
  AFTER DELETE ON public.vehicle_documents
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_phase_keep_after('vehicle_id');

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. China
-- ─────────────────────────────────────────────────────────────────────────────

-- La cuenta de documentos de change_china_unit_state (C5), igual, por requisito.
CREATE OR REPLACE FUNCTION public._china_unit_doc_requirement_counts(p_unit_id uuid, p_state_id uuid)
RETURNS TABLE (
  requirement_id uuid,
  doc_name text,
  min_files integer,
  max_files integer,
  allowed_mime_types text[],
  n_matching bigint
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    select req.id, dt.name, req.min_files, req.max_files, req.allowed_mime_types,
           count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (req.allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(req.allowed_mime_types))
           )
      from public.china_unit_state_requirements req
      join public.china_document_types dt on dt.id = req.document_type_id
      left join public.china_unit_documents pd
             on pd.unit_id = p_unit_id
            and pd.document_type_id = req.document_type_id
     where req.state_id = p_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
$$;

CREATE OR REPLACE FUNCTION public._china_unit_phase_kept(p_unit_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_state uuid;
  v_kept  uuid[];
begin
  select u.current_state_id into v_state
    from public.china_units u
   where u.id = p_unit_id;
  if not found or v_state is null then
    return null;
  end if;
  select coalesce(array_agg(k.id order by k.id), '{}') into v_kept
    from (
      select req.id
        from public.china_unit_state_requirements req
        join public._china_unit_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v_state
         and req.is_blocking
         and req.kind = 'field'
         and public._china_unit_field_is_set(p_unit_id, req.field_key)
      union all
      select dc.requirement_id
        from public._china_unit_doc_requirement_counts(p_unit_id, v_state) dc
       where dc.n_matching >= dc.min_files
    ) k;
  return jsonb_build_object('state', v_state, 'kept', to_jsonb(v_kept));
end;
$$;

CREATE OR REPLACE FUNCTION public.china_unit_phase_keep_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_id  uuid;
  v_key text;
begin
  if pg_trigger_depth() = 1 then
    v_id  := (to_jsonb(old) ->> tg_argv[0])::uuid;
    v_key := 'phase_keep.c_' || replace(v_id::text, '-', '');
    perform set_config(v_key,
      public._phase_keep_merge(current_setting(v_key, true), public._china_unit_phase_kept(v_id)), true);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- La comprobación de «después», compartida por el trigger AFTER y, en China y Repuestos, por la RPC de
-- borrado suave de documentos. p_before es el snapshot de ANTES ('' o '-' = nada que comparar).
CREATE OR REPLACE FUNCTION public._china_unit_phase_keep_check(p_unit_id uuid, p_before text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_after  jsonb;
  v_lost   uuid[];
  v_state  uuid;
  v_fields text[];
  v_docs   text[];
begin
  v_after := public._china_unit_phase_kept(p_unit_id);
  v_lost  := public._phase_keep_lost(p_before, v_after);
  if v_lost is null or cardinality(v_lost) = 0 then
    return;
  end if;

  v_state := (v_after ->> 'state')::uuid;
  select coalesce(array_agg(cat.label order by cat.label), '{}') into v_fields
    from public.china_unit_state_requirements req
    join public._china_unit_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.id = any (v_lost) and req.kind = 'field';
  select coalesce(array_agg(dc.doc_name || format(' (quedaría en %s de %s)', dc.n_matching, dc.min_files)
                            order by dc.doc_name), '{}') into v_docs
    from public._china_unit_doc_requirement_counts(p_unit_id, v_state) dc
   where dc.requirement_id = any (v_lost);

  -- La unidad se nombra como en set_china_container_transport (C4): modelo y VIN.
  raise exception '%', public._phase_keep_message(
    'china_unit',
    (select format('«%s»%s', u.model_label,
                   case when u.vin is null then '' else ' (VIN ' || u.vin || ')' end)
       from public.china_units u where u.id = p_unit_id),
    (select s.name from public.china_unit_states s where s.id = v_state),
    v_fields, v_docs)
    using errcode = '23514';
end;
$$;

CREATE OR REPLACE FUNCTION public.china_unit_phase_keep_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_id     uuid;
  v_key    text;
  v_before text;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  v_id     := (to_jsonb(old) ->> tg_argv[0])::uuid;
  v_key    := 'phase_keep.c_' || replace(v_id::text, '-', '');
  v_before := current_setting(v_key, true);
  perform set_config(v_key, '', true);
  perform public._china_unit_phase_keep_check(v_id, v_before);
  return null;
end;
$$;

-- china_unit_transport: UPDATE (la ficha y la hoja de contenedores). Sin DELETE: la API no tiene
-- política de DELETE y ninguna función lo hace; el CASCADE de la unidad corre dentro de otro
-- trigger. Un test del repo falla si alguien agrega esa política sin decidir.
-- Los documentos de la unidad no llevan trigger: ver la cabecera y la sección 3b.
CREATE TRIGGER trg_china_unit_transport_phase_keep_b
  BEFORE UPDATE ON public.china_unit_transport
  FOR EACH ROW EXECUTE FUNCTION public.china_unit_phase_keep_before('unit_id');
CREATE TRIGGER trg_china_unit_transport_phase_keep_a
  AFTER UPDATE ON public.china_unit_transport
  FOR EACH ROW EXECUTE FUNCTION public.china_unit_phase_keep_after('unit_id');

CREATE TRIGGER trg_china_units_phase_keep_b
  BEFORE UPDATE OF vin ON public.china_units
  FOR EACH ROW
  WHEN (OLD.vin IS DISTINCT FROM NEW.vin)
  EXECUTE FUNCTION public.china_unit_phase_keep_before('id');
CREATE TRIGGER trg_china_units_phase_keep_a
  AFTER UPDATE OF vin ON public.china_units
  FOR EACH ROW
  WHEN (OLD.vin IS DISTINCT FROM NEW.vin)
  EXECUTE FUNCTION public.china_unit_phase_keep_after('id');


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Repuestos
-- ─────────────────────────────────────────────────────────────────────────────

-- La cuenta de documentos de change_part_item_state (B6), igual, por requisito.
CREATE OR REPLACE FUNCTION public._part_item_doc_requirement_counts(p_item_id uuid, p_state_id uuid)
RETURNS TABLE (
  requirement_id uuid,
  doc_name text,
  min_files integer,
  max_files integer,
  allowed_mime_types text[],
  n_matching bigint
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    select req.id, dt.name, req.min_files, req.max_files, req.allowed_mime_types,
           count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (req.allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(req.allowed_mime_types))
           )
      from public.part_state_requirements req
      join public.part_document_types dt on dt.id = req.document_type_id
      left join public.part_item_documents pd
             on pd.item_id = p_item_id
            and pd.document_type_id = req.document_type_id
     where req.state_id = p_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
$$;

-- Los datos de un repuesto son `item.*`. Los `project.*` (el vehículo llegó, el cliente pagó)
-- son hechos de otras tablas, no datos del repuesto: no se evalúan acá. Un repuesto en stock
-- (surplus_at) está fuera del flujo: NULL.
CREATE OR REPLACE FUNCTION public._part_item_phase_kept(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_state uuid;
  v_kept  uuid[];
begin
  select i.current_state_id into v_state
    from public.part_items i
   where i.id = p_item_id and i.surplus_at is null;
  if not found or v_state is null then
    return null;
  end if;
  select coalesce(array_agg(k.id order by k.id), '{}') into v_kept
    from (
      select req.id
        from public.part_state_requirements req
        join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v_state
         and req.is_blocking
         and req.kind = 'field'
         and left(req.field_key, 5) = 'item.'
         and public._part_item_field_is_set(p_item_id, req.field_key)
      union all
      select dc.requirement_id
        from public._part_item_doc_requirement_counts(p_item_id, v_state) dc
       where dc.n_matching >= dc.min_files
    ) k;
  return jsonb_build_object('state', v_state, 'kept', to_jsonb(v_kept));
end;
$$;

CREATE OR REPLACE FUNCTION public.part_item_phase_keep_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_id  uuid;
  v_key text;
begin
  if pg_trigger_depth() = 1 then
    v_id  := (to_jsonb(old) ->> tg_argv[0])::uuid;
    v_key := 'phase_keep.p_' || replace(v_id::text, '-', '');
    perform set_config(v_key,
      public._phase_keep_merge(current_setting(v_key, true), public._part_item_phase_kept(v_id)), true);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- La comprobación de «después», compartida por el trigger AFTER y, en China y Repuestos, por la RPC de
-- borrado suave de documentos. p_before es el snapshot de ANTES ('' o '-' = nada que comparar).
CREATE OR REPLACE FUNCTION public._part_item_phase_keep_check(p_item_id uuid, p_before text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_after  jsonb;
  v_lost   uuid[];
  v_state  uuid;
  v_fields text[];
  v_docs   text[];
begin
  v_after := public._part_item_phase_kept(p_item_id);
  v_lost  := public._phase_keep_lost(p_before, v_after);
  if v_lost is null or cardinality(v_lost) = 0 then
    return;
  end if;

  v_state := (v_after ->> 'state')::uuid;
  select coalesce(array_agg(cat.label order by cat.label), '{}') into v_fields
    from public.part_state_requirements req
    join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.id = any (v_lost) and req.kind = 'field';
  select coalesce(array_agg(dc.doc_name || format(' (quedaría en %s de %s)', dc.n_matching, dc.min_files)
                            order by dc.doc_name), '{}') into v_docs
    from public._part_item_doc_requirement_counts(p_item_id, v_state) dc
   where dc.requirement_id = any (v_lost);

  raise exception '%', public._phase_keep_message(
    'part_item',
    (select format('«%s» (%s)', i.description, p.vehicle_label)
       from public.part_items i join public.part_projects p on p.id = i.project_id
      where i.id = p_item_id),
    (select s.name from public.part_states s where s.id = v_state),
    v_fields, v_docs)
    using errcode = '23514';
end;
$$;

CREATE OR REPLACE FUNCTION public.part_item_phase_keep_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_id     uuid;
  v_key    text;
  v_before text;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  v_id     := (to_jsonb(old) ->> tg_argv[0])::uuid;
  v_key    := 'phase_keep.p_' || replace(v_id::text, '-', '');
  v_before := current_setting(v_key, true);
  perform set_config(v_key, '', true);
  perform public._part_item_phase_keep_check(v_id, v_before);
  return null;
end;
$$;

-- part_items: sin lista de columnas a propósito. El evaluador lee quince columnas, la vista
-- part_item_transport y el vínculo con el vehículo; una lista se quedaría vieja el día que se
-- le agregue una clave. El trigger decide por el resultado del evaluador, no por qué columna
-- se tocó, y un UPDATE que no cambia nada que la fase pida no cuesta más que dos lecturas.
CREATE TRIGGER trg_part_items_phase_keep_b
  BEFORE UPDATE ON public.part_items
  FOR EACH ROW EXECUTE FUNCTION public.part_item_phase_keep_before('id');
CREATE TRIGGER trg_part_items_phase_keep_a
  AFTER UPDATE ON public.part_items
  FOR EACH ROW EXECUTE FUNCTION public.part_item_phase_keep_after('id');


-- ─────────────────────────────────────────────────────────────────────────────
-- 3b. La puerta del borrado suave de los documentos de China y de Repuestos
-- ─────────────────────────────────────────────────────────────────────────────
-- Los cuerpos son los de 20261004130000 (China, C5) y 20261002290000 (Repuestos, B6) CON DOS
-- LÍNEAS DE MÁS cada uno: el snapshot de antes del UPDATE y la comprobación de después. Lo demás
-- (gates, mensajes, el SET exacto del borrado suave) no cambia: lo fijan sus tests.

CREATE OR REPLACE FUNCTION public.delete_china_unit_document(p_document_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_unit   uuid;
  v_before text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.document.write') then
    raise exception 'No tenés permiso para gestionar documentos de unidades China.'
      using errcode = '42501';
  end if;

  -- H2: lo que la fase de la unidad exige se mide antes y después, con el evaluador de la RPC de
  -- cambio de fase (_china_unit_doc_requirement_counts). Un documento inexistente no tiene unidad:
  -- el snapshot es '-' y el `not found` de abajo da el mensaje de siempre.
  select d.unit_id into v_unit
    from public.china_unit_documents d
   where d.id = p_document_id and d.deleted_at is null;
  v_before := coalesce(public._china_unit_phase_kept(v_unit)::text, '-');

  update public.china_unit_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'El documento % no existe: puede que ya lo hayan borrado.', p_document_id
      using errcode = '23503';
  end if;

  perform public._china_unit_phase_keep_check(v_unit, v_before);
end;
$$;

CREATE OR REPLACE FUNCTION public.delete_part_item_document(p_document_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_item   uuid;
  v_before text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.document.write') then
    raise exception 'No tenés permiso para gestionar documentos de repuestos.'
      using errcode = '42501';
  end if;

  -- H2: lo que la fase del repuesto exige se mide antes y después, con el evaluador de la RPC de
  -- cambio de fase (_part_item_doc_requirement_counts).
  select d.item_id into v_item
    from public.part_item_documents d
   where d.id = p_document_id and d.deleted_at is null;
  v_before := coalesce(public._part_item_phase_kept(v_item)::text, '-');

  update public.part_item_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'El documento % no existe: puede que ya lo hayan borrado.', p_document_id
      using errcode = '23503';
  end if;

  perform public._part_item_phase_keep_check(v_item, v_before);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Comentarios y ACL
-- ─────────────────────────────────────────────────────────────────────────────

COMMENT ON FUNCTION public._phase_keep_merge(text, jsonb) IS
  'H2: une el snapshot pendiente de una entidad con el recién calculado (un UPDATE de varias filas de la misma entidad corre los BEFORE intercalados con las escrituras).';
COMMENT ON FUNCTION public._phase_keep_lost(text, jsonb) IS
  'H2: los requisitos que se cumplían antes y ya no. NULL = nada que comparar (sin snapshot, entidad ya no viva, o cambió de fase).';
COMMENT ON FUNCTION public._phase_keep_message(text, text, text, text[], text[]) IS
  'H2: la redacción única del rechazo de los tres flujos (entidad, fase, requisito, «no se guardó», qué hacer).';
COMMENT ON FUNCTION public._vehicle_doc_requirement_counts(uuid, uuid) IS
  'H2: el CTE doc_reqs de change_vehicle_state, igual, por requisito. Un test compara el texto de los dos.';
COMMENT ON FUNCTION public._china_unit_doc_requirement_counts(uuid, uuid) IS
  'H2: el CTE doc_reqs de change_china_unit_state, igual, por requisito. Un test compara el texto de los dos.';
COMMENT ON FUNCTION public._part_item_doc_requirement_counts(uuid, uuid) IS
  'H2: el CTE doc_reqs de change_part_item_state, igual, por requisito. Un test compara el texto de los dos.';
COMMENT ON FUNCTION public._vehicle_phase_kept(uuid) IS
  'H2: los requisitos bloqueantes (dato y documento) de la fase actual del vehículo que hoy se cumplen, con el MISMO evaluador que change_vehicle_state. NULL = sin fase o no vivo.';
COMMENT ON FUNCTION public._china_unit_phase_kept(uuid) IS
  'H2: los requisitos bloqueantes (dato y documento) de la fase actual de la unidad que hoy se cumplen, con el MISMO evaluador que change_china_unit_state. NULL = sin fase.';
COMMENT ON FUNCTION public._part_item_phase_kept(uuid) IS
  'H2: los requisitos bloqueantes item.* (dato y documento) de la fase actual del repuesto que hoy se cumplen, con el MISMO evaluador que change_part_item_state. NULL = sin fase o en stock. Los project.* no se evalúan.';
COMMENT ON FUNCTION public._vehicle_phase_keep_check(uuid, text) IS
  'H2: compara el snapshot de antes con el de ahora y rechaza (23514) si un requisito bloqueante de la fase actual del vehículo dejó de cumplirse.';
COMMENT ON FUNCTION public._china_unit_phase_keep_check(uuid, text) IS
  'H2: compara el snapshot de antes con el de ahora y rechaza (23514) si un requisito bloqueante de la fase actual de la unidad dejó de cumplirse. Lo llaman el trigger AFTER y delete_china_unit_document.';
COMMENT ON FUNCTION public._part_item_phase_keep_check(uuid, text) IS
  'H2: compara el snapshot de antes con el de ahora y rechaza (23514) si un requisito bloqueante de la fase actual del repuesto dejó de cumplirse. Lo llaman el trigger AFTER y delete_part_item_document.';
COMMENT ON FUNCTION public.delete_china_unit_document(uuid) IS
  'Borrado SUAVE de un documento de una unidad China: deleted_at/deleted_by y nada más. NO toca Storage (el objeto queda y storage_object_refcount lo sigue contando: un archivo aprobado que habilitó una fase es evidencia). Única puerta: china_unit_documents no tiene DELETE ni GRANT de las columnas deleted_*. Documento inexistente o ya borrado 23503. SECURITY DEFINER para no depender de que la política de lectura siga abierta (la RLS esconde las borradas). Gate: china.document.write. H2: rechaza (23514) si la unidad está en una fase que exige ese documento y quedaría por debajo de lo pedido. docs/flujos-por-origen.md §2.6.';
COMMENT ON FUNCTION public.delete_part_item_document(uuid) IS
  'Borrado SUAVE de un documento de repuesto: deleted_at/deleted_by y nada más. NO toca Storage (el objeto queda y storage_object_refcount lo sigue contando: un archivo aprobado que habilitó una fase es evidencia). Única puerta: part_item_documents no tiene DELETE ni GRANT de las columnas deleted_*. Documento inexistente o ya borrado 23503. SECURITY DEFINER para no depender de que la política de lectura siga abierta (la RLS esconde las borradas). Gate: parts.document.write. H2: rechaza (23514) si el repuesto está en una fase que exige ese documento y quedaría por debajo de lo pedido. docs/repuestos-y-flujos.md §6.4.';
COMMENT ON FUNCTION public.vehicle_phase_keep_before() IS
  'H2: guarda qué requisitos de la fase actual del vehículo se cumplen antes de la escritura (variable local a la transacción).';
COMMENT ON FUNCTION public.vehicle_phase_keep_after() IS
  'H2: rechaza (23514) si la escritura dejó sin cumplir un requisito bloqueante de la fase actual del vehículo que antes se cumplía.';
COMMENT ON FUNCTION public.china_unit_phase_keep_before() IS
  'H2: guarda qué requisitos de la fase actual de la unidad se cumplen antes de la escritura (variable local a la transacción).';
COMMENT ON FUNCTION public.china_unit_phase_keep_after() IS
  'H2: rechaza (23514) si la escritura dejó sin cumplir un requisito bloqueante de la fase actual de la unidad que antes se cumplía.';
COMMENT ON FUNCTION public.part_item_phase_keep_before() IS
  'H2: guarda qué requisitos de la fase actual del repuesto se cumplen antes de la escritura (variable local a la transacción).';
COMMENT ON FUNCTION public.part_item_phase_keep_after() IS
  'H2: rechaza (23514) si la escritura dejó sin cumplir un requisito bloqueante de la fase actual del repuesto que antes se cumplía.';

ALTER FUNCTION public._phase_keep_merge(text, jsonb) OWNER TO postgres;
ALTER FUNCTION public._phase_keep_lost(text, jsonb) OWNER TO postgres;
ALTER FUNCTION public._phase_keep_message(text, text, text, text[], text[]) OWNER TO postgres;
ALTER FUNCTION public._vehicle_doc_requirement_counts(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public._china_unit_doc_requirement_counts(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public._part_item_doc_requirement_counts(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public._vehicle_phase_kept(uuid) OWNER TO postgres;
ALTER FUNCTION public._china_unit_phase_kept(uuid) OWNER TO postgres;
ALTER FUNCTION public._part_item_phase_kept(uuid) OWNER TO postgres;
ALTER FUNCTION public._vehicle_phase_keep_check(uuid, text) OWNER TO postgres;
ALTER FUNCTION public._china_unit_phase_keep_check(uuid, text) OWNER TO postgres;
ALTER FUNCTION public._part_item_phase_keep_check(uuid, text) OWNER TO postgres;
ALTER FUNCTION public.delete_china_unit_document(uuid) OWNER TO postgres;
ALTER FUNCTION public.delete_part_item_document(uuid) OWNER TO postgres;
ALTER FUNCTION public.vehicle_phase_keep_before() OWNER TO postgres;
ALTER FUNCTION public.vehicle_phase_keep_after() OWNER TO postgres;
ALTER FUNCTION public.china_unit_phase_keep_before() OWNER TO postgres;
ALTER FUNCTION public.china_unit_phase_keep_after() OWNER TO postgres;
ALTER FUNCTION public.part_item_phase_keep_before() OWNER TO postgres;
ALTER FUNCTION public.part_item_phase_keep_after() OWNER TO postgres;

-- Nada de esto lo llama la API: ni anon ni authenticated. Los helpers DEFINER devolverían a
-- cualquier cuenta qué requisitos cumple una entidad que quizá no ve.
REVOKE ALL ON FUNCTION public._phase_keep_merge(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._phase_keep_merge(text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._phase_keep_merge(text, jsonb) FROM authenticated;
GRANT ALL ON FUNCTION public._phase_keep_merge(text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public._phase_keep_lost(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._phase_keep_lost(text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._phase_keep_lost(text, jsonb) FROM authenticated;
GRANT ALL ON FUNCTION public._phase_keep_lost(text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public._phase_keep_message(text, text, text, text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._phase_keep_message(text, text, text, text[], text[]) FROM anon;
REVOKE ALL ON FUNCTION public._phase_keep_message(text, text, text, text[], text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._phase_keep_message(text, text, text, text[], text[]) TO service_role;

REVOKE ALL ON FUNCTION public._vehicle_doc_requirement_counts(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_doc_requirement_counts(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_doc_requirement_counts(uuid, uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_doc_requirement_counts(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public._china_unit_doc_requirement_counts(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._china_unit_doc_requirement_counts(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public._china_unit_doc_requirement_counts(uuid, uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._china_unit_doc_requirement_counts(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public._part_item_doc_requirement_counts(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_item_doc_requirement_counts(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public._part_item_doc_requirement_counts(uuid, uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._part_item_doc_requirement_counts(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public._vehicle_phase_kept(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_phase_kept(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_phase_kept(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_phase_kept(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._china_unit_phase_kept(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._china_unit_phase_kept(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._china_unit_phase_kept(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._china_unit_phase_kept(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._part_item_phase_kept(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_item_phase_kept(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._part_item_phase_kept(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._part_item_phase_kept(uuid) TO service_role;

REVOKE ALL ON FUNCTION public._vehicle_phase_keep_check(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_phase_keep_check(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_phase_keep_check(uuid, text) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_phase_keep_check(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public._china_unit_phase_keep_check(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._china_unit_phase_keep_check(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public._china_unit_phase_keep_check(uuid, text) FROM authenticated;
GRANT ALL ON FUNCTION public._china_unit_phase_keep_check(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public._part_item_phase_keep_check(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_item_phase_keep_check(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public._part_item_phase_keep_check(uuid, text) FROM authenticated;
GRANT ALL ON FUNCTION public._part_item_phase_keep_check(uuid, text) TO service_role;

-- Un CREATE OR REPLACE repite su REVOKE (las ACL se conservan, pero la red estática no ve la
-- migración original): las dos RPC de borrado de documentos las sigue ejecutando authenticated.
REVOKE ALL ON FUNCTION public.delete_china_unit_document(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_china_unit_document(uuid) FROM anon;
GRANT ALL ON FUNCTION public.delete_china_unit_document(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_china_unit_document(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.delete_part_item_document(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_part_item_document(uuid) FROM anon;
GRANT ALL ON FUNCTION public.delete_part_item_document(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_part_item_document(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.vehicle_phase_keep_before() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_phase_keep_before() FROM anon;
REVOKE ALL ON FUNCTION public.vehicle_phase_keep_before() FROM authenticated;
GRANT ALL ON FUNCTION public.vehicle_phase_keep_before() TO service_role;
REVOKE ALL ON FUNCTION public.vehicle_phase_keep_after() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_phase_keep_after() FROM anon;
REVOKE ALL ON FUNCTION public.vehicle_phase_keep_after() FROM authenticated;
GRANT ALL ON FUNCTION public.vehicle_phase_keep_after() TO service_role;
REVOKE ALL ON FUNCTION public.china_unit_phase_keep_before() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.china_unit_phase_keep_before() FROM anon;
REVOKE ALL ON FUNCTION public.china_unit_phase_keep_before() FROM authenticated;
GRANT ALL ON FUNCTION public.china_unit_phase_keep_before() TO service_role;
REVOKE ALL ON FUNCTION public.china_unit_phase_keep_after() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.china_unit_phase_keep_after() FROM anon;
REVOKE ALL ON FUNCTION public.china_unit_phase_keep_after() FROM authenticated;
GRANT ALL ON FUNCTION public.china_unit_phase_keep_after() TO service_role;
REVOKE ALL ON FUNCTION public.part_item_phase_keep_before() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.part_item_phase_keep_before() FROM anon;
REVOKE ALL ON FUNCTION public.part_item_phase_keep_before() FROM authenticated;
GRANT ALL ON FUNCTION public.part_item_phase_keep_before() TO service_role;
REVOKE ALL ON FUNCTION public.part_item_phase_keep_after() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.part_item_phase_keep_after() FROM anon;
REVOKE ALL ON FUNCTION public.part_item_phase_keep_after() FROM authenticated;
GRANT ALL ON FUNCTION public.part_item_phase_keep_after() TO service_role;

COMMIT;
