-- ════════════════════════════════════════════════════════════════════════════
-- Vistas públicas: marca, modelo y la ficha técnica de China
--
-- ⚠️  SE APLICA SOBRE LA BASE DE PRODUCCIÓN DEL CRM. Revisar antes.
--     Origen: ../elimportador-web/supabase/migrations/publico/ (el CRM es
--     el dueño del esquema). Ver docs/DECISIONES.md (2026-09-01).
--     Depende de 20260902000000_web_marca_modelo.sql
--
-- Dos huecos que cierra:
--
-- 1. Ninguna de las tres vistas exponía marca ni modelo, así que el catálogo no
--    podía filtrar por lo primero que la gente filtra.
--
-- 2. `web.vehiculos_china` devolvía NULL en transmisión, carrocería, tracción,
--    km y motor. Ese hueco YA LO CERRÓ `20260901070000_web_vehiculos_china_specs`
--    en el CRM, y mejor de lo que lo cerraba la versión original de esta
--    migración: los tres campos salen con el label en español
--    (`transmission_type_label` / `catalog_body_style_label` /
--    `catalog_drivetrain_label`), no con la clave cruda del enum; `motor` sale
--    en litros («2.8L»), no en cc; `km` solo si `condition = 'used'`; `tipo`
--    repite el label de carrocería en vez de quedar NULL; y `titulo` arma
--    marca + modelo sin duplicar la marca.
--
--    ⚠️ FUSIÓN — este archivo se escribió en el repositorio de la web sin
--    conocer la 20260901070000. Aplicado verbatim habría REGRESADO la vista:
--    «Otra» → `other`, «Camioneta» → `camioneta`, «2.8L» → «2800 cc» y `tipo`
--    a NULL. Al traerlo al CRM se conservaron las expresiones de la 070000 y
--    esta migración solo agrega `marca`/`modelo` al final, que es lo único
--    que de verdad faltaba. El orden de columnas es idéntico en las dos
--    versiones, así que el CREATE OR REPLACE sigue siendo válido.
--
-- Las columnas nuevas van AL FINAL de cada vista: `CREATE OR REPLACE VIEW` solo
-- deja agregar al final, nunca en el medio. Y `web.vehiculos` se recrea porque
-- un UNION ALL no se puede reemplazar cuando cambia el número de columnas.
--
-- Ninguna columna nueva es un dato de costo, de margen ni de una persona.
-- Ver docs/SUPERFICIE-PUBLICA.md para la justificación columna por columna.
-- ════════════════════════════════════════════════════════════════════════════

SET search_path = '';

-- La vitrina unificada se cae primero: depende de las tres de abajo.
DROP VIEW IF EXISTS "web"."vehiculos";

