-- =============================================================================
-- 20260917130000 — El rango de precio público, expuesto a `web`
-- -----------------------------------------------------------------------------
-- Fase 2 de docs/precio-publico.md (§5.3, §6, §7, §8, §9) — las columnas y el
-- motor de cálculo ya existen (20260917120000): esta migración sólo conecta
-- las tres vistas hoja de `web` (y su unión) a lo que ya está materializado,
-- detrás de un interruptor que la hace un no-op para el sitio hoy.
--
-- 1. `web_settings.show_price_ranges boolean NOT NULL DEFAULT false`. Quinto
--    switch de la Card «Vitrina» en /configuracion/sitio-web. Mientras esté en
--    false: `precio_usd` conserva su significado de hoy (la columna de
--    override que escribe un humano) y `precio_bob` sigue exactamente como
--    hoy (NULL fijo en USA/China; `price_bob` gateado por `show_prices_bob`
--    en Oficina) — `precio_hasta_usd`/`precio_bob_hasta` devuelven NULL. La
--    fila `id = 1` ya existe (`web_settings_singleton`), así que un
--    `ALTER TABLE ... ADD COLUMN ... DEFAULT false` no necesita backfill.
--
-- 2. Las tres vistas hoja (`vehiculos_usa`, `vehiculos_china`,
--    `vehiculos_oficina`) se reescriben con `CREATE OR REPLACE VIEW`: se
--    agregan `precio_hasta_usd`/`precio_bob_hasta` al FINAL de la lista de
--    columnas (CREATE OR REPLACE VIEW no permite reordenar ni insertar en el
--    medio) y se cambia la expresión de `precio_usd`/`precio_bob` —mismo
--    nombre, mismo tipo `numeric(14,2)`— sin tocar ninguna otra columna. La
--    unión `web.vehiculos` se reescribe igual, propagando las dos columnas
--    nuevas al final.
--
-- EL SELLO (§5.3): la vista COMPARA, nunca calcula la fórmula. Una CTE
-- `"_pp"` (una sola fila, cross-join) trae de una vez los dos tipos de cambio
-- vigentes (`app_settings.quote_blue_dollar`/`quote_official_dollar` — los
-- únicos dos nombres de columna de fórmula que esta migración deja aparecer
-- en el cuerpo de una vista, a propósito: son los que el sello necesita
-- nombrar para comparar, y son los "dos tipos de cambio que cualquiera
-- conoce" de §5.3, no un coeficiente de la fórmula) y la versión PUBLICADA
-- de cada origen (usa/china). `precio_usd` sale de `public_price_from_usd`
-- sólo si la versión con la que se calculó coincide con la publicada (o es
-- NULL: base a mano u Oficina) Y los dos tipos de cambio guardados en la fila
-- coinciden con los vigentes — igual criterio, exacto, para `precio_hasta_usd`
-- con `public_price_to_usd`. Si no coincide: NULL — "sin precio", nunca un
-- precio viejo. Ni un coeficiente de la fórmula, ni la holgura
-- (`price_range_slack_%`), ni el redondeo aparecen en ninguna parte del
-- cuerpo: eso sigue viviendo, únicamente, en
-- `cotizaciones/lib/public-price-range.ts` y `public-price-actions.ts`.
--
-- BOLIVIANOS (§8): no hay columnas `public_price_from_bob`/`to_bob`
-- materializadas (20260917120000 sólo materializó dólares) — `precio_bob`/
-- `precio_bob_hasta` se derivan en la vista multiplicando el par en dólares
-- YA SELLADO por `public_price_blue`, la tasa CON LA QUE ESE PAR SE CALCULÓ
-- (columna propia de la fila, no un valor libre). Esto NO es "aritmética de
-- precio que publica la fórmula" en el sentido que prohíbe §9: no es la
-- aritmética que PRODUJO el precio (eso ya corrió en TypeScript y quedó
-- materializado en `public_price_from_usd`/`to_usd`), es una conversión de
-- unidad sobre un precio ya producido, con una tasa que el propio sello ya
-- obliga a nombrar en el cuerpo de la vista. Es exactamente la identidad que
-- describe §8: "bolivianos publicados = dólares publicados × quote_blue_dollar
-- es exacto". Documentado acá porque es la única lectura no textualmente
-- explícita del documento — si se decide que ni siquiera esto puede vivir en
-- la vista, la alternativa es materializar `public_price_from_bob`/`to_bob`
-- en `public-price-actions.ts` y volver esta vista a un comparador puro.
--
-- `compra_inmediata_usd` (§7, §9): pasa a NULL FIJO en `vehiculos_usa`, sin
-- ninguna referencia a `vehicles.buy_now_price` en el cuerpo de la vista —ni
-- siquiera detrás de un CASE que la esconda cuando el switch está apagado—.
-- Verificado contra la base local: `information_schema.view_column_usage`
-- marca una columna como "usada" por su sola presencia textual en la vista,
-- así que un `CASE WHEN show_price_ranges THEN NULL ELSE buy_now_price END`
-- seguiría marcando `vehicles.buy_now_price` como leída y el Red 1 de §9.2
-- (que vigila exactamente esa columna) fallaría siempre, gatee o no el
-- switch. Por eso esta columna NO se gatea por `show_price_ranges`: se va
-- ahora, sin condición — es la única excepción al "no-op mientras el switch
-- esté en false" que promete §7, y es deliberada (el Red 1 no puede ser un
-- net condicional: si dependiera del switch, prender el switch alguna vez lo
-- desarmaría para siempre). Documentado también en el resumen del commit.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. El interruptor
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."web_settings"
  ADD COLUMN "show_price_ranges" boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN "public"."web_settings"."show_price_ranges" IS 'docs/precio-publico.md §7. Mientras esté en false, la migración 20260917130000 es un no-op para el sitio: precio_usd conserva su significado de hoy (override manual / price_usd) y precio_bob sigue exactamente como hoy; precio_hasta_usd y precio_bob_hasta devuelven NULL. Quinto switch de la Card «Vitrina» en /configuracion/sitio-web. Lo prende el dueño cuando ../elimportador-web ya desplegó su lado (docs/precio-publico.md §7, "Lista explícita de cambios").';

