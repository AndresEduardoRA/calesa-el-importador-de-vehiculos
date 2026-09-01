-- ═══════════════════════════════════════════════════════════════════════════
-- web.vehiculos_china: cablear la ficha técnica real (cierra el follow-up
-- anotado en 20260901050000_catalog_ficha_tecnica.sql)
-- ═══════════════════════════════════════════════════════════════════════════
-- catalog_vehicles ya tiene brand/displacement_cc/drivetrain/transmission/
-- body_style/mileage_km desde esa migración, pero la vista pública seguía
-- devolviendo NULL fijo en km/transmision/carroceria/traccion/motor/tipo, y
-- el título salía sin marca (COALESCE(model, description)).
--
-- El sitio público es otro repositorio: no puede mantener su propia copia
-- del mapa de labels de estos enums, así que la vista tiene que entregar ya
-- el texto en español, no la clave. Postgres no comparte código con TS, así
-- que las tres funciones de abajo son una traducción manual de
-- src/features/cotizaciones/china/lib/catalog-vehicle-options.ts — si un
-- label cambia ahí, hay que actualizarlo acá también.
--
-- catalog_vehicles no tiene una columna de "tipo" separada de body_style (a
-- diferencia de vehicles.vehicle_type en USA, texto libre scrapeado de la
-- subasta): tipo se llena con el mismo label que carroceria a propósito.
-- color y cilindros se quedan NULL: no hay columna de origen y no se
-- inventan. combustible/condicion se quedan con la clave cruda del enum
-- (gasoline/used) — mismo gap que ya tiene hoy web.vehiculos_oficina, fuera
-- de alcance de esta migración.
--
-- web.vehiculos (la vista unión) hace `SELECT * FROM web.vehiculos_china` sin
-- lógica propia: como esta vista mantiene el mismo nombre/orden/tipo de
-- columnas, no hace falta recrearla.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. Funciones de label (enum → español) ──────────────────────────────────
-- LANGUAGE sql IMMUTABLE STRICT, mismo patrón que public.web_slugify. STRICT
-- devuelve NULL de una si el enum viene NULL (fila sin ese dato). El ELSE con
-- el valor crudo es red de seguridad: si se agrega un valor de enum nuevo y
-- se olvida esta función, sale la clave en vez de romper la fila o dar NULL.

CREATE OR REPLACE FUNCTION "public"."transmission_type_label"("p_value" "public"."transmission_type") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE p_value
    WHEN 'automatic'  THEN 'Automática'
    WHEN 'manual'     THEN 'Manual'
    WHEN 'cvt'        THEN 'CVT'
    WHEN 'robotizada' THEN 'Robotizada'
    WHEN 'secuencial' THEN 'Secuencial'
    WHEN 'other'      THEN 'Otra'
    ELSE p_value::text
  END;
$$;

ALTER FUNCTION "public"."transmission_type_label"("public"."transmission_type") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."transmission_type_label"("public"."transmission_type") IS 'Label en español de transmission_type (enum compartido por vehicles/office_vehicles/catalog_vehicles). Debe reflejar CATALOG_TRANSMISSION_LABEL en src/features/cotizaciones/china/lib/catalog-vehicle-options.ts — no hay forma de compartir código entre Postgres y TS, así que se mantienen a mano en paralelo.';

CREATE OR REPLACE FUNCTION "public"."catalog_drivetrain_label"("p_value" "public"."catalog_drivetrain") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE p_value
    WHEN 'delantera' THEN 'Delantera'
    WHEN 'trasera'   THEN 'Trasera'
    WHEN 'awd'       THEN 'AWD'
    WHEN '4x4'       THEN '4x4'
    WHEN '6x6'       THEN '6x6'
    WHEN 'otra'      THEN 'Otra'
    ELSE p_value::text
  END;
$$;

