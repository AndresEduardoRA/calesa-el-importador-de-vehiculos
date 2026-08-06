-- =============================================================================
-- 20260806240000 — notify_duplicate_lead_attempt(): revocar el EXECUTE de
--                  `authenticated`
-- -----------------------------------------------------------------------------
-- `notify_duplicate_lead_attempt(p_existing_lead_id uuid, p_caller uuid)` es un
-- **ayudante interno**: arma el payload de "este teléfono ya pertenece a otro
-- lead" y, de paso, le manda una notificación al asesor que registró el lead
-- original. No es una operación que el usuario pida: es el camino de error de
-- otras dos RPC.
--
-- EL PROBLEMA — la notificación es falsificable
--
--   El nombre que aparece en la notificación NO sale de `auth.uid()`: sale de
--   `p_caller`, que es **un parámetro**. El cuerpo hace
--
--       select * into v_caller_p from public.profiles where id = p_caller;
--       ... coalesce(v_caller_p.full_name, 'Un asesor') || ' intentó registrar…'
--
--   y no compara `p_caller` con `auth.uid()` en ningún momento. Tampoco tiene
--   `assert_authenticated()` ni `assert_not_blocked()`: está en la lista de
--   exclusiones de `20260803170000` y `20260803180000` por ser un fan-out sin
--   llamante propio.
--
--   Con EXECUTE, entonces, cualquier autenticado puede invocarla por PostgREST
--   con el `p_caller` que se le antoje y hacer que a un tercero le llegue una
--   notificación firmada por otra persona. Medido antes de aplicar esta
--   migración, con el asesor `…0003` como llamante real:
--
--       select notify_duplicate_lead_attempt('<lead del owner>', '<uuid de …0002>')
--       → ejecuta, y el owner recibe:
--         "Laura Quispe intentó registrar un lead con el teléfono de
--          «Marco Antonio Vega», que ya está a tu nombre."
--
--       …siendo que Laura Quispe (`…0002`) no hizo nada.
--
--   Es suplantación de identidad dentro del sistema de notificaciones, no un
--   agujero de datos: la función no devuelve nada que el llamante no pudiera
--   ver por otro lado (el lead y su creador ya le llegan por el flujo normal de
--   duplicados). Lo que concede de más es **escribir en nombre de otro**.
--
-- POR QUÉ TENÍA EL GRANT — y por qué ahora corresponde sacarlo
--
--   `20260803180000` revocó el EXECUTE de PUBLIC sobre todas las funciones de
--   `public`. Esta función era la única cuya ACL NO tenía término propio para
--   `authenticated` (`{=X/postgres, postgres=X/postgres, service_role=X/postgres}`):
--   la alcanzaba solo por PUBLIC. Aquella sesión tenía por alcance `anon`, así
--   que se le concedió el EXECUTE explícito **para no cambiar de refilón lo que
--   un autenticado podía hacer** — y se dejó anotado que la suplantabilidad por
--   `p_caller` era un problema aparte. Esta migración es ese problema aparte.
--
-- POR QUÉ EL REVOKE NO ROMPE A SUS DOS LLAMANTES — verificado, no supuesto
--
--   Los únicos dos llamantes son `create_lead()` y `update_lead_phone()`, y las
--   dos son `SECURITY DEFINER` con `proowner = postgres`:
--
--       proname                       | prosecdef | owner
--       ------------------------------+-----------+----------
--       create_lead                   | t         | postgres
--       update_lead_phone             | t         | postgres
--       notify_duplicate_lead_attempt | t         | postgres
--
--   Dentro de una `SECURITY DEFINER`, PostgreSQL comprueba el EXECUTE de las
--   funciones que se invocan contra el **dueño** (`postgres`), no contra el rol
--   de sesión. `postgres` es el dueño de las tres y conserva `postgres=X/postgres`,
--   así que la llamada interna sigue resolviendo. El `GRANT` del llamante es
--   irrelevante para ese camino; solo gobierna la invocación **directa** por
--   PostgREST, que es justamente la que se quiere cerrar.
--
--   Del lado del frontend no hay nada que romper: los 53 puntos con `.rpc(` de
--   `src/` no la nombran. La única mención en TypeScript es un comentario en
--   `src/features/leads/actions.ts` que explica que `create_lead()` devuelve el
--   mismo shape que ella arma.
--
-- QUÉ **NO** HACE ESTA MIGRACIÓN
--
--   · **No toca `service_role`.** Es la clave de servidor, ya de por sí
--     equivalente a `postgres` para lo que aquí importa; sacarle el EXECUTE no
--     cierra ninguna superficie que la clave misma no abra.
--
--   · **No reescribe la firma para tomar `auth.uid()` en vez de `p_caller`.**
--     Sería el arreglo de fondo, pero cambia el contrato de dos funciones en uso
--     diario a cambio de nada extra: sin EXECUTE, el único que puede pasar
--     `p_caller` es `postgres`, y los dos llamantes ya le pasan el `v_caller`
--     que resolvieron ellos mismos desde `auth.uid()`. El REVOKE cierra la
--     falsificación y el privilegio innecesario de una sola vez, que es lo
--     pedido.
--
--   · **No toca las otras 9 funciones internas sin llamante propio**
--     (`get_owner_id`, `seed_default_pipeline`, `process_ended_auctions`,
--     `notify_auction_ended`, `notify_vehicle_state_change`,
--     `notify_auctions_ending_soon`, `notify_customs_tax_due`,
--     `notify_shipment_eta_due`, `notify_stalled_logistics_vehicles`), que
--     `authenticated` también puede ejecutar. Están fuera del alcance declarado
--     y cada una necesita su propio análisis de llamantes. **Quedan medidas**:
--     la sección `internal_rpc` que agrega esta sesión a `scripts/rbac-smoke.sql`
--     las lista una por una con su privilegio actual, para que la deuda esté en
--     el baseline y no solo en un comentario.
--
-- REVERSIÓN
--
--     grant execute on function "public"."notify_duplicate_lead_attempt"("uuid", "uuid")
--       to "authenticated";
--
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · El REVOKE
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION "public"."notify_duplicate_lead_attempt"("uuid", "uuid")
  FROM "authenticated";