-- -----------------------------------------------------------------------------
-- 2. web.vehiculos_usa
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW "web"."vehiculos_usa" AS
WITH "_pp" AS (
    SELECT
        "a"."quote_blue_dollar",
        "a"."quote_official_dollar",
        "ws"."show_usa",
        "ws"."show_prices_bob",
        "ws"."show_price_ranges",
        ( SELECT "qfv"."id"
            FROM "public"."quote_formula_versions" "qfv"
           WHERE "qfv"."import_source" = 'usa'::"text" AND "qfv"."status" = 'published'::"text"
        ) AS "version_id"
    FROM "public"."app_settings" "a", "public"."web_settings" "ws"
   WHERE "a"."id" = 1 AND "ws"."id" = 1
)
 SELECT 'usa'::"text" AS "origen",
    "v"."id",
    "v"."public_slug" AS "slug",
    "v"."name" AS "titulo",
    "v"."year" AS "anio",
    "v"."color",
    "v"."mileage" AS "km",
    ("v"."transmission")::"text" AS "transmision",
    "v"."fuel_type" AS "combustible",
    "v"."body_style" AS "carroceria",
    "v"."drivetrain" AS "traccion",
    "v"."engine_type" AS "motor",
    "v"."cylinders" AS "cilindros",
    "v"."vehicle_type" AS "tipo",
        (CASE
            WHEN NOT "_pp"."show_price_ranges" THEN "v"."public_price_usd"
            WHEN ("v"."public_price_version_id" IS NULL OR "v"."public_price_version_id" = "_pp"."version_id")
             AND "v"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "v"."public_price_official" = "_pp"."quote_official_dollar"
            THEN "v"."public_price_from_usd"
        END)::numeric(14,2) AS "precio_usd",
        (CASE
            WHEN NOT "_pp"."show_price_ranges" THEN NULL::numeric(14,2)
            WHEN "_pp"."show_prices_bob"
             AND ("v"."public_price_version_id" IS NULL OR "v"."public_price_version_id" = "_pp"."version_id")
             AND "v"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "v"."public_price_official" = "_pp"."quote_official_dollar"
            THEN round("v"."public_price_from_usd" * "v"."public_price_blue", 2)
        END)::numeric(14,2) AS "precio_bob",
    "v"."public_price_note" AS "precio_nota",
    NULL::numeric(14,2) AS "compra_inmediata_usd",
    "v"."estimated_retail_value" AS "valor_mercado_usa_usd",
    "v"."public_highlight" AS "destacado",
    "v"."lot" AS "lote",
    "v"."location" AS "ubicacion",
    "v"."auction_date" AS "fecha_subasta",
    "v"."auction_end_utc" AS "fin_subasta_utc",
    ("v"."sale_status")::"text" AS "estado_subasta",
    "v"."sale_flags" AS "banderas_subasta",
    "v"."primary_damage" AS "dano_principal",
    "v"."secondary_damage" AS "dano_secundario",
    "v"."title_code" AS "codigo_titulo",
    "v"."run_and_drive" AS "enciende_y_anda",
    "v"."has_key" AS "tiene_llave",
    "v"."auction_note" AS "nota_subasta",
        CASE
            WHEN (("v"."vin" IS NULL) OR ("length"("v"."vin") < 8)) THEN NULL::"text"
            ELSE (("left"("v"."vin", 3) || '·····'::"text") || "right"("v"."vin", 4))
        END AS "vin_parcial",
    "v"."image_url" AS "imagen",
    "array_remove"(ARRAY["v"."image_url", "v"."image_url_2", "v"."image_url_3", "v"."image_url_4", "v"."image_url_5"], NULL::"text") AS "imagenes",
    NULL::"text" AS "categoria",
    NULL::"text" AS "descripcion",
    NULL::"text" AS "condicion",
    NULL::boolean AS "negociable",
    NULL::boolean AS "acepta_permuta",
    "v"."created_at" AS "publicado_en",
    "v"."updated_at" AS "actualizado_en",
    "v"."brand" AS "marca",
    "v"."model" AS "modelo",
        (CASE
            WHEN "_pp"."show_price_ranges"
             AND ("v"."public_price_version_id" IS NULL OR "v"."public_price_version_id" = "_pp"."version_id")
             AND "v"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "v"."public_price_official" = "_pp"."quote_official_dollar"
            THEN "v"."public_price_to_usd"
        END)::numeric(14,2) AS "precio_hasta_usd",
        (CASE
            WHEN "_pp"."show_price_ranges" AND "_pp"."show_prices_bob"
             AND ("v"."public_price_version_id" IS NULL OR "v"."public_price_version_id" = "_pp"."version_id")
             AND "v"."public_price_blue" = "_pp"."quote_blue_dollar"
             AND "v"."public_price_official" = "_pp"."quote_official_dollar"
            THEN round("v"."public_price_to_usd" * "v"."public_price_blue", 2)
        END)::numeric(14,2) AS "precio_bob_hasta"
   FROM (("public"."vehicles" "v"
     JOIN "public"."vehicle_states" "s" ON (("s"."id" = "v"."current_state_id")))
     CROSS JOIN "_pp")
  WHERE ("v"."is_public" AND ("v"."deleted_at" IS NULL) AND "s"."is_public_listing" AND "s"."is_active" AND "_pp"."show_usa");

