-- =============================================================================
-- 20260907150000 — Configuración de fases: requisitos, renombre de tipo de
--                  documento, y bloqueo optimista al editar una fase
-- -----------------------------------------------------------------------------
-- Implementa la fase G2 de docs/logistica-redesign-v2.md §D y §B.9.
--
-- CONSUME LOS CUATRO VALORES QUE 20260907140000 AGREGÓ AL ENUM. Ese archivo los
-- dejó sembrados sin consumidor a propósito (ALTER TYPE … ADD VALUE no se puede
-- usar en la misma transacción que lo define). Acá se estrenan los cuatro:
-- state_requirement_created / _updated / _deleted y document_type_updated.
--
-- MISMA RAZÓN QUE EN G1 PARA QUE ESTO SEA SQL Y NO TYPESCRIPT: la policy
-- "audit_logs: nadie inserta directo" (WITH CHECK (false)) rechaza cualquier
-- insert del rol `authenticated`. Auditar desde una server action es imposible.
--
-- LOS GATES NO SON TODOS EL MISMO, Y ESO ES DELIBERADO
--
--   · Requisitos → has_permission('logistics.state_config.write'), que es
--     EXACTAMENTE lo que exige la policy "vehicle_state_requirements: gestionar".
--     Sólo `owner` la tiene.
--   · Renombre de tipo de documento → has_permission('logistics.catalog.write'),
--     que es lo que exige "document_types: gestionar". La tienen owner Y admin.
--
--   La pantalla es más estricta que la BD a propósito: esconde TODA la
--   superficie de escritura salvo que el usuario tenga state_config.write
--   (Decisión 3 del documento: el admin entra en solo lectura). Que un admin
--   tenga catalog.write y por lo tanto PODRÍA renombrar un tipo no cambia eso;
--   simplemente significa que si algún día la pantalla le abre el renombre, la
--   BD ya lo permite. La regla que no se rompe nunca es la inversa: no mostrar
--   un botón que la BD va a rechazar con 42501.
--
-- POR QUÉ update_vehicle_state SE DROPEA Y SE RECREA
--
--   Gana un parámetro, p_expected_updated_at, para bloqueo optimista. En
--   Postgres una lista de argumentos distinta es una función DISTINTA: un
--   CREATE OR REPLACE con un parámetro más dejaría DOS funciones y las llamadas
--   quedarían ambiguas. DROP + CREATE es la forma correcta.
--
--   El problema que resuelve es real y lo pide §D/G2: dos pestañas abiertas
--   sobre la misma fase. El inspector guarda en `onBlur`, así que la pestaña
--   vieja reenvía el valor que leyó al cargar y PISA en silencio lo que la otra
--   acaba de guardar. Con el guardia, la segunda escritura falla con 40001 y la
--   pantalla puede decir "esto cambió en otra pestaña, recargá" en vez de
--   perder el cambio sin avisar. NULL = sin chequeo, para no romper a ningún
--   otro llamante.
--
-- SOBRE sort_order DUPLICADO: no se rechaza acá. Un choque de orden es un
-- estado transitorio legítimo mientras alguien reordena la cadena, y abortar
-- dejaría a la pantalla sin forma de llegar al orden deseado. Se resuelve
-- donde corresponde: la lectura ordena por (sort_order, name, id) —orden TOTAL,
-- así la cadena nunca baila entre recargas— y la pantalla lo denuncia en la
-- franja "Revisar". Ver getFlujosData() y buildFlowChecks().
--
-- REVERSIÓN: DROP FUNCTION de las cinco. Ninguna tabla cambia.
-- =============================================================================


-- ── Edición de fase, ahora con bloqueo optimista ─────────────────────────────
DROP FUNCTION IF EXISTS "public"."update_vehicle_state"("uuid", "text", "text", boolean, boolean, integer);

