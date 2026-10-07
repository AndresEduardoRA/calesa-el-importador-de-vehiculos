-- =============================================================================
-- 20260915110000 — Administrar el catálogo de tipos de documento: alta,
--                   jubilar/reactivar, reordenar
-- -----------------------------------------------------------------------------
-- `/configuracion/flujos` sólo sabía renombrar un tipo de documento
-- (`rename_document_type`, 20260907150000) y elegir entre los que ya
-- existían. El catálogo entero era invisible salvo a través del combo de una
-- fase: un tipo que ninguna fase pide hoy no se veía en ningún lado.
--
-- GATE: has_permission('logistics.catalog.write'), la MISMA clave que
-- `rename_document_type` y que la policy "document_types: gestionar" — no
-- 'logistics.state_config.write'. Son permisos distintos que hoy dan el mismo
-- resultado (owner + admin, desde 20260912110000) pero por caminos separados;
-- confundirlos acá sería casualidad, no diseño. Ver
-- features/configuracion/queries/state-config-permissions.ts.
--
-- BORRADO REAL NO EXISTE ACÁ, A PROPÓSITO. document_types.id es a lo que
-- apuntan vehicle_documents.document_type_id (FK sin ON DELETE: un DELETE con
-- referencias falla en 23503) y vehicle_state_requirements.document_type_id
-- (FK CON ON DELETE CASCADE: un DELETE sin chequeo propio borraría requisitos
-- de fase EN SILENCIO, sin que el 23503 de la otra tabla avisara nada si esa
-- tabla está vacía). Jubilar (`is_active = false`) es la única baja que se
-- ofrece: no rompe ninguna referencia, la columna ya existe y el select del
-- formulario de requisito ya filtra por ella.
--
-- JUBILAR NO CHEQUEA REFERENCIAS Y ES DELIBERADO: a diferencia de un borrado
-- real, jubilar no destruye nada — un tipo jubilado sigue siendo válido para
-- los vehicle_documents y vehicle_state_requirements que ya lo usan, sólo deja
-- de ofrecerse para requisitos NUEVOS. Que un tipo jubilado siga bloqueando
-- fases es una decisión legítima (ej. "ya no se pide para vehículos nuevos,
-- pero los que están en tránsito lo siguen necesitando"); impedir jubilar
-- sería más restrictivo de lo que el propio dato pide. La pantalla es la que
-- tiene que avisar ANTES de jubilar cuántas fases lo piden como bloqueante —
-- eso es UI, no un chequeo que la BD pueda hacer sin acceso a esos números.
--
-- REORDENAR ES UN SWAP, NO UN NÚMERO SUELTO: a diferencia de vehicle_states
-- (que no tiene UNIQUE sobre sort_order y tolera empates, con la franja
-- "Revisar" para denunciarlos), acá no hay ninguna vista que necesite
-- denunciar un empate, así que se evita que pueda pasar: intercambiar el
-- sort_order de dos filas existentes nunca puede generar un duplicado nuevo
-- que no existiera ya.
--
-- POR QUÉ TRES FUNCIONES Y NO UNA "update_document_type" GENÉRICA:
-- rename_document_type ya existe, edita SÓLO `name` y su comentario dice por
-- qué (identidad = id, ninguna query busca por nombre). Sumarle parámetros la
-- convertiría en otra cosa. Cada operación nueva es su propio gesto explícito
-- en la UI (mismo criterio que addRequirement/setRequirementBlocking: alta y
-- "hacerlo más peligroso" son dos botones distintos, no un checkbox en el
-- alta).
--
-- REVERSIÓN: DROP FUNCTION de las tres. Ninguna tabla ni policy cambia.
-- =============================================================================


-- ── Alta de tipo de documento ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."create_document_type"(
  "p_name" "text",
  "p_description" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_sort_order  integer;
  v_id          uuid;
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

  -- El UNIQUE de la tabla ya lo impide; se chequea acá para el mensaje en
  -- castellano, mismo patrón que rename_document_type.
  if exists (select 1 from public.document_types where name = v_name) then
    raise exception 'Ya existe un tipo de documento llamado «%».', v_name
      using errcode = '23505';
  end if;

  select coalesce(max(sort_order), 0) + 10 into v_sort_order
    from public.document_types;

  insert into public.document_types
    (name, description, sort_order, is_active, created_by)
  values
    (v_name, v_description, v_sort_order, true, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('document_type_created', auth.uid(), 'document_types', v_id,
     jsonb_build_object(
       'name', v_name, 'description', v_description, 'sort_order', v_sort_order));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."create_document_type"("p_name" "text", "p_description" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_document_type"("p_name" "text", "p_description" "text") IS 'Da de alta un document_types (is_active = true, sort_order = max + 10) y audita document_type_created. Valida vacio (23514) y duplicado (23505) con mensaje en castellano, mismo patron que rename_document_type. Gate: has_permission(logistics.catalog.write).';


-- ── Jubilar / reactivar ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."set_document_type_active"(
  "p_id" "uuid",
  "p_is_active" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old record;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.document_types where id = p_id;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.is_active = p_is_active then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  update public.document_types
     set is_active = p_is_active, updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'document_types', p_id,
     jsonb_build_object('name', v_old.name, 'is_active', v_old.is_active),
     jsonb_build_object('name', v_old.name, 'is_active', p_is_active));
end;
$$;

ALTER FUNCTION "public"."set_document_type_active"("p_id" "uuid", "p_is_active" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_document_type_active"("p_id" "uuid", "p_is_active" boolean) IS 'Jubila (false) o reactiva (true) un document_types y audita document_type_updated (reusa el verbo existente, no inventa uno). No chequea referencias: jubilar no destruye nada, un tipo jubilado sigue siendo valido para las filas que ya lo usan y solo deja de ofrecerse para requisitos nuevos. Gate: has_permission(logistics.catalog.write).';


-- ── Reordenar (swap de dos filas) ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."swap_document_type_sort_order"(
  "p_id_a" "uuid",
  "p_id_b" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_a record;
  v_b record;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.'
      using errcode = '42501';
  end if;

  if p_id_a = p_id_b then
    return;
  end if;

  select * into v_a from public.document_types where id = p_id_a;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_id_a using errcode = '23503';
  end if;

  select * into v_b from public.document_types where id = p_id_b;
  if not found then
    raise exception 'El tipo de documento % no existe.', p_id_b using errcode = '23503';
  end if;

  update public.document_types set sort_order = v_b.sort_order, updated_by = auth.uid() where id = p_id_a;
  update public.document_types set sort_order = v_a.sort_order, updated_by = auth.uid() where id = p_id_b;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('document_type_updated', auth.uid(), 'document_types', p_id_a,
     jsonb_build_object('name', v_a.name, 'sort_order', v_a.sort_order),
     jsonb_build_object('name', v_a.name, 'sort_order', v_b.sort_order)),
    ('document_type_updated', auth.uid(), 'document_types', p_id_b,
     jsonb_build_object('name', v_b.name, 'sort_order', v_b.sort_order),
     jsonb_build_object('name', v_b.name, 'sort_order', v_a.sort_order));
end;
$$;

ALTER FUNCTION "public"."swap_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."swap_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") IS 'Intercambia sort_order entre dos document_types (mover arriba/abajo en la lista) y audita document_type_updated por cada uno. Swap en vez de un numero suelto: nunca puede generar un sort_order duplicado que no existiera ya. Gate: has_permission(logistics.catalog.write).';


-- ── Grants ───────────────────────────────────────────────────────────────────
GRANT ALL ON FUNCTION "public"."create_document_type"("p_name" "text", "p_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_document_type"("p_name" "text", "p_description" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."set_document_type_active"("p_id" "uuid", "p_is_active" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_document_type_active"("p_id" "uuid", "p_is_active" boolean) TO "service_role";

GRANT ALL ON FUNCTION "public"."swap_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."swap_document_type_sort_order"("p_id_a" "uuid", "p_id_b" "uuid") TO "service_role";
