-- ═══════════════════════════════════════════════════════════════════════════
-- Buscador global — capa de datos (docs/buscador-global.md §9, paso 4 del §12)
--
-- Cuatro RPC nuevos, uno por entidad de la v1: leads, vehículos, catálogo China
-- y catálogo Oficina. Todos `LANGUAGE sql STABLE` y **SECURITY INVOKER**.
--
-- COTIZACIONES QUEDAN FUERA de la v1, contra la recomendación del §3.2 del
-- documento. El motivo: la policy "quotes: leer" es USING (true) — la misma que
-- hace enumerables los ids de leads en F3. Si el recorte de qué cotizaciones ve
-- un asesor vive sólo en la consulta de la pantalla, un buscador que las incluya
-- sirve por otra puerta lo que esa pantalla recorta. Entran cuando esa regla
-- esté en la base, no antes.
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO (docs/DECISIONES.md, 2026-08-28):
-- DEFINER sirve para decidir un permiso, o para operar sobre una fila que el
-- llamante nombró por id. Nunca para devolver un conjunto que el llamante no
-- nombró. Un buscador devuelve conjuntos por definición: por eso ninguna de
-- estas cinco funciones es DEFINER, y no lo necesita — cada una corre contra la
-- RLS del llamante, que ya sabe la respuesta.
--
-- Tres desviaciones deliberadas del §9 del documento, cada una anotada en su
-- función:
--   1. El escapado de comodines se factoriza en `search_pattern()` en vez de
--      repetirse inline en cada RPC (§9.2 decía "los cinco escapan …").
--   2. El ámbito del asesor simulado es `p_own_only boolean`, no
--      `p_advisor_id uuid` (§9.2). Ver el COMMENT de search_leads_scoped.
--   3. Los RETURNS TABLE enumeran columnas en vez de devolver `SETOF
--      leads_safe` (§9.2), para que la lista de columnas publicables viva en la
--      base y no sólo en `queries/`.
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. El escapado de comodines, una sola vez
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."search_pattern"("p_q" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $_$
  -- Escapar el backslash PRIMERO: al revés, el backslash que introduce el
  -- escapado de % y _ se volvería a escapar y el patrón quedaría mal.
  -- `nullif` deja NULL cuando el término viene vacío, que es lo que apaga el
  -- filtro en quien llama.
  select replace(replace(replace(
    public.f_unaccent(lower(nullif(btrim(coalesce(p_q, '')), ''))),
    '\', '\\'), '%', '\%'), '_', '\_')
$_$;

ALTER FUNCTION "public"."search_pattern"("p_q" "text") OWNER TO "postgres";

-- El REVOKE de anon es explicito y no redundante: hoy anon no obtiene nada
-- (las policies de lectura son TO authenticated, asi que devuelve 0 filas o
-- permission denied — verificado), pero eso depende de una policy que en este
-- repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
-- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios sin
-- autenticarse. Si esa policy se volviera a aflojar, sin este REVOKE el
-- buscador la serviria por RPC.
REVOKE ALL ON FUNCTION "public"."search_pattern"("p_q" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_pattern"("p_q" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."search_pattern"("p_q" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_pattern"("p_q" "text") TO "service_role";

COMMENT ON FUNCTION "public"."search_pattern"("p_q" "text") IS
'Normaliza un termino de busqueda (sin acentos, minusculas, btrim) y le escapa los comodines de LIKE. Devuelve NULL para el termino vacio: quien llama apaga el filtro con eso.

Existe para que el escapado de F5 (20260828060000) tenga UNA sola implementacion. Antes vivia inline y duplicado —el mismo triple replace anidado— en search_leads y en search_quote_vehicles; con cuatro RPC nuevos del buscador global habrian sido seis copias de la misma linea, y la que se olvide de actualizarse no falla ruidosamente: devuelve de mas.

SON TRES CARACTERES ACA, Y CUATRO EN TYPESCRIPT, y no es una inconsistencia. Por RPC el termino llega como parametro ligado, asi que solo hay que escapar los comodines de LIKE: % _ y el propio backslash. El cuarto —el asterisco— no es un comodin de LIKE sino un alias que PostgREST traduce a % en SU sintaxis de filtros, asi que aplica unicamente a un .ilike()/.or() de supabase-js. Para ese camino ya existe escapeLikePattern() en src/features/leads/actions.ts. El buscador global no tiene ni un .ilike: sus cuatro consultas son RPC.

IMMUTABLE porque f_unaccent lo es (y replace/lower/btrim tambien): se puede usar en un indice si algun dia hace falta.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. Los dos buscadores existentes pasan a componer ese escapado
--
-- Cambio de forma, no de comportamiento: el resultado para el termino vacio es
-- el mismo (search_leads ya lo mataba con `p.raw <> ''`, search_quote_vehicles
-- con el `nullif` que ahora vive dentro del helper). Las cuatro aserciones F5
-- de scripts/leak-guardrails-smoke.sql lo fijan.
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer DEFAULT 20) RETURNS SETOF "public"."leads_safe"
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select l.*
  from public.leads_safe l, params p
  where p.raw <> ''
    and (
      public.f_unaccent(lower(l."full_name"))            like '%' || p.q || '%' escape '\'
      or public.f_unaccent(lower(coalesce(l."city",''))) like '%' || p.q || '%' escape '\'
      or (
        -- Identificador: igualdad exacta, nunca prefijo. No relajar a LIKE.
        p.raw ~ '^#?[0-9]+$'
        and l."creator_seq" = ltrim(p.raw, '#')::integer
      )
    )
  order by l."full_name"
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$_$;

ALTER FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) IS
'Busca leads por nombre, ciudad o #creator_seq, sin acentos ni mayusculas. Desde 20260828060000 escapa %, _ y \ del termino antes de armar el patron LIKE (F5): sin eso, un termino de "%" devolvia el ambito entero y eludia cualquier piso de caracteres. Desde 20260828080000 ese escapado lo hace search_pattern(), compartido con search_quote_vehicles y con los cuatro RPC del buscador global — una sola implementacion. La rama de creator_seq es igualdad exacta a proposito — no relajarla a LIKE, o "#312" pasaria a matchear 3120-3129.

NO la usa el buscador global: devuelve SETOF leads_safe (24 columnas, incluidas primary_phone, notes y address) y no acepta el predicado de ambito, asi que el recorte del asesor simulado tendria que aplicarse DESPUES del limit — que es justo la fuga por existencia de docs/buscador-global.md §8.1. Para eso esta search_leads_scoped().

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso esta funcion es SECURITY INVOKER: devuelve un conjunto que el llamante NO nombro. No lo necesita ser de otra forma — corre sobre leads_safe (security_invoker), asi que la policy "leads: leer" se evalua fila por fila con la identidad del que llama y la respuesta ya viene acotada.';


CREATE OR REPLACE FUNCTION "public"."search_quote_vehicles"("p_q" "text" DEFAULT NULL::"text", "p_orden" "text" DEFAULT 'cierre'::"text", "p_page" integer DEFAULT 1, "p_page_size" integer DEFAULT 12) RETURNS TABLE("id" "uuid", "name" "text", "lot" "text", "image_url" "text", "buy_now_price" numeric, "estimated_retail_value" numeric, "current_state_id" "uuid", "sale_status" "public"."sale_status", "auction_end_at" timestamp with time zone, "auction_end_utc" timestamp with time zone, "yard_time_zone" "text", "auction_sort_at" timestamp with time zone, "last_quoted_at" timestamp with time zone, "total_count" bigint)
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      -- Normaliza igual que `search_text` en la vista y escapa los comodines
      -- de LIKE (F5). Devuelve NULL con el término vacío, que es lo que apaga
      -- el filtro más abajo.
      public.search_pattern(p_q)                                    as q,
      greatest(1, least(coalesce(p_page_size, 12), 100))            as page_size,
      greatest(1, coalesce(p_page, 1))                              as page
  ),
  filtered as (
    select v.*
    from public.quote_picker_vehicles v, params p
    where v.deleted_at is null
      -- "En subasta = ambos": abierta (cierre en el futuro) o próxima.
      and (
        coalesce(v.auction_end_at, v.auction_end_utc) > now()
        or v.sale_status in ('FUTURE', 'PRE_BID')
      )
      -- Búsqueda insensible a acentos y mayúsculas sobre nombre + lote.
      and (p.q is null or v.search_text like '%' || p.q || '%' escape '\')
  )
  select
    f.id,
    f.name,
    f.lot,
    f.image_url,
    f.buy_now_price,
    f.estimated_retail_value,
    f.current_state_id,
    f.sale_status,
    f.auction_end_at,
    f.auction_end_utc,
    f.yard_time_zone,
    f.auction_sort_at,
    f.last_quoted_at,
    count(*) over ()::bigint as total_count
  from filtered f
  order by
    -- Orden por proximidad de cierre…
    case when p_orden = 'cierre'  then f.auction_sort_at end asc  nulls last,
    -- …o por última vez cotizado.
    case when p_orden <> 'cierre' then f.last_quoted_at  end desc nulls last,
    -- Desempate estable para que la paginación sea consistente.
    f.id asc
  limit  (select page_size from params)
  offset (select (page - 1) * page_size from params);
$_$;

ALTER FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) IS
'Pagina de vehiculos en subasta (abierta o proxima) para el selector del cotizador. Filtra con now() del servidor, busca sin acentos sobre search_text, pagina con desempate estable por id y devuelve total_count por window function. Desde 20260828060000 escapa %, _ y \ del termino (F5); desde 20260828080000 ese escapado lo hace search_pattern(), compartido.

NO la usa el buscador global: acota a subastas abiertas o proximas, que para un buscador general esconderia casi todo el inventario. Para eso esta search_vehicles_global().

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso esta funcion es SECURITY INVOKER: devuelve un conjunto que el llamante NO nombro. Corre sobre quote_picker_vehicles (security_invoker), asi que respeta el RLS del usuario.';


-- ───────────────────────────────────────────────────────────────────────────
-- 3. Leads — la unica entidad de la v1 con recorte por fila
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean DEFAULT true, "p_limit" integer DEFAULT 5)
RETURNS TABLE("id" "uuid", "full_name" "text", "city" "text", "creator_seq" integer, "origin_label" "text", "origin_color" "text", "origin_icon_name" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    l."id",
    l."full_name",
    l."city",
    l."creator_seq",
    l."origin_label",
    l."origin_color",
    l."origin_icon_name"
  from public.leads_safe l, params p
  -- Piso de 3 caracteres, tambien acá y no sólo en `lib/search-term.ts`: en TS
  -- evita el viaje, acá evita que llamar al RPC directo sea un barrido barato.
  where char_length(p.raw) >= 3
    and (
      public.f_unaccent(lower(l."full_name"))            like '%' || p.q || '%' escape '\'
      or public.f_unaccent(lower(coalesce(l."city",''))) like '%' || p.q || '%' escape '\'
      or (
        -- Identificador: igualdad exacta, nunca prefijo. No relajar a LIKE.
        p.raw ~ '^#?[0-9]+$'
        and l."creator_seq" = ltrim(p.raw, '#')::integer
      )
    )
    -- El ámbito del asesor simulado, como PREDICADO y no como filtro posterior:
    -- así "hasta 5" significa siempre lo mismo (docs/buscador-global.md §8.1).
    and (
      not coalesce(p_own_only, true)
      or l."created_by" = auth.uid()
      or exists (
        select 1
        from public.lead_advisors la
        where la.lead_id = l."id"
          and la.advisor_id = auth.uid()
          and la.revoked_at is null
      )
    )
  order by l."full_name"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;

ALTER FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) OWNER TO "postgres";

-- El REVOKE de anon es explicito y no redundante: hoy anon no obtiene nada
-- (las policies de lectura son TO authenticated, asi que devuelve 0 filas o
-- permission denied — verificado), pero eso depende de una policy que en este
-- repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
-- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios sin
-- autenticarse. Si esa policy se volviera a aflojar, sin este REVOKE el
-- buscador la serviria por RPC.
REVOKE ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) TO "service_role";

