
-- =============================================================================
-- 20261002220000 — Conflicto de edición concurrente: de 40001 a PT409
-- -----------------------------------------------------------------------------
-- PROBLEMA (medido en B3b, 2026-10-02). PostgREST reintenta TODA transacción
-- que termina en SQLSTATE 40001 (serialization_failure): es lo que debe hacer
-- ante un conflicto transitorio. Pero estas cinco RPC levantan 40001 por un
-- valor esperado VIEJO (`p_expected_*` que ya no coincide), que no se resuelve
-- reintentando: el reintento vuelve a fallar igual, en bucle, hasta el timeout
-- de Kong (60 s, «The upstream server is timing out»). El usuario espera un
-- minuto y el mensaje —«cambió en otra pestaña… Recargá»— nunca llega. Con un
-- P0001 de control la misma llamada vuelve en ~30 ms.
--
-- DECISIÓN. Los conflictos DETERMINÍSTICOS usan SQLSTATE PT409. PostgREST
-- mapea `PTxyz` a HTTP xyz sin reintentar, así que responde 409 con el mensaje
-- intacto en `message`. La clase `PT` es la que PostgREST reserva justamente
-- para esto (códigos de estado HTTP propios desde SQL).
--
-- QUÉ CAMBIA, y nada más: el SQLSTATE de cinco `raise exception … using
-- errcode`. El mensaje, el orden de las comprobaciones, el bloqueo de fila y
-- todo lo demás de cada función quedan byte a byte como estaban (cada cuerpo
-- es el vigente, copiado de la migración que lo definió por última vez):
--
--   RPC                                        migración vigente   ¿en producción?
--   update_vehicle_state(uuid,jsonb,tstz)      20260922110000      SÍ
--   reorder_vehicle_states(uuid[],tstz)        20260915140000      SÍ
--   update_part_state(uuid,jsonb,tstz)         20261002140000      no (B2a)
--   reorder_part_states(uuid[],tstz)           20261002140000      no (B2a)
--   change_part_item_state(uuid,uuid,text,uuid) 20261002210000     no (B3b)
--
-- `change_part_items_state` (el lote) no se toca: llama a la anterior dentro de
-- un sub-bloque con `exception when others` y devuelve el SQLSTATE capturado
-- como dato (`error_code`), así que ahora devuelve 'PT409' donde devolvía
-- '40001'.
--
-- QUÉ NO CAMBIA. Un 40001 REAL (serialization_failure que Postgres levanta por
-- sí mismo bajo REPEATABLE READ/SERIALIZABLE) es transitorio y se resuelve
-- reintentando: ninguna función de este repo lo levanta a mano más que estas
-- cinco, y los que Postgres genere siguen siendo 40001 y siguen reintentándose.
-- `quote_card_template_publish/discard_draft` dicen «40001» sólo en un
-- COMMENT: levantan P0001 (sin errcode), no se reintentan y no se tocan.
--
-- ACL. CREATE OR REPLACE conserva dueño, GRANT y COMMENT, pero la red estática
-- de anon (test/sql-parity/anon-grants.test.ts) no ve la migración original:
-- cada función repite su REVOKE con firma completa.
--
-- Los COMMENT ON FUNCTION que decían «40001» se reescriben con «PT409».
--
-- Idempotente: CREATE OR REPLACE con la misma firma y el mismo cuerpo salvo el
-- errcode. Reversible volviendo a poner '40001' (con la advertencia de arriba).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "public"."update_vehicle_state"(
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
      v_old.name using errcode = 'PT409';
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

REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";

CREATE OR REPLACE FUNCTION "public"."reorder_vehicle_states"(
  "p_ids" "uuid"[],
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count     integer;
  v_found     integer;
  v_missing   uuid;
  v_max_upd   timestamptz;
  v_old_order text;
  v_new_order text;
  v_changed   integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  v_count := coalesce(array_length(p_ids, 1), 0);

  -- Menos de dos fases no es un reordenamiento: no hay nada que permutar.
  if v_count < 2 then
    return;
  end if;

  if (select count(distinct x) from unnest(p_ids) as x) <> v_count then
    raise exception 'La lista de fases a reordenar tiene ids repetidos.'
      using errcode = '23514';
  end if;

  -- Candado de fila ANTES de leer nada: ver CONCURRENCIA en la cabecera.
  perform 1
     from public.vehicle_states
    where id = any(p_ids)
    order by id
      for update;

  select count(*), max(updated_at)
    into v_found, v_max_upd
    from public.vehicle_states
   where id = any(p_ids);

  if v_found <> v_count then
    select x into v_missing
      from unnest(p_ids) as x
     where not exists (
       select 1 from public.vehicle_states vs where vs.id = x
     )
     limit 1;
    raise exception 'La fase % no existe.', v_missing using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_max_upd is distinct from p_expected_updated_at then
    raise exception
      'El orden de las fases cambió en otra pestaña o por otra persona mientras lo reordenabas. Recargá para ver el orden actual.'
      using errcode = 'PT409';
  end if;

  -- El orden de ANTES, por nombre: la fila de auditoría se tiene que poder leer
  -- sin ningún join y sin que un renombre posterior la cambie (misma disciplina
  -- que el resto de las RPC de esta pantalla, ver `flujos-audit.ts`).
  select string_agg(name, ' · ' order by sort_order, id)
    into v_old_order
    from public.vehicle_states
   where id = any(p_ids);

  -- La permutación. `huecos` lee el estado previo al UPDATE (misma sentencia,
  -- mismo snapshot), así que reparte los sort_order que el conjunto ya ocupaba.
  with destino as (
    select t.id, t.ord
      from unnest(p_ids) with ordinality as t(id, ord)
  ),
  huecos as (
    select sort_order,
           row_number() over (order by sort_order, id) as ord
      from public.vehicle_states
     where id = any(p_ids)
  )
  update public.vehicle_states vs
     set sort_order = huecos.sort_order,
         updated_by = auth.uid()
    from destino
    join huecos on huecos.ord = destino.ord
   where vs.id = destino.id
     and vs.sort_order is distinct from huecos.sort_order;

  get diagnostics v_changed = row_count;

  -- Sin cambio real ⇒ sin fila de auditoría (misma regla que
  -- `update_vehicle_state`). Arrastrar y soltar en el mismo lugar no es un
  -- evento.
  if v_changed = 0 then
    return;
  end if;

  -- El orden de DESPUÉS se arma desde `p_ids`, que es el orden que se pidió, y
  -- no releyendo por `sort_order`: con un empate preexistente entre dos fases
  -- arrastradas, releer devolvería el desempate por id y no lo que el usuario
  -- pidió.
  select string_agg(vs.name, ' · ' order by t.ord)
    into v_new_order
    from unnest(p_ids) with ordinality as t(id, ord)
    join public.vehicle_states vs on vs.id = t.id;

  insert into public.audit_logs
    (action, actor_id, target_table, old_data, new_data)
  values
    ('state_order_updated', auth.uid(), 'vehicle_states',
     jsonb_build_object('order', v_old_order),
     jsonb_build_object('order', v_new_order));
end;
$$;

REVOKE ALL ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reorder_vehicle_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM "anon";

CREATE OR REPLACE FUNCTION "public"."update_part_state"(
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
  v_sort_order         integer;
  v_is_active          boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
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
     'sort_order', 'is_active'
   ]::text[]);

  if v_unknown is not null then
    raise exception 'Campos no editables en la fase: %.', array_to_string(v_unknown, ', ')
      using errcode = '22023';
  end if;

  -- El candado hace atómico el chequeo optimista: nadie puede cambiar la fila
  -- entre comparar updated_at y escribir el patch.
  select * into v_old
    from public.part_states
   where id = p_id
     for update;
  if not found then
    raise exception 'La fase % no existe.', p_id using errcode = '23503';
  end if;

  -- PT409 (HTTP 409): dos escrituras concurrentes sobre la misma fila y la
  -- segunda perdió. NO es 40001: PostgREST reintenta toda transacción que
  -- termina en 40001 y, como un p_expected_* viejo no se resuelve solo, la
  -- petición quedaba colgada 60 s sin que el mensaje llegara.
  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = 'PT409';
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
  v_sort_order := case when p_patch ? 'sort_order'
    then (p_patch ->> 'sort_order')::integer else v_old.sort_order end;
  v_is_active := case when p_patch ? 'is_active'
    then (p_patch ->> 'is_active')::boolean else v_old.is_active end;

  -- Sin cambio real ⇒ sin fila de auditoría.
  if v_name = v_old.name
     and v_description is not distinct from v_old.description
     and v_color = v_old.color
     and v_icon is not distinct from v_old.icon
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_sort_order = v_old.sort_order
     and v_is_active = v_old.is_active then
    return;
  end if;

  begin
    update public.part_states
       set name        = v_name,
           description = v_description,
           color       = v_color,
           icon        = v_icon,
           is_initial  = v_is_initial,
           is_final    = v_is_final,
           sort_order  = v_sort_order,
           is_active   = v_is_active,
           updated_by  = auth.uid()
     where id = p_id;
  exception when unique_violation then
    raise exception 'Ya existe una fase de repuestos llamada «%».', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'part_states', p_id,
     jsonb_build_object(
       'name', v_old.name, 'description', v_old.description,
       'color', v_old.color, 'icon', v_old.icon,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'sort_order', v_old.sort_order, 'is_active', v_old.is_active),
     jsonb_build_object(
       'name', v_name, 'description', v_description,
       'color', v_color, 'icon', v_icon,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'sort_order', v_sort_order, 'is_active', v_is_active));
