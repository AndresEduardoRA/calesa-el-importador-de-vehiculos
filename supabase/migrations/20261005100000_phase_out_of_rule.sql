-- =============================================================================
-- 20261005100000 — H3 de la auditoría de coherencia: quiénes están «fuera de regla»
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md, H3 (sondas a1/a6, ea1/ea6, ra1/ra6) y la decisión del dueño del
-- 2026-10-04 (docs/DECISIONES.md). Después de H2 nadie sale de la regla por su cuenta, pero se
-- sigue llegando a ella por tres caminos que el dueño dejó abiertos a propósito: un requisito
-- agregado o vuelto bloqueante con gente adentro, un documento rechazado en la revisión y el
-- transporte heredado que vacía otro flujo. Ninguna vista decía QUIÉNES. Esta migración las
-- construye: los LECTORES de «fuera de regla» y el de «cuántos quedarían fuera de regla».
--
-- QUÉ ES «FUERA DE REGLA». Una entidad parada en una fase que no cumple algo que esa fase pide de
-- forma BLOQUEANTE (un dato o un documento), evaluado con LO MISMO que la RPC de cambio de fase:
-- quien figura fuera de regla en P es exactamente quien `change_vehicle_state`,
-- `change_china_unit_state` o `change_part_item_state` no dejaría ENTRAR a P por requisitos.
--   · datos:      _vehicle_field_is_set / _china_unit_field_is_set / _part_item_field_is_set, contra
--                 el catálogo de claves del flujo (una clave que ya no está en él no bloquea): se
--                 LLAMAN, no se reescriben;
--   · documentos: la cuenta de H2 (_vehicle_doc_requirement_counts, _china_unit_… y _part_item_…,
--                 que son el CTE `doc_reqs` de la RPC línea por línea, con su test de texto) y el
--                 MISMO criterio de falta de la RPC —menos de min_files O MÁS de max_files—, que
--                 vive en _doc_requirement_shortfall (también con su test de texto). Una entidad
--                 que pasó el tope de archivos queda, entonces, fuera de regla: la RPC tampoco la
--                 dejaría entrar. (H2 no la frena al subir un archivo de más; esto la muestra.)
-- Las mismas exclusiones que H2, a propósito:
--   · las ESPERAS (kind = 'wait') no entran: son de H10;
--   · un repuesto EN STOCK (surplus_at) está fuera del flujo;
--   · los requisitos `project.*` de un repuesto (el vehículo llegó, el cliente pagó) no son datos
--     del repuesto sino hechos de otras tablas: no se evalúan (sí los `item.*`, todos);
--   · un vehículo en la papelera no figura (no tiene fase que mantener).
-- Por eso el contrato es «exactamente quien la RPC no dejaría entrar por requisitos, SALVO esas
-- cuatro exclusiones»: una sonda (test/sql-parity/phase-out-of-rule-probe.ts) corre la RPC de verdad
-- sobre cada entidad y compara el resultado, y mide aparte lo que la RPC rechaza y esto no.
--
-- QUIÉN LO VE (lo pidió el dueño: «el lector respeta lo que ve quien mira: no cuenta ni nombra
-- entidades que esa persona no ve, ni sirve de oráculo de datos ajenos»). Los tres lectores son
-- SECURITY DEFINER —los evaluadores de dato no los puede llamar authenticated: un `_x_field_is_set`
-- suelto SÍ sería un oráculo—, así que la vista de quien mira se REPITE a mano, con el gate de la
-- tabla de la que sale cada dato:
--   · USA        can_access_vehicle_logistics(vehicle) POR VEHÍCULO: es exactamente la política de
--                lectura de vehicle_transport y de vehicle_documents (logistics.read.all, o un
--                vehículo de un lead suyo o que registró él). Sin eso quien mira no puede leer lo
--                que el evaluador mira, y «le falta el contrato» sería falso o un dato ajeno.
--   · China      has_permission('china.unit.read'): la de china_units, china_unit_transport y
--                china_unit_documents. (parts.project.read lee unidades vinculadas pero NO sus
--                documentos: no alcanza.)
--   · Repuestos  has_permission('parts.project.read'): la de part_items y part_item_documents.
-- Sin el gate no devuelven NINGUNA fila (el de «cuántos quedarían» devuelve 0 de 0): ni la entidad ni
-- el número de las que no ve. Un test del repo fija que el gate de cada lector es la política de
-- lectura de las tablas que evalúa (si la política cambia, el lector tiene que decidir). Devuelven
-- el NOMBRE de la entidad (el que ya ve con ese gate) y las ETIQUETAS del catálogo de claves y el
-- nombre del tipo de documento: nunca el valor de un dato.
--
-- QUÉ NO HACE. Aditiva: sin tabla, columna ni política nueva; no toca las tres RPC de cambio de
-- fase, ni los evaluadores de dato, ni la regla de H2 (los triggers y las funciones de H2 siguen
-- como están). No hay lista de «fuera de regla» guardada: se calcula cada vez, con lo que hay.
-- No corrige nada: lo sembrado que quede fuera de regla se lista.
--
-- REVERSIÓN: borrar las 16 funciones de abajo (no hay nada más que deshacer).
-- =============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 0. El criterio de falta de un documento, igual al de la RPC
-- ─────────────────────────────────────────────────────────────────────────────

