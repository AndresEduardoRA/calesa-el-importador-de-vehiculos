-- =============================================================================
-- 20260806260000 — `SET search_path` en las SECURITY DEFINER preexistentes
-- -----------------------------------------------------------------------------
-- §3.2 del diseño lo marcó como deuda de seguridad y quedó pendiente desde
-- entonces: las funciones **nuevas** de las Fases 1–3 nacen con
-- `SET search_path = public`, pero las preexistentes no lo tienen. Al aplicar
-- esta migración eran **64** (de 98 `SECURITY DEFINER` en `public`).
--
-- POR QUÉ IMPORTA
--
--   Una función `SECURITY DEFINER` corre con los privilegios de su dueño —acá,
--   `postgres`, que tiene `rolbypassrls`. Sin `SET search_path`, los nombres sin
--   calificar de su cuerpo se resuelven contra el `search_path` **de la sesión
--   que la llama**. Quien pueda crear un objeto en un esquema que aparezca antes
--   que `public` puede hacer que la función ejecute su código en vez del
--   previsto — como `postgres`.
--
-- POR QUÉ NO ERA EXPLOTABLE DESDE LA APLICACIÓN — medido, no supuesto
--
--   `has_schema_privilege(<rol>, <esquema>, 'CREATE')` da **false** para
--   `authenticated` y para `anon` en **los 13 esquemas** de la base (`public`,
--   `auth`, `extensions`, `storage`, `net`, `vault`, `cron`, `graphql`,
--   `graphql_public`, `realtime`, `supabase_functions`, `supabase_migrations`,
--   `_realtime`). Los dos tienen `USAGE` sobre `public`, no `CREATE`. Un usuario
--   de la aplicación no puede plantar el objeto que secuestraría la resolución.
--
--   Por eso esto es higiene, no un incidente: cierra la clase de fallo antes de
--   que un `GRANT CREATE` de mañana la vuelva alcanzable.
--
-- QUÉ VALOR SE FIJA, Y POR QUÉ NO INCLUYE `extensions`
--
--   `SET search_path = public`, que es la convención que ya usan las funciones
--   nuevas del proyecto.
--
--   El `search_path` efectivo de hoy es `"$user", public, extensions`, así que
--   fijarlo en `public` a secas quita dos entradas. Se verificó que ninguna de
--   las dos aporta nada a estas 64:
--
--     · **`"$user"`** — no existe ningún esquema llamado `postgres` (el dueño de
--       las 64), así que esa entrada no resuelve nada hoy.
--
--     · **`extensions`** — ahí viven `uuid-ossp`, `pgcrypto`, `pg_trgm` y
--       `pg_net`. Se barrieron los 64 cuerpos buscando referencias **sin
--       calificar** a cualquier función de `extensions`/`auth`/`net`/`vault`/
--       `storage`/`cron`/`graphql`/`realtime`/`supabase_functions`, y a los
--       operadores de `pg_trgm` (`%`, `<->`, `<%`, `%>`): **cero coincidencias**.
--       Todas las referencias cruzadas ya están calificadas (`auth.uid()`,
--       `net.http_post()`, `vault.…`). Los únicos `%` que aparecen son
--       marcadores de `raise` dentro de literales, en 4 funciones
--       (`change_vehicle_state`, `create_lead`, `set_payment_refund`,
--       `update_quote_constants`).
--       ⚠ `unaccent` **no** está en `extensions`: su esquema es `public`, así
--       que `f_unaccent()` y los índices trigram de `leads` siguen resolviendo.
--
--   Lo que **no** depende del `search_path`, y por eso no entra en la cuenta:
--   los `DEFAULT` de columna (`uuid_generate_v4()`), los `CHECK`, las
--   expresiones de índice y las vistas. PostgreSQL los guarda ya analizados, con
--   los OID resueltos: no se vuelven a resolver por nombre en cada uso.
--
-- CÓMO SE ELIGIÓ EL CONJUNTO
--
--   Por predicado, no por lista escrita a mano: `pronamespace = public` ∧
--   `prosecdef` ∧ `proconfig IS NULL`. Escribir 64 firmas a mano es una fuente
--   de erratas y se desincroniza con la base; el predicado, además, hace que la
--   migración sea **idempotente** y que en remoto alcance exactamente a las que
--   allá falten.
--
--   Las 64 son `prokind = 'f'` (ninguna es procedimiento ni agregado), las 64
--   son de `postgres`, y **ninguna usa `EXECUTE` dinámico** — o sea que el
--   barrido estático de arriba ve todo lo que resuelven.
--
--   **Ninguna quedó excluida.** El encargo preveía apartar las que dependieran
--   de resolución fuera de `public`; el barrido no encontró ninguna.
--
-- POR QUÉ NO CAMBIA COMPORTAMIENTO — y por qué eso no alcanza como argumento
--
--   Agregar `SET search_path` no toca el cuerpo, ni la firma, ni la ACL, ni el
--   `prosecdef`. Ni una política RLS cambia de texto. Pero "no debería cambiar
--   nada" no es una verificación: el smoke completo lo es, y los caminos sin
--   usuario (cron, triggers, alta de usuarios) se prueban aparte, porque son los
--   que ninguna sonda de actor cubre.
--
-- REVERSIÓN
--
--     -- por función:  ALTER FUNCTION public.<fn>(<args>) RESET search_path;
--     DO $$ DECLARE r record; BEGIN
--       FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p
--                  JOIN pg_namespace n ON n.oid = p.pronamespace
--                 WHERE n.nspname='public' AND p.prosecdef
--                   AND p.proconfig @> ARRAY['search_path=public']
--       LOOP EXECUTE format('alter function %s reset search_path', r.sig); END LOOP;
--     END $$;
--
--   ⚠ Esa reversión alcanza también a las funciones nuevas de las Fases 1–3, que
--   nacieron con el mismo valor. Si hay que revertir solo esta migración, hay que
--   acotarla a la lista que el `RAISE NOTICE` del §3 deja en el log.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §1 · Guardias previos — la migración se niega a correr si el conjunto no es
--      el que se analizó.
-- -----------------------------------------------------------------------------
DO $guard$
DECLARE
  v_bad  text[];
  v_hits text[];
