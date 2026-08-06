-- =============================================================================
-- 20260806290000 — revocar el `EXECUTE` de `authenticated` sobre las 9 funciones
--                  internas que quedaban: trabajos de cron, fan-outs y ayudantes
-- -----------------------------------------------------------------------------
-- 20260806240000 cerró la décima (`notify_duplicate_lead_attempt`) y dejó a las
-- otras nueve **medidas en el baseline** (sección `internal_rpc`, `granted`) en
-- vez de en un comentario, precisamente para que esta migración fuera un diff
-- explicable. Esto es esa migración.
--
-- CÓMO SE DERIVÓ EL CONJUNTO — por predicado, no por copiar el número
--
--   Candidatas: funciones de `public`, `prokind = 'f'`, que NO devuelven
--   `trigger`, con `EXECUTE` para `authenticated`, y que **tienen efectos**
--   (`provolatile = 'v'`, o sea que escriben) o son ayudantes sin operación de
--   usuario detrás. De ahí se descartó todo lo que tuviera un llamante legítimo:
--
--     ① **Llamante en el frontend.** Los 44 puntos de `src/` con `.rpc(` —
--        contando el envoltorio `rpc(supabase, '…')`, que un grep de `.rpc('`
--        se pierde y que dejaría fuera a `delete_quote`, `set_quote_status` y
--        otras cuatro.
--     ② **Referencia en una política RLS, una vista, un índice, un `DEFAULT`
--        o un `CHECK`.** Acá está el contraejemplo que obliga a mirar una por
--        una en vez de razonar por analogía: **`get_lead_phone()` NO se puede
--        tocar**. La vista `leads_safe` es `security_invoker = true`, así que
--        cuando un asesor la consulta esa función se ejecuta **con su propio
--        privilegio**: revocarle el `EXECUTE` rompería el listado de leads
--        entero. Es un ayudante interno con todas las letras y aun así el
--        `GRANT` es obligatorio.
--     ③ **Funciones de trigger.** `log_*`, `set_updated_at`, `handle_new_user`,
--        `notify_push_webhook`, los `rbac_*_guard`… PostgreSQL rechaza
--        invocarlas directo (`trigger functions can only be called as
--        triggers`), así que el `GRANT` no concede nada.
--
--   Lo que queda son EXACTAMENTE NUEVE, el mismo conjunto que anotó
--   20260806240000 — verificado, no heredado:
--
--   | Función                             | Quién la invoca DE VERDAD                    | Con qué privilegio |
--   | ----------------------------------- | -------------------------------------------- | ------------------ |
--   | `get_owner_id()`                    | process_ended_auctions, reassign_advisor     | SECDEF de postgres |
--   | `seed_default_pipeline(uuid)`       | seed_pipeline_on_profile (trigger),          | SECDEF de postgres |
--   |                                     | create_lead_opportunity (trigger),           |                    |
--   |                                     | create_opportunity (RPC)                     |                    |
--   | `notify_auction_ended(uuid)`        | process_ended_auctions                       | SECDEF de postgres |
--   | `notify_vehicle_state_change(…)`    | change_vehicle_state                         | SECDEF de postgres |
--   | `process_ended_auctions()`          | cron.job `auctions-process-ended`            | username=postgres  |
--   | `notify_auctions_ending_soon()`     | cron.job `auctions-ending-soon`              | username=postgres  |
--   | `notify_customs_tax_due()`          | cron.job `logistics-customs-tax-due`         | username=postgres  |
--   | `notify_shipment_eta_due()`         | cron.job `logistics-shipment-eta`            | username=postgres  |
--   | `notify_stalled_logistics_vehicles()`| cron.job `logistics-stalled-vehicles`       | username=postgres  |
--
--   **Ninguna necesita el `GRANT` del llamante.** Dentro de una `SECURITY
--   DEFINER`, PostgreSQL comprueba el `EXECUTE` de lo que se invoca contra el
--   **dueño**, no contra el rol de sesión; las cinco de cron corren como
--   `postgres`, que es el dueño de las nueve. Es la misma verificación del
--   punto A de 20260806240000, repetida una por una.
--
--   Ninguna quedó fuera del alcance: cero de las nueve tiene llamante
--   autenticado desde el frontend.
--
-- LA QUE RECIBE AL ACTOR POR PARÁMETRO — donde esto no es higiene
--
--   **`seed_default_pipeline(p_owner_id uuid)`** es la única del grupo con el
--   patrón `p_caller`, y por eso su `EXECUTE` no era solo un privilegio de más:
--   era **falsificación**, igual que `notify_duplicate_lead_attempt`. El
--   parámetro no se compara con `auth.uid()` en ningún momento, y el cuerpo
--   hace `insert into pipelines (owner_id, …) values (p_owner_id, …)` más las 5
--   etapas. Cualquier autenticado podía crearle a un tercero un embudo
--   "por defecto" a su nombre — y como la función devuelve el id del embudo ya
--   existente si lo hay, tampoco fallaba de forma visible.
--
--   Las otras ocho no llevan identidad en la firma. Las dos de fan-out
--   (`notify_auction_ended`, `notify_vehicle_state_change`) igual permitían
--   fabricar notificaciones a todos los admin/owner sobre un vehículo
--   arbitrario, sin ser el actor de nada: no es suplantación, es contenido
--   inventado en la bandeja de otro. Las cinco de cron hacen fan-out sobre
--   TODA la base y estaban a un `POST /rest/v1/rpc/` de distancia de cualquiera
--   con sesión.
--
-- QUÉ **NO** HACE ESTA MIGRACIÓN
--
--   · **No toca `service_role`**, por el mismo motivo que 20260806240000: es la
--     clave de servidor, ya equivalente a `postgres` para lo que aquí importa.
--   · **No toca `postgres`**, que es quien las invoca de verdad.
--   · **No reescribe `seed_default_pipeline()` para tomar `auth.uid()`.** Sus
--     tres llamantes le pasan un `owner_id` que NO es siempre el llamante
--     (`create_lead_opportunity` le pasa `new.created_by`), así que cambiar la
--     firma sería un cambio de contrato, no un endurecimiento. Sin `EXECUTE`,
--     el único que puede elegir ese parámetro es `postgres`.
--   · **No toca `assert_authenticated()` / `assert_not_blocked()`**, que
--     `authenticated` también puede ejecutar. Son guardias sin efectos: no
--     escriben nada y lo único que revelan es si uno mismo está bloqueado, que
--     ya se lee de la propia fila de `profiles`. Revocarlas no cierra ninguna
--     superficie y es una decisión aparte.
--   · **No toca `get_analytics()`**, que hoy tampoco tiene llamante en `src/`.
--     No es un ayudante interno: es una operación de usuario con su propio gate
--     de rol. Que esté sin uso es código muerto, no un agujero, y retirarla es
--     otra sesión con su propio criterio.
--
-- REVERSIÓN
--
--   `grant execute on function public.<fn>(<args>) to authenticated;` para las
--   nueve. Los `COMMENT` no necesitan revertirse.
--
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · Los REVOKE
-- -----------------------------------------------------------------------------
-- Se revoca también a PUBLIC en la misma sentencia: es la lección medida de
-- 20260803180000, donde revocar solo a `anon` no cerró nada porque el privilegio
-- llegaba por el término de PUBLIC que PostgreSQL concede por defecto. Hoy las
-- nueve tienen ACL explícito y ningún término de PUBLIC, pero la sentencia es
-- idempotente y deja el resultado fijado pase lo que pase en remoto.
REVOKE EXECUTE ON FUNCTION "public"."get_owner_id"()                       FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."seed_default_pipeline"("uuid")        FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."notify_auction_ended"("uuid")         FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."notify_vehicle_state_change"("uuid", "uuid", "uuid")
                                                                           FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."process_ended_auctions"()             FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."notify_auctions_ending_soon"()        FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."notify_customs_tax_due"()             FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."notify_shipment_eta_due"()            FROM "authenticated", PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."notify_stalled_logistics_vehicles"()  FROM "authenticated", PUBLIC;