COMMENT ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) IS
'Leads para el buscador global. Mismo WHERE que search_leads (nombre, ciudad, #creator_seq exacto) mas el predicado del ambito del asesor, y devolviendo solo lo necesario para pintar un resultado.

POR QUE UN RPC NUEVO Y NO search_leads: el ambito tiene que aplicarse ANTES del limit. getLeadsList() hoy hace lo contrario —pide 100 y filtra en memoria—, y ahi es tolerable porque hay paginacion detras y total se calcula post-filtro. En un panel de 5 no lo es: si el ambito descarta 3, la seccion muestra 2 y nadie sabe si habia mas. Es la fuga por existencia de docs/buscador-global.md §8.1.

EL AMBITO ES UN BOOLEANO, NO UN uuid — desviacion deliberada del §9.2 del documento, que proponia p_advisor_id uuid argumentando que "solo puede restringir". Restringir si, pero un uuid ajeno convierte este RPC en una SONDA: p_advisor_id = <otro asesor>, AND-eado con la RLS del llamante, devuelve la interseccion, o sea "cuales de mis leads los tiene tambien B". Eso hoy no se puede averiguar — la policy "lead_advisors: leer" solo deja ver la fila propia salvo que uno sea dueño del lead. Y el uuid nunca hace falta: getLeadsListScope() deriva advisorScopeId = isAdmin ? null : profile.id, o sea SIEMPRE el id del propio llamante. Un booleano dice exactamente eso y no mas.

