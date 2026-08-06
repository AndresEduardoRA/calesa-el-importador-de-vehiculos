-- =============================================================================
-- 20260806280000 — retirar `set_user_role(uuid, user_role)`
-- -----------------------------------------------------------------------------
-- La RPC quedó sin llamante desde que la sesión de la UI eliminó la action
-- `setUserRole()` en favor de `grantRole()` → `rbac_grant_role()`. Seguía viva
-- en la base, ejecutable por cualquier `authenticated`, con su propio gate de
-- rol escrito contra el enum y su propia acción de auditoría.
--
-- 🔴 ORDEN OBLIGATORIO: ESTA MIGRACIÓN VA DESPUÉS DE 20260806270000
--
--   `set_user_role()` era, hasta hoy, el ÚNICO lugar donde vivía el candado
--   "un admin no puede asignar NI QUITAR el rol owner" — o sea la dominancia
--   sobre el rol que el destinatario YA TIENE. Retirarla antes de que
--   `rbac_grant_role()` tuviera esa comprobación habría dejado el sistema con
--   una sola puerta y esa puerta sin candado: peor que como estaba.
--   20260806270000 la puso; recién ahora esta se puede aplicar.
--
-- QUÉ SE COMPROBÓ ANTES DE BORRARLA (todas las superficies, no solo el grep)
--
--   · **TypeScript**: los 44 puntos con `.rpc(` de `src/` —incluido el envoltorio
--     `rpc(supabase, '…')`, que un grep de `.rpc('` se pierde— no la nombran.
--     Las 3 menciones que quedan en `.ts` son COMENTARIOS que explican qué la
--     reemplazó (`usuarios/actions.ts`, `usuarios/page.tsx`,
--     `user-roles-editor.tsx`). La cuarta está en `database.generated.ts`, que
--     se regenera con `pnpm gen:types`.
--   · **Otras funciones**: 3 coincidencias en `pg_proc.prosrc`, las 3 dentro de
--     texto — el comentario de `rbac_sync_user_primary_role`, el `hint` de
--     `rbac_grant_role` y el comentario que le agregó 20260806270000. Ninguna
--     es una llamada.
--   · **Políticas RLS, vistas, triggers, `DEFAULT` de columna, expresiones de
--     índice, `CHECK`, trabajos de `pg_cron` y `pg_depend`**: cero filas en las
--     ocho consultas.
--   · **Seed** (`supabase/seed/*.sql`), **edge functions** y `config.toml`: nada.
--   · **La sonda del smoke** SÍ la nombra: `anon_rpc` ord 3. Se quita en el
--     mismo commit — ver "cambio en el instrumento" abajo.
--
-- `audit_logs.action = 'user_role_changed'` QUEDA HUÉRFANO, Y NO SE ELIMINA
--
--   `set_user_role()` era el ÚNICO escritor de ese valor: la consulta
--   `select proname from pg_proc where prosrc ~ 'user_role_changed'` devuelve
--   exactamente una fila, y es ella. Las RPC nuevas auditan con acciones
--   propias (`user_role_granted` / `user_role_revoked`, §9.2.4), que distinguen
--   además la dirección de la operación — cosa que `user_role_changed` no hacía.
--
--   La etiqueta se queda en el enum `log_action`, por la misma razón que
--   20260806230000 dejó `lead_password_changed` y `lead_viewed_profile`:
--   PostgreSQL no tiene `ALTER TYPE … DROP VALUE`. Sacarla exige recrear el
--   tipo entero y reescribir `audit_logs.action` con su índice
--   `idx_audit_action` — una reescritura completa de la tabla de auditoría a
--   cambio de nada, porque **una etiqueta de enum sin filas no concede ningún
--   permiso ni abre ninguna superficie**. En local hay 0 filas que la usen; en
--   remoto puede haber filas históricas, que además hay que CONSERVAR: son el
--   registro de los cambios de rol anteriores a las RPC nuevas, y §9.4 ③ cuenta
--   con ellas para reconstruir el estado previo.
--
--   Si alguna vez hay que sacarla, el momento es junto a otra migración que ya
--   reescriba `audit_logs`, no en una propia.
--
-- LO QUE SE PIERDE, Y POR QUÉ NO IMPORTA
--
--   `set_user_role()` era la única RPC de escritura de roles que NO pasaba por
--   el sistema de permisos: su gate era `get_my_role() in ('admin','owner')`,
--   comparación directa contra el enum. Con ella se va el último camino por el
--   que se podía cambiar un rol base sin `rbac.user_role.write` y sin dominancia.
--   Queda un solo camino desde la aplicación —`rbac_grant_role()`— y el camino
--   por RLS (`profiles: admin editar` / `profiles: owner editar`), que ya lleva
--   su propio candado `role <> 'owner'` en el `USING` y en el `WITH CHECK`.
--
-- REVERSIÓN
--
--   Reponer la función tal como la dejó 20260803170000 (§ del guardia
--   `assert_not_blocked`) con su `GRANT EXECUTE … TO authenticated`, y reponer
--   la sonda 3 de `anon_rpc` en `scripts/rbac-smoke.sql`.
--
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · Nada la referencia — comprobado en la propia migración
-- -----------------------------------------------------------------------------
-- El grep del repositorio se hace una vez, en una máquina, contra una copia del
-- código. Esto se vuelve a evaluar contra el catálogo de CADA base donde se
-- aplique la migración, incluida producción: si allá alguien dejó una política,
-- una vista o un trigger que la nombra, el despliegue aborta en vez de dejar un
-- objeto roto.
DO $refs$
DECLARE
  v_fn   oid;
  v_refs text[] := array[]::text[];
