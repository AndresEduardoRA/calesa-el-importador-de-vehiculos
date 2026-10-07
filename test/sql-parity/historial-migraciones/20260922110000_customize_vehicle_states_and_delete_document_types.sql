-- =============================================================================
-- 20260922110000 — Edición completa de fases y borrado seguro de tipos de doc.
-- -----------------------------------------------------------------------------
-- 1. `update_vehicle_state` pasa de una lista parcial de parámetros a un patch
--    jsonb con allowlist. Así distingue "campo ausente" de "NULL explícito"
--    para description/icon/stale_after_days/client_*, y puede editar todos los
--    campos de negocio de vehicle_states en una sola transacción auditada.
-- 2. `delete_document_type` borra físicamente sólo si no existe NINGÚN
--    vehicle_state_requirements ni vehicle_documents (incluidos los borrados
--    suavemente). La primera FK tiene ON DELETE CASCADE, por eso el chequeo
--    explícito es obligatorio: sin él un DELETE directo borraría requisitos en
--    silencio. La segunda FK frenaría el DELETE, pero con un error crudo.
-- =============================================================================

-- ── update_vehicle_state: patch completo y anulables reales ─────────────────
DROP FUNCTION IF EXISTS "public"."update_vehicle_state"(
  "uuid", "text", "text", boolean, boolean, integer,
  timestamp with time zone, boolean);

CREATE FUNCTION "public"."update_vehicle_state"(
  "p_id" "uuid",
  "p_patch" "jsonb",
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_unknown            text[];
  v_name               text;
  v_description        text;
  v_color              text;
  v_icon               text;
  v_is_initial         boolean;
  v_is_final           boolean;
  v_allowed_roles      public.user_role[];
  v_sort_order         integer;
  v_is_active          boolean;
  v_is_logistics_phase boolean;
  v_stale_after_days   integer;
  v_is_public_listing  boolean;
  v_is_client_visible  boolean;
  v_client_label       text;
  v_client_description text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Los cambios de la fase deben ser un objeto.'
      using errcode = '22023';
  end if;

  select array_agg(k order by k) into v_unknown
    from jsonb_object_keys(p_patch) as k
   where k <> all(array[
     'name', 'description', 'color', 'icon', 'is_initial', 'is_final',
     'allowed_roles', 'sort_order', 'is_active', 'is_logistics_phase',
     'stale_after_days', 'is_public_listing', 'is_client_visible',
     'client_label', 'client_description'
   ]::text[]);

  if v_unknown is not null then
    raise exception 'Campos no editables en la fase: %.', array_to_string(v_unknown, ', ')
      using errcode = '22023';
  end if;

  -- El candado hace atómico el chequeo optimista: nadie puede cambiar la fila
  -- entre comparar updated_at y escribir el patch.
  select * into v_old
    from public.vehicle_states
   where id = p_id
     for update;
  if not found then
    raise exception 'La fase % no existe.', p_id using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = '40001';
  end if;

  v_name := case when p_patch ? 'name'
    then nullif(btrim(coalesce(p_patch ->> 'name', '')), '')
    else v_old.name end;
  if v_name is null then
    raise exception 'El nombre de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;

  v_description := case when p_patch ? 'description'
    then nullif(btrim(coalesce(p_patch ->> 'description', '')), '')
    else v_old.description end;
  v_color := case when p_patch ? 'color'
    then nullif(btrim(coalesce(p_patch ->> 'color', '')), '')
    else v_old.color end;
  if v_color is null then
    raise exception 'El color de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;
  v_icon := case when p_patch ? 'icon'
    then nullif(btrim(coalesce(p_patch ->> 'icon', '')), '')
    else v_old.icon end;

  v_is_initial := case when p_patch ? 'is_initial'
    then (p_patch ->> 'is_initial')::boolean else v_old.is_initial end;
  v_is_final := case when p_patch ? 'is_final'
    then (p_patch ->> 'is_final')::boolean else v_old.is_final end;

  if p_patch ? 'allowed_roles' then
    if jsonb_typeof(p_patch -> 'allowed_roles') <> 'array' then
      raise exception 'allowed_roles debe ser una lista de roles.'
        using errcode = '22023';
    end if;
    select coalesce(array_agg(x.value::public.user_role order by x.ord), array[]::public.user_role[])
      into v_allowed_roles
      from jsonb_array_elements_text(p_patch -> 'allowed_roles')
           with ordinality as x(value, ord);
  else
    v_allowed_roles := v_old.allowed_roles;
  end if;

  v_sort_order := case when p_patch ? 'sort_order'
    then (p_patch ->> 'sort_order')::integer else v_old.sort_order end;
  v_is_active := case when p_patch ? 'is_active'
    then (p_patch ->> 'is_active')::boolean else v_old.is_active end;
  v_is_logistics_phase := case when p_patch ? 'is_logistics_phase'
    then (p_patch ->> 'is_logistics_phase')::boolean
    else v_old.is_logistics_phase end;
  v_stale_after_days := case when p_patch ? 'stale_after_days'
    then (p_patch ->> 'stale_after_days')::integer
    else v_old.stale_after_days end;
  v_is_public_listing := case when p_patch ? 'is_public_listing'
    then (p_patch ->> 'is_public_listing')::boolean
    else v_old.is_public_listing end;
  v_is_client_visible := case when p_patch ? 'is_client_visible'
    then (p_patch ->> 'is_client_visible')::boolean
    else v_old.is_client_visible end;
  v_client_label := case when p_patch ? 'client_label'
    then nullif(btrim(coalesce(p_patch ->> 'client_label', '')), '')
    else v_old.client_label end;
  v_client_description := case when p_patch ? 'client_description'
    then nullif(btrim(coalesce(p_patch ->> 'client_description', '')), '')
    else v_old.client_description end;

  if v_name = v_old.name
     and v_description is not distinct from v_old.description
     and v_color = v_old.color
     and v_icon is not distinct from v_old.icon
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_allowed_roles = v_old.allowed_roles
     and v_sort_order = v_old.sort_order
     and v_is_active = v_old.is_active
     and v_is_logistics_phase = v_old.is_logistics_phase
     and v_stale_after_days is not distinct from v_old.stale_after_days
     and v_is_public_listing = v_old.is_public_listing
     and v_is_client_visible = v_old.is_client_visible
     and v_client_label is not distinct from v_old.client_label
     and v_client_description is not distinct from v_old.client_description then
    return;
  end if;

  update public.vehicle_states
     set name               = v_name,
         description        = v_description,
         color              = v_color,
         icon               = v_icon,
         is_initial         = v_is_initial,
         is_final           = v_is_final,
         allowed_roles      = v_allowed_roles,
         sort_order         = v_sort_order,
         is_active          = v_is_active,
         is_logistics_phase = v_is_logistics_phase,
         stale_after_days   = v_stale_after_days,
         is_public_listing  = v_is_public_listing,
         is_client_visible  = v_is_client_visible,
         client_label       = v_client_label,
         client_description = v_client_description,
         updated_by         = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'vehicle_states', p_id,
     jsonb_build_object(
       'name', v_old.name, 'description', v_old.description,
       'color', v_old.color, 'icon', v_old.icon,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'allowed_roles', v_old.allowed_roles, 'sort_order', v_old.sort_order,
       'is_active', v_old.is_active,
       'is_logistics_phase', v_old.is_logistics_phase,
       'stale_after_days', v_old.stale_after_days,
       'is_public_listing', v_old.is_public_listing,
       'is_client_visible', v_old.is_client_visible,
       'client_label', v_old.client_label,
       'client_description', v_old.client_description),
     jsonb_build_object(
       'name', v_name, 'description', v_description,
       'color', v_color, 'icon', v_icon,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'allowed_roles', v_allowed_roles, 'sort_order', v_sort_order,
       'is_active', v_is_active,
       'is_logistics_phase', v_is_logistics_phase,
       'stale_after_days', v_stale_after_days,
       'is_public_listing', v_is_public_listing,
       'is_client_visible', v_is_client_visible,
       'client_label', v_client_label,
       'client_description', v_client_description));