DEFAULT true a proposito: olvidar el parametro recorta de mas, nunca de menos. Un admin veria solo lo suyo — bug visible, no fuga.

El predicado NO usa can_access_lead(): esa funcion trae adentro el bypass de admin/owner, que es justo lo que la perspectiva simulada quiere recortar (la cookie de perspectiva no viaja a la BD y no puede hacerlo). Es el mismo EXISTS crudo sobre lead_advisors que reproduce getOwnedLeadIds() en la capa de consulta — misma regla, no una segunda implementacion. Con esto ademas no hace falta el .in(id, …) sin cota que ese helper marca con un aviso de escala.

NO devuelve primary_phone ni phone_visible (§7.2: el telefono no es buscable ni mostrable acá, para nadie), ni notes/address (texto libre sin clasificar), ni last_follow_up_summary (mostrarlo es mostrar seguimientos, que es otra entidad). Las tres columnas de origen si: salen de un LEFT JOIN a lead_origins, cuya policy es USING (true) — no hay regla de visibilidad que arrastrar.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER: corre sobre leads_safe (security_invoker) y la policy "leads: leer" se evalua por fila con la identidad del llamante. El booleano es una SEGUNDA capa sobre esa, nunca la primera.';


-- ───────────────────────────────────────────────────────────────────────────
-- 4. Vehiculos de subasta
--
-- EL UNICO INDICE QUE ESTA MIGRACION CREA, y no es opcional: es la condicion
-- para que el VIN se pueda buscar sin romper lo que ya funcionaba.
--
-- El §9.1 del documento pide cinco indices nuevos. Se midieron todos contra la
-- base local antes de escribir ninguno; sólo éste se justifica. Medicion sobre
-- 100.000 vehiculos sinteticos, en una transaccion revertida:
--
--   termino que pega en name||lot   sin idx_vin: 361 ms  ·  con idx_vin:  45 ms
--   termino que solo pega en vin    sin idx_vin: 371 ms  ·  con idx_vin: 2,9 ms
--
-- El numero que importa es el primero. Sin este indice, agregar `or … vin …`
-- al WHERE no deja el VIN sin indexar: deja SIN USAR tambien a
-- idx_vehicles_search_trgm, porque Postgres no puede resolver por indice un OR
-- cuya otra rama no tiene ninguno, y cae a Parallel Seq Scan. O sea que hacer
-- el VIN buscable sin este indice habria hecho 8x mas lenta la busqueda por
-- nombre, que hoy anda bien. Con el, el plan es un BitmapOr de los dos GIN.
--
-- Cuesta 11 MB por cada 100k vehiculos (la tabla son 20 MB).
--
-- Los otros cuatro indices del §9.1 NO se crean:
--   · idx_catalog_vehicles_search_trgm / idx_office_vehicles_search_trgm — las
--     dos tablas son catalogos curados a mano: 12 y 20 filas hoy. Medido:
--     0,27 ms y 0,40 ms. El cruce esta lejos (5.000 filas = 32 ms; 50.000 =
--     175 ms), y a la escala real el planner no elegiria un GIN nunca. El WHERE
--     de las dos funciones ya esta escrito con la expresion concatenada que
--     esos indices necesitan, asi que crearlos el dia que hagan falta es una
--     migracion de una linea y ningun cambio de consulta.
--   · idx_quotes_title_trgm / idx_quotes_invoice_number — cotizaciones estan
--     fuera de la v1. (Ademas el primero, tal como esta escrito en el §9.1,
--     fallaria: lleva un WHERE deleted_at IS NULL y `quotes` no tiene esa
--     columna.)
-- ───────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS "idx_vehicles_vin_trgm" ON "public"."vehicles"
  USING "gin" ("public"."f_unaccent"("lower"(COALESCE("vin", ''::"text"))) "extensions"."gin_trgm_ops")
  WHERE ("deleted_at" IS NULL);