-- ── 1. Subasta EE. UU. ──────────────────────────────────────────────────────
CREATE OR REPLACE VIEW "web"."vehiculos_usa" AS
 SELECT
    'usa'::"text"                                  AS "origen",
    "v"."id",
    "v"."public_slug"                              AS "slug",
    "v"."name"                                     AS "titulo",
    "v"."year"                                     AS "anio",
    "v"."color",
    "v"."mileage"                                  AS "km",
    "v"."transmission"::"text"                     AS "transmision",
    "v"."fuel_type"                                AS "combustible",
    "v"."body_style"                               AS "carroceria",
    "v"."drivetrain"                               AS "traccion",
    "v"."engine_type"                              AS "motor",
    "v"."cylinders"                                AS "cilindros",
    "v"."vehicle_type"                             AS "tipo",
    "v"."public_price_usd"                         AS "precio_usd",
    NULL::numeric(14,2)                            AS "precio_bob",
    "v"."public_price_note"                        AS "precio_nota",
    "v"."buy_now_price"                            AS "compra_inmediata_usd",
    "v"."estimated_retail_value"                   AS "valor_mercado_usa_usd",
    "v"."public_highlight"                         AS "destacado",
    "v"."lot"                                      AS "lote",
    "v"."location"                                 AS "ubicacion",
    "v"."auction_date"                             AS "fecha_subasta",
    "v"."auction_end_utc"                          AS "fin_subasta_utc",
    "v"."sale_status"::"text"                      AS "estado_subasta",
    "v"."sale_flags"                               AS "banderas_subasta",
    "v"."primary_damage"                           AS "dano_principal",
    "v"."secondary_damage"                         AS "dano_secundario",
    "v"."title_code"                               AS "codigo_titulo",
    "v"."run_and_drive"                            AS "enciende_y_anda",
    "v"."has_key"                                  AS "tiene_llave",
    "v"."auction_note"                             AS "nota_subasta",
    CASE WHEN "v"."vin" IS NULL OR "length"("v"."vin") < 8 THEN NULL
         ELSE "left"("v"."vin", 3) || '·····' || "right"("v"."vin", 4)
    END                                            AS "vin_parcial",
    "v"."image_url"                                AS "imagen",
    ARRAY_REMOVE(ARRAY["v"."image_url", "v"."image_url_2", "v"."image_url_3", "v"."image_url_4", "v"."image_url_5"], NULL) AS "imagenes",
    NULL::"text"                                   AS "categoria",
    NULL::"text"                                   AS "descripcion",
    NULL::"text"                                   AS "condicion",
    NULL::boolean                                  AS "negociable",
    NULL::boolean                                  AS "acepta_permuta",
    "v"."created_at"                               AS "publicado_en",
    "v"."updated_at"                               AS "actualizado_en",
    -- ── nuevas, al final ──
    "v"."brand"                                    AS "marca",
    "v"."model"                                    AS "modelo"
   FROM ("public"."vehicles" "v"
     JOIN "public"."vehicle_states" "s" ON (("s"."id" = "v"."current_state_id")))
  WHERE ("v"."is_public"
     AND ("v"."deleted_at" IS NULL)
     AND "s"."is_public_listing"
     AND "s"."is_active"
     AND (SELECT "ws"."show_usa" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1));