-- Devuelve NULL si el requisito se cumple (entre min_files y max_files) y, si no, el nombre del
-- documento con el detalle que redacta la RPC: tope excedido primero, después formato, después
-- cantidad. Es el `WHERE` y el `CASE` del `select string_agg(...)` de change_vehicle_state,
-- change_china_unit_state y change_part_item_state, línea por línea; un test del repo compara
-- los textos.
CREATE OR REPLACE FUNCTION public._doc_requirement_shortfall(
  p_doc_name            text,
  p_n_matching          bigint,
  p_min_files           integer,
  p_max_files           integer,
  p_allowed_mime_types  text[]
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  select case
    when p_n_matching < p_min_files or (p_max_files is not null and p_n_matching > p_max_files)
      then p_doc_name || case
             when p_max_files is not null and p_n_matching > p_max_files
               then format(' (hay %s, máx. %s)', p_n_matching, p_max_files)
             when p_allowed_mime_types is not null
               then format(' (sólo %s)', array_to_string(p_allowed_mime_types, '/'))
             when p_min_files > 1
               then format(' (%s de %s)', p_n_matching, p_min_files)
             else ''
           end
  end
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. USA
-- ─────────────────────────────────────────────────────────────────────────────

-- La cuenta de documentos de UN tipo con UNA lista de formatos, la misma expresión del CTE
-- `doc_reqs` de la RPC (y de _vehicle_doc_requirement_counts). Existe para evaluar un requisito
-- que todavía no está en la tabla —el «¿cuántos quedarían fuera de regla?» de agregarlo o de
-- cambiarle la forma—, sin duplicar el criterio: un test compara el `count(...) filter (...)`.
CREATE OR REPLACE FUNCTION public._vehicle_doc_matching_count(
  p_vehicle_id          uuid,
  p_document_type_id    uuid,
  p_allowed_mime_types  text[]
)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    select count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (p_allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(p_allowed_mime_types))
           )
      from public.vehicle_documents vd
     where vd.vehicle_id = p_vehicle_id
       and vd.document_type_id = p_document_type_id
$$;

-- Lo que le falta al vehículo para cumplir su fase ACTUAL: las etiquetas de los datos y los
-- documentos (con su detalle) de los requisitos bloqueantes sin cumplir. Sin gate: es interna, la
-- llama el lector. Una fila (arreglos vacíos) si está en regla; ninguna si el vehículo no está
-- vivo (papelera o borrado) o no tiene fase. El orden es el del mensaje de la RPC (documentos por
-- nombre, datos por etiqueta).
CREATE OR REPLACE FUNCTION public._vehicle_out_of_rule_missing(p_vehicle_id uuid)
RETURNS TABLE (missing_fields text[], missing_docs text[])
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select
    coalesce((
      select array_agg(cat.label order by cat.label)
        from public.vehicle_state_requirements req
        join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v.current_state_id
         and req.is_blocking
         and req.kind = 'field'
         and not public._vehicle_field_is_set(v.id, req.field_key)
    ), '{}'::text[]),
    coalesce((
      select array_agg(
               public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types)
               order by dc.doc_name)
        from public._vehicle_doc_requirement_counts(v.id, v.current_state_id) dc
       where public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types) is not null
    ), '{}'::text[])
    from public.vehicles v
   where v.id = p_vehicle_id
     and v.deleted_at is null
     and v.current_state_id is not null
$$;