COMMENT ON INDEX "public"."idx_vehicles_vin_trgm" IS
'Busqueda por VIN del buscador global (search_vehicles_global). Calcado de idx_vehicles_search_trgm, que cubre name || '' '' || lot y NO el VIN.

La expresion tiene que coincidir EXACTA con la del WHERE, coalesce incluido: cambiar una por la otra deja el indice inservible sin que nada falle ruidosamente.

Existe tanto para indexar el VIN como para rescatar al otro indice: Postgres no resuelve por indice un OR cuya otra rama no tiene ninguno, asi que sin este el `or vin like …` mandaba toda la consulta —tambien la parte de nombre y lote— a Parallel Seq Scan. Medido sobre 100k filas: 361 ms sin el, 45 ms con el.';


CREATE OR REPLACE FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer DEFAULT 5)
RETURNS TABLE("id" "uuid", "name" "text", "lot" "text", "year" integer, "image_url" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select v."id", v."name", v."lot", v."year", v."image_url"
  from public.vehicles v, params p
  where char_length(p.raw) >= 3
    -- Redundante con la policy "vehicles: leer todos autenticado", y a
    -- proposito: es lo que deja usar los indices parciales WHERE deleted_at IS
    -- NULL.
    and v."deleted_at" is null
    and (
      -- Expresion IDENTICA a la de idx_vehicles_search_trgm (y a `search_text`
      -- de quote_picker_vehicles). Cambiarla —por ejemplo metiendo un
      -- coalesce— deja el indice inservible sin que nada falle. `lot` es NOT
      -- NULL, asi que la concatenacion nunca es NULL.
      public.f_unaccent(lower((v."name" || ' ' || v."lot"))) like '%' || p.q || '%' escape '\'
      or public.f_unaccent(lower(coalesce(v."vin", ''))) like '%' || p.q || '%' escape '\'
    )
  order by v."created_at" desc, v."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;

ALTER FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) OWNER TO "postgres";