-- -----------------------------------------------------------------------------
-- §2 · Que quede dicho en el catálogo, no solo en esta migración
-- -----------------------------------------------------------------------------
COMMENT ON FUNCTION "public"."get_owner_id"() IS
  'Ayudante INTERNO: el uuid del primer dueño activo y no bloqueado. Lo usan '
  'process_ended_auctions() y reassign_advisor(), las dos SECURITY DEFINER de '
  'postgres. Sin EXECUTE para authenticated desde 20260806290000. '
  'NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."seed_default_pipeline"("uuid") IS
  'Ayudante INTERNO del alta de perfil y de la creacion de oportunidades: crea '
  'el embudo por defecto con sus 5 etapas. Recibe al DUEÑO POR PARAMETRO '
  '(p_owner_id) y no lo compara con auth.uid(), asi que invocarla directo '
  'permitia crearle a un tercero un embudo a su nombre. Sin EXECUTE para '
  'authenticated desde 20260806290000; sus tres llamantes '
  '(seed_pipeline_on_profile, create_lead_opportunity, create_opportunity) son '
  'SECURITY DEFINER de postgres y no lo necesitan. '
  'NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."notify_auction_ended"("uuid") IS
  'Fan-out INTERNO de notificaciones: avisa a admin/owner y al creador que la '
  'subasta de un vehiculo termino. Lo invoca process_ended_auctions() (cron). '
  'Sin EXECUTE para authenticated desde 20260806290000: con el, cualquiera con '
  'sesion fabricaba notificaciones sobre un vehiculo arbitrario. '
  'NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."notify_vehicle_state_change"("uuid", "uuid", "uuid") IS
  'Fan-out INTERNO de notificaciones del cambio de estado de un vehiculo. Lo '
  'invoca change_vehicle_state(), SECURITY DEFINER de postgres, DESPUES de '
  'validar la transicion. Sin EXECUTE para authenticated desde 20260806290000: '
  'con el, se anunciaba un cambio de estado que nunca ocurrio. '
  'NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."process_ended_auctions"() IS
  'Trabajo de pg_cron (auctions-process-ended, cada 5 min, username=postgres): '
  'cierra las subastas vencidas y dispara notify_auction_ended(). Sin EXECUTE '
  'para authenticated desde 20260806290000. '
  'NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."notify_auctions_ending_soon"() IS
  'Trabajo de pg_cron (auctions-ending-soon, cada 10 min, username=postgres). '
  'Fan-out sobre toda la base. Sin EXECUTE para authenticated desde '
  '20260806290000. NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."notify_customs_tax_due"() IS
  'Trabajo de pg_cron (logistics-customs-tax-due, diario, username=postgres). '
  'Fan-out sobre toda la base. Sin EXECUTE para authenticated desde '
  '20260806290000. NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."notify_shipment_eta_due"() IS
  'Trabajo de pg_cron (logistics-shipment-eta, diario, username=postgres). '
  'Fan-out sobre toda la base. Sin EXECUTE para authenticated desde '
  '20260806290000. NO concederle EXECUTE a un rol de aplicacion.';