-- ── 2. China ────────────────────────────────────────────────────────────────
-- Cuerpo heredado tal cual de 20260901070000_web_vehiculos_china_specs.sql
-- (labels en español, motor en litros, km solo si es usado, tipo = carrocería).
-- Lo único nuevo acá son `marca` y `modelo`, al final. Si tocás las
-- expresiones de arriba, la copia viva es la de aquella migración.
CREATE OR REPLACE VIEW "web"."vehiculos_china" AS
 SELECT
    'china'::"text"                                AS "origen",
    "c"."id",
    "c"."public_slug"                              AS "slug",
    COALESCE(
      CASE
        WHEN "c"."brand" IS NOT NULL AND "c"."model" IS NOT NULL
             AND "c"."model" ILIKE ('%' || "c"."brand" || '%')
          THEN "c"."model"
        WHEN "c"."brand" IS NOT NULL AND "c"."model" IS NOT NULL
          THEN "c"."brand" || ' ' || "c"."model"
        ELSE COALESCE("c"."model", "c"."brand")
      END,
      "c"."description"
    )                                               AS "titulo",
    "c"."year"                                     AS "anio",
    NULL::"text"                                   AS "color",
    CASE WHEN "c"."condition" = 'used' THEN "c"."mileage_km" ELSE NULL::integer END AS "km",
    "public"."transmission_type_label"("c"."transmission")   AS "transmision",
    "c"."fuel_type"::"text"                        AS "combustible",
    "public"."catalog_body_style_label"("c"."body_style")    AS "carroceria",
    "public"."catalog_drivetrain_label"("c"."drivetrain")    AS "traccion",
    CASE WHEN "c"."displacement_cc" IS NOT NULL
         THEN "round"(("c"."displacement_cc")::numeric / 1000, 1)::"text" || 'L'
         ELSE NULL::"text"
    END                                             AS "motor",
    NULL::"text"                                   AS "cilindros",
    "public"."catalog_body_style_label"("c"."body_style")    AS "tipo",
    "c"."public_price_usd"                         AS "precio_usd",
    NULL::numeric(14,2)                            AS "precio_bob",
    "c"."public_price_note"                        AS "precio_nota",
    NULL::numeric(14,2)                            AS "compra_inmediata_usd",
    NULL::numeric(14,2)                            AS "valor_mercado_usa_usd",
    "c"."public_highlight"                         AS "destacado",
    NULL::"text"                                   AS "lote",
    NULL::"text"                                   AS "ubicacion",
    NULL::"date"                                   AS "fecha_subasta",
    NULL::timestamp with time zone                 AS "fin_subasta_utc",
    NULL::"text"                                   AS "estado_subasta",
    NULL::"text"[]                                 AS "banderas_subasta",
    NULL::"text"                                   AS "dano_principal",
    NULL::"text"                                   AS "dano_secundario",
    NULL::"text"                                   AS "codigo_titulo",
    NULL::boolean                                  AS "enciende_y_anda",
    NULL::boolean                                  AS "tiene_llave",
    NULL::"text"                                   AS "nota_subasta",
    NULL::"text"                                   AS "vin_parcial",
    ( SELECT "i"."url" FROM "public"."catalog_vehicle_images" "i"
       WHERE "i"."catalog_vehicle_id" = "c"."id"
       ORDER BY "i"."sort_order", "i"."created_at" LIMIT 1)  AS "imagen",
    COALESCE(( SELECT "array_agg"("i"."url" ORDER BY "i"."sort_order", "i"."created_at")
                 FROM "public"."catalog_vehicle_images" "i"
                WHERE "i"."catalog_vehicle_id" = "c"."id"), '{}'::"text"[]) AS "imagenes",
    "cc"."name"                                    AS "categoria",
    "c"."description"                              AS "descripcion",
    "c"."condition"                                AS "condicion",
    NULL::boolean                                  AS "negociable",
    NULL::boolean                                  AS "acepta_permuta",
    "c"."created_at"                               AS "publicado_en",
    "c"."updated_at"                               AS "actualizado_en",
    -- ── nuevas, al final ──
    "c"."brand"                                    AS "marca",
    "c"."model"                                    AS "modelo"
   FROM ("public"."catalog_vehicles" "c"
     JOIN "public"."catalog_categories" "cc" ON (("cc"."id" = "c"."category_id")))
  WHERE ("c"."is_public"
     AND "c"."is_active"
     AND "cc"."is_active"
     AND (SELECT "ws"."show_china" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1));

COMMENT ON VIEW "web"."vehiculos_china" IS
  'Catálogo China publicado. Ficha técnica con labels en español, heredada de 20260901070000 (ver esa migración antes de tocar las expresiones). Desde 20260902010000 expone además marca y modelo, al final, para el filtro por marca del catálogo público. NO expone fob_usd ni purchase_price_china: son costo de compra.';

