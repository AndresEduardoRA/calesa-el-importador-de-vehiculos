-- ═══════════════════════════════════════════════════════════════════════════
-- F5 (docs/buscador-global.md §11) — `%`, `_` y `\` sin escapar en los dos
-- buscadores existentes.
--
-- No es inyección de SQL: `p_q` viaja como parámetro ligado, no hay EXECUTE ni
-- format(). Es inyección de PATRÓN — en `like '%' || p_q || '%'`, un término de
-- '%' matchea todo y '_' matchea cualquier carácter. El efecto es convertir el
-- buscador en "traeme todo" y, de paso, eludir cualquier piso de caracteres
-- que se ponga después ('%a%' son tres caracteres).
--
-- La RLS sigue aplicando en los dos casos —no aparecen filas ajenas— por eso
-- es la más benigna de las seis. Se cierra ahora porque el buscador global va
-- a componer estas dos funciones y a bajar el costo del barrido a "teclear".
--
-- El escapado va DESPUÉS de f_unaccent(lower(...)) —que no toca ninguno de los
-- tres caracteres— y antes de armar el patrón. El backslash ya es el escape
-- por defecto de LIKE; el `escape '\'` explícito está para que se lea en el
-- mismo lugar donde se arma el patrón.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer DEFAULT 20) RETURNS SETOF "public"."leads_safe"
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, '')) as raw,
      -- Escapar el backslash PRIMERO: al revés, el backslash que introduce el
      -- escapado de % y _ se volvería a escapar y el patrón quedaría mal.
      replace(replace(replace(
        public.f_unaccent(lower(btrim(coalesce(p_q, '')))),
        '\', '\\'), '%', '\%'), '_', '\_') as q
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
'Busca leads por nombre, ciudad o #creator_seq, sin acentos ni mayusculas. Desde 20260828060000 escapa %, _ y \ del termino antes de armar el patron LIKE (F5): sin eso, un termino de "%" devolvia el ambito entero y eludia cualquier piso de caracteres. La rama de creator_seq es igualdad exacta a proposito — no relajarla a LIKE, o "#312" pasaria a matchear 3120-3129.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso esta funcion es SECURITY INVOKER: devuelve un conjunto que el llamante NO nombro. No lo necesita ser de otra forma — corre sobre leads_safe (security_invoker), asi que la policy "leads: leer" se evalua fila por fila con la identidad del que llama y la respuesta ya viene acotada.';


CREATE OR REPLACE FUNCTION "public"."search_quote_vehicles"("p_q" "text" DEFAULT NULL::"text", "p_orden" "text" DEFAULT 'cierre'::"text", "p_page" integer DEFAULT 1, "p_page_size" integer DEFAULT 12) RETURNS TABLE("id" "uuid", "name" "text", "lot" "text", "image_url" "text", "buy_now_price" numeric, "estimated_retail_value" numeric, "current_state_id" "uuid", "sale_status" "public"."sale_status", "auction_end_at" timestamp with time zone, "auction_end_utc" timestamp with time zone, "yard_time_zone" "text", "auction_sort_at" timestamp with time zone, "last_quoted_at" timestamp with time zone, "total_count" bigint)
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      -- Normalizamos el término igual que `search_text` en la vista, y le
      -- escapamos los comodines de LIKE (F5). nullif deja q en NULL cuando el
      -- término viene vacío, que es lo que apaga el filtro más abajo.
      replace(replace(replace(
        public.f_unaccent(lower(nullif(btrim(coalesce(p_q, '')), ''))),
        '\', '\\'), '%', '\%'), '_', '\_')                          as q,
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
'Pagina de vehiculos en subasta (abierta o proxima) para el selector del cotizador. Filtra con now() del servidor, busca sin acentos sobre search_text, pagina con desempate estable por id y devuelve total_count por window function. Desde 20260828060000 escapa %, _ y \ del termino antes de armar el patron LIKE (F5).

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso esta funcion es SECURITY INVOKER: devuelve un conjunto que el llamante NO nombro. Corre sobre quote_picker_vehicles (security_invoker), asi que respeta el RLS del usuario.';
