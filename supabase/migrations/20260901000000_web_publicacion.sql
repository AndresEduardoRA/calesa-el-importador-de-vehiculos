-- ═══════════════════════════════════════════════════════════════════════════
-- Web pública (elimportadordevehiculos.com) — capa de publicación
-- ═══════════════════════════════════════════════════════════════════════════
-- Qué resuelve: el sitio de marketing necesita LEER inventario y asesores sin
-- estar autenticado. El schema `public` no puede abrirse a `anon` — ahí viven
-- costos, márgenes, teléfonos de leads y todo el CRM.
--
-- La solución es un schema aparte, `web`, con vistas de solo lectura que
-- proyectan únicamente las columnas que pueden ser públicas. `public` queda
-- exactamente como está: sin una sola policy nueva para `anon`.
--
-- ⚠️ PASO MANUAL OBLIGATORIO tras aplicar esta migración: exponer el schema
--    `web` en PostgREST, o las vistas existen pero el sitio no las ve.
--    · Local  → supabase/config.toml, [api] schemas = ["public", "graphql_public", "web"]
--    · Nube   → Dashboard › Settings › API › Exposed schemas › agregar "web"
--    Desde el cliente: supabase.schema('web').from('vehiculos')
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. Schema `web` ─────────────────────────────────────────────────────────
-- Las vistas se crean con security_invoker = false (el default) A PROPÓSITO:
-- corren como su dueño (postgres), así que no chocan con el RLS de las tablas
-- base y no hace falta abrirle ninguna policy a `anon` sobre `public`. El
-- filtro WHERE de cada vista ES la frontera de seguridad. Por eso ninguna
-- vista de este schema puede llevar una columna de costo o de margen: no hay
-- una segunda red debajo.

CREATE SCHEMA IF NOT EXISTS "web";
ALTER SCHEMA "web" OWNER TO "postgres";

COMMENT ON SCHEMA "web" IS 'Superficie pública de solo lectura para elimportadordevehiculos.com. Solo vistas, ninguna tabla. Corren como postgres (security_invoker = false), así que su cláusula WHERE es la única frontera de seguridad: NUNCA agregar acá una columna de costo, margen, precio mínimo o dato de lead. Las tablas y RPC que la alimentan viven en public.';

GRANT USAGE ON SCHEMA "web" TO "anon";
GRANT USAGE ON SCHEMA "web" TO "authenticated";
GRANT USAGE ON SCHEMA "web" TO "service_role";


-- ── 2. Ajustes del sitio (singleton, gestionado desde el CRM) ───────────────
-- Mismo patrón que public.app_settings: una sola fila, CHECK (id = 1).
CREATE TABLE IF NOT EXISTS "public"."web_settings" (
    "id" integer DEFAULT 1 NOT NULL,

    -- Identidad y contacto
    "site_name" "text" DEFAULT 'El Importador de Vehículos' NOT NULL,
    "site_tagline" "text",
    "whatsapp_fallback" "text",
    "office_address" "text",
    "office_city" "text",
    "office_hours" "text",
    "facebook_url" "text" DEFAULT 'https://www.facebook.com/elimportadordevehiculos',
    "tiktok_url" "text" DEFAULT 'https://www.tiktok.com/@elimportadorvehiculosbo',

    -- Cola de asesores (la consume 20260901010000_web_turnos_asesores.sql)
    "contact_ttl_minutes" integer DEFAULT 30 NOT NULL,
    "sticky_days" integer DEFAULT 30 NOT NULL,
    "max_open_requests_default" integer DEFAULT 3 NOT NULL,
    "queue_enabled" boolean DEFAULT true NOT NULL,

    -- Vitrina
    "show_usa" boolean DEFAULT true NOT NULL,
    "show_china" boolean DEFAULT true NOT NULL,
    "show_office" boolean DEFAULT true NOT NULL,
    "show_prices_bob" boolean DEFAULT true NOT NULL,

    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",

    CONSTRAINT "web_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_settings_singleton" CHECK (("id" = 1)),
    CONSTRAINT "web_settings_ttl_chk" CHECK ((("contact_ttl_minutes" >= 5) AND ("contact_ttl_minutes" <= 1440))),
    CONSTRAINT "web_settings_sticky_chk" CHECK ((("sticky_days" >= 0) AND ("sticky_days" <= 365))),
    CONSTRAINT "web_settings_max_open_chk" CHECK ((("max_open_requests_default" >= 1) AND ("max_open_requests_default" <= 50))),
    CONSTRAINT "web_settings_whatsapp_chk" CHECK ((("whatsapp_fallback" IS NULL) OR ("whatsapp_fallback" ~ '^\+?[0-9]{8,15}$'::"text")))
);

