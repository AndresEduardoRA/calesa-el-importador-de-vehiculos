-- =============================================================================
-- 20260918120000 — Papelera, etapa 3a: todos los lectores de las raíces filtran
-- -----------------------------------------------------------------------------
-- docs/papelera-vehiculos.md §11, etapa 3a. Es el precondicional de la etapa 5:
-- el camino para ESCONDER una fila de China, Oficina o cotizaciones queda
-- cerrado antes de que exista el camino para MARCARLA. Si la UI de papelera
-- llegara primero, el primer vehículo de China que alguien borre quedaría
-- publicado en el sitio (§1.1: la revalidación, en vez de sacarlo, lo
-- re-publica con caché fresco, porque la vista de `web` no mira `deleted_at`).
--
-- QUÉ ENTRA
--   1. `deleted_at IS NULL` en `web.vehiculos_china` y `web.vehiculos_oficina`
--      (§1.1). `web.vehiculos_usa` ya lo tenía; `web.vehiculos` es la unión de
--      las tres hojas y hereda.
--   2. `web.solicitar_asesor` resuelve el vehículo contra `web.vehiculos`, no
--      contra las tablas base (§1.1): un id que la vitrina no muestra se trata
--      como `p_vehiculo_id = NULL` (contacto genérico, sin etiqueta).
--   3. Una política RESTRICTIVE `"<tabla>: fuera de la papelera"` en cada una
--      de las cuatro raíces (§2.2, §1.6 Red 3). RESTRICTIVE y no editar la de
--      lectura: China y Oficina tienen además `"…: admin/owner gestionar"`
--      `FOR ALL`, que se suma con OR a la de lectura — tocar sólo la de lectura
--      no le escondería nada a un admin. La RESTRICTIVE se combina con AND con
--      todas las permisivas. `FOR SELECT` alcanza para escrituras también: un
--      UPDATE/DELETE con WHERE exige que la fila vieja pase el SELECT (0 filas
--      sobre una de la papelera), y la fila nueva de un UPDATE que marque
--      `deleted_at` queda fuera de su propio SELECT → 42501 (la trampa de
--      docs/PLAN.md, a favor: marcar sólo se puede por RPC).
--      `TO public`: el filtro es de la fila, no del rol; `service_role` y el
--      dueño de las tablas no pasan por RLS igual.
--      NO entran las RESTRICTIVE de padre de los hijos (§2.2): son la etapa 3b,
--      la única con cambio visible, y van aparte, después de medir producción.
--      Las SELECT de `catalog_vehicle_images`/`office_vehicle_images` quedan en
--      `USING (true)` a propósito: el refcount de storage (§4) tiene que contar
--      las filas de un vehículo en la papelera. La Red 3 lo fija.
--   4. Las funciones de §1.2 que tienen que filtrar (tablas de §1.2). Excepción
--      deliberada: `notify_customs_tax_due`/`notify_shipment_eta_due` (el JOIN
--      en los notificadores de cron) son de la etapa 3b — sacan de la
--      notificación a los hijos de los USA YA borrados, un cambio visible.
--   5. Los triggers de §5: las columnas de papelera son de mantenimiento, no de
--      contenido. `enforce_final_quote_edit` y `log_quote_revision` las suman a
--      `v_ignored`; `trg_quotes_upd` pasa a `quotes_set_updated_at()`; y
--      `log_vehicle_changes` no escribe `vehicle_updated` por un UPDATE que
--      sólo tocó la papelera. Van acá y no con los escritores porque la etapa
--      6 corre como migración (sin `auth.uid()`) y marca cotizaciones finales:
--      sin esto aborta en la primera.
--
-- QUÉ NO ENTRA (etapa 5 en adelante): ningún escritor. Ni `trash_preview`, ni
-- `trash_vehicles`, ni UI; `delete_vehicle` y los gates de China/Oficina no se
-- tocan. Ninguna fila se marca.
--
-- DOS DESVÍOS DEL TEXTO DE §5, A PROPÓSITO (mismo objetivo, sin efecto
-- visible): `quotes_set_updated_at` y `log_vehicle_changes` eximen un UPDATE
-- sólo si ALGUNA columna de papelera cambió y nada más cambió. El texto de §5
-- eximía cualquier diff vacío, lo que también habría callado el UPDATE que no
-- cambia nada (guardar sin tocar): hoy ese UPDATE pisa `updated_at` y deja
-- `vehicle_updated`, y así sigue. `delete_vehicle` sí deja de escribir la fila
-- duplicada (`vehicle_updated` + `vehicle_deleted` → sólo `vehicle_deleted`),
-- que es lo que §6.5 pide.
--
-- QUÉ VE PRODUCCIÓN: idéntico en China, Oficina y cotizaciones — todas las
-- columnas de papelera están en NULL, así que ningún filtro nuevo excluye
-- nada. Para USA, que ya tiene `deleted_at` en uso: `solicitar_asesor` deja de
-- etiquetar contactos con vehículos borrados (y con los no publicados: la
-- regla es la de la vitrina), las RPC de reserva/vínculo rechazan un vehículo
-- borrado, y `/actividad` pierde el `vehicle_updated` duplicado de cada
-- borrado. Nada de eso es alcanzable desde la UI con un vehículo vivo.
--
-- CONTEO QUE PRUEBA QUE NINGUNA FILA SE MARCÓ (base local tras `pnpm supabase
-- db reset`, antes de commitear — `total` / `deleted_at no nulo` /
-- `trash_batch_id no nulo`):
--   · catalog_vehicles: 12 / 0 / 0
--   · office_vehicles:  20 / 0 / 0
--   · quotes:           53 / 0 / 0
--   · vehicles:         70 / 4 / 4   (el legado del seed, en lotes `legacy`
--                                     desde 20260918110000; esta migración no
--                                     escribe ninguna columna de `vehicles`)
--   El bloque del final lo exige en cualquier base donde corra: si hubiera una
--   fila marcada en China, Oficina o cotizaciones, aborta — todavía no existe
--   ningún escritor que pudiera haberla marcado.
--
-- LA RED (docs/papelera-vehiculos.md §1.6), en test/sql-parity/:
--   Red 1 — trash-probe.ts: una sonda de COMPORTAMIENTO que corre dentro de
--           `pnpm gen:sql-snapshot`. Siembra un vehículo visible por origen,
--           exige verlo en cada vista de `web` que lea su raíz (control
--           positivo), lo manda a la papelera con un UPDATE directo, y exige
--           que ya no esté en NINGUNA vista ni en `solicitar_asesor`.
--   Red 2 — trash-readers.ts: toda función SECURITY DEFINER de public/web que
--           lee una raíz o un hijo tiene que estar clasificada a mano.
--   Red 3 — manifest.ts + trash-policies.sql-parity.test.ts: las RESTRICTIVE
--           de las raíces y las SELECT abiertas de las imágenes, fijadas por
--           nombre; los triggers de §5, con las tres columnas en su cuerpo.
--
-- REVERSIÓN: revertir esta migración (las vistas, funciones y triggers vuelven
-- a su texto de 20260917130000 / remote_schema; `DROP POLICY` de las cuatro).
-- Las redes quedan en rojo hasta volver a generar el snapshot.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. Las vistas del sitio (§1.1)
-- -----------------------------------------------------------------------------
-- Mismo texto que 20260917130000 salvo el `deleted_at IS NULL` del WHERE y el
-- COMMENT. CREATE OR REPLACE VIEW con las mismas columnas en el mismo orden:
-- `web.vehiculos` (la unión) depende de estas dos y no se toca.