-- ¿El vehículo NO cumpliría este requisito (existente o candidato)? NULL = lo cumple, o no se evalúa
-- (una clave fuera del catálogo, un tipo de documento que no existe); si no, la etiqueta como la
-- redacta la RPC. Es lo que usa el «cuántos quedarían fuera de regla».
CREATE OR REPLACE FUNCTION public._vehicle_requirement_unmet(
  p_vehicle_id          uuid,
  p_kind                text,
  p_field_key           text,
  p_document_type_id    uuid,
  p_min_files           integer,
  p_max_files           integer,
  p_allowed_mime_types  text[]
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select case p_kind
    when 'field' then (
      select cat.label
        from public._vehicle_state_requirement_fields() cat
       where cat.field_key = p_field_key
         and not public._vehicle_field_is_set(p_vehicle_id, p_field_key)
    )
    when 'document' then (
      select public._doc_requirement_shortfall(
               dt.name,
               public._vehicle_doc_matching_count(p_vehicle_id, dt.id, p_allowed_mime_types),
               p_min_files, p_max_files, p_allowed_mime_types)
        from public.document_types dt
       where dt.id = p_document_type_id
    )
  end
$$;

-- Los vehículos fuera de regla que quien mira puede ver, por fase. p_state_id NULL = todas las
-- fases; p_vehicle_ids NULL = todos (la ficha pasa un solo id). p_limit acota las filas POR FASE
-- (el inspector muestra unas pocas y dice cuántas hay: `total` es la cuenta de la fase entera, antes
-- del límite). SECURITY DEFINER; gate por vehículo: can_access_vehicle_logistics. No lee ni
-- nombra vehículos en la papelera.
CREATE OR REPLACE FUNCTION public.vehicle_out_of_rule(
  p_state_id     uuid     DEFAULT NULL,
  p_vehicle_ids  uuid[]   DEFAULT NULL,
  p_limit        integer  DEFAULT NULL
)
RETURNS TABLE (
  state_id        uuid,
  vehicle_id      uuid,
  vehicle_name    text,
  lot             text,
  missing_fields  text[],
  missing_docs    text[],
  total           bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  return query
  with visible as materialized (
    select v.id as vid, v.name as vname, v.lot as vlot, v.current_state_id as sid
      from public.vehicles v
     where v.deleted_at is null
       and v.current_state_id is not null
       and (p_state_id is null or v.current_state_id = p_state_id)
       and (p_vehicle_ids is null or v.id = any (p_vehicle_ids))
       and exists (
         select 1
           from public.vehicle_state_requirements req
          where req.state_id = v.current_state_id
            and req.is_blocking
            and req.kind in ('field', 'document'))
       and public.can_access_vehicle_logistics(v.id)
  ), evaluated as (
    select vis.sid, vis.vid, vis.vname, vis.vlot, o.missing_fields as mf, o.missing_docs as md
      from visible vis
     cross join lateral public._vehicle_out_of_rule_missing(vis.vid) o
     where cardinality(o.missing_fields) > 0 or cardinality(o.missing_docs) > 0
  ), ranked as (
    select e.*,
           count(*) over (partition by e.sid) as tot,
           row_number() over (partition by e.sid order by e.vname, e.vlot, e.vid) as rn
      from evaluated e
  )
  select r.sid, r.vid, r.vname, r.vlot, r.mf, r.md, r.tot
    from ranked r
   where p_limit is null or r.rn <= p_limit
   order by r.sid, r.rn;
end;
$$;

-- «¿Cuántos quedarían fuera de regla?» si la fase p_state_id pidiera este requisito de forma
-- bloqueante: de los vehículos que quien mira puede ver en esa fase (`checked`), cuántos NO lo
-- cumplen (`unmet`). Sirve para un requisito existente que se va a volver bloqueante o a cambiar de
-- forma, y para uno que todavía no existe (el que se está por agregar): los parámetros son los de
-- la fila, o los candidatos. Siempre una fila. Mismo gate que vehicle_out_of_rule.
CREATE OR REPLACE FUNCTION public.vehicle_requirement_impact(
  p_state_id            uuid,
  p_kind                text,
  p_field_key           text     DEFAULT NULL,
  p_document_type_id    uuid     DEFAULT NULL,
  p_min_files           integer  DEFAULT 1,
  p_max_files           integer  DEFAULT NULL,
  p_allowed_mime_types  text[]   DEFAULT NULL
)
RETURNS TABLE (checked bigint, unmet bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if p_kind is distinct from 'field' and p_kind is distinct from 'document' then
    raise exception 'El requisito tiene que ser de dato o de documento.'
      using errcode = '22023';
  end if;

  return query
  select count(*)::bigint,
         (count(*) filter (
            where public._vehicle_requirement_unmet(
                    v.id, p_kind, p_field_key, p_document_type_id,
                    p_min_files, p_max_files, p_allowed_mime_types) is not null))::bigint
    from public.vehicles v
   where v.current_state_id = p_state_id
     and v.deleted_at is null
     and public.can_access_vehicle_logistics(v.id);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. China
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public._china_unit_doc_matching_count(
  p_unit_id             uuid,
  p_document_type_id    uuid,
  p_allowed_mime_types  text[]
)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    select count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (p_allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(p_allowed_mime_types))
           )
      from public.china_unit_documents pd
     where pd.unit_id = p_unit_id
       and pd.document_type_id = p_document_type_id
$$;

CREATE OR REPLACE FUNCTION public._china_unit_out_of_rule_missing(p_unit_id uuid)
RETURNS TABLE (missing_fields text[], missing_docs text[])
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select
    coalesce((
      select array_agg(cat.label order by cat.label)
        from public.china_unit_state_requirements req
        join public._china_unit_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = u.current_state_id
         and req.is_blocking
         and req.kind = 'field'
         and not public._china_unit_field_is_set(u.id, req.field_key)
    ), '{}'::text[]),
    coalesce((
      select array_agg(
               public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types)
               order by dc.doc_name)
        from public._china_unit_doc_requirement_counts(u.id, u.current_state_id) dc
       where public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types) is not null
    ), '{}'::text[])
    from public.china_units u
   where u.id = p_unit_id
     and u.current_state_id is not null