end;
$$;

REVOKE ALL ON FUNCTION "public"."update_part_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_part_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";

CREATE OR REPLACE FUNCTION "public"."reorder_part_states"(
  "p_ids" "uuid"[],
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count     integer;
  v_found     integer;
  v_missing   uuid;
  v_max_upd   timestamptz;
  v_old_order text;
  v_new_order text;
  v_changed   integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  v_count := coalesce(array_length(p_ids, 1), 0);

  -- Menos de dos fases no es un reordenamiento: no hay nada que permutar.
  if v_count < 2 then
    return;
  end if;

  if (select count(distinct x) from unnest(p_ids) as x) <> v_count then
    raise exception 'La lista de fases a reordenar tiene ids repetidos.'
      using errcode = '23514';
  end if;

  -- Candado de fila ANTES de leer nada, en orden de id (dos arrastres con
  -- conjuntos que se solapan toman los candados en la misma secuencia).
  perform 1
     from public.part_states
    where id = any(p_ids)
    order by id
      for update;

  select count(*), max(updated_at)
    into v_found, v_max_upd
    from public.part_states
   where id = any(p_ids);

  if v_found <> v_count then
    select x into v_missing
      from unnest(p_ids) as x
     where not exists (
       select 1 from public.part_states ps where ps.id = x
     )
     limit 1;
    raise exception 'La fase % no existe.', v_missing using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_max_upd is distinct from p_expected_updated_at then
    raise exception
      'El orden de las fases cambió en otra pestaña o por otra persona mientras lo reordenabas. Recargá para ver el orden actual.'
      using errcode = 'PT409';
  end if;

  select string_agg(name, ' · ' order by sort_order, id)
    into v_old_order
    from public.part_states
   where id = any(p_ids);

  -- Permuta los sort_order que el conjunto ya ocupaba (no renumera).
  with destino as (
    select t.id, t.ord
      from unnest(p_ids) with ordinality as t(id, ord)
  ),
  huecos as (
    select sort_order,
           row_number() over (order by sort_order, id) as ord
      from public.part_states
     where id = any(p_ids)
  )
  update public.part_states ps
     set sort_order = huecos.sort_order,
         updated_by = auth.uid()
    from destino
    join huecos on huecos.ord = destino.ord
   where ps.id = destino.id
     and ps.sort_order is distinct from huecos.sort_order;

  get diagnostics v_changed = row_count;

  if v_changed = 0 then
    return;
  end if;

  select string_agg(ps.name, ' · ' order by t.ord)
    into v_new_order
    from unnest(p_ids) with ordinality as t(id, ord)
    join public.part_states ps on ps.id = t.id;

  insert into public.audit_logs
    (action, actor_id, target_table, old_data, new_data)
  values
    ('state_order_updated', auth.uid(), 'part_states',
     jsonb_build_object('order', v_old_order),
     jsonb_build_object('order', v_new_order));
end;
$$;

REVOKE ALL ON FUNCTION "public"."reorder_part_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."reorder_part_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) FROM "anon";

CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(
  "p_item_id" "uuid",
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item           public.part_items;
  v_dest           public.part_states;
  v_from_name      text;
  v_note           text := nullif(btrim(coalesce(p_note, '')), '');
  v_missing_docs   text;
  v_missing_fields text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.item.advance') then
    raise exception 'No tenés permiso para mover repuestos de fase.'
      using errcode = '42501';
  end if;

  -- El candado de fila va ANTES de mirar la fase: dos movimientos del mismo ítem
  -- se serializan acá, y el segundo relee el ítem ya movido.
  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'Repuesto no encontrado';
  end if;

  -- PT409 (HTTP 409): otro movimiento (u otra pestaña) ganó. NO es 40001:
  -- PostgREST reintenta toda transacción que termina en 40001 y un
  -- p_expected_state_id viejo no se resuelve solo (la petición quedaba colgada
  -- 60 s). Ver la cabecera de esta migración.
  if p_expected_state_id is not null
     and v_item.current_state_id is distinct from p_expected_state_id then
    raise exception
      'El repuesto cambió en otra pestaña o por otra persona mientras lo movías: ya no está en la fase que veías. Recargá para ver su fase actual.'
      using errcode = 'PT409';
  end if;

  select * into v_dest from public.part_states where id = p_to_state_id;
  if not found then
    raise exception 'Estado destino no encontrado';
  end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if not exists (
    select 1
      from public.part_state_transitions t
     where t.from_state_id = v_item.current_state_id
       and t.to_state_id = p_to_state_id
  ) then
    raise exception 'Transición no permitida entre esos estados';
  end if;

  -- Roles de la fase destino (§4.3). Sin filas = cualquiera con la clave; con
  -- filas = además uno de esos roles, SIN exención por dueño ni admin.
  if exists (select 1 from public.part_state_allowed_roles g where g.state_id = p_to_state_id)
     and not exists (
       select 1
         from public.part_state_allowed_roles g
         join public.user_roles ur on ur.role_id = g.role_id
        where g.state_id = p_to_state_id
          and ur.user_id = auth.uid()
     ) then
    raise exception 'Tu rol no tiene permiso para mover repuestos hasta "%"', v_dest.name
      using errcode = '42501';
  end if;

  -- Requisitos bloqueantes del destino (§2.2): sólo al ENTRAR a la fase.
  --
  -- DOCUMENTOS — part_item_documents nace en B6, así que todavía no hay dónde
  -- contar archivos: un requisito bloqueante de documento FALTA SIEMPRE, con la
  -- cuenta a la vista («0 de m»). B6 reemplaza ESTA consulta por la cuenta real
  -- de archivos aprobados, vivos y de formato admitido (como change_vehicle_state).
  select string_agg(dt.name || format(' (0 de %s)', req.min_files), ', ' order by dt.name)
    into v_missing_docs
    from public.part_state_requirements req
    join public.part_document_types dt on dt.id = req.document_type_id
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'document';

  -- DATOS — el catálogo pone la etiqueta; una clave que ya no está en él no
  -- bloquea (no hay etiqueta ni rama que la evalúe).
  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.part_state_requirements req
    join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._part_item_field_is_set(p_item_id, req.field_key);

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  select name into v_from_name from public.part_states where id = v_item.current_state_id;

  update public.part_items
     set current_state_id = p_to_state_id, updated_by = auth.uid()
   where id = p_item_id;

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, p_to_state_id, auth.uid(), v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_item_state_changed', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('state_id', v_item.current_state_id, 'state_name', v_from_name),
    jsonb_build_object('state_id', p_to_state_id, 'state_name', v_dest.name,
                       'note', v_note, 'project_id', v_item.project_id)
  );