CREATE OR REPLACE VIEW "web"."vehiculos_china" AS
WITH "_pp" AS (
    SELECT
        "a"."quote_blue_dollar",
        "a"."quote_official_dollar",
        "ws"."show_china",
        "ws"."show_prices_bob",
        "ws"."show_price_ranges",
        ( SELECT "qfv"."id"
            FROM "public"."quote_formula_versions" "qfv"
           WHERE "qfv"."import_source" = 'china'::"text" AND "qfv"."status" = 'published'::"text"
        ) AS "version_id"
    FROM "public"."app_settings" "a", "public"."web_settings" "ws"
   WHERE "a"."id" = 1 AND "ws"."id" = 1
)
 SELECT 'china'::"text" AS "origen",
    "c"."id",
    "c"."public_slug" AS "slug",
    COALESCE(
        CASE
            WHEN (("c"."brand" IS NOT NULL) AND ("c"."model" IS NOT NULL) AND ("c"."model" ~~* (('%'::"text" || "c"."brand") || '%'::"text"))) THEN "c"."model"
            WHEN (("c"."brand" IS NOT NULL) AND ("c"."model" IS NOT NULL)) THEN (("c"."brand" || ' '::"text") || "c"."model")
            ELSE COALESCE("c"."model", "c"."brand")
        END, "c"."description") AS "titulo",
    "c"."year" AS "anio",
    NULL::"text" AS "color",
        CASE
            WHEN ("c"."condition" = 'used'::"text") THEN "c"."mileage_km"
            ELSE NULL::integer
        END AS "km",
    "public"."transmission_type_label"("c"."transmission") AS "transmision",
    ("c"."fuel_type")::"text" AS "combustible",
    "public"."catalog_body_style_label"("c"."body_style") AS "carroceria",
    "public"."catalog_drivetrain_label"("c"."drivetrain") AS "traccion",
        CASE
            WHEN ("c"."displacement_cc" IS NOT NULL) THEN (("round"((("c"."displacement_cc")::numeric / (1000)::numeric), 1))::"text" || 'L'::"text")
            ELSE NULL::"text"
        END AS "motor",
    NULL::"text" AS "cilindros",
    "public"."catalog_body_style_label"("c"."body_style") AS "tipo",
        (CASE
            WHEN NOT "_pp"."show_price_ranges" THEN "c"."public_price_usd"
            WHEN ("c"."public_price_version_id" IS NULL OR "c"."public_price_version_id" = "_pp"."version_id")
             AND "c"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "c"."public_price_official" = "_pp"."quote_official_dollar"
            THEN "c"."public_price_from_usd"
        END)::numeric(14,2) AS "precio_usd",
        (CASE
            WHEN NOT "_pp"."show_price_ranges" THEN NULL::numeric(14,2)
            WHEN "_pp"."show_prices_bob"
             AND ("c"."public_price_version_id" IS NULL OR "c"."public_price_version_id" = "_pp"."version_id")
             AND "c"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "c"."public_price_official" = "_pp"."quote_official_dollar"
            THEN round("c"."public_price_from_usd" * "c"."public_price_blue", 2)
        END)::numeric(14,2) AS "precio_bob",
    "c"."public_price_note" AS "precio_nota",
    NULL::numeric(14,2) AS "compra_inmediata_usd",
    NULL::numeric(14,2) AS "valor_mercado_usa_usd",
    "c"."public_highlight" AS "destacado",
    NULL::"text" AS "lote",
    NULL::"text" AS "ubicacion",
    NULL::"date" AS "fecha_subasta",
    NULL::timestamp with time zone AS "fin_subasta_utc",
    NULL::"text" AS "estado_subasta",
    NULL::"text"[] AS "banderas_subasta",
    NULL::"text" AS "dano_principal",
    NULL::"text" AS "dano_secundario",
    NULL::"text" AS "codigo_titulo",
    NULL::boolean AS "enciende_y_anda",
    NULL::boolean AS "tiene_llave",
    NULL::"text" AS "nota_subasta",
    NULL::"text" AS "vin_parcial",
    ( SELECT "i"."url"
           FROM "public"."catalog_vehicle_images" "i"
          WHERE ("i"."catalog_vehicle_id" = "c"."id")
          ORDER BY "i"."sort_order", "i"."created_at"
         LIMIT 1) AS "imagen",
    COALESCE(( SELECT "array_agg"("i"."url" ORDER BY "i"."sort_order", "i"."created_at") AS "array_agg"
           FROM "public"."catalog_vehicle_images" "i"
          WHERE ("i"."catalog_vehicle_id" = "c"."id")), '{}'::"text"[]) AS "imagenes",
    "cc"."name" AS "categoria",
    "c"."description" AS "descripcion",
    "c"."condition" AS "condicion",
    NULL::boolean AS "negociable",
    NULL::boolean AS "acepta_permuta",
    "c"."created_at" AS "publicado_en",
    "c"."updated_at" AS "actualizado_en",
    "c"."brand" AS "marca",
    "c"."model" AS "modelo",
        (CASE
            WHEN "_pp"."show_price_ranges"
             AND ("c"."public_price_version_id" IS NULL OR "c"."public_price_version_id" = "_pp"."version_id")
             AND "c"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "c"."public_price_official" = "_pp"."quote_official_dollar"
            THEN "c"."public_price_to_usd"
        END)::numeric(14,2) AS "precio_hasta_usd",
        (CASE
            WHEN "_pp"."show_price_ranges" AND "_pp"."show_prices_bob"
             AND ("c"."public_price_version_id" IS NULL OR "c"."public_price_version_id" = "_pp"."version_id")
             AND "c"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "c"."public_price_official" = "_pp"."quote_official_dollar"
            THEN round("c"."public_price_to_usd" * "c"."public_price_blue", 2)
        END)::numeric(14,2) AS "precio_bob_hasta"
   FROM (("public"."catalog_vehicles" "c"
     JOIN "public"."catalog_categories" "cc" ON (("cc"."id" = "c"."category_id")))
     CROSS JOIN "_pp")
  WHERE ("c"."is_public" AND "c"."is_active" AND ("c"."deleted_at" IS NULL) AND "cc"."is_active" AND "_pp"."show_china");

COMMENT ON VIEW "web"."vehiculos_china" IS 'Catálogo China publicado. Ficha técnica con labels en español, heredada de 20260901070000 (ver esa migración antes de tocar las expresiones). Desde 20260902010000 expone además marca y modelo, al final, para el filtro por marca del catálogo público. NO expone fob_usd ni purchase_price_china: son costo de compra. precio_usd/precio_bob/precio_hasta_usd/precio_bob_hasta: docs/precio-publico.md §5.3-§8 (el sello compara, no calcula). Desde 20260918120000 excluye la papelera (deleted_at IS NULL): la vista corre como su dueño, sin RLS, así que si ella no filtra nada filtra (docs/papelera-vehiculos.md §1.1). Lo prueba por comportamiento la sonda de test/sql-parity/trash-probe.ts.';

CREATE OR REPLACE VIEW "web"."vehiculos_oficina" AS
WITH "_pp" AS (
    SELECT
        "a"."quote_blue_dollar",
        "a"."quote_official_dollar",
        "ws"."show_office",
        "ws"."show_prices_bob",
        "ws"."show_price_ranges"
    FROM "public"."app_settings" "a", "public"."web_settings" "ws"
   WHERE "a"."id" = 1 AND "ws"."id" = 1
)
 SELECT 'oficina'::"text" AS "origen",
    "o"."id",
    "o"."public_slug" AS "slug",
    "o"."title" AS "titulo",
    "o"."year" AS "anio",
    "o"."color",
    "o"."mileage_km" AS "km",
    ("o"."transmission")::"text" AS "transmision",
    ("o"."fuel_type")::"text" AS "combustible",
    "o"."body_style" AS "carroceria",
    "o"."drivetrain" AS "traccion",
    "o"."engine_type" AS "motor",
    NULL::"text" AS "cilindros",
    NULL::"text" AS "tipo",
        (CASE
            WHEN NOT "_pp"."show_price_ranges" THEN "o"."price_usd"
            WHEN "o"."public_price_version_id" IS NULL
             AND "o"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "o"."public_price_official" = "_pp"."quote_official_dollar"
            THEN "o"."public_price_from_usd"
        END)::numeric(14,2) AS "precio_usd",
        (CASE
            WHEN NOT "_pp"."show_price_ranges" THEN
                CASE WHEN "_pp"."show_prices_bob" THEN "o"."price_bob" ELSE NULL::numeric(14,2) END
            WHEN "_pp"."show_prices_bob"
             AND "o"."public_price_version_id" IS NULL
             AND "o"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "o"."public_price_official" = "_pp"."quote_official_dollar"
            THEN round("o"."public_price_from_usd" * "o"."public_price_blue", 2)
        END)::numeric(14,2) AS "precio_bob",
    NULL::"text" AS "precio_nota",
    NULL::numeric(14,2) AS "compra_inmediata_usd",
    NULL::numeric(14,2) AS "valor_mercado_usa_usd",
    "o"."public_highlight" AS "destacado",
    NULL::"text" AS "lote",
    "o"."location" AS "ubicacion",
    NULL::"date" AS "fecha_subasta",
    NULL::timestamp with time zone AS "fin_subasta_utc",
    NULL::"text" AS "estado_subasta",
    NULL::"text"[] AS "banderas_subasta",
    NULL::"text" AS "dano_principal",
    NULL::"text" AS "dano_secundario",
    NULL::"text" AS "codigo_titulo",
    NULL::boolean AS "enciende_y_anda",
    NULL::boolean AS "tiene_llave",
    NULL::"text" AS "nota_subasta",
        CASE
            WHEN (("o"."vin" IS NULL) OR ("length"("o"."vin") < 8)) THEN NULL::"text"
            ELSE (("left"("o"."vin", 3) || '·····'::"text") || "right"("o"."vin", 4))
        END AS "vin_parcial",
    ( SELECT "i"."url"
           FROM "public"."office_vehicle_images" "i"
          WHERE ("i"."office_vehicle_id" = "o"."id")
          ORDER BY "i"."sort_order", "i"."created_at"
         LIMIT 1) AS "imagen",
    COALESCE(( SELECT "array_agg"("i"."url" ORDER BY "i"."sort_order", "i"."created_at") AS "array_agg"
           FROM "public"."office_vehicle_images" "i"
          WHERE ("i"."office_vehicle_id" = "o"."id")), '{}'::"text"[]) AS "imagenes",
    NULL::"text" AS "categoria",
    "o"."description" AS "descripcion",
    "o"."condition" AS "condicion",
    "o"."is_negotiable" AS "negociable",
    "o"."accepts_trade_in" AS "acepta_permuta",
    COALESCE("o"."published_at", "o"."created_at") AS "publicado_en",
    "o"."updated_at" AS "actualizado_en",
    "o"."brand" AS "marca",
    "o"."model" AS "modelo",
        (CASE
            WHEN "_pp"."show_price_ranges"
             AND "o"."public_price_version_id" IS NULL
             AND "o"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "o"."public_price_official" = "_pp"."quote_official_dollar"
            THEN "o"."public_price_to_usd"
        END)::numeric(14,2) AS "precio_hasta_usd",
        (CASE
            WHEN "_pp"."show_price_ranges" AND "_pp"."show_prices_bob"
             AND "o"."public_price_version_id" IS NULL
             AND "o"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "o"."public_price_official" = "_pp"."quote_official_dollar"
            THEN round("o"."public_price_to_usd" * "o"."public_price_blue", 2)
        END)::numeric(14,2) AS "precio_bob_hasta"
   FROM ("public"."office_vehicles" "o"
     CROSS JOIN "_pp")
  WHERE ("o"."is_public" AND "o"."is_active" AND ("o"."deleted_at" IS NULL) AND ("o"."status" = 'available'::"text") AND "_pp"."show_office");