$$;

CREATE OR REPLACE FUNCTION public._china_unit_requirement_unmet(
  p_unit_id             uuid,
  p_kind                text,
  p_field_key           text,
  p_document_type_id    uuid,
  p_min_files           integer,
  p_max_files           integer,
  p_allowed_mime_types  text[]
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select case p_kind
    when 'field' then (
      select cat.label
        from public._china_unit_state_requirement_fields() cat
       where cat.field_key = p_field_key
         and not public._china_unit_field_is_set(p_unit_id, p_field_key)
    )
    when 'document' then (
      select public._doc_requirement_shortfall(
               dt.name,
               public._china_unit_doc_matching_count(p_unit_id, dt.id, p_allowed_mime_types),
               p_min_files, p_max_files, p_allowed_mime_types)
        from public.china_document_types dt
       where dt.id = p_document_type_id
    )
  end
$$;

-- Gate: china.unit.read (la de china_units, china_unit_transport y china_unit_documents). Sin ella,
-- ninguna fila.
CREATE OR REPLACE FUNCTION public.china_unit_out_of_rule(
  p_state_id  uuid     DEFAULT NULL,
  p_unit_ids  uuid[]   DEFAULT NULL,
  p_limit     integer  DEFAULT NULL
)
RETURNS TABLE (
  state_id        uuid,
  unit_id         uuid,
  model_label     text,
  vin             text,
  missing_fields  text[],
  missing_docs    text[],
  total           bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if not public.has_permission('china.unit.read') then
    return;
  end if;

  return query
  with evaluated as (
    select u.current_state_id as sid, u.id as uid, u.model_label as ulabel, u.vin as uvin,
           o.missing_fields as mf, o.missing_docs as md
      from public.china_units u
     cross join lateral public._china_unit_out_of_rule_missing(u.id) o
     where u.current_state_id is not null
       and (p_state_id is null or u.current_state_id = p_state_id)
       and (p_unit_ids is null or u.id = any (p_unit_ids))
       and exists (
         select 1
           from public.china_unit_state_requirements req
          where req.state_id = u.current_state_id
            and req.is_blocking
            and req.kind in ('field', 'document'))
       and (cardinality(o.missing_fields) > 0 or cardinality(o.missing_docs) > 0)
  ), ranked as (
    select e.*,
           count(*) over (partition by e.sid) as tot,
           row_number() over (partition by e.sid order by e.ulabel, e.uvin, e.uid) as rn
      from evaluated e
  )
  select r.sid, r.uid, r.ulabel, r.uvin, r.mf, r.md, r.tot
    from ranked r
   where p_limit is null or r.rn <= p_limit
   order by r.sid, r.rn;
end;
$$;

CREATE OR REPLACE FUNCTION public.china_unit_requirement_impact(
  p_state_id            uuid,
  p_kind                text,
  p_field_key           text     DEFAULT NULL,
  p_document_type_id    uuid     DEFAULT NULL,
  p_min_files           integer  DEFAULT 1,
  p_max_files           integer  DEFAULT NULL,
  p_allowed_mime_types  text[]   DEFAULT NULL
)
RETURNS TABLE (checked bigint, unmet bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if p_kind is distinct from 'field' and p_kind is distinct from 'document' then
    raise exception 'El requisito tiene que ser de dato o de documento.'
      using errcode = '22023';
  end if;
  if not public.has_permission('china.unit.read') then
    return query select 0::bigint, 0::bigint;
    return;
  end if;

  return query
  select count(*)::bigint,
         (count(*) filter (
            where public._china_unit_requirement_unmet(
                    u.id, p_kind, p_field_key, p_document_type_id,
                    p_min_files, p_max_files, p_allowed_mime_types) is not null))::bigint
    from public.china_units u
   where u.current_state_id = p_state_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Repuestos
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public._part_item_doc_matching_count(
  p_item_id             uuid,
  p_document_type_id    uuid,
  p_allowed_mime_types  text[]
)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    select count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (p_allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(p_allowed_mime_types))
           )
      from public.part_item_documents pd
     where pd.item_id = p_item_id
       and pd.document_type_id = p_document_type_id
$$;

-- Sólo los datos `item.*` (los `project.*` son hechos de otras tablas) y sólo un repuesto que no
-- está en stock: las exclusiones de H2.
CREATE OR REPLACE FUNCTION public._part_item_out_of_rule_missing(p_item_id uuid)
RETURNS TABLE (missing_fields text[], missing_docs text[])
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select
    coalesce((
      select array_agg(cat.label order by cat.label)
        from public.part_state_requirements req
        join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = i.current_state_id
         and req.is_blocking
         and req.kind = 'field'
         and left(req.field_key, 5) = 'item.'
         and not public._part_item_field_is_set(i.id, req.field_key)
    ), '{}'::text[]),
    coalesce((
      select array_agg(
               public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types)
               order by dc.doc_name)
        from public._part_item_doc_requirement_counts(i.id, i.current_state_id) dc
       where public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types) is not null
    ), '{}'::text[])
    from public.part_items i
   where i.id = p_item_id
     and i.surplus_at is null
     and i.current_state_id is not null