-- El REVOKE de anon es explicito y no redundante: hoy anon no obtiene nada
-- (las policies de lectura son TO authenticated, asi que devuelve 0 filas o
-- permission denied — verificado), pero eso depende de una policy que en este
-- repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
-- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios sin
-- autenticarse. Si esa policy se volviera a aflojar, sin este REVOKE el
-- buscador la serviria por RPC.
REVOKE ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) TO "service_role";

COMMENT ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) IS
'Vehiculos de subasta para el buscador global: nombre, lote y VIN.

EL VIN ES BUSCABLE Y EL TELEFONO NO, y no es contradictorio (§7.4 del documento): un VIN identifica un bien, no una persona; vehicles es USING (true) y el VIN ya se muestra en el drawer de la cotizacion. La simetria no es "identificador => no buscable", es "campo enmascarado => no buscable".

Devuelve cinco columnas contra las ~46 que hoy trae getVehiclesListData con select(*): sin buy_now_price, sin estimated_retail_value, sin auction_note, sin source_url. No es que esos datos esten protegidos —no lo estan, la policy es USING (true) mas deleted_at— es que un resultado de buscador no los necesita.

Orden por created_at desc con desempate por id, el mismo criterio que /vehiculos (y con el desempate que a esa lista le falta). El §6.1 del documento decia auction_sort_at, que es el orden del selector del cotizador: en un buscador general esconderia todo lo que ya cerro.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';