COMMENT ON VIEW "web"."vehiculos_usa" IS 'Vehículos de subasta en EE.UU. visibles en la web. Tres condiciones a la vez: el vehículo marcado is_public, su estado actual marcado is_public_listing, y el interruptor global web_settings.show_usa. El VIN sale enmascarado. precio_usd/precio_bob/precio_hasta_usd/precio_bob_hasta: docs/precio-publico.md §5.3-§8 (el sello compara, no calcula). compra_inmediata_usd es NULL fijo sin excepción — no referencia vehicles.buy_now_price en ninguna parte de esta vista (§9, Red 1 de sql-parity).';

-- -----------------------------------------------------------------------------
-- 3. web.vehiculos_china
-- -----------------------------------------------------------------------------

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
  WHERE ("c"."is_public" AND "c"."is_active" AND "cc"."is_active" AND "_pp"."show_china");

COMMENT ON VIEW "web"."vehiculos_china" IS 'Catálogo China publicado. Ficha técnica con labels en español, heredada de 20260901070000 (ver esa migración antes de tocar las expresiones). Desde 20260902010000 expone además marca y modelo, al final, para el filtro por marca del catálogo público. NO expone fob_usd ni purchase_price_china: son costo de compra. precio_usd/precio_bob/precio_hasta_usd/precio_bob_hasta: docs/precio-publico.md §5.3-§8 (el sello compara, no calcula).';

