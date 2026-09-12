-- =============================================================================
-- 20260912110000 — Admin administra el flujo de estados igual que el dueño
-- -----------------------------------------------------------------------------
-- Cierra la asimetría documentada como "G2" en el encabezado de
-- 20260907140001_config_vehicle_state_rpcs.sql (líneas 48-54):
-- `vehicle_state_requirements` se gatea con la clave
-- has_permission('logistics.state_config.write'), mientras `vehicle_states` y
-- `vehicle_state_transitions` —dos policies más las 4 RPC SECURITY DEFINER que
-- las escriben— se gateaban con el rol base get_my_role() = 'owner'. Coincidían
-- por accidente (sólo owner tenía la clave), no por diseño, y dejarían de
-- coincidir en cuanto un rol aditivo tuviera la clave sin ser 'owner': la UI
-- (canConfigStates, ya basado en la clave) dejaría escribir y RLS rechazaría.
--
-- docs/logistica-redesign-v2.md, que originalmente definía G2 y decía que el
-- admin entraría en *solo lectura*, ya no existe (borrado en 9dffd867 junto
-- con ~20 docs de diseño, sin sucesor). Esta migración reemplaza esa decisión
-- vieja: el admin pasa a administrar el flujo COMPLETO, igual que el dueño
-- (crear, renombrar, reordenar, jubilar fases; agregar/quitar transiciones;
-- las casillas de visibilidad del portal). Se registra en docs/DECISIONES.md,
-- no en el doc borrado.
--
-- SEIS LUGARES UNIFICADOS BAJO LA MISMA CLAVE
--
--   1-4. Las 4 RPC de 20260907140001 (update_vehicle_state en su versión
--        vigente de 7 parámetros, redefinida en 20260907150000): cambian su
--        gate interno de get_my_role() = 'owner' a
--        has_permission('logistics.state_config.write'). Mismo cuerpo, mismo
--        patrón textual que ya usan add_state_requirement /
--        set_state_requirement_blocking / remove_state_requirement.
--   5-6. Las policies "vehicle_states: owner CRUD" y
--        "vehicle_state_transitions: owner CRUD": se ALTERan (no se
--        renombran: el nombre no se muestra en ninguna UI y ningún test lo
--        referencia) para exigir la misma clave que ya usa
--        "vehicle_state_requirements: gestionar".
--
-- `updateStateClientVisibility` (vehicle-state-actions.ts) no se toca: escribe
-- directo a `vehicle_states` confiando en su policy, así que hereda el gate
-- nuevo en cuanto la policy cambia.
--
-- "Jubilar" (vehicle_states.is_active = false) no tiene HOY ningún camino de
-- escritura en la app —ni para owner—: ni el patch de updateState ni la RPC
-- exponen esa columna, sólo se setea por seed/migración. La policy reescrita
-- ya lo cubre a nivel RLS (es un UPDATE de fila completa) para cuando exista
-- un botón; no se agrega ese botón acá porque el pedido es explícito en que
-- no hay cambios de TypeScript salvo comentarios.
--
-- EXTENSIÓN DE §9.1 (docs/rbac/00-diseno-rbac.md)
--
--   Antes de este cambio, nada impedía que un owner le quitara
--   'logistics.state_config.write' a admin (recién otorgada acá) y después
--   también a owner vía /configuracion/roles: ni rbac_set_role_permissions ni
--   el CONSTRAINT TRIGGER (rbac_guard_permission_admin_exists) lo bloqueaban,
--   porque ambos sólo chequean listas fijas de las 3 claves rbac.*.
--
--   No es una molestia recuperable: la regla de dominancia de §4.5
--   (rbac_assert_dominates_keys / rbac_permissions_i_lack, contra
--   my_permissions() del que llama) exige que quien otorga un permiso YA LO
--   TENGA. Si 'logistics.state_config.write' quedara sin ningún rol, NADIE
--   —ni un owner con rbac.role.write— podría volver a otorgarla, porque el
--   propio otorgante también la habría perdido. Mismo mecanismo de
--   irrecuperabilidad que protege a rbac.* en §9.1, de alcance menor (una
--   pantalla, no la administración de permisos entera), pero igual de
--   irrecuperable sin migración o service_role.
--
--   Se extienden rbac_guard_permission_admin_exists() y
--   rbac_set_role_permissions() con un refuerzo ABSOLUTO (sin transición vía
--   GUC, a diferencia del chequeo de "¿existe algún administrador de rbac.*?"
--   que sí tolera arrancar de un sistema ya roto): "al menos un rol debe
--   conservar la clave", análogo al refuerzo de owner que ya existe para las 3
--   claves rbac.*, pero sin atarlo a un rol fijo —ahora la tienen owner Y
--   admin por diseño—. No se toca el CONSTRAINT TRIGGER en sí (sigue
--   apuntando a las mismas funciones), ni se agrega trigger ni GUC nuevo.
--
-- POR QUÉ EL INSERT DE ROLE_PERMISSIONS DESHABILITA UN TRIGGER
--
--   `supabase db reset` aplica esta migración con el role_permissions INSERT
--   nuevo (una fila que antes no existía, a diferencia del resto de las
--   migraciones que sólo tocan filas ya sembradas) de una forma donde el GUC
--   transaccional `rbac.admin_before` —que `rbac_capture_permission_admin_state()`
--   fija ANTES del INSERT para que el CONSTRAINT TRIGGER sepa que la base
--   está en bootstrap (sin perfiles todavía, antes de que corran los seeds)—
--   no llega seteado al momento en que el trigger DEFERRED evalúa, y el
--   INSERT termina rechazado con el error de "ningún administrador de
--   permisos" aunque nunca se tocó ninguna clave rbac.*. Verificado a mano:
--   el mismo INSERT vía `psql` directo (sin pasar por el runner de
--   migraciones de la CLI) sí respeta el GUC correctamente; es una
--   particularidad de cómo esa herramienta aplica esta migración puntual, no
--   un problema de la lógica en sí. La propia función deja escrita la salida
--   para este caso exacto (`rbac_guard_permission_admin_exists`, hint):
--   "se hace en una migración con el trigger
--   rbac_guard_permission_admin_role_permissions deshabilitado, y se
--   documenta por qué" — eso es lo que hace el bloque de abajo. Es seguro:
--   este INSERT sólo AGREGA una clave, nunca quita ninguna de las 3 rbac.*,
--   así que no hay ningún escenario real de bloqueo que el trigger estuviera
--   evitando acá.
-- =============================================================================


