-- =============================================================================
-- 20260912120000 — Arregla el orden del refuerzo de logistics.state_config.write
-- -----------------------------------------------------------------------------
-- BUG en 20260912110000_admin_vehicle_state_config_write.sql: al agregar el
-- bloque (3) de `rbac_guard_permission_admin_exists()` (refuerzo sobre
-- `logistics.state_config.write`), quedó FÍSICAMENTE DESPUÉS del `return
-- null;` anticipado del bloque (2) —el que se salta cuando `rbac.admin_before
-- = '0'`, el camino de reparación de §9.4—. El comentario del bloque (3) decía
-- "absoluto... a diferencia del bloque 2", pero el código no cumplía esa
-- promesa: con el GUC en '0', la función retornaba antes de llegar al bloque
-- (3), así que una operación podía vaciar `logistics.state_config.write` de
-- TODOS los roles sin que nada la frenara —exactamente el estado
-- irrecuperable que el bloque existe para impedir, porque la dominancia de
-- §4.5 hace que nadie pueda volver a otorgar una clave que ya no tiene nadie—.
--
-- El bloque (1) (refuerzo sobre `owner`) sí estaba antes del `return` desde el
-- squash original y siempre se evaluó — es el patrón correcto, el que el de
-- `state_config.write` debía imitar desde el principio.
--
-- POR QUÉ MOVERLO NO INTERFIERE CON LA REPARACIÓN DE §9.4
--
--   §9.4 (docs/rbac/00-diseno-rbac.md) es exclusivamente sobre el lockout de
--   las claves rbac.* (rbac.role.write, rbac.user_role.write, rbac.role.read).
--   Su único remedio concreto (rescate ①) es reasignar el ROL owner a una
--   persona vía `insert into user_roles (...)` — nunca escribe en
--   `role_permissions`. El bloque de state_config.write sólo LEE
--   `role_permissions` para esa clave puntual; como el rescate de §9.4 nunca
--   toca esa tabla, no puede chocar con este refuerzo, sin importar en qué
--   posición esté. El bloque (1) ya demuestra esto: es absoluto desde
--   siempre y coexiste con el rescate de §9.4 sin problema, por la misma
--   razón. Rescate ② (`session_replication_role = replica`) desactiva el
--   trigger entero — el orden interno no importa. Rescate ③ (reconstrucción
--   desde audit_logs) y ④ (PITR) tampoco dependen del orden de los bloques.
--
--   Gap preexistente, no introducido ni agravado por este fix: si
--   `role_permissions` quedara alguna vez vaciada de `logistics.state_config.write`
--   Y de las claves rbac.* a la vez, §9.4 tampoco tendría remedio para la
--   parte de state_config.write (el rescate no restituye filas de
--   `role_permissions`). Ya era así antes de esta migración.
--
-- SIN TEST AUTOMATIZADO NUEVO
--
--   No existe ningún test (`*.test.ts`, sql-parity, o cualquier otro) que
--   cubra `rbac_guard_permission_admin_exists()` ni el mecanismo anti-bloqueo
--   de §9.1 en general — sólo `scripts/rbac-smoke.sql` (script manual de
--   humo), que verifica el estado sano actual pero nunca fuerza
--   `rbac.admin_before = '0'` ni ejercita el camino de reparación. No se monta
--   andamiaje de test nuevo para este fix puntual; la verificación es manual
--   por SQL y queda documentada en docs/DECISIONES.md.
--
-- `rbac_set_role_permissions()` NO se toca: su propio refuerzo sobre
-- `logistics.state_config.write` (agregado en la misma migración anterior) ya
-- está antes de cualquier `return` de esa función — no tiene este bug.
-- =============================================================================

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

  -- (2) Refuerzo sobre logistics.state_config.write (§9.1, extendido en
  -- 20260912110000; reordenado acá en 20260912120000). ABSOLUTO, como (1) —
  -- nunca se salta por el GUC de transición de (3) —: §9.4 es exclusivamente
  -- sobre el lockout de rbac.*, se repara reasignando el ROL owner vía
  -- user_roles, nunca toca role_permissions, así que no necesita (ni puede
  -- pedir) pasar por acá. Sin esto antes de (3), una reparación de §9.4 con
  -- `rbac.admin_before = '0'` podía vaciar esta clave de todos los roles sin
  -- que nada lo frenara — la dominancia de §4.5 exige que quien otorga un
  -- permiso ya lo tenga, así que eso la hubiera dejado irrecuperable por la
  -- app.
  if not exists (
    select 1 from public.role_permissions
     where permission_key = 'logistics.state_config.write')
  then
    raise exception
      'Esta operación dejaría a todos los roles sin logistics.state_config.write (§9.1): nadie podría volver a otorgarla, porque la dominancia de §4.5 exige tenerla para poder darla.'
      using errcode = '23514',
            hint = 'Dejá la clave en al menos un rol (owner o admin) antes de confirmar este cambio.';
  end if;

  -- (3) El invariante propiamente dicho, en su forma de TRANSICIÓN: solo se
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

  return null;
end;
$$;