-- -----------------------------------------------------------------------------
-- 4. web.vehiculos_oficina
-- -----------------------------------------------------------------------------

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
  WHERE ("o"."is_public" AND "o"."is_active" AND ("o"."status" = 'available'::"text") AND "_pp"."show_office");

COMMENT ON VIEW "web"."vehiculos_oficina" IS 'Vehículos en oficina listos para compra directa. Solo status = available: reservado o vendido sale de la web solo, sin que nadie despublique nada. min_price_usd (el piso de negociación) y sold_price_usd jamás salen. precio_usd/precio_bob/precio_hasta_usd/precio_bob_hasta: docs/precio-publico.md §5.3-§8 (el sello compara, no calcula; Oficina nunca tiene versión de fórmula, así que su sello sólo compara los dos tipos de cambio).';

-- -----------------------------------------------------------------------------
-- 5. web.vehiculos (la unión) — mismas dos columnas, al final, en las tres
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW "web"."vehiculos" AS
 SELECT "vehiculos_usa"."origen",
    "vehiculos_usa"."id",
    "vehiculos_usa"."slug",
    "vehiculos_usa"."titulo",
    "vehiculos_usa"."anio",
    "vehiculos_usa"."color",
    "vehiculos_usa"."km",
    "vehiculos_usa"."transmision",
    "vehiculos_usa"."combustible",
    "vehiculos_usa"."carroceria",
    "vehiculos_usa"."traccion",
    "vehiculos_usa"."motor",
    "vehiculos_usa"."cilindros",
    "vehiculos_usa"."tipo",
    "vehiculos_usa"."precio_usd",
    "vehiculos_usa"."precio_bob",
    "vehiculos_usa"."precio_nota",
    "vehiculos_usa"."compra_inmediata_usd",
    "vehiculos_usa"."valor_mercado_usa_usd",
    "vehiculos_usa"."destacado",
    "vehiculos_usa"."lote",
    "vehiculos_usa"."ubicacion",
    "vehiculos_usa"."fecha_subasta",
    "vehiculos_usa"."fin_subasta_utc",
    "vehiculos_usa"."estado_subasta",
    "vehiculos_usa"."banderas_subasta",
    "vehiculos_usa"."dano_principal",
    "vehiculos_usa"."dano_secundario",
    "vehiculos_usa"."codigo_titulo",
    "vehiculos_usa"."enciende_y_anda",
    "vehiculos_usa"."tiene_llave",
    "vehiculos_usa"."nota_subasta",
    "vehiculos_usa"."vin_parcial",
    "vehiculos_usa"."imagen",
    "vehiculos_usa"."imagenes",
    "vehiculos_usa"."categoria",
    "vehiculos_usa"."descripcion",
    "vehiculos_usa"."condicion",
    "vehiculos_usa"."negociable",
    "vehiculos_usa"."acepta_permuta",
    "vehiculos_usa"."publicado_en",
    "vehiculos_usa"."actualizado_en",
    "vehiculos_usa"."marca",
    "vehiculos_usa"."modelo",
    "vehiculos_usa"."precio_hasta_usd",
    "vehiculos_usa"."precio_bob_hasta"
   FROM "web"."vehiculos_usa"