$$;

CREATE OR REPLACE FUNCTION public._part_item_requirement_unmet(
  p_item_id             uuid,
  p_kind                text,
  p_field_key           text,
  p_document_type_id    uuid,
  p_min_files           integer,
  p_max_files           integer,
  p_allowed_mime_types  text[]
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select case p_kind
    when 'field' then (
      select cat.label
        from public._part_state_requirement_fields() cat
       where cat.field_key = p_field_key
         and left(cat.field_key, 5) = 'item.'
         and not public._part_item_field_is_set(p_item_id, p_field_key)
    )
    when 'document' then (
      select public._doc_requirement_shortfall(
               dt.name,
               public._part_item_doc_matching_count(p_item_id, dt.id, p_allowed_mime_types),
               p_min_files, p_max_files, p_allowed_mime_types)
        from public.part_document_types dt
       where dt.id = p_document_type_id
    )
  end
$$;

-- Gate: parts.project.read (la de part_items y part_item_documents). Sin ella, ninguna fila.
CREATE OR REPLACE FUNCTION public.part_item_out_of_rule(
  p_state_id  uuid     DEFAULT NULL,
  p_item_ids  uuid[]   DEFAULT NULL,
  p_limit     integer  DEFAULT NULL
)
RETURNS TABLE (
  state_id        uuid,
  item_id         uuid,
  project_id      uuid,
  description     text,
  missing_fields  text[],
  missing_docs    text[],
  total           bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if not public.has_permission('parts.project.read') then
    return;
  end if;

  return query
  with evaluated as (
    select i.current_state_id as sid, i.id as iid, i.project_id as pid, i.description as idesc,
           o.missing_fields as mf, o.missing_docs as md
      from public.part_items i
     cross join lateral public._part_item_out_of_rule_missing(i.id) o
     where i.surplus_at is null
       and i.current_state_id is not null
       and (p_state_id is null or i.current_state_id = p_state_id)
       and (p_item_ids is null or i.id = any (p_item_ids))
       and exists (
         select 1
           from public.part_state_requirements req
          where req.state_id = i.current_state_id
            and req.is_blocking
            and req.kind in ('field', 'document'))
       and (cardinality(o.missing_fields) > 0 or cardinality(o.missing_docs) > 0)
  ), ranked as (
    select e.*,
           count(*) over (partition by e.sid) as tot,
           row_number() over (partition by e.sid order by e.idesc, e.iid) as rn
      from evaluated e
  )
  select r.sid, r.iid, r.pid, r.idesc, r.mf, r.md, r.tot
    from ranked r
   where p_limit is null or r.rn <= p_limit
   order by r.sid, r.rn;
end;
$$;

CREATE OR REPLACE FUNCTION public.part_item_requirement_impact(
  p_state_id            uuid,
  p_kind                text,
  p_field_key           text     DEFAULT NULL,
  p_document_type_id    uuid     DEFAULT NULL,
  p_min_files           integer  DEFAULT 1,
  p_max_files           integer  DEFAULT NULL,
  p_allowed_mime_types  text[]   DEFAULT NULL
)
RETURNS TABLE (checked bigint, unmet bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if p_kind is distinct from 'field' and p_kind is distinct from 'document' then
    raise exception 'El requisito tiene que ser de dato o de documento.'
      using errcode = '22023';
  end if;
  if not public.has_permission('parts.project.read') then
    return query select 0::bigint, 0::bigint;
    return;
  end if;

  return query
  select count(*)::bigint,
         (count(*) filter (
            where public._part_item_requirement_unmet(
                    i.id, p_kind, p_field_key, p_document_type_id,
                    p_min_files, p_max_files, p_allowed_mime_types) is not null))::bigint
    from public.part_items i
   where i.current_state_id = p_state_id
     and i.surplus_at is null;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Comentarios, dueño y ACL
-- ─────────────────────────────────────────────────────────────────────────────

COMMENT ON FUNCTION public._doc_requirement_shortfall(text, bigint, integer, integer, text[]) IS
  'H3: el criterio de falta de un documento de las tres RPC de cambio de fase —menos de min_files o más de max_files— con el detalle que redactan (tope excedido, formato, cantidad). NULL = el requisito se cumple. Puro. Un test compara su texto con el de las tres RPC.';
COMMENT ON FUNCTION public._vehicle_doc_matching_count(uuid, uuid, text[]) IS
  'H3: la cuenta de documentos aprobados y vivos de UN tipo y UNA lista de formatos de un vehículo: la expresión del CTE doc_reqs de change_vehicle_state, para evaluar un requisito que todavía no está en la tabla. Interna.';
COMMENT ON FUNCTION public._china_unit_doc_matching_count(uuid, uuid, text[]) IS
  'H3: la cuenta de documentos aprobados y vivos de UN tipo y UNA lista de formatos de una unidad China: la expresión del CTE doc_reqs de change_china_unit_state. Interna.';
COMMENT ON FUNCTION public._part_item_doc_matching_count(uuid, uuid, text[]) IS
  'H3: la cuenta de documentos aprobados y vivos de UN tipo y UNA lista de formatos de un repuesto: la expresión del CTE doc_reqs de change_part_item_state. Interna.';
COMMENT ON FUNCTION public._vehicle_out_of_rule_missing(uuid) IS
  'H3: las etiquetas de los datos y los documentos de los requisitos bloqueantes de la fase ACTUAL que el vehículo no cumple, con LOS MISMOS evaluadores que change_vehicle_state (_vehicle_field_is_set y la cuenta de H2). Sin gate: interna, sin EXECUTE para authenticated. Ninguna fila si el vehículo no está vivo.';
COMMENT ON FUNCTION public._china_unit_out_of_rule_missing(uuid) IS
  'H3: las etiquetas de los datos y los documentos de los requisitos bloqueantes de la fase ACTUAL que la unidad no cumple, con LOS MISMOS evaluadores que change_china_unit_state. Sin gate: interna, sin EXECUTE para authenticated.';
COMMENT ON FUNCTION public._part_item_out_of_rule_missing(uuid) IS
  'H3: las etiquetas de los datos item.* y los documentos de los requisitos bloqueantes de la fase ACTUAL que el repuesto no cumple, con LOS MISMOS evaluadores que change_part_item_state. Los project.* y un repuesto en stock no se evalúan (las exclusiones de H2). Sin gate: interna, sin EXECUTE para authenticated.';
COMMENT ON FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) IS
  'H3: ¿el vehículo NO cumpliría este requisito (existente o candidato)? NULL = lo cumple o no se evalúa; si no, su etiqueta como la redacta la RPC. Interna.';
COMMENT ON FUNCTION public._china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) IS
  'H3: ¿la unidad NO cumpliría este requisito (existente o candidato)? NULL = lo cumple o no se evalúa. Interna.';
COMMENT ON FUNCTION public._part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) IS
  'H3: ¿el repuesto NO cumpliría este requisito (existente o candidato)? NULL = lo cumple o no se evalúa (un project.* no se evalúa). Interna.';
