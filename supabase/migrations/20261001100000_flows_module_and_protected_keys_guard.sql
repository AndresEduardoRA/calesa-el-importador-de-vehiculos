-- =============================================================================
-- 20261001100000 — Módulo «Flujos» en la matriz + guardián por arreglo de claves
-- -----------------------------------------------------------------------------
-- Paso A1 de docs/repuestos-y-flujos.md (§12, bloque A). Repuestos va a
-- necesitar su propia clave de configuración de flujo (`flows.parts.write`,
-- B2) agrupada junto a la de vehículos en una pantalla con pestañas — hoy
-- `logistics.state_config.write` vive sola bajo el módulo `logistics`, mezclada
-- con las claves operativas de la cadena (documentos, gastos, embarques,
-- aduana). Este paso solo mueve esa fila de módulo y generaliza el guardián
-- que la protege; no crea `flows.parts.write` ni ninguna tabla de repuestos
-- (eso es B1/B2).
--
-- 1) METADATOS DE `logistics.state_config.write` (§5.2)
--
--    UPDATE por `key` (el catálogo es FIJO POR CÓDIGO, §4.6): module pasa de
--    'logistics' a 'flows', junto con `name` y `description`. La CLAVE no
--    cambia — renombrarla obligaría a tocar sus 2 policies, sus 4 RPC
--    (create/update_vehicle_state, add/remove_vehicle_state_transition) y el
--    guardián de (2) más abajo, para cero beneficio funcional. Mismo patrón
--    exacto que ya usó 20260912110000 para esta misma fila (ese `UPDATE` tocó
--    `name`/`description`/`enforced_at`; este solo agrega `module`).
--
--    La fila queda violando la convención `clave = módulo.recurso.acción`
--    (`logistics.*` con `module = 'flows'`): queda dicho en su propia
--    `description` y en docs/DECISIONES.md, para que quien la lea en la matriz
--    o en el catálogo no lo lea como un error de tipeo.
--
-- 2) GUARDIÁN: DE "ESTA CLAVE PUNTUAL" A UN ARREGLO DE CLAVES PROTEGIDAS
--
--    `rbac_guard_permission_admin_exists()` (CONSTRAINT TRIGGER diferido) y
--    `rbac_set_role_permissions()` (el chequeo amable, antes del COMMIT) cada
--    una tenían un bloque que hablaba por su nombre de
--    `logistics.state_config.write` únicamente: "si ningún rol más la tiene,
--    rechazar". B2 va a necesitar exactamente el mismo refuerzo para
--    `flows.parts.write` el día que nazca, y la alternativa de copiar el
--    bloque entero una vez por clave nueva es la clase de duplicación que este
--    paso evita desde ya. Las dos funciones pasan a recorrer un arreglo
--    (`array['logistics.state_config.write']`, **una sola clave por ahora** —
--    agregar `flows.parts.write` en B2 es sumar un literal al arreglo, no
--    tocar la lógica) y reportan TODAS las claves que quedarían sin ningún rol
--    en el mismo mensaje, no solo la primera.
--
--    Mismo cuerpo que `20260912120000_fix_state_config_guard_order.sql`
--    (que ya tiene el bloque de `state_config.write` ANTES del `return null;`
--    del camino de reparación de §9.4 — ver esa migración para por qué el
--    orden importa) con el bloque (2) generalizado a un loop. Los bloques (1)
--    (refuerzo sobre `owner`) y (3) (invariante de transición, con el `return`
--    de reparación) quedan carácter por carácter iguales.
--
--    `rbac_set_role_permissions()` no tiene el bug de orden (su refuerzo ya
--    estaba antes de cualquier `return` desde 20260912110000): se generaliza
--    el mismo bloque, sin reordenar nada más.
--
--    Mensaje: antes decía "...sin logistics.state_config.write" (una clave
--    fija); ahora lista las claves del arreglo que quedarían huérfanas
--    (`array_to_string`), así que con una sola clave protegida el texto es
--    idéntico en sustancia al de antes (ver docs/rbac/README.md §Historial
--    si esto llegara a mover `baseline.csv`: no debería, el barrido no fuerza
--    este camino de error).
--
-- 3) `MODULE_LABEL` (TypeScript)
--
--    Suma `flows: 'Flujos'` (ya tiene un consumidor real: esta misma
--    migración) y `parts: 'Repuestos'` (todavía sin ninguna fila de
--    `permissions` — `flows.parts.write` nace en B2 — pero adelantada acá
--    porque el lookup tiene caída al valor crudo y es más simple verla llegar
--    ya con su etiqueta que acordarse de agregarla cuando nazca la primera
--    clave de `parts`).
--
-- SIN REVOKE DE `anon` NUEVO: no se crea ninguna función — las dos que cambian
-- ya existían y conservan los grants que tenían (`CREATE OR REPLACE` no toca
-- ACLs).
-- =============================================================================


-- ── 1. Metadatos de la clave: module + name + description ──────────────────
BEGIN;