-- ───────────────────────────────────────────────────────────────────────────
-- 5. Catalogo China
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer DEFAULT 5)
RETURNS TABLE("id" "uuid", "description" "text", "model" "text", "year" integer, "image_url" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    c."id",
    c."description",
    c."model",
    c."year",
    -- Portada. Subconsulta escalar en el target list: se evalua solo para las
    -- filas que sobreviven al limit, no para todo lo que matchea.
    (
      select i."url"
      from public.catalog_vehicle_images i
      where i.catalog_vehicle_id = c."id"
      order by i.sort_order, i.id
      limit 1
    )
  from public.catalog_vehicles c, params p
  where char_length(p.raw) >= 3
    and c."is_active"
    -- UNA expresion concatenada, no dos columnas OReadas. Medido a 50k filas:
    -- el indice del §9.1 del documento (sobre description || ' ' || model) NO
    -- sirve para un OR de dos columnas — 172 ms con indice contra 175 ms sin
    -- el —, y si para esta forma: 0,083 ms. Ademas es 3x mas rapida incluso sin
    -- indice, porque llama a f_unaccent una vez y no dos. Es la misma forma que
    -- ya usan `vehicles` (name || ' ' || lot) y quote_picker_vehicles.
    and public.f_unaccent(lower(c."description" || ' ' || coalesce(c."model", '')))
          like '%' || p.q || '%' escape '\'
  order by c."sort_order", c."description", c."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;

ALTER FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) OWNER TO "postgres";

-- El REVOKE de anon es explicito y no redundante: hoy anon no obtiene nada
-- (las policies de lectura son TO authenticated, asi que devuelve 0 filas o
-- permission denied — verificado), pero eso depende de una policy que en este
-- repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
-- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios sin
-- autenticarse. Si esa policy se volviera a aflojar, sin este REVOKE el
-- buscador la serviria por RPC.
REVOKE ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) TO "service_role";

COMMENT ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) IS
'Catalogo China para el buscador global.

SIN purchase_price_china. Ese campo vive en una tabla USING (true) y hoy ya se renderiza sin ninguna condicion de rol en tres lugares (quote-catalog-card, catalog-detail-body y china-quick-drawer/resumen-tab) — o sea que incluirlo aca no violaria el criterio de "nada que no se obtenga hoy". Se excluye igual, por decision explicita: es una asimetria conocida (docs/PLAN.md, F6) y este buscador no va a ser su cuarta puerta. Tampoco va `note`, ni `fob_usd`.