COMMENT ON FUNCTION public.vehicle_out_of_rule(uuid, uuid[], integer) IS
  'H3: los vehículos fuera de regla —en una fase sin cumplir lo que ésta pide de forma bloqueante, con el evaluador de change_vehicle_state— que quien mira puede ver, por fase: qué dato o documento les falta. p_state_id NULL = todas las fases; p_vehicle_ids NULL = todos; p_limit = filas por fase (total es la cuenta de la fase entera). Sin las esperas (H10), sin la papelera. SECURITY DEFINER; gate POR VEHÍCULO: can_access_vehicle_logistics (la política de vehicle_transport y vehicle_documents): sin él, ni la fila ni la cuenta. Devuelve nombres y etiquetas, nunca un valor.';
COMMENT ON FUNCTION public.china_unit_out_of_rule(uuid, uuid[], integer) IS
  'H3: las unidades China fuera de regla que quien mira puede ver, por fase (mismo contrato que vehicle_out_of_rule). SECURITY DEFINER; gate: china.unit.read; sin ella, ninguna fila.';
COMMENT ON FUNCTION public.part_item_out_of_rule(uuid, uuid[], integer) IS
  'H3: los repuestos fuera de regla que quien mira puede ver, por fase (mismo contrato que vehicle_out_of_rule). Sin los project.* ni los repuestos en stock. SECURITY DEFINER; gate: parts.project.read; sin ella, ninguna fila.';