COMMENT ON FUNCTION "public"."notify_stalled_logistics_vehicles"() IS
  'Trabajo de pg_cron (logistics-stalled-vehicles, diario, username=postgres). '
  'Fan-out sobre toda la base. Sin EXECUTE para authenticated desde '
  '20260806290000. NO concederle EXECUTE a un rol de aplicacion.';


-- -----------------------------------------------------------------------------
-- §3 · Verificación en línea — el par que hace correcto a cada REVOKE
-- -----------------------------------------------------------------------------
-- (a) `authenticated` y `anon` ya no las alcanzan.
-- (b) Cada llamante declarado existe, es SECURITY DEFINER y su dueño CONSERVA
--     el EXECUTE — que es lo único que mantiene vivo el camino interno.
-- (c) Ninguna aparece en una política RLS, una vista, un índice, un DEFAULT ni
--     un CHECK, donde el privilegio sí haría falta (el caso `get_lead_phone` /
--     `leads_safe`, que por eso NO está en la lista).
-- (d) Los 5 trabajos de cron siguen registrados con un `username` que puede
--     ejecutarlas.
DO $verify$
DECLARE
  f       record;
  v_fn    oid;
  v_bad   integer := 0;
  v_refs  text[];
  v_owner text;
BEGIN
  FOR f IN
    SELECT * FROM (VALUES
      ('get_owner_id',                      'public.get_owner_id()',                                     'process_ended_auctions,reassign_advisor',                              null),
      ('seed_default_pipeline',             'public.seed_default_pipeline(uuid)',                        'seed_pipeline_on_profile,create_lead_opportunity,create_opportunity', null),
      ('notify_auction_ended',              'public.notify_auction_ended(uuid)',                         'process_ended_auctions',                                              null),
      ('notify_vehicle_state_change',       'public.notify_vehicle_state_change(uuid,uuid,uuid)',        'change_vehicle_state',                                                null),
      ('process_ended_auctions',            'public.process_ended_auctions()',                           '',                                                                    'auctions-process-ended'),
      ('notify_auctions_ending_soon',       'public.notify_auctions_ending_soon()',                      '',                                                                    'auctions-ending-soon'),
      ('notify_customs_tax_due',            'public.notify_customs_tax_due()',                           '',                                                                    'logistics-customs-tax-due'),
      ('notify_shipment_eta_due',           'public.notify_shipment_eta_due()',                          '',                                                                    'logistics-shipment-eta'),
      ('notify_stalled_logistics_vehicles', 'public.notify_stalled_logistics_vehicles()',                '',                                                                    'logistics-stalled-vehicles')
    ) v(nm, sig, callers, cronjob)
  LOOP
    v_fn := f.sig::regprocedure::oid;

    -- (a)
    IF has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3(a): authenticated todavía puede ejecutar %', f.sig;
    END IF;
    IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3(a): anon puede ejecutar % (¿GRANT a PUBLIC?)', f.sig;
    END IF;

    -- (b)
    IF f.callers <> '' THEN
      FOR v_owner IN SELECT unnest(string_to_array(f.callers, ','))
      LOOP
        IF NOT EXISTS (
          SELECT 1 FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname = v_owner
             AND p.prosecdef
             AND has_function_privilege(p.proowner::regrole::text, v_fn, 'EXECUTE')
        ) THEN
          v_bad := v_bad + 1;
          RAISE WARNING 'RBAC P17 §3(b): el llamante %() de % no existe, no es SECURITY DEFINER, o su dueño no puede ejecutarla.', v_owner, f.sig;
        END IF;
      END LOOP;
    END IF;

    -- (c)
    SELECT coalesce(array_agg(ref ORDER BY ref), array[]::text[]) INTO v_refs FROM (
      SELECT 'policy:' || polname AS ref FROM "pg_policy"
        WHERE pg_get_expr(polqual, polrelid) ~ ('\m' || f.nm || '\s*\(')
           OR pg_get_expr(polwithcheck, polrelid) ~ ('\m' || f.nm || '\s*\(')
      UNION ALL
      SELECT 'view:' || c.relname FROM "pg_class" c
        WHERE c.relkind IN ('v', 'm') AND pg_get_viewdef(c.oid) ~ ('\m' || f.nm || '\s*\(')
      UNION ALL
      SELECT 'index:' || i.indexrelid::regclass::text FROM "pg_index" i
        WHERE pg_get_indexdef(i.indexrelid) ~ ('\m' || f.nm || '\s*\(')
      UNION ALL
      SELECT 'default:' || d.adrelid::regclass::text FROM "pg_attrdef" d
        WHERE pg_get_expr(d.adbin, d.adrelid) ~ ('\m' || f.nm || '\s*\(')
      UNION ALL
      SELECT 'constraint:' || k.conname FROM "pg_constraint" k
        WHERE pg_get_constraintdef(k.oid) ~ ('\m' || f.nm || '\s*\(')
    ) s;

    IF array_length(v_refs, 1) IS NOT NULL THEN
      v_bad := v_bad + 1;
      RAISE WARNING 'RBAC P17 §3(c): % se evalúa con el privilegio del llamante en: %. El REVOKE la rompe.',
        f.sig, array_to_string(v_refs, ', ');
    END IF;

    -- (d)
    IF f.cronjob IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM "cron"."job" j
         WHERE j.jobname = f.cronjob
           AND j.command ~ ('\m' || f.nm || '\s*\(')
           AND has_function_privilege(j.username, v_fn, 'EXECUTE')
      ) THEN
        v_bad := v_bad + 1;
        RAISE WARNING 'RBAC P17 §3(d): el trabajo de cron % no existe o su username no puede ejecutar %.', f.cronjob, f.sig;
      END IF;
    END IF;
  END LOOP;

  IF v_bad > 0 THEN
    RAISE EXCEPTION 'RBAC P17 §3: % comprobación(es) fallaron.', v_bad;
  END IF;

  RAISE NOTICE 'RBAC P17 §3: OK — 9 funciones sin EXECUTE para authenticated ni anon; sus 6 llamantes SECURITY DEFINER y los 5 trabajos de cron conservan la vía.';