UPDATE public.permissions
   SET module      = 'flows',
       name        = 'Configurar el flujo de vehículos',
       description = 'Definir qué documentos o datos bloquean cada transición de estado del vehículo, y administrar las fases mismas (crear, renombrar, reordenar, jubilar) y sus transiciones. Agrupada en el módulo «Flujos» junto con "Configurar el flujo de repuestos" (flows.parts.write, aún sin nacer): las dos gobiernan /configuracion/flujos, una pestaña cada una. La CLAVE sigue empezando con "logistics." por historia — no se renombra (tocaría sus policies, sus 4 RPC y este mismo guardián) — así que es la única fila del catálogo cuyo module no coincide con el prefijo de su key; ver docs/DECISIONES.md.'
 WHERE key = 'logistics.state_config.write';


-- ── 2a. rbac_guard_permission_admin_exists(): bloque (2) generalizado ───────
-- Cuerpo tomado de 20260912120000 (ya tiene el orden correcto, antes del
-- `return null` de reparación de §9.4); solo cambia el bloque (2).
CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_missing         text[];
  v_protected_keys  text[] := array['logistics.state_config.write'];
  v_orphaned_keys   text[];
begin
  -- (1) Refuerzo sobre el rol de sistema `owner`. Sin cambios.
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

  -- (2) Refuerzo sobre el ARREGLO de claves protegidas (§9.1, extendido en
  -- 20260912110000/20260912120000 para logistics.state_config.write sola;
  -- generalizado acá en 20261001100000 para que sumar flows.parts.write en B2
  -- sea agregar un literal a v_protected_keys, no tocar esta lógica).
  -- ABSOLUTO, como (1) — nunca se salta por el GUC de transición de (3) —:
  -- §9.4 es exclusivamente sobre el lockout de rbac.*, se repara reasignando
  -- el ROL owner vía user_roles, nunca toca role_permissions, así que no
  -- necesita (ni puede pedir) pasar por acá.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_orphaned_keys
    from unnest(v_protected_keys) k
   where not exists (
     select 1 from public.role_permissions where permission_key = k);

  if array_length(v_orphaned_keys, 1) is not null then
    raise exception
      'Esta operación dejaría a todos los roles sin: % (§9.1). Nadie podría volver a otorgar esas claves, porque la dominancia de §4.5 exige tenerlas para poder darlas.',
      array_to_string(v_orphaned_keys, ', ')
      using errcode = '23514',
            hint = 'Dejá cada clave listada en al menos un rol antes de confirmar este cambio.';
  end if;

  -- (3) El invariante propiamente dicho, en su forma de TRANSICIÓN. Sin cambios.
  if coalesce(current_setting('rbac.admin_before', true), '1') = '0' then
    return null;
  end if;

  if public.rbac_permission_admin_count() = 0 then
    raise exception
      'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos (§9.1).'
      using errcode = '23514',
            hint = 'Hace falta al menos un perfil no bloqueado que posea rbac.role.write Y rbac.user_role.write. Si el sistema ya quedó así, la salida está en docs/rbac/00-diseno-rbac.md §9.4 y requiere acceso de service_role o a la consola de Supabase.';
  end if;

  return null;
end;
$$;


-- ── 2b. rbac_set_role_permissions(): el chequeo amable, mismo arreglo ───────
-- Cuerpo tomado de 20260912110000 (nunca tuvo el bug de orden): se generaliza
-- únicamente el bloque "Refuerzo de §9.1 sobre logistics.state_config.write".
CREATE OR REPLACE FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role           record;
  v_before         text[];
  v_after          text[];
  v_unknown        text[];
  v_added          text[];
  v_removed        text[];
  v_missing        text[];
  v_protected_keys text[] := array['logistics.state_config.write'];
  v_orphaned_keys  text[];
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

  -- Refuerzo de §9.1 sobre el ARREGLO de claves protegidas: análogo al de
  -- owner de arriba, pero sin atarlo a un rol fijo. Generalizado en
  -- 20261001100000 (antes solo cubría logistics.state_config.write) para que
  -- sumar flows.parts.write en B2 sea agregar un literal, no tocar esta
  -- lógica. La dominancia de §4.5 exige que quien otorga un permiso ya lo
  -- tenga, así que perderlo de TODOS los roles lo volvería irrecuperable por
  -- la app (mismo mecanismo que rbac.*, de alcance menor). Mensaje amigable
  -- acá; el CONSTRAINT TRIGGER reafirma lo mismo al COMMIT si esto se saltea
  -- por otro camino.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_orphaned_keys
    from unnest(v_protected_keys) k
   where k = any (v_before)
     and not (k = any (v_after))
     and not exists (
       select 1 from public.role_permissions rp
        where rp."role_id" <> "p_role_id"
          and rp."permission_key" = k);

  if array_length(v_orphaned_keys, 1) is not null then
    raise exception
      'Esta operación dejaría a todos los roles sin: % (§9.1). Nadie podría volver a otorgar esas claves, porque la dominancia de §4.5 exige tenerlas para poder darlas.',
      array_to_string(v_orphaned_keys, ', ')
      using errcode = '23514',
            hint = 'Dejá cada clave listada en al menos un rol (owner o admin) antes de confirmar este cambio.';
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

COMMIT;