CREATE OR REPLACE FUNCTION "public"."update_vehicle_state"(
  "p_id" "uuid",
  "p_name" "text" DEFAULT NULL::"text",
  "p_color" "text" DEFAULT NULL::"text",
  "p_is_initial" boolean DEFAULT NULL::boolean,
  "p_is_final" boolean DEFAULT NULL::boolean,
  "p_sort_order" integer DEFAULT NULL::integer,
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_name       text;
  v_color      text;
  v_is_initial boolean;
  v_is_final   boolean;
  v_sort_order integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if public.get_my_role() <> 'owner' then
    raise exception 'Sólo el dueño puede configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_states where id = p_id;
  if not found then
    raise exception 'El estado % no existe.', p_id using errcode = '23503';
  end if;

  -- Bloqueo optimista. 40001 = serialization_failure, que es lo que esto es:
  -- dos escrituras concurrentes sobre la misma fila y la segunda perdió.
  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = '40001';
  end if;

  -- El patch es parcial: NULL significa "no lo toques", no "ponelo en NULL".
  v_name       := coalesce(nullif(btrim(coalesce(p_name, '')), ''), v_old.name);
  v_color      := coalesce(nullif(btrim(coalesce(p_color, '')), ''), v_old.color);
  v_is_initial := coalesce(p_is_initial, v_old.is_initial);
  v_is_final   := coalesce(p_is_final, v_old.is_final);
  v_sort_order := coalesce(p_sort_order, v_old.sort_order);

  -- Sin cambio real ⇒ sin fila de auditoría.
  if v_name = v_old.name
     and v_color = v_old.color
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_sort_order = v_old.sort_order then
    return;
  end if;

  update public.vehicle_states
     set name       = v_name,
         color      = v_color,
         is_initial = v_is_initial,
         is_final   = v_is_final,
         sort_order = v_sort_order,
         updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'vehicle_states', p_id,
     jsonb_build_object(
       'name', v_old.name, 'color', v_old.color,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'sort_order', v_old.sort_order),
     jsonb_build_object(
       'name', v_name, 'color', v_color,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'sort_order', v_sort_order));
end;
$$;

ALTER FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone) IS 'Edita un vehicle_states (patch parcial: NULL = no tocar) y audita state_updated con old_data/new_data del mismo juego de claves. p_expected_updated_at es bloqueo optimista: si no coincide con updated_at lanza 40001 en vez de pisar el cambio de otra pestana. NULL = sin chequeo. No audita si nada cambio. Gate: rol base owner.';


-- ── Alta de requisito documental ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."add_state_requirement"(
  "p_state_id" "uuid",
  "p_document_type_id" "uuid",
  "p_is_blocking" boolean DEFAULT false,
  "p_notes" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state_name text;
  v_doc_name   text;
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select name into v_state_name from public.vehicle_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select name into v_doc_name from public.document_types where id = p_document_type_id;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_document_type_id
      using errcode = '23503';
  end if;

  -- Un mismo tipo dos veces en la misma fase rompe el medidor
  -- aprobados/esperados: computeDocumentProgress itera por FILA, no por tipo,
  -- asi que sumaria 2/2 donde corresponde 1/1. Ver §C.3 regla 2.
  if exists (select 1 from public.vehicle_state_requirements
              where state_id = p_state_id and document_type_id = p_document_type_id) then
    raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
      using errcode = '23505';
  end if;

  insert into public.vehicle_state_requirements
    (state_id, document_type_id, is_blocking, notes, created_by)
  values
    (p_state_id, p_document_type_id, coalesce(p_is_blocking, false), v_notes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'vehicle_state_requirements', v_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'document_type_id', p_document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_state_requirement"("p_state_id" "uuid", "p_document_type_id" "uuid", "p_is_blocking" boolean, "p_notes" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_state_requirement"("p_state_id" "uuid", "p_document_type_id" "uuid", "p_is_blocking" boolean, "p_notes" "text") IS 'Agrega un vehicle_state_requirements y audita state_requirement_created. Rechaza el mismo tipo dos veces en la misma fase (rompe el medidor aprobados/esperados). El jsonb lleva los nombres ademas de los uuids porque /actividad no hace joins. Gate: has_permission(logistics.state_config.write).';


-- ── Cambio de `bloquea` / `solo avisa` ───────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."set_state_requirement_blocking"(
  "p_id" "uuid",
  "p_is_blocking" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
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

  if v_old.is_blocking = p_is_blocking then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;
  select name into v_doc_name   from public.document_types where id = v_old.document_type_id;

  update public.vehicle_state_requirements
     set is_blocking = p_is_blocking
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'is_blocking', v_old.is_blocking),
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'is_blocking', p_is_blocking));
end;
$$;