end;
$$;

REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM "anon";

COMMENT ON FUNCTION "public"."update_part_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted los campos de negocio de part_states (name, description, color, icon, is_initial, is_final, sort_order, is_active); ausencia = no tocar y null explícito limpia los anulables. Campo fuera de la lista 22023; duplicado 23505; p_expected_updated_at distinto del actual PT409 (bloqueo optimista, con la fila ya bloqueada). Audita state_updated con juegos completos de old_data/new_data. Gemela de update_vehicle_state (patch jsonb). Gate: flows.parts.write.';

COMMENT ON FUNCTION "public"."reorder_part_states"("p_ids" "uuid"[], "p_expected_updated_at" timestamp with time zone) IS 'Reordena fases de repuestos en UNA transacción y UNA fila de auditoría (state_order_updated, sin target_id). Permuta los sort_order que esos ids ya ocupan en vez de renumerar. Lista incompleta = caso normal; ids repetidos 23514; id inexistente 23503; p_expected_updated_at es el MÁXIMO updated_at de las filas reordenadas (PT409 si cambió), con FOR UPDATE ORDER BY id. Menos de dos ids: no-op. Gemela de reorder_vehicle_states. Gate: flows.parts.write.';

COMMENT ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UN repuesto a otra fase del flujo de repuestos. Secuencia de §2.2 con los códigos de change_vehicle_state (destino inexistente, inactivo, transición inexistente y requisitos: los mismos mensajes, P0001): sesión y bloqueo; parts.item.advance (42501); el ítem FOR UPDATE; p_expected_state_id distinto de la fase actual (PT409, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino (documentos: hoy nunca se cumplen, B6 los reemplaza; datos: _part_item_field_is_set). Después, en la misma transacción: UPDATE de current_state_id, part_item_state_history con la nota y auditoría part_item_state_changed. Sin notificación (§13). Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: parts.item.advance. docs/repuestos-y-flujos.md §2.2, §4.3, §6.8.';

COMMIT;