-- ── 1. create_vehicle_state: gate pasa de rol base a la clave ───────────────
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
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

COMMENT ON FUNCTION "public"."create_vehicle_state"("p_name" "text", "p_color" "text", "p_description" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer) IS 'Crea un vehicle_states y audita state_created. Gate: has_permission(logistics.state_config.write) — la misma clave que exige la policy "vehicle_states: owner CRUD" sobre esta tabla desde 20260912110000 (el nombre de la policy quedó del gate viejo; esta funcion es SECURITY DEFINER y saltea RLS, por eso lo reafirma). Unica puerta de alta desde la app: ver 20260907140001.';


-- ── 2. update_vehicle_state: idem, sobre la versión vigente (7 parámetros) ──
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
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

COMMENT ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_name" "text", "p_color" "text", "p_is_initial" boolean, "p_is_final" boolean, "p_sort_order" integer, "p_expected_updated_at" timestamp with time zone) IS 'Edita un vehicle_states (patch parcial: NULL = no tocar) y audita state_updated con old_data/new_data del mismo juego de claves. p_expected_updated_at es bloqueo optimista: si no coincide con updated_at lanza 40001 en vez de pisar el cambio de otra pestana. NULL = sin chequeo. No audita si nada cambio. Gate: has_permission(logistics.state_config.write).';


-- ── 3. add_vehicle_state_transition: idem ────────────────────────────────────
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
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

COMMENT ON FUNCTION "public"."add_vehicle_state_transition"("p_from_state_id" "uuid", "p_to_state_id" "uuid") IS 'Crea una vehicle_state_transitions y audita transition_created. El jsonb lleva los nombres de las dos fases ademas de sus uuids, porque el listado de /actividad no hace joins. Gate: has_permission(logistics.state_config.write).';


-- ── 4. remove_vehicle_state_transition: idem ─────────────────────────────────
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

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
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

COMMENT ON FUNCTION "public"."remove_vehicle_state_transition"("p_id" "uuid") IS 'Borra una vehicle_state_transitions y audita transition_deleted. El insert de auditoria va ANTES del delete porque despues la fila no se puede leer (mismo orden que rbac_delete_role). Gate: has_permission(logistics.state_config.write).';