ALTER TABLE "public"."web_settings" OWNER TO "postgres";

COMMENT ON TABLE "public"."web_settings" IS 'Ajustes del sitio público, fila única (id = 1), gestionados por admin/owner desde /configuracion. Separado de app_settings a propósito: app_settings es el motor del cotizador y lo tocan las fórmulas versionadas; esto es contenido y política de la web.';
COMMENT ON COLUMN "public"."web_settings"."whatsapp_fallback" IS 'Número que atiende cuando la cola de asesores no puede asignar a nadie (todos ocupados, todos no disponibles, o queue_enabled = false). Sin él, un visitante en esa situación se queda sin a quién escribir.';
COMMENT ON COLUMN "public"."web_settings"."contact_ttl_minutes" IS 'Minutos que tiene un asesor para confirmar que contactó, antes de que la solicitud venza y se reasigne al siguiente de la cola. Default 30.';
COMMENT ON COLUMN "public"."web_settings"."sticky_days" IS 'Días durante los cuales un visitante que vuelve cae con el MISMO asesor en vez de consumir un turno nuevo. 0 desactiva la pegajosidad (cada clic sortea de nuevo). Default 30.';

ALTER TABLE ONLY "public"."web_settings"
    ADD CONSTRAINT "web_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");

CREATE OR REPLACE TRIGGER "trg_web_settings_upd" BEFORE UPDATE ON "public"."web_settings" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."web_settings" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "web_settings: admin/owner gestionar" ON "public"."web_settings" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

CREATE POLICY "web_settings: leer autenticado" ON "public"."web_settings" FOR SELECT TO "authenticated" USING (true);

GRANT ALL ON TABLE "public"."web_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."web_settings" TO "service_role";
REVOKE ALL ON TABLE "public"."web_settings" FROM "anon";

INSERT INTO "public"."web_settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;


-- ── 3. Slugs estables para URLs con sentido ─────────────────────────────────
-- /vehiculos/usa/toyota-rav4-2019-lot-58392011 en vez de un uuid. El slug se
-- genera una vez y NO se regenera al renombrar el vehículo: un enlace
-- compartido por WhatsApp tiene que seguir abriendo mañana.