COMMENT ON FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) IS
  'H3: de los vehículos que quien mira puede ver en la fase p_state_id (checked), cuántos NO cumplirían este requisito si la fase lo pidiera de forma bloqueante (unmet). Para un requisito existente que se vuelve bloqueante o cambia de forma, o uno que se va a agregar. Siempre una fila. SECURITY DEFINER; mismo gate que vehicle_out_of_rule.';
COMMENT ON FUNCTION public.china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) IS
  'H3: el equivalente de vehicle_requirement_impact para una fase de China. Gate: china.unit.read (sin ella, 0 de 0).';
COMMENT ON FUNCTION public.part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) IS
  'H3: el equivalente de vehicle_requirement_impact para una fase de Repuestos (sin project.* ni stock). Gate: parts.project.read (sin ella, 0 de 0).';

ALTER FUNCTION public._doc_requirement_shortfall(text, bigint, integer, integer, text[]) OWNER TO postgres;
ALTER FUNCTION public._vehicle_doc_matching_count(uuid, uuid, text[]) OWNER TO postgres;
ALTER FUNCTION public._china_unit_doc_matching_count(uuid, uuid, text[]) OWNER TO postgres;
ALTER FUNCTION public._part_item_doc_matching_count(uuid, uuid, text[]) OWNER TO postgres;
ALTER FUNCTION public._vehicle_out_of_rule_missing(uuid) OWNER TO postgres;
ALTER FUNCTION public._china_unit_out_of_rule_missing(uuid) OWNER TO postgres;
ALTER FUNCTION public._part_item_out_of_rule_missing(uuid) OWNER TO postgres;
ALTER FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) OWNER TO postgres;
ALTER FUNCTION public._china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) OWNER TO postgres;
ALTER FUNCTION public._part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) OWNER TO postgres;
ALTER FUNCTION public.vehicle_out_of_rule(uuid, uuid[], integer) OWNER TO postgres;
ALTER FUNCTION public.china_unit_out_of_rule(uuid, uuid[], integer) OWNER TO postgres;
ALTER FUNCTION public.part_item_out_of_rule(uuid, uuid[], integer) OWNER TO postgres;
ALTER FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) OWNER TO postgres;
ALTER FUNCTION public.china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) OWNER TO postgres;
ALTER FUNCTION public.part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) OWNER TO postgres;