COMMENT ON FUNCTION "public"."notify_duplicate_lead_attempt"("uuid", "uuid") IS
  'Ayudante INTERNO de create_lead() y update_lead_phone(): arma el payload de '
  'lead duplicado y notifica al creador original. Recibe el llamante por '
  'parametro (p_caller), no por auth.uid(), asi que invocarla directo permite '
  'firmar la notificacion con la identidad de un tercero. Sin EXECUTE para '
  'authenticated desde 20260806240000; sus dos llamantes son SECURITY DEFINER '
  'de postgres y no lo necesitan. NO concederle EXECUTE a un rol de aplicacion.';

-- -----------------------------------------------------------------------------
-- §2 · Verificación dentro de la propia migración
-- -----------------------------------------------------------------------------
-- Si algo de esto no se cumple, la migración aborta y la CLI revierte el archivo
-- entero. Lo que se comprueba es exactamente el par que hace correcto al REVOKE:
-- (a) `authenticated` ya no la alcanza, y (b) los dos llamantes siguen siendo
-- SECURITY DEFINER de un dueño que sí la alcanza.

DO $$
DECLARE
  v_fn oid;
  v_bad text[];
BEGIN
  SELECT p.oid INTO v_fn
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'notify_duplicate_lead_attempt';

  IF v_fn IS NULL THEN
    RAISE EXCEPTION 'notify_duplicate_lead_attempt_lockdown: la función no existe';
  END IF;

  -- (a) El REVOKE surtió efecto. `anon` ya estaba fuera desde 20260803180000;
  --     se comprueba también, porque un GRANT a PUBLIC repuesto por descuido
  --     devolvería los dos a true de una sola vez.
  IF has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'notify_duplicate_lead_attempt_lockdown: authenticated todavía puede ejecutarla';
  END IF;
  IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'notify_duplicate_lead_attempt_lockdown: anon puede ejecutarla (¿GRANT a PUBLIC repuesto?)';
  END IF;

  -- (b) El camino interno sigue abierto: los dos llamantes son SECURITY DEFINER
  --     y su dueño conserva el EXECUTE. Sin esto, el REVOKE rompería el alta de
  --     leads con teléfono duplicado.
  SELECT array_agg(p.proname::text ORDER BY p.proname) INTO v_bad
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN ('create_lead', 'update_lead_phone')
     AND (NOT p.prosecdef OR NOT has_function_privilege(p.proowner::regrole::text, v_fn, 'EXECUTE'));

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'notify_duplicate_lead_attempt_lockdown: llamante(s) sin vía al ayudante: %', v_bad;
  END IF;

  RAISE NOTICE 'notify_duplicate_lead_attempt_lockdown: OK — authenticated revocado; create_lead() y update_lead_phone() conservan la vía por SECURITY DEFINER.';
END
$$;
