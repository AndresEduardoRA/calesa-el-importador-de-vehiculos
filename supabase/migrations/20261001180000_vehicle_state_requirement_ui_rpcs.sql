-- =============================================================================
-- 20261001180000 — UI de requisitos: add_state_requirement admite kind/
--                   field_key/min_files/max_files/allowed_mime_types; RPC
--                   nueva para editar la forma de un requisito documental.
-- -----------------------------------------------------------------------------
-- A6 de docs/repuestos-y-flujos.md (§2.1, §2.4, §2.5, §12). A5a (20261001150000)
-- y A5b (20261001160000/170000) dejaron el schema, el trigger de validación y
-- change_vehicle_state() evaluando de verdad cantidad/formato/dato — pero
-- nadie podía CREAR una fila kind = 'field' ni fijar min_files/max_files/
-- allowed_mime_types desde la API: add_state_requirement seguía exigiendo
-- document_type_id no nulo (ver el comentario de 20261001150000 §4, que deja
-- esto anotado a propósito). Esta migración cierra eso.
--
-- NO HAY VALOR NUEVO DE log_action: state_requirement_created/updated/deleted
-- ya existen desde 20260907140000 y ya auditan kind = 'field' correctamente
-- desde A5a (set_state_requirement_blocking/remove_state_requirement).
--
-- POR QUÉ DROP + CREATE PARA add_state_requirement. La firma vigente
-- (20260907150000:149-154) es (uuid, uuid, boolean, text) y nunca se
-- redefinió. Agregar parámetros con CREATE OR REPLACE crearía una SEGUNDA
-- función (Postgres distingue sobrecargas por lista de tipos) y dejaría
-- ambigua una llamada con los 4 argumentos de siempre. DROP explícito
-- primero, mismo motivo que ya usó update_vehicle_state en la migración
-- original de esta familia de RPCs.
--
-- set_state_requirement_shape es RPC nueva, no una ampliación de
-- set_state_requirement_blocking: edita min_files/max_files/allowed_mime_types
-- (la "forma" de un requisito documental), nunca is_blocking. Reemplazo
-- completo de los tres juntos — max_files y allowed_mime_types tienen NULL
-- como valor de negocio legítimo ("sin tope"/"lo que acepte el bucket"), así
-- que NULL no puede servir de sentinela de "no tocar este campo".
--
-- No se permite editar kind, document_type_id ni field_key de un requisito ya
-- creado: para cambiar el tipo o el dato pedido hay que quitar y volver a
-- crear (misma limitación que ya existe hoy para document_type_id).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. add_state_requirement — nueva firma
-- -----------------------------------------------------------------------------

DROP FUNCTION IF EXISTS "public"."add_state_requirement"("uuid", "uuid", boolean, "text");

CREATE OR REPLACE FUNCTION "public"."add_state_requirement"(
  "p_state_id" "uuid",
  "p_kind" "text" DEFAULT 'document'::"text",
  "p_document_type_id" "uuid" DEFAULT NULL::"uuid",
  "p_field_key" "text" DEFAULT NULL::"text",
  "p_is_blocking" boolean DEFAULT false,
  "p_notes" "text" DEFAULT NULL::"text",
  "p_min_files" integer DEFAULT 1,
  "p_max_files" integer DEFAULT NULL::integer,
  "p_allowed_mime_types" "text"[] DEFAULT NULL::"text"[]
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state_name text;
  v_doc_name   text;  -- nombre de documento O etiqueta de dato, según kind
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_doc_id     uuid;
  v_field_key  text;
  v_min_files  integer := coalesce(p_min_files, 1);
  v_max_files  integer := p_max_files;
  v_mimes      text[]  := p_allowed_mime_types;
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  if p_kind not in ('document', 'field') then
    raise exception 'El tipo de requisito tiene que ser "document" o "field".'
      using errcode = '22023';
  end if;

  select name into v_state_name from public.vehicle_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  if p_kind = 'document' then
    v_doc_id    := p_document_type_id;
    v_field_key := null;

    if v_doc_id is null then
      raise exception 'Elegí qué documento pide este requisito.'
        using errcode = '23502';
    end if;

    select name into v_doc_name from public.document_types where id = v_doc_id;
    if not found then
      raise exception 'El tipo de documento % no existe.', v_doc_id
        using errcode = '23503';
    end if;

    if v_min_files < 1 then
      raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
    end if;
    if v_max_files is not null and v_max_files < v_min_files then
      raise exception 'El máximo no puede ser menor que el mínimo.'
        using errcode = '23514';
    end if;
    if v_mimes is not null and cardinality(v_mimes) = 0 then
      raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
        using errcode = '23514';
    end if;

    -- Un mismo tipo dos veces en la misma fase rompe el medidor
    -- aprobados/esperados (§C.3 regla 2, comentario original de esta RPC).
    if exists (select 1 from public.vehicle_state_requirements
                where state_id = p_state_id and document_type_id = v_doc_id) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;
  else
    v_doc_id    := null;
    v_field_key := p_field_key;

    if v_field_key is null then
      raise exception 'Elegí qué dato pide este requisito.' using errcode = '23502';
    end if;

    select label into v_doc_name from public._vehicle_state_requirement_fields()
     where field_key = v_field_key;
    if not found then
      raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo de vehículos.', v_field_key
        using errcode = '23514';
    end if;

    if exists (select 1 from public.vehicle_state_requirements
                where state_id = p_state_id and field_key = v_field_key) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;

    -- Un dato no tiene cantidad ni formato: siempre la forma de siempre.
    v_min_files := 1;
    v_max_files := null;
    v_mimes     := null;
  end if;

  insert into public.vehicle_state_requirements
    (state_id, kind, document_type_id, field_key, is_blocking, notes,
     min_files, max_files, allowed_mime_types, created_by)
  values
    (p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,
     v_min_files, v_max_files, v_mimes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'vehicle_state_requirements', v_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', p_kind,
       'document_type_id', v_doc_id,
       'document_type_name', case when p_kind = 'document' then v_doc_name end,
       'field_key', v_field_key,
       'field_label', case when p_kind = 'field' then v_doc_name end,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes,
       'min_files', v_min_files, 'max_files', v_max_files,
       'allowed_mime_types', v_mimes));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) IS 'Agrega un vehicle_state_requirements de documento o de dato y audita state_requirement_created con nombre legible (nunca NULL). Valida kind, el identificador exigido por kind, min_files <= max_files, allowed_mime_types no vacío y duplicado (por document_type_id o por field_key según kind) con mensajes legibles antes de depender del CHECK/UNIQUE crudo. El trigger enforce_vehicle_state_requirement_shape() revalida field_key y el subconjunto del bucket igual. Gate: has_permission(logistics.state_config.write). A6, docs/repuestos-y-flujos.md §2.1, §2.4.';