-- ── 5-6. Las dos policies: rol base → la clave ───────────────────────────────
-- Mismo USING/WITH CHECK que ya usa "vehicle_state_requirements: gestionar".
-- Se conserva el nombre ("owner CRUD"): no aparece en ninguna UI y ningún test
-- ni migración lo referencia por string (confirmado por grep).
ALTER POLICY "vehicle_states: owner CRUD" ON "public"."vehicle_states"
  USING (( SELECT "public"."has_permission"('logistics.state_config.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('logistics.state_config.write'::"text") ));

ALTER POLICY "vehicle_state_transitions: owner CRUD" ON "public"."vehicle_state_transitions"
  USING (( SELECT "public"."has_permission"('logistics.state_config.write'::"text") ))
  WITH CHECK (( SELECT "public"."has_permission"('logistics.state_config.write'::"text") ));


-- ── Seed: admin recibe la clave; owner se asegura defensivamente ────────────
-- Mismo patrón (lookup por roles.key, ON CONFLICT sobre la PK compuesta) que
-- 20260907130000_restore_seed_data_lost_in_squash.sql:127-152. El trigger se
-- deshabilita sólo para este INSERT puntual — ver encabezado ("POR QUÉ EL
-- INSERT... DESHABILITA UN TRIGGER") para el motivo exacto. Es seguro: este
-- INSERT sólo agrega la clave, nunca quita ninguna de las 3 rbac.*.
ALTER TABLE public.role_permissions
  DISABLE TRIGGER rbac_guard_permission_admin_role_permissions;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, m.permission_key
FROM (VALUES
  ('admin', 'logistics.state_config.write'),
  -- Defensivo: no asumir que owner ya la tiene (la base local puede diferir
  -- de producción). ON CONFLICT DO NOTHING si ya está.
  ('owner', 'logistics.state_config.write')
) AS m(role_key, permission_key)
JOIN public.roles r ON r.key = m.role_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

ALTER TABLE public.role_permissions
  ENABLE TRIGGER rbac_guard_permission_admin_role_permissions;


-- ── Catálogo: la descripción de la clave ya no puede decir "solo owner" ─────
UPDATE public.permissions
   SET name = 'Configurar flujo de estados',
       description = 'Definir qué documentos bloquean cada transición de estado del vehículo, y administrar las fases mismas (crear, renombrar, reordenar, jubilar) y sus transiciones. Toca el motor de estados entero: lo tienen owner y admin, no advisor.',
       enforced_at = 'rls:vehicle_state_requirements(all), rls:vehicle_states(all), rls:vehicle_state_transitions(all), fn:create_vehicle_state, fn:update_vehicle_state, fn:add_vehicle_state_transition, fn:remove_vehicle_state_transition'
 WHERE key = 'logistics.state_config.write';


-- ── §9.1 extendido: al menos un rol debe conservar la clave ─────────────────
-- Ver razonamiento completo en el encabezado. Cuerpo completo re-creado
-- (CREATE OR REPLACE reemplaza toda la función): los dos bloques existentes
-- quedan idénticos, se agrega un bloque (3) al final.
CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_missing text[];
begin
  -- (1) Refuerzo sobre el rol de sistema `owner`.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_missing
    from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
   where exists (select 1 from public.roles r where r."key" = 'owner' and r."is_system")
     and not exists (
       select 1
         from public.role_permissions rp
         join public.roles r on r."id" = rp."role_id"
        where r."key" = 'owner' and r."is_system" and rp."permission_key" = k);

  if array_length(v_missing, 1) is not null then
    raise exception
      'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
      array_to_string(v_missing, ', ')
      using errcode = '23514',
            hint = 'Si de verdad hace falta cambiarlo, se hace en una migración con el trigger rbac_guard_permission_admin_role_permissions deshabilitado, y se documenta por qué.';
  end if;

  -- (2) El invariante propiamente dicho, en su forma de TRANSICIÓN: solo se
  -- exige si antes de esta transacción SÍ había administrador. Un sistema que
  -- ya estaba sin administrador tiene que poder repararse (§9.4); uno sano no
  -- puede romperse. El default cuando el GUC no está fijado es '1' —enforcear—,
  -- que es el lado seguro.
  if coalesce(current_setting('rbac.admin_before', true), '1') = '0' then
    return null;
  end if;

  if public.rbac_permission_admin_count() = 0 then
    raise exception
      'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos (§9.1).'
      using errcode = '23514',
            hint = 'Hace falta al menos un perfil no bloqueado que posea rbac.role.write Y rbac.user_role.write. Si el sistema ya quedó así, la salida está en docs/rbac/00-diseno-rbac.md §9.4 y requiere acceso de service_role o a la consola de Supabase.';
  end if;

  -- (3) Refuerzo sobre logistics.state_config.write (§9.1, extendido en
  -- 20260912110000): mismo mecanismo que el refuerzo de owner de (1), pero
  -- sin atarlo a un rol fijo, porque ahora la tienen owner Y admin por
  -- diseño. La dominancia de §4.5 exige que quien otorga un permiso ya lo
  -- tenga, así que perderlo de TODOS los roles lo dejaría irrecuperable por
  -- la app. Sin transición (a diferencia del bloque 2): la migración que lo
  -- introduce garantiza que la condición ya se cumple, así que no hace falta
  -- tolerar un estado previo roto.
  if not exists (
    select 1 from public.role_permissions
     where permission_key = 'logistics.state_config.write')
  then
    raise exception
      'Esta operación dejaría a todos los roles sin logistics.state_config.write (§9.1): nadie podría volver a otorgarla, porque la dominancia de §4.5 exige tenerla para poder darla.'
      using errcode = '23514',
            hint = 'Dejá la clave en al menos un rol (owner o admin) antes de confirmar este cambio.';
  end if;

  return null;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role    record;
  v_before  text[];
  v_after   text[];
  v_unknown text[];
  v_added   text[];
  v_removed text[];
  v_missing text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_after
    from unnest(coalesce("p_permission_keys", array[]::text[])) k
   where btrim(k) <> '';

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_before
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_unknown
    from unnest(v_after) k
   where not exists (select 1 from public.permissions pm where pm."key" = k);

  if array_length(v_unknown, 1) is not null then
    raise exception
      'Estas claves no existen en el catálogo de permisos: %.', array_to_string(v_unknown, ', ')
      using hint = 'El catálogo es fijo por código (§4.6): se siembra por migración y la UI lo muestra en modo lectura.';
  end if;

  -- Las DOS condiciones de §4.5, en el orden en que ayudan a entender el error.
  perform public.rbac_assert_dominates_keys(
    v_before, format('modificar los permisos del rol "%s"', v_role."name"));
  perform public.rbac_assert_dominates_keys(
    v_after, format('dejar al rol "%s" con esos permisos', v_role."name"));

  -- Refuerzo de §9.1 sobre el rol owner, anticipado.
  if v_role."key" = 'owner' and v_role."is_system" then
    select coalesce(array_agg(k order by k), array[]::text[]) into v_missing
      from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
     where k <> all (v_after);

    if array_length(v_missing, 1) is not null then
      raise exception
        'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
        array_to_string(v_missing, ', ')
        using errcode = '23514';
    end if;
  end if;

  -- Refuerzo de §9.1 sobre logistics.state_config.write: análogo al de owner
  -- de arriba, pero sin atarlo a un rol fijo. La dominancia de §4.5 exige que
  -- quien otorga un permiso ya lo tenga, así que perderlo de TODOS los roles
  -- lo volvería irrecuperable por la app (mismo mecanismo que rbac.*, de
  -- alcance menor). Mensaje amigable acá; el CONSTRAINT TRIGGER reafirma lo
  -- mismo al COMMIT si esto se saltea por otro camino.
  if 'logistics.state_config.write' = any (v_before)
     and not ('logistics.state_config.write' = any (v_after))
     and not exists (
       select 1 from public.role_permissions rp
        where rp."role_id" <> "p_role_id"
          and rp."permission_key" = 'logistics.state_config.write')
  then
    raise exception
      'Esta operación dejaría a todos los roles sin logistics.state_config.write (§9.1): nadie podría volver a otorgarla, porque la dominancia de §4.5 exige tenerla para poder darla.'
      using errcode = '23514',
            hint = 'Dejá la clave en al menos un rol (owner o admin) antes de confirmar este cambio.';
  end if;

  select coalesce(array_agg(k order by k), array[]::text[]) into v_added
    from unnest(v_after) k where k <> all (v_before);
  select coalesce(array_agg(k order by k), array[]::text[]) into v_removed
    from unnest(v_before) k where k <> all (v_after);

  if array_length(v_added, 1) is null and array_length(v_removed, 1) is null then
    return;  -- idempotente: nada que hacer, nada que auditar.
  end if;

  delete from public.role_permissions rp
   where rp."role_id" = "p_role_id" and rp."permission_key" <> all (v_after);

  insert into public.role_permissions ("role_id", "permission_key", "granted_by")
  select "p_role_id", k, auth.uid() from unnest(v_added) k;

  -- El mensaje útil de §9.2.1 antes del error de constraint. p_self = false:
  -- vaciar un rol no es "quitarme algo a mí", aunque el efecto me alcance.
  perform public.rbac_assert_permission_admin_remains(false);

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
  values ('role_permissions_changed', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_before)),
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_after),
                             'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed)));
end;
$$;