-- ── 3. En oficina ───────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW "web"."vehiculos_oficina" AS
 SELECT
    'oficina'::"text"                              AS "origen",
    "o"."id",
    "o"."public_slug"                              AS "slug",
    "o"."title"                                    AS "titulo",
    "o"."year"                                     AS "anio",
    "o"."color",
    "o"."mileage_km"                               AS "km",
    "o"."transmission"::"text"                     AS "transmision",
    "o"."fuel_type"::"text"                        AS "combustible",
    "o"."body_style"                               AS "carroceria",
    "o"."drivetrain"                               AS "traccion",
    "o"."engine_type"                              AS "motor",
    NULL::"text"                                   AS "cilindros",
    NULL::"text"                                   AS "tipo",
    "o"."price_usd"                                AS "precio_usd",
    CASE WHEN (SELECT "ws"."show_prices_bob" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1)
         THEN "o"."price_bob" ELSE NULL::numeric(14,2) END AS "precio_bob",
    NULL::"text"                                   AS "precio_nota",
    NULL::numeric(14,2)                            AS "compra_inmediata_usd",
    NULL::numeric(14,2)                            AS "valor_mercado_usa_usd",
    "o"."public_highlight"                         AS "destacado",
    NULL::"text"                                   AS "lote",
    "o"."location"                                 AS "ubicacion",
    NULL::"date"                                   AS "fecha_subasta",
    NULL::timestamp with time zone                 AS "fin_subasta_utc",
    NULL::"text"                                   AS "estado_subasta",
    NULL::"text"[]                                 AS "banderas_subasta",
    NULL::"text"                                   AS "dano_principal",
    NULL::"text"                                   AS "dano_secundario",
    NULL::"text"                                   AS "codigo_titulo",
    NULL::boolean                                  AS "enciende_y_anda",
    NULL::boolean                                  AS "tiene_llave",
    NULL::"text"                                   AS "nota_subasta",
    CASE WHEN "o"."vin" IS NULL OR "length"("o"."vin") < 8 THEN NULL
         ELSE "left"("o"."vin", 3) || '·····' || "right"("o"."vin", 4)
    END                                            AS "vin_parcial",
    ( SELECT "i"."url" FROM "public"."office_vehicle_images" "i"
       WHERE "i"."office_vehicle_id" = "o"."id"
       ORDER BY "i"."sort_order", "i"."created_at" LIMIT 1)  AS "imagen",
    COALESCE(( SELECT "array_agg"("i"."url" ORDER BY "i"."sort_order", "i"."created_at")
                 FROM "public"."office_vehicle_images" "i"
                WHERE "i"."office_vehicle_id" = "o"."id"), '{}'::"text"[]) AS "imagenes",
    NULL::"text"                                   AS "categoria",
    "o"."description"                              AS "descripcion",
    "o"."condition"                                AS "condicion",
    "o"."is_negotiable"                            AS "negociable",
    "o"."accepts_trade_in"                         AS "acepta_permuta",
    COALESCE("o"."published_at", "o"."created_at")  AS "publicado_en",
    "o"."updated_at"                               AS "actualizado_en",
    -- ── nuevas, al final ──
    "o"."brand"                                    AS "marca",
    "o"."model"                                    AS "modelo"
   FROM "public"."office_vehicles" "o"
  WHERE ("o"."is_public"
     AND "o"."is_active"
     AND ("o"."status" = 'available'::"text")
     AND (SELECT "ws"."show_office" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1));

-- ── 4. La vitrina unificada ─────────────────────────────────────────────────
-- No tiene ninguna noción de asesor, y esa ausencia es la garantía del producto:
-- el perfil de CADA asesor muestra TODO el inventario de la casa, no lo que ese
-- asesor cargó. No hay a quién filtrar porque no existe la columna.
CREATE VIEW "web"."vehiculos" AS
  SELECT * FROM "web"."vehiculos_usa"
  UNION ALL
  SELECT * FROM "web"."vehiculos_china"
  UNION ALL
  SELECT * FROM "web"."vehiculos_oficina";

COMMENT ON VIEW "web"."vehiculos" IS
  'Todo el inventario público en una sola forma, discriminado por la columna "origen" (usa | china | oficina). La consumen la portada, el buscador y el perfil de cada asesor.';

-- Grant explícito: la migración 20260902020000 quita el ALTER DEFAULT
-- PRIVILEGES, así que a partir de ahí toda vista nueva necesita el suyo.
GRANT SELECT ON "web"."vehiculos" TO "anon", "authenticated", "service_role";

-- ── Verificación ────────────────────────────────────────────────────────────
-- select origen, count(*), count(marca) as con_marca from web.vehiculos group by 1;
-- select count(*) from web.vehiculos_china where transmision is not null;  -- > 0