COMMENT ON VIEW "web"."vehiculos_oficina" IS 'Vehículos en oficina listos para compra directa. Solo status = available: reservado o vendido sale de la web solo, sin que nadie despublique nada. min_price_usd (el piso de negociación) y sold_price_usd jamás salen. precio_usd/precio_bob/precio_hasta_usd/precio_bob_hasta: docs/precio-publico.md §5.3-§8 (el sello compara, no calcula; Oficina nunca tiene versión de fórmula, así que su sello sólo compara los dos tipos de cambio). Desde 20260918120000 excluye la papelera (deleted_at IS NULL): la vista corre como su dueño, sin RLS, así que si ella no filtra nada filtra (docs/papelera-vehiculos.md §1.1). Lo prueba por comportamiento la sonda de test/sql-parity/trash-probe.ts.';

-- -----------------------------------------------------------------------------
-- 2. web.solicitar_asesor contra web.vehiculos (§1.1)
-- -----------------------------------------------------------------------------
-- Idéntica a la de remote_schema salvo el paso 3. Antes resolvía el id contra
-- las TABLAS BASE en los tres orígenes, sin `deleted_at` ni ninguna otra
-- condición de vitrina: una ficha cacheada de un vehículo borrado seguía
-- generando contactos etiquetados con él (en USA, ya hoy). Ahora el vehículo
-- sólo se etiqueta si está en `web.vehiculos` —lo que el visitante podía estar
-- viendo—, con la misma regla de visibilidad que el sitio: publicado, fase
-- vitrina, interruptor global, y fuera de la papelera. Si no está, el contacto
-- sale genérico, igual que con `p_vehiculo_id = NULL`.
--
-- La etiqueta sigue saliendo de la tabla base con la misma expresión de
-- antes: el texto del WhatsApp y de la notificación no cambia para ningún
-- vehículo visible. Lo que cambia es sólo QUIÉN se etiqueta.