Que la lista de columnas viva en el RETURNS TABLE y no en un `select` de queries/ es a proposito: el §4.3 del documento proponia reusar PUBLIC_COLUMNS de TypeScript, que ademas no es reusable desde SQL. Asi el gate esta en la base y los tipos generados hacen que leer una columna prohibida no compile.

is_active = true FIJO, sin parametro. Es lo minimo que ve cualquiera —/catalogo solo muestra archivados a admin/owner— asi que no hay perilla que un llamante por PostgREST pueda dar vuelta. Costo aceptado de la v1: un admin no encuentra un archivado desde el panel; lo sigue encontrando en /catalogo.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';


-- ───────────────────────────────────────────────────────────────────────────
-- 6. Catalogo Oficina — la unica superficie sin piso en la base
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer DEFAULT 5)
RETURNS TABLE("id" "uuid", "title" "text", "brand" "text", "model" "text", "year" integer, "price_usd" numeric, "status" "text", "image_url" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    o."id",
    o."title",
    o."brand",
    o."model",
    o."year",
    o."price_usd",
    o."status",
    (
      select i."url"
      from public.office_vehicle_images i
      where i.office_vehicle_id = o."id"
      order by i.sort_order, i.id
      limit 1
    )
  from public.office_vehicles o, params p
  where char_length(p.raw) >= 3
    and o."is_active"
    -- Igual que en search_catalog_vehicles: una sola expresion concatenada, no
    -- cuatro columnas OReadas. Medido a 50k filas: 4 columnas = 327 ms, y el
    -- indice del §9.1 no las ayuda (329 ms CON indice); esta forma = 108 ms sin
    -- indice y 0,143 ms con el.
    and public.f_unaccent(lower(
          o."title" || ' ' || o."brand" || ' ' ||
          coalesce(o."model", '') || ' ' || coalesce(o."plate", '')
        )) like '%' || p.q || '%' escape '\'
  order by o."sort_order", o."brand", o."title", o."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;

ALTER FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) OWNER TO "postgres";

-- El REVOKE de anon es explicito y no redundante: hoy anon no obtiene nada
-- (las policies de lectura son TO authenticated, asi que devuelve 0 filas o
-- permission denied — verificado), pero eso depende de una policy que en este
-- repo YA fue TO public una vez: el COMMENT de "vehicles: leer todos
-- autenticado" documenta que antes dejaba a anon leer lote, VIN y precios sin
-- autenticarse. Si esa policy se volviera a aflojar, sin este REVOKE el
-- buscador la serviria por RPC.
REVOKE ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) TO "service_role";

COMMENT ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) IS
'Catalogo Oficina para el buscador global.

ESTA ES LA SUPERFICIE QUE EL §4.3 DEL DOCUMENTO MANDA DECIR EN VOZ ALTA: min_price_usd (el piso de negociacion) y note (observaciones internas) no tienen ninguna proteccion en la base — office_vehicles es USING (true). Su unica defensa era la lista PUBLIC_COLUMNS de src/features/catalogo/queries/office-vehicles.ts mas el tipo OfficeVehiclePublic. Este RETURNS TABLE agrega la tercera y la pone donde faltaba: ninguna de las dos columnas puede salir de aca, ni con un select(*) mal escrito aguas arriba.

Tampoco sale sold_price_usd: esta en PUBLIC_COLUMNS y por eso se lee hoy, pero es el precio real de una venta cerrada y no hace falta para pintar un resultado de buscador.

price_usd SI sale: es el precio publico de venta, el que ya muestra la card de /catalogo. No es un precio interno.

plate es buscable porque es visible (esta en PUBLIC_COLUMNS): la regla dura del §7.1 es que un campo se puede buscar solo si quien busca puede VER ese campo en el resultado.

is_active = true FIJO, sin parametro — mismo criterio que search_catalog_vehicles.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';