ALTER FUNCTION "public"."catalog_drivetrain_label"("public"."catalog_drivetrain") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."catalog_drivetrain_label"("public"."catalog_drivetrain") IS 'Label en español de catalog_drivetrain. Debe reflejar CATALOG_DRIVETRAIN_LABEL en src/features/cotizaciones/china/lib/catalog-vehicle-options.ts.';

CREATE OR REPLACE FUNCTION "public"."catalog_body_style_label"("p_value" "public"."catalog_body_style") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE p_value
    WHEN 'auto'              THEN 'Auto'
    WHEN 'crossover'         THEN 'Crossover'
    WHEN 'vagoneta'          THEN 'Vagoneta'
    WHEN 'vagoneta_grande'   THEN 'Vagoneta grande'
    WHEN 'camioneta'         THEN 'Camioneta'
    WHEN 'camioneta_grande'  THEN 'Camioneta grande'
    WHEN 'camion'            THEN 'Camión'
    WHEN 'tracto_camion'     THEN 'Tracto camión'
    WHEN 'utv'               THEN 'UTV'
    WHEN 'atv'               THEN 'ATV'
    WHEN 'motocicleta'       THEN 'Motocicleta'
    ELSE p_value::text
  END;
$$;

ALTER FUNCTION "public"."catalog_body_style_label"("public"."catalog_body_style") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."catalog_body_style_label"("public"."catalog_body_style") IS 'Label en español de catalog_body_style. Debe reflejar CATALOG_BODY_STYLE_LABEL en src/features/cotizaciones/china/lib/catalog-vehicle-options.ts. La reusa web.vehiculos_china para "carroceria" Y "tipo": catalog_vehicles no tiene una columna de tipo de vehículo separada de la carrocería (a diferencia de vehicles.vehicle_type en USA), así que ambas salen con el mismo valor a propósito.';


-- ── 2. web.vehiculos_china: mismas columnas, valores reales ─────────────────
-- Mismo nombre/orden/tipo de columna que la versión de 20260901000000: es lo
-- que le permite a web.vehiculos (SELECT * FROM esta vista, entre otras)
-- seguir funcionando sin que haga falta recrearla.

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
    "c"."updated_at"                               AS "actualizado_en"
   FROM ("public"."catalog_vehicles" "c"
     JOIN "public"."catalog_categories" "cc" ON (("cc"."id" = "c"."category_id")))
  WHERE ("c"."is_public"
     AND "c"."is_active"
     AND "cc"."is_active"
     AND (SELECT "ws"."show_china" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1));

COMMENT ON VIEW "web"."vehiculos_china" IS 'Catálogo China publicado. NO expone fob_usd ni purchase_price_china: esas dos columnas son costo de compra y son justamente lo que la competencia querría. El único precio que sale es public_price_usd, que escribe un humano. Ficha técnica (transmision/carroceria/traccion/motor/km) cableada a catalog_vehicles desde 20260901070000: motor sale en litros (cc/1000), km solo si condicion = ''used'', tipo repite el label de carroceria (no hay columna de tipo separada para China). color/cilindros siguen NULL: sin columna de origen. combustible/condicion siguen con la clave cruda del enum, no un label — gap conocido, no de esta migración.';


-- ── 3. Grants defensivos ─────────────────────────────────────────────────────
-- CREATE OR REPLACE VIEW con la misma firma (mismo nombre/orden/tipo de
-- columna que la versión anterior) preserva el OID de la vista y por lo tanto
-- los grants ya otorgados por el GRANT SELECT ON ALL TABLES IN SCHEMA "web" de
-- 20260901000000 — este bloque es una red de seguridad explícita, no
-- estrictamente necesaria, para que un cambio de firma futuro que sí fuerce
-- un drop+recreate no se lleve puesto el acceso de anon sin que nadie lo note.
GRANT SELECT ON TABLE "web"."vehiculos_china" TO "anon";
GRANT SELECT ON TABLE "web"."vehiculos_china" TO "authenticated";
GRANT SELECT ON TABLE "web"."vehiculos_china" TO "service_role";