BEGIN
  -- (a) Todas tienen que ser alterables por quien corre la migración.
  SELECT array_agg(format('%s (dueño %s)', p.oid::regprocedure, pg_get_userbyid(p.proowner)))
    INTO v_bad
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef AND p.proconfig IS NULL
     AND NOT pg_has_role(current_user, p.proowner, 'USAGE');

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'secdef_search_path: función(es) de otro dueño, no alterables: %',
      array_to_string(v_bad, ', ');
  END IF;

  -- (b) Ninguna puede depender de resolución de nombres fuera de `public`.
  --     Mismo barrido que se corrió a mano antes de escribir esta migración,
  --     embebido para que en remoto vuelva a decidir sobre el conjunto de allá.
  WITH secdef AS (
    SELECT p.oid, p.proname, p.prosrc
      FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef AND p.proconfig IS NULL
  ),
  fuera AS (
    -- Funciones que viven SOLO fuera de public: si se nombran sin calificar,
    -- dejarían de resolver con search_path = public.
    SELECT DISTINCT p.proname, n.nspname
      FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
     WHERE n.nspname IN ('extensions','auth','net','vault','storage','cron',
                         'graphql','graphql_public','realtime','supabase_functions')
       AND NOT EXISTS (SELECT 1 FROM "pg_proc" p2 JOIN "pg_namespace" n2 ON n2.oid = p2.pronamespace
                        WHERE n2.nspname = 'public' AND p2.proname = p.proname)
  ),
  rel_fuera AS (
    SELECT DISTINCT c.relname, n.nspname
      FROM "pg_class" c JOIN "pg_namespace" n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r','v','m','p')
       AND n.nspname IN ('auth','storage','net','vault','cron','extensions',
                         'supabase_functions','realtime')
       AND NOT EXISTS (SELECT 1 FROM "pg_class" c2 JOIN "pg_namespace" n2 ON n2.oid = c2.relnamespace
                        WHERE n2.nspname = 'public' AND c2.relname = c.relname)
  )
  SELECT array_agg(DISTINCT hit) INTO v_hits FROM (
    SELECT format('%s → %s.%s()', s.proname, f.nspname, f.proname) AS hit
      FROM secdef s JOIN fuera f
        ON s.prosrc ~* ('(^|[^a-z0-9_.")])' || f.proname || '[[:space:]]*\(')
       AND s.prosrc !~* ('(^|[^a-z0-9_])' || f.nspname || '\.' || f.proname)
    UNION ALL
    SELECT format('%s → relación %s.%s', s.proname, r.nspname, r.relname)
      FROM secdef s JOIN rel_fuera r
        ON s.prosrc ~* ('(from|join|into|update)[[:space:]]+' || r.relname || '([^a-z0-9_]|$)')
  ) z;

  IF v_hits IS NOT NULL THEN
    RAISE EXCEPTION 'secdef_search_path: % función(es) resuelven nombres fuera de public y hay que tratarlas aparte: %',
      array_length(v_hits, 1), array_to_string(v_hits, ' | ');
  END IF;

  RAISE NOTICE 'secdef_search_path: guardias OK — ninguna función del conjunto resuelve fuera de public.';
