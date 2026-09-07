-- =============================================================================
-- 20260907140001 — Configuración de fases: las 4 escrituras pasan a RPC y auditan
-- -----------------------------------------------------------------------------
-- Implementa la fase G1 de docs/logistica-redesign-v2.md §D.
--
-- EL PROBLEMA QUE RESUELVE
--
--   /configuracion/flujos es la única pantalla de configuración del repo cuyas
--   escrituras no dejan rastro. Las 4 actions de
--   features/configuracion/actions/vehicle-state-actions.ts mutan vehicle_states
--   y vehicle_state_transitions por PostgREST directo: no escriben audit_logs,
--   no setean updated_by, y no tienen gate propio (lo único que las frena es
--   RLS). El enum log_action tiene desde el squash los cinco valores para esto
--   —state_created, state_updated, state_deleted, transition_created,
--   transition_deleted—, ya traducidos en action-labels.ts, pero NADIE los
--   emite: faltaban los emisores, no los valores.
--
-- POR QUÉ RPC Y NO UN INSERT DESDE LA SERVER ACTION
--
--   No es una preferencia de estilo: es imposible de la otra forma. La policy
--       "audit_logs: nadie inserta directo"  FOR INSERT TO authenticated
--       WITH CHECK (false)
--   rechaza cualquier insert del rol `authenticated`, que es con el que corre
--   una server action (createClient() usa la sesión del usuario). Los ~44
--   inserts en audit_logs del repo viven TODOS dentro de funciones
--   SECURITY DEFINER. El plan original de G1 decía «escribir audit_logs en las
--   4 actions»; no era implementable.
--
--   Entre las dos vías que el repo sí usa —RPC SECURITY DEFINER (rbac_*, que
--   consumen role-actions.ts y equipo-actions.ts) y trigger SECURITY DEFINER
--   (log_tag_changes y 5 más)— se eligió RPC porque:
--     · es el patrón de la misma feature para el mismo tipo de pantalla;
--     · deja meter el gate de permiso que hoy falta, en el mismo lugar donde
--       vive el resto de la lógica de escritura;
--     · controla qué va en old_data/new_data, en vez de volcar to_jsonb(new)
--       con las 22 columnas de vehicle_states;
--     · un trigger auditaría también los ~24 estados que siembra
--       02_catalogos.sql en cada `supabase db reset`.
--
-- EL GATE NO CAMBIA QUIÉN PUEDE ESCRIBIR
--
--   `get_my_role() = 'owner'` es EXACTAMENTE lo que hoy exigen las policies
--   "vehicle_states: owner CRUD" y "vehicle_state_transitions: owner CRUD".
--   Como estas funciones son SECURITY DEFINER y por lo tanto saltean RLS, el
--   gate se reafirma acá adentro. G1 no relaja ni endurece nada: sólo deja de
--   depender de que RLS sea la única barrera.
--
--   ⚠ ASIMETRÍA CONOCIDA, A RESOLVER EN G2: vehicle_state_requirements se
--   gatea con has_permission('logistics.state_config.write') (una clave),
--   mientras estas dos tablas se gatean con el rol base. Hoy coinciden —sólo
--   owner tiene esa clave— y dejarían de coincidir en cuanto exista un rol
--   aditivo que la tenga: la UI dejaría escribir y RLS rechazaría. G2 lo
--   unifica cuando mueva el gate de la página a canConfigStates (Decisión 3
--   del documento). No se toca acá para que G1 sea puramente aditiva.
--
-- FORMA DE LOS PAYLOADS DE AUDITORÍA
--
--   · old_data y new_data llevan EL MISMO juego de claves. changedKeys()
--     (features/actividad/lib/audit-summary.ts) sólo arma el diff
--     campo-por-campo si la acción termina en `_updated` y los dos jsonb están
--     presentes; con juegos de claves distintos el diff mentiría.
--   · `name` va SIEMPRE en el jsonb: summarize() lo usa como clave
--     identificatoria para que la fila se lea sola en el listado de /actividad.
--   · Las transiciones guardan además from_name/to_name. Dos uuids sueltos no
--     se leen, y el listado no hace joins.
--   · Sin cambio real ⇒ sin fila (precedente: rbac_set_role_permissions).
--   · ip_address / user_agent nunca se escriben desde la app, igual que las
--     otras 44.
--   · target_table usa el nombre real de la tabla, y target_id el uuid de la
--     fila: es la convención que fijó supabase/seed/07_actividad.sql:176 para
--     state_updated, y la que ya espera TARGET_TABLE_LABEL.
--
-- NO USA NINGÚN VALOR NUEVO DEL ENUM. Los cuatro que agrega
-- 20260907140000 son para G2; acá sólo se emiten los cinco que ya existían.
--
-- REVERSIÓN: DROP FUNCTION de las cuatro. Las tablas y sus policies quedan
-- intactas, así que las actions podrían volver a escribir por PostgREST.
-- =============================================================================