UNION ALL
 SELECT "vehiculos_china"."origen",
    "vehiculos_china"."id",
    "vehiculos_china"."slug",
    "vehiculos_china"."titulo",
    "vehiculos_china"."anio",
    "vehiculos_china"."color",
    "vehiculos_china"."km",
    "vehiculos_china"."transmision",
    "vehiculos_china"."combustible",
    "vehiculos_china"."carroceria",
    "vehiculos_china"."traccion",
    "vehiculos_china"."motor",
    "vehiculos_china"."cilindros",
    "vehiculos_china"."tipo",
    "vehiculos_china"."precio_usd",
    "vehiculos_china"."precio_bob",
    "vehiculos_china"."precio_nota",
    "vehiculos_china"."compra_inmediata_usd",
    "vehiculos_china"."valor_mercado_usa_usd",
    "vehiculos_china"."destacado",
    "vehiculos_china"."lote",
    "vehiculos_china"."ubicacion",
    "vehiculos_china"."fecha_subasta",
    "vehiculos_china"."fin_subasta_utc",
    "vehiculos_china"."estado_subasta",
    "vehiculos_china"."banderas_subasta",
    "vehiculos_china"."dano_principal",
    "vehiculos_china"."dano_secundario",
    "vehiculos_china"."codigo_titulo",
    "vehiculos_china"."enciende_y_anda",
    "vehiculos_china"."tiene_llave",
    "vehiculos_china"."nota_subasta",
    "vehiculos_china"."vin_parcial",
    "vehiculos_china"."imagen",
    "vehiculos_china"."imagenes",
    "vehiculos_china"."categoria",
    "vehiculos_china"."descripcion",
    "vehiculos_china"."condicion",
    "vehiculos_china"."negociable",
    "vehiculos_china"."acepta_permuta",
    "vehiculos_china"."publicado_en",
    "vehiculos_china"."actualizado_en",
    "vehiculos_china"."marca",
    "vehiculos_china"."modelo",
    "vehiculos_china"."precio_hasta_usd",
    "vehiculos_china"."precio_bob_hasta"
   FROM "web"."vehiculos_china"
UNION ALL
 SELECT "vehiculos_oficina"."origen",
    "vehiculos_oficina"."id",
    "vehiculos_oficina"."slug",
    "vehiculos_oficina"."titulo",
    "vehiculos_oficina"."anio",
    "vehiculos_oficina"."color",
    "vehiculos_oficina"."km",
    "vehiculos_oficina"."transmision",
    "vehiculos_oficina"."combustible",
    "vehiculos_oficina"."carroceria",
    "vehiculos_oficina"."traccion",
    "vehiculos_oficina"."motor",
    "vehiculos_oficina"."cilindros",
    "vehiculos_oficina"."tipo",
    "vehiculos_oficina"."precio_usd",
    "vehiculos_oficina"."precio_bob",
    "vehiculos_oficina"."precio_nota",
    "vehiculos_oficina"."compra_inmediata_usd",
    "vehiculos_oficina"."valor_mercado_usa_usd",
    "vehiculos_oficina"."destacado",
    "vehiculos_oficina"."lote",
    "vehiculos_oficina"."ubicacion",
    "vehiculos_oficina"."fecha_subasta",
    "vehiculos_oficina"."fin_subasta_utc",
    "vehiculos_oficina"."estado_subasta",
    "vehiculos_oficina"."banderas_subasta",
    "vehiculos_oficina"."dano_principal",
    "vehiculos_oficina"."dano_secundario",
    "vehiculos_oficina"."codigo_titulo",
    "vehiculos_oficina"."enciende_y_anda",
    "vehiculos_oficina"."tiene_llave",
    "vehiculos_oficina"."nota_subasta",
    "vehiculos_oficina"."vin_parcial",
    "vehiculos_oficina"."imagen",
    "vehiculos_oficina"."imagenes",
    "vehiculos_oficina"."categoria",
    "vehiculos_oficina"."descripcion",
    "vehiculos_oficina"."condicion",
    "vehiculos_oficina"."negociable",
    "vehiculos_oficina"."acepta_permuta",
    "vehiculos_oficina"."publicado_en",
    "vehiculos_oficina"."actualizado_en",
    "vehiculos_oficina"."marca",
    "vehiculos_oficina"."modelo",
    "vehiculos_oficina"."precio_hasta_usd",
    "vehiculos_oficina"."precio_bob_hasta"
   FROM "web"."vehiculos_oficina";

COMMENT ON VIEW "web"."vehiculos" IS 'Unión de los tres orígenes para el catálogo público (select(*) del sitio). Mismas 46 columnas en los tres SELECT — 44 + precio_hasta_usd + precio_bob_hasta desde 20260917130000, siempre al final: CREATE OR REPLACE VIEW no permite reordenar. test/sql-parity/web-price-leak.sql-parity.test.ts fija que su view_column_usage sea exactamente la unión de las tres vistas hoja.';