END
$guard$;

-- -----------------------------------------------------------------------------
-- §2 · El ALTER
-- -----------------------------------------------------------------------------
DO $apply$
DECLARE
  r       record;
  v_names text[] := '{}';
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname
      FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef AND p.proconfig IS NULL
     ORDER BY p.proname, p.oid
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public', r.sig);
    v_names := v_names || r.proname;
  END LOOP;

  RAISE NOTICE 'secdef_search_path: % función(es) alteradas.', coalesce(array_length(v_names, 1), 0);
  RAISE NOTICE 'secdef_search_path: %', array_to_string(v_names, ', ');
END
$apply$;

-- -----------------------------------------------------------------------------
-- §3 · Verificación dentro de la propia migración
-- -----------------------------------------------------------------------------
DO $verify$
DECLARE
  v_falta   text[];
  v_raro    text[];
  v_total   int;
BEGIN
  -- (a) No queda ninguna sin `search_path`.
  SELECT array_agg(p.oid::regprocedure::text ORDER BY p.oid::regprocedure::text)
    INTO v_falta
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef AND p.proconfig IS NULL;

  IF v_falta IS NOT NULL THEN
    RAISE EXCEPTION 'secdef_search_path: quedaron % sin search_path: %',
      array_length(v_falta, 1), array_to_string(v_falta, ', ');
  END IF;

  -- (b) Y todas las de `public` quedaron en el MISMO valor. Una con otro valor
  --     sería una función que alguien configuró a mano y que este barrido
  --     acaba de pisar o de saltear: en los dos casos hay que mirarla.
  SELECT count(*) INTO v_total
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef;

  SELECT array_agg(p.oid::regprocedure::text || ' = ' || array_to_string(p.proconfig, ';'))
    INTO v_raro
    FROM "pg_proc" p JOIN "pg_namespace" n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef
     AND NOT (p.proconfig @> ARRAY['search_path=public']);

  IF v_raro IS NOT NULL THEN
    RAISE EXCEPTION 'secdef_search_path: % función(es) con un search_path distinto: %',
      array_length(v_raro, 1), array_to_string(v_raro, ', ');
  END IF;

  RAISE NOTICE 'secdef_search_path: OK — las % SECURITY DEFINER de public tienen search_path = public.', v_total;
END
$verify$;