-- ── Alta de estado ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."create_vehicle_state"(
  "p_name" "text",
  "p_color" "text" DEFAULT NULL::"text",
  "p_description" "text" DEFAULT NULL::"text",
  "p_is_initial" boolean DEFAULT false,
  "p_is_final" boolean DEFAULT false,
  "p_sort_order" integer DEFAULT 0
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_name  text := nullif(btrim(coalesce(p_name, '')), '');
  v_color text := coalesce(nullif(btrim(coalesce(p_color, '')), ''), '#6b7280');
  v_desc  text := nullif(btrim(coalesce(p_description, '')), '');
  v_id    uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if public.get_my_role() <> 'owner' then
    raise exception 'Sólo el dueño puede configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'El nombre del estado no puede estar vacío.'
      using errcode = '23514';
  end if;

  insert into public.vehicle_states
    (name, color, description, is_initial, is_final, sort_order, created_by)
  values
    (v_name, v_color, v_desc, coalesce(p_is_initial, false),
     coalesce(p_is_final, false), coalesce(p_sort_order, 0), auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_created', auth.uid(), 'vehicle_states', v_id,
     jsonb_build_object(
       'name', v_name,
       'color', v_color,
       'description', v_desc,
       'is_initial', coalesce(p_is_initial, false),
       'is_final', coalesce(p_is_final, false),
       'sort_order', coalesce(p_sort_order, 0)));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."create_vehicle_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_vehicle_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) IS 'Crea un vehicle_states y audita state_created. Gate: rol base owner, el mismo que exige la policy "vehicle_states: owner CRUD" (esta funcion es SECURITY DEFINER y saltea RLS, por eso lo reafirma). Unica puerta de alta desde la app: ver 20260907140001.';


-- ── Edición de estado (patch parcial) ────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."update_vehicle_state"(
  "p_id" "uuid",
  "p_name" "text" DEFAULT NULL::"text",
  "p_color" "text" DEFAULT NULL::"text",
  "p_is_initial" boolean DEFAULT NULL::boolean,
  "p_is_final" boolean DEFAULT NULL::boolean,
  "p_sort_order" integer DEFAULT NULL::integer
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

  -- El patch es parcial: NULL significa "no lo toques", no "ponelo en NULL".
  v_name       := coalesce(nullif(btrim(coalesce(p_name, '')), ''), v_old.name);
  v_color      := coalesce(nullif(btrim(coalesce(p_color, '')), ''), v_old.color);
  v_is_initial := coalesce(p_is_initial, v_old.is_initial);
  v_is_final   := coalesce(p_is_final, v_old.is_final);
  v_sort_order := coalesce(p_sort_order, v_old.sort_order);

  -- Sin cambio real ⇒ sin fila de auditoría. Es lo que hace
  -- rbac_set_role_permissions, y evita que un onBlur sin edición ensucie
  -- /actividad: el inspector guarda al perder el foco.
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
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order),
     jsonb_build_object(
       'name', v_name,
       'color', v_color,
       'is_initial', v_is_initial,
       'is_final', v_is_final,
       'sort_order', v_sort_order));