REVOKE ALL ON FUNCTION "public"."add_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) FROM "anon";
GRANT ALL ON FUNCTION "public"."add_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_state_requirement"(
  "uuid", "text", "uuid", "text", boolean, "text", integer, integer, "text"[]
) TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. set_state_requirement_shape — RPC nueva para editar cantidad/formato
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."set_state_requirement_shape"(
  "p_id" "uuid",
  "p_min_files" integer,
  "p_max_files" integer DEFAULT NULL::integer,
  "p_allowed_mime_types" "text"[] DEFAULT NULL::"text"[]
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
  v_min_files  integer := coalesce(p_min_files, 1);
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.kind <> 'document' then
    raise exception 'Este requisito pide un dato, no un documento: no tiene cantidad ni formato para editar.'
      using errcode = '22023';
  end if;

  if v_min_files < 1 then
    raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
  end if;
  if p_max_files is not null and p_max_files < v_min_files then
    raise exception 'El máximo no puede ser menor que el mínimo.' using errcode = '23514';
  end if;
  if p_allowed_mime_types is not null and cardinality(p_allowed_mime_types) = 0 then
    raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
      using errcode = '23514';
  end if;

  if v_old.min_files = v_min_files
     and v_old.max_files is not distinct from p_max_files
     and v_old.allowed_mime_types is not distinct from p_allowed_mime_types then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;
  select name into v_doc_name   from public.document_types where id = v_old.document_type_id;

  update public.vehicle_state_requirements
     set min_files = v_min_files,
         max_files = p_max_files,
         allowed_mime_types = p_allowed_mime_types
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),
       'min_files', v_old.min_files, 'max_files', v_old.max_files,
       'allowed_mime_types', v_old.allowed_mime_types),
     jsonb_build_object(
       'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),
       'min_files', v_min_files, 'max_files', p_max_files,
       'allowed_mime_types', p_allowed_mime_types));
end;
$$;

ALTER FUNCTION "public"."set_state_requirement_shape"("uuid", integer, integer, "text"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_state_requirement_shape"("uuid", integer, integer, "text"[]) IS 'Reemplaza min_files/max_files/allowed_mime_types de un requisito kind = document ya creado y audita state_requirement_updated. Reemplazo completo, no patch parcial: NULL es un valor real para max_files/allowed_mime_types, no "no tocar". Rechaza editar un requisito kind = field (22023). No afecta a los vehículos ya dentro de la fase: change_vehicle_state() sólo evalúa al entrar. Gate: has_permission(logistics.state_config.write). A6, docs/repuestos-y-flujos.md §2.1, §2.2, §12.';

REVOKE ALL ON FUNCTION "public"."set_state_requirement_shape"("uuid", integer, integer, "text"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_state_requirement_shape"("uuid", integer, integer, "text"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_state_requirement_shape"("uuid", integer, integer, "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_state_requirement_shape"("uuid", integer, integer, "text"[]) TO "service_role";

COMMIT;
