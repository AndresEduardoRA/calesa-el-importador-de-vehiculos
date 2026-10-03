-- =============================================================================
-- 20261002350000 — Repuestos B9 (ampliación): redondeo de los locales y tamaños
-- de caja estándar
-- -----------------------------------------------------------------------------
-- Lo que las planillas reales dicen y el diseño de B9 (docs/repuestos-y-flujos.md
-- §9.1, §9.3) no tenía:
--
--   1. REDONDEO DE LOS LOCALES. La planilla redondea a entero el total de una línea
--      local: (50 + 30 + 30) × 1,04 = 114,4 → 114; (200 + 40 + 30) × 1,04 = 280,8 →
--      281. Es una regla del negocio, no del motor: queda en part_quote_settings,
--      versionada con el factor y el recargo (esa tabla sólo se agrega).
--        local_rounding = 'none'     el total sale con los centavos de la cuenta
--                         'integer'  al entero más cercano (la mitad, hacia arriba)
--      Sólo toca a los LOCALES: el total de un importado conserva sus centavos
--      (600 × 1,15 + 80 + 150 = 920; 25 × 1,15 + 30 + 20 = 78,75).
--      DEFAULT 'none' y NOT NULL: una versión que ya existía (si alguien la cargó
--      desde la pantalla de B9) sigue calculando exactamente igual que antes. Elegir
--      'integer' es una decisión de quien configura: se carga en una versión nueva.
--
--   2. TAMAÑOS DE CAJA ESTÁNDAR (part_box_sizes). La caja sale de part_type_box_rates
--      si el tipo de la pieza tiene monto en esa moneda; si no, de esta lista
--      configurable (en la planilla: 20, 40, 50, 60, 100, 150, 200). Cada tamaño lleva
--      SU moneda (decisión #9 de §14), como los tramos y las cajas por tipo, y no se
--      siembra ninguno: se cargan desde /configuracion/cotizacion, con la misma clave
--      que el resto de la configuración (parts.quote_config.write).
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con firma
-- completa en la tabla nueva; toda política lleva TO authenticated.
--
-- DATOS: ninguno. La tabla nace vacía y la columna nueva toma su DEFAULT.
--
-- REVERSIÓN: DROP TABLE part_box_sizes; ALTER TABLE part_quote_settings DROP COLUMN
-- local_rounding (con su CHECK); el enforced_at de la clave vuelve a su texto de
-- 20261002330000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. part_quote_settings.local_rounding
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."part_quote_settings"
    ADD COLUMN "local_rounding" "text" DEFAULT 'none'::"text" NOT NULL;

ALTER TABLE "public"."part_quote_settings"
    ADD CONSTRAINT "part_quote_settings_local_rounding_check" CHECK (("local_rounding" = ANY (ARRAY['none'::"text", 'integer'::"text"])));

COMMENT ON COLUMN "public"."part_quote_settings"."local_rounding" IS 'Cómo se redondea el total de una línea LOCAL del cotizador de repuestos: none = con los centavos de la cuenta; integer = al entero más cercano, la mitad hacia arriba (la planilla: 114,4 → 114; 280,8 → 281). No toca a los importados. DEFAULT none: una versión anterior sigue calculando igual. Se carga con el factor y el recargo, en una versión nueva.';

-- La columna entra al INSERT por columna que ya tenía la tabla (el cliente no escribe id,
-- created_by ni created_at: los pone la base).
GRANT INSERT ("local_rounding") ON TABLE "public"."part_quote_settings" TO "authenticated";

-- -----------------------------------------------------------------------------
-- 2. part_box_sizes: la lista de tamaños de caja estándar
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."part_box_sizes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "part_box_sizes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "part_box_sizes_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "part_box_sizes_currency_chk" CHECK (("currency" = ANY (ARRAY['USD'::"text", 'BOB'::"text"]))),
    CONSTRAINT "part_box_sizes_amount_currency_key" UNIQUE ("amount", "currency")
);

ALTER TABLE "public"."part_box_sizes" OWNER TO "postgres";

COMMENT ON TABLE "public"."part_box_sizes" IS 'Tamaños de caja estándar del cotizador de repuestos (§9.1, §9.3): la lista de la planilla (20, 40, 50, 60, 100, 150, 200…) de donde sale la caja de una línea cuyo tipo de pieza NO tiene monto en part_type_box_rates. Cada tamaño es un monto con su moneda (decisión #9); uno por (monto, moneda). Lectura y escritura con parts.quote_config.write (la lectura suma parts.quote.write con B10). Un tamaño inactivo no se ofrece. Ninguna migración la llena.';
COMMENT ON COLUMN "public"."part_box_sizes"."amount" IS 'Lo que se suma de caja a una línea que elige este tamaño, en currency.';
COMMENT ON COLUMN "public"."part_box_sizes"."currency" IS 'Moneda de amount: USD | BOB (decisión #9, §14), UNA POR FILA. DEFAULT USD constante, sin backfill.';
COMMENT ON COLUMN "public"."part_box_sizes"."is_active" IS 'Un tamaño inactivo no se ofrece en una cotización nueva ni entra a su config_snapshot; las cotizaciones ya guardadas conservan el que usaron.';

ALTER TABLE "public"."part_box_sizes"
    ADD CONSTRAINT "part_box_sizes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE "public"."part_box_sizes"
    ADD CONSTRAINT "part_box_sizes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

-- Quién registró: el mismo trigger genérico de la configuración (B9).
CREATE TRIGGER "trg_part_box_sizes_stamp" BEFORE INSERT OR UPDATE ON "public"."part_box_sizes" FOR EACH ROW EXECUTE FUNCTION "public"."stamp_part_quote_config_row"();
CREATE TRIGGER "trg_part_box_sizes_upd" BEFORE UPDATE ON "public"."part_box_sizes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."part_box_sizes" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "part_box_sizes: leer" ON "public"."part_box_sizes" FOR SELECT TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_box_sizes: insertar" ON "public"."part_box_sizes" FOR INSERT TO "authenticated"
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_box_sizes: editar" ON "public"."part_box_sizes" FOR UPDATE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"))
  WITH CHECK (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));
CREATE POLICY "part_box_sizes: borrar" ON "public"."part_box_sizes" FOR DELETE TO "authenticated"
  USING (( SELECT "public"."has_permission"('parts.quote_config.write'::"text") AS "has_permission"));

REVOKE ALL ON TABLE "public"."part_box_sizes" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_box_sizes" FROM "anon";
REVOKE ALL ON TABLE "public"."part_box_sizes" FROM "authenticated";
GRANT SELECT, DELETE ON TABLE "public"."part_box_sizes" TO "authenticated";
GRANT INSERT ("amount", "currency", "is_active") ON TABLE "public"."part_box_sizes" TO "authenticated";
GRANT UPDATE ("amount", "currency", "is_active") ON TABLE "public"."part_box_sizes" TO "authenticated";
GRANT ALL ON TABLE "public"."part_box_sizes" TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. La clave dice qué protege
-- -----------------------------------------------------------------------------
UPDATE "public"."permissions"
   SET "enforced_at" = "enforced_at" || ', rls:part_box_sizes(select,insert,update,delete)'
 WHERE "key" = 'parts.quote_config.write'
   AND "enforced_at" NOT LIKE '%part_box_sizes%';

COMMIT;