end;
$$;

ALTER FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) IS 'Edita un vehicle_states (patch parcial: NULL = no tocar) y audita state_updated con old_data/new_data del mismo juego de claves, que es lo que changedKeys() necesita para el diff campo-por-campo de /actividad. No audita si nada cambio. Setea updated_by, que el trigger de updated_at no cubre. Gate: rol base owner.';


-- ── Alta de transición ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."add_vehicle_state_transition"(
  "p_from_state_id" "uuid",
  "p_to_state_id" "uuid"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_from_name text;
  v_to_name   text;
  v_id        uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if public.get_my_role() <> 'owner' then
    raise exception 'Sólo el dueño puede configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  select name into v_from_name from public.vehicle_states where id = p_from_state_id;
  if not found then
    raise exception 'El estado de origen % no existe.', p_from_state_id
      using errcode = '23503';
  end if;

  select name into v_to_name from public.vehicle_states where id = p_to_state_id;
  if not found then
    raise exception 'El estado de destino % no existe.', p_to_state_id
      using errcode = '23503';
  end if;

  insert into public.vehicle_state_transitions (from_state_id, to_state_id, created_by)
  values (p_from_state_id, p_to_state_id, auth.uid())
  returning id into v_id;

  -- from_name/to_name van en el jsonb porque /actividad no hace joins: sin
  -- ellos la fila serian dos uuids ilegibles. `name` ademas es la clave que
  -- summarize() busca para resumir la fila en el listado.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('transition_created', auth.uid(), 'vehicle_state_transitions', v_id,
     jsonb_build_object(
       'name', v_from_name || ' → ' || v_to_name,
       'from_state_id', p_from_state_id,
       'to_state_id', p_to_state_id,
       'from_name', v_from_name,
       'to_name', v_to_name));

  return v_id;
end;
$$;

ALTER FUNCTION "public"."add_vehicle_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."add_vehicle_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") IS 'Crea una vehicle_state_transitions y audita transition_created. El jsonb lleva los nombres de las dos fases ademas de sus uuids, porque el listado de /actividad no hace joins. Gate: rol base owner.';


-- ── Baja de transición ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."remove_vehicle_state_transition"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old       record;
  v_from_name text;
  v_to_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if public.get_my_role() <> 'owner' then
    raise exception 'Sólo el dueño puede configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_transitions where id = p_id;
  if not found then
    raise exception 'La transición % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_from_name from public.vehicle_states where id = v_old.from_state_id;
  select name into v_to_name   from public.vehicle_states where id = v_old.to_state_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer.
  -- Mismo orden que rbac_delete_role.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('transition_deleted', auth.uid(), 'vehicle_state_transitions', p_id,
     jsonb_build_object(
       'name', coalesce(v_from_name, '?') || ' → ' || coalesce(v_to_name, '?'),
       'from_state_id', v_old.from_state_id,
       'to_state_id', v_old.to_state_id,
       'from_name', v_from_name,
       'to_name', v_to_name));

  delete from public.vehicle_state_transitions where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_vehicle_state_transition"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_vehicle_state_transition"("p_id" "uuid") IS 'Borra una vehicle_state_transitions y audita transition_deleted. El insert de auditoria va ANTES del delete porque despues la fila no se puede leer (mismo orden que rbac_delete_role). Gate: rol base owner.';


-- ── Grants ───────────────────────────────────────────────────────────────────
-- Mismo reparto que el resto de las RPC del repo: `authenticated` puede
-- llamarlas (el gate vive adentro) y `service_role` también.

GRANT ALL ON FUNCTION "public"."create_vehicle_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_vehicle_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) TO "service_role";

GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) TO "service_role";

GRANT ALL ON FUNCTION "public"."add_vehicle_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_vehicle_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."remove_vehicle_state_transition"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_vehicle_state_transition"("p_id" "uuid") TO "service_role";