CREATE OR REPLACE FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text" DEFAULT 'boton_general'::"text", "p_source_path" "text" DEFAULT NULL::"text", "p_origen" "text" DEFAULT NULL::"text", "p_vehiculo_id" "uuid" DEFAULT NULL::"uuid", "p_asesor_handle" "text" DEFAULT NULL::"text", "p_utm" "jsonb" DEFAULT '{}'::"jsonb")
 RETURNS TABLE("ref" "text", "asesor_id" "uuid", "asesor_handle" "text", "asesor_nombre" "text", "avatar" "text", "cargo" "text", "whatsapp" "text", "mensaje" "text", "expira_en" timestamp with time zone, "es_directo" boolean, "es_respaldo" boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_settings   public.web_settings%rowtype;
  v_now        timestamptz := now();
  v_advisor    uuid;
  v_direct     boolean := false;
  v_ref        text;
  v_req_id     uuid;
  v_expires    timestamptz;
  v_recent     integer;
  v_v_id       uuid;
  v_c_id       uuid;
  v_o_id       uuid;
  v_label      text;
  v_source     text;
  v_msg        text;
  v_saludo     text;
  v_open       public.web_contact_requests%rowtype;
begin
  -- 1. El token de visitante es identidad: si viene deforme, no se sigue.
  if p_visitor_token is null or p_visitor_token !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'Token de visitante inválido.' using errcode = '22023';
  end if;

  v_source := case when p_source in ('boton_general','ficha_vehiculo','perfil_asesor','listado','guia','portal_cliente')
                   then p_source else 'boton_general' end;

  select * into v_settings from public.web_settings where id = 1;

  -- 2. Barrido en caliente: que el mecanismo no dependa de pg_cron.
  perform public.web_expire_stale_requests(20);

  -- 3. Resolver el vehículo que estaba mirando (para el texto del mensaje).
  --    Sólo si la vitrina lo muestra: se resuelve contra web.vehiculos, la
  --    misma vista que lee el sitio, así que un vehículo en la papelera, no
  --    publicado o con la vitrina de su origen apagada no etiqueta el
  --    contacto (docs/papelera-vehiculos.md §1.1). La etiqueta sale de la
  --    tabla base, con la misma expresión de siempre.
  if p_vehiculo_id is not null
     and exists (select 1 from web.vehiculos wv
                  where wv.origen = p_origen and wv.id = p_vehiculo_id) then
    if p_origen = 'usa' then
      select v.id, v.name into v_v_id, v_label from public.vehicles v where v.id = p_vehiculo_id;
    elsif p_origen = 'china' then
      select c.id, coalesce(c.model, c.description) into v_c_id, v_label from public.catalog_vehicles c where c.id = p_vehiculo_id;
    elsif p_origen = 'oficina' then
      select o.id, o.title into v_o_id, v_label from public.office_vehicles o where o.id = p_vehiculo_id;
    end if;
  end if;

  -- 4. ¿Es contacto directo desde el perfil de un asesor? Entonces no hay
  --    sorteo: el visitante ya eligió.
  if p_asesor_handle is not null then
    select p.id into v_advisor
      from public.profiles p
     where p.handle = lower(p_asesor_handle)
       and p.is_public_profile and p.is_active and not p.is_blocked
       and p.role = 'advisor'::public.user_role
       and p.public_whatsapp is not null;
    v_direct := v_advisor is not null;
  end if;

  -- 5. Freno de abuso. No bloquea al visitante: le da el número de respaldo
  --    sin consumir un turno ni ensuciar la métrica del canal.
  if not v_direct then
    select count(*) into v_recent
      from public.web_contact_requests r
     where r.visitor_token = p_visitor_token
       and r.assigned_at > v_now - interval '1 hour';

    if v_recent >= 12 then
      return query select
        null::text, null::uuid, null::text, null::text, null::text, null::text,
        v_settings.whatsapp_fallback,
        'Hola, escribo desde la web de ' || v_settings.site_name || '.',
        null::timestamptz, false, true;
      return;
    end if;
  end if;

  -- 6. Reusar la solicitud que ya está abierta.
  --    Un visitante que toca el botón dos veces (porque se le cerró WhatsApp,
  --    porque volvió atrás, porque sí) NO debe generar dos solicitudes: le
  --    comería el cupo al asesor con un cliente que es uno solo. Se le
  --    devuelve la misma, con el reloj puesto en cero — que vuelva a tocar es
  --    señal de que sigue interesado, no de que el asesor se durmió.
  select r.* into v_open
    from public.web_contact_requests r
    join public.profiles p on p.id = r.advisor_id
   where r.visitor_token = p_visitor_token
     and r.status = 'assigned'
     and p.is_active and not p.is_blocked and p.public_whatsapp is not null
     and (not v_direct or p.handle = lower(p_asesor_handle))
   order by r.assigned_at desc
   limit 1;

  if found then
    if not v_open.is_direct then
      update public.web_contact_requests
         set expires_at = v_now + make_interval(mins => v_settings.contact_ttl_minutes)
       where id = v_open.id;
    end if;

    return query
      select v_open.ref_code, p.id, p.handle, p.full_name, p.avatar_url, p.public_title,
             p.public_whatsapp,
             case when v_label is not null
                  then 'Hola ' || split_part(p.full_name, ' ', 1) || ', vi el ' || v_label || ' en la web de ' || v_settings.site_name || ' y quiero más información. (Ref: ' || v_open.ref_code || ')'
                  else 'Hola ' || split_part(p.full_name, ' ', 1) || ', escribo desde la web de ' || v_settings.site_name || '. Quiero información para importar un vehículo. (Ref: ' || v_open.ref_code || ')'
             end,
             case when v_open.is_direct then null::timestamptz
                  else v_now + make_interval(mins => v_settings.contact_ttl_minutes) end,
             v_open.is_direct, false
        from public.profiles p
       where p.id = v_open.advisor_id;
    return;
  end if;

  -- 7. Pegajosidad: quien vuelve DESPUÉS de que su conversación se cerró cae
  --    con el mismo asesor. Es lo que evita que un cliente termine hablando
  --    con tres personas distintas de la misma empresa.
  if not v_direct and v_settings.sticky_days > 0 then
    select r.advisor_id into v_advisor
      from public.web_contact_requests r
      join public.profiles p on p.id = r.advisor_id
      join public.web_advisor_queue q on q.advisor_id = r.advisor_id
     where r.visitor_token = p_visitor_token
       and r.status in ('assigned','contacted')
       and r.assigned_at > v_now - make_interval(days => v_settings.sticky_days)
       and p.is_active and not p.is_blocked and p.public_whatsapp is not null
       and q.is_enabled
     order by r.assigned_at desc
     limit 1;
  end if;

  -- 8. El turno propiamente dicho.
  --    Se serializa con un lock de transacción en vez de FOR UPDATE SKIP
  --    LOCKED: asignar es una operación rarísima (un clic humano) y barata,
  --    así que pagar serialización total compra una rotación demostrablemente
  --    correcta en vez de una aproximada.
  if v_advisor is null and not v_direct and v_settings.queue_enabled then
    perform pg_advisory_xact_lock(hashtext('web_advisor_queue'));

    select c.advisor_id into v_advisor
      from (
        select q.advisor_id,
               (select count(*) from public.web_contact_requests r2
                 where r2.advisor_id = q.advisor_id and r2.status = 'assigned' and not r2.is_direct) as abiertas,
               coalesce(q.max_open_requests, v_settings.max_open_requests_default) as cupo,
               q.last_assigned_at,
               q.sort_order
          from public.web_advisor_queue q
          join public.profiles p on p.id = q.advisor_id
         where q.is_enabled and q.is_available
           and p.is_active and not p.is_blocked
           and p.role = 'advisor'::public.user_role
           and p.public_whatsapp is not null
      ) c
     order by
       -- (a) primero los que todavía tienen cupo. Este criterio es el que
       --     traduce «que atienda al que ya tiene antes de recibir otro»:
       --     el que está lleno sale de la rueda hasta que confirme.
       (c.abiertas >= c.cupo),
       -- (b) entre los que tienen cupo, el menos cargado.
       c.abiertas,
       -- (c) y recién ahí el turno circular puro.
       c.last_assigned_at asc nulls first,
       c.sort_order, c.advisor_id
     limit 1;
    -- Ojo: si TODOS están en el tope, (a) empata en true para todos y gana
    -- el menos cargado igual. Es deliberado: preferimos un asesor saturado a
    -- un visitante sin nadie a quien escribir.
  end if;

  v_saludo := coalesce(
    (select split_part(p.full_name, ' ', 1) from public.profiles p where p.id = v_advisor),
    ''
  );

  v_msg := case
    when v_label is not null
      then 'Hola ' || v_saludo || ', vi el ' || v_label || ' en la web de ' || v_settings.site_name || ' y quiero más información.'
    else 'Hola ' || v_saludo || ', escribo desde la web de ' || v_settings.site_name || '. Quiero información para importar un vehículo.'
  end;
  v_msg := regexp_replace(v_msg, '^Hola , ', 'Hola, ');

  -- 9. Nadie disponible: se muestra el número de respaldo, pero la fila se
  --    escribe igual con status 'unassigned'. Cada una de esas filas es un
  --    cliente que casi se pierde, y sin registrarlas nadie se enteraría.
  if v_advisor is null then
    v_ref := public.web_new_ref_code();

    insert into public.web_contact_requests
      ("ref_code","visitor_token","advisor_id","status","is_direct","source","source_path",
       "vehicle_id","catalog_vehicle_id","office_vehicle_id","utm")
    values (v_ref, p_visitor_token, null, 'unassigned', false, v_source, p_source_path,
            v_v_id, v_c_id, v_o_id, coalesce(p_utm, '{}'::jsonb));

    return query select
      v_ref, null::uuid, null::text, null::text, null::text, null::text,
      v_settings.whatsapp_fallback,
      v_msg || ' (Ref: ' || v_ref || ')',
      null::timestamptz, false, true;
    return;
  end if;

  -- 10. Asignación normal.
  v_ref := public.web_new_ref_code();
  v_expires := case when v_direct then null
                    else v_now + make_interval(mins => v_settings.contact_ttl_minutes) end;

  insert into public.web_contact_requests
    ("ref_code","visitor_token","advisor_id","status","is_direct","source","source_path",
     "vehicle_id","catalog_vehicle_id","office_vehicle_id","utm","expires_at")
  values (v_ref, p_visitor_token, v_advisor, 'assigned', v_direct, v_source, p_source_path,
          v_v_id, v_c_id, v_o_id, coalesce(p_utm, '{}'::jsonb), v_expires)
  returning id into v_req_id;

  -- El puntero de rotación se mueve ACÁ, no al confirmar: es lo que garantiza
  -- que dos visitantes simultáneos no caigan en la misma persona. Un contacto
  -- directo no lo toca — el asesor que trae su propio tráfico no paga turno.
  if not v_direct then
    update public.web_advisor_queue
       set last_assigned_at = v_now, assigned_total = assigned_total + 1
     where advisor_id = v_advisor;
  end if;

  insert into public.notifications ("recipient_id","type","title","body","ref_table","ref_id")
  values (v_advisor, 'web_contact_assigned',
          case when v_direct then 'Contacto directo desde tu perfil · ' || v_ref
               else 'Te tocó un contacto web · ' || v_ref end,
          coalesce('Sobre: ' || v_label || '. ', '') ||
          case when v_direct then 'Entró por tu página de asesor.'
               else 'Tenés ' || v_settings.contact_ttl_minutes || ' minutos para confirmar que lo contactaste.' end,
          'web_contact_requests', v_req_id);

  insert into public.audit_logs ("action","target_table","target_id","new_data")
  values ('web_contact_assigned', 'web_contact_requests', v_req_id,
          jsonb_build_object('ref_code', v_ref, 'advisor_id', v_advisor,
                             'is_direct', v_direct, 'source', v_source));

  return query
    select v_ref, p.id, p.handle, p.full_name, p.avatar_url, p.public_title,
           p.public_whatsapp, v_msg || ' (Ref: ' || v_ref || ')',
           v_expires, v_direct, false
      from public.profiles p
     where p.id = v_advisor;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. Las RESTRICTIVE de las cuatro raíces (§2.2, Red 3)
-- -----------------------------------------------------------------------------
-- Texto canónico idéntico en las cuatro — `(deleted_at IS NULL)` en
-- `pg_policies.qual` — para que la Red 3 lo fije con un solo assert. En
-- `vehicles` es redundante con `"vehicles: leer todos autenticado"` hoy, y a
-- propósito: el día que alguien agregue una permisiva más (un `FOR ALL` de
-- admin, como en China/Oficina), la papelera sigue escondida.

CREATE POLICY "vehicles: fuera de la papelera" ON "public"."vehicles"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (("deleted_at" IS NULL));

CREATE POLICY "catalog_vehicles: fuera de la papelera" ON "public"."catalog_vehicles"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (("deleted_at" IS NULL));

CREATE POLICY "office_vehicles: fuera de la papelera" ON "public"."office_vehicles"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (("deleted_at" IS NULL));

CREATE POLICY "quotes: fuera de la papelera" ON "public"."quotes"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (("deleted_at" IS NULL));

-- -----------------------------------------------------------------------------
-- 4. Funciones de §1.2 que tienen que filtrar
-- -----------------------------------------------------------------------------
-- Corren como `postgres`, que no pasa por RLS: la RESTRICTIVE de arriba no las
-- toca. Cada una es la de remote_schema (o la última migración que la tocó)
-- con el filtro agregado y nada más. Su clasificación vive en
-- test/sql-parity/trash-readers.ts (Red 2).

-- ── Cotizaciones ─────────────────────────────────────────────────────────────

-- Es el chequeo de la policy de INSERT de chat_messages: sin el filtro se
-- podría mandar al chat una cotización de la papelera.
CREATE OR REPLACE FUNCTION public.can_see_quote_directly(p_quote_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.quotes q
    where q.id = p_quote_id
      and q.deleted_at is null
  );
$function$;

CREATE OR REPLACE FUNCTION public.convert_quote_to_sale(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_quote  public.quotes;
  v_office public.office_vehicles;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Papelera (docs/papelera-vehiculos.md §1.2): una cotización de la
  -- papelera no se convierte en venta. Se trata como inexistente.
  select * into v_quote from public.quotes where id = p_quote_id and deleted_at is null;
  if not found then
    raise exception 'Cotización no encontrada';
  end if;

  select role into v_role from public.profiles where id = v_uid;

  -- (5e) autor o admin/owner — calco de delete_quote (remote_schema.sql:1041-1043)
  if v_uid <> v_quote.created_by and v_role not in ('owner', 'admin') then
    raise exception 'Solo el autor o un admin puede convertir esta cotización en venta.';
  end if;

  -- (5d) status='active' Y reports_count=0 — 'reported' nunca se escribe en
  -- status (remote_schema.sql:6397 lo permite pero ningún flujo lo asigna); el
  -- semáforo deriva "reportada" de reports_count > 0 (quote-card-vm.ts:31-33).
  if v_quote.status <> 'active' or v_quote.reports_count > 0 then
    raise exception 'Solo una cotización vigente puede convertirse en venta.';
  end if;

  -- (5a) no-op idempotente: ya es una venta, nada que hacer ni que reportar
  -- como error (evita el error crudo de doble clic).
  if v_quote.kind = 'final' then
    return;
  end if;

  -- (5f) adelanta el CHECK quotes_final_requires_vehicle (:6394) con un
  -- mensaje legible en vez del error crudo de constraint. import_source sólo
  -- tiene tres valores posibles (quotes_import_source_check, :6395).
  if v_quote.import_source = 'usa' and v_quote.vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo del inventario vinculado.';
  elsif v_quote.import_source = 'china'
    and v_quote.catalog_vehicle_id is null
    and v_quote.office_vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo del catálogo vinculado.';
  elsif v_quote.import_source = 'office' and v_quote.office_vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo de oficina vinculado.';
  end if;

  -- (5c) unidad física ya vendida — sólo aplica con office_vehicle_id (Oficina
  -- o China con unidad). 'reserved' y 'withdrawn' NO bloquean: 'reserved' es
  -- el paso previo a vender y 'withdrawn' es info vieja si la venta se cerró
  -- igual; los dos se sobrescriben a 'sold'. Una unidad en la papelera no se
  -- marca 'sold' (sería escribir una fila escondida).
  if v_quote.office_vehicle_id is not null then
    select * into v_office from public.office_vehicles
     where id = v_quote.office_vehicle_id and deleted_at is null;
    if not found then
      raise exception 'El vehículo vinculado ya no existe o está en la papelera.';
    end if;

    if v_office.status = 'sold' then
      raise exception 'Este vehículo ya figura vendido en el catálogo.';
    end if;
  end if;

  -- (5b) ya existe otra final+active para el mismo vehículo físico. Sólo
  -- aplica con unidad física (vehicle_id u office_vehicle_id): dos finales
  -- sobre el mismo catalog_vehicle_id (China modelo) son ventas legítimas
  -- (sold-vehicles.ts:18-25). Las preventas hermanas no se tocan, sólo se
  -- bloquea esta conversión. Una final hermana en la papelera no cuenta: no
  -- es una venta visible, y bloquearía convertir a su hermana viva.
  if v_quote.vehicle_id is not null or v_quote.office_vehicle_id is not null then
    if exists (
      select 1 from public.quotes
      where id <> p_quote_id
        and kind = 'final'
        and status = 'active'
        and deleted_at is null
        and (
          (v_quote.vehicle_id is not null and vehicle_id = v_quote.vehicle_id)
          or (v_quote.office_vehicle_id is not null and office_vehicle_id = v_quote.office_vehicle_id)
        )
    ) then
      raise exception 'Este vehículo ya tiene una venta registrada en otra cotización.';
    end if;
  end if;

  update public.quotes set kind = 'final', updated_at = now() where id = p_quote_id;

  if v_quote.office_vehicle_id is not null then
    update public.office_vehicles
       set status = 'sold',
           sold_at = coalesce(sold_at, now()),
           updated_by = v_uid,
           updated_at = now()
     where id = v_quote.office_vehicle_id;
  end if;
end;
$function$;

-- Un borrado duro individual de una cotización que pertenece a un lote se
-- "comería" una fila del lote: restaurarlo devolvería menos de lo que se
-- llevó (§1.2, §13). La cotización se va o vuelve con su lote.
CREATE OR REPLACE FUNCTION public.delete_quote(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid     uuid := auth.uid();
  v_role    text;
  v_owner   uuid;
  v_trashed timestamptz;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by, deleted_at INTO v_owner, v_trashed FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  IF v_trashed IS NOT NULL THEN
    RAISE EXCEPTION
      'Esta cotización está en la papelera con su vehículo: se restaura o se purga con ese lote, no se elimina suelta.';
  END IF;

  -- SIN filtrar por `voided_at`, a propósito: el FK es ON DELETE RESTRICT sobre
  -- TODAS las filas. Filtrar por vigentes dejaría pasar el caso «todos anulados»
  -- y el usuario vería el error de FK en crudo. No lo "arregles" de vuelta.
  IF EXISTS (
    SELECT 1 FROM public.quote_invoices WHERE quote_id = p_quote_id
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización con comprobantes emitidos.';
  END IF;

  -- Mismo razonamiento que el guard de arriba, para chat_messages.quote_id
  -- (20260905040000): sin este chequeo, el FK RESTRICT abortaría el DELETE
  -- con un error crudo de Postgres en vez de un mensaje legible.
  IF EXISTS (
    SELECT 1 FROM public.chat_messages
    WHERE quote_id = p_quote_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización referenciada en un chat.';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$function$;

-- Reportar, invalidar o marcar favorita una cotización de la papelera con un
-- id viejo (un deep link, una pestaña abierta): se rechaza como inexistente.
CREATE OR REPLACE FUNCTION public.report_quote(p_quote_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_quote public.quotes; v_admin record;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_quote from public.quotes where id = p_quote_id and deleted_at is null;
  if not found then raise exception 'Cotización no encontrada'; end if;

  begin
    insert into public.quote_reports (quote_id, reporter_id, reason)
    values (p_quote_id, auth.uid(), p_reason);
  exception when unique_violation then
    raise exception 'Ya reportaste esta cotización';
  end;

  for v_admin in
    select id from public.profiles where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_admin.id, 'general', 'Cotización reportada',
            coalesce('Motivo: ' || p_reason, 'Una cotización fue reportada.'), 'quotes', p_quote_id);
  end loop;

  if v_quote.created_by is distinct from auth.uid()
     and not exists (select 1 from public.profiles
                     where id = v_quote.created_by and role in ('admin','owner')) then
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_quote.created_by, 'general', 'Tu cotización fue reportada',
            coalesce('Motivo: ' || p_reason, 'Tu cotización fue reportada y será revisada.'),
            'quotes', p_quote_id);
  end if;
end; $function$;

CREATE OR REPLACE FUNCTION public.set_quote_status(p_quote_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid  uuid := auth.uid();
  v_role text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select role into v_role from profiles where id = v_uid;
  if v_role not in ('owner', 'admin') then
    raise exception 'sin permiso para cambiar estado de cotización';
  end if;
  if p_status not in ('active', 'invalid') then
    raise exception 'estado inválido: %', p_status;
  end if;
  update quotes set status = p_status, updated_at = now()
   where id = p_quote_id and deleted_at is null;
  if not found then raise exception 'cotización no encontrada'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.toggle_quote_favorite(p_quote_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_exists boolean; v_count int;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_uid is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.quotes where id = p_quote_id and deleted_at is null) then
    raise exception 'Cotización no encontrada';
  end if;

  select exists(select 1 from public.quote_favorites where quote_id = p_quote_id and user_id = v_uid)
    into v_exists;

  if v_exists then
    delete from public.quote_favorites where quote_id = p_quote_id and user_id = v_uid;
  else
    insert into public.quote_favorites (quote_id, user_id) values (p_quote_id, v_uid)
    on conflict (quote_id, user_id) do nothing;
  end if;

  select favorites_count into v_count from public.quotes where id = p_quote_id;
  return jsonb_build_object('favorited', not v_exists, 'count', coalesce(v_count, 0));
end; $function$;

-- `quote_comments` no lleva RESTRICTIVE de padre (§2.2: siempre se lee con el
-- quote_id en la mano), así que el que la escribe por id mira al padre: borrar
-- un comentario de una cotización de la papelera cambiaría una fila que
-- restaurar tiene que devolver intacta.
CREATE OR REPLACE FUNCTION public.delete_quote_comment(p_comment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_c public.quote_comments; v_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_c from public.quote_comments where id = p_comment_id;
  if not found
     or not exists (select 1 from public.quotes q
                     where q.id = v_c.quote_id and q.deleted_at is null) then
    raise exception 'Comentario no encontrado';
  end if;
  if v_c.author_id <> auth.uid() and v_role not in ('admin','owner') then
    raise exception 'Sin permiso para eliminar este comentario';
  end if;

  update public.quote_comments
     set is_deleted = true, deleted_by = auth.uid(), deleted_at = now(), body = ''
   where id = p_comment_id;
end; $function$;

-- Hoy lo protege la forma de la página (lee el vehículo primero); el día que
-- otro lo llame, no.
CREATE OR REPLACE FUNCTION public.get_vehicle_estimate(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'quote_id',       q.id,
    'kind',           q.kind,
    'total_usd',      q.computed_total_usd,
    'total_usd_blue', q.computed_total_usd_blue,
    'total_bob',      q.computed_total_bob,
    'total_unified',  q.computed_total_unified,
    'created_at',     q.created_at
  )
  from public.quotes q
  where q.vehicle_id = p_vehicle_id and q.status = 'active'
    and q.deleted_at is null
  order by q.created_at desc
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_vehicle_margin(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_result jsonb;
begin
  if not public.has_permission('logistics.margin.read') then
    raise exception 'Sin permisos';
  end if;

  select jsonb_build_object(
    'vehicle_id',        p_vehicle_id,
    'quote_id',          q.id,
    'quoted_total_usd',  q.computed_total_usd,
    'sale_id',           s.id,
    'sale_price_usd',    s.sale_price_usd,
    'real_cost_usd',     coalesce(e.total_usd, 0),
    'real_external_usd', coalesce(e.external_usd, 0),
    'real_internal_usd', coalesce(e.internal_usd, 0),
    'cost_variance_usd', case when q.computed_total_usd is null then null
                              else q.computed_total_usd - coalesce(e.total_usd, 0) end,
    'margin_usd',        case when s.sale_price_usd is null then null
                              else s.sale_price_usd - coalesce(e.total_usd, 0) end
  )
    into v_result
    from (select 1) base
    -- Última cotización activa del vehículo: mismo criterio que get_vehicle_estimate()
    -- (fuera de la papelera, docs/papelera-vehiculos.md §1.2).
    left join lateral (
      select q2.id, q2.computed_total_usd
        from public.quotes q2
       where q2.vehicle_id = p_vehicle_id and q2.status = 'active'
         and q2.deleted_at is null
       order by q2.created_at desc
       limit 1
    ) q on true
    -- Venta activa del vehículo (soft delete respetado).
    left join lateral (
      select s2.id, s2.sale_price_usd
        from public.sales s2
       where s2.vehicle_id = p_vehicle_id and s2.deleted_at is null
       order by s2.sale_date desc, s2.created_at desc
       limit 1
    ) s on true
    -- Gastos reales: amount_usd ya viene convertido con el TC snapshot de cada fila.
    left join lateral (
      select
        sum(amount_usd)                                      as total_usd,
        sum(amount_usd) filter (where kind = 'external')     as external_usd,
        sum(amount_usd) filter (where kind = 'internal')     as internal_usd
        from public.vehicle_expenses
       where vehicle_id = p_vehicle_id and deleted_at is null
    ) e on true;

  return v_result;
end;
$function$;

-- Trigger de vehicle_expenses: la alerta de sobrepresupuesto no se mide contra
-- una cotización de la papelera. El vehículo ya se miraba.
CREATE OR REPLACE FUNCTION public.notify_expense_over_budget()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_vehicle     public.vehicles;
  v_real_cost   numeric(14,2);
  v_sale_price  numeric(14,2);
  v_quoted      numeric(14,2);
  v_reference   numeric(14,2);
  v_ref_label   text;
  v_excess      numeric(14,2);
  v_profile     record;
begin
  select * into v_vehicle from public.vehicles where id = new.vehicle_id;
  if v_vehicle.id is null or v_vehicle.deleted_at is not null then
    return null;
  end if;

  -- Costo real vivo del vehículo. amount_usd ya viene convertido con el TC
  -- snapshot de cada fila (columna generada, ver 20260731090003).
  select coalesce(sum(amount_usd), 0) into v_real_cost
    from public.vehicle_expenses
   where vehicle_id = new.vehicle_id and deleted_at is null;

  -- Venta activa (mismo criterio que get_vehicle_margin()).
  select s.sale_price_usd into v_sale_price
    from public.sales s
   where s.vehicle_id = new.vehicle_id and s.deleted_at is null
   order by s.sale_date desc, s.created_at desc
   limit 1;

  -- Última cotización activa (mismo criterio que get_vehicle_estimate()).
  select q.computed_total_usd into v_quoted
    from public.quotes q
   where q.vehicle_id = new.vehicle_id and q.status = 'active'
     and q.deleted_at is null
   order by q.created_at desc
   limit 1;

  if v_sale_price is not null then
    v_reference := v_sale_price;
    v_ref_label := 'el precio de venta';
  elsif v_quoted is not null then
    v_reference := v_quoted;
    v_ref_label := 'lo cotizado al cliente';
  else
    -- Sin venta ni cotización activa no hay contra qué comparar.
    return null;
  end if;

  if v_real_cost <= v_reference then
    return null;
  end if;

  v_excess := v_real_cost - v_reference;

  -- Ventana de 24 h: una vez que el vehículo está en rojo SIGUE en rojo, y
  -- cada gasto posterior volvería a dispararla. Sin esto, un prorrateo de
  -- flete de diez vehículos o una tanda de tributos genera una avalancha por
  -- un hecho que ya se avisó. Un recordatorio por día alcanza: el hecho no
  -- cambia de un gasto al siguiente, pero sigue estando sin resolver.
  for v_profile in
    select id from public.profiles
    where role in ('admin','owner') and is_active and not is_blocked
  loop
    if not exists (
      select 1 from public.notifications
      where recipient_id = v_profile.id
        and type         = 'expense_over_budget'
        and ref_id       = v_vehicle.id
        and created_at   > now() - interval '24 hours'
    ) then
      insert into public.notifications
        (recipient_id, type, title, body, ref_table, ref_id)
      values (
        v_profile.id,
        'expense_over_budget',
        'Gasto por encima de lo previsto',
        'El costo real del vehículo "' || v_vehicle.name || '" (USD ' ||
          to_char(v_real_cost, 'FM999999990.00') || ') superó ' || v_ref_label ||
          ' (USD ' || to_char(v_reference, 'FM999999990.00') || ') por USD ' ||
          to_char(v_excess, 'FM999999990.00') || '.',
        'vehicles',
        v_vehicle.id
      );
    end if;
  end loop;

  return null;
end;
$function$;

-- Sin llamador en src/ hoy. El día que se use no cuenta cotizaciones de la
-- papelera ni pagos de un vehículo borrado.
CREATE OR REPLACE FUNCTION public.get_analytics(p_from timestamp with time zone DEFAULT (now() - '30 days'::interval), p_to timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_result jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if public.get_my_role() <> 'owner' then raise exception 'Acceso denegado'; end if;

  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'leads', (select jsonb_build_object(
        'total', count(*),
        'prospects', count(*) filter (where type='prospect'),
        'clients', count(*) filter (where type='client'),
        'new', count(*) filter (where created_at between p_from and p_to))
      from public.leads where deleted_at is null),
    'opportunities', (select jsonb_build_object(
        'total', count(*),
        'open', count(*) filter (where status='open'),
        'won',  count(*) filter (where status='won'),
        'lost', count(*) filter (where status='lost'),
        'new',  count(*) filter (where created_at between p_from and p_to))
      from public.opportunities where deleted_at is null),
    'opportunities_by_stage', (select coalesce(jsonb_agg(jsonb_build_object(
        'stage_name', x.name, 'color', x.color, 'count', x.count)
        order by x.ord), '[]'::jsonb)
      from (select ps.name,
                   min(ps.color)      as color,
                   min(ps.sort_order) as ord,
                   count(o.id)::int   as count
            from public.pipeline_stages ps
            join public.opportunities o
              on o.stage_id = ps.id and o.deleted_at is null
            group by ps.name) x),
    'vehicles', (select jsonb_build_object(
        'total', count(*),
        'with_lead', count(*) filter (where current_lead_id is not null),
        'new', count(*) filter (where created_at between p_from and p_to))
      from public.vehicles where deleted_at is null),
    'vehicles_by_state', (select coalesce(jsonb_agg(jsonb_build_object(
        'state_id', x.id, 'state_name', x.name, 'color', x.color, 'count', x.count)
        order by x.sort_order), '[]'::jsonb)
      from (select vs.id, vs.name, vs.color, vs.sort_order, count(v.id)::int as count
            from public.vehicle_states vs
            left join public.vehicles v on v.current_state_id=vs.id and v.deleted_at is null
            group by vs.id, vs.name, vs.color, vs.sort_order) x),
    'payments', (select jsonb_build_object(
        'count', count(*),
        'total_usd', coalesce(sum(amount_usd),0),
        'total_bob', coalesce(sum(amount_bob),0),
        'confirmed', count(*) filter (where is_confirmed),
        'pending', count(*) filter (where not is_confirmed))
      from public.vehicle_payments vp
      where vp.deleted_at is null and vp.payment_date between p_from::date and p_to::date
        and exists (select 1 from public.vehicles pv
                     where pv.id = vp.vehicle_id and pv.deleted_at is null)),
    'follow_ups', (select jsonb_build_object(
        'total', count(*),
        'period', count(*) filter (where created_at between p_from and p_to),
        'pending_reminders', count(*) filter (where is_reminder and not reminder_sent and reminder_at > now()))
      from public.follow_ups where deleted_at is null),
    'quotes', (select jsonb_build_object(
        'total', count(*),
        'period', count(*) filter (where created_at between p_from and p_to))
      from public.quotes where deleted_at is null),
    'advisors', (select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name,
        'leads_total', (select count(*) from public.lead_advisors la where la.advisor_id=p.id and la.revoked_at is null),
        'follow_ups_period', (select count(*) from public.follow_ups f
          where f.advisor_id=p.id and f.deleted_at is null and f.created_at between p_from and p_to),
        'payments_period', (select count(*) from public.vehicle_payments vp
          where vp.created_by=p.id and vp.deleted_at is null and vp.payment_date between p_from::date and p_to::date
            and exists (select 1 from public.vehicles pv
                         where pv.id = vp.vehicle_id and pv.deleted_at is null))))
      from public.profiles p where p.role='advisor' and p.is_active and not p.is_blocked)
  ) into v_result;
  return v_result;
end; $function$;

-- ── Buscador (INVOKER: la RLS ya los cubre) ──────────────────────────────────
-- El `deleted_at is null` explícito es el mismo criterio que
-- search_vehicles_global: la política ya lo impone, pero escrito acá el
-- planificador puede usar índices parciales y la función no depende de que la
-- política no cambie.

CREATE OR REPLACE FUNCTION public.search_catalog_vehicles(p_q text, p_limit integer DEFAULT 5, p_include_inactive boolean DEFAULT false)
 RETURNS TABLE(id uuid, description text, model text, year integer, image_url text, is_active boolean)
 LANGUAGE sql
 STABLE
AS $function$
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
    ),
    c."is_active"
  from public.catalog_vehicles c, params p
  where char_length(p.raw) >= 3
    -- Redundante con la policy "catalog_vehicles: fuera de la papelera", y a
    -- proposito (ver search_vehicles_global).
    and c."deleted_at" is null
    and (
      c."is_active"
      or (
        coalesce(p_include_inactive, false)
        and public.get_my_role() = any (array['admin'::public.user_role, 'owner'::public.user_role])
      )
    )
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
$function$;

CREATE OR REPLACE FUNCTION public.search_office_vehicles(p_q text, p_limit integer DEFAULT 5)
 RETURNS TABLE(id uuid, title text, brand text, model text, year integer, price_usd numeric, status text, image_url text)
 LANGUAGE sql
 STABLE
AS $function$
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
    -- Redundante con la policy "office_vehicles: fuera de la papelera", y a
    -- proposito (ver search_vehicles_global).
    and o."deleted_at" is null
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
$function$;

-- ── USA: las RPC que hoy aceptan un vehículo borrado (§1.2, segunda tabla) ────
-- Se le podía crear una reserva, vincular un cliente o reportar una reserva
-- ganada a un vehículo que nadie puede ver. Con la papelera eso escribiría
-- filas en un lote escondido que restaurar tiene que devolver intacto.

CREATE OR REPLACE FUNCTION public.create_reservation(p_vehicle_id uuid, p_lead_id uuid, p_deposit_usd numeric DEFAULT NULL::numeric, p_deposit_bob numeric DEFAULT NULL::numeric, p_method public.payment_method DEFAULT 'cash'::public.payment_method, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_caller uuid := auth.uid(); v_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;
  if not public.can_access_lead(p_lead_id) then raise exception 'Sin acceso a este lead'; end if;
  if not exists (select 1 from public.vehicles
                  where id = p_vehicle_id and deleted_at is null) then
    raise exception 'Vehículo no encontrado';
  end if;
  if exists (select 1 from public.vehicle_reservations
             where vehicle_id = p_vehicle_id and status = 'confirmed') then
    raise exception 'El vehículo ya tiene una reserva confirmada';
  end if;

  begin
    insert into public.vehicle_reservations
      (vehicle_id, lead_id, advisor_id, deposit_amount_usd, deposit_amount_bob,
       deposit_method, deposit_reference, deposit_paid_at, notes, created_by)
    values
      (p_vehicle_id, p_lead_id, v_caller, p_deposit_usd, p_deposit_bob,
       p_method, p_reference,
       case when p_deposit_usd is not null or p_deposit_bob is not null then now() end,
       p_notes, v_caller)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Este cliente ya tiene una reserva pendiente para este vehículo';
  end;

  return v_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.confirm_reservation(p_reservation_id uuid, p_create_payment boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_res public.vehicle_reservations; v_loser record; v_pay_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if public.get_my_role() <> 'owner' then
    raise exception 'Solo el owner puede confirmar la reserva ganadora';
  end if;

  select * into v_res from public.vehicle_reservations where id = p_reservation_id;
  if not found then raise exception 'Reserva no encontrada'; end if;
  if not exists (select 1 from public.vehicles
                  where id = v_res.vehicle_id and deleted_at is null) then
    raise exception 'El vehículo de esta reserva ya no existe o está en la papelera.';
  end if;
  if v_res.status <> 'pending' then raise exception 'La reserva no está pendiente'; end if;

  for v_loser in
    select * from public.vehicle_reservations
    where vehicle_id = v_res.vehicle_id and status = 'pending' and id <> p_reservation_id
  loop
    if v_loser.deposit_amount_usd is not null or v_loser.deposit_amount_bob is not null then
      insert into public.vehicle_payments
        (vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
         reference, is_confirmed, confirmed_by, confirmed_at, created_by, refund_status)
      values
        (v_loser.vehicle_id, v_loser.lead_id, 'Anticipo de reserva (no ganada)',
         v_loser.deposit_amount_usd, v_loser.deposit_amount_bob,
         coalesce(v_loser.deposit_method,'cash'), v_loser.deposit_reference,
         true, auth.uid(), now(), v_loser.advisor_id, 'pending')
      returning id into v_pay_id;
      update public.vehicle_reservations
         set status='lost', released_at=now(), deposit_payment_id=v_pay_id where id = v_loser.id;
    else
      update public.vehicle_reservations
         set status='lost', released_at=now() where id = v_loser.id;
    end if;
  end loop;

  update public.vehicle_reservations
     set status='confirmed', confirmed_by=auth.uid(), confirmed_at=now()
   where id = p_reservation_id;

  perform public.link_vehicle_to_lead(v_res.vehicle_id, v_res.lead_id, 'Reserva confirmada');

  if p_create_payment
     and (v_res.deposit_amount_usd is not null or v_res.deposit_amount_bob is not null) then
    insert into public.vehicle_payments
      (vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
       reference, is_confirmed, confirmed_by, confirmed_at, created_by, refund_status)
    values
      (v_res.vehicle_id, v_res.lead_id, 'Anticipo de reserva',
       v_res.deposit_amount_usd, v_res.deposit_amount_bob,
       coalesce(v_res.deposit_method,'cash'), v_res.deposit_reference,
       true, auth.uid(), now(), v_res.advisor_id, 'none')
    returning id into v_pay_id;
    update public.vehicle_reservations set deposit_payment_id = v_pay_id where id = p_reservation_id;
  end if;
end; $function$;

CREATE OR REPLACE FUNCTION public.release_reservation(p_reservation_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_res public.vehicle_reservations; v_pay_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select * into v_res from public.vehicle_reservations where id = p_reservation_id;
  if not found then raise exception 'Reserva no encontrada'; end if;
  if public.get_my_role() not in ('admin','owner') and v_res.advisor_id <> auth.uid() then
    raise exception 'Sin permiso para liberar esta reserva';
  end if;
  if not exists (select 1 from public.vehicles
                  where id = v_res.vehicle_id and deleted_at is null) then
    raise exception 'El vehículo de esta reserva ya no existe o está en la papelera.';
  end if;
  if v_res.status <> 'pending' then raise exception 'Solo se puede liberar una reserva pendiente'; end if;

  if (v_res.deposit_amount_usd is not null or v_res.deposit_amount_bob is not null)
     and v_res.deposit_payment_id is null then
    insert into public.vehicle_payments
      (vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
       reference, is_confirmed, confirmed_by, confirmed_at, created_by, refund_status)
    values
      (v_res.vehicle_id, v_res.lead_id, 'Anticipo de reserva (liberada)',
       v_res.deposit_amount_usd, v_res.deposit_amount_bob,
       coalesce(v_res.deposit_method,'cash'), v_res.deposit_reference,
       true, auth.uid(), now(), v_res.advisor_id, 'pending')
    returning id into v_pay_id;
  end if;

  update public.vehicle_reservations
     set status='released', released_at=now(),
         notes=coalesce(p_notes, notes),
         deposit_payment_id=coalesce(v_pay_id, deposit_payment_id)
   where id = p_reservation_id;
end; $function$;

-- Además, restaurar un lote (etapa 5) rehace el vínculo sólo si su lugar sigue
-- libre, y eso es cierto sólo si nadie pudo vincular un vehículo escondido
-- (§8.3).
CREATE OR REPLACE FUNCTION public.link_vehicle_to_lead(p_vehicle_id uuid, p_lead_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if public.get_my_role() not in ('admin','owner') then
    raise exception 'Solo admin/owner puede vincular un vehículo a un cliente';
  end if;
  if not exists (select 1 from public.vehicles
                  where id = p_vehicle_id and deleted_at is null) then
    raise exception 'Vehículo no encontrado';
  end if;

  update public.vehicle_leads
  set is_active = false, unlinked_at = now(), unlinked_by = auth.uid()
  where vehicle_id = p_vehicle_id and is_active = true;

  insert into public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, notes)
  values (p_vehicle_id, p_lead_id, true, auth.uid(), p_notes)
  on conflict (vehicle_id, lead_id) do update
    set is_active=true, linked_by=auth.uid(), linked_at=now(),
        unlinked_at=null, unlinked_by=null,
        notes=coalesce(p_notes, public.vehicle_leads.notes);

  update public.vehicles set current_lead_id = p_lead_id where id = p_vehicle_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('vehicle_lead_linked', auth.uid(), 'vehicles', p_vehicle_id,
          jsonb_build_object('lead_id', p_lead_id));
end; $function$;

-- Los vínculos de un vehículo que entra a la papelera los corta la RPC de la
-- etapa 5 y los anota en el lote (§2.4); por acá no se toca un vehículo
-- escondido.
CREATE OR REPLACE FUNCTION public.unlink_vehicle_from_lead(p_vehicle_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_lead_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if public.get_my_role() not in ('admin', 'owner') then
    raise exception 'Solo admin/owner puede desvincular vehículos de clientes';
  end if;
  if not exists (select 1 from public.vehicles
                  where id = p_vehicle_id and deleted_at is null) then
    raise exception 'Vehículo no encontrado';
  end if;

  select lead_id into v_lead_id from public.vehicle_leads
  where vehicle_id = p_vehicle_id and is_active = true;
  if not found then raise exception 'El vehículo no tiene lead activo'; end if;

  update public.vehicle_leads
  set is_active = false, unlinked_at = now(), unlinked_by = auth.uid(),
      notes = coalesce(p_notes, notes)
  where vehicle_id = p_vehicle_id and is_active = true;

  update public.vehicles set current_lead_id = null where id = p_vehicle_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('vehicle_lead_unlinked', auth.uid(), 'vehicles', p_vehicle_id,
          jsonb_build_object('lead_id', v_lead_id));
end;
$function$;

-- Es una RPC que llama un asesor ("gané la reserva") y ESCRIBE la reserva: se
-- rechaza con mensaje en vez de salir en silencio, para que la pantalla no
-- muestre un éxito que no ocurrió.
CREATE OR REPLACE FUNCTION public.notify_reservation_win(p_reservation_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_res public.vehicle_reservations; v_vehicle public.vehicles; v_advisor public.profiles; v_admin record;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_res from public.vehicle_reservations where id = p_reservation_id;
  if not found then raise exception 'Reserva no encontrada'; end if;
  if v_res.advisor_id <> auth.uid() and public.get_my_role() not in ('admin','owner') then
    raise exception 'Solo el asesor de la reserva puede reportar que ganó';
  end if;
  if v_res.status <> 'pending' then raise exception 'La reserva no está pendiente'; end if;

  select * into v_vehicle from public.vehicles
   where id = v_res.vehicle_id and deleted_at is null;
  if not found then
    raise exception 'El vehículo de esta reserva ya no existe o está en la papelera.';
  end if;

  update public.vehicle_reservations
     set win_reported_by = auth.uid(), win_reported_at = now()
   where id = p_reservation_id;

  select * into v_advisor from public.profiles where id = auth.uid();

  for v_admin in
    select id from public.profiles where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_admin.id, 'general', 'Reserva reportada como ganada',
      coalesce(v_advisor.full_name,'Un asesor')
        || ' reporta que ganó la reserva del vehículo "' || coalesce(v_vehicle.name,'')
        || '". Confírmala para vincular al cliente.' || coalesce(' Nota: ' || p_note, ''),
      'vehicles', v_res.vehicle_id);
  end loop;
end; $function$;

-- Notificadores internos (los llaman change_vehicle_state y
-- process_ended_auctions, que ya filtran): salen temprano, sin error, si el
-- vehículo está en la papelera — así no dependen de que sus llamadores lo
-- sigan haciendo.
CREATE OR REPLACE FUNCTION public.notify_vehicle_state_change(p_vehicle_id uuid, p_from_state_id uuid, p_to_state_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_vehicle   public.vehicles;
  v_to_name   text;
  v_from_name text;
  v_profile   record;
begin
  select * into v_vehicle from public.vehicles
   where id = p_vehicle_id and deleted_at is null;
  if not found then
    return;
  end if;
  select name into v_to_name   from public.vehicle_states where id = p_to_state_id;
  select name into v_from_name from public.vehicle_states where id = p_from_state_id;

  for v_profile in
    select id from public.profiles
    where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_profile.id,
      'vehicle_state_changed',
      'Estado de vehículo actualizado',
      'El vehículo "' || v_vehicle.name || '" pasó de "' ||
        coalesce(v_from_name, 'Sin estado') || '" a "' || v_to_name || '".',
      'vehicles',
      p_vehicle_id
    );
  end loop;

  -- Notificar al creador si es advisor
  if v_vehicle.created_by is not null then
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    select
      v_vehicle.created_by,
      'vehicle_state_changed',
      'Tu vehículo cambió de estado',
      'El vehículo "' || v_vehicle.name || '" está ahora en "' || v_to_name || '".',
      'vehicles',
      p_vehicle_id
    where not exists (
      select 1 from public.profiles
      where id = v_vehicle.created_by and role in ('admin','owner')
    );
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_auction_ended(p_vehicle_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_vehicle public.vehicles;
  v_profile record;
begin
  select * into v_vehicle from public.vehicles
   where id = p_vehicle_id and deleted_at is null;
  if not found then
    return;
  end if;

  for v_profile in
    select id from public.profiles
    where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_profile.id,
      'auction_ended',
      'Subasta terminada',
      'La subasta del vehículo "' || v_vehicle.name ||
        '" (lote ' || v_vehicle.lot || ') ha concluido. Actualiza el resultado.',
      'vehicles',
      p_vehicle_id
    );
  end loop;

  if v_vehicle.created_by is not null then
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    select
      v_vehicle.created_by,
      'auction_ended',
      'Tu subasta ha terminado',
      'La subasta del vehículo "' || v_vehicle.name ||
        '" (lote ' || v_vehicle.lot || ') terminó. Registra si fue ganada o perdida.',
      'vehicles',
      p_vehicle_id
    where not exists (
      select 1 from public.profiles
      where id = v_vehicle.created_by and role in ('admin','owner')
    );
  end if;
end;
$function$;

-- Sin llamador en src/ hoy. Un vehículo en la papelera no tiene reservas
-- visibles: devuelve el resumen vacío.
CREATE OR REPLACE FUNCTION public.vehicle_reservation_summary(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'pending',       count(*) filter (where r.status = 'pending'),
    'has_confirmed', coalesce(bool_or(r.status = 'confirmed'), false),
    'total',         count(*)
  )
  from public.vehicle_reservations r
  where r.vehicle_id = p_vehicle_id
    and exists (select 1 from public.vehicles v
                 where v.id = r.vehicle_id and v.deleted_at is null);
$function$;

-- -----------------------------------------------------------------------------
-- 5. Los triggers de §5: la papelera es mantenimiento, no contenido
-- -----------------------------------------------------------------------------
-- Se ignora por QUÉ cambió, no por QUIÉN lo cambia (ni flag de transacción, ni
-- `current_user = 'postgres'`, ni DISABLE TRIGGER — §5 explica por qué cada
-- uno es peor). Un UPDATE que toca la papelera y además otra columna sigue
-- pasando por el gate, dejando revisión y pisando `updated_at` por esa otra.
-- test/sql-parity/trash-policies.sql-parity.test.ts exige que el cuerpo de las
-- cuatro nombre las tres columnas: un CREATE OR REPLACE futuro que reescriba
-- la lista sin ellas es rojo (la trampa que 20260917110000 documentó con
-- web_article_categories). La sonda (trash-probe.ts) además lo ejercita: marca
-- una final sin `auth.uid()`, como lo hará la etapa 6.

CREATE OR REPLACE FUNCTION public.enforce_final_quote_edit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Ruido: contadores y campos legacy de moderación que escriben triggers de
  -- otras tablas, más el `updated_at` que pisa `trg_quotes_upd`. Y las tres
  -- columnas de la papelera (docs/papelera-vehiculos.md §5): mandar a la
  -- papelera o restaurar una final no es editarla. La autorización de la
  -- papelera vive entera en su RPC; sin esto, la migración de adopción del
  -- legado (sin auth.uid()) abortaría en la primera final.
  v_ignored text[] := ARRAY[
    'favorites_count', 'reports_count', 'view_count', 'last_viewed_at',
    'updated_at', 'reported_by', 'reported_at', 'report_reason',
    'deleted_at', 'deleted_by', 'trash_batch_id'
  ];
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  k text;
BEGIN
  FOREACH k IN ARRAY v_ignored LOOP
    v_old := v_old - k;
    v_new := v_new - k;
  END LOOP;

  -- Diff vacío = sólo cambiaron contadores/moderación. Pasa sin mirar el rol.
  IF v_old = v_new THEN
    RETURN NEW;
  END IF;

  IF OLD.kind = 'final'
     AND COALESCE(public.get_my_role()::text, '') NOT IN ('admin', 'owner') THEN
    RAISE EXCEPTION
      'Una cotización final sólo puede editarla un administrador'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_quote_revision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Las tres columnas de la papelera (docs/papelera-vehiculos.md §5): mandar
  -- a la papelera y restaurar no son "ediciones" — sin esto la tab «Cambios»
  -- mostraría dos que nadie hizo.
  v_ignored text[] := ARRAY[
    'updated_at', 'view_count', 'last_viewed_at',
    'favorites_count', 'reports_count',
    'deleted_at', 'deleted_by', 'trash_batch_id'
  ];
  v_old  jsonb := to_jsonb(OLD);
  v_new  jsonb := to_jsonb(NEW);
  v_diff jsonb := '{}'::jsonb;
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(v_new) LOOP
    IF NOT (k = ANY (v_ignored))
       AND (v_old -> k) IS DISTINCT FROM (v_new -> k) THEN
      v_diff := v_diff || jsonb_build_object(
        k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k)
      );
    END IF;
  END LOOP;

  IF v_diff <> '{}'::jsonb THEN
    INSERT INTO public.quote_revisions (quote_id, changed_by, changes)
    VALUES (NEW.id, auth.uid(), v_diff);
  END IF;

  RETURN NULL;  -- AFTER trigger: el valor de retorno se ignora.
END;
$function$;

-- `set_updated_at()` es genérica y la comparten todas las tablas: `quotes`
-- pasa a una propia en vez de enseñarle la papelera a todas. Mandar a la
-- papelera y restaurar no pisan `updated_at` (una cotización de junio no
-- vuelve "editada hoy"). Todo otro UPDATE —incluido el que no cambia nada—
-- sigue pisándolo, exactamente como hoy. En las tablas de vehículo
-- `set_updated_at` SÍ pisa al restaurar, a propósito (§5, último párrafo).
CREATE OR REPLACE FUNCTION public.quotes_set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if (new.deleted_at is distinct from old.deleted_at
      or new.deleted_by is distinct from old.deleted_by
      or new.trash_batch_id is distinct from old.trash_batch_id)
     and (to_jsonb(new) - array['deleted_at', 'deleted_by', 'trash_batch_id', 'updated_at']::text[])
       = (to_jsonb(old) - array['deleted_at', 'deleted_by', 'trash_batch_id', 'updated_at']::text[]) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$function$;

COMMENT ON FUNCTION public.quotes_set_updated_at() IS 'set_updated_at() de quotes, que no pisa updated_at cuando el UPDATE sólo tocó las columnas de la papelera (deleted_at, deleted_by, trash_batch_id). docs/papelera-vehiculos.md §5.';

-- Mismo reparto de EXECUTE que set_updated_at: el trigger no lo necesita al
-- dispararse, pero sin el REVOKE `anon` lo recibiría por pg_default_acl
-- (docs/ESTADO.md).
REVOKE ALL ON FUNCTION public.quotes_set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quotes_set_updated_at() FROM "anon";
GRANT ALL ON FUNCTION public.quotes_set_updated_at() TO "authenticated";
GRANT ALL ON FUNCTION public.quotes_set_updated_at() TO "service_role";

DROP TRIGGER "trg_quotes_upd" ON "public"."quotes";
CREATE TRIGGER "trg_quotes_upd" BEFORE UPDATE ON "public"."quotes"
  FOR EACH ROW EXECUTE FUNCTION "public"."quotes_set_updated_at"();

-- `delete_vehicle` hoy deja dos filas por borrado (`vehicle_updated` por este
-- trigger + `vehicle_deleted` propia), y la adopción del legado (etapa 6)
-- atribuiría el cambio a la última persona que editó el vehículo, meses
-- atrás. Un UPDATE que sólo tocó la papelera (y los `updated_*` que la
-- acompañan) no escribe: la RPC de papelera escribe su propia fila.
CREATE OR REPLACE FUNCTION public.log_vehicle_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values ('vehicle_created', new.created_by, 'vehicles', new.id, to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    if (new.deleted_at is distinct from old.deleted_at
        or new.deleted_by is distinct from old.deleted_by
        or new.trash_batch_id is distinct from old.trash_batch_id)
       and (to_jsonb(new) - array['updated_at', 'updated_by', 'deleted_at', 'deleted_by', 'trash_batch_id']::text[])
         = (to_jsonb(old) - array['updated_at', 'updated_by', 'deleted_at', 'deleted_by', 'trash_batch_id']::text[]) then
      return new;
    end if;
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values ('vehicle_updated', new.updated_by, 'vehicles', new.id, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 6. El invariante "sin vehículos invisibles" (§11), exigido y no sólo contado
-- -----------------------------------------------------------------------------
-- Ningún escritor de la papelera existe todavía: si en la base donde corre
-- esta migración hay una fila marcada en China, Oficina o cotizaciones, algo
-- la escribió por fuera del diseño, y esconderla ahora (que es lo que hacen
-- los filtros de arriba) sería perderla de vista sin lote que la restaure.
-- `vehicles` no entra: su `deleted_at` es el mecanismo de USA de antes.

DO $$
DECLARE
  v_catalog bigint;
  v_office  bigint;
  v_quotes  bigint;
BEGIN
  SELECT count(*) INTO v_catalog FROM public.catalog_vehicles
   WHERE deleted_at IS NOT NULL OR trash_batch_id IS NOT NULL;
  SELECT count(*) INTO v_office FROM public.office_vehicles
   WHERE deleted_at IS NOT NULL OR trash_batch_id IS NOT NULL;
  SELECT count(*) INTO v_quotes FROM public.quotes
   WHERE deleted_at IS NOT NULL OR trash_batch_id IS NOT NULL;

  IF v_catalog + v_office + v_quotes <> 0 THEN
    RAISE EXCEPTION
      'Papelera 3a: hay filas marcadas sin que exista escritor (catalog_vehicles %, office_vehicles %, quotes %). Los filtros de esta migración las esconderían sin lote que las restaure: revisar antes de aplicar.',
      v_catalog, v_office, v_quotes;
  END IF;
END
$$;