ALTER FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Cambia is_blocking de un requisito y audita state_requirement_updated. Es la operacion de mas riesgo de la pantalla: pasar a bloqueante hace que change_vehicle_state() rechace la entrada a la fase a todo vehiculo sin ese documento aprobado. old_data/new_data comparten claves para que el diff campo-por-campo de /actividad funcione. Gate: has_permission(logistics.state_config.write).';


-- ── Baja de requisito ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."remove_state_requirement"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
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

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;
  select name into v_doc_name   from public.document_types where id = v_old.document_type_id;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.vehicle_state_requirements where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_state_requirement"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") IS 'Borra un vehicle_state_requirements y audita state_requirement_deleted. El insert de auditoria va ANTES del delete. Gate: has_permission(logistics.state_config.write).';


-- ── Renombre del nombre visible de un tipo de documento ──────────────────────
CREATE OR REPLACE FUNCTION "public"."rename_document_type"(
  "p_id" "uuid",
  "p_name" "text"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old  record;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.'
      using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'El nombre del tipo de documento no puede estar vacío.'
      using errcode = '23514';
  end if;

  select * into v_old from public.document_types where id = p_id;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_id using errcode = '23503';
  end if;

  if v_name = v_old.name then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  -- El UNIQUE de la tabla ya lo impide; se chequea acá para devolver un mensaje
  -- en castellano en vez del texto crudo del constraint.
  if exists (select 1 from public.document_types where name = v_name and id <> p_id) then
    raise exception 'Ya existe un tipo de documento llamado «%».', v_name
      using errcode = '23505';
  end if;

  -- SÓLO `name`. La identidad del tipo es `id` (uuid), que es a lo que apuntan
  -- vehicle_documents.document_type_id y vehicle_state_requirements
  -- .document_type_id; ninguna query del repo busca un tipo por nombre
  -- (verificado). Por eso renombrar es seguro y no reescribe ninguna
  -- referencia.
  update public.document_types
     set name = v_name, updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'document_types', p_id,
     jsonb_build_object('name', v_old.name),
     jsonb_build_object('name', v_name));
end;
$$;

ALTER FUNCTION "public"."rename_document_type"("p_id" "uuid", "p_name" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."rename_document_type"("p_id" "uuid", "p_name" "text") IS 'Renombra el NOMBRE VISIBLE de un document_types y audita document_type_updated. No toca la identidad: esa es id (uuid), a la que apuntan los dos FK, y ninguna query busca por nombre. Valida vacio (23514) y duplicado (23505) con mensaje en castellano. Gate: has_permission(logistics.catalog.write) -- la misma clave que exige la policy de la tabla, que tienen owner y admin.';


-- ── Grants ───────────────────────────────────────────────────────────────────
GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone) TO "service_role";

GRANT ALL ON FUNCTION "public"."add_state_requirement"("p_state_id" "uuid", "p_document_type_id" "uuid", "p_is_blocking" boolean, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_state_requirement"("p_state_id" "uuid", "p_document_type_id" "uuid", "p_is_blocking" boolean, "p_notes" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "service_role";

GRANT ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."rename_document_type"("p_id" "uuid", "p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rename_document_type"("p_id" "uuid", "p_name" "text") TO "service_role";