CREATE OR REPLACE FUNCTION "public"."web_slugify"("p_text" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  select nullif(
    trim(both '-' from
      regexp_replace(
        lower(public.unaccent(coalesce(p_text, ''))),
        '[^a-z0-9]+', '-', 'g'
      )
    ),
    ''
  );
$$;

ALTER FUNCTION "public"."web_slugify"("text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."web_slugify"("text") IS 'Normaliza un texto a slug ASCII. Usa public.unaccent (la extensión ya vive en public, ver remote_schema). Devuelve NULL si no queda nada utilizable — quien la llama decide el fallback.';


-- ── 4. Columnas de publicación ──────────────────────────────────────────────

-- 4.1 vehicles (subasta EE.UU.)
ALTER TABLE "public"."vehicles"
  ADD COLUMN IF NOT EXISTS "is_public" boolean DEFAULT true NOT NULL,
  ADD COLUMN IF NOT EXISTS "public_slug" "text",
  ADD COLUMN IF NOT EXISTS "public_price_usd" numeric(14,2),
  ADD COLUMN IF NOT EXISTS "public_price_note" "text",
  ADD COLUMN IF NOT EXISTS "public_highlight" boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN "public"."vehicles"."is_public" IS 'Default true: el inventario de subasta se publica por defecto y se oculta la excepción. Publicar de verdad exige ADEMÁS que el estado actual del vehículo tenga vehicle_states.is_public_listing = true — así un vehículo que ya es de un cliente desaparece de la web solo con avanzar de estado, sin que nadie tenga que acordarse de despublicarlo.';
COMMENT ON COLUMN "public"."vehicles"."public_price_usd" IS 'Precio "puesto en Bolivia" que se muestra en la web, en USD. NULL = la ficha dice "Cotizar" en vez de un número (que es lo correcto mientras la subasta esté abierta). No se calcula solo: lo escribe un asesor o admin. El enganche con el motor de fórmulas versionadas (quote_formula_versions) queda para una fase 2 — ver docs/web-publica.md.';
COMMENT ON COLUMN "public"."vehicles"."public_slug" IS 'Slug inmutable para la URL pública. Lo genera trg_vehicles_public_slug al insertar y NO se regenera al renombrar: un enlace compartido tiene que seguir vivo.';
COMMENT ON COLUMN "public"."vehicles"."public_highlight" IS 'Lo pone en la franja de destacados de la portada. Es una decisión editorial, no un cálculo.';

-- 4.2 catalog_vehicles (China)
ALTER TABLE "public"."catalog_vehicles"
  ADD COLUMN IF NOT EXISTS "is_public" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "public_slug" "text",
  ADD COLUMN IF NOT EXISTS "public_price_usd" numeric(14,2),
  ADD COLUMN IF NOT EXISTS "public_price_note" "text",
  ADD COLUMN IF NOT EXISTS "public_highlight" boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN "public"."catalog_vehicles"."is_public" IS 'Default FALSE, al revés que vehicles: el catálogo China arrastra fob_usd y purchase_price_china (costo puro), así que se publica de a uno y a conciencia. Ninguna vista de web expone esas dos columnas, pero el default conservador es la segunda red.';
COMMENT ON COLUMN "public"."catalog_vehicles"."public_price_usd" IS 'Precio de venta al público en USD. NO confundir con fob_usd ni purchase_price_china, que son costo y jamás salen de public.';

-- 4.3 office_vehicles (en oficina, listos para compra directa)
ALTER TABLE "public"."office_vehicles"
  ADD COLUMN IF NOT EXISTS "is_public" boolean DEFAULT true NOT NULL,
  ADD COLUMN IF NOT EXISTS "public_slug" "text",
  ADD COLUMN IF NOT EXISTS "public_highlight" boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN "public"."office_vehicles"."is_public" IS 'Default true. La vista igual exige status = ''available'' e is_active: un vehículo reservado o vendido sale de la web sin tocar este flag.';

-- 4.4 vehicle_states — qué estados son "vitrina"
ALTER TABLE "public"."vehicle_states"
  ADD COLUMN IF NOT EXISTS "is_public_listing" boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN "public"."vehicle_states"."is_public_listing" IS 'true = un vehículo en este estado puede aparecer en la web pública. Default false a propósito: si mañana alguien agrega un estado nuevo, ese estado NO filtra vehículos a internet hasta que alguien lo decida explícitamente.';

-- 4.5 profiles — ficha pública del asesor
ALTER TABLE "public"."profiles"
  ADD COLUMN IF NOT EXISTS "is_public_profile" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "public_title" "text",
  ADD COLUMN IF NOT EXISTS "public_whatsapp" "text",
  ADD COLUMN IF NOT EXISTS "public_specialties" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
  ADD COLUMN IF NOT EXISTS "public_started_at" "date",
  ADD COLUMN IF NOT EXISTS "public_sort_order" integer DEFAULT 0 NOT NULL;

ALTER TABLE "public"."profiles"
  DROP CONSTRAINT IF EXISTS "profiles_public_whatsapp_chk";
ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_public_whatsapp_chk"
  CHECK ((("public_whatsapp" IS NULL) OR ("public_whatsapp" ~ '^\+?[0-9]{8,15}$'::"text")));

COMMENT ON COLUMN "public"."profiles"."is_public_profile" IS 'Default false: nadie aparece en la web hasta que lo decide. Para salir publicado hace falta ADEMÁS handle no nulo, is_active, no is_blocked y role = advisor (ver web.asesores).';
COMMENT ON COLUMN "public"."profiles"."public_whatsapp" IS 'Número al que apunta el botón de contacto de la web, en formato internacional. Deliberadamente separado de profiles.phone (interno) y de social_wa (que puede ser una URL): el número que se publica a internet es una decisión distinta del teléfono de contacto interno.';
COMMENT ON COLUMN "public"."profiles"."public_started_at" IS 'Desde cuándo trabaja en la importadora. Alimenta el "N años acompañando importaciones" de su perfil público. Es prueba social verificable, no un texto libre.';


-- ── 5. Triggers de slug ─────────────────────────────────────────────────────
-- Un slug por tabla, único, resuelto con sufijo numérico ante colisión. Se
-- calcula BEFORE INSERT y en UPDATE solo si todavía es NULL (backfill).

CREATE OR REPLACE FUNCTION "public"."web_unique_slug"("p_table" "text", "p_base" "text") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_base text := coalesce(nullif(public.web_slugify(p_base), ''), 'vehiculo');
  v_try  text := v_base;
  v_n    int  := 1;
  v_hit  bool;
begin
  loop
    execute format('select exists (select 1 from public.%I where public_slug = $1)', p_table)
      into v_hit using v_try;
    exit when not v_hit;
    v_n := v_n + 1;
    v_try := v_base || '-' || v_n;
  end loop;
  return v_try;
end;
$$;

ALTER FUNCTION "public"."web_unique_slug"("text", "text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."web_unique_slug"("text", "text") IS 'Devuelve un slug libre en la tabla dada, agregando -2, -3… ante colisión. p_table es un nombre de tabla de public, interpolado con %I (format) — nunca pasarle entrada de usuario.';

CREATE OR REPLACE FUNCTION "public"."vehicles_set_public_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.public_slug is null then
    new.public_slug := public.web_unique_slug(
      'vehicles',
      concat_ws('-', new.name, new.year::text, 'lote', new.lot)
    );
  end if;
  return new;
end;
$$;
ALTER FUNCTION "public"."vehicles_set_public_slug"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."catalog_vehicles_set_public_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.public_slug is null then
    new.public_slug := public.web_unique_slug(
      'catalog_vehicles',
      concat_ws('-', new.model, new.year::text, left(new.description, 40))
    );
  end if;
  return new;
end;
$$;
ALTER FUNCTION "public"."catalog_vehicles_set_public_slug"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."office_vehicles_set_public_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.public_slug is null then
    new.public_slug := public.web_unique_slug(
      'office_vehicles',
      concat_ws('-', new.brand, new.model, new.year::text)
    );
  end if;
  return new;
end;
$$;
ALTER FUNCTION "public"."office_vehicles_set_public_slug"() OWNER TO "postgres";

CREATE OR REPLACE TRIGGER "trg_vehicles_public_slug"
  BEFORE INSERT OR UPDATE ON "public"."vehicles"
  FOR EACH ROW EXECUTE FUNCTION "public"."vehicles_set_public_slug"();

CREATE OR REPLACE TRIGGER "trg_catalog_vehicles_public_slug"
  BEFORE INSERT OR UPDATE ON "public"."catalog_vehicles"
  FOR EACH ROW EXECUTE FUNCTION "public"."catalog_vehicles_set_public_slug"();

CREATE OR REPLACE TRIGGER "trg_office_vehicles_public_slug"
  BEFORE INSERT OR UPDATE ON "public"."office_vehicles"
  FOR EACH ROW EXECUTE FUNCTION "public"."office_vehicles_set_public_slug"();

-- Backfill de lo que ya existe (el trigger solo cubre lo nuevo).
UPDATE "public"."vehicles" SET "public_slug" = "public"."web_unique_slug"('vehicles', concat_ws('-', "name", "year"::text, 'lote', "lot")) WHERE "public_slug" IS NULL;
UPDATE "public"."catalog_vehicles" SET "public_slug" = "public"."web_unique_slug"('catalog_vehicles', concat_ws('-', "model", "year"::text, left("description", 40))) WHERE "public_slug" IS NULL;
UPDATE "public"."office_vehicles" SET "public_slug" = "public"."web_unique_slug"('office_vehicles', concat_ws('-', "brand", "model", "year"::text)) WHERE "public_slug" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "idx_vehicles_public_slug" ON "public"."vehicles" USING "btree" ("public_slug");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_catalog_vehicles_public_slug" ON "public"."catalog_vehicles" USING "btree" ("public_slug");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_office_vehicles_public_slug" ON "public"."office_vehicles" USING "btree" ("public_slug");

-- Índices que sirven a las vistas de web (todas filtran por is_public).
CREATE INDEX IF NOT EXISTS "idx_vehicles_web" ON "public"."vehicles" USING "btree" ("is_public", "deleted_at", "current_state_id");
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_web" ON "public"."catalog_vehicles" USING "btree" ("is_public", "is_active");
CREATE INDEX IF NOT EXISTS "idx_office_vehicles_web" ON "public"."office_vehicles" USING "btree" ("is_public", "is_active", "status");
CREATE INDEX IF NOT EXISTS "idx_profiles_public" ON "public"."profiles" USING "btree" ("is_public_profile", "is_active");


-- ── 6. Vistas públicas ──────────────────────────────────────────────────────
-- Contrato de estas vistas: TODO lo que sale por acá es público para siempre.
-- Antes de agregar una columna, la pregunta no es "¿le sirve al sitio?" sino
-- "¿me molesta que la competencia lo scrapee y lo tenga mañana?".
--
-- Lo que queda deliberadamente adentro de public y NO sale nunca:
--   catalog_vehicles.fob_usd, catalog_vehicles.purchase_price_china  (costo)
--   office_vehicles.min_price_usd, office_vehicles.sold_price_usd    (piso y margen)
--   office_vehicles.reserved_for_lead_id                             (dato de lead)
--   *.note, *.created_by, *.updated_by                               (notas internas y autoría)
--   vehicles.vin completo                                            (se enmascara)

-- 6.1 Subasta EE.UU.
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
    -- Subasta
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
    -- VIN enmascarado: suficiente para que el cliente confirme que es "su"
    -- vehículo, insuficiente para que un tercero corra un reporte gratis.
    CASE WHEN "v"."vin" IS NULL OR "length"("v"."vin") < 8 THEN NULL
         ELSE "left"("v"."vin", 3) || '·····' || "right"("v"."vin", 4)
    END                                            AS "vin_parcial",
    -- Fotos: el scraper llena hasta 5 columnas planas.
    "v"."image_url"                                AS "imagen",
    ARRAY_REMOVE(ARRAY["v"."image_url", "v"."image_url_2", "v"."image_url_3", "v"."image_url_4", "v"."image_url_5"], NULL) AS "imagenes",
    NULL::"text"                                   AS "categoria",
    NULL::"text"                                   AS "descripcion",
    NULL::"text"                                   AS "condicion",
    NULL::boolean                                  AS "negociable",
    NULL::boolean                                  AS "acepta_permuta",
    "v"."created_at"                               AS "publicado_en",
    "v"."updated_at"                               AS "actualizado_en"
   FROM ("public"."vehicles" "v"
     JOIN "public"."vehicle_states" "s" ON (("s"."id" = "v"."current_state_id")))
  WHERE ("v"."is_public"
     AND ("v"."deleted_at" IS NULL)
     AND "s"."is_public_listing"
     AND "s"."is_active"
     AND (SELECT "ws"."show_usa" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1));

COMMENT ON VIEW "web"."vehiculos_usa" IS 'Vehículos de subasta en EE.UU. visibles en la web. Tres condiciones a la vez: el vehículo marcado is_public, su estado actual marcado is_public_listing, y el interruptor global web_settings.show_usa. El VIN sale enmascarado.';

-- 6.2 China (catálogo por contenedor)
CREATE OR REPLACE VIEW "web"."vehiculos_china" AS
 SELECT
    'china'::"text"                                AS "origen",
    "c"."id",
    "c"."public_slug"                              AS "slug",
    COALESCE("c"."model", "c"."description")       AS "titulo",
    "c"."year"                                     AS "anio",
    NULL::"text"                                   AS "color",
    NULL::integer                                  AS "km",
    NULL::"text"                                   AS "transmision",
    "c"."fuel_type"::"text"                        AS "combustible",
    NULL::"text"                                   AS "carroceria",
    NULL::"text"                                   AS "traccion",
    NULL::"text"                                   AS "motor",
    NULL::"text"                                   AS "cilindros",
    NULL::"text"                                   AS "tipo",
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

COMMENT ON VIEW "web"."vehiculos_china" IS 'Catálogo China publicado. NO expone fob_usd ni purchase_price_china: esas dos columnas son costo de compra y son justamente lo que la competencia querría. El único precio que sale es public_price_usd, que escribe un humano.';

-- 6.3 En oficina (compra directa en Bolivia)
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
    "o"."updated_at"                               AS "actualizado_en"
   FROM "public"."office_vehicles" "o"
  WHERE ("o"."is_public"
     AND "o"."is_active"
     AND ("o"."status" = 'available'::"text")
     AND (SELECT "ws"."show_office" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1));

COMMENT ON VIEW "web"."vehiculos_oficina" IS 'Vehículos en oficina listos para compra directa. Solo status = available: reservado o vendido sale de la web solo, sin que nadie despublique nada. min_price_usd (el piso de negociación) y sold_price_usd jamás salen.';

-- 6.4 Vitrina unificada
-- Es la que sostiene el requisito de producto: el perfil de CADA asesor
-- muestra TODO el inventario de la importadora, no lo que ese asesor cargó.
-- Por eso esta vista no tiene ninguna noción de asesor — no hay a quién
-- filtrar, y esa ausencia es la garantía.
CREATE OR REPLACE VIEW "web"."vehiculos" AS
  SELECT * FROM "web"."vehiculos_usa"
  UNION ALL
  SELECT * FROM "web"."vehiculos_china"
  UNION ALL
  SELECT * FROM "web"."vehiculos_oficina";

COMMENT ON VIEW "web"."vehiculos" IS 'Todo el inventario público en una sola forma, discriminado por la columna "origen" (usa | china | oficina). Es la vista que consumen la portada, el buscador y el perfil de cada asesor. No filtra por asesor a propósito: en esta importadora el inventario es de la casa, no del vendedor.';

-- 6.5 Asesores
CREATE OR REPLACE VIEW "web"."asesores" AS
 SELECT
    "p"."id",
    "p"."handle",
    "p"."full_name"                                AS "nombre",
    "p"."avatar_url"                               AS "avatar",
    "p"."public_title"                             AS "cargo",
    "p"."bio",
    "p"."public_whatsapp"                          AS "whatsapp",
    "p"."public_specialties"                       AS "especialidades",
    "p"."public_started_at"                        AS "desde",
    "p"."social_fb"                                AS "facebook",
    "p"."social_tiktok"                            AS "tiktok",
    "p"."public_sort_order"                        AS "orden"
   FROM "public"."profiles" "p"
  WHERE ("p"."is_public_profile"
     AND "p"."is_active"
     AND (NOT "p"."is_blocked")
     AND ("p"."handle" IS NOT NULL)
     AND ("p"."role" = 'advisor'::"public"."user_role"));

COMMENT ON VIEW "web"."asesores" IS 'Asesores con ficha pública. Cinco condiciones: opt-in explícito, activo, no bloqueado, con handle (la URL /a/<handle>) y rol advisor. Un dueño o admin NO aparece acá aunque prenda is_public_profile: la web publica a quien vende. Nunca sale email ni profiles.phone.';

-- 6.6 Ajustes visibles por el sitio
CREATE OR REPLACE VIEW "web"."ajustes" AS
 SELECT
    "w"."site_name"          AS "nombre",
    "w"."site_tagline"       AS "lema",
    "w"."whatsapp_fallback"  AS "whatsapp",
    "w"."office_address"     AS "direccion",
    "w"."office_city"        AS "ciudad",
    "w"."office_hours"       AS "horario",
    "w"."facebook_url"       AS "facebook",
    "w"."tiktok_url"         AS "tiktok",
    "w"."show_prices_bob"    AS "mostrar_bob"
   FROM "public"."web_settings" "w"
  WHERE ("w"."id" = 1);

COMMENT ON VIEW "web"."ajustes" IS 'Subconjunto de web_settings que el sitio puede leer sin autenticarse. Deja afuera los parámetros de la cola (TTL, sticky, cupos): son política interna y no le incumben al navegador.';


-- ── 7. Permisos del schema web ──────────────────────────────────────────────
-- Solo SELECT, y solo sobre estas vistas. Nada de INSERT/UPDATE/DELETE:
-- lo único que el sitio escribe pasa por RPC (ver la migración de turnos).
GRANT SELECT ON ALL TABLES IN SCHEMA "web" TO "anon";
GRANT SELECT ON ALL TABLES IN SCHEMA "web" TO "authenticated";
GRANT SELECT ON ALL TABLES IN SCHEMA "web" TO "service_role";

ALTER DEFAULT PRIVILEGES IN SCHEMA "web" GRANT SELECT ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES IN SCHEMA "web" GRANT SELECT ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES IN SCHEMA "web" GRANT SELECT ON TABLES TO "service_role";


-- ── 8. Origen de lead "web" ─────────────────────────────────────────────────
-- lead_origin dejó de ser enum en 20260828010000: ahora es una fila de
-- catálogo. Sin esta fila, todo lead que entre por el sitio quedaría sin
-- origen y la métrica del canal nuevo nacería ciega.
INSERT INTO "public"."lead_origins" ("key", "label", "color", "icon_name", "sort_order", "is_active")
VALUES ('web', 'Sitio web', '#12527E', 'FaGlobe', 8, true)
ON CONFLICT ("key") DO NOTHING;