END
$verify$;


-- -----------------------------------------------------------------------------
-- §4 · El contraejemplo, comprobado y no supuesto
-- -----------------------------------------------------------------------------
-- `get_lead_phone()` es un ayudante interno con la misma forma que las nueve y
-- NO se toca, porque `leads_safe` es `security_invoker` y lo ejecuta con el
-- privilegio de quien consulta. Este bloque falla si alguien alguna vez lo
-- agrega a la lista de arriba por analogía — el listado de leads se rompería
-- para todo el mundo y el smoke no lo vería (mide `leads`, no `leads_safe`).
DO $counterexample$
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.get_lead_phone(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION
      'RBAC P17 §4: authenticated perdió el EXECUTE sobre get_lead_phone(). La vista leads_safe es security_invoker y la ejecuta con el privilegio del llamante: sin él, el listado de leads devuelve 42501 para todos.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "pg_class" c JOIN "pg_namespace" n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'leads_safe'
       AND c.reloptions::text ~ 'security_invoker=(true|on)'
  ) THEN
    RAISE WARNING
      'RBAC P17 §4: leads_safe dejó de ser security_invoker. El motivo por el que get_lead_phone() conserva el EXECUTE cambió: revisar antes de la próxima limpieza de ACL.';
  END IF;

  RAISE NOTICE 'RBAC P17 §4: OK — get_lead_phone() conserva el EXECUTE porque leads_safe es security_invoker.';
END
$counterexample$;