-- Las diez internas no las llama la API: ni anon ni authenticated (una `_x_unmet` suelta sería un
-- oráculo de datos de entidades que quien llama quizá no ve).
REVOKE ALL ON FUNCTION public._doc_requirement_shortfall(text, bigint, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._doc_requirement_shortfall(text, bigint, integer, integer, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._doc_requirement_shortfall(text, bigint, integer, integer, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._doc_requirement_shortfall(text, bigint, integer, integer, text[]) TO service_role;
REVOKE ALL ON FUNCTION public._vehicle_doc_matching_count(uuid, uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_doc_matching_count(uuid, uuid, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_doc_matching_count(uuid, uuid, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_doc_matching_count(uuid, uuid, text[]) TO service_role;
REVOKE ALL ON FUNCTION public._china_unit_doc_matching_count(uuid, uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._china_unit_doc_matching_count(uuid, uuid, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._china_unit_doc_matching_count(uuid, uuid, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._china_unit_doc_matching_count(uuid, uuid, text[]) TO service_role;
REVOKE ALL ON FUNCTION public._part_item_doc_matching_count(uuid, uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_item_doc_matching_count(uuid, uuid, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._part_item_doc_matching_count(uuid, uuid, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._part_item_doc_matching_count(uuid, uuid, text[]) TO service_role;
REVOKE ALL ON FUNCTION public._vehicle_out_of_rule_missing(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_out_of_rule_missing(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_out_of_rule_missing(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_out_of_rule_missing(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._china_unit_out_of_rule_missing(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._china_unit_out_of_rule_missing(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._china_unit_out_of_rule_missing(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._china_unit_out_of_rule_missing(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._part_item_out_of_rule_missing(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_item_out_of_rule_missing(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._part_item_out_of_rule_missing(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._part_item_out_of_rule_missing(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) TO service_role;
REVOKE ALL ON FUNCTION public._china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._china_unit_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) TO service_role;
REVOKE ALL ON FUNCTION public._part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM anon;
REVOKE ALL ON FUNCTION public._part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) FROM authenticated;
GRANT ALL ON FUNCTION public._part_item_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]) TO service_role;

-- Los seis lectores sí los llama quien mira (authenticated), nunca anon: su gate está en el cuerpo.
REVOKE ALL ON FUNCTION public.vehicle_out_of_rule(uuid, uuid[], integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_out_of_rule(uuid, uuid[], integer) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_out_of_rule(uuid, uuid[], integer) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_out_of_rule(uuid, uuid[], integer) TO service_role;
REVOKE ALL ON FUNCTION public.china_unit_out_of_rule(uuid, uuid[], integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.china_unit_out_of_rule(uuid, uuid[], integer) FROM anon;
GRANT ALL ON FUNCTION public.china_unit_out_of_rule(uuid, uuid[], integer) TO authenticated;
GRANT ALL ON FUNCTION public.china_unit_out_of_rule(uuid, uuid[], integer) TO service_role;
REVOKE ALL ON FUNCTION public.part_item_out_of_rule(uuid, uuid[], integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.part_item_out_of_rule(uuid, uuid[], integer) FROM anon;
GRANT ALL ON FUNCTION public.part_item_out_of_rule(uuid, uuid[], integer) TO authenticated;
GRANT ALL ON FUNCTION public.part_item_out_of_rule(uuid, uuid[], integer) TO service_role;
REVOKE ALL ON FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) TO service_role;
REVOKE ALL ON FUNCTION public.china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) FROM anon;
GRANT ALL ON FUNCTION public.china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) TO authenticated;
GRANT ALL ON FUNCTION public.china_unit_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) TO service_role;
REVOKE ALL ON FUNCTION public.part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) FROM anon;
GRANT ALL ON FUNCTION public.part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) TO authenticated;
GRANT ALL ON FUNCTION public.part_item_requirement_impact(uuid, text, text, uuid, integer, integer, text[]) TO service_role;

COMMIT;