BEGIN
  SELECT p.oid INTO v_fn FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'set_user_role';

  IF v_fn IS NULL THEN
    RAISE NOTICE 'RBAC P17 §1: set_user_role ya no existe — nada que hacer.';
    RETURN;
  END IF;

  SELECT coalesce(array_agg(ref ORDER BY ref), array[]::text[]) INTO v_refs FROM (
    SELECT 'policy:' || polname AS ref FROM "pg_policy"
      WHERE pg_get_expr(polqual, polrelid) ~ '\mset_user_role\s*\('
         OR pg_get_expr(polwithcheck, polrelid) ~ '\mset_user_role\s*\('
    UNION ALL
    SELECT 'view:' || c.relname FROM "pg_class" c
      WHERE c.relkind IN ('v', 'm') AND pg_get_viewdef(c.oid) ~ '\mset_user_role\s*\('
    UNION ALL
    SELECT 'trigger:' || t.tgname FROM "pg_trigger" t WHERE t.tgfoid = v_fn
    UNION ALL
    SELECT 'default:' || d.adrelid::regclass::text FROM "pg_attrdef" d
      WHERE pg_get_expr(d.adbin, d.adrelid) ~ '\mset_user_role\s*\('
    UNION ALL
    SELECT 'index:' || i.indexrelid::regclass::text FROM "pg_index" i
      WHERE pg_get_indexdef(i.indexrelid) ~ '\mset_user_role\s*\('
    UNION ALL
    SELECT 'constraint:' || k.conname FROM "pg_constraint" k
      WHERE pg_get_constraintdef(k.oid) ~ '\mset_user_role\s*\('
    UNION ALL
    SELECT 'cron:' || j.jobname FROM "cron"."job" j WHERE j.command ~ '\mset_user_role\s*\('
    UNION ALL
    -- Llamadas REALES desde otra función: `perform/select/:= public.set_user_role(`.
    -- Las menciones en comentarios y en textos de `hint` no cuentan, y hay tres.
    SELECT 'function:' || p.proname FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.oid <> v_fn
        AND p.prosrc ~ '(perform|select|:=)\s+public\.set_user_role\s*\('
  ) s;

  IF array_length(v_refs, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'RBAC P17 §1: set_user_role todavía tiene llamantes: %', array_to_string(v_refs, ', ');
  END IF;

  RAISE NOTICE 'RBAC P17 §1: OK — sin llamantes en políticas, vistas, triggers, defaults, índices, constraints, cron ni otras funciones.';
END
$refs$;


-- -----------------------------------------------------------------------------
-- §2 · Requisito previo: el candado que se va tiene que estar en su reemplazo
-- -----------------------------------------------------------------------------
-- Sin esto, aplicar los archivos en otro orden (o aplicar solo este en un
-- entorno donde 20260806270000 falló) dejaría el sistema SIN la comprobación
-- sobre el rol actual del destinatario, que es justo lo que `set_user_role()`
-- garantizaba con su regla hardcodeada.
DO $prereq$
DECLARE
  v_src text;
BEGIN
  SELECT p.prosrc INTO v_src FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rbac_grant_role';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'RBAC P17 §2: rbac_grant_role no existe: no hay reemplazo para set_user_role.';
  END IF;

  IF v_src !~ 'v_cur_keys' THEN
    RAISE EXCEPTION
      'RBAC P17 §2: rbac_grant_role no tiene la dominancia sobre el rol actual del destinatario (20260806270000). Retirar set_user_role() ahora dejaría el sistema sin ese candado.';
  END IF;

  RAISE NOTICE 'RBAC P17 §2: OK — rbac_grant_role ya exige dominancia sobre el rol actual (20260806270000 aplicada).';
END
$prereq$;


-- -----------------------------------------------------------------------------
-- §3 · El DROP
-- -----------------------------------------------------------------------------
-- Sin `CASCADE`, a propósito: si algo dependiera de ella —contra lo que §1
-- comprobó— el `DROP` falla y la migración aborta, en vez de llevarse por
-- delante el objeto dependiente.
DROP FUNCTION IF EXISTS "public"."set_user_role"("uuid", "public"."user_role");


-- -----------------------------------------------------------------------------
-- §4 · Verificación posterior
-- -----------------------------------------------------------------------------
DO $after$
DECLARE
  v_n bigint;
BEGIN
  IF EXISTS (
    SELECT 1 FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'set_user_role'
  ) THEN
    RAISE EXCEPTION 'RBAC P17 §4: set_user_role sigue existiendo';
  END IF;

  -- El reemplazo tiene que seguir en pie y siendo ejecutable: si el DROP se
  -- hubiera llevado algo de más, esto lo delata en el acto.
  IF NOT has_function_privilege('authenticated', 'public.rbac_grant_role(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'RBAC P17 §4: authenticated no puede ejecutar rbac_grant_role';
  END IF;

  -- La etiqueta de enum se queda. Se informa cuántas filas la usan, porque en
  -- remoto el número puede no ser 0 y esas filas son historia que se conserva.
  SELECT count(*) INTO v_n FROM "public"."audit_logs" WHERE "action" = 'user_role_changed';
  RAISE NOTICE
    'RBAC P17 §4: OK — set_user_role retirada; rbac_grant_role intacta. La etiqueta user_role_changed queda huérfana (% fila(s) históricas) y NO se elimina del enum: no hay ALTER TYPE … DROP VALUE y una etiqueta sin escritor no concede nada.', v_n;
END
$after$;