end;
$$;

ALTER FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted todos los campos de negocio de vehicle_states; ausencia = no tocar y null explícito limpia los campos anulables. Audita state_updated con juegos completos e iguales de old_data/new_data. Bloquea la fila antes del chequeo optimista de updated_at. Gate: logistics.state_config.write.';

REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "service_role";


-- ── Borrado real de un tipo de documento completamente huérfano ────────────
CREATE OR REPLACE FUNCTION "public"."delete_document_type"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old               record;
  v_requirement_count integer;
  v_document_count    integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.catalog.write') then
    raise exception 'No tenés permiso para editar el catálogo de documentos.'
      using errcode = '42501';
  end if;

  select * into v_old
    from public.document_types
   where id = p_id
     for update;
  if not found then
    raise exception 'El tipo de documento % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_requirement_count
    from public.vehicle_state_requirements
   where document_type_id = p_id;
  if v_requirement_count > 0 then
    raise exception 'No se puede borrar «%»: % fase(s) todavía lo usan como requisito. Podés jubilarlo en su lugar.',
      v_old.name, v_requirement_count using errcode = '23514';
  end if;

  -- Cuenta TODAS las filas, incluso deleted_at no nulo. Un documento borrado
  -- suavemente sigue conservando la FK y su historial no se destruye al borrar
  -- un nombre del catálogo.
  select count(*) into v_document_count
    from public.vehicle_documents
   where document_type_id = p_id;
  if v_document_count > 0 then
    raise exception 'No se puede borrar «%»: tiene % documento(s) en el historial. Podés jubilarlo en su lugar.',
      v_old.name, v_document_count using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('document_type_deleted', auth.uid(), 'document_types', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'description', v_old.description,
       'sort_order', v_old.sort_order,
       'is_active', v_old.is_active,
       'is_client_visible_allowed', v_old.is_client_visible_allowed));

  delete from public.document_types where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_document_type"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_document_type"("p_id" "uuid") IS 'Borra físicamente un document_types sólo cuando no lo referencia ningún requisito de fase ni ningún vehicle_documents, incluidos los borrados suavemente. Evita la cascada silenciosa de vehicle_state_requirements y conserva el historial documental. Audita document_type_deleted. Gate: logistics.catalog.write.';

REVOKE ALL ON FUNCTION "public"."delete_document_type"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_document_type"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_document_type"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_document_type"("p_id" "uuid") TO "service_role";
